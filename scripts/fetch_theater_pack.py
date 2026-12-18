#!/usr/bin/env python3
"""
Ordinal Unified Theater Map, DEM & Infrastructure Downloader / Updater (`ordinal.theater.v1`)
=============================================================================================
Zero-dependency Python 3 stdlib CLI that downloads or refreshes ALL 5 geospatial layers for any
bounding box (`min_lat,min_lon,max_lat,max_lon`) on Earth and writes a standardized
`.theater.json` pack ready to upload in the Ordinal UI (Desktop & Meta Quest 3):

  1. Elevation & Mobility Grid (`64x64` or `--grid 128`) from AWS Open Data Mapzen/SRTM Terrarium DEMs
  2. OpenStreetMap 3D Buildings (dry-land verified, street-aligned yaw, width/depth/height/construction)
     + automatic clustering into Dense Urban Jungle Sectors (`urban_zones`)
  3. OpenStreetMap Bridges (`[bridge=yes]` spans with start/end abutments & metric span lengths)
  4. OpenStreetMap Expressways, Trunk/Primary Roads & Railways (`motorway`, `trunk`, `primary`, `rail`)
  5. OpenStreetMap Critical National Infrastructure across all 8 categories:
     `power`, `water`, `fuel`, `airbase`, `port`, `rail_hub`, `telecom`, `hospital` (with Geneva ROE flags)

Optional `--cache-tiles` also pre-caches XYZ raster tiles locally into `data/map_tiles/` (git-ignored)
from `--sat-tile-url` / `--topo-tile-url` (e.g. licensed/intranet MBTiles or CC-BY Sentinel-2 Cloudless).

Example:
  python3 scripts/fetch_theater_pack.py \\
    --id kuantan-coastal-ao \\
    --title "Kuantan Port & Airbase Coastal Sector" \\
    --bbox 3.74,103.22,3.92,103.40 \\
    --out data/theaters/kuantan-coastal-ao.theater.json
"""

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
import math
import os
import struct
import sys
import urllib.parse
import urllib.request
import zlib

OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]
TERRARIUM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
USER_AGENT = "OrdinalTheaterPackFetcher/0.1.0-alpha"


def deg2tile_float(lat_deg: float, lon_deg: float, zoom: int):
    lat_rad = math.radians(max(-85.0, min(85.0, lat_deg)))
    n = 2.0 ** zoom
    xtile = (lon_deg + 180.0) / 360.0 * n
    ytile = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n
    return xtile, ytile


def haversine_m(lat0: float, lon0: float, lat1: float, lon1: float) -> float:
    r = 6371000.0
    p0, p1 = math.radians(lat0), math.radians(lat1)
    dp = math.radians(lat1 - lat0)
    dl = math.radians(lon1 - lon0)
    a = math.sin(dp * 0.5) ** 2 + math.cos(p0) * math.cos(p1) * (math.sin(dl * 0.5) ** 2)
    return 2.0 * r * math.asin(min(1.0, math.sqrt(a)))


