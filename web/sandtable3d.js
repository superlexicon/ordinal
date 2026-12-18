// Hybrid Real-World 3D Sand Model Renderer (v1.1):
// - 128x128 smooth interpolated 3D relief mesh + command sand-table plinth
// - Real extruded 3D OpenStreetMap & georeferenced Malaysian urban buildings (Woodlands, JB Sentral, Danga Bay, Larkin, Tebrau, Iskandar, PTP)
// - Smooth 60-FPS sub-frame unit position & velocity-heading interpolation
// - Full Combined-Arms Combat FX: Leopard 2SG tank sabot rounds, Hunter 30mm autocannon bursts, Infantry rifle/GPMG tracers,
//   ATGM guided missiles, Mortar/HIMARS ballistic salvos, Aster-30/SPYDER SAM mid-air intercepts, muzzle flashes & impact plumes!

import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { classifyUnitBranch } from './symbology.js?v=0.1.0-alpha&b=26';

export const TABLE_SIZE = 1.52;

function buildCompositeSoldierGeo() {
  const parts = [];
  const base = new THREE.CylinderGeometry(0.0042, 0.0046, 0.0014, 10); base.translate(0, 0.0007, 0); parts.push(base);
  const legL = new THREE.BoxGeometry(0.0020, 0.0055, 0.0022); legL.translate(-0.0014, 0.0038, -0.0006); parts.push(legL);
  const legR = new THREE.BoxGeometry(0.0020, 0.0055, 0.0022); legR.translate(0.0014, 0.0038, 0.0008); parts.push(legR);
  const torso = new THREE.BoxGeometry(0.0050, 0.0058, 0.0032); torso.translate(0, 0.0092, 0); parts.push(torso);
  const pack = new THREE.BoxGeometry(0.0038, 0.0044, 0.0018); pack.translate(0, 0.0094, -0.0024); parts.push(pack);
  const head = new THREE.SphereGeometry(0.0021, 8, 6); head.translate(0, 0.0138, 0.0004); parts.push(head);
  const rifle = new THREE.BoxGeometry(0.0010, 0.0013, 0.0085); rifle.translate(0.0024, 0.0102, 0.0038); parts.push(rifle);
  return BufferGeometryUtils.mergeGeometries(parts);
}

function buildCompositeTankGeo() {
  const parts = [];
  const trackL = new THREE.BoxGeometry(0.0034, 0.0046, 0.0195); trackL.translate(-0.0056, 0.0023, 0); parts.push(trackL);
  const trackR = new THREE.BoxGeometry(0.0034, 0.0046, 0.0195); trackR.translate(0.0056, 0.0023, 0); parts.push(trackR);
  const hull = new THREE.BoxGeometry(0.0096, 0.0042, 0.0182); hull.translate(0, 0.0038, 0); parts.push(hull);
  const turret = new THREE.BoxGeometry(0.0076, 0.0034, 0.0096); turret.translate(0, 0.0074, -0.0010); parts.push(turret);
  const cupola = new THREE.CylinderGeometry(0.0018, 0.0020, 0.0016, 8); cupola.translate(-0.0015, 0.0096, -0.0020); parts.push(cupola);
  const barrel = new THREE.CylinderGeometry(0.0008, 0.0009, 0.0135, 6);
  barrel.rotateX(Math.PI / 2);
  barrel.translate(0, 0.0076, 0.0095);
  parts.push(barrel);
  return BufferGeometryUtils.mergeGeometries(parts);
}

function buildCompositeCrewWeaponGeo() {
  const parts = [];
  const sandbag = new THREE.CylinderGeometry(0.0078, 0.0086, 0.0030, 12); sandbag.translate(0, 0.0015, 0); parts.push(sandbag);
  const bipod = new THREE.BoxGeometry(0.0055, 0.0055, 0.0015); bipod.translate(0, 0.0042, 0.0020); parts.push(bipod);
  const tube = new THREE.CylinderGeometry(0.0015, 0.0018, 0.0125, 8);
  tube.rotateX(Math.PI * 0.28);
  tube.translate(0, 0.0068, 0.0028);
  parts.push(tube);
  return BufferGeometryUtils.mergeGeometries(parts);
}

function buildCompositeShipGeo() {
  const parts = [];
  const hull = new THREE.BoxGeometry(0.0095, 0.0050, 0.0340); hull.translate(0, 0.0025, 0); parts.push(hull);
  const bow = new THREE.ConeGeometry(0.0067, 0.0110, 4);
  bow.rotateY(Math.PI / 4);
  bow.rotateX(Math.PI / 2);
  bow.scale(1.0, 0.72, 1.0);
  bow.translate(0, 0.0026, 0.0220);
  parts.push(bow);
  const bridge = new THREE.BoxGeometry(0.0072, 0.0052, 0.0120); bridge.translate(0, 0.0074, 0.0020); parts.push(bridge);
  const mast = new THREE.ConeGeometry(0.0022, 0.0065, 4); mast.translate(0, 0.0128, 0.0025); parts.push(mast);
  return BufferGeometryUtils.mergeGeometries(parts);
}

function buildCompositeSubGeo() {
  const parts = [];
  const hull = new THREE.CylinderGeometry(0.0034, 0.0034, 0.024, 12);
  hull.rotateX(Math.PI / 2);
  hull.translate(0, 0.0020, 0);
  parts.push(hull);
  const bow = new THREE.ConeGeometry(0.0034, 0.0065, 12);
  bow.rotateX(Math.PI / 2);
  bow.translate(0, 0.0020, 0.015);
  parts.push(bow);
  const sail = new THREE.BoxGeometry(0.0022, 0.0048, 0.0056);
  sail.translate(0, 0.0058, 0.0035);
  parts.push(sail);
  const scope = new THREE.CylinderGeometry(0.0005, 0.0005, 0.0042, 6);
  scope.translate(0, 0.0096, 0.0042);
  parts.push(scope);
  return BufferGeometryUtils.mergeGeometries(parts);
}

function buildCompositeHeloGeo() {
  const parts = [];
  const body = new THREE.BoxGeometry(0.0068, 0.0056, 0.0165); body.translate(0, 0.0038, 0.002); parts.push(body);
  const wings = new THREE.BoxGeometry(0.0180, 0.0014, 0.0042); wings.translate(0, 0.0038, 0.002); parts.push(wings);
  const tail = new THREE.BoxGeometry(0.0024, 0.0026, 0.0145); tail.translate(0, 0.0046, -0.012); parts.push(tail);
  const fin = new THREE.BoxGeometry(0.0014, 0.0055, 0.0035); fin.translate(0, 0.0068, -0.018); parts.push(fin);
  const rotor = new THREE.CylinderGeometry(0.0145, 0.0145, 0.0007, 14); rotor.translate(0, 0.0082, 0.002); parts.push(rotor);
  return BufferGeometryUtils.mergeGeometries(parts);
}

function buildCompositeJetGeo() {
  const parts = [];
  const fuse = new THREE.ConeGeometry(0.0038, 0.026, 6); fuse.rotateX(Math.PI / 2); fuse.translate(0, 0.003, 0.002); parts.push(fuse);
  const delta = new THREE.BoxGeometry(0.024, 0.0012, 0.011); delta.translate(0, 0.003, -0.002); parts.push(delta);
  const tailL = new THREE.BoxGeometry(0.0012, 0.0052, 0.0055); tailL.translate(-0.0032, 0.0056, -0.008); parts.push(tailL);
  const tailR = new THREE.BoxGeometry(0.0012, 0.0052, 0.0055); tailR.translate(0.0032, 0.0056, -0.008); parts.push(tailR);
  return BufferGeometryUtils.mergeGeometries(parts);
}

function buildCompositeDroneGeo() {
  const parts = [];
  const hub = new THREE.BoxGeometry(0.0044, 0.0020, 0.0064); hub.translate(0, 0.002, 0); parts.push(hub);
  const armA = new THREE.BoxGeometry(0.0135, 0.0009, 0.0011); armA.rotateY(Math.PI / 4); armA.translate(0, 0.0022, 0); parts.push(armA);
  const armB = new THREE.BoxGeometry(0.0135, 0.0009, 0.0011); armB.rotateY(-Math.PI / 4); armB.translate(0, 0.0022, 0); parts.push(armB);
  for (const [rx, rz] of [[-0.0046, -0.0046], [0.0046, -0.0046], [-0.0046, 0.0046], [0.0046, 0.0046]]) {
    const prop = new THREE.CylinderGeometry(0.0028, 0.0028, 0.0005, 8);
    prop.translate(rx, 0.0028, rz);
    parts.push(prop);
  }
  return BufferGeometryUtils.mergeGeometries(parts);
}

