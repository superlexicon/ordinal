#!/usr/bin/env python3
"""
On-Demand Worldwide / Arbitrary Malaysia GIS Battlebox Generator (`POST /v1/generate-ao`).
Reads a JSON `CustomAoGenerateRequest` from stdin:
  { "title": "...", "min_lat_deg": 2.39, "max_lat_deg": 2.47, "min_lon_deg": 103.80, "max_lon_deg": 103.88, "echelon": 0 }
1. Downloads real Mapzen/SRTM Terrarium DEM tiles for ANY lat/lon box on Earth and resamples to 64x64.
2. Caches Esri World Imagery (`sat`) and World Topo (`topo`) tiles into `<cardinal>/data/map_tiles`.
3. Queries OpenStreetMap 3D building footprints (`dynamic_buildings`) for tactical AOs.
4. Synthesizes an authentic 5-paragraph OPORD, dry-land/littoral Blue & Red multi-domain ORBAT,
   FM 1-02.2 tactical control graphics, Decision Point DP-1, and Synchronization Matrix, outputting
   a ready-to-simulate `MonteCarloRequest` JSON to stdout.
"""

from concurrent.futures import ThreadPoolExecutor
import json
import math
import os
import struct
import sys
import urllib.parse
import urllib.request
import zlib

TILE_ROOT = os.path.join(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")), "data/map_tiles")
STYLES = {
    "sat": "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    "topo": "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
}


def deg2num_float(lat_deg: float, lon_deg: float, zoom: int):
    lat_rad = math.radians(max(-85.0, min(85.0, lat_deg)))
    n = 2.0 ** zoom
    xtile = (lon_deg + 180.0) / 360.0 * n
    ytile = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n
    return xtile, ytile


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


def fetch_dem_tile(job):
    z, tx, ty = job
    url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{tx}/{ty}.png"
    req = urllib.request.Request(url, headers={"User-Agent": "OrdinalCustomAO/2.0"})
    with urllib.request.urlopen(req, timeout=12) as r:
        return (tx, ty), decode_png_rgb(r.read())


def cache_map_tile(job):
    style, tpl, z, ty, tx = job
    out_dir = os.path.join(TILE_ROOT, style, str(z), str(ty))
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, f"{tx}.jpg")
    if os.path.exists(out_path) and os.path.getsize(out_path) > 500:
        return True
    try:
        req = urllib.request.Request(tpl.format(z=z, y=ty, x=tx), headers={"User-Agent": "OrdinalCustomAO/2.0"})
        with urllib.request.urlopen(req, timeout=10) as r:
            data = r.read()
        with open(out_path, "wb") as f:
            f.write(data)
        return True
    except Exception:
        return False


def fetch_osm_buildings(min_lat, min_lon, max_lat, max_lon):
    query = f'[out:json][timeout:5];(way["building"]({min_lat},{min_lon},{max_lat},{max_lon}););out center tags 220;'
    for mirror in ("https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.kumi.systems/api/interpreter"):
        try:
            req = urllib.request.Request(
                mirror,
                data=("data=" + urllib.parse.quote(query)).encode(),
                headers={"User-Agent": "OrdinalCustomAO/2.0"},
            )
            raw = json.loads(urllib.request.urlopen(req, timeout=6).read())
            blds = []
            for el in raw.get("elements", []):
                c = el.get("center")
                if not c:
                    continue
                tags = el.get("tags", {})
                lv = float(tags.get("building:levels", 3) or 3)
                hm = float(str(tags.get("height", lv * 3.5)).split()[0] or (lv * 3.5))
                blds.append({
                    "lat": round(c["lat"], 6),
                    "lon": round(c["lon"], 6),
                    "w_m": 44.0,
                    "d_m": 34.0,
                    "h_m": round(min(130.0, max(7.0, hm)), 1),
                })
            if len(blds) >= 10:
                return blds
        except Exception:
            pass
    return []


