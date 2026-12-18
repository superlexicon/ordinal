// MIL-STD-2525D / NATO APP-6D Vector Symbol Generator &
// 2048x2048 Georeferenced Satellite/Topo Tile + MGRS Grid + FM 1-02.2 Tactical Graphics Draping Engine

export function classifyUnitBranch(spec) {
  const sidc = String(spec?.sidc || '');
  const name = String(spec?.callsign || '').toLowerCase();
  const cClass = Number(spec?.combat_class ?? 0);
  if (spec.domain === 5 || cClass === 11 || sidc.startsWith('100335') || sidc.startsWith('100635')) return 'SUBSURFACE';
  if (sidc.includes('0100001104') || /\b(drone|uav|uas|heron|hermes|reaper|mq-9|rq-4|global hawk|wz-7|orlan|tb2|bayraktar|fpv|skyblade|veloce|harop|lancet|shahed)\b/i.test(name)) return 'DRONE_SWARM';
  if (((spec.capability_flags || 0) & 1) || cClass === 12 || /\b(aew|caew|awacs|g550|wedgetail|hawkeye|erieye|globaleye)\b/i.test(name)) return 'AEWC_AIR';
  if (spec.domain === 3 || cClass === 9 || sidc.includes('0100001101')) return 'FIXED_AIR';
  if (spec.domain === 2 || cClass === 8 || sidc.includes('0100')) return 'ROTARY_AIR';
  if (spec.domain === 4 || cClass === 10 || sidc.includes('330000')) return 'NAVAL';
  if (sidc.includes('1407') || /\b(sapper|engr|engineer|bridging|m3g|breach|avlb|aev)\b/i.test(name)) return 'ENGINEER';
  if (cClass === 7 || sidc.includes('1636') || /\b(supply|css|convoy|farp|lrp|quartermaster|support cmd)\b/i.test(name)) return 'SUSTAINMENT';
  if (cClass === 6 || (spec.intercept_capacity || 0) >= 16) return 'AIR_DEFENSE';
  if ((spec.salvo_size || 0) >= 14 || (cClass === 5 && /\b(himars|mlrs|astros|grad|smerch|tornado|phl|chunmoo|puls|pinaka|rocket)\b/i.test(name))) return 'ROCKET_ARTY';
  if (cClass === 5 || (spec.salvo_size || 0) > 0) return 'MORTAR_ARTY';

  const isAntiTankInf = cClass === 4 || /\b(anti-tank|atgm|javelin|spike team|kornet|milan|tow team|strongpoint)\b/i.test(name);
  if (!isAntiTankInf && (cClass === 3 || /\b(tank|mbt|leopard|abrams|pt-91|pendekar|t-72|t-80|t-90|ztz|type 99|type 96|merkava|challenger|leclerc|altay|\d+\w*\s+sar)\b/i.test(name))) {
    return 'ARMOR';
  }

  const hasIfvCarrier = /\b(bionix|hunter|terrex|bronco|bradley|stryker|bmp|btr|gempita|adnan|ifv|apc|icv|afv|mechanized|mech\b|motorized|motor\s+rifle|cv90|puma|marder|vbci|boxer|pandur|patria|lav|aav|zbd|zbl)\b/i.test(name);
  const isFootInf = cClass === 1 || isAntiTankInf || /\b(light inf|foot|rifle|sir\b|gds|guards|commando|cdo|airborne|paratroop|marine|ranger|jungle|garrison|sniper|recce|recon|scout|lrrp)\b/i.test(name);

  if (isFootInf && !hasIfvCarrier) return 'INFANTRY';
  if (cClass === 2 || hasIfvCarrier) return 'MECH_INF';
  if ((spec.armor_resilience || 1) >= 1.68) return 'ARMOR';
  return 'INFANTRY';
}

export function echelonAmplifier(spec) {
  const sidc = spec.sidc || '';
  const code = sidc.slice(8, 10);
  if (code === '13') return '•••'; // Platoon
  if (code === '14') return 'I';   // Company / Battery
  if (code === '16') return 'II';  // Battalion
  if (code === '18') return 'X';   // Brigade
  if (code === '21') return 'XXX'; // Corps / Joint Task Force
  if (spec.initial_strength >= 120) return 'I';
  return '•••';
}

/**
 * Standardized Military ACE / LACE Report Color Codes (FM 4-0 / ATP 3-90.5 / NATO LOGFAS):
 * - GREEN (>= 80%): Combat Effective / Full Operational Capability
 * - AMBER (60% - 79%): Combat Effective with Minor Degradation
 * - RED   (40% - 59%): Combat Degraded — Requires Immediate Resupply / Reconstitution
 * - BLACK (< 40% or Winchester/Zero): Combat Ineffective / Catastrophic Depletion
 */
export function resolveLaceColorTier(pct, forceBlack = false) {
  const p = Math.max(0, Math.min(140, Number(pct ?? 100)));
  if (forceBlack || p < 40) {
    return { code: 'BLK', label: 'BLACK', pct: Math.round(p), bg: '#09090b', border: '#f43f5e', fg: '#ffffff', bar: '#18181b' };
  }
  if (p < 60) {
    return { code: 'RED', label: 'RED', pct: Math.round(p), bg: '#dc2626', border: '#fca5a5', fg: '#ffffff', bar: '#dc2626' };
  }
  if (p < 80) {
    return { code: 'AMB', label: 'AMBER', pct: Math.round(p), bg: '#eab308', border: '#fef08a', fg: '#09090b', bar: '#eab308' };
  }
  return { code: 'GRN', label: 'GREEN', pct: Math.round(p), bg: '#16a34a', border: '#86efac', fg: '#ffffff', bar: '#16a34a' };
}

export function computeUnitLaceReport({
  spec = {},
  pose = null,
  healthRatio = 1.0,
  staminaRatio = 1.0,
  baseAmmo = 0,
  baseFuel = 0,
} = {}) {
  const refAmmo = Math.max(15, Number(baseAmmo || spec.original_ammo_stock || spec.ammo_stock || 100));
  const refFuel = Math.max(15, Number(baseFuel || spec.original_fuel_stock || spec.fuel_stock || 100));
  const curAmmo = Number(pose?.ammo ?? spec.ammo_stock ?? refAmmo);
  const curFuel = Number(pose?.fuel ?? spec.fuel_stock ?? refFuel);
  const hpClamped = Math.max(0, Math.min(1.0, Number(healthRatio ?? 1.0)));
  const stamClamped = Math.max(0, Math.min(1.0, Number(staminaRatio ?? 1.0)));
  const supRaw = pose?.suppression;
  const supNum = (supRaw === 2 || supRaw === 'Broken') ? 2 : ((supRaw === 1 || supRaw === 'Pinned') ? 1 : 0);

  const lPct = (curFuel / refFuel) * 100;
  const aPct = (curAmmo / refAmmo) * 100;
  const cPct = hpClamped * 100;
  const ePct = Math.max(0, (hpClamped * 0.56 + stamClamped * 0.44) * 100 - (supNum === 2 ? 22 : (supNum === 1 ? 10 : 0)));

  const L = resolveLaceColorTier(lPct, curFuel <= 1.0);
  const A = resolveLaceColorTier(aPct, curAmmo <= 0.8);
  const C = resolveLaceColorTier(cPct, cPct <= 5.0);
  const E = resolveLaceColorTier(ePct, cPct <= 5.0);
  const worstPct = Math.min(L.pct, A.pct, C.pct, E.pct);
  const overall = resolveLaceColorTier(worstPct, L.code === 'BLK' || A.code === 'BLK' || C.code === 'BLK' || E.code === 'BLK');
  return {
    L, A, C, E, overall,
    key: `${L.code}_${A.code}_${C.code}_${E.code}_${Math.round(cPct / 5)}`,
  };
}

/**
 * Generates an authentic MIL-STD-2525D / NATO APP-6D SVG string (Friendly Blue Rectangle / Hostile Red Diamond)
 * paired with Standardized 4-Tier Military LACE (Liquids, Ammo, Casualties, Equipment) color cells.
 */