export class SandModel3D {
  constructor(containerEl) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b121e);

    this.camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.008, 80);
    this.camera.position.set(0, 1.08, 1.18);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.xr.enabled = true;
    containerEl.appendChild(this.renderer.domElement);

    this.hemiLight = new THREE.HemisphereLight(0xe2e8f0, 0x1e293b, 1.15);
    this.scene.add(this.hemiLight);
    this.sunLight = new THREE.DirectionalLight(0xfff7ed, 1.9);
    this.sunLight.position.set(1.4, 2.6, 1.1);
    this.scene.add(this.sunLight);
    this.isNightMode = false;

    this.tableGroup = new THREE.Group();
    this.scene.add(this.tableGroup);

    // Physical Command Sand-Table Plinth & Bezel (dynamically scaled to map aspect ratio)
    this.plinthMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.036, 1),
      new THREE.MeshStandardMaterial({ color: 0x182232, roughness: 0.55, metalness: 0.35 })
    );
    this.plinthMesh.scale.set(TABLE_SIZE + 0.07, 1, TABLE_SIZE + 0.07);
    this.plinthMesh.position.y = -0.020;
    this.tableGroup.add(this.plinthMesh);

    this.brassTrimMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.008, 1),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.7 })
    );
    this.brassTrimMesh.scale.set(TABLE_SIZE + 0.078, 1, TABLE_SIZE + 0.078);
    this.brassTrimMesh.position.y = -0.005;
    this.tableGroup.add(this.brassTrimMesh);

    this.terrainMesh = null;
    this.waterMesh = null;
    this.bridgeGroup = new THREE.Group();
    this.forestInstMesh = null;
    this.minefieldGroup = new THREE.Group();
    this.urbanZonesGroup = new THREE.Group();
    this.viewshedGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();
    this.rangeGroup = new THREE.Group();
    this.actionHighlightGroup = new THREE.Group();
    this.orderVectorsGroup = new THREE.Group();
    this.activeActionHighlight = null;
    this.clickRipples = [];
    this.selectedRangeUnitId = null;
    this.showEnemyRingsEnabled = false;
    this.showOrderVectors = true;
    this.tableGroup.add(
      this.bridgeGroup,
      this.minefieldGroup,
      this.urbanZonesGroup,
      this.viewshedGroup,
      this.fxGroup,
      this.rangeGroup,
      this.orderVectorsGroup,
      this.actionHighlightGroup
    );

    // Articulated Multi-Part 3D Miniature Instanced Pools
    const MAX_INST = 650;
    const sGeo = buildCompositeSoldierGeo();
    const tGeo = buildCompositeTankGeo();
    const wGeo = buildCompositeCrewWeaponGeo();
    const nGeo = buildCompositeShipGeo();
    const subGeo = buildCompositeSubGeo();
    const hGeo = buildCompositeHeloGeo();
    const jGeo = buildCompositeJetGeo();
    const dGeo = buildCompositeDroneGeo();

    const blueMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.38, metalness: 0.25 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.38, metalness: 0.25 });
    const blueSubMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.28, metalness: 0.45 });
    const redSubMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.28, metalness: 0.45 });
    const wreckMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.92, metalness: 0.15 });

    this.pools = {
      blueSoldier: new THREE.InstancedMesh(sGeo, blueMat, MAX_INST),
      redSoldier: new THREE.InstancedMesh(sGeo, redMat, MAX_INST),
      blueTank: new THREE.InstancedMesh(tGeo, blueMat, MAX_INST),
      redTank: new THREE.InstancedMesh(tGeo, redMat, MAX_INST),
      blueWeapon: new THREE.InstancedMesh(wGeo, blueMat, MAX_INST),
      redWeapon: new THREE.InstancedMesh(wGeo, redMat, MAX_INST),
      blueShip: new THREE.InstancedMesh(nGeo, blueMat, 128),
      redShip: new THREE.InstancedMesh(nGeo, redMat, 128),
      blueSub: new THREE.InstancedMesh(subGeo, blueSubMat, 64),
      redSub: new THREE.InstancedMesh(subGeo, redSubMat, 64),
      blueHelo: new THREE.InstancedMesh(hGeo, blueMat, 128),
      redHelo: new THREE.InstancedMesh(hGeo, redMat, 128),
      blueJet: new THREE.InstancedMesh(jGeo, blueMat, 96),
      redJet: new THREE.InstancedMesh(jGeo, redMat, 96),
      blueDrone: new THREE.InstancedMesh(dGeo, blueMat, 192),
      redDrone: new THREE.InstancedMesh(dGeo, redMat, 192),
      wreck: new THREE.InstancedMesh(tGeo, wreckMat, 128),
    };
    Object.values(this.pools).forEach(m => { m.count = 0; m.frustumCulled = false; this.tableGroup.add(m); });

    // Combined-Arms Combat Weapon FX Instanced Pools (Tank Sabot, Autocannon/Rifle Tracers, ATGMs/Artillery/SAMs, Muzzle/Impact Flashes & Smoke)
    const tracerGeo = new THREE.BoxGeometry(0.0022, 0.0022, 0.018);
    const missileGeo = new THREE.ConeGeometry(0.0034, 0.016, 6);
    missileGeo.rotateX(Math.PI / 2);
    const flashGeo = new THREE.SphereGeometry(0.0065, 8, 8);
    const smokeGeo = new THREE.SphereGeometry(0.022, 10, 8);
    const domeGeo = new THREE.SphereGeometry(0.075, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const auraGeo = new THREE.RingGeometry(0.068, 0.074, 36);
    auraGeo.rotateX(-Math.PI / 2);

    this.fxPools = {
      blueTracer: new THREE.InstancedMesh(tracerGeo, new THREE.MeshBasicMaterial({ color: 0x7dd3fc }), 256),
      redTracer: new THREE.InstancedMesh(tracerGeo, new THREE.MeshBasicMaterial({ color: 0xfb7185 }), 256),
      ordnance: new THREE.InstancedMesh(missileGeo, new THREE.MeshBasicMaterial({ color: 0xfbbf24 }), 192),
      sam: new THREE.InstancedMesh(missileGeo, new THREE.MeshBasicMaterial({ color: 0x34d399 }), 96),
      flash: new THREE.InstancedMesh(flashGeo, new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.9 }), 192),
      smoke: new THREE.InstancedMesh(smokeGeo, new THREE.MeshStandardMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.44, roughness: 1 }), 192),
      cuasDome: new THREE.InstancedMesh(domeGeo, new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.12, wireframe: true }), 24),
      hqAura: new THREE.InstancedMesh(auraGeo, new THREE.MeshBasicMaterial({ color: 0x34d399, side: THREE.DoubleSide, transparent: true, opacity: 0.55 }), 24),
    };
    Object.values(this.fxPools).forEach(m => { m.count = 0; m.frustumCulled = false; this.tableGroup.add(m); });

    // Dynamic engagement line-of-fire indicator buffer (up to 64 active fire duels)
    this.fireLinePositions = new Float32Array(128 * 3);
    this.fireLineColors = new Float32Array(128 * 3);
    const fireLineGeo = new THREE.BufferGeometry();
    fireLineGeo.setAttribute('position', new THREE.BufferAttribute(this.fireLinePositions, 3));
    fireLineGeo.setAttribute('color', new THREE.BufferAttribute(this.fireLineColors, 3));
    fireLineGeo.setDrawRange(0, 0);
    this.fireLineSegments = new THREE.LineSegments(
      fireLineGeo,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.36 })
    );
    this.fireLineSegments.frustumCulled = false;
    this.tableGroup.add(this.fireLineSegments);

    this.sitingOverlayGroup = new THREE.Group();
    this.tableGroup.add(this.sitingOverlayGroup);

    this.s2ShadowGroup = new THREE.Group();
    this.tableGroup.add(this.s2ShadowGroup);
    this.infraOverlayGroup = new THREE.Group();
    this.tableGroup.add(this.infraOverlayGroup);
    this.regionalBackdropMesh = null;

    this.scenario = null;
    this.activePlan = null;
    this.audioEngine = null;
    // Doctrinal MCOO / S2 Dense Urban Jungle Zones (ON by default; zero 3D block building clutter, 100% clear satellite streets!)
    this.showBuildings = true;
    this.urbanJungleZones = [];
    this.urbanZonePostures = new Map();
    this.lastUrbanZonesBdaSig = '';
    this.infraAoScope = 'enemy_ao'; // 'enemy_ao' (default: Enemy/Contested AO + border crossings) | 'all' (incl. Friendly Green Zone)
    this.playerFaction = 0;
    this.showInfra = true;
    this.infraFlags = { roads: true, rail: true, bridges: true, powerFuel: true, waterAirPort: true };
    this.infrastructureDb = { roads: [], railways: [], bridges: [], utilities: [] };
    this.showS2ShadowCones = false;
    this.nestedDemPatches = [];
    this.s2CustomBuildings = [];
    this.activeBuildingMeta = [];
    this.lastBdaMap = new Map();
    this.zoomFocusWx = null;
    this.zoomFocusWy = null;
    this.zoomVisibleSpanM = 12000;
    this.urbanBuildingsDb = { woodlands: [], tuas: [], jb_sentral: [], sg_marina: [], tuas_street: [], johor_peninsular: [] };
    this.streetLodMesh = null;
    this.combatPhaseClock = 0;
    this.unitYawById = new Map();
    this.c2PendingUnitIds = new Set();
  }

  setC2PendingUnitIds(idIterable) {
    this.c2PendingUnitIds = new Set(idIterable || []);
  }

  setAudioEngine(audioEngine) {
    this.audioEngine = audioEngine;
  }

  setActivePlan(plan) {
    this.activePlan = plan;
    this.rebuildMinefieldMarkers();
  }

  rebuildMinefieldMarkers() {
    while (this.minefieldGroup.children.length) {
      this.minefieldGroup.remove(this.minefieldGroup.children[0]);
    }
    const mfActive = this.scenario?.minefield_active || this.activePlan?.minefield_active;
    if (!this.scenario || !mfActive) return;
    const mx = this.scenario.minefield_x_m || this.activePlan?.minefield_x_m || 0;
    const my = this.scenario.minefield_y_m || this.activePlan?.minefield_y_m || 0;
    if (mx <= 0 && my <= 0) return;

    const center = this.worldToTable(mx, my);
    const coneGeo = new THREE.ConeGeometry(0.0055, 0.012, 6);
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0x991b1b, emissiveIntensity: 0.55 });
    for (let i = 0; i < 9; i++) {
      const ang = (i / 9) * Math.PI * 2;
      const rad = (i % 2 === 0) ? 0.022 : 0.012;
      const m = new THREE.Mesh(coneGeo, coneMat);
      m.position.set(center.x + Math.cos(ang) * rad, center.y + 0.007, center.z + Math.sin(ang) * rad);
      this.minefieldGroup.add(m);
    }
    const hazardRing = new THREE.Mesh(
      new THREE.RingGeometry(0.024, 0.028, 32),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    hazardRing.rotation.x = -Math.PI / 2;
    hazardRing.position.set(center.x, center.y + 0.003, center.z);
    this.minefieldGroup.add(hazardRing);
  }

  setBuildingsVisible(visible) {
    this.showBuildings = !!visible;
    this.urbanZonesGroup.visible = this.showBuildings;
    this.rebuild3dUrbanJungleZones();
    this.rebuildS2ShadowCones();
  }

  setInfraAoScope(scope, playerFaction = 0) {
    const nextScope = scope === 'all' ? 'all' : 'enemy_ao';
    const nextFaction = Number(playerFaction) === 1 ? 1 : 0;
    const changed = (this.infraAoScope !== nextScope) || (this.playerFaction !== nextFaction);
    this.infraAoScope = nextScope;
    this.playerFaction = nextFaction;
    if (changed && this.scenario) {
      this.rebuild3dUrbanJungleZones();
      this.rebuildInfra3dBeacons(this.scenario);
      this.rebuildS2ShadowCones();
    }
  }

  computeJohorStraitMidLat(lon) {
    // Exact 10-vertex Tebrau / Johor Strait sovereign mid-channel polyline (keeps Senoko/Sembawang in SG & Pasir Gudang/JB in Johor!)
    const STRAIT = [
      [103.580, 1.315],
      [103.633, 1.352],
      [103.685, 1.418],
      [103.745, 1.446],
      [103.769, 1.451],
      [103.805, 1.472],
      [103.845, 1.468],
      [103.905, 1.426],
      [103.988, 1.418],
      [104.090, 1.402],
    ];
    if (lon <= STRAIT[0][0]) return STRAIT[0][1];
    if (lon >= STRAIT[STRAIT.length - 1][0]) return STRAIT[STRAIT.length - 1][1];
    for (let i = 0; i < STRAIT.length - 1; i++) {
      const [x0, y0] = STRAIT[i];
      const [x1, y1] = STRAIT[i + 1];
      if (lon >= x0 && lon <= x1) {
        const t = (lon - x0) / Math.max(1e-6, x1 - x0);
        return y0 + t * (y1 - y0);
      }
    }
    return 1.445;
  }

  isWorldPointInEnemyOrContestedAo(wx, wy, lat, lon, isBridgeOrCrossBorder = false) {
    if (this.infraAoScope === 'all') return true;
    const sc = this.scenario;
    const gb = sc?.geo_bounds;
    const t = sc?.terrain;
    if (!sc || !t) return true;

    const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
    const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);
    const maxSpan = Math.max(spanW, spanH);
    const myFaction = this.playerFaction === 1 ? 1 : 0;
    const units = Array.isArray(sc.units) ? sc.units : [];
    const foeUnits = units.filter(u => Number(u.faction) !== myFaction);
    const myUnits = units.filter(u => Number(u.faction) === myFaction);
    if (!foeUnits.length) return true;

    // Contested tactical radius around active/initial Enemy formations & contested defensive objectives
    const contestedRadM = Math.max(1150, Math.min(4600, maxSpan * 0.052));
    for (let i = 0; i < foeUnits.length; i++) {
      const u = foeUnits[i];
      if ((Number(u.operating_alt_or_depth_m || 0)) > 150) continue; // Ignore high-altitude aircraft orbits over home base
      if (Math.hypot(wx - Number(u.pos_x_m || 0), wy - Number(u.pos_y_m || 0)) <= contestedRadM) {
        return true;
      }
    }
    if (Number(sc.mission_posture) === 1 && Number(sc.objective_x_m) > 0) {
      if (Math.hypot(wx - Number(sc.objective_x_m), wy - Number(sc.objective_y_m)) <= contestedRadM * 1.15) {
        return true;
      }
    }

    // 1. Singapore–Malaysia Theater: Sovereign Tebrau / Johor Strait Mid-Channel Boundary
    if (gb && Number.isFinite(lat) && Number.isFinite(lon) &&
        gb.min_lat_deg >= 0.8 && gb.max_lat_deg <= 6.8 &&
        gb.min_lon_deg >= 99.5 && gb.max_lon_deg <= 105.2) {
      if (lat < 1.215) return false; // Exclude southern Batam/Riau islands outside AO
      const sLat = this.computeJohorStraitMidLat(lon);
      // Cross-border strategic crossings (Causeway, Tuas Second Link & Cross-Strait Water Mains) always belong to contested AO
      if (isBridgeOrCrossBorder && Math.abs(lat - sLat) <= 0.016 && lon >= 103.61 && lon <= 104.02) {
        return true;
      }
      return myFaction === 0 ? (lat > sLat) : (lat < sLat);
    }

    // 2. General Global Theater: Friendly-to-Enemy Operational Axis Line-of-Contact Filter
    if (!myUnits.length) return true;
    const meanXY = (arr) => {
      const gnd = arr.filter(u => Number(u.operating_alt_or_depth_m || 0) <= 150);
      const src = gnd.length ? gnd : arr;
      let sx = 0, sy = 0;
      for (let i = 0; i < src.length; i++) {
        sx += Number(src[i].pos_x_m || 0);
        sy += Number(src[i].pos_y_m || 0);
      }
      return [sx / src.length, sy / src.length];
    };
    const [mx, my] = meanXY(myUnits);
    const [fx, fy] = meanXY(foeUnits);
    const adx = fx - mx, ady = fy - my;
    const aLen = Math.hypot(adx, ady);
    if (aLen < 100) return true;
    const ux = adx / aLen, uy = ady / aLen;

    let minFoeProj = Infinity;
    for (let i = 0; i < foeUnits.length; i++) {
      if (Number(foeUnits[i].operating_alt_or_depth_m || 0) > 150) continue;
      const p = (foeUnits[i].pos_x_m - mx) * ux + (foeUnits[i].pos_y_m - my) * uy;
      if (p < minFoeProj) minFoeProj = p;
    }
    const myProjs = myUnits
      .filter(u => Number(u.operating_alt_or_depth_m || 0) <= 150)
      .map(u => (u.pos_x_m - mx) * ux + (u.pos_y_m - my) * uy)
      .sort((a, b) => a - b);
    const fwdMyProj = myProjs.length ? myProjs[Math.min(myProjs.length - 1, Math.floor(myProjs.length * 0.78))] : 0;
    const borderBuf = isBridgeOrCrossBorder ? Math.max(400, maxSpan * 0.032) : Math.max(200, maxSpan * 0.015);
    const contactProj = Math.min(minFoeProj, (minFoeProj + fwdMyProj) * 0.5) - borderBuf;
    const ptProj = (wx - mx) * ux + (wy - my) * uy;
    return ptProj >= contactProj;
  }

  getVisibleUrbanJungleZones() {
    if (!Array.isArray(this.urbanJungleZones)) return [];
    if (this.infraAoScope === 'all') return this.urbanJungleZones;
    return this.urbanJungleZones.filter(z =>
      z.isCustomS2 ||
      (z.posture && z.posture !== 'MONITOR') ||
      this.isWorldPointInEnemyOrContestedAo(z.cx, z.cy, z.lat, z.lon, false)
    );
  }

  setUrbanZonePosture(zoneId, posture) {
    if (!zoneId) return;
    if (!posture || posture === 'MONITOR') {
      this.urbanZonePostures.delete(zoneId);
    } else {
      this.urbanZonePostures.set(zoneId, posture);
    }
    this.refreshUrbanJungleZoneMetricsAndBda(true);
  }

  setNestedDemPatches(patches) {
    this.nestedDemPatches = Array.isArray(patches) ? patches : [];
  }

  setS2CustomBuildings(entries) {
    this.s2CustomBuildings = Array.isArray(entries) ? entries : [];
    if (this.scenario) {
      this.rebuild3dBuildings(this.scenario);
    }
  }

  setS2ShadowConesVisible(visible) {
    this.showS2ShadowCones = !!visible;
    this.rebuildS2ShadowCones();
  }

  samplePatchBilinear(patch, lat, lon) {
    const fx = Math.max(0, Math.min(patch.width - 1.001, ((lon - patch.min_lon_deg) / Math.max(1e-6, patch.max_lon_deg - patch.min_lon_deg)) * (patch.width - 1)));
    const fy = Math.max(0, Math.min(patch.height - 1.001, ((lat - patch.min_lat_deg) / Math.max(1e-6, patch.max_lat_deg - patch.min_lat_deg)) * (patch.height - 1)));
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const i00 = y0 * patch.width + x0;
    const i10 = i00 + 1;
    const i01 = i00 + patch.width;
    const i11 = i01 + 1;
    const e00 = patch.elevation_m[i00] ?? 0, e10 = patch.elevation_m[i10] ?? 0;
    const e01 = patch.elevation_m[i01] ?? 0, e11 = patch.elevation_m[i11] ?? 0;
    const elev = (1 - ty) * ((1 - tx) * e00 + tx * e10) + ty * ((1 - tx) * e01 + tx * e11);
    let mob = 1.0;
    if (patch.mobility_factor && patch.mobility_factor.length) {
      const m00 = patch.mobility_factor[i00] ?? 1, m10 = patch.mobility_factor[i10] ?? 1;
      const m01 = patch.mobility_factor[i01] ?? 1, m11 = patch.mobility_factor[i11] ?? 1;
      mob = (1 - ty) * ((1 - tx) * m00 + tx * m10) + ty * ((1 - tx) * m01 + tx * m11);
    }
    return { elev, mob };
  }

  sampleMultiResDemAtWorld(wx, wy) {
    const gb = this.scenario?.geo_bounds;
    const t = this.scenario?.terrain;
    if (!gb || !t || gb.max_lat_deg <= gb.min_lat_deg || !this.nestedDemPatches.length) {
      return {
        elev: this.sampleElevationBilinear(wx, wy),
        mob: this.sampleMobilityBilinear(wx, wy),
      };
    }
    const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
    const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);
    const lon = gb.min_lon_deg + (wx / spanW) * (gb.max_lon_deg - gb.min_lon_deg);
    const lat = gb.min_lat_deg + (wy / spanH) * (gb.max_lat_deg - gb.min_lat_deg);

    let finest = null;
    let featherWeight = 1.0;
    let fallback = null;
    for (let i = 0; i < this.nestedDemPatches.length; i++) {
      const p = this.nestedDemPatches[i];
      if (lat >= p.min_lat_deg && lat <= p.max_lat_deg && lon >= p.min_lon_deg && lon <= p.max_lon_deg) {
        if (!finest) {
          finest = this.samplePatchBilinear(p, lat, lon);
          const u = (lon - p.min_lon_deg) / Math.max(1e-6, p.max_lon_deg - p.min_lon_deg);
          const v = (lat - p.min_lat_deg) / Math.max(1e-6, p.max_lat_deg - p.min_lat_deg);
          const edgeDist = Math.min(u, 1 - u, v, 1 - v);
          featherWeight = Math.min(1.0, edgeDist / 0.08);
          if (featherWeight >= 0.999) return finest;
        } else {
          fallback = this.samplePatchBilinear(p, lat, lon);
          break;
        }
      }
    }
    if (finest && fallback) {
      return {
        elev: finest.elev * featherWeight + fallback.elev * (1 - featherWeight),
        mob: finest.mob * featherWeight + fallback.mob * (1 - featherWeight),
      };
    }
    if (finest) return finest;
    return {
      elev: this.sampleElevationBilinear(wx, wy),
      mob: this.sampleMobilityBilinear(wx, wy),
    };
  }

  setRegionalContextBackdrop(backdropCanvas, regionMinLat, regionMaxLat, regionMinLon, regionMaxLon) {
    if (this.regionalBackdropMesh) {
      this.tableGroup.remove(this.regionalBackdropMesh);
      this.regionalBackdropMesh.geometry.dispose();
      if (this.regionalBackdropMesh.material.map) this.regionalBackdropMesh.material.map.dispose();
      this.regionalBackdropMesh.material.dispose();
      this.regionalBackdropMesh = null;
    }
    const gb = this.scenario?.geo_bounds;
    const t = this.scenario?.terrain;
    if (!backdropCanvas || !gb || !t || gb.max_lat_deg <= gb.min_lat_deg) return;
    const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
    const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);
    if (spanW > 32000) return; // Macro maps already cover the full region

    const scale = this.getScale();
    const wx0 = ((regionMinLon - gb.min_lon_deg) / (gb.max_lon_deg - gb.min_lon_deg)) * spanW;
    const wx1 = ((regionMaxLon - gb.min_lon_deg) / (gb.max_lon_deg - gb.min_lon_deg)) * spanW;
    const wy0 = ((regionMinLat - gb.min_lat_deg) / (gb.max_lat_deg - gb.min_lat_deg)) * spanH;
    const wy1 = ((regionMaxLat - gb.min_lat_deg) / (gb.max_lat_deg - gb.min_lat_deg)) * spanH;

    const wTbl = Math.max(0.5, (wx1 - wx0) * scale);
    const dTbl = Math.max(0.5, (wy1 - wy0) * scale);
    const cxTbl = (((wx0 + wx1) * 0.5) - spanW * 0.5) * scale;
    const czTbl = -((((wy0 + wy1) * 0.5) - spanH * 0.5) * scale);

    const geo = new THREE.PlaneGeometry(wTbl, dTbl, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const tex = new THREE.CanvasTexture(backdropCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.92,
      metalness: 0.02,
      transparent: true,
      opacity: 0.86,
    });
    this.regionalBackdropMesh = new THREE.Mesh(geo, mat);
    this.regionalBackdropMesh.position.set(cxTbl, -0.0012, czTbl);
    this.tableGroup.add(this.regionalBackdropMesh);
  }

  getScale() {
    if (!this.scenario) return 0.0001;
    const t = this.scenario.terrain;
    const spanW = (t.width - 1) * t.cell_size_meters;
    const spanH = (t.height - 1) * t.cell_size_meters;
    return TABLE_SIZE / Math.max(spanW, spanH, 1);
  }

  getVerticalExag() {
    if (!this.scenario) return 2.0;
    const cs = this.scenario.terrain.cell_size_meters;
    return cs < 220 ? 2.6 : (cs < 2500 ? 11.0 : 20.0);
  }

  sampleElevationBilinear(wx, wy) {
    if (!this.scenario || !this.scenario.terrain) return 0;
    const t = this.scenario.terrain;
    const fx = Math.max(0, Math.min(t.width - 1.001, wx / t.cell_size_meters));
    const fy = Math.max(0, Math.min(t.height - 1.001, wy / t.cell_size_meters));
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const h00 = t.elevation_m[y0 * t.width + x0] ?? 0;
    const h10 = t.elevation_m[y0 * t.width + (x0 + 1)] ?? 0;
    const h01 = t.elevation_m[(y0 + 1) * t.width + x0] ?? 0;
    const h11 = t.elevation_m[(y0 + 1) * t.width + (x0 + 1)] ?? 0;
    return (1 - ty) * ((1 - tx) * h00 + tx * h10) + ty * ((1 - tx) * h01 + tx * h11);
  }

  sampleLandElevationBilinear(wx, wy) {
    if (!this.scenario || !this.scenario.terrain) return 0;
    const t = this.scenario.terrain;
    const fx = Math.max(0, Math.min(t.width - 1.001, wx / t.cell_size_meters));
    const fy = Math.max(0, Math.min(t.height - 1.001, wy / t.cell_size_meters));
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const h00 = Math.max(0, t.elevation_m[y0 * t.width + x0] ?? 0);
    const h10 = Math.max(0, t.elevation_m[y0 * t.width + (x0 + 1)] ?? 0);
    const h01 = Math.max(0, t.elevation_m[(y0 + 1) * t.width + x0] ?? 0);
    const h11 = Math.max(0, t.elevation_m[(y0 + 1) * t.width + (x0 + 1)] ?? 0);
    return (1 - ty) * ((1 - tx) * h00 + tx * h10) + ty * ((1 - tx) * h01 + tx * h11);
  }

  sampleMobilityBilinear(wx, wy) {
    if (!this.scenario || !this.scenario.terrain) return 1.0;
    const t = this.scenario.terrain;
    if (!t.mobility_factor || !t.mobility_factor.length) return 1.0;
    const fx = Math.max(0, Math.min(t.width - 1.001, wx / t.cell_size_meters));
    const fy = Math.max(0, Math.min(t.height - 1.001, wy / t.cell_size_meters));
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const m00 = t.mobility_factor[y0 * t.width + x0] ?? 1.0;
    const m10 = t.mobility_factor[y0 * t.width + (x0 + 1)] ?? 1.0;
    const m01 = t.mobility_factor[(y0 + 1) * t.width + x0] ?? 1.0;
    const m11 = t.mobility_factor[(y0 + 1) * t.width + (x0 + 1)] ?? 1.0;
    return (1 - ty) * ((1 - tx) * m00 + tx * m10) + ty * ((1 - tx) * m01 + tx * m11);
  }

  sampleTableSurfaceY(wx, wy) {
    if (!this.scenario || !this.scenario.terrain) return 0;
    const scale = this.getScale();
    const vExag = this.getVerticalExag();
    const elev = this.sampleElevationBilinear(wx, wy);
    const mob = this.sampleMobilityBilinear(wx, wy);
    if (this.hasWaterCells && mob <= 0.25 && elev <= 0.65) {
      // Water surface height for ships / amphibious craft (terrain bed sits below y=0)
      return 0.0003;
    }
    const landElev = this.sampleLandElevationBilinear(wx, wy);
    const rawY = Math.min(0.24, landElev * scale * vExag);
    return this.hasWaterCells ? Math.max(0.0009, rawY) : Math.max(0.0, rawY);
  }

  worldToTable(wx, wy) {
    if (!this.scenario || !this.scenario.terrain) return new THREE.Vector3(0, 0, 0);
    const t = this.scenario.terrain;
    const spanW = (t.width - 1) * t.cell_size_meters;
    const spanH = (t.height - 1) * t.cell_size_meters;
    const scale = this.getScale();
    return new THREE.Vector3(
      (wx - spanW * 0.5) * scale,
      this.sampleTableSurfaceY(wx, wy),
      -(wy - spanH * 0.5) * scale
    );
  }

  tableToWorld(pt) {
    if (!this.scenario || !this.scenario.terrain) return { wx: 0, wy: 0 };
    const t = this.scenario.terrain;
    const spanW = (t.width - 1) * t.cell_size_meters;
    const spanH = (t.height - 1) * t.cell_size_meters;
    const scale = this.getScale();
    return {
      wx: Math.max(0, Math.min(spanW, pt.x / scale + spanW * 0.5)),
      wy: Math.max(0, Math.min(spanH, -pt.z / scale + spanH * 0.5)),
    };
  }

  rebuildTerrainAndBuildings(scenario, mapCanvas) {
    this.scenario = scenario;
    this.clearViewshed();
    this.clearStreetLodPatch();
    if (this.terrainMesh) {
      this.tableGroup.remove(this.terrainMesh);
      this.terrainMesh.geometry.dispose();
      if (this.terrainMesh.material.map) this.terrainMesh.material.map.dispose();
      this.terrainMesh.material.dispose();
    }

    const t = scenario.terrain;
    const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
    const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);
    const scale = this.getScale();
    const vExag = this.getVerticalExag();

    // Scale physical sand-table plinth & brass bezel proportionally to Cardinal's metric (spanW x spanH)
    const tableW = Math.max(0.32, spanW * scale);
    const tableD = Math.max(0.32, spanH * scale);
    if (this.plinthMesh) this.plinthMesh.scale.set(tableW + 0.07, 1, tableD + 0.07);
    if (this.brassTrimMesh) this.brassTrimMesh.scale.set(tableW + 0.078, 1, tableD + 0.078);

    // Detect whether Cardinal's numerical grid contains true water cells (elev <= 0.65 && mob <= 0.25)
    let waterCount = 0;
    for (let k = 0; k < t.elevation_m.length; k++) {
      const e = t.elevation_m[k] ?? 10;
      const m = t.mobility_factor ? (t.mobility_factor[k] ?? 1) : 1;
      if (e <= 0.65 && m <= 0.25) waterCount++;
    }
    this.hasWaterCells = waterCount > 0;

    // DEM-node-exact adaptive mesh subdivision so every Cardinal cell (gx, gy) hits an exact 3D vertex
    const maxGrid = Math.max(t.width, t.height);
    const subDiv = maxGrid <= 96 ? 2 : 1;
    const RES_X = Math.max(2, (t.width - 1) * subDiv + 1);
    const RES_Y = Math.max(2, (t.height - 1) * subDiv + 1);

    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(RES_X * RES_Y * 3);
    const uvs = new Float32Array(RES_X * RES_Y * 2);

    for (let j = 0; j < RES_Y; j++) {
      const v = j / (RES_Y - 1);
      const wy = v * spanH;
      for (let i = 0; i < RES_X; i++) {
        const u = i / (RES_X - 1);
        const wx = u * spanW;
        const idx = j * RES_X + i;
        const elev = this.sampleElevationBilinear(wx, wy);
        const mob = this.sampleMobilityBilinear(wx, wy);

        let yTable;
        if (this.hasWaterCells && mob <= 0.25 && elev <= 0.65) {
          // Depress bathymetric seabed proportionally to depth below y=0 specular water plane
          const depthK = Math.min(1.0, Math.max(0, -elev) / 600.0);
          yTable = -0.0014 - 0.0032 * depthK;
        } else {
          const landElev = this.sampleLandElevationBilinear(wx, wy);
          const rawY = Math.min(0.24, landElev * scale * vExag);
          yTable = this.hasWaterCells ? Math.max(0.0009, rawY) : Math.max(0.0, rawY);
        }

        positions[idx * 3] = (wx - spanW * 0.5) * scale;
        positions[idx * 3 + 1] = yTable;
        positions[idx * 3 + 2] = -(wy - spanH * 0.5) * scale;

        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = v;
      }
    }

    const indices = [];
    for (let j = 0; j < RES_Y - 1; j++) {
      for (let i = 0; i < RES_X - 1; i++) {
        const i0 = j * RES_X + i, i1 = i0 + 1, i2 = i0 + RES_X, i3 = i2 + 1;
        indices.push(i0, i1, i2, i1, i3, i2);
      }
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const tex = new THREE.CanvasTexture(mapCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.terrainMesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82, metalness: 0.05 })
    );
    this.tableGroup.add(this.terrainMesh);

    this.rebuildWaterBridgesAndForest(scenario, tableW, tableD);
    this.rebuild3dBuildings(scenario);
    this.rebuildMinefieldMarkers();
  }

  extractDataDrivenBridgeSpans(t) {
    const w = t.width, h = t.height, cs = t.cell_size_meters;
    if (!t.mobility_factor || t.mobility_factor.length !== w * h) return [];
    const isWater = (idx) => (t.mobility_factor[idx] ?? 1) <= 0.25 && (t.elevation_m[idx] ?? 10) <= 0.65;
    const bMask = new Uint8Array(w * h);

    for (let gy = 0; gy < h; gy++) {
      for (let gx = 0; gx < w; gx++) {
        const idx = gy * w + gx;
        const mob = t.mobility_factor[idx];
        if (mob >= 0.93 && mob <= 0.962) {
          let nearWater = false;
          for (let dy = -2; dy <= 2 && !nearWater; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              const nx = gx + dx, ny = gy + dy;
              if (nx >= 0 && nx < w && ny >= 0 && ny < h && isWater(ny * w + nx)) {
                nearWater = true;
                break;
              }
            }
          }
          if (nearWater) bMask[idx] = 1;
        }
      }
    }

    const seen = new Uint8Array(w * h);
    const spans = [];
    for (let i = 0; i < w * h; i++) {
      if (!bMask[i] || seen[i]) continue;
      const q = [i];
      seen[i] = 1;
      const comp = [];
      while (q.length) {
        const cur = q.pop();
        const cx = cur % w;
        const cy = Math.floor(cur / w);
        comp.push([cx * cs, cy * cs]);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx, ny = cy + dy;
            if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
              const ni = ny * w + nx;
              if (bMask[ni] && !seen[ni]) {
                seen[ni] = 1;
                q.push(ni);
              }
            }
          }
        }
      }
      if (comp.length >= 5) {
        let mx = 0, my = 0;
        for (const [px, py] of comp) { mx += px; my += py; }
        mx /= comp.length; my /= comp.length;
        let cxx = 0, cyy = 0, cxy = 0;
        for (const [px, py] of comp) {
          const dx = px - mx, dy = py - my;
          cxx += dx * dx; cyy += dy * dy; cxy += dx * dy;
        }
        const theta = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
        const ux = Math.cos(theta), uy = Math.sin(theta);
        let minP = Infinity, maxP = -Infinity;
        for (const [px, py] of comp) {
          const pr = (px - mx) * ux + (py - my) * uy;
          if (pr < minP) minP = pr;
          if (pr > maxP) maxP = pr;
        }
        const spanW = (w - 1) * cs, spanH = (h - 1) * cs;
        const ax = Math.max(0, Math.min(spanW, mx + ux * (minP - 0.65 * cs)));
        const ay = Math.max(0, Math.min(spanH, my + uy * (minP - 0.65 * cs)));
        const bx = Math.max(0, Math.min(spanW, mx + ux * (maxP + 0.65 * cs)));
        const by = Math.max(0, Math.min(spanH, my + uy * (maxP + 0.65 * cs)));
        spans.push([this.worldToTable(ax, ay), this.worldToTable(bx, by)]);
      }
    }
    return spans;
  }

  rebuildWaterBridgesAndForest(scenario, tableW = TABLE_SIZE, tableD = TABLE_SIZE) {
    if (this.waterMesh) {
      this.tableGroup.remove(this.waterMesh);
      this.waterMesh.geometry.dispose();
      this.waterMesh.material.dispose();
      this.waterMesh = null;
    }
    while (this.bridgeGroup.children.length) {
      this.bridgeGroup.remove(this.bridgeGroup.children[0]);
    }
    if (this.forestInstMesh) {
      this.tableGroup.remove(this.forestInstMesh);
      this.forestInstMesh.dispose();
      this.forestInstMesh = null;
    }

    // 1. Animated Specular Water Plane sized to proportional (tableW x tableD), active ONLY when Cardinal has water cells
    if (this.hasWaterCells) {
      const waterGeo = new THREE.PlaneGeometry(tableW * 0.996, tableD * 0.996, 24, 24);
      waterGeo.rotateX(-Math.PI / 2);
      const waterMat = new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        roughness: 0.16,
        metalness: 0.72,
        transparent: true,
        opacity: 0.44,
      });
      this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
      this.waterMesh.position.y = 0.00025;
      this.tableGroup.add(this.waterMesh);
    }

    // 2. Reconciled 3D Bridge Decks & Support Piers (Woodlands/Tuas + Worldwide Data-Driven Bridge Cells)
    const bKey = scenario.geo_bounds?.building_set_key || '';
    const t = scenario.terrain;
    const spanW = (t.width - 1) * t.cell_size_meters;
    const spanH = (t.height - 1) * t.cell_size_meters;
    const bridgeSpans = [];
    if (bKey === 'woodlands' || bKey === 'tuas') {
      const pA = bKey === 'woodlands'
        ? this.worldToTable(spanW * 0.495, spanH * 0.36)
        : this.worldToTable(spanW * 0.48, spanH * 0.24);
      const pB = bKey === 'woodlands'
        ? this.worldToTable(spanW * 0.505, spanH * 0.55)
        : this.worldToTable(spanW * 0.36, spanH * 0.52);
      bridgeSpans.push([pA, pB]);
    } else if (this.hasWaterCells) {
      bridgeSpans.push(...this.extractDataDrivenBridgeSpans(t));
    }

    const deckMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.48, metalness: 0.32 });
    const pierMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.65 });
    for (const [pA, pB] of bridgeSpans) {
      const mid = pA.clone().lerp(pB, 0.5);
      const len = Math.max(0.015, pA.distanceTo(pB));
      const ang = Math.atan2(pB.x - pA.x, pB.z - pA.z);
      const deckY = Math.max(pA.y, pB.y, 0.0012) + 0.0055;

      const deck = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.0038, len), deckMat);
      deck.position.set(mid.x, deckY, mid.z);
      deck.rotation.y = ang;
      this.bridgeGroup.add(deck);

      const numPiers = Math.max(2, Math.min(7, Math.round(len / 0.032)));
      const pierH = Math.max(0.005, deckY + 0.001);
      const pierGeo = new THREE.CylinderGeometry(0.0020, 0.0025, pierH, 8);
      for (let p = 1; p <= numPiers; p++) {
        const pt = pA.clone().lerp(pB, p / (numPiers + 1));
        const pier = new THREE.Mesh(pierGeo, pierMat);
        pier.position.set(pt.x, deckY - pierH * 0.5, pt.z);
        this.bridgeGroup.add(pier);
      }
    }

    // 3. Tropical Forest Canopy Clusters on Vegetated Ridges
    const treePlacements = [];
    const stride = Math.max(2, Math.floor(t.width / 36));
    for (let gy = 2; gy < t.height - 2; gy += stride) {
      for (let gx = 2; gx < t.width - 2; gx += stride) {
        const idx = gy * t.width + gx;
        const elev = t.elevation_m[idx] || 0;
        const cov = t.cover_bonus ? (t.cover_bonus[idx] || 0) : 0;
        const mob = t.mobility_factor ? (t.mobility_factor[idx] ?? 1) : 1;
        if (elev > 8.0 && mob > 0.35 && (cov >= 0.24 || elev > 24.0) && treePlacements.length < 260) {
          const jx = ((gx * 73 + gy * 37) % 11 - 5) * 0.08 * t.cell_size_meters;
          const jy = ((gx * 29 + gy * 53) % 11 - 5) * 0.08 * t.cell_size_meters;
          treePlacements.push(this.worldToTable(gx * t.cell_size_meters + jx, gy * t.cell_size_meters + jy));
        }
      }
    }
    if (treePlacements.length > 0) {
      const canopyGeo = new THREE.ConeGeometry(0.0068, 0.015, 7);
      canopyGeo.translate(0, 0.0075, 0);
      const canopyMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.88, metalness: 0.04 });
      const forest = new THREE.InstancedMesh(canopyGeo, canopyMat, treePlacements.length);
      const dummy = new THREE.Object3D();
      treePlacements.forEach((pt, i) => {
        dummy.position.copy(pt);
        const s = 0.82 + ((i * 17) % 7) * 0.07;
        dummy.scale.set(s, s * 1.1, s);
        dummy.rotation.set(0, (i * 1.1) % (Math.PI * 2), 0);
        dummy.updateMatrix();
        forest.setMatrixAt(i, dummy.matrix);
      });
      forest.count = treePlacements.length;
      forest.instanceMatrix.needsUpdate = true;
      this.forestInstMesh = forest;
      this.tableGroup.add(forest);
    }
  }

  updateDrapedTexture(mapCanvas) {
    this.clearStreetLodPatch();
    if (!this.terrainMesh) return;
    const tex = new THREE.CanvasTexture(mapCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    if (this.terrainMesh.material.map) this.terrainMesh.material.map.dispose();
    this.terrainMesh.material.map = tex;
    this.terrainMesh.material.needsUpdate = true;
  }

  setNightVisionMode(isNight) {
    this.isNightMode = !!isNight;
    if (this.isNightMode) {
      if (!this.renderer.xr.isPresenting) {
        this.scene.background = new THREE.Color(0x041410);
      }
      this.hemiLight.color.setHex(0x34d399);
      this.hemiLight.groundColor.setHex(0x052e16);
      this.hemiLight.intensity = 0.92;
      this.sunLight.color.setHex(0x6ee7b7);
      this.sunLight.intensity = 0.95;
    } else {
      if (!this.renderer.xr.isPresenting) {
        this.scene.background = new THREE.Color(0x0b121e);
      }
      this.hemiLight.color.setHex(0xe2e8f0);
      this.hemiLight.groundColor.setHex(0x1e293b);
      this.hemiLight.intensity = 1.15;
      this.sunLight.color.setHex(0xfff7ed);
      this.sunLight.intensity = 1.9;
    }
  }

  clearStreetLodPatch() {
    if (this.streetLodMesh) {
      this.tableGroup.remove(this.streetLodMesh);
      this.streetLodMesh.geometry.dispose();
      if (this.streetLodMesh.material.map) this.streetLodMesh.material.map.dispose();
      this.streetLodMesh.material.dispose();
      this.streetLodMesh = null;
    }
  }

  updateStreetLodPatch(patchCanvas, minWx, maxWx, minWy, maxWy) {
    this.clearStreetLodPatch();
    if (!this.scenario?.terrain || !patchCanvas) return;
    const t = this.scenario.terrain;
    const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
    const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);
    const scale = this.getScale();
    const vExag = this.getVerticalExag();

    const RX = 64, RY = 64;
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(RX * RY * 3);
    const uvs = new Float32Array(RX * RY * 2);
    for (let j = 0; j < RY; j++) {
      const v = j / (RY - 1);
      const wy = minWy + v * (maxWy - minWy);
      for (let i = 0; i < RX; i++) {
        const u = i / (RX - 1);
        const wx = minWx + u * (maxWx - minWx);
        const idx = j * RX + i;
        const { elev, mob } = this.sampleMultiResDemAtWorld(wx, wy);
        let yTable;
        if (this.hasWaterCells && mob <= 0.25 && elev <= 0.65) {
          yTable = 0.00032;
        } else {
          const landElev = Math.max(0, elev);
          const rawY = Math.min(0.24, landElev * scale * vExag);
          yTable = (this.hasWaterCells ? Math.max(0.0009, rawY) : Math.max(0.0, rawY)) + 0.00038;
        }
        positions[idx * 3] = (wx - spanW * 0.5) * scale;
        positions[idx * 3 + 1] = yTable;
        positions[idx * 3 + 2] = -(wy - spanH * 0.5) * scale;
        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = v;
      }
    }
    const indices = [];
    for (let j = 0; j < RY - 1; j++) {
      for (let i = 0; i < RX - 1; i++) {
        const i0 = j * RX + i, i1 = i0 + 1, i2 = i0 + RX, i3 = i2 + 1;
        indices.push(i0, i1, i2, i1, i3, i2);
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const tex = new THREE.CanvasTexture(patchCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.82,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.streetLodMesh = new THREE.Mesh(geo, mat);
    this.tableGroup.add(this.streetLodMesh);
  }

  resolveActiveUrbanBuildings(scenario) {
    const gb = scenario?.geo_bounds;
    const t = scenario?.terrain;
    if (!gb || !t || gb.max_lat_deg <= gb.min_lat_deg || gb.max_lon_deg <= gb.min_lon_deg) return [];

    // Mirror Rust `collect_theater_urban_buildings` 1-to-1 in O(N) time so `sourceIdx` matches `BuildingBdaSample.bldg_idx`!
    const merged = [];
    const seen = new Set();
    const pushDedup = (cand) => {
      if (!cand) return;
      if (cand.lat < gb.min_lat_deg || cand.lat > gb.max_lat_deg || cand.lon < gb.min_lon_deg || cand.lon > gb.max_lon_deg) return;
      const qk = `${Math.round(cand.lat * 1000000)}_${Math.round(cand.lon * 1000000)}`;
      if (seen.has(qk)) return;
      seen.add(qk);
      merged.push({ ...cand });
    };

    if (scenario.dynamic_buildings && scenario.dynamic_buildings.length) {
      scenario.dynamic_buildings.forEach(pushDedup);
    } else {
      const sets = ['jb_sentral', 'sg_marina', 'tuas_street', 'woodlands', 'tuas', 'johor_peninsular'];
      sets.forEach(k => (this.urbanBuildingsDb[k] || []).forEach(pushDedup));
    }

    const overlays = [
      ...(Array.isArray(scenario.s2_urban_overlay) ? scenario.s2_urban_overlay : []),
      ...(Array.isArray(this.s2CustomBuildings) ? this.s2CustomBuildings : []),
    ];
    overlays.forEach((ov) => {
      if (!ov) return;
      let mIdx = -1;
      if (ov.building_id) {
        mIdx = merged.findIndex(m => m.building_id && m.building_id === ov.building_id);
      }
      if (mIdx < 0) {
        mIdx = merged.findIndex(m => Math.abs(m.lat - ov.lat) < 0.00018 && Math.abs(m.lon - ov.lon) < 0.00018);
      }
      if (mIdx >= 0) {
        merged[mIdx] = { ...ov };
      } else if (ov.lat >= gb.min_lat_deg && ov.lat <= gb.max_lat_deg && ov.lon >= gb.min_lon_deg && ov.lon <= gb.max_lon_deg) {
        merged.push({ ...ov });
      }
    });

    return merged;
  }

  isBuildingDryOnTerrain(wx, wy, wm, dm) {
    const t = this.scenario?.terrain;
    if (!t || !t.elevation_m?.length) return true;
    const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
    const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);
    const rx = Math.min(24, wm * 0.45);
    const ry = Math.min(24, dm * 0.45);
    const pts = [
      [wx, wy],
      [wx - rx, wy - ry],
      [wx + rx, wy - ry],
      [wx - rx, wy + ry],
      [wx + rx, wy + ry],
    ];
    for (const [px, py] of pts) {
      const cx = Math.max(0, Math.min(spanW, px));
      const cy = Math.max(0, Math.min(spanH, py));
      const { elev, mob } = this.sampleMultiResDemAtWorld(cx, cy);
      if (elev <= 1.2 || mob <= 0.36) return false;
      if (mob >= 0.935 && mob <= 0.945 && elev <= 6.5) return false;
    }
    return true;
  }

  rebuild3dBuildings(scenario) {
    this.activeBuildingMeta = [];
    this.urbanJungleZones = [];
    const gb = scenario?.geo_bounds;
    const t = scenario?.terrain;
    if (!t || !gb || gb.max_lat_deg <= gb.min_lat_deg || gb.max_lon_deg <= gb.min_lon_deg) {
      this.rebuild3dUrbanJungleZones();
      this.rebuildS2ShadowCones();
      return;
    }

    const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
    const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);
    this.zoomFocusWx = spanW * 0.5;
    this.zoomFocusWy = spanH * 0.5;
    this.zoomVisibleSpanM = spanW;

    // 1. Keep all 37,932 real OSM dry-land buildings in memory ONLY as the physics/BDA index (ZERO 3D block meshes!)
    const list = this.resolveActiveUrbanBuildings(scenario);
    const scale = this.getScale();
    const vExag = this.getVerticalExag();
    const customZoneDefs = [];
    const demolishedZonePts = [];

    list.forEach((b, sourceIdx) => {
      const bid = String(b.building_id || '');
      if (bid.startsWith('udemo_') || (Number(b.intel_status || 0) === 2 && Number(b.w_m || 0) >= 180)) {
        const dWx = ((b.lon - gb.min_lon_deg) / (gb.max_lon_deg - gb.min_lon_deg)) * spanW;
        const dWy = ((b.lat - gb.min_lat_deg) / (gb.max_lat_deg - gb.min_lat_deg)) * spanH;
        demolishedZonePts.push({ wx: dWx, wy: dWy, radM: Math.max(220, Number(b.w_m || 600) * 0.55) });
        return;
      }
      if (bid.startsWith('uzone_')) {
        if (b.lat >= gb.min_lat_deg && b.lat <= gb.max_lat_deg && b.lon >= gb.min_lon_deg && b.lon <= gb.max_lon_deg) {
          customZoneDefs.push({ ...b, sourceIdx });
        }
      }
      if (b.lat < gb.min_lat_deg || b.lat > gb.max_lat_deg || b.lon < gb.min_lon_deg || b.lon > gb.max_lon_deg) return;
      const wx = ((b.lon - gb.min_lon_deg) / (gb.max_lon_deg - gb.min_lon_deg)) * spanW;
      const wy = ((b.lat - gb.min_lat_deg) / (gb.max_lat_deg - gb.min_lat_deg)) * spanH;
      const wm = Number(b.w_m || 32);
      const dm = Number(b.d_m || 32);
      const hm = Number(b.h_m || 26);
      if (!this.isBuildingDryOnTerrain(wx, wy, Math.min(48, wm), Math.min(48, dm))) return;

      const basePos = this.worldToTable(wx, wy);
      const { elev } = this.sampleMultiResDemAtWorld(wx, wy);
      basePos.y = Math.max(0.0009, Math.min(0.24, Math.max(0, elev) * scale * vExag));

      this.activeBuildingMeta.push({
        sourceIdx,
        buildingId: bid,
        lat: b.lat,
        lon: b.lon,
        wx,
        wy,
        wm,
        dm,
        hm,
        yawRad: ((Number(b.yaw_deg || 0)) * Math.PI) / 180,
        intelStatus: Number(b.intel_status || 0),
        constructionClass: Number(b.construction_class || 0),
        basePos,
      });
    });

    // 2. Auto-cluster dry-land urban footprints (+ custom S2 Urban Jungle zones) into shoreline-clamped MCOO Dense Urban Jungle polygons
    this.urbanJungleZones = this.computeUrbanJungleZones(scenario, customZoneDefs, demolishedZonePts);
    this.refreshUrbanJungleZoneMetricsAndBda(true);
    this.rebuildS2ShadowCones();
    this.rebuildInfra3dBeacons(scenario);
  }

  resolveUrbanJungleGazetteerName(lat, lon, usedNames) {
    const GAZETTEER = [
      { lat: 1.463, lon: 103.765, name: 'JB Sentral Canyon', forceTier: 1 },
      { lat: 1.503, lon: 103.748, name: 'Larkin–Tebrau Core', forceTier: 0 },
      { lat: 1.500, lon: 103.820, name: 'Permas–Plentong BUA', forceTier: 0 },
      { lat: 1.511, lon: 103.688, name: 'Tampoi–Skudai Belt', forceTier: 0 },
      { lat: 1.542, lon: 103.622, name: 'Skudai–UTM North', forceTier: 0 },
      { lat: 1.458, lon: 103.902, name: 'Pasir Gudang Ind.', forceTier: 3 },
      { lat: 1.415, lon: 103.615, name: 'Iskandar–Nusajaya', forceTier: 0 },
      { lat: 1.662, lon: 103.600, name: 'Kulai–Senai Hub', forceTier: 0 },
      { lat: 1.730, lon: 103.900, name: 'Kota Tinggi BUA', forceTier: 0 },
      { lat: 1.438, lon: 103.784, name: 'Woodlands–Marsiling', forceTier: 0 },
      { lat: 1.430, lon: 103.838, name: 'Yishun–Sembawang', forceTier: 0 },
      { lat: 1.335, lon: 103.636, name: 'Tuas Mega-Ind.', forceTier: 3 },
      { lat: 1.341, lon: 103.704, name: 'Jurong–Boon Lay', forceTier: 0 },
      { lat: 1.372, lon: 103.848, name: 'Ang Mo Kio–Bishan', forceTier: 0 },
      { lat: 1.382, lon: 103.896, name: 'Sengkang–Tampines', forceTier: 0 },
      { lat: 1.288, lon: 103.850, name: 'Marina–CBD Canyon', forceTier: 1 },
      { lat: 1.310, lon: 103.790, name: 'Queenstown–OneNorth', forceTier: 0 },
      { lat: 2.045, lon: 102.568, name: 'Muar River BUA', forceTier: 0 },
      { lat: 1.854, lon: 102.932, name: 'Batu Pahat Core', forceTier: 0 },
      { lat: 2.030, lon: 103.318, name: 'Kluang Rail BUA', forceTier: 0 },
      { lat: 2.431, lon: 103.836, name: 'Mersing Coastal BUA', forceTier: 0 },
      { lat: 2.195, lon: 102.250, name: 'Melaka Strait Core', forceTier: 0 },
      { lat: 3.148, lon: 101.705, name: 'Kuala Lumpur Canyon', forceTier: 1 },
      { lat: 25.038, lon: 121.564, name: 'Taipei Metro Canyon', forceTier: 1 },
      { lat: 24.148, lon: 120.674, name: 'Taichung Urban Core', forceTier: 0 },
      { lat: 22.627, lon: 120.301, name: 'Kaohsiung Port BUA', forceTier: 0 },
      { lat: 46.635, lon: 32.617, name: 'Kherson River BUA', forceTier: 0 },
      { lat: 54.111, lon: 22.931, name: 'Suwalki Junction BUA', forceTier: 0 },
      { lat: 12.785, lon: 45.018, name: 'Aden Crater Port BUA', forceTier: 0 },
    ];
    let best = null;
    let bestDeg = 0.062; // ~6.8 km match radius
    for (let i = 0; i < GAZETTEER.length; i++) {
      const g = GAZETTEER[i];
      const d = Math.hypot(lat - g.lat, lon - g.lon);
      if (d < bestDeg) {
        bestDeg = d;
        best = g;
      }
    }
    if (!best) return null;
    let label = best.name;
    if (usedNames.has(label)) {
      const dLat = lat - best.lat;
      const dLon = lon - best.lon;
      const suffix = Math.abs(dLat) >= Math.abs(dLon) ? (dLat >= 0 ? ' N' : ' S') : (dLon >= 0 ? ' E' : ' W');
      label = `${best.name.slice(0, 16)}${suffix}`;
      if (usedNames.has(label)) {
        label = `${best.name.slice(0, 15)} II`;
      }
    }
    usedNames.add(label);
    return { name: label, forceTier: best.forceTier };
  }

  traceDryLandUrbanPolygon(cx, cy, memberPts, minRadM, maxRadM, spanW, spanH) {
    const N = 12;
    const radii = new Float32Array(N);
    const buckets = Array.from({ length: N }, () => []);
    for (let i = 0; i < memberPts.length; i++) {
      const p = memberPts[i];
      const dx = p.wx - cx;
      const dy = p.wy - cy;
      const d = Math.hypot(dx, dy);
      let ang = Math.atan2(dy, dx);
      if (ang < 0) ang += Math.PI * 2;
      const sec = Math.min(N - 1, Math.floor((ang / (Math.PI * 2)) * N));
      buckets[sec].push(d);
    }
    const padM = Math.max(40, Math.min(280, spanW * 0.0065));
    for (let s = 0; s < N; s++) {
      const arr = buckets[s];
      if (arr.length >= 2) {
        arr.sort((a, b) => a - b);
        const p88 = arr[Math.min(arr.length - 1, Math.floor(arr.length * 0.88))];
        radii[s] = Math.max(minRadM, Math.min(maxRadM, p88 + padM));
      } else if (arr.length === 1) {
        radii[s] = Math.max(minRadM, Math.min(maxRadM, arr[0] + padM * 0.8));
      } else {
        radii[s] = minRadM * 1.08;
      }
    }
    // Smooth neighboring angular sectors so the polygon reads like a clean military MCOO contour
    const smooth = new Float32Array(N);
    for (let s = 0; s < N; s++) {
      const prev = radii[(s + N - 1) % N];
      const next = radii[(s + 1) % N];
      smooth[s] = 0.22 * prev + 0.56 * radii[s] + 0.22 * next;
    }

    // Ray-march outward from dry centroid (cx, cy) and clamp strictly before any water/strait cell!
    const poly = [];
    for (let s = 0; s < N; s++) {
      const ang = (s / N) * Math.PI * 2;
      const ux = Math.cos(ang);
      const uy = Math.sin(ang);
      let safeR = Math.min(smooth[s], minRadM * 0.45);
      const targetR = smooth[s];
      const STEPS = 8;
      for (let k = 1; k <= STEPS; k++) {
        const testR = (k / STEPS) * targetR;
        const tx = Math.max(4, Math.min(spanW - 4, cx + ux * testR));
        const ty = Math.max(4, Math.min(spanH - 4, cy + uy * testR));
        const { elev, mob } = this.sampleMultiResDemAtWorld(tx, ty);
        if (elev <= 1.05 || mob <= 0.36) {
          break;
        }
        safeR = testR;
      }
      const fx = Math.max(6, Math.min(spanW - 6, cx + ux * safeR));
      const fy = Math.max(6, Math.min(spanH - 6, cy + uy * safeR));
      poly.push([fx, fy]);
    }
    return poly;
  }

  isSegmentDryLand(x0, y0, x1, y1) {
    const fracs = [0.25, 0.5, 0.75];
    for (let i = 0; i < fracs.length; i++) {
      const f = fracs[i];
      const { elev, mob } = this.sampleMultiResDemAtWorld(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f);
      if (elev <= 0.85 || mob <= 0.34) return false;
    }
    return true;
  }

  computeUrbanJungleZones(scenario, customZoneDefs = [], demolishedZonePts = []) {
    const gb = scenario?.geo_bounds;
    const t = scenario?.terrain;
    if (!gb || !t) return [];
    const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
    const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);
    const maxSpan = Math.max(spanW, spanH);
    const usedNames = new Set();
    const zones = [];

    const isSuppressedByDemo = (wx, wy) =>
      demolishedZonePts.some(d => Math.hypot(wx - d.wx, wy - d.wy) <= d.radM);

    // A. Explicit S2 Custom Dense Urban Jungle Zones (`uzone_*`)
    for (let i = 0; i < customZoneDefs.length; i++) {
      const cz = customZoneDefs[i];
      const cx = ((cz.lon - gb.min_lon_deg) / (gb.max_lon_deg - gb.min_lon_deg)) * spanW;
      const cy = ((cz.lat - gb.min_lat_deg) / (gb.max_lat_deg - gb.min_lat_deg)) * spanH;
      if (isSuppressedByDemo(cx, cy)) continue;
      const radM = Math.max(120, Math.min(maxSpan * 0.14, Number(cz.w_m || 900) * 0.5));
      const canopyHm = Math.max(8, Number(cz.h_m || 48));
      const cClass = Number(cz.construction_class || 0);
      const tier = cClass === 2 ? 3 : (canopyHm >= 36 || cClass === 0 ? 1 : 2);
      const synthPts = [];
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        const jit = 0.88 + 0.16 * Math.sin(a * 2.7 + i);
        synthPts.push({ wx: cx + Math.cos(ang) * radM * jit, wy: cy + Math.sin(ang) * radM * jit });
      }
      const polyWxWy = this.traceDryLandUrbanPolygon(cx, cy, synthPts, radM * 0.55, radM * 1.12, spanW, spanH);
      const zoneId = String(cz.building_id || `uzone_custom_${i}`);
      const label = String(cz.intel_label || `S2 Urban Jungle ${i + 1}`).slice(0, 22);
      usedNames.add(label);
      zones.push({
        zoneId,
        name: label,
        isCustomS2: true,
        tier, // 1 = High-Rise Canyon, 2 = Dense Urban Jungle, 3 = Industrial Complex
        cx,
        cy,
        lat: cz.lat,
        lon: cz.lon,
        radiusM: radM,
        canopyHm: Math.round(canopyHm),
        maxHm: Math.round(canopyHm * 1.2),
        buildingCount: Math.max(12, Math.round((radM * radM) / 2800)),
        memberSourceIdxs: typeof cz.sourceIdx === 'number' ? [cz.sourceIdx] : [],
        polyWxWy,
        integrityPct: 100,
        leveledCount: 0,
      });
    }

    // B. Auto-Clustered Dense Urban Jungle Sectors from Real Dry-Land OSM Building Footprints (or Terrain Urban Cells fallback)
    let sourcePts = this.activeBuildingMeta.filter(m => !String(m.buildingId || '').startsWith('uzone_') && m.intelStatus !== 2);
    if (sourcePts.length < 18 && Array.isArray(t.cover_factor) && t.cover_factor.length === t.width * t.height) {
      // Fallback for Worldwide Atlas theaters without embedded OSM footprints: extract high-cover dry-land urban terrain cells
      const fallbackPts = [];
      for (let gy = 1; gy < t.height - 1; gy++) {
        for (let gx = 1; gx < t.width - 1; gx++) {
          const idx = gy * t.width + gx;
          const cov = t.cover_factor[idx] ?? 0;
          const mob = t.mobility_factor?.[idx] ?? 1;
          const el = t.elevation_m?.[idx] ?? 0;
          if (el > 1.5 && cov >= 0.46 && mob > 0.36 && mob <= 0.84) {
            const wx = gx * t.cell_size_meters;
            const wy = gy * t.cell_size_meters;
            fallbackPts.push({
              sourceIdx: -1,
              wx,
              wy,
              wm: t.cell_size_meters * 0.5,
              dm: t.cell_size_meters * 0.5,
              hm: cov >= 0.68 ? 42 : 20,
              lat: gb.min_lat_deg + (wy / spanH) * (gb.max_lat_deg - gb.min_lat_deg),
              lon: gb.min_lon_deg + (wx / spanW) * (gb.max_lon_deg - gb.min_lon_deg),
            });
          }
        }
      }
      sourcePts = fallbackPts;
    }

    if (sourcePts.length >= 8) {
      const cellM = Math.max(85, Math.min(900, maxSpan * 0.011));
      const minSepM = Math.max(360, Math.min(5400, maxSpan * 0.066));
      const assignRadM = Math.max(260, Math.min(3900, maxSpan * 0.046));
      const minRadM = Math.max(120, Math.min(1350, maxSpan * 0.017));
      const maxRadM = Math.max(300, Math.min(4100, maxSpan * 0.048));
      const minClusterPts = sourcePts.length > 2500 ? 45 : (sourcePts.length > 400 ? 16 : 6);

      const grid = new Map();
      for (let i = 0; i < sourcePts.length; i++) {
        const p = sourcePts[i];
        if (isSuppressedByDemo(p.wx, p.wy)) continue;
        const gk = `${Math.floor(p.wx / cellM)}_${Math.floor(p.wy / cellM)}`;
        let arr = grid.get(gk);
        if (!arr) {
          arr = [];
          grid.set(gk, arr);
        }
        arr.push(i);
      }

      const rankedCells = [...grid.values()].sort((a, b) => b.length - a.length);
      const seeds = [];
      const minSeedCellCnt = Math.max(3, Math.floor(minClusterPts * 0.22));
      for (let i = 0; i < rankedCells.length && seeds.length < 14; i++) {
        const idxs = rankedCells[i];
        if (idxs.length < minSeedCellCnt) break;
        let sx = 0, sy = 0;
        for (let k = 0; k < idxs.length; k++) {
          sx += sourcePts[idxs[k]].wx;
          sy += sourcePts[idxs[k]].wy;
        }
        sx /= idxs.length;
        sy /= idxs.length;
        const { elev, mob } = this.sampleMultiResDemAtWorld(sx, sy);
        if (elev <= 1.1 || mob <= 0.36) continue;
        if (seeds.some(s => Math.hypot(sx - s.wx, sy - s.wy) < minSepM)) continue;
        seeds.push({ wx: sx, wy: sy, members: [] });
      }

      // Assign buildings to nearest dry-land-connected seed (never bridges across straits or rivers!)
      for (let i = 0; i < sourcePts.length; i++) {
        const p = sourcePts[i];
        if (isSuppressedByDemo(p.wx, p.wy)) continue;
        let bestIdx = -1;
        let bestDist = assignRadM;
        for (let s = 0; s < seeds.length; s++) {
          const d = Math.hypot(p.wx - seeds[s].wx, p.wy - seeds[s].wy);
          if (d < bestDist && this.isSegmentDryLand(p.wx, p.wy, seeds[s].wx, seeds[s].wy)) {
            bestDist = d;
            bestIdx = s;
          }
        }
        if (bestIdx >= 0) {
          seeds[bestIdx].members.push(p);
        }
      }

      const alphaLabels = ['ALPHA', 'BRAVO', 'CHARLIE', 'DELTA', 'ECHO', 'FOXTROT', 'GOLF', 'HOTEL', 'INDIA', 'JULIET', 'KILO', 'LIMA', 'MIKE', 'NOVEMBER'];
      let autoIdx = 0;
      for (let s = 0; s < seeds.length; s++) {
        const mem = seeds[s].members;
        if (mem.length < minClusterPts) continue;
        let cx = 0, cy = 0, footSum = 0;
        const heights = [];
        const memberSourceIdxs = [];
        for (let k = 0; k < mem.length; k++) {
          cx += mem[k].wx;
          cy += mem[k].wy;
          footSum += Math.max(mem[k].wm || 28, mem[k].dm || 28);
          heights.push(Number(mem[k].hm || 16));
          if (mem[k].sourceIdx >= 0) memberSourceIdxs.push(mem[k].sourceIdx);
        }
        cx /= mem.length;
        cy /= mem.length;
        // Snap centroid to nearest actual member if mean landed over a river bend or bay
        const cSample = this.sampleMultiResDemAtWorld(cx, cy);
        if (cSample.elev <= 1.15 || cSample.mob <= 0.36) {
          let nearest = mem[0], nd = Infinity;
          for (let k = 0; k < mem.length; k++) {
            const d = Math.hypot(mem[k].wx - cx, mem[k].wy - cy);
            if (d < nd) { nd = d; nearest = mem[k]; }
          }
          cx = nearest.wx;
          cy = nearest.wy;
        }

        heights.sort((a, b) => a - b);
        const p85H = heights[Math.min(heights.length - 1, Math.floor(heights.length * 0.85))];
        const maxH = heights[heights.length - 1];
        const avgFoot = footSum / mem.length;
        const lat = gb.min_lat_deg + (cy / spanH) * (gb.max_lat_deg - gb.min_lat_deg);
        const lon = gb.min_lon_deg + (cx / spanW) * (gb.max_lon_deg - gb.min_lon_deg);

        const gaz = this.resolveUrbanJungleGazetteerName(lat, lon, usedNames);
        let tier = (p85H >= 36 || maxH >= 115) ? 1 : (avgFoot >= 54 && p85H < 22 ? 3 : 2);
        if (gaz && gaz.forceTier > 0) tier = gaz.forceTier;
        const name = gaz ? gaz.name : `Urban Sector ${alphaLabels[autoIdx % alphaLabels.length]}`;
        const polyWxWy = this.traceDryLandUrbanPolygon(cx, cy, mem, minRadM, maxRadM, spanW, spanH);
        let avgRad = 0;
        for (let p = 0; p < polyWxWy.length; p++) {
          avgRad += Math.hypot(polyWxWy[p][0] - cx, polyWxWy[p][1] - cy);
        }
        avgRad /= Math.max(1, polyWxWy.length);
        const zoneId = `uzone_auto_${Math.round(lat * 1000)}_${Math.round(lon * 1000)}`;
        zones.push({
          zoneId,
          name,
          isCustomS2: false,
          tier,
          cx,
          cy,
          lat,
          lon,
          radiusM: avgRad,
          canopyHm: Math.round(Math.max(p85H, maxH * 0.42)),
          maxHm: Math.round(maxH),
          buildingCount: mem.length,
          memberSourceIdxs,
          polyWxWy,
          integrityPct: 100,
          leveledCount: 0,
        });
        autoIdx++;
      }
    }

    return zones;
  }

  refreshUrbanJungleZoneMetricsAndBda(forceRebuild3d = false) {
    let sigParts = [`vis:${this.showBuildings ? 1 : 0}`];
    for (let i = 0; i < this.urbanJungleZones.length; i++) {
      const z = this.urbanJungleZones[i];
      const idxs = z.memberSourceIdxs || [];
      let sumPct = 0;
      let leveled = 0;
      if (idxs.length > 0 && this.lastBdaMap.size > 0) {
        for (let k = 0; k < idxs.length; k++) {
          const bda = this.lastBdaMap.get(idxs[k]);
          const pct = bda ? Number(bda.integrity_pct ?? 100) : 100;
          sumPct += pct;
          if (pct < 25) leveled++;
        }
        z.integrityPct = Math.round(sumPct / idxs.length);
        z.leveledCount = leveled;
      } else {
        z.integrityPct = 100;
        z.leveledCount = 0;
      }
      z.posture = this.urbanZonePostures.get(z.zoneId) || 'MONITOR';
      sigParts.push(`${z.zoneId}:${Math.round(z.integrityPct / 2) * 2}:${z.posture}`);
    }
    const nextSig = sigParts.join('|');
    if (forceRebuild3d || nextSig !== this.lastUrbanZonesBdaSig) {
      this.lastUrbanZonesBdaSig = nextSig;
      this.rebuild3dUrbanJungleZones();
      return true;
    }
    return false;
  }

  buildUrbanZoneLabelSprite(zone) {
    const cv = document.createElement('canvas');
    cv.width = 416;
    cv.height = 132;
    const ctx = cv.getContext('2d');
    const pct = Number(zone.integrityPct ?? 100);
    const posture = zone.posture || 'MONITOR';
    const isRubbled = pct < 68;
    const tierCol = isRubbled
      ? '#ef4444'
      : (zone.tier === 1 ? '#fb923c' : (zone.tier === 3 ? '#facc15' : '#f59e0b'));
    const postureMeta = {
      BYPASS:  { txt: '🚫 BYPASS', col: '#38bdf8' },
      ISOLATE: { txt: '🔒 ISOLATE', col: '#c084fc' },
      CLEAR:   { txt: '🪖 CLEAR', col: '#34d399' },
      LEVEL:   { txt: '💥 LEVEL', col: '#f87171' },
    }[posture] || null;
    const borderCol = postureMeta ? postureMeta.col : tierCol;

    const x0 = 6, y0 = 10, w = cv.width - 12, h = cv.height - 20, r = 16;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x0, y0, w, h, r) : ctx.rect(x0, y0, w, h);
    ctx.fillStyle = 'rgba(8, 14, 26, 0.92)';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = borderCol;
    ctx.stroke();

    ctx.fillStyle = borderCol;
    ctx.fillRect(x0 + 8, y0 + 12, 6, h - 24);

    const tierIcon = zone.tier === 1 ? '🏙️' : (zone.tier === 3 ? '🏭' : '🏘️');
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '900 22px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#f8fafc';
    const maxTitleChars = postureMeta ? 15 : 21;
    ctx.fillText(`${tierIcon} ${String(zone.name).slice(0, maxTitleChars).toUpperCase()}`, x0 + 22, y0 + 34);

    if (postureMeta) {
      ctx.font = '900 16px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'right';
      ctx.fillStyle = postureMeta.col;
      ctx.fillText(postureMeta.txt, x0 + w - 14, y0 + 34);
      ctx.textAlign = 'left';
    }

    const tierTag = zone.tier === 1 ? 'CANYON' : (zone.tier === 3 ? 'IND BUA' : 'URBAN JUNGLE');
    const bdaTag = pct < 45 ? `💥${pct}% BREACHED` : (pct < 85 ? `🔥${pct}% RUBBLED` : `🛡️${pct}%`);
    const subLine = `${tierTag} · ⛰️${zone.canopyHm}m MASK · ${bdaTag}`;
    ctx.font = '900 17px ui-monospace, Menlo, monospace';
    ctx.fillStyle = isRubbled ? '#fca5a5' : '#fde68a';
    ctx.fillText(subLine.slice(0, 34), x0 + 22, y0 + 78);

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(0.088, 0.028, 1);
    sp.renderOrder = 25;
    return sp;
  }

  rebuild3dUrbanJungleZones() {
    const disposeTree = (obj) => {
      if (obj.children && obj.children.length) {
        [...obj.children].forEach(disposeTree);
      }
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (obj.material.map) obj.material.map.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
        else obj.material.dispose();
      }
    };
    while (this.urbanZonesGroup.children.length) {
      const ch = this.urbanZonesGroup.children[0];
      this.urbanZonesGroup.remove(ch);
      disposeTree(ch);
    }
    this.urbanZonesGroup.visible = this.showBuildings;
    const visibleZones = this.getVisibleUrbanJungleZones();
    if (!this.showBuildings || !this.scenario?.terrain || !visibleZones.length) return;

    const t = this.scenario.terrain;
    const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
    const crestScale = spanW <= 14000 ? 1.15 : (spanW <= 125000 ? 0.94 : 0.78);

    for (let zi = 0; zi < visibleZones.length; zi++) {
      const z = visibleZones[zi];
      const poly = z.polyWxWy;
      if (!Array.isArray(poly) || poly.length < 3) continue;

      const pct = Number(z.integrityPct ?? 100);
      const posture = z.posture || 'MONITOR';
      const baseHex = pct < 65
        ? 0xef4444
        : (z.tier === 1 ? 0xf97316 : (z.tier === 3 ? 0xeab308 : 0xf59e0b));
      const postureHex = {
        BYPASS: 0x38bdf8,
        ISOLATE: 0xc084fc,
        CLEAR: 0x34d399,
        LEVEL: 0xef4444,
      }[posture] || baseHex;

      const cTbl = this.worldToTable(z.cx, z.cy);
      const tblPts = poly.map(([wx, wy]) => {
        const pt = this.worldToTable(wx, wy);
        pt.y = Math.max(0.0009, pt.y) + 0.0007;
        return pt;
      });
      const wallH = (z.tier === 1 ? 0.0110 : (z.tier === 3 ? 0.0068 : 0.0086)) * (0.55 + 0.45 * (pct / 100));

      // 1. Contoured 3D Translucent Perimeter Curtain Wall + Crisp Top/Bottom Rim Loops + Ultra-Light Ground Tint
      const N = tblPts.length;
      const wallPos = new Float32Array(N * 6 * 3);
      const fanPos = new Float32Array(N * 3 * 3);
      const topLoopPts = [];
      const botLoopPts = [];
      for (let k = 0; k < N; k++) {
        const a = tblPts[k];
        const b = tblPts[(k + 1) % N];
        const aTopY = a.y + wallH;
        const bTopY = b.y + wallH;
        topLoopPts.push(new THREE.Vector3(a.x, aTopY, a.z));
        botLoopPts.push(new THREE.Vector3(a.x, a.y + 0.0003, a.z));

        const base = k * 18;
        // Tri 1: aBot, bBot, bTop
        wallPos[base] = a.x;     wallPos[base + 1] = a.y;   wallPos[base + 2] = a.z;
        wallPos[base + 3] = b.x; wallPos[base + 4] = b.y;   wallPos[base + 5] = b.z;
        wallPos[base + 6] = b.x; wallPos[base + 7] = bTopY; wallPos[base + 8] = b.z;
        // Tri 2: aBot, bTop, aTop
        wallPos[base + 9] = a.x;  wallPos[base + 10] = a.y;   wallPos[base + 11] = a.z;
        wallPos[base + 12] = b.x; wallPos[base + 13] = bTopY; wallPos[base + 14] = b.z;
        wallPos[base + 15] = a.x; wallPos[base + 16] = aTopY; wallPos[base + 17] = a.z;

        const fBase = k * 9;
        fanPos[fBase] = cTbl.x; fanPos[fBase + 1] = cTbl.y + 0.0006; fanPos[fBase + 2] = cTbl.z;
        fanPos[fBase + 3] = a.x; fanPos[fBase + 4] = a.y + 0.0002;   fanPos[fBase + 5] = a.z;
        fanPos[fBase + 6] = b.x; fanPos[fBase + 7] = b.y + 0.0002;   fanPos[fBase + 8] = b.z;
      }

      const wallGeo = new THREE.BufferGeometry();
      wallGeo.setAttribute('position', new THREE.BufferAttribute(wallPos, 3));
      wallGeo.computeVertexNormals();
      const wallMat = new THREE.MeshBasicMaterial({
        color: postureHex,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.urbanZonesGroup.add(new THREE.Mesh(wallGeo, wallMat));

      const fanGeo = new THREE.BufferGeometry();
      fanGeo.setAttribute('position', new THREE.BufferAttribute(fanPos, 3));
      const fanMat = new THREE.MeshBasicMaterial({
        color: baseHex,
        transparent: true,
        opacity: 0.08,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.urbanZonesGroup.add(new THREE.Mesh(fanGeo, fanMat));

      const topRimGeo = new THREE.BufferGeometry().setFromPoints(topLoopPts);
      const topRimMat = new THREE.LineBasicMaterial({ color: postureHex, transparent: true, opacity: 0.94 });
      this.urbanZonesGroup.add(new THREE.LineLoop(topRimGeo, topRimMat));

      const botRimGeo = new THREE.BufferGeometry().setFromPoints(botLoopPts);
      const botRimMat = new THREE.LineBasicMaterial({ color: baseHex, transparent: true, opacity: 0.62 });
      this.urbanZonesGroup.add(new THREE.LineLoop(botRimGeo, botRimMat));

      // 2. Compact Sculpted 3D Urban Canopy Crest Miniature at Zone Centroid (leaves 97% of satellite streets completely clear!)
      const crestGrp = new THREE.Group();
      crestGrp.position.set(cTbl.x, Math.max(0.0010, cTbl.y) + 0.0006, cTbl.z);
      crestGrp.scale.setScalar(crestScale);

      const plinthMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.45 });
      const towerMat = new THREE.MeshStandardMaterial({
        color: pct < 60 ? 0x78350f : (z.tier === 1 ? 0xfdba74 : (z.tier === 3 ? 0xfde047 : 0xfcd34d)),
        emissive: baseHex,
        emissiveIntensity: pct < 60 ? 0.35 : 0.18,
        roughness: 0.36,
        metalness: 0.32,
      });
      const accentMat = new THREE.MeshStandardMaterial({
        color: postureHex,
        emissive: postureHex,
        emissiveIntensity: 0.35,
        roughness: 0.28,
        metalness: 0.4,
      });

      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.0096, 0.0108, 0.0014, 8), plinthMat);
      plinth.position.y = 0.0007;
      crestGrp.add(plinth);

      const bdaHScale = 0.35 + 0.65 * (pct / 100);
      let crestTopY = 0.018;
      if (z.tier === 1) {
        // High-Rise Concrete Canyon Crest: Stepped central skyscraper spire + 3 flanking high-rises
        const mainH = (0.019 + Math.min(0.008, (z.canopyHm / 240) * 0.008)) * bdaHScale;
        const spire = new THREE.Mesh(new THREE.BoxGeometry(0.0044, mainH, 0.0044), towerMat);
        spire.position.set(0, 0.0014 + mainH * 0.5, 0);
        crestGrp.add(spire);
        const crown = new THREE.Mesh(new THREE.BoxGeometry(0.0026, mainH * 0.24, 0.0026), accentMat);
        crown.position.set(0, 0.0014 + mainH + mainH * 0.12, 0);
        crestGrp.add(crown);
        const subSpecs = [[-0.0046, 0.0022, 0.68], [0.0046, 0.0018, 0.58], [0.0008, -0.0046, 0.50]];
        for (const [sx, sz, hf] of subSpecs) {
          const sh = mainH * hf;
          const m = new THREE.Mesh(new THREE.BoxGeometry(0.0034, sh, 0.0034), towerMat);
          m.position.set(sx, 0.0014 + sh * 0.5, sz);
          crestGrp.add(m);
        }
        crestTopY = 0.0014 + mainH * 1.26;
      } else if (z.tier === 3) {
        // Heavy Industrial Complex Crest: Dual warehouse bays + twin industrial stacks
        for (const zOff of [-0.0026, 0.0026]) {
          const hallH = 0.0065 * bdaHScale;
          const hall = new THREE.Mesh(new THREE.BoxGeometry(0.0110, hallH, 0.0038), towerMat);
          hall.position.set(-0.0010, 0.0014 + hallH * 0.5, zOff);
          crestGrp.add(hall);
        }
        for (const zOff of [-0.0024, 0.0024]) {
          const stH = 0.0145 * bdaHScale;
          const st = new THREE.Mesh(new THREE.CylinderGeometry(0.0008, 0.0011, stH, 8), accentMat);
          st.position.set(0.0056, 0.0014 + stH * 0.5, zOff);
          crestGrp.add(st);
        }
        crestTopY = 0.0014 + 0.0155 * bdaHScale;
      } else {
        // Dense Urban / Shophouse Jungle Crest: 4 staggered urban blocks framing a cross-street alley
        const blocks = [
          [-0.0032, -0.0030, 0.0135],
          [ 0.0034, -0.0028, 0.0108],
          [-0.0030,  0.0032, 0.0102],
          [ 0.0032,  0.0032, 0.0124],
        ];
        for (const [bx, bz, bh0] of blocks) {
          const bh = bh0 * bdaHScale;
          const blk = new THREE.Mesh(new THREE.BoxGeometry(0.0042, bh, 0.0040), towerMat);
          blk.position.set(bx, 0.0014 + bh * 0.5, bz);
          crestGrp.add(blk);
        }
        crestTopY = 0.0014 + 0.0145 * bdaHScale;
      }

      if (posture !== 'MONITOR' || pct < 75) {
        const ringMat = new THREE.MeshBasicMaterial({
          color: postureHex,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        });
        const pRing = new THREE.Mesh(new THREE.RingGeometry(0.0118, 0.0140, 24), ringMat);
        pRing.rotation.x = -Math.PI / 2;
        pRing.position.y = 0.0012;
        crestGrp.add(pRing);
      }

      this.urbanZonesGroup.add(crestGrp);

      // 3. Vertical Leader Stem + Eye-Facing 3D Holographic Urban Jungle Placard Above the Zone!
      const pinStartY = Math.max(0.0010, cTbl.y) + crestTopY * crestScale + 0.001;
      const pinTopY = pinStartY + 0.015;
      const stemGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(cTbl.x, pinStartY, cTbl.z),
        new THREE.Vector3(cTbl.x, pinTopY, cTbl.z),
      ]);
      const stemMat = new THREE.LineBasicMaterial({ color: postureHex, transparent: true, opacity: 0.88 });
      this.urbanZonesGroup.add(new THREE.Line(stemGeo, stemMat));

      const labelSprite = this.buildUrbanZoneLabelSprite(z);
      labelSprite.position.set(cTbl.x, pinTopY + 0.014, cTbl.z);
      this.urbanZonesGroup.add(labelSprite);
    }
  }

  setInfrastructureDataset(ds) {
    this.infrastructureDb = ds || { roads: [], railways: [], bridges: [], utilities: [] };
    if (this.scenario) {
      this.rebuildInfra3dBeacons(this.scenario);
    }
  }

  setInfraVisible(visible, flags = null) {
    this.showInfra = !!visible;
    if (flags) this.infraFlags = { ...this.infraFlags, ...flags };
    this.infraOverlayGroup.visible = this.showInfra;
    if (this.scenario) {
      this.rebuildInfra3dBeacons(this.scenario);
    }
  }

  rebuildInfra3dBeacons(scenario) {
    const disposeNode = (obj) => {
      if (obj.children && obj.children.length) {
        [...obj.children].forEach(disposeNode);
      }
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
        else obj.material.dispose();
      }
    };
    while (this.infraOverlayGroup.children.length) {
      const ch = this.infraOverlayGroup.children[0];
      this.infraOverlayGroup.remove(ch);
      disposeNode(ch);
    }
    this.infraOverlayGroup.visible = this.showInfra;
    if (!this.showInfra || !scenario?.terrain || !scenario?.geo_bounds) return;
    const gb = scenario.geo_bounds;
    if (gb.max_lat_deg <= gb.min_lat_deg || gb.max_lon_deg <= gb.min_lon_deg) return;

    const t = scenario.terrain;
    const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
    const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);
    const scale = this.getScale();
    const ds = this.infrastructureDb || {};
    const flags = this.infraFlags || {};

    // 1. True 3D Cable-Stayed / Truss Bridges with Roadway Deck, Girders, Support Piers & Twin Pylons
    if (flags.bridges !== false && Array.isArray(ds.bridges)) {
      const deckMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.36 });
      const girderMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.55, metalness: 0.40 });
      const pylonMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.30 });
      const cableMat = new THREE.MeshBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.72 });
      const minLenM = spanW > 95000 ? 130 : 45;

      for (let i = 0; i < ds.bridges.length; i++) {
        const br = ds.bridges[i];
        const bLenM = Number(br.length_m || 0);
        if (bLenM < minLenM) continue;
        if (br.lat < gb.min_lat_deg || br.lat > gb.max_lat_deg || br.lon < gb.min_lon_deg || br.lon > gb.max_lon_deg) continue;

        const wx0 = ((br.lon0 - gb.min_lon_deg) / (gb.max_lon_deg - gb.min_lon_deg)) * spanW;
        const wy0 = ((br.lat0 - gb.min_lat_deg) / (gb.max_lat_deg - gb.min_lat_deg)) * spanH;
        const wx1 = ((br.lon1 - gb.min_lon_deg) / (gb.max_lon_deg - gb.min_lon_deg)) * spanW;
        const wy1 = ((br.lat1 - gb.min_lat_deg) / (gb.max_lat_deg - gb.min_lat_deg)) * spanH;
        if (!this.isWorldPointInEnemyOrContestedAo((wx0 + wx1) * 0.5, (wy0 + wy1) * 0.5, br.lat, br.lon, bLenM >= 150)) {
          continue;
        }
        const pA = this.worldToTable(wx0, wy0);
        const pB = this.worldToTable(wx1, wy1);
        const lenTbl = Math.max(0.008, pA.distanceTo(pB));
        const mid = pA.clone().lerp(pB, 0.5);
        const ang = Math.atan2(pB.x - pA.x, pB.z - pA.z);
        const wDeck = Math.max(0.0042, Math.min(0.011, 32 * scale));
        const deckY = Math.max(pA.y, pB.y, 0.0012) + 0.0042;

        const bGrp = new THREE.Group();
        bGrp.position.set(mid.x, deckY, mid.z);
        bGrp.rotation.y = ang;

        // Roadway / Rail Deck + Twin Side Parapet Girders
        const deck = new THREE.Mesh(new THREE.BoxGeometry(wDeck, 0.0018, lenTbl), deckMat);
        bGrp.add(deck);
        for (const sgn of [-1, 1]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(wDeck * 0.14, 0.0028, lenTbl), girderMat);
          rail.position.set(sgn * wDeck * 0.46, 0.0008, 0);
          bGrp.add(rail);
        }

        // Water Support Piers
        const pierH = Math.max(0.0045, deckY);
        const nPiers = Math.max(2, Math.min(6, Math.round(lenTbl / 0.018)));
        for (let p = 1; p <= nPiers; p++) {
          const zOff = -lenTbl * 0.5 + (p / (nPiers + 1)) * lenTbl;
          const pier = new THREE.Mesh(new THREE.CylinderGeometry(wDeck * 0.16, wDeck * 0.22, pierH, 8), girderMat);
          pier.position.set(0, -pierH * 0.5, zOff);
          bGrp.add(pier);
        }

        // Twin Cable-Stayed H-Pylons on Major Crossings (>= 180m)
        if (bLenM >= 180) {
          const pylonH = Math.max(0.009, Math.min(0.022, lenTbl * 0.36));
          for (const zFrac of [-0.22, 0.22]) {
            const pz = lenTbl * zFrac;
            for (const sgn of [-1, 1]) {
              const leg = new THREE.Mesh(new THREE.BoxGeometry(wDeck * 0.16, pylonH, wDeck * 0.18), pylonMat);
              leg.position.set(sgn * wDeck * 0.44, pylonH * 0.48, pz);
              bGrp.add(leg);
            }
            const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(wDeck * 1.04, wDeck * 0.15, wDeck * 0.16), pylonMat);
            crossBeam.position.set(0, pylonH * 0.78, pz);
            bGrp.add(crossBeam);

            // Diagonal stay cables
            for (const cDir of [-1, 1]) {
              const stayLen = Math.hypot(pylonH * 0.85, lenTbl * 0.20);
              const stay = new THREE.Mesh(new THREE.BoxGeometry(wDeck * 0.05, wDeck * 0.05, stayLen), cableMat);
              stay.position.set(0, pylonH * 0.44, pz + cDir * lenTbl * 0.10);
              stay.rotation.x = cDir * Math.atan2(pylonH * 0.85, lenTbl * 0.20);
              bGrp.add(stay);
            }
          }
        }
        this.infraOverlayGroup.add(bGrp);
      }
    }

    // 2. True 3D Miniature Models ("3D Icons") for Critical National Infrastructure (CNI) Utilities
    if (Array.isArray(ds.utilities)) {
      const grpByKind = {
        water: 'waterAirPort',
        power: 'powerFuel',
        fuel: 'powerFuel',
        airbase: 'waterAirPort',
        port: 'waterAirPort',
        rail_hub: 'waterAirPort',
        telecom: 'powerFuel',
        hospital: 'waterAirPort',
      };
      const uScale = spanW <= 14000 ? 1.18 : (spanW <= 125000 ? 0.96 : 0.76);

      const concreteMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.62, metalness: 0.18 });
      const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.50, metalness: 0.45 });
      const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.15 });
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.25, roughness: 0.32, metalness: 0.45 });
      const cyanWaterMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x0891b2, emissiveIntensity: 0.32, roughness: 0.18, metalness: 0.55 });
      const orangeFuelMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.22, roughness: 0.34, metalness: 0.35 });
      const skyAirMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.28, roughness: 0.28, metalness: 0.45 });
      const tealPortMat = new THREE.MeshStandardMaterial({ color: 0x14b8a6, emissive: 0x0d9488, emissiveIntensity: 0.22, roughness: 0.36, metalness: 0.42 });
      const violetRailMat = new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0x7e22ce, emissiveIntensity: 0.22, roughness: 0.4, metalness: 0.35 });
      const emeraldComMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x059669, emissiveIntensity: 0.28, roughness: 0.3, metalness: 0.35 });
      const redCrossMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.38, roughness: 0.3, metalness: 0.15 });

      for (let i = 0; i < ds.utilities.length; i++) {
        const u = ds.utilities[i];
        if (u.lat < gb.min_lat_deg || u.lat > gb.max_lat_deg || u.lon < gb.min_lon_deg || u.lon > gb.max_lon_deg) continue;
        const grpKey = grpByKind[u.kind] || 'powerFuel';
        if (flags[grpKey] === false) continue;

        const wx = ((u.lon - gb.min_lon_deg) / (gb.max_lon_deg - gb.min_lon_deg)) * spanW;
        const wy = ((u.lat - gb.min_lat_deg) / (gb.max_lat_deg - gb.min_lat_deg)) * spanH;
        const isCrossStraitPipe = String(u.id || '').includes('causeway');
        if (!this.isWorldPointInEnemyOrContestedAo(wx, wy, u.lat, u.lon, isCrossStraitPipe)) {
          continue;
        }
        const pos = this.worldToTable(wx, wy);

        const g = new THREE.Group();
        g.position.set(pos.x, pos.y + 0.0006, pos.z);
        g.scale.setScalar(uScale);

        // Base concrete pad
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0125, 0.0014, 16), darkSteelMat);
        pad.position.y = 0.0007;
        g.add(pad);

        if (u.kind === 'power') {
          // 3D Power Plant / 275kV-500kV Substation: Twin Hyperbolic Cooling Towers + Turbine Hall + Exhaust Stack + Gold Transformer Yard
          for (const txOff of [-0.0046, 0.0012]) {
            const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0038, 0.0075, 14), concreteMat);
            lower.position.set(txOff, 0.0050, -0.0015);
            g.add(lower);
            const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.0030, 0.0024, 0.0045, 14), concreteMat);
            upper.position.set(txOff, 0.0110, -0.0015);
            g.add(upper);
            const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.0027, 0.0027, 0.0008, 14), goldMat);
            rim.position.set(txOff, 0.0133, -0.0015);
            g.add(rim);
          }
          const hall = new THREE.Mesh(new THREE.BoxGeometry(0.0068, 0.0052, 0.0054), goldMat);
          hall.position.set(0.0042, 0.0038, 0.0032);
          g.add(hall);
          const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.0009, 0.0013, 0.0185, 10), whiteMat);
          stack.position.set(0.0066, 0.0104, -0.0032);
          g.add(stack);
          const stackTip = new THREE.Mesh(new THREE.CylinderGeometry(0.0010, 0.0010, 0.0026, 10), redCrossMat);
          stackTip.position.set(0.0066, 0.0185, -0.0032);
          g.add(stackTip);
        } else if (u.kind === 'water') {
          // 3D Waterworks / Desalination / Reservoir Dam: Twin Circular Clarifier Basins (Cyan Water) + Filtration Hall + Elevated Spherical Water Tower
          for (const [cxOff, czOff] of [[-0.0042, -0.0026], [0.0036, -0.0026]]) {
            const basinWall = new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0038, 0.0032, 16), concreteMat);
            basinWall.position.set(cxOff, 0.0028, czOff);
            g.add(basinWall);
            const waterDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.0031, 0.0031, 0.0035, 16), cyanWaterMat);
            waterDisc.position.set(cxOff, 0.0029, czOff);
            g.add(waterDisc);
          }
          const roHall = new THREE.Mesh(new THREE.BoxGeometry(0.0096, 0.0046, 0.0048), cyanWaterMat);
          roHall.position.set(-0.0008, 0.0036, 0.0042);
          g.add(roHall);
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.0009, 0.0012, 0.0110, 8), concreteMat);
          stem.position.set(0.0062, 0.0068, 0.0038);
          g.add(stem);
          const globe = new THREE.Mesh(new THREE.SphereGeometry(0.0028, 12, 10), cyanWaterMat);
          globe.position.set(0.0062, 0.0132, 0.0038);
          g.add(globe);
        } else if (u.kind === 'fuel') {
          // 3D LNG / Refinery / POL Depot: Twin Spherical Horton LNG Tanks + 3 Cylindrical POL Storage Tanks + Flare Stack
          for (const sxOff of [-0.0044, 0.0014]) {
            const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 12, 10), whiteMat);
            sphere.position.set(sxOff, 0.0046, -0.0024);
            g.add(sphere);
            const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0033, 0.0033, 0.0009, 12), orangeFuelMat);
            band.position.set(sxOff, 0.0046, -0.0024);
            g.add(band);
          }
          for (const [txOff, tzOff] of [[-0.0046, 0.0042], [0.0006, 0.0042], [0.0054, 0.0036]]) {
            const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.0023, 0.0023, 0.0048, 12), orangeFuelMat);
            tank.position.set(txOff, 0.0036, tzOff);
            g.add(tank);
          }
          const colTower = new THREE.Mesh(new THREE.CylinderGeometry(0.0010, 0.0013, 0.0170, 10), darkSteelMat);
          colTower.position.set(0.0064, 0.0098, -0.0028);
          g.add(colTower);
          const flare = new THREE.Mesh(new THREE.OctahedronGeometry(0.0019, 0), goldMat);
          flare.position.set(0.0064, 0.0192, -0.0028);
          g.add(flare);
        } else if (u.kind === 'airbase') {
          // 3D Military Airbase: Asphalt Runway Strip + Arched Hardened Aircraft Shelter (HAS) + Tall ATC Control Tower & Radar
          const rwy = new THREE.Mesh(new THREE.BoxGeometry(0.0175, 0.0010, 0.0046), darkSteelMat);
          rwy.position.set(0, 0.0018, 0.0032);
          g.add(rwy);
          const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.0135, 0.0012, 0.0007), whiteMat);
          stripe.position.set(0, 0.0019, 0.0032);
          g.add(stripe);
          const hangar = new THREE.Mesh(new THREE.CylinderGeometry(0.0034, 0.0034, 0.0068, 12, 1, false, 0, Math.PI), concreteMat);
          hangar.rotation.z = Math.PI / 2;
          hangar.rotation.y = Math.PI / 2;
          hangar.position.set(-0.0036, 0.0016, -0.0030);
          g.add(hangar);
          const atcShaft = new THREE.Mesh(new THREE.BoxGeometry(0.0022, 0.0135, 0.0022), concreteMat);
          atcShaft.position.set(0.0048, 0.0080, -0.0032);
          g.add(atcShaft);
          const atcCab = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0019, 0.0028, 8), skyAirMat);
          atcCab.position.set(0.0048, 0.0156, -0.0032);
          g.add(atcCab);
          const radarBar = new THREE.Mesh(new THREE.BoxGeometry(0.0052, 0.0010, 0.0011), goldMat);
          radarBar.position.set(0.0048, 0.0178, -0.0032);
          g.add(radarBar);
        } else if (u.kind === 'port') {
          // 3D Naval & Container Mega-Port: Concrete Quay + Stacked Container Blocks + Twin Cantilevered STS Gantry Cranes
          const quay = new THREE.Mesh(new THREE.BoxGeometry(0.0165, 0.0022, 0.0095), concreteMat);
          quay.position.set(0, 0.0022, 0);
          g.add(quay);
          const stackA = new THREE.Mesh(new THREE.BoxGeometry(0.0046, 0.0032, 0.0030), orangeFuelMat);
          stackA.position.set(-0.0042, 0.0048, 0.0020);
          g.add(stackA);
          const stackB = new THREE.Mesh(new THREE.BoxGeometry(0.0046, 0.0028, 0.0028), skyAirMat);
          stackB.position.set(0.0038, 0.0046, 0.0022);
          g.add(stackB);
          for (const cxOff of [-0.0036, 0.0036]) {
            const mast = new THREE.Mesh(new THREE.BoxGeometry(0.0018, 0.0135, 0.0024), tealPortMat);
            mast.position.set(cxOff, 0.0098, -0.0018);
            g.add(mast);
            const boom = new THREE.Mesh(new THREE.BoxGeometry(0.0014, 0.0013, 0.0135), tealPortMat);
            boom.position.set(cxOff, 0.0148, -0.0036);
            g.add(boom);
          }
        } else if (u.kind === 'rail_hub') {
          // 3D Strategic Rail Junction: Twin Parallel Platforms + Vaulted Station Canopies + Concourse Overpass
          for (const zOff of [-0.0030, 0.0030]) {
            const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.0145, 0.0012, 0.0034), violetRailMat);
            canopy.position.set(0, 0.0068, zOff);
            g.add(canopy);
            for (const xCol of [-0.0048, 0, 0.0048]) {
              const col = new THREE.Mesh(new THREE.CylinderGeometry(0.0006, 0.0006, 0.0054, 6), concreteMat);
              col.position.set(xCol, 0.0040, zOff);
              g.add(col);
            }
          }
          const overpass = new THREE.Mesh(new THREE.BoxGeometry(0.0042, 0.0034, 0.0105), whiteMat);
          overpass.position.set(0, 0.0086, 0);
          g.add(overpass);
        } else if (u.kind === 'telecom') {
          // 3D Subsea Fiber & SATCOM Station: White Geodesic Radome Sphere on Pedestal + Tall Lattice Mast
          const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0032, 0.0042, 12), emeraldComMat);
          ped.position.set(-0.0030, 0.0034, 0.0012);
          g.add(ped);
          const dome = new THREE.Mesh(new THREE.SphereGeometry(0.0038, 14, 12), whiteMat);
          dome.position.set(-0.0030, 0.0076, 0.0012);
          g.add(dome);
          const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.0005, 0.0013, 0.0175, 6), emeraldComMat);
          mast.position.set(0.0044, 0.0100, -0.0020);
          g.add(mast);
        } else {
          // 3D Major Trauma Hospital: White Cruciform Multi-Wing Medical Building + Raised Red Cross Emblem
          const wingA = new THREE.Mesh(new THREE.BoxGeometry(0.0112, 0.0096, 0.0042), whiteMat);
          wingA.position.set(0, 0.0060, 0);
          g.add(wingA);
          const wingB = new THREE.Mesh(new THREE.BoxGeometry(0.0042, 0.0096, 0.0112), whiteMat);
          wingB.position.set(0, 0.0060, 0);
          g.add(wingB);
          const crossA = new THREE.Mesh(new THREE.BoxGeometry(0.0062, 0.0014, 0.0020), redCrossMat);
          crossA.position.set(0, 0.0113, 0);
          g.add(crossA);
          const crossB = new THREE.Mesh(new THREE.BoxGeometry(0.0020, 0.0014, 0.0062), redCrossMat);
          crossB.position.set(0, 0.0113, 0);
          g.add(crossB);
        }

        if (u.protected) {
          const roeCol = u.kind === 'hospital' ? 0xf87171 : 0x22d3ee;
          const ringMat = new THREE.MeshBasicMaterial({
            color: roeCol,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.65,
            depthWrite: false,
          });
          const ring = new THREE.Mesh(new THREE.RingGeometry(0.0132, 0.0156, 28), ringMat);
          ring.rotation.x = -Math.PI / 2;
          ring.position.y = 0.0011;
          g.add(ring);
        }

        this.infraOverlayGroup.add(g);
      }
    }
  }

  updateBuildingZoomAndBda(focusWx, focusWy, visibleSpanM, bdaList = null) {
    if (typeof focusWx === 'number' && !Number.isNaN(focusWx)) this.zoomFocusWx = focusWx;
    if (typeof focusWy === 'number' && !Number.isNaN(focusWy)) this.zoomFocusWy = focusWy;
    if (typeof visibleSpanM === 'number' && visibleSpanM > 0) this.zoomVisibleSpanM = visibleSpanM;
    let bdaChanged = false;
    if (Array.isArray(bdaList)) {
      if (bdaList.length !== this.lastBdaMap.size) bdaChanged = true;
      const nextMap = new Map();
      for (let i = 0; i < bdaList.length; i++) {
        const s = bdaList[i];
        const prev = this.lastBdaMap.get(s.bldg_idx);
        if (!prev || prev.integrity_pct !== s.integrity_pct || prev.rubble_cleared !== !!s.rubble_cleared) {
          bdaChanged = true;
        }
        nextMap.set(s.bldg_idx, {
          integrity_pct: Number(s.integrity_pct ?? 100),
          rubble_cleared: !!s.rubble_cleared,
        });
      }
      this.lastBdaMap = nextMap;
    }
    this.refreshUrbanJungleZoneMetricsAndBda(false);
    if (bdaChanged && this.showS2ShadowCones) {
      this.rebuildS2ShadowCones();
    }
  }

  getUrbanBdaSummaryCounts() {
    let standing = 0, sheared = 0, leveled = 0, cleared = 0;
    for (let i = 0; i < this.activeBuildingMeta.length; i++) {
      const m = this.activeBuildingMeta[i];
      if (m.intelStatus === 2) continue;
      const bda = this.lastBdaMap.get(m.sourceIdx);
      const pct = bda ? bda.integrity_pct : 100;
      if (pct < 20) {
        leveled++;
        if (bda?.rubble_cleared) cleared++;
      } else if (pct < 65) {
        sheared++;
      } else {
        standing++;
      }
    }
    return { standing, sheared, leveled, cleared };
  }

  refreshBuildingInstancesTransform() {
    // Legacy no-op: individual 3D block buildings removed in favor of 3D Dense Urban Jungle Zones
    this.refreshUrbanJungleZoneMetricsAndBda(false);
  }

  rebuildS2ShadowCones() {
    while (this.s2ShadowGroup.children.length) {
      const ch = this.s2ShadowGroup.children[0];
      this.s2ShadowGroup.remove(ch);
      if (ch.geometry) ch.geometry.dispose();
      if (ch.material) ch.material.dispose();
    }
    if (!this.showS2ShadowCones || !this.scenario?.terrain || !this.activeBuildingMeta.length) return;

    const t = this.scenario.terrain;
    const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
    const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);
    const scale = this.getScale();

    // Estimate dominant friendly artillery-to-objective firing azimuth
    let artyX = spanW * 0.35, artyY = spanH * 0.25;
    const artyUnit = (this.scenario.units || []).find(u => u.faction === 0 && u.salvo_size > 0);
    if (artyUnit) {
      artyX = artyUnit.pos_x_m;
      artyY = artyUnit.pos_y_m;
    }
    const objX = this.scenario.objective_x_m || spanW * 0.55;
    const objY = this.scenario.objective_y_m || spanH * 0.65;
    const azLen = Math.max(1, Math.hypot(objX - artyX, objY - artyY));
    const dirX = (objX - artyX) / azLen;
    const dirY = (objY - artyY) / azLen;

    const vantageMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0xea580c,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });

    // Render top 48 tallest standing towers' rooftop-vantage threat rings & 38-deg ballistic dead-space shadows
    const tallStanding = this.activeBuildingMeta
      .filter(m => {
        if (m.intelStatus === 2 || m.hm < 26) return false;
        const bda = this.lastBdaMap.get(m.sourceIdx);
        return !bda || bda.integrity_pct >= 25;
      })
      .sort((a, b) => b.hm - a.hm)
      .slice(0, 48);

    tallStanding.forEach((m) => {
      const bda = this.lastBdaMap.get(m.sourceIdx);
      const pct = bda ? bda.integrity_pct : 100;
      const curH = pct >= 65 ? m.hm : m.hm * (0.35 + ((pct - 20) / 45) * 0.65);

      // 1. Rooftop ATGM/Sniper Vantage Threat Ring
      const vRad = Math.max(0.006, Math.min(0.045, curH * 3.2 * scale));
      const ring = new THREE.Mesh(new THREE.RingGeometry(vRad * 0.82, vRad, 24), vantageMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(m.basePos.x, m.basePos.y + 0.0016, m.basePos.z);
      this.s2ShadowGroup.add(ring);

      // 2. 38-deg Low-Angle Artillery Ballistic Shadow Cone (`shadowLen = curH / tan(38°) = 1.28 * curH`)
      const shadowLenM = curH * 1.28;
      const lenTbl = Math.max(0.005, shadowLenM * scale);
      const wTbl = Math.max(0.003, Math.max(m.wm, m.dm) * scale);
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(wTbl, lenTbl), shadowMat);
      strip.rotation.x = -Math.PI / 2;
      const yaw = Math.atan2(dirX, -dirY);
      strip.rotation.z = -yaw;
      strip.position.set(
        m.basePos.x + dirX * lenTbl * 0.5,
        m.basePos.y + 0.0018,
        m.basePos.z - dirY * lenTbl * 0.5
      );
      this.s2ShadowGroup.add(strip);
    });
  }

  // Retained as safe no-op for external callers; weapon FX are now driven live from real-time unit engagements!
  rebuildSalvoArcs(_scenario) {}

  cast3dViewshed(wx, wy, maxRangeM = 1800) {
    this.clearViewshed();
    if (!this.scenario) return;
    const obsElev = this.sampleElevationBilinear(wx, wy) + 3.0;
    const pObs = this.worldToTable(wx, wy);
    pObs.y += 0.008;

    const RAYS = 72;
    const STEPS = 28;
    for (let r = 0; r < RAYS; r++) {
      const ang = (r / RAYS) * Math.PI * 2;
      const dx = Math.cos(ang), dy = Math.sin(ang);
      let blockedDist = maxRangeM;

      for (let s = 1; s <= STEPS; s++) {
        const dist = (s / STEPS) * maxRangeM;
        const sx = wx + dx * dist, sy = wy + dy * dist;
        const ground = this.sampleElevationBilinear(sx, sy);
        let occluded = false;
        for (let k = 1; k < s; k++) {
          const frac = k / s;
          const ix = wx + dx * (dist * frac), iy = wy + dy * (dist * frac);
          const rayZ = obsElev + (ground + 2.0 - obsElev) * frac;
          if (this.sampleElevationBilinear(ix, iy) > rayZ + 1.5) {
            occluded = true;
            break;
          }
        }
        if (occluded) {
          blockedDist = ((s - 1) / STEPS) * maxRangeM;
          break;
        }
      }

      const pVis = this.worldToTable(wx + dx * blockedDist, wy + dy * blockedDist);
      pVis.y += 0.006;
      this.viewshedGroup.add(new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([pObs, pVis]),
        new THREE.LineBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.65 })
      ));

      if (blockedDist < maxRangeM * 0.96) {
        const pEnd = this.worldToTable(wx + dx * maxRangeM, wy + dy * maxRangeM);
        pEnd.y += 0.005;
        this.viewshedGroup.add(new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([pVis, pEnd]),
          new THREE.LineBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.55 })
        ));
      }
    }
  }

  clearViewshed() {
    while (this.viewshedGroup.children.length) this.viewshedGroup.remove(this.viewshedGroup.children[0]);
  }

  clearSitingRecommendations() {
    while (this.sitingOverlayGroup.children.length) {
      const ch = this.sitingOverlayGroup.children[0];
      this.sitingOverlayGroup.remove(ch);
      if (ch.geometry) ch.geometry.dispose();
      if (ch.material) ch.material.dispose();
    }
  }

  setSitingRecommendations(rec, activeRank = 1) {
    this.clearSitingRecommendations();
    if (!rec || !this.scenario) return;
    const cs = Math.max(25, this.scenario.terrain?.cell_size_meters || 60);
    const scale = this.getScale();
    const cellRad = Math.max(0.0085, Math.min(0.026, cs * scale * 0.72));

    // 1. 3D Terrain Suitability Heatmap Discs draped onto real SRTM/Bathymetric surface
    for (const s of (rec.heatmap_samples || [])) {
      const p = this.worldToTable(s.pos_x_m, s.pos_y_m);
      const sc = Number(s.score_pct || 0);
      const col = sc >= 76 ? 0x10b981 : (sc >= 62 ? 0x38bdf8 : 0xf59e0b);
      const op = sc >= 76 ? 0.30 : (sc >= 62 ? 0.20 : 0.14);
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(cellRad, 14),
        new THREE.MeshBasicMaterial({
          color: col,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: op,
          depthWrite: false,
        })
      );
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(p.x, p.y + 0.0036, p.z);
      this.sitingOverlayGroup.add(disc);
    }

    // 2. Top-K Recommended Siting Beacons (#1, #2, #3) + A* Viable Route Preview
    const unitSpec = (this.scenario.units || []).find(u => u.unit_id === rec.unit_id);
    const rankColors = { 1: 0x34d399, 2: 0x38bdf8, 3: 0xfacc15 };

    for (const pin of (rec.candidates || [])) {
      const p = this.worldToTable(pin.pos_x_m, pin.pos_y_m);
      const isPrimary = Number(pin.rank) === Number(activeRank);
      const col = rankColors[pin.rank] || 0xa78bfa;
      const rOuter = isPrimary ? Math.max(0.020, cellRad * 1.65) : Math.max(0.015, cellRad * 1.25);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(rOuter * 0.62, rOuter, 32),
        new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: isPrimary ? 0.96 : 0.80 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(p.x, p.y + 0.0062, p.z);
      this.sitingOverlayGroup.add(ring);

      const pillarH = isPrimary ? 0.095 : 0.064;
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(rOuter * 0.24, rOuter * 0.44, pillarH, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: col,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: isPrimary ? 0.34 : 0.20,
          depthWrite: false,
        })
      );
      pillar.position.set(p.x, p.y + pillarH * 0.5, p.z);
      this.sitingOverlayGroup.add(pillar);

      if (isPrimary && unitSpec) {
        const startPos = this.worldToTable(unitSpec.pos_x_m, unitSpec.pos_y_m);
        startPos.y += 0.0065;
        const pts = [startPos];
        for (const wp of (pin.route_waypoints_xy_m || [])) {
          const wp3 = this.worldToTable(wp[0], wp[1]);
          wp3.y += 0.0068;
          pts.push(wp3);
        }
        const endPos = p.clone();
        endPos.y += 0.0065;
        if (pts.length === 1 && startPos.distanceTo(endPos) > 0.015) {
          const mid = startPos.clone().lerp(endPos, 0.5);
          mid.y = Math.max(startPos.y, endPos.y) + 0.014;
          pts.push(mid);
        }
        pts.push(endPos);
        if (startPos.distanceTo(endPos) > 0.012) {
          const routeLine = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(pts),
            new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.92 })
          );
          this.sitingOverlayGroup.add(routeLine);
        }
      }
    }
  }

  clearActionHighlightGroup() {
    while (this.actionHighlightGroup.children.length) {
      const ch = this.actionHighlightGroup.children[0];
      this.actionHighlightGroup.remove(ch);
      if (ch.geometry) ch.geometry.dispose();
      if (ch.material) ch.material.dispose();
    }
  }

  setActionPreviewHighlight(spec) {
    this.activeActionHighlight = spec || null;
    if (!this.activeActionHighlight) {
      this.clearActionHighlightGroup();
    }
  }

  updateActionHighlight3d(visibleUnits = []) {
    this.clearActionHighlightGroup();
    const spec = this.activeActionHighlight;
    if (!spec || !this.scenario) return;

    const nowMs = performance.now();
    const pulse = 1.0 + 0.15 * Math.sin(nowMs * 0.0085);
    const scale = this.getScale();
    const primaryColor = spec.colorHex || 0xfacc15;

    let targetPos = null;
    if (Array.isArray(spec.targetWorldXY) && spec.targetWorldXY.length === 2) {
      const [tx, ty] = spec.targetWorldXY;
      targetPos = this.worldToTable(tx, ty);
      const baseRad = Math.max(0.026, Math.min(0.16, (spec.targetRadiusM || 380) * scale));
      const outerR = baseRad * pulse;

      // Outer pulsing target sector ring
      const outerRing = new THREE.Mesh(
        new THREE.RingGeometry(Math.max(0.005, outerR - 0.0045), outerR, 48),
        new THREE.MeshBasicMaterial({ color: primaryColor, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })
      );
      outerRing.rotation.x = -Math.PI / 2;
      outerRing.position.set(targetPos.x, targetPos.y + 0.0055, targetPos.z);
      this.actionHighlightGroup.add(outerRing);

      // Inner bullseye ring
      const innerR = Math.max(0.010, baseRad * 0.45);
      const innerRing = new THREE.Mesh(
        new THREE.RingGeometry(Math.max(0.003, innerR - 0.003), innerR, 36),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
      );
      innerRing.rotation.x = -Math.PI / 2;
      innerRing.position.set(targetPos.x, targetPos.y + 0.006, targetPos.z);
      this.actionHighlightGroup.add(innerRing);

      // Vertical translucent holographic tactical beacon pillar so hills/buildings never occlude the sector
      const pillarH = 0.085;
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(innerR * 0.42, innerR * 0.72, pillarH, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color: primaryColor,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
        })
      );
      pillar.position.set(targetPos.x, targetPos.y + pillarH * 0.5, targetPos.z);
      this.actionHighlightGroup.add(pillar);
    }

    (spec.unitIndices || []).forEach(uIdx => {
      const uSpec = this.scenario.units?.[uIdx];
      if (!uSpec) return;
      const vis = visibleUnits[uIdx];
      const uPos = vis?.center ? vis.center.clone() : this.worldToTable(uSpec.pos_x_m, uSpec.pos_y_m);
      const isEnemy = uSpec.faction === 1;
      const uColor = isEnemy ? 0xf87171 : 0x38bdf8;
      const uRad = 0.024 * pulse;

      // Glowing 3D beacon ring tracking the unit's live moving position
      const uRing = new THREE.Mesh(
        new THREE.RingGeometry(uRad - 0.0042, uRad, 36),
        new THREE.MeshBasicMaterial({ color: uColor, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
      );
      uRing.rotation.x = -Math.PI / 2;
      uRing.position.set(uPos.x, uPos.y + 0.0048, uPos.z);
      this.actionHighlightGroup.add(uRing);

      const uHalo = new THREE.Mesh(
        new THREE.RingGeometry(uRad * 1.25, uRad * 1.25 + 0.0025, 36),
        new THREE.MeshBasicMaterial({ color: primaryColor, side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
      );
      uHalo.rotation.x = -Math.PI / 2;
      uHalo.position.set(uPos.x, uPos.y + 0.0052, uPos.z);
      this.actionHighlightGroup.add(uHalo);

      // Curved 3D tactical action vector arc from highlighted friendly unit to highlighted map sector
      if (targetPos && !isEnemy && uPos.distanceTo(targetPos) > 0.025) {
        const mid = uPos.clone().lerp(targetPos, 0.5);
        mid.y = Math.max(uPos.y, targetPos.y) + Math.min(0.11, 0.035 + uPos.distanceTo(targetPos) * 0.16);
        const startPt = uPos.clone();
        startPt.y += 0.008;
        const endPt = targetPos.clone();
        endPt.y += 0.008;
        const curve = new THREE.QuadraticBezierCurve3(startPt, mid, endPt);
        const arcLine = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(curve.getPoints(28)),
          new THREE.LineBasicMaterial({ color: primaryColor, transparent: true, opacity: 0.92 })
        );
        this.actionHighlightGroup.add(arcLine);
      }
    });
  }

  spawnCommandRipple(wx, wy, colorHex = 0x34d399) {
    this.clickRipples.push({
      wx,
      wy,
      colorHex,
      bornMs: performance.now(),
      durationMs: 700,
    });
    if (this.clickRipples.length > 10) {
      this.clickRipples.shift();
    }
  }

  clearOrderVectorsGroup() {
    while (this.orderVectorsGroup.children.length) {
      const ch = this.orderVectorsGroup.children[0];
      this.orderVectorsGroup.remove(ch);
      if (ch.geometry) ch.geometry.dispose();
      if (ch.material) ch.material.dispose();
    }
  }

  updateLiveOrderVectorsAndRipples3d(visibleUnits = []) {
    this.clearOrderVectorsGroup();
    if (!this.scenario) return;

    const nowMs = performance.now();
    // 1. Expanding RTS ground click-ping ripples
    this.clickRipples = this.clickRipples.filter(r => nowMs - r.bornMs < r.durationMs);
    for (const r of this.clickRipples) {
      const prog = Math.max(0, Math.min(1, (nowMs - r.bornMs) / r.durationMs));
      const pos = this.worldToTable(r.wx, r.wy);
      const outer = 0.008 + prog * 0.046;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(Math.max(0.003, outer - 0.0042), outer, 36),
        new THREE.MeshBasicMaterial({
          color: r.colorHex,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: (1 - prog) * 0.95,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(pos.x, pos.y + 0.0055, pos.z);
      this.orderVectorsGroup.add(ring);
    }

    // 2. Live moving Selection + Weapon/Sensor Range Rings
    if (this.selectedRangeUnitId || this.showEnemyRingsEnabled) {
      while (this.rangeGroup.children.length) {
        const ch = this.rangeGroup.children[0];
        this.rangeGroup.remove(ch);
        if (ch.geometry) ch.geometry.dispose();
        if (ch.material) ch.material.dispose();
      }
      const scale = this.getScale();
      const addLiveRing = (pos, radiusM, color, opacity, fixedTableRad = 0) => {
        const rad = fixedTableRad > 0 ? fixedTableRad : Math.min(0.82, radiusM * scale);
        if (rad < 0.008) return;
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(Math.max(0.004, rad - 0.0032), rad, 48),
          new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(pos.x, pos.y + 0.0042, pos.z);
        this.rangeGroup.add(ring);
      };

      if (this.selectedRangeUnitId) {
        const sIdx = (this.scenario.units || []).findIndex(u => u.unit_id === this.selectedRangeUnitId);
        if (sIdx >= 0 && visibleUnits[sIdx] && !visibleUnits[sIdx].isGhost) {
          const u = this.scenario.units[sIdx];
          const cPos = visibleUnits[sIdx].center;
          // Bright RTS selection base ring around selected unit
          addLiveRing(cPos, 0, u.faction === 0 ? 0x34d399 : 0xf87171, 0.95, 0.021);
          addLiveRing(cPos, u.weapon_range_m, u.faction === 0 ? 0x38bdf8 : 0xef4444, 0.72);
          addLiveRing(cPos, u.sensor_range_m, 0x22c55e, 0.34);
        }
      }
      if (this.showEnemyRingsEnabled) {
        (this.scenario.units || []).forEach((u, idx) => {
          if (u.faction === 1 && visibleUnits[idx] && !visibleUnits[idx].isGhost) {
            addLiveRing(visibleUnits[idx].center, u.weapon_range_m, 0xef4444, 0.48);
          }
        });
      }
    }

    // 3. Persistent 3D Combined-Arms OPORD & Live Battle-Process Order Vectors
    if (!this.showOrderVectors || !this.activePlan?.sync_matrix?.length) return;
    const unitIdxById = new Map((this.scenario.units || []).map((u, idx) => [u.unit_id, idx]));
    const pulse = 1.0 + 0.14 * Math.sin(nowMs * 0.009);

    // Pre-index momentum-coast legs (`live_coast_*`) so chained pivot legs start cleanly at the wheel point!
    const coastEndByTaskId = new Map();
    for (const t of this.activePlan.sync_matrix) {
      if (typeof t.task_id === 'string' && t.task_id.startsWith('live_coast_')) {
        const cp = this.worldToTable(t.target_x_m, t.target_y_m);
        cp.y += 0.0052;
        coastEndByTaskId.set(t.task_id, cp);
      }
    }

    for (const task of this.activePlan.sync_matrix) {
      const uIdx = unitIdxById.get(task.assigned_unit_id);
      if (uIdx === undefined) continue;
      const uSpec = this.scenario.units[uIdx];
      if (!uSpec || uSpec.faction !== 0) continue;
      const vis = visibleUnits[uIdx];
      if (!vis || vis.isGhost) continue;

      const isSelected = uSpec.unit_id === this.selectedRangeUnitId;
      const isC2Pending = this.c2PendingUnitIds.has(uSpec.unit_id);
      const tKind = task.kind ?? task.task_kind ?? 1;
      const isCoastLeg = typeof task.task_id === 'string' && task.task_id.startsWith('live_coast_');

      let startPos = vis.center.clone();
      startPos.y += 0.0048;
      if (Array.isArray(task.depends_on_task_ids)) {
        for (const depId of task.depends_on_task_ids) {
          if (coastEndByTaskId.has(depId)) {
            startPos = coastEndByTaskId.get(depId).clone();
            break;
          }
        }
      }

      if (isC2Pending && !isCoastLeg) {
        // Pulsing Amber C2 Radio / Pivot / Mount-Up Battle-Process Ring around unit
        const c2Ring = new THREE.Mesh(
          new THREE.RingGeometry(0.017 * pulse, 0.0205 * pulse, 28),
          new THREE.MeshBasicMaterial({
            color: 0xf59e0b,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.88,
          })
        );
        c2Ring.rotation.x = -Math.PI / 2;
        c2Ring.position.set(vis.center.x, vis.center.y + 0.0056, vis.center.z);
        this.orderVectorsGroup.add(c2Ring);
      }

      if (tKind === 0) {
        // Dug-in Entrenched Shield Ring (+30% cover)
        const dRing = new THREE.Mesh(
          new THREE.RingGeometry(0.015, 0.0185, 24),
          new THREE.MeshBasicMaterial({
            color: isC2Pending ? 0xf59e0b : 0x10b981,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: isSelected ? 0.92 : 0.58,
          })
        );
        dRing.rotation.x = -Math.PI / 2;
        dRing.position.copy(startPos);
        this.orderVectorsGroup.add(dRing);
        continue;
      }

      if ((task.target_x_m || 0) <= 1 && (task.target_y_m || 0) <= 1) continue;
      const endPos = this.worldToTable(task.target_x_m, task.target_y_m);
      endPos.y += 0.0048;
      if (startPos.distanceTo(endPos) < 0.016) continue;

      const colorMap = {
        1: isC2Pending ? 0xf59e0b : (isSelected ? 0x34d399 : 0x38bdf8), // Attack-Move / Pending Pivot
        2: 0xfacc15,                                                     // Overwatch SBF (Gold)
        3: 0xfb923c,                                                     // Engineer Breach (Amber-Orange)
        4: 0xf97316,                                                     // Artillery Fire Mission (Orange)
        8: 0xe2e8f0,                                                     // Smoke Screen (White)
        9: 0xc084fc,                                                     // Drone Recon/Strike (Violet)
      };
      const isNavalUnit = uSpec.domain === 4 || uSpec.domain === 5 || classifyUnitBranch(uSpec) === 'NAVAL' || classifyUnitBranch(uSpec) === 'SUBSURFACE';
      const col = isCoastLeg ? 0xf59e0b : (isNavalUnit ? 0x2dd4bf : (colorMap[tKind] || 0x38bdf8));
      const lineOpacity = isSelected ? 0.92 : (isNavalUnit ? 0.30 : (tKind === 4 ? 0.34 : 0.50));

      const pts = [startPos];
      for (const wp of (task.waypoints_xy_m || [])) {
        const wPos = this.worldToTable(wp[0], wp[1]);
        wPos.y += 0.0055;
        pts.push(wPos);
      }
      if (pts.length === 1) {
        const mid = startPos.clone().lerp(endPos, 0.5);
        mid.y = Math.max(startPos.y, endPos.y) + (tKind === 4 || tKind === 8 ? 0.026 : 0.009);
        pts.push(mid);
      }
      pts.push(endPos);

      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: lineOpacity })
      );
      this.orderVectorsGroup.add(line);

      const dstRad = isCoastLeg ? 0.0085 * pulse : (isSelected ? 0.014 : 0.0095);
      const dstMarker = new THREE.Mesh(
        new THREE.RingGeometry(dstRad * 0.52, dstRad, 20),
        new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: Math.min(1, lineOpacity + 0.16) })
      );
      dstMarker.rotation.x = -Math.PI / 2;
      dstMarker.position.copy(endPos);
      this.orderVectorsGroup.add(dstMarker);
    }
  }

  showUnitRanges(unitSpec, showEnemyRings = false) {
    this.selectedRangeUnitId = unitSpec ? unitSpec.unit_id : null;
    this.showEnemyRingsEnabled = !!showEnemyRings;
    if (!this.selectedRangeUnitId && !this.showEnemyRingsEnabled) {
      while (this.rangeGroup.children.length) {
        const ch = this.rangeGroup.children[0];
        this.rangeGroup.remove(ch);
        if (ch.geometry) ch.geometry.dispose();
        if (ch.material) ch.material.dispose();
      }
    }
  }

  /**
   * Smoothly interpolates unit positions between `frame` and `nextFrame` (`alpha` in [0..1]),
   * rotates miniatures along their live movement or target-engagement vector, and renders
   * full combined-arms direct & indirect fire across all branches!
   */
  updateMiniaturesAndFx({ frame, nextFrame = null, alpha = 0, isPlaying = false, dt = 0.016, fowRole, cameraDist }) {
    if (!this.scenario) return [];
    if (isPlaying) {
      this.combatPhaseClock += dt;
    }
    if (this.waterMesh) {
      this.waterMesh.position.y = 0.00025 + Math.sin(performance.now() * 0.0022) * 0.00012;
    }

    const counts = {
      blueSoldier: 0, redSoldier: 0, blueTank: 0, redTank: 0,
      blueWeapon: 0, redWeapon: 0, blueShip: 0, redShip: 0,
      blueSub: 0, redSub: 0,
      blueHelo: 0, redHelo: 0, blueJet: 0, redJet: 0,
      blueDrone: 0, redDrone: 0, wreck: 0,
    };
    const echelon = this.scenario.echelon;
    const leanedIn = cameraDist < 0.85;
    const dummy = new THREE.Object3D();
    const objPos = this.worldToTable(this.scenario.objective_x_m, this.scenario.objective_y_m);
    const visibleUnits = [];
    const destroyedSites = [];

    (this.scenario.units || []).forEach((spec, idx) => {
      const p0 = frame?.units?.[idx];
      const p1 = nextFrame?.units?.[idx] || p0;
      if (p0 && p0.is_active_on_map === false) {
        visibleUnits.push(null);
        return;
      }
      let intelTier = 2;
      if (fowRole === 'blue' && spec.faction !== 0) {
        intelTier = (p0 && typeof p0.intel_tier_blue === 'number')
          ? p0.intel_tier_blue
          : (p0?.detected_by_blue === false ? (spec.is_concealed_deployment ? 0 : 1) : 2);
      } else if (fowRole === 'red' && spec.faction !== 1) {
        intelTier = (p0 && typeof p0.intel_tier_red === 'number')
          ? p0.intel_tier_red
          : (p0?.detected_by_red === false ? (spec.is_concealed_deployment ? 0 : 1) : 2);
      }

      // Tier 0 Deep Fog of War: unspotted concealed depth formations & unmasked enemy reinforcements are 100% hidden!
      if (intelTier === 0) {
        visibleUnits.push(null);
        return;
      }

      const str = p0 ? (p0.strength + ((p1 ? p1.strength : p0.strength) - p0.strength) * alpha) : spec.initial_strength;
      if (str <= 1.0) {
        if (intelTier >= 2 && p0 && counts.wreck < this.pools.wreck.instanceMatrix.count) {
          const wCenter = this.worldToTable(p0.pos_x_m, p0.pos_y_m);
          dummy.position.set(wCenter.x, wCenter.y, wCenter.z);
          dummy.rotation.set(0.06, idx * 1.3, -0.10);
          dummy.scale.setScalar(0.95);
          dummy.updateMatrix();
          this.pools.wreck.setMatrixAt(counts.wreck++, dummy.matrix);
          destroyedSites.push(wCenter);
        }
        visibleUnits.push(null);
        return;
      }
      if (intelTier === 1) {
        // Tier 1 S2 Template / Last-Known Ghost Contact under Fog of War (hides live 3D vehicle movement)
        const gx = (p0 && typeof p0.last_known_x_m === 'number') ? p0.last_known_x_m : spec.pos_x_m;
        const gy = (p0 && typeof p0.last_known_y_m === 'number') ? p0.last_known_y_m : spec.pos_y_m;
        const ghostCenter = this.worldToTable(gx, gy);
        visibleUnits.push({
          idx,
          spec,
          pose: p0,
          center: ghostCenter,
          wx: gx,
          wy: gy,
          ratio: 1.0,
          branch: classifyUnitBranch(spec),
          isMoving: false,
          isGhost: true,
        });
        return;
      }

      const wx0 = p0 ? p0.pos_x_m : spec.pos_x_m;
      const wy0 = p0 ? p0.pos_y_m : spec.pos_y_m;
      const wx1 = p1 ? p1.pos_x_m : wx0;
      const wy1 = p1 ? p1.pos_y_m : wy0;

      const branch = classifyUnitBranch(spec);
      const isAirUnit = branch === 'DRONE_SWARM' || branch === 'ROTARY_AIR' || branch === 'FIXED_AIR' || branch === 'AEWC_AIR';
      const airSt = isAirUnit ? Number((p1 && alpha > 0.85 ? p1.air_sortie_state : p0?.air_sortie_state) ?? 0) : 0;
      const hasHomePose = p0 && (Number(p0.air_home_x_m || 0) > 0.1 || Number(p0.air_home_y_m || 0) > 0.1);
      const homeX = hasHomePose ? Number(p0.air_home_x_m) : Number(spec.pos_x_m || wx0);
      const homeY = hasHomePose ? Number(p0.air_home_y_m) : Number(spec.pos_y_m || wy0);

      let wx = wx0 + (wx1 - wx0) * alpha;
      let wy = wy0 + (wy1 - wy0) * alpha;
      let vx = wx1 - wx0;
      let vy = wy1 - wy0;

      const terGrid = this.scenario?.terrain;
      const csRef = Math.max(50, Number(terGrid?.cell_size_meters || 150));
      const mapSpanRef = terGrid
        ? Math.hypot((terGrid.width - 1) * csRef, (terGrid.height - 1) * csRef)
        : 12000;
      const glideSlopeM = Math.max(csRef * 4.2, mapSpanRef * 0.13);

      if (isAirUnit && airSt === 2) {
        // Parked flat on Rear Airbase / FARP apron during refuel & rearm turnaround
        wx = homeX;
        wy = homeY;
        vx = 0;
        vy = 0;
      } else if (isAirUnit && airSt === 0 && isPlaying && Math.hypot(vx, vy) <= 1.2) {
        // Continuous 60/90 FPS sub-step racetrack loiter orbit whenever airborne on station between ticks
        const dFromHome = Math.hypot(wx - homeX, wy - homeY);
        if (dFromHome > csRef * 1.1) {
          const orbR = Math.max(csRef * 0.65, Math.min(csRef * 1.8, mapSpanRef * 0.024));
          const orbAng = this.combatPhaseClock * (branch === 'FIXED_AIR' ? 0.82 : 0.58) + idx * 1.37;
          wx += Math.cos(orbAng) * orbR;
          wy += Math.sin(orbAng) * (orbR * 0.54);
          vx = -Math.sin(orbAng) * orbR;
          vy = Math.cos(orbAng) * (orbR * 0.54);
        }
      }
      const isMoving = Math.hypot(vx, vy) > 1.2;

      const maxInitStr = Math.max(1, spec.original_initial_strength || spec.initial_strength);
      const ratio = Math.min(1, Math.max(0.18, str / maxInitStr));
      const center = this.worldToTable(wx, wy);
      const isBlue = spec.faction === 0;
      const uName = String(spec.callsign || '');
      let airLiftM = 0;
      if (isAirUnit) {
        let baseAirLift = 0.232;
        const opAltM = Number(spec.operating_alt_or_depth_m || 0);
        if (branch === 'DRONE_SWARM') {
          const isHaleSpy = opAltM >= 11000 || /global hawk|triton|wz-7|rq-4|rq-170|rq-180|hale|spy|strat.*uav|strat.*isr|u-2/i.test(uName);
          const isMaleIsr = !isHaleSpy && (opAltM >= 4000 || /heron|hermes|reaper|mq-9|mq-1|gray eagle|tb2|bayraktar|akinci|anka|wing loong|male|orlan/i.test(uName));
          baseAirLift = isHaleSpy
            ? 0.305
            : (isMaleIsr
              ? (opAltM > 15 ? Math.max(0.168, Math.min(0.198, 0.145 + (opAltM / 16000) * 0.055)) : 0.180)
              : (opAltM > 15 ? Math.max(0.128, Math.min(0.152, 0.118 + (opAltM / 12000) * 0.042)) : 0.136));
        } else if (branch === 'ROTARY_AIR') {
          baseAirLift = 0.092;
        } else if (branch === 'AEWC_AIR') {
          baseAirLift = 0.270;
        } else if (opAltM > 15) {
          baseAirLift = Math.max(0.215, Math.min(0.255, Math.sqrt(opAltM / 15000) * 0.245));
        }

        const dHome = Math.hypot(wx - homeX, wy - homeY);
        const terCs = this.scenario?.terrain?.cell_size_meters || 100;
        const approachDistM = Math.max(terCs * 3.0, Math.min(3200, glideSlopeM * 0.42));
        if (airSt === 2) {
          airLiftM = 0.0012;
        } else if (airSt === 1 || airSt === 3) {
          // Smooth final-approach landing glide slope down to runway touchdown
          const glideFrac = Math.max(0.12, Math.min(1.0, dHome / approachDistM));
          airLiftM = baseAirLift * (0.15 + 0.85 * glideFrac);
        } else {
          // Smooth takeoff climb-out from Rear Airbase / FARP up to true OSINT operating altitude (never hugging ground!)
          const climbDistM = Math.max(terCs * 1.8, Math.min(2200, glideSlopeM * 0.25));
          const minAirFrac = branch === 'DRONE_SWARM' ? 0.82 : 0.65;
          const climbFrac = minAirFrac + (1.0 - minAirFrac) * Math.min(1.0, dHome / climbDistM);
          const bob = isPlaying ? Math.sin(this.combatPhaseClock * 3.0 + idx) * 0.0025 * climbFrac : 0;
          airLiftM = baseAirLift * climbFrac + bob;
        }
        center.y += airLiftM;
      } else if (branch === 'SUBSURFACE') {
        center.y -= 0.0014;
      }

      // Orient along actual movement vector if advancing; otherwise face objective / opponent,
      // with realistic angular hull-wheeling inertia (`unitYawById`) so tanks & aircraft bank/turn smoothly!
      let targetYaw;
      if (isAirUnit && (airSt === 1 || airSt === 3) && Math.hypot(homeX - wx, homeY - wy) > 5.0) {
        targetYaw = Math.atan2(homeX - wx, -(homeY - wy));
      } else if (isMoving) {
        targetYaw = Math.atan2(vx, -vy);
      } else {
        targetYaw = Math.atan2(objPos.x - center.x, objPos.z - center.z) + (isBlue ? 0 : Math.PI);
      }
      let yaw = targetYaw;
      let turnDelta = 0;
      const prevYaw = this.unitYawById.get(spec.unit_id);
      if (typeof prevYaw === 'number' && isPlaying) {
        let diff = targetYaw - prevYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const maxTurn = (branch === 'ARMOR' || branch === 'NAVAL' ? 2.4 : 3.6) * Math.max(0.008, dt);
        turnDelta = diff;
        yaw = Math.abs(diff) <= maxTurn ? targetYaw : prevYaw + Math.sign(diff) * maxTurn;
      }
      this.unitYawById.set(spec.unit_id, yaw);

      const strideBob = (!isAirUnit && isMoving && isPlaying) ? Math.sin(this.combatPhaseClock * 14.0 + idx * 1.7) * 0.0010 : 0;
      const pitch = (isAirUnit && airSt !== 2)
        ? ((airSt === 1 || airSt === 3) ? -0.09 : (isMoving ? 0.08 : 0.0))
        : 0;
      const bank = (isAirUnit && airSt !== 2 && isPlaying)
        ? Math.max(-0.32, Math.min(0.32, turnDelta * 1.8 + Math.sin(this.combatPhaseClock * 1.9 + idx) * 0.14))
        : 0;
      const isPinned = (p0?.suppression || 0) > 0.35;

      visibleUnits.push({ idx, spec, pose: p0, center, wx, wy, airLiftM, airSt, ratio, branch, isMoving, isGhost: false });

      const place = (poolKey, count, spacing, scale = 1.0, bobScale = 1.0, crouchY = 1.0) => {
        const cols = Math.ceil(Math.sqrt(count));
        for (let k = 0; k < count && counts[poolKey] < this.pools[poolKey].instanceMatrix.count; k++) {
          const r = Math.floor(k / cols), c = k % cols;
          const ox = (c - (cols - 1) * 0.5) * spacing;
          const oz = (r - (cols - 1) * 0.5) * spacing + Math.abs(ox) * 0.35;
          const indivBob = (isMoving && isPlaying)
            ? Math.sin(this.combatPhaseClock * 15.0 + k * 2.1 + idx) * 0.0008 * bobScale
            : 0;
          dummy.position.set(center.x + ox, center.y + Math.max(0, strideBob + indivBob), center.z + oz);
          dummy.rotation.set(pitch, yaw, bank);
          dummy.scale.set(scale, scale * crouchY, scale);
          dummy.updateMatrix();
          this.pools[poolKey].setMatrixAt(counts[poolKey]++, dummy.matrix);
        }
      };

      const soldierCrouch = isPinned ? 0.68 : (!isMoving ? 0.86 : 1.0);
      let isOnWaterCell = false;
      if (this.hasWaterCells && !isAirUnit && branch !== 'NAVAL' && this.scenario?.terrain) {
        const ter = this.scenario.terrain;
        const csM = Math.max(1, ter.cell_size_meters || 100);
        const cgx = Math.max(0, Math.min(ter.width - 1, Math.round(wx / csM)));
        const cgy = Math.max(0, Math.min(ter.height - 1, Math.round(wy / csM)));
        const cIdx = cgy * ter.width + cgx;
        const cElev = ter.elevation_m?.[cIdx] ?? 10;
        const cMob = ter.mobility_factor?.[cIdx] ?? 1;
        isOnWaterCell = (cElev <= 0.65 && cMob <= 0.24) || (cElev <= 0.25 && cMob <= 0.34);
      }

      if (branch === 'DRONE_SWARM') {
        place(isBlue ? 'blueDrone' : 'redDrone', Math.max(2, Math.round(5 * ratio)), 0.018, 1.15, 0.8);
      } else if (branch === 'ROTARY_AIR') {
        place(isBlue ? 'blueHelo' : 'redHelo', Math.max(1, Math.round(2 * ratio)), 0.028, 1.15, 0.5);
      } else if (branch === 'FIXED_AIR' || branch === 'AEWC_AIR') {
        place(isBlue ? 'blueJet' : 'redJet', branch === 'AEWC_AIR' ? 1 : Math.max(1, Math.round(2 * ratio)), 0.032, branch === 'AEWC_AIR' ? 1.45 : 1.2, 0.4);
      } else if (branch === 'SUBSURFACE') {
        place(isBlue ? 'blueSub' : 'redSub', 1, 0.022, 1.15, 0.15);
      } else if (branch === 'NAVAL' || (isOnWaterCell && spec.domain === 1)) {
        place(isBlue ? 'blueShip' : 'redShip', leanedIn ? Math.max(1, Math.round(3 * ratio)) : 1, 0.026, echelon === 2 ? 1.15 : 0.95, 0.3);
      } else if (branch === 'ARMOR') {
        // Pure Main Battle Tank / Heavy Armor Formation (no dismounted riflemen)
        place(isBlue ? 'blueTank' : 'redTank', Math.max(1, Math.round((leanedIn ? 6 : 3) * ratio)), 0.020, 1.06, 0.35);
      } else if (branch === 'MECH_INF') {
        // Combined-Arms Mechanized / Motorized Infantry: IFV/ICV Carrier(s) + Flanking Dismounted Rifle Squad across ALL echelons!
        place(isBlue ? 'blueTank' : 'redTank', Math.max(1, Math.round(2 * ratio)), 0.022, 0.86, 0.35);
        place(isBlue ? 'blueSoldier' : 'redSoldier', Math.max(3, Math.round((leanedIn ? 10 : 6) * ratio)), 0.0095, 1.05, 1.0, soldierCrouch);
      } else if (branch === 'MORTAR_ARTY' || branch === 'ROCKET_ARTY' || branch === 'AIR_DEFENSE') {
        place(isBlue ? 'blueWeapon' : 'redWeapon', Math.max(1, Math.round(3 * ratio)), 0.018, 1.1, 0.2);
        place(isBlue ? 'blueSoldier' : 'redSoldier', Math.max(2, Math.round(4 * ratio)), 0.009, 0.95, 0.5, soldierCrouch);
      } else {
        // Pure Dismounted / Light / Guards / Commando / ATGM Infantry Squads across ALL echelons!
        place(isBlue ? 'blueSoldier' : 'redSoldier', Math.max(4, Math.round((leanedIn ? 14 : 9) * ratio)), 0.0092, 1.12, 1.0, soldierCrouch);
      }
    });

    Object.keys(this.pools).forEach(k => {
      this.pools[k].count = counts[k];
      this.pools[k].instanceMatrix.needsUpdate = true;
    });

    this.updateCombinedArmsCombatFx(visibleUnits, frame?.time_sec ?? 0, isPlaying, destroyedSites);
    this.updateLiveOrderVectorsAndRipples3d(visibleUnits);
    this.updateActionHighlight3d(visibleUnits);
    return visibleUnits;
  }

  /**
   * Renders live combined-arms engagements across ALL unit types:
   * - Leopard 2SG / Armor: flat high-velocity APFSDS sabot bolts + muzzle flash + armor impact flash
   * - Hunter AFV / Mech Inf / Infantry / Engineers: multi-round 30mm autocannon & rifle/GPMG tracer bursts
   * - ATGM Strongpoints: low-altitude guided anti-tank missiles with rocket flare
   * - Mortar / Rocket / HIMARS: staggered high-angle parabolic volleys + drifting smoke screen puffs at impact
   * - Aster-30 / SPYDER IADS: climbing green SAM interceptors engaging incoming enemy salvos mid-air
   * - Naval Frigates / Task Groups: sea-skimming / cruise missile salvos & deck-gun fire
   */
  updateCombinedArmsCombatFx(visibleUnits, simTimeSec, isPlaying, destroyedSites = []) {
    const fxCounts = { blueTracer: 0, redTracer: 0, ordnance: 0, sam: 0, flash: 0, smoke: 0, cuasDome: 0, hqAura: 0 };
    let lineVertCount = 0;

    // When paused at H+00:00 before rehearsal begins, keep battlefield quiet rather than firing lone mortars
    if (!isPlaying && simTimeSec <= 0.5) {
      Object.keys(this.fxPools).forEach(k => {
        this.fxPools[k].count = 0;
        this.fxPools[k].instanceMatrix.needsUpdate = true;
      });
      this.fireLineSegments.geometry.setDrawRange(0, 0);
      return;
    }

    const activeList = visibleUnits.filter(u => u && !u.isGhost);
    const dummy = new THREE.Object3D();
    const lookTarget = new THREE.Vector3();
    const tClock = this.combatPhaseClock;
    const ter = this.scenario.terrain;
    const mapDiagM = Math.hypot((ter.width - 1) * ter.cell_size_meters, (ter.height - 1) * ter.cell_size_meters);
    const incomingEnemyArcs = [];
    const audioCue = {
      hasTankFire: false,
      hasAutocannon: false,
      hasArtillery: false,
      hasDroneBuzz: false,
      hasSmokePop: false,
      hasSamLaunch: false,
    };

    const emitOriented = (poolKey, pos, dirTarget, scaleX = 1, scaleY = 1, scaleZ = 1) => {
      const pool = this.fxPools[poolKey];
      if (fxCounts[poolKey] >= pool.instanceMatrix.count) return;
      dummy.position.copy(pos);
      dummy.scale.set(scaleX, scaleY, scaleZ);
      dummy.lookAt(dirTarget);
      dummy.updateMatrix();
      pool.setMatrixAt(fxCounts[poolKey]++, dummy.matrix);
    };

    const emitSphere = (poolKey, pos, radiusScale) => {
      const pool = this.fxPools[poolKey];
      if (fxCounts[poolKey] >= pool.instanceMatrix.count) return;
      dummy.position.copy(pos);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(radiusScale);
      dummy.updateMatrix();
      pool.setMatrixAt(fxCounts[poolKey]++, dummy.matrix);
    };

    const addFireSightline = (p0, p1, isBlue) => {
      if (lineVertCount + 2 > 128) return;
      const b = lineVertCount * 3;
      this.fireLinePositions[b] = p0.x;
      this.fireLinePositions[b + 1] = p0.y + 0.008;
      this.fireLinePositions[b + 2] = p0.z;
      this.fireLinePositions[b + 3] = p1.x;
      this.fireLinePositions[b + 4] = p1.y + 0.008;
      this.fireLinePositions[b + 5] = p1.z;

      const r = isBlue ? 0.22 : 0.96, g = isBlue ? 0.74 : 0.32, bl = isBlue ? 0.98 : 0.36;
      this.fireLineColors[b] = r; this.fireLineColors[b + 1] = g; this.fireLineColors[b + 2] = bl;
      this.fireLineColors[b + 3] = r; this.fireLineColors[b + 4] = g; this.fireLineColors[b + 5] = bl;
      lineVertCount += 2;
    };

    const hasClearGroundLos = (x0, y0, dom0, x1, y1, dom1) => {
      if (dom0 >= 2 || dom1 >= 2) return true;
      const steps = 12;
      const z0 = this.sampleElevationBilinear(x0, y0) + 3.2;
      const z1 = this.sampleElevationBilinear(x1, y1) + 2.8;
      for (let s = 1; s < steps; s++) {
        const f = s / steps;
        const ix = x0 + (x1 - x0) * f;
        const iy = y0 + (y1 - y0) * f;
        const rayZ = z0 + (z1 - z0) * f;
        if (this.sampleElevationBilinear(ix, iy) > rayZ + 2.5) return false;
      }
      return true;
    };

    const computeVisualMsdM = (sp, isDrone) => {
      const cs = ter.cell_size_meters || 100;
      if (isDrone) return Math.min(1100, Math.max(260, cs * 0.90));
      if ((sp.precision_munitions || 0) >= 1.5) return Math.min(1650, Math.max(460, cs * 1.15));
      if ((sp.salvo_size || 0) >= 16 || sp.domain === 3 || sp.domain === 4) return Math.min(3100, Math.max(1100, cs * 1.80));
      return Math.min(2300, Math.max(720, cs * 1.45));
    };

    for (const u of activeList) {
      const spec = u.spec;
      const isBlue = spec.faction === 0;
      const branch = u.branch;
      if (branch === 'SUSTAINMENT') {
        const ringPos = u.center.clone();
        ringPos.y += 0.004;
        emitSphere('hqAura', ringPos, 0.95 + Math.sin(tClock * 2.2 + u.idx) * 0.06);
        continue;
      }

      const pStart = u.center.clone().add(new THREE.Vector3(0, 0.009, 0));
      const isAtgmUnit = (spec.sidc || '').includes('1204');

      // 0. Counter-UAS / SHORAD Protective Electronic Dome + FPV Drone Dive FX
      if (branch === 'AIR_DEFENSE' && spec.weapon_range_m <= 12000) {
        emitSphere('cuasDome', u.center.clone(), 0.92 + Math.sin(tClock * 2.5 + u.idx) * 0.06);
      }
      if (branch === 'DRONE_SWARM') {
        audioCue.hasDroneBuzz = true;
      }

      if (!isPlaying) continue;

      const hasAuthFire = u.pose && typeof u.pose.firing_weapon_kind === 'number';
      if (hasAuthFire) {
        // 100% Authoritative Engine-Driven Firing FX (zero firing at empty coordinates or during Danger Close cease-fire!)
        const fKind = Number(u.pose.firing_weapon_kind || 0);
        if (fKind > 0) {
          const tx = Number(u.pose.firing_target_x_m || 0);
          const ty = Number(u.pose.firing_target_y_m || 0);
          const matchedTarget = activeList.find(x => x.spec.faction !== spec.faction && Math.hypot(x.wx - tx, x.wy - ty) <= Math.max(180, (ter.cell_size_meters || 100) * 1.6));
          const pTarget = matchedTarget
            ? matchedTarget.center.clone().add(new THREE.Vector3(0, 0.008, 0))
            : this.worldToTable(tx, ty).add(new THREE.Vector3(0, 0.008, 0));
          const isAirShooter = branch === 'FIXED_AIR' || branch === 'ROTARY_AIR' || branch === 'DRONE_SWARM';
          const isSalvoKind = (fKind === 2 || fKind === 3 || fKind === 5 || (fKind === 4 && (spec.salvo_size > 0 || isAirShooter) && (!matchedTarget || matchedTarget.spec.domain <= 1)));

          if (isSalvoKind) {
            if (fKind === 5) audioCue.hasSmokePop = true;
            else audioCue.hasArtillery = true;
            const isRocket = (fKind === 3 || branch === 'ROCKET_ARTY');
            const arcH = isAirShooter ? 0.014 : (isRocket ? 0.16 : 0.11);
            const volleyCount = isRocket ? 4 : (fKind === 5 || isAirShooter ? 2 : 3);
            for (let v = 0; v < volleyCount; v++) {
              const prog = (tClock * (isRocket ? 0.62 : 0.50) + u.idx * 0.23 + v * (1 / volleyCount)) % 1.0;
              const pt = pStart.clone().lerp(pTarget, prog);
              pt.y += Math.sin(prog * Math.PI) * arcH;
              const nextProg = Math.min(1.0, prog + 0.03);
              lookTarget.copy(pStart).lerp(pTarget, nextProg);
              lookTarget.y += Math.sin(nextProg * Math.PI) * arcH;
              emitOriented('ordnance', pt, lookTarget, 1.0, 1.0, isRocket ? 1.35 : 0.95);
              if (!isBlue && fKind !== 5) incomingEnemyArcs.push({ pt, isBlueTarget: true });
              if (fKind !== 5 && prog > 0.92) emitSphere('flash', pTarget, 1.35);
            }
            for (let s = 0; s < 3; s++) {
              const puffPos = pTarget.clone().add(new THREE.Vector3((s - 1) * 0.015, 0.010, (s % 2 - 0.5) * 0.014));
              emitSphere('smoke', puffPos, (fKind === 5 ? 1.35 : 0.85) + 0.18 * Math.sin(tClock * 1.8 + s + u.idx));
            }
          } else {
            // Direct-Fire Engagement (120mm Sabot, 30mm Autocannon/Rifle Tracers, or ATGM/AA Guided Missile)
            addFireSightline(u.center, pTarget, isBlue);
            const tracerKey = isBlue ? 'blueTracer' : 'redTracer';
            if (fKind === 4 || isAtgmUnit) {
              for (let m = 0; m < 2; m++) {
                const prog = (tClock * 0.85 + u.idx * 0.31 + m * 0.5) % 1.0;
                const pt = pStart.clone().lerp(pTarget, prog);
                pt.y += Math.sin(prog * Math.PI) * 0.018 + Math.sin(prog * 22.0) * 0.002;
                lookTarget.copy(pTarget);
                emitOriented('ordnance', pt, lookTarget, 0.85, 0.85, 1.15);
                if (prog < 0.08) emitSphere('flash', pStart, 0.8);
                if (prog > 0.92) emitSphere('flash', pTarget, 1.15);
              }
            } else if (branch === 'ARMOR') {
              audioCue.hasTankFire = true;
              for (let r = 0; r < 2; r++) {
                const prog = (tClock * 1.85 + u.idx * 0.37 + r * 0.5) % 1.0;
                const pt = pStart.clone().lerp(pTarget, prog);
                pt.y += Math.sin(prog * Math.PI) * 0.006;
                emitOriented(tracerKey, pt, pTarget, 1.25, 1.25, 1.6);
                if (prog < 0.10) emitSphere('flash', pStart, 1.05);
                if (prog > 0.90) emitSphere('flash', pTarget, 1.10);
              }
            } else {
              audioCue.hasAutocannon = true;
              const burstRounds = branch === 'MECH_INF' ? 4 : 3;
              for (let b = 0; b < burstRounds; b++) {
                const cycle = (tClock * 2.3 + u.idx * 0.41 + b * 0.09) % 1.25;
                if (cycle <= 1.0) {
                  const lateral = ((b % 2) - 0.5) * 0.004;
                  const pt = pStart.clone().lerp(pTarget, cycle);
                  pt.x += lateral;
                  pt.y += Math.sin(cycle * Math.PI) * 0.005;
                  emitOriented(tracerKey, pt, pTarget, 0.8, 0.8, 0.95);
                  if (cycle < 0.08 && b === 0) emitSphere('flash', pStart, 0.65);
                }
              }
            }
          }
        }
        if (isBlue && spec.intercept_capacity >= 8 && incomingEnemyArcs.length > 0) {
          audioCue.hasSamLaunch = true;
          const threat = incomingEnemyArcs[u.idx % incomingEnemyArcs.length];
          const samProg = (tClock * 1.15 + u.idx * 0.2) % 1.0;
          const samPt = pStart.clone().lerp(threat.pt, samProg);
          emitOriented('sam', samPt, threat.pt, 0.9, 0.9, 1.2);
          if (samProg > 0.88) emitSphere('flash', threat.pt, 1.25);
        }
        continue;
      }

      // Fallback for legacy static preview frames without authoritative `firing_weapon_kind`:
      // Strictly require confirmed live enemy target, clear 3D terrain LOS, non-recce ROE, and Danger Close MSD clearance!
      const rawActiveId = String(u.pose?.active_task_id || '').split('__wp')[0];
      if (rawActiveId.includes('recce')) continue;

      const enemies = activeList.filter(e => e.spec.faction !== spec.faction);
      if (!enemies.length) continue;

      let bestEnemy = null;
      let bestDistM = Infinity;
      for (const e of enemies) {
        const d = Math.hypot(e.wx - u.wx, e.wy - u.wy);
        if (d < bestDistM) {
          bestDistM = d;
          bestEnemy = e;
        }
      }
      if (!bestEnemy) continue;

      const pEnd = bestEnemy.center.clone().add(new THREE.Vector3(0, 0.008, 0));
      const unitSyncTasks = (this.activePlan?.sync_matrix || []).filter(t => t.assigned_unit_id === spec.unit_id);
      let curTask = rawActiveId ? unitSyncTasks.find(t => t.task_id === rawActiveId) : null;
      if (!curTask && unitSyncTasks.length) {
        curTask = unitSyncTasks.find(t => {
          const st = (t.earliest_start_sec ?? 0) + (t.c2_delay_sec ?? 0);
          const en = st + Math.max(60, t.expected_duration_sec ?? 3600);
          const noDeps = !Array.isArray(t.depends_on_task_ids) || t.depends_on_task_ids.length === 0;
          return noDeps && simTimeSec >= st && simTimeSec <= en;
        }) || null;
      }
      const curAmmo = u.pose?.ammo ?? 100;
      const friendlies = activeList.filter(f => f.spec.faction === spec.faction && f !== u && (f.spec.domain <= 1 || f.spec.domain === 4));

      // 1. Indirect Salvos — ONLY onto live confirmed enemy targets clear of friendly Danger Close MSD!
      if ((spec.salvo_size > 0 || branch === 'MORTAR_ARTY' || branch === 'ROCKET_ARTY') && curAmmo > 2.0) {
        const curKind = curTask ? (curTask.kind ?? curTask.task_kind) : -1;
        const taskStart = curTask ? ((curTask.earliest_start_sec ?? 0) + (curTask.c2_delay_sec ?? 0)) : 0;
        const explicitSalvoActive = curTask && (curKind === 4 || curKind === 7 || curKind === 9) && simTimeSec >= taskStart;
        const autoDefSalvoActive = !unitSyncTasks.length && !isBlue && simTimeSec >= 120 && bestDistM <= mapDiagM * 0.42;

        if (explicitSalvoActive || autoDefSalvoActive) {
          let targetEnemy = bestEnemy;
          if (curTask && curTask.target_unit_id) {
            const tu = enemies.find(x => x.spec.unit_id === curTask.target_unit_id);
            if (tu) targetEnemy = tu;
          } else if (curTask && ((curTask.target_x_m || 0) > 0 || (curTask.target_y_m || 0) > 0)) {
            const nearAim = enemies.find(x => Math.hypot(x.wx - curTask.target_x_m, x.wy - curTask.target_y_m) <= Math.max(900, (ter.cell_size_meters || 100) * 3.0));
            targetEnemy = nearAim || null;
          }
          if (targetEnemy) {
            const salvoDistM = Math.hypot(targetEnemy.wx - u.wx, targetEnemy.wy - u.wy);
            const msdM = computeVisualMsdM(spec, curKind === 9 || branch === 'DRONE_SWARM');
            const dangerCloseBlocked = friendlies.some(f => Math.hypot(f.wx - targetEnemy.wx, f.wy - targetEnemy.wy) < msdM);
            const isAirShooter = branch === 'FIXED_AIR' || branch === 'ROTARY_AIR' || branch === 'DRONE_SWARM';
            const effSalvoRange = branch === 'DRONE_SWARM'
              ? Math.min(spec.weapon_range_m * 1.02, 7500)
              : (isAirShooter
                ? Math.min(spec.weapon_range_m * 1.05, mapDiagM * 0.24)
                : spec.weapon_range_m * 1.05);
            if (!dangerCloseBlocked && salvoDistM <= effSalvoRange) {
              const salvoEnd = targetEnemy.center.clone().add(new THREE.Vector3(0, 0.008, 0));
              audioCue.hasArtillery = true;
              const arcH = isAirShooter ? 0.014 : (branch === 'ROCKET_ARTY' ? 0.16 : 0.11);
              const volleyCount = branch === 'ROCKET_ARTY' ? 4 : (isAirShooter ? 2 : 3);
              for (let v = 0; v < volleyCount; v++) {
                const prog = (tClock * (branch === 'ROCKET_ARTY' ? 0.62 : 0.50) + u.idx * 0.23 + v * (1 / volleyCount)) % 1.0;
                const pt = pStart.clone().lerp(salvoEnd, prog);
                pt.y += Math.sin(prog * Math.PI) * arcH;
                const nextProg = Math.min(1.0, prog + 0.03);
                lookTarget.copy(pStart).lerp(salvoEnd, nextProg);
                lookTarget.y += Math.sin(nextProg * Math.PI) * arcH;
                emitOriented('ordnance', pt, lookTarget, 1.0, 1.0, branch === 'ROCKET_ARTY' ? 1.35 : 0.95);
                if (!isBlue) incomingEnemyArcs.push({ pt, isBlueTarget: true });
                if (prog > 0.92) emitSphere('flash', salvoEnd, 1.35);
              }
              for (let s = 0; s < 3; s++) {
                const puffPos = salvoEnd.clone().add(new THREE.Vector3((s - 1) * 0.015, 0.010, (s % 2 - 0.5) * 0.014));
                emitSphere('smoke', puffPos, 0.85 + 0.18 * Math.sin(tClock * 1.8 + s + u.idx));
              }
            }
          }
        }
      }

      // 2. Direct-Fire Combat: Strictly within actual weapon range AND verified 3D terrain Line-of-Sight!
      const isAirOrNav = (
        spec.domain === 2 || spec.domain === 3 || spec.domain === 4 ||
        branch === 'NAVAL' || branch === 'ROTARY_AIR' || branch === 'FIXED_AIR' || branch === 'DRONE_SWARM'
      );
      const effDirectRange = branch === 'DRONE_SWARM'
        ? Math.min(spec.weapon_range_m, 7200)
        : (isAirOrNav
          ? Math.min(spec.weapon_range_m, Math.max(ter.cell_size_meters * 5.0, mapDiagM * 0.08))
          : spec.weapon_range_m * 1.02);
      if (
        spec.direct_fire_lethality > 0.01 &&
        curAmmo > 0.5 &&
        bestDistM <= effDirectRange &&
        hasClearGroundLos(u.wx, u.wy, spec.domain, bestEnemy.wx, bestEnemy.wy, bestEnemy.spec.domain)
      ) {
        addFireSightline(u.center, bestEnemy.center, isBlue);
        const tracerKey = isBlue ? 'blueTracer' : 'redTracer';

        if (isAtgmUnit) {
          // Wire-guided ATGM missile with low flight wobble
          for (let m = 0; m < 2; m++) {
            const prog = (tClock * 0.85 + u.idx * 0.31 + m * 0.5) % 1.0;
            const pt = pStart.clone().lerp(pEnd, prog);
            pt.y += Math.sin(prog * Math.PI) * 0.018 + Math.sin(prog * 22.0) * 0.002;
            lookTarget.copy(pEnd);
            emitOriented('ordnance', pt, lookTarget, 0.85, 0.85, 1.15);
            if (prog < 0.08) emitSphere('flash', pStart, 0.8);
            if (prog > 0.92) emitSphere('flash', pEnd, 1.15);
          }
        } else if (branch === 'ARMOR') {
          audioCue.hasTankFire = true;
          // High-velocity flat 120mm tank cannon sabot rounds + crisp muzzle flash
          for (let r = 0; r < 2; r++) {
            const prog = (tClock * 1.85 + u.idx * 0.37 + r * 0.5) % 1.0;
            const pt = pStart.clone().lerp(pEnd, prog);
            pt.y += Math.sin(prog * Math.PI) * 0.006;
            emitOriented(tracerKey, pt, pEnd, 1.25, 1.25, 1.6);
            if (prog < 0.10) emitSphere('flash', pStart, 1.05);
            if (prog > 0.90) emitSphere('flash', pEnd, 1.10);
          }
        } else {
          audioCue.hasAutocannon = true;
          // Rapid 3-to-4 round 30mm autocannon / infantry GPMG & rifle tracer bursts!
          const burstRounds = branch === 'MECH_INF' ? 4 : 3;
          for (let b = 0; b < burstRounds; b++) {
            const cycle = (tClock * 2.3 + u.idx * 0.41 + b * 0.09) % 1.25;
            if (cycle <= 1.0) {
              const lateral = ((b % 2) - 0.5) * 0.004;
              const pt = pStart.clone().lerp(pEnd, cycle);
              pt.x += lateral;
              pt.y += Math.sin(cycle * Math.PI) * 0.005;
              emitOriented(tracerKey, pt, pEnd, 0.8, 0.8, 0.95);
              if (cycle < 0.08 && b === 0) emitSphere('flash', pStart, 0.65);
            }
          }
        }
      }

      // 3. Integrated Air Defense (Aster-30 / SPYDER / IADS / C-UAS) SAM Interceptors vs Incoming Salvos
      if (isBlue && spec.intercept_capacity >= 8 && incomingEnemyArcs.length > 0) {
        audioCue.hasSamLaunch = true;
        const threat = incomingEnemyArcs[u.idx % incomingEnemyArcs.length];
        const samProg = (tClock * 1.15 + u.idx * 0.2) % 1.0;
        const samPt = pStart.clone().lerp(threat.pt, samProg);
        emitOriented('sam', samPt, threat.pt, 0.9, 0.9, 1.2);
        if (samProg > 0.88) emitSphere('flash', threat.pt, 1.25);
      }
    }

    // 4. Dedicated Billowing 3D Artillery Smoke Screens (TaskKind::DeploySmokeScreen === 8)
    for (const task of (this.activePlan?.sync_matrix || [])) {
      const tKind = task.kind ?? task.task_kind;
      const startSec = (task.earliest_start_sec ?? task.start_time_sec ?? 0) + (task.c2_delay_sec ?? 0);
      const endSec = startSec + Math.max(90, task.expected_duration_sec ?? 420);
      if (tKind === 8 && simTimeSec >= startSec && simTimeSec <= endSec) {
        audioCue.hasSmokePop = true;
        const sc = this.worldToTable(task.target_x_m, task.target_y_m);
        for (let p = 0; p < 7; p++) {
          const ang = (p / 7) * Math.PI * 2 + tClock * 0.22;
          const rad = (p === 0) ? 0 : (0.022 + (p % 2) * 0.012);
          const puff = sc.clone().add(new THREE.Vector3(
            Math.cos(ang) * rad,
            0.016 + Math.sin(tClock * 1.3 + p) * 0.004,
            Math.sin(ang) * rad
          ));
          emitSphere('smoke', puff, 1.55 + 0.25 * Math.sin(tClock * 1.5 + p));
        }
      }
    }

    // 5. Persistent Smoldering Wreck Plumes
    for (let w = 0; w < destroyedSites.length; w++) {
      const wc = destroyedSites[w];
      const rise = (tClock * 0.45 + w * 0.31) % 1.0;
      emitSphere('smoke', new THREE.Vector3(wc.x, wc.y + 0.008 + rise * 0.028, wc.z), 0.55 + rise * 0.35);
    }

    if (isPlaying && this.audioEngine) {
      this.audioEngine.triggerCombatTick(audioCue);
    }

    Object.keys(this.fxPools).forEach(k => {
      this.fxPools[k].count = fxCounts[k];
      this.fxPools[k].instanceMatrix.needsUpdate = true;
    });

    this.fireLineSegments.geometry.setDrawRange(0, lineVertCount);
    this.fireLineSegments.geometry.attributes.position.needsUpdate = true;
    this.fireLineSegments.geometry.attributes.color.needsUpdate = true;
  }
}