def fetch_osm_road_segments(min_lat, min_lon, max_lat, max_lon):
    query = f'[out:json][timeout:5];(way["highway"~"motorway|trunk|primary|secondary"]({min_lat},{min_lon},{max_lat},{max_lon}););out geom 180;'
    for mirror in ("https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.kumi.systems/api/interpreter"):
        try:
            req = urllib.request.Request(
                mirror,
                data=("data=" + urllib.parse.quote(query)).encode(),
                headers={"User-Agent": "OrdinalCustomAO/3.0"},
            )
            raw = json.loads(urllib.request.urlopen(req, timeout=6).read())
            segs = []
            for el in raw.get("elements", []):
                geom = el.get("geometry") or []
                tags = el.get("tags") or {}
                is_br = tags.get("bridge") in ("yes", "viaduct")
                step = max(1, len(geom) // 6)
                pts = [geom[i] for i in range(0, len(geom), step)]
                if geom and pts[-1] != geom[-1]:
                    pts.append(geom[-1])
                for a, b in zip(pts, pts[1:]):
                    segs.append(((a["lat"], a["lon"]), (b["lat"], b["lon"]), is_br))
            if segs:
                return segs
        except Exception:
            pass
    return []


def dist_pt_seg(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    if dx == 0 and dy == 0:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def main():
    cfg = json.loads(sys.stdin.read() or "{}")
    title = cfg.get("title") or "Custom Malaysia Operational Battlebox"
    min_lat = float(cfg.get("min_lat_deg", 2.3900))
    max_lat = float(cfg.get("max_lat_deg", 2.4700))
    min_lon = float(cfg.get("min_lon_deg", 103.8000))
    max_lon = float(cfg.get("max_lon_deg", 103.8800))
    if max_lat <= min_lat + 0.005:
        max_lat = min_lat + 0.06
    if max_lon <= min_lon + 0.005:
        max_lon = min_lon + 0.06

    mid_lat_rad = math.radians((min_lat + max_lat) * 0.5)
    ew_m = (max_lon - min_lon) * 111320.0 * math.cos(mid_lat_rad)
    ns_m = (max_lat - min_lat) * 110574.0
    span_km = max(ew_m, ns_m) / 1000.0
    echelon = int(cfg.get("echelon", 0 if span_km <= 22.0 else (1 if span_km <= 180.0 else 2)))

    # Pick zoom levels keeping tile counts fast (<= 64 tiles) while sharp
    z_dem = 13 if span_km <= 16.0 else (11 if span_km <= 65.0 else (9 if span_km <= 220.0 else 7))
    z_map = 14 if span_km <= 14.0 else (12 if span_km <= 45.0 else (10 if span_km <= 150.0 else 8))

    x0, y0 = deg2num_float(max_lat, min_lon, z_dem)
    x1, y1 = deg2num_float(min_lat, max_lon, z_dem)
    dem_jobs = [(z_dem, tx, ty) for ty in range(int(x0)*0 + int(math.floor(y0)), int(math.floor(y1)) + 1)
                for tx in range(int(math.floor(x0)), int(math.floor(x1)) + 1)]

    mx0, my0 = deg2num_float(max_lat, min_lon, z_map)
    mx1, my1 = deg2num_float(min_lat, max_lon, z_map)
    map_jobs = [
        (st, tpl, z_map, ty, tx)
        for st, tpl in STYLES.items()
        for ty in range(int(math.floor(my0)), int(math.floor(my1)) + 1)
        for tx in range(int(math.floor(mx0)), int(math.floor(mx1)) + 1)
    ]

    with ThreadPoolExecutor(max_workers=12) as pool:
        dem_list = list(pool.map(fetch_dem_tile, dem_jobs))
        list(pool.map(cache_map_tile, map_jobs))

    dem_tiles = dict(dem_list)

    def sample_elev(lat, lon):
        xf, yf = deg2num_float(lat, lon, z_dem)
        tx, ty = int(math.floor(xf)), int(math.floor(yf))
        w, h, bpp, rows = dem_tiles[(tx, ty)]
        px = min(w - 1, max(0, int((xf - tx) * w)))
        py = min(h - 1, max(0, int((yf - ty) * h)))
        r_row = rows[py]
        r, g, b = r_row[px * bpp], r_row[px * bpp + 1], r_row[px * bpp + 2]
        return (r * 256.0 + g + b / 256.0) - 32768.0

    n_max = 128 if span_km <= 45.0 else 80
    if ew_m >= ns_m:
        W = n_max
        cs_tent = ew_m / (W - 1)
        H = max(24, min(128, int(round(ns_m / cs_tent)) + 1))
    else:
        H = n_max
        cs_tent = ns_m / (H - 1)
        W = max(24, min(128, int(round(ew_m / cs_tent)) + 1))
    cell_m = round(((ew_m / (W - 1)) + (ns_m / (H - 1))) * 0.5, 2)
    osm_roads = fetch_osm_road_segments(min_lat, min_lon, max_lat, max_lon) if span_km <= 35.0 else []
    cell_deg = max((max_lat - min_lat) / (H - 1), (max_lon - min_lon) / (W - 1))
    rtol = cell_deg * 1.05
    elevation_m, mobility_factor = [], []
    land_cells_south, land_cells_north = [], []

    for gy in range(H):
        lat = min_lat + (gy / (H - 1)) * (max_lat - min_lat)
        for gx in range(W):
            lon = min_lon + (gx / (W - 1)) * (max_lon - min_lon)
            hv = sample_elev(lat, lon)
            on_br = any(is_b and dist_pt_seg(lon, lat, a[1], a[0], b[1], b[0]) <= rtol for a, b, is_b in osm_roads)
            if on_br:
                elev = max(6.0, round(hv, 2))
                mob = 0.94
            elif hv <= 0.8:
                elev = 0.0
                mob = 0.45 if echelon == 2 else 0.14
            else:
                elev = round(max(1.5, hv), 2)
                on_rd = any((not is_b) and dist_pt_seg(lon, lat, a[1], a[0], b[1], b[0]) <= rtol for a, b, is_b in osm_roads)
                mob = 0.97 if on_rd else (0.48 if elev > 250.0 else (0.68 if elev > 65.0 else 0.84))
                wx, wy = gx * cell_m, gy * cell_m
                if W // 10 <= gx <= (W * 9) // 10:
                    if H // 10 <= gy <= (H * 38) // 100:
                        land_cells_south.append((wx, wy, elev))
                    elif (H * 62) // 100 <= gy <= (H * 9) // 10:
                        land_cells_north.append((wx, wy, elev))
            elevation_m.append(elev)
            mobility_factor.append(mob)

    span_w = (W - 1) * cell_m
    span_h = (H - 1) * cell_m
    # Choose realistic dry-land (or amphibious beachhead) staging & high-ground objective!
    if land_cells_north:
        obj_x, obj_y, _ = sorted(land_cells_north, key=lambda c: -c[2])[min(3, len(land_cells_north) - 1)]
    else:
        obj_x, obj_y = span_w * 0.52, span_h * 0.76

    is_littoral_assault = len(land_cells_south) < 12
    if not is_littoral_assault:
        bx, by, _ = land_cells_south[len(land_cells_south) // 2]
    else:
        bx, by = span_w * 0.46, span_h * 0.20

    dyn_blds = fetch_osm_buildings(min_lat, min_lon, max_lat, max_lon) if span_km <= 18.0 else []
    wpn_base = max(2400.0, span_w * 0.42)
    spd_base = 11.5 if echelon == 0 else 13.5
    horizon = 2700.0 if echelon == 0 else (36000.0 if echelon == 1 else 432000.0)
    dt_sec = 15.0 if echelon == 0 else (180.0 if echelon == 1 else 1800.0)

    req = {
        "master_seed": 20261212,
        "num_rollouts": 10000,
        "dt_sec": dt_sec,
        "horizon_sec": horizon,
        "prefer_gpu": True,
        "scenario": {
            "scenario_id": f"custom_ao_{int(abs(min_lat*100))}_{int(abs(min_lon*100))}",
            "title": f"{title} ({span_km:.1f}km Real GIS AO)",
            "description": f"Dynamically generated real-world GIS Battlebox ({min_lat:.3f}N..{max_lat:.3f}N, {min_lon:.3f}E..{max_lon:.3f}E, cell={cell_m}m, {len(dyn_blds)} OSM 3D buildings).",
            "echelon": echelon,
            "geo_bounds": {
                "min_lat_deg": min_lat,
                "max_lat_deg": max_lat,
                "min_lon_deg": min_lon,
                "max_lon_deg": max_lon,
                "map_tile_zoom": z_map,
                "mgrs_grid_prefix": "47N/48N",
                "building_set_key": "dynamic",
            },
            "opord": {
                "classification_banner": "UNCLASSIFIED // DYNAMIC GIS AO SOFT-TEST",
                "command_role_title": "Combined-Arms Task Force Commander",
                "higher_hq_mission": f"Secure key terrain objective in {title} ({max_lat:.3f}N, {max_lon:.3f}E sector) to control regional approaches.",
                "situation_enemy_mlcoa": "MLCOA: Red defends high-ground approaches with ATGM/mechanized blocking elements and mobile QRF.",
                "situation_enemy_mdcoa": "MDCOA: Red conducts artillery ambush and armored flank counter-attack supported by EW jamming.",
                "mission_statement": f"Task Force Lion establishes overwatch & aviation screen at H+0, maneuvers multi-domain forces across {title}, and seizes OBJ ALPHA.",
                "commanders_intent_purpose": "Dominate key high ground and road/coastal junctions while preserving >65% combat power.",
                "commanders_intent_key_tasks": [
                    "1. Suppress Red objective defenders with precision indirect fires & Apache rotary-wing overwatch.",
                    "2. Synchronize Main Effort assault and flanking amphibious/mechanized pincer.",
                    "3. Retain mobile reserve against Red counter-attack.",
                ],
                "commanders_intent_end_state": "OBJ ALPHA secured, Red QRF defeated, and Blue forces consolidated.",
                "roe_and_constraints": "Standard PID Rules of Engagement; minimize collateral damage in built-up urban areas.",
            },
            "terrain": {
                "width": W,
                "height": H,
                "cell_size_meters": cell_m,
                "elevation_m": elevation_m,
                "mobility_factor": mobility_factor,
            },
            "dynamic_buildings": dyn_blds,
            "objective_x_m": round(obj_x, 1),
            "objective_y_m": round(obj_y, 1),
            "objective_radius_m": round(max(450.0, span_w * 0.075), 1),
            "decision_points": [
                {
                    "dp_id": "DP-1",
                    "phase_name": "Phase II: Mid-Corridor Contact",
                    "trigger_time_sec": round(horizon * 0.22, 1),
                    "title": f"DP-1: Red QRF Counter-Maneuver in {title}",
                    "tactical_dilemma": "Lead assault elements report stiffened Red defensive fire and mobile QRF movement near OBJ ALPHA.",
                    "options": [
                        {
                            "option_id": "ao_dp_a",
                            "label": "Commit AH-64D Apache Flight & Surge Fires",
                            "doctrinal_tradeoff": "Adds aerial Hellfire overwatch over terrain/buildings (+15% breakthrough).",
                            "frago_command": "Deploy Apache attack helicopter and suppress at H+0",
                        },
                        {
                            "option_id": "ao_dp_b",
                            "label": "Commit Amphibious / Mechanized Reserve Flank",
                            "doctrinal_tradeoff": "Increases objective mass (+12% shock power), committing reserve.",
                            "frago_command": "Deploy Hunter mech and advance at H+1m",
                        },
                    ],
                }
            ],
            "units": [
                {
                    "unit_id": "blue_sbf_armor",
                    "callsign": "Saber-1 (Leopard 2SG Overwatch Plt)",
                    "sidc": "10031000131205000000",
                    "faction": 0,
                    "domain": 1 if is_littoral_assault else 0,
                    "pos_x_m": round(max(200.0, bx - span_w * 0.12), 1),
                    "pos_y_m": round(by, 1),
                    "initial_strength": 125.0,
                    "max_speed_mps": spd_base,
                    "weapon_range_m": round(wpn_base * 1.15, 1),
                    "sensor_range_m": round(wpn_base * 1.45, 1),
                    "ammo_stock": 125.0,
                    "fuel_stock": 130.0,
                    "direct_fire_lethality": 0.125,
                    "salvo_size": 0,
                    "salvo_p_hit": 0.0,
                    "intercept_capacity": 0,
                    "intercept_p_kill": 0.0,
                    "armor_resilience": 1.70,
                },
                {
                    "unit_id": "blue_fires_bty",
                    "callsign": "Hammer-3 (120mm / HIMARS Fires)",
                    "sidc": "10031000131303000000",
                    "faction": 0,
                    "domain": 4 if is_littoral_assault else 0,
                    "pos_x_m": round(min(span_w - 200.0, bx + span_w * 0.10), 1),
                    "pos_y_m": round(max(150.0, by - span_h * 0.06), 1),
                    "initial_strength": 105.0,
                    "max_speed_mps": spd_base * 0.7,
                    "weapon_range_m": round(span_w * 0.95, 1),
                    "sensor_range_m": round(span_w * 0.75, 1),
                    "ammo_stock": 150.0,
                    "fuel_stock": 130.0,
                    "direct_fire_lethality": 0.05,
                    "salvo_size": 16,
                    "salvo_p_hit": 0.48,
                    "intercept_capacity": 14,
                    "intercept_p_kill": 0.72,
                    "armor_resilience": 1.30,
                },
                {
                    "unit_id": "blue_main_assault",
                    "callsign": "Vanguard-6 (Hunter / Amphib Assault — ME)",
                    "sidc": "10031000141211000000",
                    "faction": 0,
                    "domain": 1,
                    "pos_x_m": round(bx, 1),
                    "pos_y_m": round(by, 1),
                    "initial_strength": 145.0,
                    "max_speed_mps": spd_base * 1.1,
                    "weapon_range_m": round(wpn_base, 1),
                    "sensor_range_m": round(wpn_base * 1.35, 1),
                    "ammo_stock": 135.0,
                    "fuel_stock": 145.0,
                    "direct_fire_lethality": 0.125,
                    "salvo_size": 0,
                    "salvo_p_hit": 0.0,
                    "intercept_capacity": 0,
                    "intercept_p_kill": 0.0,
                    "armor_resilience": 1.54,
                },
                {
                    "unit_id": "blue_apache_air",
                    "callsign": "Eagle-9 (AH-64D Apache Helo Flight)",
                    "sidc": "10030100001102000000",
                    "faction": 0,
                    "domain": 2,
                    "pos_x_m": round(max(200.0, bx - span_w * 0.16), 1),
                    "pos_y_m": round(max(150.0, by - span_h * 0.04), 1),
                    "initial_strength": 100.0,
                    "max_speed_mps": spd_base * 2.4,
                    "weapon_range_m": round(wpn_base * 1.35, 1),
                    "sensor_range_m": round(wpn_base * 1.8, 1),
                    "ammo_stock": 130.0,
                    "fuel_stock": 160.0,
                    "direct_fire_lethality": 0.12,
                    "salvo_size": 8,
                    "salvo_p_hit": 0.58,
                    "intercept_capacity": 0,
                    "intercept_p_kill": 0.0,
                    "armor_resilience": 1.26,
                },
                {
                    "unit_id": "red_obj_defender",
                    "callsign": "Red Objective Strongpoint",
                    "sidc": "10061000131204000000",
                    "faction": 1,
                    "domain": 0,
                    "pos_x_m": round(obj_x, 1),
                    "pos_y_m": round(obj_y, 1),
                    "initial_strength": 68.0,
                    "max_speed_mps": 4.0,
                    "weapon_range_m": round(wpn_base, 1),
                    "sensor_range_m": round(wpn_base * 1.3, 1),
                    "ammo_stock": 120.0,
                    "fuel_stock": 100.0,
                    "direct_fire_lethality": 0.082,
                    "salvo_size": 0,
                    "salvo_p_hit": 0.0,
                    "intercept_capacity": 6,
                    "intercept_p_kill": 0.42,
                    "armor_resilience": 1.28,
                },
                {
                    "unit_id": "red_mobile_qrf",
                    "callsign": "Red Mobile Armored QRF",
                    "sidc": "10061000141205000000",
                    "faction": 1,
                    "domain": 0,
                    "pos_x_m": round(min(span_w - 300.0, obj_x + span_w * 0.16), 1),
                    "pos_y_m": round(min(span_h - 300.0, obj_y + span_h * 0.10), 1),
                    "initial_strength": 72.0,
                    "max_speed_mps": spd_base * 0.85,
                    "weapon_range_m": round(wpn_base * 0.95, 1),
                    "sensor_range_m": round(wpn_base * 1.2, 1),
                    "ammo_stock": 120.0,
                    "fuel_stock": 120.0,
                    "direct_fire_lethality": 0.080,
                    "salvo_size": 0,
                    "salvo_p_hit": 0.0,
                    "intercept_capacity": 0,
                    "intercept_p_kill": 0.0,
                    "armor_resilience": 1.30,
                },
            ],
            "landmarks": [
                {"label": "Blue Assembly / LD", "pos_x_m": round(bx, 1), "pos_y_m": round(by, 1)},
                {"label": f"OBJ ALPHA ({title})", "pos_x_m": round(obj_x, 1), "pos_y_m": round(obj_y, 1)},
            ],
        },
        "plan": {
            "plan_id": "plan_custom_ao_alpha",
            "coa_name": f"COA Alpha: Multi-Domain Assault on {title}",
            "main_effort_unit_id": "blue_main_assault",
            "reserve_unit_id": "blue_sbf_armor",
            "sync_matrix": [
                {
                    "task_id": "ao1_fires_prep",
                    "assigned_unit_id": "blue_fires_bty",
                    "kind": 4,
                    "earliest_start_sec": 0.0,
                    "depends_on_task_ids": [],
                    "c2_delay_sec": 10.0,
                    "target_x_m": 0.0,
                    "target_y_m": 0.0,
                    "waypoints_xy_m": [],
                    "target_unit_id": "red_obj_defender",
                    "expected_duration_sec": round(horizon * 0.25, 1),
                    "weibull_shape_k": 2.2,
                },
                {
                    "task_id": "ao2_main_assault",
                    "assigned_unit_id": "blue_main_assault",
                    "kind": 1,
                    "earliest_start_sec": round(dt_sec * 2.0, 1),
                    "depends_on_task_ids": [],
                    "c2_delay_sec": 15.0,
                    "target_x_m": round(obj_x, 1),
                    "target_y_m": round(obj_y, 1),
                    "waypoints_xy_m": [],
                    "target_unit_id": "",
                    "expected_duration_sec": round(horizon * 0.5, 1),
                    "weibull_shape_k": 2.2,
                },
                {
                    "task_id": "ao3_apache_flank",
                    "assigned_unit_id": "blue_apache_air",
                    "kind": 1,
                    "earliest_start_sec": round(dt_sec * 1.0, 1),
                    "depends_on_task_ids": [],
                    "c2_delay_sec": 10.0,
                    "target_x_m": round(max(200.0, obj_x - span_w * 0.08), 1),
                    "target_y_m": round(max(200.0, obj_y - span_h * 0.05), 1),
                    "waypoints_xy_m": [[round(max(200.0, bx - span_w * 0.20), 1), round((by + obj_y) * 0.5, 1)]],
                    "target_unit_id": "",
                    "expected_duration_sec": round(horizon * 0.4, 1),
                    "weibull_shape_k": 2.2,
                },
                {
                    "task_id": "ao4_armor_bound",
                    "assigned_unit_id": "blue_sbf_armor",
                    "kind": 1,
                    "earliest_start_sec": round(dt_sec * 6.0, 1),
                    "depends_on_task_ids": [],
                    "c2_delay_sec": 15.0,
                    "target_x_m": round(obj_x, 1),
                    "target_y_m": round(obj_y, 1),
                    "waypoints_xy_m": [],
                    "target_unit_id": "",
                    "expected_duration_sec": round(horizon * 0.55, 1),
                    "weibull_shape_k": 2.2,
                },
            ],
            "control_graphics": [
                {
                    "graphic_id": "ao_ld",
                    "graphic_kind": "LINE_OF_DEPARTURE",
                    "label": "LD / LC ALPHA",
                    "faction": 0,
                    "points_xy_m": [[round(span_w * 0.12, 1), round(by + span_h * 0.05, 1)], [round(span_w * 0.88, 1), round(by + span_h * 0.05, 1)]],
                },
                {
                    "graphic_id": "ao_pl1",
                    "graphic_kind": "PHASE_LINE",
                    "label": "PL SILVER",
                    "faction": 0,
                    "points_xy_m": [[round(span_w * 0.10, 1), round((by + obj_y) * 0.52, 1)], [round(span_w * 0.90, 1), round((by + obj_y) * 0.52, 1)]],
                },
                {
                    "graphic_id": "ao_axis",
                    "graphic_kind": "AXIS_MAIN_EFFORT",
                    "label": "MAIN EFFORT",
                    "faction": 0,
                    "points_xy_m": [[round(bx, 1), round(by, 1)], [round((bx + obj_x) * 0.5, 1), round((by + obj_y) * 0.5, 1)], [round(obj_x, 1), round(obj_y, 1)]],
                },
                {
                    "graphic_id": "ao_obj",
                    "graphic_kind": "OBJECTIVE_OVAL",
                    "label": "OBJ ALPHA",
                    "faction": 0,
                    "points_xy_m": [[round(obj_x, 1), round(obj_y, 1)]],
                },
            ],
        },
    }
    sys.stdout.write(json.dumps(req))


if __name__ == "__main__":
    main()