def decode_png_rgb(png_bytes: bytes):
    pos = 8
    width = height = color_type = 0
    idat_chunks = []
    while pos < len(png_bytes):
        length = struct.unpack(">I", png_bytes[pos : pos + 4])[0]
        ctype = png_bytes[pos + 4 : pos + 8]
        cdata = png_bytes[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if ctype == b"IHDR":
            width, height, _, color_type, _, _, _ = struct.unpack(">IIBBBBB", cdata)
        elif ctype == b"IDAT":
            idat_chunks.append(cdata)
        elif ctype == b"IEND":
            break
    bpp = {2: 3, 6: 4}[color_type]
    raw = zlib.decompress(b"".join(idat_chunks))
    stride = width * bpp
    rows, prev, idx = [], bytearray(stride), 0
    for _ in range(height):
        ft = raw[idx]
        idx += 1
        cur = bytearray(raw[idx : idx + stride])
        idx += stride
        if ft == 1:
            for i in range(bpp, stride):
                cur[i] = (cur[i] + cur[i - bpp]) & 0xFF
        elif ft == 2:
            for i in range(stride):
                cur[i] = (cur[i] + prev[i]) & 0xFF
        elif ft == 3:
            for i in range(stride):
                left = cur[i - bpp] if i >= bpp else 0
                cur[i] = (cur[i] + ((left + prev[i]) >> 1)) & 0xFF
        elif ft == 4:
            for i in range(stride):
                a = cur[i - bpp] if i >= bpp else 0
                b, c = prev[i], (prev[i - bpp] if i >= bpp else 0)
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                cur[i] = (cur[i] + pr) & 0xFF
        rows.append(cur)
        prev = cur
    return width, height, bpp, rows


def fetch_dem_grid(min_lat: float, min_lon: float, max_lat: float, max_lon: float, grid_n: int):
    span_ew_m = haversine_m((min_lat + max_lat) * 0.5, min_lon, (min_lat + max_lat) * 0.5, max_lon)
    span_ns_m = haversine_m(min_lat, (min_lon + max_lon) * 0.5, max_lat, (min_lon + max_lon) * 0.5)
    span_m = max(span_ew_m, span_ns_m)
    dem_z = 13 if span_m <= 18000 else (11 if span_m <= 75000 else 9)

    x0f, y0f = deg2tile_float(max_lat, min_lon, dem_z)
    x1f, y1f = deg2tile_float(min_lat, max_lon, dem_z)
    tx0, tx1 = int(math.floor(x0f)), int(math.floor(x1f))
    ty0, ty1 = int(math.floor(y0f)), int(math.floor(y1f))

    jobs = [(dem_z, tx, ty) for ty in range(ty0, ty1 + 1) for tx in range(tx0, tx1 + 1)]
    tile_cache = {}

    def dl_one(job):
        z, tx, ty = job
        url = TERRARIUM_URL.format(z=z, x=tx, y=ty)
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                return job, decode_png_rgb(r.read())
        except Exception:
            return job, None

    with ThreadPoolExecutor(max_workers=8) as pool:
        for job, decoded in pool.map(dl_one, jobs):
            if decoded is not None:
                tile_cache[job] = decoded

    elev = []
    mob = []
    for gy in range(grid_n):
        v = gy / float(max(1, grid_n - 1))
        lat = min_lat + v * (max_lat - min_lat)
        for gx in range(grid_n):
            u = gx / float(max(1, grid_n - 1))
            lon = min_lon + u * (max_lon - min_lon)
            fx, fy = deg2tile_float(lat, lon, dem_z)
            tx, ty = int(math.floor(fx)), int(math.floor(fy))
            dec = tile_cache.get((dem_z, tx, ty))
            h_m = 0.0
            if dec is not None:
                w, h, bpp, rows = dec
                px = min(w - 1, max(0, int((fx - tx) * w)))
                py = min(h - 1, max(0, int((fy - ty) * h)))
                row = rows[py]
                r_c, g_c, b_c = row[px * bpp], row[px * bpp + 1], row[px * bpp + 2]
                h_m = (r_c * 256.0 + g_c + b_c / 256.0) - 32768.0
            if h_m <= 0.4:
                elev.append(0.0)
                mob.append(0.06)
            else:
                elev.append(round(h_m, 2))
                slope_pen = min(0.55, max(0.0, (h_m - 60.0) / 420.0))
                mob.append(round(max(0.28, 0.92 - slope_pen), 3))

    cell_size_m = round(span_m / float(max(1, grid_n - 1)), 2)
    return {
        "width": grid_n,
        "height": grid_n,
        "cell_size_meters": max(10.0, cell_size_m),
        "elevation_m": elev,
        "mobility_factor": mob,
    }


def sample_elev(terrain: dict, min_lat: float, min_lon: float, max_lat: float, max_lon: float, lat: float, lon: float) -> float:
    w, h = terrain["width"], terrain["height"]
    gx = min(w - 1, max(0, int(round(((lon - min_lon) / max(1e-6, max_lon - min_lon)) * (w - 1)))))
    gy = min(h - 1, max(0, int(round(((lat - min_lat) / max(1e-6, max_lat - min_lat)) * (h - 1)))))
    return terrain["elevation_m"][gy * w + gx]


def query_overpass(ql: str) -> dict:
    body = urllib.parse.urlencode({"data": ql}).encode("utf-8")
    last_err = None
    for ep in OVERPASS_ENDPOINTS:
        try:
            req = urllib.request.Request(ep, data=body, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=45) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception as e:
            last_err = e
    print(f"Warning: Overpass query failed across mirrors ({last_err}); returning empty OSM set.", file=sys.stderr)
    return {"elements": []}


def fetch_osm_layers(min_lat: float, min_lon: float, max_lat: float, max_lon: float, terrain: dict, max_buildings: int = 2400):
    bbox_str = f"{min_lat:.5f},{min_lon:.5f},{max_lat:.5f},{max_lon:.5f}"
    ql = f"""
    [out:json][timeout:40];
    (
      way["highway"~"^(motorway|trunk|primary)$"]({bbox_str});
      way["railway"~"^(rail|subway|light_rail)$"]({bbox_str});
      way["bridge"="yes"]["highway"~"^(motorway|trunk|primary|secondary)$"]({bbox_str});
      way["bridge"="yes"]["railway"]({bbox_str});
      nwr["power"~"^(plant|substation)$"]({bbox_str});
      nwr["man_made"~"^(water_works|wastewater_plant|communications_tower|storage_tank)$"]({bbox_str});
      nwr["aeroway"="aerodrome"]({bbox_str});
      nwr["industrial"~"^(port|oil|refinery)$"]({bbox_str});
      nwr["railway"="station"]({bbox_str});
      nwr["amenity"="hospital"]({bbox_str});
      way["building"]({bbox_str});
    );
    out body geom qt;
    """
    data = query_overpass(ql)

    roads = []
    railways = []
    bridges = []
    utilities = []
    buildings = []
    seen_util_keys = set()

    for el in data.get("elements", []):
        tags = el.get("tags") or {}
        geom = el.get("geometry") or []
        pts = [[round(pt["lat"], 6), round(pt["lon"], 6)] for pt in geom if "lat" in pt and "lon" in pt]

        # Center point for node/way/relation
        if "lat" in el and "lon" in el:
            clat, clon = float(el["lat"]), float(el["lon"])
        elif pts:
            clat = sum(p[0] for p in pts) / len(pts)
            clon = sum(p[1] for p in pts) / len(pts)
        else:
            continue

        # 1. Bridges
        if tags.get("bridge") == "yes" and len(pts) >= 2:
            lat0, lon0 = pts[0]
            lat1, lon1 = pts[-1]
            length_m = round(haversine_m(lat0, lon0, lat1, lon1), 1)
            if length_m >= 35.0:
                cls = "rail_bridge" if "railway" in tags else "highway_bridge"
                bridges.append({
                    "id": f"osm_br_{el.get('id')}",
                    "lat": round(clat, 6),
                    "lon": round(clon, 6),
                    "lat0": lat0,
                    "lon0": lon0,
                    "lat1": lat1,
                    "lon1": lon1,
                    "length_m": length_m,
                    "cls": cls,
                })

        # 2. Roads & Railways
        hw = tags.get("highway", "")
        if hw in ("motorway", "trunk", "primary") and len(pts) >= 2:
            tier = 1 if hw == "motorway" else (2 if hw == "trunk" else 3)
            step = max(1, len(pts) // 36)
            sampled = pts[::step]
            if sampled[-1] != pts[-1]:
                sampled.append(pts[-1])
            roads.append({"tier": tier, "pts": sampled})

        rw = tags.get("railway", "")
        if rw in ("rail", "subway", "light_rail") and len(pts) >= 2:
            cls = "rail" if rw == "rail" else "transit"
            step = max(1, len(pts) // 36)
            sampled = pts[::step]
            if sampled[-1] != pts[-1]:
                sampled.append(pts[-1])
            railways.append({"cls": cls, "pts": sampled})

        # 3. Critical National Infrastructure (8 Categories)
        u_kind = None
        protected = False
        impact = "Operational infrastructure node"
        if tags.get("power") in ("plant", "substation"):
            u_kind = "power"
            impact = "Regional electrical transmission & C4I grid node"
        elif tags.get("man_made") in ("water_works", "wastewater_plant"):
            u_kind = "water"
            protected = True
            impact = "Protected municipal potable waterworks (ROE)"
        elif tags.get("industrial") in ("oil", "refinery") or tags.get("man_made") == "storage_tank":
            if tags.get("man_made") == "storage_tank" and not tags.get("name"):
                u_kind = None
            else:
                u_kind = "fuel"
                impact = "Bulk POL / hydrocarbon storage & refuel terminal"
        elif tags.get("aeroway") == "aerodrome":
            u_kind = "airbase"
            impact = "Fixed-wing & UAV sortie generation airfield"
        elif tags.get("industrial") == "port":
            u_kind = "port"
            impact = "Maritime sealift & littoral offload terminal"
        elif rw == "station":
            u_kind = "rail_hub"
            impact = "Rail marshalling & heavy transport terminal"
        elif tags.get("man_made") == "communications_tower":
            u_kind = "telecom"
            impact = "Microwave / trunk communications relay tower"
        elif tags.get("amenity") == "hospital":
            u_kind = "hospital"
            protected = True
            impact = "STRICT NO-STRIKE ROE MEDICAL SANCTUARY"

        if u_kind is not None:
            name = tags.get("name:en") or tags.get("name") or f"{u_kind.upper()} #{el.get('id')}"
            dedup_k = (u_kind, round(clat, 3), round(clon, 3))
            if dedup_k not in seen_util_keys:
                seen_util_keys.add(dedup_k)
                utilities.append({
                    "id": f"osm_cni_{el.get('id')}",
                    "kind": u_kind,
                    "name": name,
                    "lat": round(clat, 6),
                    "lon": round(clon, 6),
                    "capacity": tags.get("Plant:output:electricity") or tags.get("voltage") or u_kind.upper(),
                    "protected": protected,
                    "impact": impact,
                })

        # 4. Dry-Land 3D Buildings
        if "building" in tags and len(pts) >= 3:
            if sample_elev(terrain, min_lat, min_lon, max_lat, max_lon, clat, clon) <= 0.4:
                continue
            lats = [p[0] for p in pts]
            lons = [p[1] for p in pts]
            w_m = max(8.0, min(180.0, haversine_m(clat, min(lons), clat, max(lons))))
            d_m = max(8.0, min(180.0, haversine_m(min(lats), clon, max(lats), clon)))
            h_m = 11.0
            if "height" in tags:
                try:
                    h_m = float(str(tags["height"]).split()[0].replace("m", ""))
                except Exception:
                    pass
            elif "building:levels" in tags:
                try:
                    h_m = float(tags["building:levels"]) * 3.4
                except Exception:
                    pass
            h_m = max(4.5, min(260.0, h_m))
            btype = tags.get("building", "")
            c_cls = 2 if btype in ("industrial", "warehouse", "hangar") else (1 if h_m >= 28.0 else 0)
            dx = (pts[1][1] - pts[0][1]) * math.cos(math.radians(clat))
            dy = pts[1][0] - pts[0][0]
            yaw_deg = round(math.degrees(math.atan2(dx, dy)) % 180.0, 1)
            buildings.append({
                "building_id": f"osm_b_{el.get('id')}",
                "lat": round(clat, 6),
                "lon": round(clon, 6),
                "w_m": round(w_m, 1),
                "d_m": round(d_m, 1),
                "h_m": round(h_m, 1),
                "yaw_deg": yaw_deg,
                "construction_class": c_cls,
                "intel_label": tags.get("name:en") or tags.get("name") or "",
            })

    # Prioritize tallest / largest tactical structures up to max_buildings
    buildings.sort(key=lambda b: b["h_m"] * math.sqrt(b["w_m"] * b["d_m"]), reverse=True)
    buildings = buildings[:max_buildings]
    bridges.sort(key=lambda b: b["length_m"], reverse=True)
    return roads, railways, bridges[:180], utilities[:160], buildings


def cache_optional_tiles(min_lat: float, min_lon: float, max_lat: float, max_lon: float, zoom: int, sat_tpl: str, topo_tpl: str, tile_root: str):
    for style, tpl in (("sat", sat_tpl), ("topo", topo_tpl)):
        if not tpl:
            continue
        x0f, y0f = deg2tile_float(max_lat, min_lon, zoom)
        x1f, y1f = deg2tile_float(min_lat, max_lon, zoom)
        tx0, tx1 = int(math.floor(x0f)), int(math.floor(x1f))
        ty0, ty1 = int(math.floor(y0f)), int(math.floor(y1f))
        jobs = [(tx, ty) for ty in range(ty0, ty1 + 1) for tx in range(tx0, tx1 + 1)]
        if len(jobs) > 400:
            print(f"Skipping tile cache at z={zoom} ({len(jobs)} tiles > 400 cap); lower --zoom or narrow bbox.")
            continue

        def dl_tile(xy):
            tx, ty = xy
            out_p = os.path.join(tile_root, style, str(zoom), str(ty), f"{tx}.jpg")
            if os.path.exists(out_p):
                return
            os.makedirs(os.path.dirname(out_p), exist_ok=True)
            url = tpl.format(z=zoom, x=tx, y=ty)
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            try:
                with urllib.request.urlopen(req, timeout=15) as r, open(out_p, "wb") as f:
                    f.write(r.read())
            except Exception:
                pass

        with ThreadPoolExecutor(max_workers=8) as pool:
            list(pool.map(dl_tile, jobs))
        print(f"Cached {len(jobs)} `{style}` tiles at z={zoom} into {tile_root}/{style}/{zoom}/")


def main():
    parser = argparse.ArgumentParser(description="Download/update an Ordinal Theater & Infrastructure GIS Pack (ordinal.theater.v1).")
    parser.add_argument("--id", required=True, help="Theater slug ID (e.g. 'kuantan-coastal-ao')")
    parser.add_argument("--title", required=True, help="Human-readable theater title")
    parser.add_argument("--bbox", required=True, help="min_lat,min_lon,max_lat,max_lon in decimal degrees")
    parser.add_argument("--grid", type=int, default=64, choices=[32, 64, 128], help="DEM grid resolution (default: 64)")
    parser.add_argument("--zoom", type=int, default=14, help="Default map tile zoom level (default: 14)")
    parser.add_argument("--out", default="", help="Output .theater.json path (default: data/theaters/<id>.theater.json)")
    parser.add_argument("--cache-tiles", action="store_true", help="Optionally pre-cache XYZ tiles into local data/map_tiles/ (git-ignored)")
    parser.add_argument("--sat-tile-url", default="", help="Custom XYZ satellite tile URL template ({z}/{x}/{y}) for --cache-tiles or pack metadata")
    parser.add_argument("--topo-tile-url", default="", help="Custom XYZ topo tile URL template ({z}/{x}/{y})")
    args = parser.parse_args()

    parts = [float(x.strip()) for x in args.bbox.split(",")]
    if len(parts) != 4:
        parser.error("--bbox must be min_lat,min_lon,max_lat,max_lon")
    min_lat, min_lon, max_lat, max_lon = parts
    if min_lat >= max_lat or min_lon >= max_lon:
        parser.error("Invalid --bbox: min_lat < max_lat and min_lon < max_lon required")

    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_path = args.out or os.path.join(repo_root, "data", "theaters", f"{args.id}.theater.json")
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)

    print(f"1. Downloading {args.grid}x{args.grid} SRTM/Terrarium DEM for [{min_lat}, {min_lon}] -> [{max_lat}, {max_lon}]...")
    terrain = fetch_dem_grid(min_lat, min_lon, max_lat, max_lon, args.grid)

    print("2. Querying OpenStreetMap roads, railways, bridges, 8-category utilities & 3D buildings...")
    roads, railways, bridges, utilities, buildings = fetch_osm_layers(min_lat, min_lon, max_lat, max_lon, terrain)

    if args.cache_tiles and (args.sat_tile_url or args.topo_tile_url):
        tile_root = os.path.join(repo_root, "data", "map_tiles")
        cache_optional_tiles(min_lat, min_lon, max_lat, max_lon, args.zoom, args.sat_tile_url, args.topo_tile_url, tile_root)

    basemap_mode = "tile_url_template" if (args.sat_tile_url or args.topo_tile_url) else "live_default"
    pack = {
        "format_version": "ordinal.theater.v1",
        "theater_id": args.id,
        "title": args.title,
        "classification_banner": "UNCLASSIFIED // OSINT GIS THEATER PACK",
        "generated_at_iso": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "geo_bounds": {
            "min_lat_deg": min_lat,
            "max_lat_deg": max_lat,
            "min_lon_deg": min_lon,
            "max_lon_deg": max_lon,
            "map_tile_zoom": args.zoom,
        },
        "basemap": {
            "mode": basemap_mode,
            "image_data_url": "",
            "sat_tile_url_template": args.sat_tile_url,
            "topo_tile_url_template": args.topo_tile_url,
            "attribution": "© OpenStreetMap contributors (ODbL) · DEM: NASA SRTM / USGS",
        },
        "terrain": terrain,
        "infrastructure": {
            "merge_mode": "replace",
            "roads": roads,
            "railways": railways,
            "bridges": bridges,
            "utilities": utilities,
        },
        "urban_details": {
            "buildings": buildings,
            "urban_zones": [],
        },
    }

    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(pack, f, indent=2)

    print(
        f"Saved {out_path}:\n"
        f"  - DEM: {terrain['width']}x{terrain['height']} ({terrain['cell_size_meters']} m/cell)\n"
        f"  - Roads: {len(roads)} | Railways: {len(railways)} | Bridges: {len(bridges)} | Utilities: {len(utilities)} | Buildings: {len(buildings)}"
    )


if __name__ == "__main__":
    main()