export function buildMilStd2525Svg(spec, healthRatio = 1.0, isMainEffort = false, staminaRatio = 1.0, lace = null) {
  const isBlue = spec.faction === 0;
  const branch = classifyUnitBranch(spec);
  const ech = echelonAmplifier(spec);
  const fill = isBlue ? 'rgba(125, 211, 252, 0.92)' : 'rgba(252, 165, 165, 0.92)';
  const stroke = '#0f172a';
  const laceRep = lace || computeUnitLaceReport({ spec, healthRatio, staminaRatio });
  const hpTier = laceRep.C;

  const isAir = branch === 'ROTARY_AIR' || branch === 'FIXED_AIR' || branch === 'AEWC_AIR' || branch === 'DRONE_SWARM';
  const isSub = branch === 'SUBSURFACE';
  // Frame geometry inside 56x48 viewBox (MIL-STD-2525D Air Upper-Arch, Subsurface Lower-Trough vs Surface Rectangle/Diamond)
  const frameSvg = isSub
    ? (isBlue
      ? `<path d="M10,13 L10,29 A18,13 0 0,0 46,29 L46,13" fill="${fill}" stroke="${stroke}" stroke-width="2.2"/>`
      : `<path d="M10,13 L10,28 L28,41 L46,28 L46,13" fill="${fill}" stroke="${stroke}" stroke-width="2.2"/>`)
    : isAir
    ? (isBlue
      ? `<path d="M10,39 L10,23 A18,13 0 0,1 46,23 L46,39" fill="${fill}" stroke="${stroke}" stroke-width="2.2"/>`
      : `<path d="M10,39 L10,24 L28,11 L46,24 L46,39" fill="${fill}" stroke="${stroke}" stroke-width="2.2"/>`)
    : (isBlue
      ? `<rect x="8" y="13" width="40" height="26" fill="${fill}" stroke="${stroke}" stroke-width="2.2"/>`
      : `<polygon points="28,10 49,26 28,42 7,26" fill="${fill}" stroke="${stroke}" stroke-width="2.2"/>`);

  let iconSvg = '';
  if (branch === 'DRONE_SWARM') {
    iconSvg = `<line x1="20" y1="21" x2="36" y2="33" stroke="${stroke}" stroke-width="2"/><line x1="36" y1="21" x2="20" y2="33" stroke="${stroke}" stroke-width="2"/><circle cx="20" cy="21" r="2.8" fill="none" stroke="${stroke}" stroke-width="1.6"/><circle cx="36" cy="21" r="2.8" fill="none" stroke="${stroke}" stroke-width="1.6"/><circle cx="20" cy="33" r="2.8" fill="none" stroke="${stroke}" stroke-width="1.6"/><circle cx="36" cy="33" r="2.8" fill="none" stroke="${stroke}" stroke-width="1.6"/>`;
  } else if (branch === 'ROTARY_AIR') {
    iconSvg = `<polygon points="16,22 28,27 16,32" fill="${stroke}"/><polygon points="40,22 28,27 40,32" fill="${stroke}"/><line x1="28" y1="19" x2="28" y2="35" stroke="${stroke}" stroke-width="2"/>`;
  } else if (branch === 'FIXED_AIR') {
    iconSvg = `<polygon points="28,16 41,32 28,28 15,32" fill="${stroke}"/>`;
  } else if (branch === 'AEWC_AIR') {
    iconSvg = `<polygon points="28,18 40,32 28,28 16,32" fill="${stroke}"/><ellipse cx="28" cy="21" rx="8.5" ry="2.6" fill="none" stroke="${stroke}" stroke-width="1.9"/>`;
  } else if (branch === 'SUBSURFACE') {
    iconSvg = `<ellipse cx="28" cy="26" rx="11.5" ry="4.2" fill="${stroke}"/><rect x="25" y="18" width="5.5" height="5" fill="${stroke}"/><line x1="27.8" y1="15" x2="27.8" y2="18.5" stroke="${stroke}" stroke-width="1.6"/>`;
  } else if (branch === 'INFANTRY') {
    const isAtgm = Number(spec?.combat_class) === 4 || /\b(atgm|anti-tank|javelin|spike|kornet)\b/i.test(spec?.callsign || '');
    iconSvg = (isBlue
      ? `<line x1="8" y1="13" x2="48" y2="39" stroke="${stroke}" stroke-width="2.2"/><line x1="48" y1="13" x2="8" y2="39" stroke="${stroke}" stroke-width="2.2"/>`
      : `<line x1="17" y1="18" x2="39" y2="34" stroke="${stroke}" stroke-width="2.2"/><line x1="39" y1="18" x2="17" y2="34" stroke="${stroke}" stroke-width="2.2"/>`)
      + (isAtgm ? `<path d="M22,36 L28,17 L34,36" fill="none" stroke="${stroke}" stroke-width="1.9"/>` : '');
  } else if (branch === 'ARMOR') {
    iconSvg = `<rect x="16" y="20" width="24" height="12" rx="6" ry="6" fill="none" stroke="${stroke}" stroke-width="2.2"/>`;
  } else if (branch === 'MECH_INF') {
    // MIL-STD-2525D / APP-6D: Wheeled Motorized Infantry = Crossed Rifles + 3 Lower Wheel Circles; Tracked Mechanized Infantry = Crossed Rifles + Armor Track Oval
    const isWheeledMotor = /\b(terrex|stryker|btr|gempita|boxer|vbci|patria|pandur|lav|zbl|8x8|motor|icv)\b/i.test(spec?.callsign || '');
    const riflesSvg = isBlue
      ? `<line x1="8" y1="13" x2="48" y2="39" stroke="${stroke}" stroke-width="1.9"/><line x1="48" y1="13" x2="8" y2="39" stroke="${stroke}" stroke-width="1.9"/>`
      : `<line x1="17" y1="18" x2="39" y2="34" stroke="${stroke}" stroke-width="1.9"/><line x1="39" y1="18" x2="17" y2="34" stroke="${stroke}" stroke-width="1.9"/>`;
    iconSvg = riflesSvg + (isWheeledMotor
      ? `<circle cx="20" cy="35.8" r="2.1" fill="none" stroke="${stroke}" stroke-width="1.7"/><circle cx="28" cy="35.8" r="2.1" fill="none" stroke="${stroke}" stroke-width="1.7"/><circle cx="36" cy="35.8" r="2.1" fill="none" stroke="${stroke}" stroke-width="1.7"/>`
      : `<rect x="17" y="20" width="22" height="12" rx="6" ry="6" fill="none" stroke="${stroke}" stroke-width="2.0"/>`);
  } else if (branch === 'MORTAR_ARTY') {
    iconSvg = `<circle cx="28" cy="27" r="4.5" fill="${stroke}"/><path d="M28,16 L28,22 M25,19 L28,16 L31,19" fill="none" stroke="${stroke}" stroke-width="1.8"/>`;
  } else if (branch === 'ROCKET_ARTY') {
    iconSvg = `<circle cx="28" cy="28" r="4.2" fill="${stroke}"/><path d="M22,20 L28,15 L34,20 M22,24 L28,19 L34,24" fill="none" stroke="${stroke}" stroke-width="1.8"/>`;
  } else if (branch === 'ENGINEER') {
    iconSvg = `<path d="M16,32 L16,22 L40,22 L40,32 M28,22 L28,32" fill="none" stroke="${stroke}" stroke-width="2.3"/>`;
  } else if (branch === 'AIR_DEFENSE') {
    iconSvg = `<path d="M13,37 Q28,21 43,37" fill="none" stroke="${stroke}" stroke-width="2.3"/><text x="28" y="26" font-size="7.5" font-weight="800" text-anchor="middle" fill="${stroke}">AD</text>`;
  } else if (branch === 'SUSTAINMENT') {
    iconSvg = `<line x1="9" y1="33" x2="47" y2="33" stroke="${stroke}" stroke-width="2.2"/><text x="28" y="28" font-size="8" font-weight="800" text-anchor="middle" fill="${stroke}">CSS</text>`;
  } else if (branch === 'NAVAL') {
    iconSvg = `<path d="M28,17 L28,34 M22,22 L34,22 M20,30 Q28,37 36,30" fill="none" stroke="${stroke}" stroke-width="2.1"/>`;
  }

  const meStar = isMainEffort
    ? `<text x="51" y="12" font-size="11" font-weight="900" text-anchor="middle" fill="#facc15">★</text>`
    : '';

  const laceCells = [
    ['L', laceRep.L, 7.2],
    ['A', laceRep.A, 17.8],
    ['C', laceRep.C, 28.4],
    ['E', laceRep.E, 39.0],
  ].map(([ch, t, x]) => (
    `<rect x="${x}" y="43.5" width="9.8" height="8.8" rx="1.8" fill="${t.bg}" stroke="${t.border}" stroke-width="0.9"/>` +
    `<text x="${(x + 4.9).toFixed(1)}" y="50.3" font-family="Inter,system-ui,sans-serif" font-size="6.8" font-weight="900" text-anchor="middle" fill="${t.fg}">${ch}</text>`
  )).join('');

  return `<svg width="40" height="39" viewBox="0 0 56 54" xmlns="http://www.w3.org/2000/svg">
    <text x="28" y="10" font-family="Inter,sans-serif" font-size="9.5" font-weight="900" text-anchor="middle" fill="#f8fafc" stroke="#000" stroke-width="0.4">${ech}</text>
    ${meStar}
    ${frameSvg}
    ${iconSvg}
    <rect x="7.2" y="40.2" width="41.6" height="2.4" rx="1.1" fill="#0f172a" stroke="#000" stroke-width="0.4"/>
    <rect x="7.2" y="40.2" width="${Math.max(2, Math.round(41.6 * Math.min(1, Math.max(0, healthRatio))))}" height="2.4" rx="1.1" fill="${hpTier.bg}" stroke="${hpTier.code === 'BLK' ? '#f43f5e' : 'none'}" stroke-width="0.5"/>
    ${laceCells}
  </svg>`;
}

function deg2tileFloat(latDeg, lonDeg, zoom) {
  const latRad = (latDeg * Math.PI) / 180;
  const n = Math.pow(2, zoom);
  const x = ((lonDeg + 180) / 360) * n;
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { x, y };
}

function loadImage(url, fallbackUrl = null) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      if (fallbackUrl) {
        const img2 = new Image();
        img2.crossOrigin = 'anonymous';
        img2.onload = () => resolve(img2);
        img2.onerror = () => resolve(null);
        img2.src = fallbackUrl;
      } else {
        resolve(null);
      }
    };
    img.src = url;
  });
}

function loadMapTileWithEsriFallback(styleSlug, z, ty, tx) {
  const localUrl = `/v1/map-tile/${styleSlug}/${z}/${ty}/${tx}.jpg`;
  const customTpl =
    typeof window !== 'undefined'
      ? (styleSlug === 'topo' ? window.ORDINAL_TOPO_TILE_URL : window.ORDINAL_SAT_TILE_URL)
      : '';
  if (customTpl && typeof customTpl === 'string') {
    const remoteUrl = customTpl
      .replace('{z}', String(z))
      .replace('{y}', String(ty))
      .replace('{x}', String(tx));
    return loadImage(localUrl, remoteUrl);
  }
  const svc = styleSlug === 'topo' ? 'World_Topo_Map' : 'World_Imagery';
  const esriCorsUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/${svc}/MapServer/tile/${z}/${ty}/${tx}`;
  return loadImage(localUrl, esriCorsUrl);
}

/**
 * Stitches real cached Satellite or 1:25k/1:50k Topographic Web-Mercator (EPSG:3857) map tiles,
 * reprojects them strip-by-strip into linear Geodetic (EPSG:4326 / Cardinal metric) space,
 * registers Cardinal's numerical WxH heatmaps to exact mesh vertices (eliminating half-cell drift),
 * and paints isotropic MGRS grids & FM 1-02.2 Tactical Control Measures onto a true-aspect CWxCH canvas.
 */
export async function renderDoctrinalMapCanvas({
  scenario,
  plan,
  mapStyle = 'sat', // 'sat' | 'topo' | 'relief'
  heatmapMode = 'none', // 'none' | 'risk' | 'arrival'
  latestResponse = null,
  showMgrsGrid = true,
  showControlGraphics = true,
  urbanBuildings = null,
  urbanZones = null,
  infraOverlay = null,
}) {
  const t = scenario.terrain;
  const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
  const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);
  const gb = scenario.geo_bounds;

  // True-aspect canvas dimensions matching Cardinal's physical metric span (spanW : spanH)
  // Upgrade Singapore-Johor 109km overview from z=11 (76m/px) to pre-cached z=12 (38m/px) on 3072px Ultra-HD canvas!
  const isSgJohorOverview = gb && gb.map_tile_zoom === 11 && gb.min_lat_deg >= 1.20 && gb.max_lat_deg <= 2.15 && gb.min_lon_deg >= 103.15 && gb.max_lon_deg <= 104.22;
  const effBaseZoom = isSgJohorOverview ? 12 : (gb?.map_tile_zoom || 0);
  const MAX_DIM = (gb && gb.map_tile_zoom >= 15) ? 4096 : (isSgJohorOverview ? 3072 : 2048);
  const aspect = spanW / spanH;
  const CW = aspect >= 1
    ? MAX_DIM
    : Math.max(512, Math.round((MAX_DIM * aspect) / 4) * 4);
  const CH = aspect >= 1
    ? Math.max(512, Math.round((MAX_DIM / aspect) / 4) * 4)
    : MAX_DIM;

  const cv = document.createElement('canvas');
  cv.width = CW;
  cv.height = CH;
  const ctx = cv.getContext('2d');

  // 1. Base Layer: Proprietary Georeferenced Raster Map Sheet OR Real Satellite / Topographic Map Tiles
  let drewRealTiles = false;
  const customMapImg =
    (typeof window !== 'undefined' && window.ORDINAL_PROPRIETARY_BASEMAP_IMAGE) || null;
  if (mapStyle !== 'relief' && customMapImg) {
    ctx.drawImage(customMapImg, 0, 0, CW, CH);
    drewRealTiles = true;
  } else if (mapStyle !== 'relief' && gb && effBaseZoom > 0 && gb.max_lat_deg > gb.min_lat_deg) {
    const z = effBaseZoom;
    const tl = deg2tileFloat(gb.max_lat_deg, gb.min_lon_deg, z);
    const br = deg2tileFloat(gb.min_lat_deg, gb.max_lon_deg, z);
    const tx0 = Math.floor(tl.x), tx1 = Math.floor(br.x);
    const ty0 = Math.floor(tl.y), ty1 = Math.floor(br.y);
    const tileSpanX = Math.max(1e-6, br.x - tl.x);
    const tileSpanY = Math.max(1e-6, br.y - tl.y);

    const promises = [];
    const styleSlug = mapStyle === 'topo' ? 'topo' : 'sat';
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        promises.push(loadMapTileWithEsriFallback(styleSlug, z, ty, tx).then(img => ({ img, tx, ty })));
      }
    }
    const loaded = await Promise.all(promises);

    // Stitch Web-Mercator (EPSG:3857) tiles onto offscreen Mercator buffer first
    const mercCv = document.createElement('canvas');
    mercCv.width = CW;
    mercCv.height = CH;
    const mercCtx = mercCv.getContext('2d');

    loaded.forEach(({ img, tx, ty }) => {
      if (!img) return;
      drewRealTiles = true;
      const dx0 = ((tx - tl.x) / tileSpanX) * CW;
      const dy0 = ((ty - tl.y) / tileSpanY) * CH;
      const dw = (1 / tileSpanX) * CW + 1.5;
      const dh = (1 / tileSpanY) * CH + 1.5;
      mercCtx.drawImage(img, dx0, dy0, dw, dh);
    });

    if (drewRealTiles) {
      // Reproject 64 horizontal latitude strips from Web-Mercator Y to linear Geodetic Y
      // so coastlines, rivers & roads reconcile sub-pixel with SRTM DEM & 3D buildings at any latitude.
      const STRIPS = 64;
      const latSpan = gb.max_lat_deg - gb.min_lat_deg;
      for (let s = 0; s < STRIPS; s++) {
        const latTop = gb.max_lat_deg - (s / STRIPS) * latSpan;
        const latBot = gb.max_lat_deg - ((s + 1) / STRIPS) * latSpan;
        const mTop = deg2tileFloat(latTop, gb.min_lon_deg, z).y;
        const mBot = deg2tileFloat(latBot, gb.min_lon_deg, z).y;
        const srcY = Math.max(0, ((mTop - tl.y) / tileSpanY) * CH);
        const srcH = Math.max(0.5, ((mBot - mTop) / tileSpanY) * CH);
        const dstY = (s / STRIPS) * CH;
        const dstH = CH / STRIPS + 0.65;
        ctx.drawImage(mercCv, 0, srcY, CW, srcH, 0, dstY, CW, dstH);
      }

      if (mapStyle === 'sat') {
        // Light, crisp contrast touch that keeps high-res satellite rooftops, harbors & vegetation vivid
        ctx.fillStyle = 'rgba(8, 15, 28, 0.06)';
        ctx.fillRect(0, 0, CW, CH);
      }
    }
  }

  if (!drewRealTiles) {
    // High-res vertex-registered 1:25,000 shaded military topographic sheet for offline / relief view
    drawProceduralTopographicSheet(ctx, CW, CH, t);
  }

  // 1a. Real OpenStreetMap Vector Road & Railway Lines ONLY on the draped ground texture:
  //     Buildings, Bridges, Power Plants, Waterworks, Fuel Terminals, Airbases, Ports & Hospitals are
  //     rendered as TRUE 3D MINIATURE MODELS standing vertically on the 3D Sand Table (never flat 2D decals
  //     covering up the clear satellite imagery!).
  if (infraOverlay && infraOverlay.dataset && gb && gb.max_lat_deg > gb.min_lat_deg) {
    drawInfrastructureVectorOverlay(
      ctx,
      CW,
      CH,
      gb.min_lat_deg,
      gb.max_lat_deg,
      gb.min_lon_deg,
      gb.max_lon_deg,
      infraOverlay
    );
  }
  if (Array.isArray(urbanZones) && urbanZones.length) {
    drawMcooUrbanZoneContours(ctx, CW, CH, spanW, spanH, urbanZones);
  }
  void urbanBuildings;

  // 2. Optional Semi-Transparent Stochastic Risk / Arrival Probability Overlay (Half-Cell Vertex Registered)
  const heatSrc = heatmapMode === 'risk' ? latestResponse?.spatial_risk_heatmap
                : heatmapMode === 'arrival' ? latestResponse?.spatial_arrival_prob : null;
  if (heatSrc && heatSrc.length === t.width * t.height) {
    const hCv = document.createElement('canvas');
    hCv.width = t.width;
    hCv.height = t.height;
    const hCtx = hCv.getContext('2d');
    const imgData = hCtx.createImageData(t.width, t.height);
    for (let gy = 0; gy < t.height; gy++) {
      for (let gx = 0; gx < t.width; gx++) {
        const simIdx = gy * t.width + gx;
        // Canvas Y=0 is North (max_y), simulation gy=0 is South (min_y)
        const py = (t.height - 1) - gy;
        const pIdx = (py * t.width + gx) * 4;
        const v = Math.min(1, Math.max(0, heatSrc[simIdx]));
        if (heatmapMode === 'risk' && v > 0.03) {
          imgData.data[pIdx] = 245;
          imgData.data[pIdx + 1] = Math.round(165 * (1 - v));
          imgData.data[pIdx + 2] = 25;
          imgData.data[pIdx + 3] = Math.round(Math.min(165, Math.sqrt(v) * 175));
        } else if (heatmapMode === 'arrival' && v > 0.02) {
          imgData.data[pIdx] = 35;
          imgData.data[pIdx + 1] = 195;
          imgData.data[pIdx + 2] = 250;
          imgData.data[pIdx + 3] = Math.round(Math.min(140, v * 150));
        }
      }
    }
    hCtx.putImageData(imgData, 0, 0);
    // Align ImageData pixel centers (gx + 0.5, py + 0.5) directly onto 3D mesh vertices (gx * stepX, py * stepY)
    const stepX = CW / Math.max(1, t.width - 1);
    const stepY = CH / Math.max(1, t.height - 1);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(hCv, -0.5 * stepX, -0.5 * stepY, t.width * stepX, t.height * stepY);
    ctx.restore();
  }

  // 3. Isotropic MGRS Military Coordinate Grid (500m Tactical / 5km Operational / 50km Strategic)
  if (showMgrsGrid) {
    drawMgrsGrid(ctx, CW, CH, spanW, spanH, gb?.mgrs_grid_prefix || '48N UG');
  }

  // 4. Authentic FM 1-02.2 Doctrinal Tactical Control Graphics & Multi-Waypoint Maneuver Corridors
  if (showControlGraphics && plan?.control_graphics?.length) {
    drawTacticalControlGraphics(ctx, CW, CH, spanW, spanH, plan.control_graphics);
  }
  if (showControlGraphics && plan?.sync_matrix?.length) {
    drawMultiWaypointCorridors(ctx, CW, CH, spanW, spanH, scenario.units || [], plan.sync_matrix);
    drawSpecialTaskZones(ctx, CW, CH, spanW, spanH, scenario, plan);
  } else if (showControlGraphics && scenario?.minefield_active) {
    drawSpecialTaskZones(ctx, CW, CH, spanW, spanH, scenario, plan);
  }

  return cv;
}

/**
 * Dynamically stitches & geodetically reprojects high-zoom street-level tiles (z=13..16)
 * for a zoomed-in focal sub-sector [minWx..maxWx, minWy..maxWy] on regional/operational maps.
 */
export async function renderGeoWindowTileCanvas({
  minLat,
  maxLat,
  minLon,
  maxLon,
  mapStyle = 'sat',
  preferredZoom = 15,
  minZoom = 10,
  canvasWidth = 1536,
  urbanBuildings = null,
  infraOverlay = null,
}) {
  if (maxLat <= minLat || maxLon <= minLon || mapStyle === 'relief') return null;

  // Crop sub-window directly from active proprietary georeferenced raster map sheet if loaded
  const customMapImg =
    (typeof window !== 'undefined' && window.ORDINAL_PROPRIETARY_BASEMAP_IMAGE) || null;
  const customBounds =
    (typeof window !== 'undefined' && window.ORDINAL_PROPRIETARY_BASEMAP_BOUNDS) || null;
  if (
    customMapImg &&
    customBounds &&
    customBounds.max_lat_deg > customBounds.min_lat_deg &&
    customBounds.max_lon_deg > customBounds.min_lon_deg
  ) {
    const PW = canvasWidth;
    const aspect = Math.max(
      0.25,
      Math.min(
        4.0,
        (maxLat - minLat) /
          Math.max(
            1e-6,
            (maxLon - minLon) * Math.cos((((minLat + maxLat) * 0.5) * Math.PI) / 180)
          )
      )
    );
    const PH = Math.max(512, Math.round(PW * aspect));
    const iw = customMapImg.naturalWidth || customMapImg.width || PW;
    const ih = customMapImg.naturalHeight || customMapImg.height || PH;
    const u0 = (minLon - customBounds.min_lon_deg) / (customBounds.max_lon_deg - customBounds.min_lon_deg);
    const u1 = (maxLon - customBounds.min_lon_deg) / (customBounds.max_lon_deg - customBounds.min_lon_deg);
    const vTop = (customBounds.max_lat_deg - maxLat) / (customBounds.max_lat_deg - customBounds.min_lat_deg);
    const vBot = (customBounds.max_lat_deg - minLat) / (customBounds.max_lat_deg - customBounds.min_lat_deg);
    const sx = Math.max(0, Math.min(iw - 1, u0 * iw));
    const sy = Math.max(0, Math.min(ih - 1, vTop * ih));
    const sw = Math.max(1, Math.min(iw - sx, (u1 - u0) * iw));
    const sh = Math.max(1, Math.min(ih - sy, (vBot - vTop) * ih));
    const outCv = document.createElement('canvas');
    outCv.width = PW;
    outCv.height = PH;
    const outCtx = outCv.getContext('2d');
    outCtx.drawImage(customMapImg, sx, sy, sw, sh, 0, 0, PW, PH);
    if (infraOverlay && infraOverlay.dataset) {
      drawInfrastructureVectorOverlay(outCtx, PW, PH, minLat, maxLat, minLon, maxLon, infraOverlay);
    }
    return outCv;
  }

  const styleSlug = mapStyle === 'topo' ? 'topo' : 'sat';
  // Unlock up to z=18 (0.60 m/px Maxar rooftop satellite clarity!) when zoomed in
  const maxAllowedZ = styleSlug === 'sat' ? 18 : 16;
  const startZ = Math.max(minZoom, Math.min(maxAllowedZ, Math.round(preferredZoom)));

  for (let z = startZ; z >= minZoom; z--) {
    const tl = deg2tileFloat(maxLat, minLon, z);
    const br = deg2tileFloat(minLat, maxLon, z);
    const tx0 = Math.floor(tl.x), tx1 = Math.floor(br.x);
    const ty0 = Math.floor(tl.y), ty1 = Math.floor(br.y);
    const cols = tx1 - tx0 + 1;
    const rows = ty1 - ty0 + 1;
    if (cols < 1 || rows < 1 || cols * rows > 100) continue;

    const promises = [];
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        promises.push(loadMapTileWithEsriFallback(styleSlug, z, ty, tx).then(img => ({ img, tx, ty })));
      }
    }
    const loaded = await Promise.all(promises);
    const validCount = loaded.filter(x => !!x.img).length;
    if (validCount < Math.ceil(loaded.length * 0.60)) continue;

    const PW = canvasWidth;
    const aspect = Math.max(0.25, Math.min(4.0, (maxLat - minLat) / Math.max(1e-6, (maxLon - minLon) * Math.cos(((minLat + maxLat) * 0.5 * Math.PI) / 180))));
    const PH = Math.max(512, Math.round(PW * aspect));
    const tileSpanX = Math.max(1e-6, br.x - tl.x);
    const tileSpanY = Math.max(1e-6, br.y - tl.y);

    const mercCv = document.createElement('canvas');
    mercCv.width = PW;
    mercCv.height = PH;
    const mercCtx = mercCv.getContext('2d');
    loaded.forEach(({ img, tx, ty }) => {
      if (!img) return;
      const dx0 = ((tx - tl.x) / tileSpanX) * PW;
      const dy0 = ((ty - tl.y) / tileSpanY) * PH;
      const dw = (1 / tileSpanX) * PW + 1.5;
      const dh = (1 / tileSpanY) * PH + 1.5;
      mercCtx.drawImage(img, dx0, dy0, dw, dh);
    });

    const outCv = document.createElement('canvas');
    outCv.width = PW;
    outCv.height = PH;
    const outCtx = outCv.getContext('2d');
    const STRIPS = 32;
    const latSpan = maxLat - minLat;
    for (let s = 0; s < STRIPS; s++) {
      const latTop = maxLat - (s / STRIPS) * latSpan;
      const latBot = maxLat - ((s + 1) / STRIPS) * latSpan;
      const mTop = deg2tileFloat(latTop, minLon, z).y;
      const mBot = deg2tileFloat(latBot, minLon, z).y;
      const srcY = Math.max(0, ((mTop - tl.y) / tileSpanY) * PH);
      const srcH = Math.max(0.5, ((mBot - mTop) / tileSpanY) * PH);
      const dstY = (s / STRIPS) * PH;
      const dstH = PH / STRIPS + 0.65;
      outCtx.drawImage(mercCv, 0, srcY, PW, srcH, 0, dstY, PW, dstH);
    }
    if (mapStyle === 'sat') {
      outCtx.fillStyle = 'rgba(8, 15, 28, 0.05)';
      outCtx.fillRect(0, 0, PW, PH);
    }
    if (infraOverlay && infraOverlay.dataset) {
      drawInfrastructureVectorOverlay(outCtx, PW, PH, minLat, maxLat, minLon, maxLon, infraOverlay);
    }
    void urbanBuildings;
    return outCv;
  }
  return null;
}

export async function renderViewportStreetLodCanvas({
  scenario,
  mapStyle = 'sat',
  minWx,
  maxWx,
  minWy,
  maxWy,
  targetZoom = 15,
  urbanBuildings = null,
  infraOverlay = null,
}) {
  if (!scenario?.terrain || !scenario?.geo_bounds || mapStyle === 'relief') return null;
  const gb = scenario.geo_bounds;
  if (gb.max_lat_deg <= gb.min_lat_deg || gb.max_lon_deg <= gb.min_lon_deg) return null;

  const t = scenario.terrain;
  const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
  const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);
  const subMinLon = gb.min_lon_deg + (minWx / spanW) * (gb.max_lon_deg - gb.min_lon_deg);
  const subMaxLon = gb.min_lon_deg + (maxWx / spanW) * (gb.max_lon_deg - gb.min_lon_deg);
  const subMinLat = gb.min_lat_deg + (minWy / spanH) * (gb.max_lat_deg - gb.min_lat_deg);
  const subMaxLat = gb.min_lat_deg + (maxWy / spanH) * (gb.max_lat_deg - gb.min_lat_deg);
  const minZ = Math.min(18, (gb.map_tile_zoom || 10) + 1);
  return renderGeoWindowTileCanvas({
    minLat: subMinLat,
    maxLat: subMaxLat,
    minLon: subMinLon,
    maxLon: subMaxLon,
    mapStyle,
    preferredZoom: Math.max(minZ, Math.min(18, targetZoom)),
    minZoom: minZ,
    canvasWidth: 2048,
    urbanBuildings,
    infraOverlay,
  });
}

function drawMcooUrbanZoneContours(ctx, CW, CH, spanW, spanH, urbanZones) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (let i = 0; i < urbanZones.length; i++) {
    const z = urbanZones[i];
    const poly = z.polyWxWy;
    if (!Array.isArray(poly) || poly.length < 3) continue;
    const posture = z.posture || 'MONITOR';
    const pct = Number(z.integrityPct ?? 100);
    const col = posture === 'BYPASS' ? '56, 189, 248'
      : posture === 'ISOLATE' ? '192, 132, 252'
      : posture === 'CLEAR' ? '52, 211, 153'
      : (posture === 'LEVEL' || pct < 65) ? '239, 68, 68'
      : z.tier === 1 ? '249, 115, 22'
      : z.tier === 3 ? '234, 179, 8'
      : '245, 158, 11';

    ctx.beginPath();
    for (let k = 0; k < poly.length; k++) {
      const [px, py] = worldToCanvas(poly[k][0], poly[k][1], spanW, spanH, CW, CH);
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = `rgba(${col}, 0.06)`;
    ctx.fill();
    ctx.setLineDash([16, 10]);
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = `rgba(${col}, 0.68)`;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawInfrastructureVectorOverlay(ctx, CW, CH, minLat, maxLat, minLon, maxLon, infraOverlay) {
  const ds = infraOverlay?.dataset;
  if (!ds) return;
  const flags = infraOverlay.flags || { roads: true, rail: true, bridges: true, powerFuel: true, waterAirPort: true };
  const latRange = Math.max(1e-6, maxLat - minLat);
  const lonRange = Math.max(1e-6, maxLon - minLon);
  const toXY = (lat, lon) => [
    ((lon - minLon) / lonRange) * CW,
    (1 - (lat - minLat) / latRange) * CH,
  ];
  const cosMid = Math.cos(((minLat + maxLat) * 0.5 * Math.PI) / 180);
  const spanKm = Math.max(0.5, (lonRange * 111.32 * cosMid));

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 1. Real OpenStreetMap Expressways (tier 1), Trunk Highways (tier 2) & Primary Arterials (tier 3)
  //    (Subtle semi-transparent vector highlight at overview; fades out below 3km so z=17/18 satellite lane markings shine!)
  if (flags.roads !== false && Array.isArray(ds.roads) && spanKm >= 2.2) {
    const drawTier = (tierNum, strokeCol, widthPx) => {
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = widthPx;
      ctx.beginPath();
      for (let i = 0; i < ds.roads.length; i++) {
        const rd = ds.roads[i];
        if ((rd.tier || 3) !== tierNum || !rd.pts || rd.pts.length < 2) continue;
        let anyIn = false;
        for (let p = 0; p < rd.pts.length; p++) {
          const [la, lo] = rd.pts[p];
          if (la >= minLat - 0.03 && la <= maxLat + 0.03 && lo >= minLon - 0.03 && lo <= maxLon + 0.03) {
            anyIn = true;
            break;
          }
        }
        if (!anyIn) continue;
        for (let p = 0; p < rd.pts.length; p++) {
          const [x, y] = toXY(rd.pts[p][0], rd.pts[p][1]);
          if (p === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    };
    const wScale = spanKm <= 12 ? 1.35 : 1.0;
    if (spanKm <= 95 && spanKm >= 5.0) {
      drawTier(3, 'rgba(226, 232, 240, 0.28)', 1.2 * wScale);
    }
    drawTier(2, 'rgba(251, 146, 60, 0.48)', 1.9 * wScale);
    drawTier(1, 'rgba(15, 23, 42, 0.55)', 3.5 * wScale);
    drawTier(1, 'rgba(250, 204, 21, 0.72)', 2.1 * wScale);
  }

  // 2. Real OpenStreetMap KTM Mainline Railways & MRT/LRT/RTS Link
  if (flags.rail !== false && Array.isArray(ds.railways)) {
    const strokeRail = (dashArr, col, lw) => {
      ctx.setLineDash(dashArr);
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (let i = 0; i < ds.railways.length; i++) {
        const rl = ds.railways[i];
        if (!rl.pts || rl.pts.length < 2) continue;
        if (spanKm > 95 && rl.cls === 'transit') continue;
        let anyIn = false;
        for (let p = 0; p < rl.pts.length; p++) {
          const [la, lo] = rl.pts[p];
          if (la >= minLat - 0.02 && la <= maxLat + 0.02 && lo >= minLon - 0.02 && lo <= maxLon + 0.02) {
            anyIn = true;
            break;
          }
        }
        if (!anyIn) continue;
        for (let p = 0; p < rl.pts.length; p++) {
          const [x, y] = toXY(rl.pts[p][0], rl.pts[p][1]);
          if (p === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    };
    strokeRail([], 'rgba(30, 41, 59, 0.78)', 2.8);
    strokeRail([8, 6], 'rgba(192, 132, 252, 0.85)', 1.9);
    ctx.setLineDash([]);
  }

  ctx.restore();
}

function drawSpecialTaskZones(ctx, CW, CH, spanW, spanH, scenario, plan) {
  ctx.save();
  if (scenario?.minefield_active && (scenario.minefield_x_m > 0 || scenario.minefield_y_m > 0)) {
    const [mx, my] = worldToCanvas(scenario.minefield_x_m, scenario.minefield_y_m, spanW, spanH, CW, CH);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.24)';
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 5;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(mx, my, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    drawStencilTag(ctx, mx, my + 56, 'MINEFIELD', '#7f1d1d', '#fde047');
  }

  for (const t of (plan?.sync_matrix || [])) {
    const tKind = t.kind ?? t.task_kind;
    if (tKind === 8 && (t.target_x_m > 0 || t.target_y_m > 0)) {
      const [sx, sy] = worldToCanvas(t.target_x_m, t.target_y_m, spanW, spanH, CW, CH);
      ctx.fillStyle = 'rgba(241, 245, 249, 0.28)';
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 4.5;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.arc(sx, sy, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      drawStencilTag(ctx, sx, sy - 64, 'SMOKE SCREEN', '#334155', '#f8fafc');
    } else if (tKind === 9 && (t.target_x_m > 0 || t.target_y_m > 0)) {
      const [dx, dy] = worldToCanvas(t.target_x_m, t.target_y_m, spanW, spanH, CW, CH);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 4.5;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(dx, dy, 52, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      drawStencilTag(ctx, dx, dy + 60, 'DRONE SWARM ZONE', '#0e7490', '#ecfeff');
    }
  }
  ctx.restore();
}

function drawMultiWaypointCorridors(ctx, CW, CH, spanW, spanH, units, tasks) {
  ctx.save();
  for (const t of tasks) {
    if (!t.waypoints_xy_m || !t.waypoints_xy_m.length) continue;
    const u = units.find(x => x.unit_id === t.assigned_unit_id);
    if (!u) continue;
    const rawPts = [[u.pos_x_m, u.pos_y_m], ...t.waypoints_xy_m];
    if (t.target_x_m > 0 || t.target_y_m > 0) rawPts.push([t.target_x_m, t.target_y_m]);
    const pts = rawPts.map(([x, y]) => worldToCanvas(x, y, spanW, spanH, CW, CH));
    ctx.strokeStyle = u.faction === 0 ? '#22d3ee' : '#fb7185';
    ctx.lineWidth = 4.5;
    ctx.setLineDash([14, 10]);
    ctx.beginPath();
    pts.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
    ctx.stroke();
    ctx.setLineDash([]);

    t.waypoints_xy_m.forEach(([wx, wy], wi) => {
      const [px, py] = worldToCanvas(wx, wy, spanW, spanH, CW, CH);
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(px, py, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.font = '800 14px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`W${wi + 1}`, px, py + 1);
    });
  }
  ctx.restore();
}

function worldToCanvas(wx, wy, spanW, spanH, CW, CH) {
  return [
    (wx / spanW) * CW,
    (1 - wy / spanH) * CH,
  ];
}

function drawMgrsGrid(ctx, CW, CH, spanW, spanH, prefix) {
  const maxSpan = Math.max(spanW, spanH);
  const stepM = maxSpan <= 5000 ? 500 : (maxSpan <= 80000 ? 5000 : (maxSpan <= 350000 ? 50000 : 100000));
  ctx.save();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.48)';
  ctx.lineWidth = 1.6;
  ctx.font = '700 20px "JetBrains Mono", Menlo, monospace';
  ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 4;

  let baseEasting = 62, baseNorthing = 98;
  for (let xm = stepM; xm < spanW; xm += stepM) {
    const px = (xm / spanW) * CW;
    ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, CH); ctx.stroke();
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.30)';
    ctx.beginPath(); ctx.moveTo(px + 1, 0); ctx.lineTo(px + 1, CH); ctx.stroke();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.48)';
    const eastCode = String(baseEasting + Math.round(xm / stepM)).padStart(2, '0');
    ctx.fillText(eastCode, px + 6, 26);
    ctx.fillText(eastCode, px + 6, CH - 12);
  }

  for (let ym = stepM; ym < spanH; ym += stepM) {
    const py = (1 - ym / spanH) * CH;
    ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(CW, py); ctx.stroke();
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.30)';
    ctx.beginPath(); ctx.moveTo(0, py + 1); ctx.lineTo(CW, py + 1); ctx.stroke();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.48)';
    const northCode = String((baseNorthing + Math.round(ym / stepM)) % 100).padStart(2, '0');
    ctx.fillText(northCode, 10, py - 6);
    ctx.fillText(northCode, CW - 38, py - 6);
  }

  ctx.font = '800 22px Inter, sans-serif';
  ctx.fillStyle = '#fde047';
  ctx.fillText(`MGRS ${prefix} (${stepM >= 1000 ? (stepM/1000)+'km' : stepM+'m'} GRID)`, 16, CH - 42);
  ctx.restore();
}

function drawTacticalControlGraphics(ctx, CW, CH, spanW, spanH, graphics) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  for (const g of graphics) {
    const pts = (g.points_xy_m || []).map(([x, y]) => worldToCanvas(x, y, spanW, spanH, CW, CH));
    if (!pts.length) continue;
    const isBlue = g.faction === 0;
    const kind = g.graphic_kind;

    if (kind === 'LINE_OF_DEPARTURE' || kind === 'PHASE_LINE') {
      if (pts.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = kind === 'LINE_OF_DEPARTURE' ? '#facc15' : (isBlue ? '#e2e8f0' : '#fca5a5');
      ctx.lineWidth = kind === 'LINE_OF_DEPARTURE' ? 6 : 4.5;
      if (kind === 'PHASE_LINE') ctx.setLineDash([22, 12]);
      ctx.shadowColor = 'rgba(0,0,0,0.85)'; ctx.shadowBlur = 6;
      ctx.beginPath();
      pts.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
      ctx.stroke();
      ctx.setLineDash([]);
      drawStencilTag(ctx, pts[0][0] + 95, pts[0][1] - 14, g.label, kind === 'LINE_OF_DEPARTURE' ? '#eab308' : '#0f172a', kind === 'LINE_OF_DEPARTURE' ? '#000' : '#f8fafc');
      ctx.restore();
    } else if (kind === 'BOUNDARY') {
      if (pts.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 4;
      ctx.setLineDash([30, 18]);
      ctx.shadowColor = '#000'; ctx.shadowBlur = 5;
      ctx.beginPath();
      pts.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
      ctx.stroke();
      ctx.setLineDash([]);
      const mid = pts[Math.floor(pts.length / 2)];
      drawStencilTag(ctx, mid[0], mid[1], g.label, '#1e293b', '#f8fafc');
      ctx.restore();
    } else if (kind === 'NAVAL_SEA_LANE') {
      if (pts.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)';
      ctx.lineWidth = 10;
      ctx.setLineDash([22, 14]);
      ctx.beginPath();
      pts.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
      ctx.stroke();
      ctx.strokeStyle = '#2dd4bf';
      ctx.lineWidth = 5;
      ctx.beginPath();
      pts.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
      ctx.stroke();
      ctx.setLineDash([]);
      const mid = pts[Math.floor(pts.length / 2)];
      drawStencilTag(ctx, mid[0], mid[1], g.label, '#042f2e', '#5eead4');
      ctx.restore();
    } else if (kind === 'AXIS_MAIN_EFFORT' || kind === 'AXIS_SUPPORTING_EFFORT' || kind === 'SLOC_CORRIDOR') {
      if (pts.length < 2) continue;
      const isME = kind === 'AXIS_MAIN_EFFORT';
      const color = kind === 'SLOC_CORRIDOR' ? '#34d399' : (isME ? '#38bdf8' : '#93c5fd');
      drawDoctrinalBroadAxisArrow(ctx, pts, isME ? 48 : 32, color, g.label);
    } else if (kind === 'SUPPORT_BY_FIRE') {
      if (pts.length >= 3) {
        const [sbf, leftTgt, rightTgt] = pts;
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(sbf[0], sbf[1]);
        ctx.lineTo(leftTgt[0], leftTgt[1]);
        ctx.lineTo(rightTgt[0], rightTgt[1]);
        ctx.closePath();
        ctx.fill();

        ctx.setLineDash([14, 10]);
        ctx.beginPath(); ctx.moveTo(sbf[0], sbf[1]); ctx.lineTo(leftTgt[0], leftTgt[1]); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(sbf[0], sbf[1]); ctx.lineTo(rightTgt[0], rightTgt[1]); ctx.stroke();
        ctx.setLineDash([]);

        // SBF base bracket
        ctx.lineWidth = 7;
        ctx.beginPath(); ctx.arc(sbf[0], sbf[1], 32, 0, Math.PI * 2); ctx.stroke();
        drawStencilTag(ctx, sbf[0], sbf[1] + 44, g.label, '#0284c7', '#fff');
        ctx.restore();
      }
    } else if (kind === 'OBSTACLE_BELT') {
      if (pts.length >= 2) {
        const [a, b] = pts;
        ctx.save();
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 6;
        ctx.shadowColor = '#000'; ctx.shadowBlur = 5;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        // Doctrinal obstacle teeth
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const len = Math.max(1, Math.hypot(dx, dy));
        const nx = -dy / len, ny = dx / len;
        const teeth = Math.max(4, Math.floor(len / 26));
        for (let i = 0; i <= teeth; i++) {
          const t = i / teeth;
          const px = a[0] + dx * t, py = a[1] + dy * t;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + nx * 18, py + ny * 18);
          ctx.stroke();
        }
        drawStencilTag(ctx, (a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5 - 24, `▲▲ ${g.label} ▲▲`, '#14532d', '#86efac');
        ctx.restore();
      }
    } else if (kind === 'OBJECTIVE_OVAL' || kind === 'ENGAGEMENT_AREA') {
      const [c] = pts;
      const isObj = kind === 'OBJECTIVE_OVAL';
      ctx.save();
      ctx.strokeStyle = isObj ? '#facc15' : '#ef4444';
      ctx.fillStyle = isObj ? 'rgba(250, 204, 21, 0.16)' : 'rgba(239, 68, 68, 0.18)';
      ctx.lineWidth = 6;
      if (!isObj) ctx.setLineDash([16, 10]);
      ctx.beginPath();
      ctx.ellipse(c[0], c[1], isObj ? 78 : 92, isObj ? 52 : 64, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      drawStencilTag(ctx, c[0], c[1], g.label, isObj ? '#eab308' : '#991b1b', isObj ? '#000' : '#fff');
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawDoctrinalBroadAxisArrow(ctx, pts, widthPx, strokeColor, label) {
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  // Outer dark casing + open-bodied tactical arrow shaft
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.lineWidth = widthPx + 8;
  ctx.beginPath();
  pts.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
  ctx.stroke();

  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = widthPx;
  ctx.beginPath();
  pts.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
  ctx.stroke();

  // Hollow interior creating classic FM 1-02.2 open-shaft maneuver arrow
  ctx.strokeStyle = 'rgba(12, 24, 44, 0.62)';
  ctx.lineWidth = Math.max(8, widthPx - 12);
  ctx.beginPath();
  pts.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
  ctx.stroke();

  // Bold arrowhead at final point
  const tip = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  const ang = Math.atan2(tip[1] - prev[1], tip[0] - prev[0]);
  const headLen = widthPx * 1.45;
  ctx.translate(tip[0], tip[1]);
  ctx.rotate(ang);
  ctx.fillStyle = strokeColor;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(headLen * 0.45, 0);
  ctx.lineTo(-headLen * 0.55, -widthPx * 0.95);
  ctx.lineTo(-headLen * 0.55, widthPx * 0.95);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  const mid = pts[Math.floor(pts.length / 2)];
  drawStencilTag(ctx, mid[0], mid[1], label, '#0f172a', strokeColor);
}

function drawStencilTag(ctx, x, y, text, bg, fg) {
  if (!text) return;
  ctx.save();
  ctx.font = '800 19px Inter, -apple-system, sans-serif';
  const padX = 10;
  const w = ctx.measureText(text).width + padX * 2;
  const h = 28;
  ctx.fillStyle = bg;
  ctx.strokeStyle = fg;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x - w * 0.5, y - h * 0.5, w, h, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 1);
  ctx.restore();
}

function drawProceduralTopographicSheet(ctx, CW, CH, t) {
  // High-Resolution Cartographic Shaded-Relief & Marching Elevation-Contour Sheet (1024px sub-cell bilinear DEM):
  // Reconciles 1:1 with Cardinal's WxH SRTM+GEBCO terrain vertices, rendering true coastlines, bathymetry,
  // multi-tier hypsometric relief tinting, analytical NW hillshading, index/intermediate contours, and MSR bridges.
  const RW = Math.min(1024, CW);
  const RH = Math.max(256, Math.round((RW * CH) / Math.max(1, CW)));
  const tmp = document.createElement('canvas');
  tmp.width = RW;
  tmp.height = RH;
  const tctx = tmp.getContext('2d');
  const img = tctx.createImageData(RW, RH);

  const gw = Math.max(2, t.width);
  const gh = Math.max(2, t.height);
  let maxElev = 120;
  for (let i = 0; i < t.elevation_m.length; i++) {
    if (t.elevation_m[i] > maxElev) maxElev = t.elevation_m[i];
  }
  const contourStep = maxElev >= 1200 ? 50 : (maxElev >= 450 ? 25 : 10);
  const indexContourStep = contourStep * 5;

  const sampleBilinear = (arr, fx, fy, clampFloor = -1e9) => {
    const cx = Math.max(0, Math.min(gw - 1.0001, fx));
    const cy = Math.max(0, Math.min(gh - 1.0001, fy));
    const x0 = Math.floor(cx), y0 = Math.floor(cy);
    const tx = cx - x0, ty = cy - y0;
    const i00 = y0 * gw + x0;
    const v00 = Math.max(clampFloor, arr[i00] ?? 0);
    const v10 = Math.max(clampFloor, arr[i00 + 1] ?? v00);
    const v01 = Math.max(clampFloor, arr[i00 + gw] ?? v00);
    const v11 = Math.max(clampFloor, arr[i00 + gw + 1] ?? v00);
    return (1 - ty) * ((1 - tx) * v00 + tx * v10) + ty * ((1 - tx) * v01 + tx * v11);
  };

  const hypsometricRgb = (elevM) => {
    // Classic military JOG / 1:50k physical relief hypsometric ramp (lowland emerald -> olive -> buff/ochre -> montane sienna)
    const stops = [
      [0,   [176, 214, 168]],
      [25,  [196, 224, 172]],
      [80,  [218, 228, 166]],
      [200, [232, 214, 154]],
      [450, [218, 182, 130]],
      [850, [192, 146, 104]],
      [1500,[166, 122,  92]],
      [2400,[214, 206, 198]],
    ];
    if (elevM <= 0) return stops[0][1];
    for (let s = 0; s < stops.length - 1; s++) {
      const [e0, c0] = stops[s];
      const [e1, c1] = stops[s + 1];
      if (elevM <= e1) {
        const f = (elevM - e0) / Math.max(1, e1 - e0);
        return [
          c0[0] + (c1[0] - c0[0]) * f,
          c0[1] + (c1[1] - c0[1]) * f,
          c0[2] + (c1[2] - c0[2]) * f,
        ];
      }
    }
    return stops[stops.length - 1][1];
  };

  const dxGrid = (gw - 1) / Math.max(1, RW - 1);
  const dyGrid = (gh - 1) / Math.max(1, RH - 1);
  const csM = Math.max(10, t.cell_size_meters || 100);

  for (let py = 0; py < RH; py++) {
    const vNorth = py / Math.max(1, RH - 1);
    const fy = (1 - vNorth) * (gh - 1);
    for (let px = 0; px < RW; px++) {
      const fx = (px / Math.max(1, RW - 1)) * (gw - 1);
      const p = (py * RW + px) * 4;
      const rawE = sampleBilinear(t.elevation_m, fx, fy);
      const mob = sampleBilinear(t.mobility_factor, fx, fy);
      const nx = Math.round(fx), ny = Math.round(fy);
      const nearMob = t.mobility_factor[Math.min(gh - 1, Math.max(0, ny)) * gw + Math.min(gw - 1, Math.max(0, nx))] ?? mob;

      const isBridge = nearMob >= 0.93 && nearMob <= 0.955 && rawE <= 18.0;
      const isWater = !isBridge && ((rawE <= 0.35 && mob <= 0.36) || rawE < -0.25);

      if (isWater) {
        const eR = sampleBilinear(t.elevation_m, fx + dxGrid * 1.4, fy);
        const eU = sampleBilinear(t.elevation_m, fx, fy + dyGrid * 1.4);
        const isCoastEdge = (eR > 0.35 || eU > 0.35);
        if (isCoastEdge) {
          // Crisp maritime shoreline rule
          img.data[p] = 28; img.data[p + 1] = 98; img.data[p + 2] = 148; img.data[p + 3] = 255;
        } else {
          const depthM = Math.max(0, -rawE);
          const dk = Math.min(1, Math.log1p(depthM) / Math.log1p(140));
          // Subtle 10m/25m bathymetric contour lines in straits & seas
          const bathStep = maxElev >= 1200 ? 25 : 10;
          const bR = Math.max(0, -eR), bU = Math.max(0, -eU);
          const bathContour = Math.floor(depthM / bathStep) !== Math.floor(bR / bathStep) ||
                              Math.floor(depthM / bathStep) !== Math.floor(bU / bathStep);
          const cBoost = bathContour && depthM > 2 ? -14 : 0;
          img.data[p] = Math.max(18, Math.round(146 - 88 * dk + cBoost));
          img.data[p + 1] = Math.max(52, Math.round(206 - 92 * dk + cBoost));
          img.data[p + 2] = Math.max(96, Math.round(238 - 58 * dk + cBoost));
          img.data[p + 3] = 255;
        }
      } else if (isBridge) {
        img.data[p] = 226; img.data[p + 1] = 232; img.data[p + 2] = 240; img.data[p + 3] = 255;
      } else {
        const landE = Math.max(0, rawE);
        const eE = sampleBilinear(t.elevation_m, fx + dxGrid, fy, 0);
        const eW = sampleBilinear(t.elevation_m, fx - dxGrid, fy, 0);
        const eN = sampleBilinear(t.elevation_m, fx, fy + dyGrid, 0);
        const eS = sampleBilinear(t.elevation_m, fx, fy - dyGrid, 0);

        // Analytical NW azimuth (315 deg, 42 deg altitude) shaded relief normal
        const dzdx = (eE - eW) / Math.max(4, 2 * dxGrid * csM * 0.22);
        const dzdy = (eN - eS) / Math.max(4, 2 * dyGrid * csM * 0.22);
        const lx = -0.52, ly = 0.52, lz = 0.68;
        const normLen = Math.hypot(dzdx, dzdy, 1.0);
        const lambert = Math.max(0.15, (-dzdx * lx - dzdy * ly + lz) / normLen);
        const shadeMult = 0.70 + 0.48 * lambert;

        const base = hypsometricRgb(landE);
        let r = base[0] * shadeMult;
        let g = base[1] * shadeMult;
        let b = base[2] * shadeMult;

        // Marching iso-elevation contour lines (index + intermediate contours)
        const cIdx0 = Math.floor(landE / contourStep);
        const cIdxE = Math.floor(eE / contourStep);
        const cIdxN = Math.floor(eN / contourStep);
        if (landE >= contourStep * 0.5 && (cIdx0 !== cIdxE || cIdx0 !== cIdxN)) {
          const crossedLevel = Math.max(cIdx0, cIdxE, cIdxN) * contourStep;
          const isIndex = (crossedLevel % indexContourStep) === 0;
          const alpha = isIndex ? 0.54 : 0.26;
          r = r * (1 - alpha) + 92 * alpha;
          g = g * (1 - alpha) + 64 * alpha;
          b = b * (1 - alpha) + 42 * alpha;
        } else if (mob >= 0.952) {
          // Subtle primary expressway / MSR trace on relief map
          r = r * 0.80 + 218 * 0.20;
          g = g * 0.80 + 128 * 0.20;
          b = b * 0.80 + 82 * 0.20;
        }

        img.data[p] = Math.max(0, Math.min(255, Math.round(r)));
        img.data[p + 1] = Math.max(0, Math.min(255, Math.round(g)));
        img.data[p + 2] = Math.max(0, Math.min(255, Math.round(b)));
        img.data[p + 3] = 255;
      }
    }
  }

  tctx.putImageData(img, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(tmp, 0, 0, CW, CH);
  ctx.restore();
}
