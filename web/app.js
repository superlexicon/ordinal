// ORDINAL x CARDINAL v0.1.0-alpha — Doctrinal Sand-Model & Commander Training Controller
// Implements the 5-Stage Training Cycle (1. OPORD -> 2. IPB/OAKOC -> 3. COA & Sync Matrix -> 4. Decision Wargame -> 5. Graded AAR)
// across three distinct command roles: Platoon/Company (1:5k), Brigade/Division (1:50k), and CHOD/President (Strategic DIME).

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  buildMilStd2525Svg,
  classifyUnitBranch,
  computeUnitLaceReport,
  renderDoctrinalMapCanvas,
  renderGeoWindowTileCanvas,
  renderViewportStreetLodCanvas,
  resolveLaceColorTier,
} from './symbology.js?v=0.1.0-alpha&b=32';
import { SandModel3D } from './sandtable3d.js?v=0.1.0-alpha&b=32';
import { QuestMixedRealityRig } from './xr_hud.js?v=0.1.0-alpha&b=7';
import { BattleAudioEngine } from './battle_audio.js?v=0.1.0-alpha&b=7';
import { CommandVideoBriefingEngine } from './briefing_media.js?v=0.1.0-alpha&b=7';

const TASK_NAMES = [
  'Hold & Defend',
  'Move / Attack',
  'Cover Fire (Overwatch)',
  'Clear Mines & Bridge',
  'Artillery / Rocket Strike',
  'Air & Drone Shield',
  'Supply Convoy',
  'Deterrence Patrol',
  'Artillery Smoke Screen',
  'FPV & Recon Drone Swarm',
  'Forward Recce (Stealth)',
  'Level Urban Sector (HE Demo)',
];

// --- Application State ---
let currentReq = null;
let latestRes = null;
let currentReplay = null;
let equipmentCatalog = [];
let battlePlansLibrary = [];
let bplSelectedBattleId = 'malacca_strait_chokepoint';
let bplSelectedPermId = 'malacca_p2_twobelt_mlrs_depth';
let bplSelectedTemplateId = 'saf_mrcv_maritime_hook';
let bplStep1Mode = 'library'; // 'library' | 'custom'
let activeStage = 3;
let mapStyle = 'sat';       // 'sat' | 'topo' | 'relief'
let heatmapMode = 'none';   // 'none' | 'risk' | 'arrival'
let showMgrsGrid = true;
let showControlGraphics = true;
let showEnemyRings = false;

let activeInteraction = 'none'; // 'none' | 'los'
let activePlotTool = 'select';  // 'select' | 'waypoint' | 'spawn' | 'graphic' | 'demo'
let pendingGraphicStart = null;
let pendingWaypoints = [];
let selectedUnitIdx = -1;
let editingTaskIdx = -1;
let isGroundBinocularView = false;

// Controlled Rehearsal State (starts PAUSED at H+00:00 until Commander launches H-Hour!)
let isPlaying = false;
let playbackSpeed = 8.0;
let speedModeMatch = true; // Default to balanced ~9–10m Tactical Match Tempo, while 1x = true 1:1 real-time!
let endHoldTimer = 0;
let playFrameFloat = 0;
let fowRole = 'blue';
let seatRoleLocked = null;
let careerProfile = null;
let lastRadioFrameIdx = -1;
let triggeredDpIds = new Set();
let activeCampaignParentId = null;
let isEasyMode = true;
let showAdvisorHints = true;
let activePlaybookId = '';
let advisorBubbleItems = [];
let pendingRadialAction = null;
let radialOpenForUnitIdx = -1;
let bootcampStep = 0;

// v6.0 Unified Chain-of-Command Tree State (Single-Player Stochastic Bots + Local LAN + Global WAN)
let mpRoomState = null;
let mpActiveSeatId = null;
let mpSelectedMode = 'SINGLE_PLAYER';

// v7.0 Global National Military Inventories, Multi-Echelon ORBATs & World Atlas State
let nationalOrbatDb = { nations: [], world_atlas: [] };
let activeAtlasRegion = 'Ongoing Conflicts';

// v7.2 180° 3-Screen Command Post Triptych State
let isTriptychMode = false;
let tocHudAccumSec = 0;
let tocLogLines = ['H+00:00 — 180° 3-Screen Command Post Triptych online.'];
let lastLoggedEventStr = '';

// v8.0 Pre-Battle Command Setup & Slice-Locked Solo Rank State
let bsPosture = 0; // 0 = Attack, 1 = Defend
let bsCommandRole = 3; // Default to Army / JTF for featured SAF 2040 Showcase (0 = Platoon, 1 = Company, 2 = Bde/Div, 3 = Army, 4 = CHOD)
let localSoloPlayerUnitIds = [];
let localSoloRoleTitle = '';
// v9.9 Strict 4-Step Guided New Battle Sequence State
let wizCurrentStep = 1;
let wizMaxUnlockedStep = 1;
let battlePlanApproved = false;

// v14.0 Five-Mode Command Suite, Separate Draft Plans & Periodic Markov State
let appActiveMode = 'launch'; // 'launch' | 'singleplayer' | 'multiplayer' | 'planner' | 'simulation' | 'trainer'
let simMatrixResult = null;
let simPrevMatrixResult = null;
let simSelectedCoaIdx = 0;
let simMatrixRunning = false;
let activeLiveGameId = 'WAR-LIVE';
let hasFiledActiveWar = false; // True ONLY after formally filing Battle Plan (/v1/battles/file-plan) or attaching to an active war!
let currentDraftPlanId = null; // Optional SQLite draft_battle_plans ID (strictly decoupled from active_wargames)
let doctrinalSopCatalog = [];  // Embedded /v1/doctrinal-sops battle strategies & reactive BOT SOPs
let liveGameStatus = 0; // 0 = Draft/Unfiled (H+00:00), 1 = Running (Periodic Markov), 2 = Paused (Solo Freeze), 3 = Completed
let livePrevTickFrame = null;
let liveCurrTickFrame = null;
let liveTickArrivedMs = 0;
let liveOrderJournal = [];
let liveOriginalStrengthByUnitId = new Map();
let branchReplayPreviewMode = false;
let dismissedLiveDpIds = new Set();
let activeColocationWs = null;
let livePollInFlight = false;
let activeMapHoverHighlight = null;

// v9.0 Pure Real-Time War-Game RTS State
let activeCommandVerb = 'attack'; // 'attack' | 'cover' | 'defend' | 'smoke' | 'recce' | 'drone' | 'arty' | 'resupply' | 'reinforce'
let allMyUnitsSelected = false;
let livePrevUnitStrengthMap = new Map();
let liveLastKnownEnemyXY = new Map();
let liveConfirmedEnemyIds = new Set();
let liveUnitSyncInFlight = false;
let matchOverlayShownKey = '';
let lastHotkeyUnitIdx = -1;
let lastHotkeyPressMs = 0;

// Hoisted Module-Scope State (prevents any Temporal Dead Zone access during synchronous top-level & rAF hooks)
let liveOriginalAmmoByUnitId = new Map();
let liveOriginalFuelByUnitId = new Map();
let isOrderCommandArmed = false;
let mapOneHandDragMode = 'pan'; // 'pan' | 'orbit'
let mapOverhead2dActive = false;
let pointerDownXY = { x: 0, y: 0 };
const activeMapPointers = new Map();
let gestureHadMultiTouch = false;
let gestureCooldownUntilMs = 0;
let unitMarkerEls = [];
let landmarkEls = [];
let blitzInterval = null;
let blitzRemainingSec = 0;
let prewarmTimerId = 0;
let pendingStep3UnitTargetPick = null;
let pendingFragoContext = null;
let lastDecisionFeedStructureKey = '';
let latestAarBriefCtx = null;
let blackSwanRunning = false;
let platDbRecords = [];
let platDbOverridesById = new Map();
let platSelectedTemplateId = '';
const PLAT_DOMAIN_META = {
  0: { icon: '🪖', label: 'Land / Ground', color: '#34d399' },
  1: { icon: '🌊', label: 'Amphibious', color: '#2dd4bf' },
  2: { icon: '🚁', label: 'Rotary / UAS', color: '#facc15' },
  3: { icon: '✈️', label: 'Fixed-Wing / AEW&C', color: '#38bdf8' },
  4: { icon: '🚢', label: 'Surface Naval', color: '#60a5fa' },
  5: { icon: '🦈', label: 'Subsurface / ASW', color: '#22d3ee' },
};
let trnModules = [];
let trnSelectedModuleId = 'csc_m1_urban_causeway_breach';
let latestMapexResponse = null;
let userExplicitlyPickedRole = false;
let studioDockedEnabled = true;
let studioActiveMode = 'strategic'; // 'tactical' | 'operational' | 'strategic'
let studioSelectedUnitId = '';
let studioSelectedVerb = 'overwatch_sbf';
let studioMapClickMode = 'snap_target'; // 'snap_target' | 'add_waypoint' | 'snap_deploy'
let studioLatestSiting = null;
let studioFloatingPinEls = [];
let studioActivePinRank = 1;
let chodSelectedScheme = 'coastal_left_hook';
let chodMainObjXY = null;
let chodSuppObjXY = null;
let pendingChodMapPick = null; // null | 'main' | 'supp'
let minimapBgCacheKey = '';
let minimapBgCanvas = null;
let minimapLastDrawMs = 0;
let minimapContactPings = [];
let latestCrisisSpot = null; // { label, wx, wy, tsMs }
let preCrisisSavedView = null; // { target: Vector3, pos: Vector3 }
let crisisAutoHideTimer = 0;
let studioUndoStack = [];
let studioRedoStack = [];
let selectedTaskForceUnitIds = new Set();
let activeTaskForceSlot = 0;
const taskForceGroups = { 1: [], 2: [], 3: [] };
let liveBattleReplayFrames = [];
let liveBattleBookmarks = [];
let lastCapturedReplaySimSec = -999;
let postBattle3dScrubActive = false;
const PX_TOUR_STEPS = [
  {
    title: '1. Effortless Map Pan, Pinch-Zoom & Tactical Radar',
    body: 'Drag anywhere on the 3D map with <b>1 finger / left mouse</b> to pan horizontally across the ground, and <b>pinch or scroll</b> to zoom directly into your cursor. You can also <b>tap or drag on the bottom-left 2D Tactical Radar Minimap</b> to jump across the theater instantly!',
  },
  {
    title: '2. Zero Accidental Popups — Explicit [🎯 Issue Order]',
    body: 'Exploring the map will <b>never</b> accidentally select units or pop open menus. When ready to command, press <b>🎯 Issue Order [O]</b> (or a verb button on the bottom dock). Hold <b>Shift+Click</b> on squad cards to group units into <b>G1 / G2 / G3 Task Forces</b>!',
  },
  {
    title: '3. Non-Pausing Ground Intel & [Space] Crisis Jump',
    body: 'Live battles never freeze on popups. Urgent ground-intel dilemmas appear on the <b>Right Panel Executive Decision Feed</b>, and off-screen ambushes surface a top <b>🚨 Crisis Pill</b> — press <b>Spacebar</b> once to jump there, and <b>Spacebar</b> again to snap back!',
  },
  {
    title: '4. Full-Map Cinema View [Tab] & 3D Post-Battle Replay',
    body: 'Press <b>👁️ Full Map [Tab]</b> (or the <b>◀ / ▶</b> wing handles) anytime for a panoramic unobstructed battlefield — the Right Panel auto-peeks if an urgent decision arrives. After battle, click any <b>🎬 Turning-Point Bookmark</b> in the AAR to scrub and replay the fight in 3D!',
  },
];
let pxTourIdx = 0;
let trainerActiveTab = 'drills'; // 'drills' | 'training' | 'mapex'
const TACTICAL_DRILLS_CATALOG = [
  {
    id: 'drill_breach_smoke_sync',
    code: 'DRILL-101 · PLT / COY',
    title: 'Suppression, Smoke Screen & Engineer Breach',
    echelon: 'Platoon / Company Team',
    badgeColor: '#34d399',
    principle: 'Never push armor into an unbreached obstacle belt under clear enemy ATGM sightlines. Blind the kill-zone with obscuring mortar/artillery smoke (-72% enemy direct-fire accuracy), establish Overwatch SBF on high ground, and sequence assault forces After Breach.',
    criteria: 'Breach crossing < H+18m · Friendly survival ≥ 75%',
    setup: { theater_preset_id: 'woodlands-tactical', mission_posture: 0, command_role: 1, blue_nation_code: 'SGP', red_nation_code: 'MYS', force_ratio_mode: 'doctrinal_3_to_1', engagement_strategy: 'breach_breakthrough', enemy_bot_persona: 4 },
  },
  {
    id: 'drill_reverse_slope_ocoka',
    code: 'DRILL-202 · COY / BN',
    title: 'Reverse-Slope OCOKA Ambush & Kill-Zone Siting',
    echelon: 'Company / Battalion',
    badgeColor: '#38bdf8',
    principle: 'Exploit crestline defilade so enemy long-range direct fires are masked until attackers crest into short-range interlocking anti-armor and indirect kill-zones. Use Model-Assisted OCOKA Siting to snap defenders onto optimal reverse-slope ridges.',
    criteria: 'Hold Objective Bastion · 3:1 exchange ratio',
    setup: { theater_preset_id: 'europe-suwalki-gap', mission_posture: 1, command_role: 1, blue_nation_code: 'POL', red_nation_code: 'RUS', force_ratio_mode: 'symmetric_1_to_1', engagement_strategy: 'killzone_ambush', enemy_bot_persona: 3 },
  },
  {
    id: 'drill_stealth_recce_sead',
    code: 'DRILL-303 · BDE / DIV',
    title: 'Pre-H Stealth Forward Recce & Counter-Battery SEAD',
    echelon: 'Brigade / Division',
    badgeColor: '#facc15',
    principle: 'Penetrate Fog of War before H-Hour using Stealth Forward Recce patrols and UAS probes to unmask hidden enemy MLRS and SHORAD/SAM batteries, then prosecute precision standoff strikes before committing maneuver brigades.',
    criteria: 'Unmask ≥ 80% depth batteries · Neutralize Red MLRS',
    setup: { theater_preset_id: 'ukraine-donbas', mission_posture: 0, command_role: 2, blue_nation_code: 'UKR', red_nation_code: 'RUS', force_ratio_mode: 'doctrinal_3_to_1', engagement_strategy: 'flanking_hook', enemy_bot_persona: 4 },
  },
  {
    id: 'drill_littoral_coastal_hook',
    code: 'DRILL-404 · ARMY / CHOD',
    title: 'Littoral Flanking Hook & Central Fixing Deception',
    echelon: 'Joint Task Force / CHOD',
    badgeColor: '#a78bfa',
    principle: 'Pin the enemy main disposition along the primary axis with a fixing force and standoff kill-web while enveloping their operational flank via a Western littoral amphibious/air-land hook before the enemy consolidation deadline expires.',
    criteria: 'Seize depth objective prior to enemy consolidation deadline',
    setup: { theater_preset_id: 'tuas-tactical', mission_posture: 0, command_role: 3, blue_nation_code: 'SGP', red_nation_code: 'MYS', force_ratio_mode: 'doctrinal_3_to_1', engagement_strategy: 'saf_mrcv_maritime_hook', enemy_bot_persona: 4 },
  },
];

// v15.0 Streamlined Play Battle Launcher & Thematic Battle Plan -> Multi-COA State
let playSelectedTheaterId = 'singapore-johor';
let playSelectedPosture = 0; // 0 = Offense, 1 = Defense
let playSelectedEnemyUnit = '';
let playSelectedPlanThemeId = 'theme_coastal_hook';
let playSelectedCoaId = 'coa_1';
let cachedSavedDraftPlans = [];
let plannerActiveCoaSlot = 1;
let plannerCoaSlotsMemory = { 1: null, 2: null, 3: null };

// v16.0 Native Meta Quest 3 OpenXR Hybrid Spatial Engine State (hoisted to prevent any TDZ)
const isNativeOpenXrHybrid =
  new URLSearchParams(window.location.search).get('openxr_hybrid') === '1' ||
  !!(typeof window !== 'undefined' &&
     window.OrdinalQuestBridge &&
     typeof window.OrdinalQuestBridge.isNativeOpenXr === 'function' &&
     window.OrdinalQuestBridge.isNativeOpenXr());
let nativeOpenXr3dTableActive = false;
let nativeOpenXrPassthroughOn = true;
let nativeOpenXrRoomEnvMode = 1; // 1 = 🖥️ TOC Wall (Default: Desk Passthrough + Front JOC Situation Wall), 2 = 🏛️ War Room (Full 360° Studio JOC), 0 = 🏠 Open Room (Co-Op See-Through)
let nativeOpenXrSelectOpen = false;
let nativeOpenXrLastEntitySyncMs = 0;
let nativeOpenXrLastBadgeSyncMs = 0;
let nativeOpenXrLastBadgeKey = '';
let nativeOpenXrBadgeCanvas = null;
let nativeOpenXrLastFlagsKey = '';
let pendingHqBriefCommenceFn = null;
let pendingHqBriefBackFn = null;

// v17.0 Coalition-Only Allied 3D Sand-Table Multiplayer Presence, Tactical Pings & Co-Located Desk State
let isTacticalPingArmed = false;
let mpCoLocatedSameRoom = false;
let mpSimulateAlliedPeers = true;
const mpClientSessionId = `cid_${Math.random().toString(36).slice(2, 10)}`;
const alliedRemotePeersByKey = new Map();
let alliedTacticalPings = [];
let lastPresenceBroadcastMs = 0;
let lastSimAlliedAutoPingMs = 0;
let desktopPointerAimXY = null;
let lastTeammate2dRenderMs = 0;
let streetLodDebounceTimer = null;
let streetLodActiveKey = '';
let streetLodSeq = 0;

// S2 / GEOINT Urban Intelligence, OSM Infrastructure & Continuous OpenXR Viewport Pyramid State (hoisted above line 350)
let s2UrbanOverlayState = { revision: 1, custom_entries: [] };
let s2ActiveMapTool = 'none'; // 'none' | 'erect' | 'demolish'
let infrastructureDataset = { roads: [], railways: [], bridges: [], utilities: [] };
let baselineInfrastructureDataset = { roads: [], railways: [], bridges: [], utilities: [] };
let activeProprietaryTheaterPack = null;
const DEFAULT_GIS_ATTRIBUTION =
  '© OpenStreetMap contributors (ODbL) · DEM: NASA SRTM / USGS · Basemap Imagery: Powered by Esri, Maxar, Earthstar Geographics';
let showInfraOverlay = true;
let infraAoScope = 'enemy_ao'; // 'enemy_ao' (default: Enemy/Contested AO + border crossings) | 'all' (+Friendly Home Base / Green Zone)
let infraLayerFlags = { roads: true, rail: true, bridges: true, powerFuel: true, waterAirPort: true };
let openXrLastViewportKey = '';
let openXrLastBldgViewportKey = '';
let openXrViewportBusy = false;
let openXrLastBdaKey = '';
let openXrLastUrbanZonesKey = '';
let openXrActiveInfraBadgeItems = [];
let openXrActiveUrbanZoneBadgeItems = [];
let selectedS2UrbanZoneId = '';

const COALITION_SEAT_PALETTE = [
  { match: 'chod', hex: '#facc15', rgb: [0.98, 0.80, 0.08], shortBillet: 'CHOD', callsign: 'GEN Lim', rank: 5, stationAngle: Math.PI },
  { match: 'army', hex: '#a78bfa', rgb: [0.66, 0.55, 0.98], shortBillet: '3 DIV', callsign: 'MG Tan', rank: 4, stationAngle: Math.PI * 0.74 },
  { match: 'bde',  hex: '#38bdf8', rgb: [0.22, 0.74, 0.98], shortBillet: '21 BDE', callsign: 'COL Wong', rank: 3, stationAngle: -Math.PI * 0.74 },
  { match: 'alpha', hex: '#34d399', rgb: [0.20, 0.83, 0.60], shortBillet: '1 COY', callsign: 'CPT Krishnan', rank: 2, stationAngle: Math.PI * 0.52 },
  { match: 'bravo', hex: '#2dd4bf', rgb: [0.18, 0.83, 0.75], shortBillet: '2 COY', callsign: 'CPT Razak', rank: 2, stationAngle: -Math.PI * 0.52 },
  { match: 'coy',  hex: '#34d399', rgb: [0.20, 0.83, 0.60], shortBillet: '1 COY', callsign: 'CPT Krishnan', rank: 2, stationAngle: Math.PI * 0.52 },
  { match: 'plt',  hex: '#2dd4bf', rgb: [0.18, 0.83, 0.75], shortBillet: '1 PLT', callsign: 'LT Chen', rank: 1, stationAngle: -Math.PI * 0.52 },
];

const LITTORAL_THEATER_IDS = new Set([
  'singapore-johor', 'peninsular-malaysia', 'woodlands-tactical', 'tuas-tactical',
  'jb-sentral-street', 'sg-marina-street',
  'indopac-taiwan-strait', 'red-sea-bab-el-mandeb', 'europe-black-sea-crimea', 'ukraine-dnipro-kherson', 'strategic',
]);

const THEMATIC_BATTLE_PLANS_CATALOG = [
  // === SINGAPORE vs MALAYSIA AUTHENTIC 4-SERVICE OPERATIONAL & TACTICAL BATTLE PLANS ===
  {
    themeId: 'sgmy_mersing_line',
    sgMyOnly: true,
    posture: 0,
    littoralPreferred: true,
    icon: '🌊💧',
    themeTitle: 'Mersing Line — Johor Depth & Linggiu Water-Security Campaign',
    codename: 'OP MERSING LINE',
    themeSummary: 'Classic SAF Forward-Defence doctrine: cross the Johor Strait, secure Kota Tinggi / Linggiu water infrastructure, push Kluang 51/52 RAD ASTROS II out of rocket range, and anchor the Batu Pahat–Kluang–Mersing line before northern reserves mobilize.',
    coas: [
      {
        coaId: 'coa_1',
        coaLabel: 'COA 1 — Twin-Crossing Double Envelopment (Tuas 8th SAB + Kota Tinggi Water-Hub)',
        coaDesc: '8th SAB (42nd SAR Hunter) & 21st Div Guards hook West via Tuas–Pontian while 9th Div (10th SIB Terrex) crosses Pasir Gudang up FT3 to secure Linggiu Waterworks & block 21st GGK from Mersing, converging on Kluang while 48th SAR Leopard 2SG pins JB.',
        strategy: 'saf_mersing_twin_envelopment',
        fallbackStrategy: 'twin_causeway_second_link',
        expectedWinPct: 90,
      },
      {
        coaId: 'coa_2',
        coaLabel: 'COA 2 — Op Trident Horizon: RSN Victory-MRCV Sea-Dome & 3-Bde Pontian–Malacca Left Hook',
        coaDesc: 'RSN 188 Sqdn Victory-MRCV & 185 Sqdn Formidable project an offshore Aster-30 & Blue Spear dome covering 191st Sqdn Endurance LST, 21st Div Guards & 42nd SAR Hunter sweeping wide up Pontian–Batu Pahat/Melaka FT5 (1.65× flank collapse).',
        strategy: 'saf_mrcv_maritime_hook',
        fallbackStrategy: 'west_coastal_hook',
        expectedWinPct: 89,
      },
      {
        coaId: 'coa_3',
        coaLabel: 'COA 3 — Op Lion Rampart: Two-Phase Strait Breach → AH2 Armored Drive & 3rd DISCOM FARP',
        coaDesc: '38th SCE Kodiak/Trailblazer breaches Woodlands Causeway under 21st SA Primus 155mm smoke & 48th SAR Kranji overwatch; consolidates all 3 Strait bridgeheads in Phase I before launching the Phase-II AH2 & FT5 northern drive sustained by 3rd DISCOM CSS convoys.',
        strategy: 'sg_total_strait_campaign',
        fallbackStrategy: 'flanking_hook',
        expectedWinPct: 82,
      },
    ],
  },
  {
    themeId: 'sgmy_lion_aegis_dis',
    sgMyOnly: true,
    posture: 0,
    littoralPreferred: true,
    icon: '🤖⚡',
    themeTitle: '4-Service DIS Spectrum Blackout, Counter-ASTROS SEAD & Urban-JB Bypass',
    codename: 'OP LION AEGIS',
    themeSummary: 'Avoid urban street-fighting against 7th Bgd (6th RAMD) in Johor Bahru: blind MAF C4I via DIS Cyber-EW, hunt Kluang 51/52 RAD ASTROS II with 23rd SA HIMARS & RSAF F-35B/F-15SG, and envelop around the Strait flanks.',
    coas: [
      {
        coaId: 'coa_1',
        coaLabel: 'COA 1 — Night DIS Cyber-EW Blackout + 11th C4I Loitering Drone Wall & Dual-Flank Bypass',
        coaDesc: 'Night NVG + Radar EMCON; DIS injects +28s C2 latency while 11th C4I drones, 23rd SA HIMARS & F-35B/F-15SG decapitate Kluang ASTROS II; 35th SCE M3G, 42nd SAR Hunter & Terrex bypass urban JB via Tg Kupang (West) & Pasir Gudang E22 (East).',
        strategy: 'saf_dis_drone_coup_de_main',
        fallbackStrategy: 'double_pincer',
        expectedWinPct: 92,
      },
      {
        coaId: 'coa_2',
        coaLabel: 'COA 2 — Op Iron Porcupine: Zero-Crossing Dual-Dome Standoff SEAD → Timed Armored Breakout',
        coaDesc: 'Zero troops enter the Strait kill-zone in Phase I: brigades hold under 163/165 Sqdn Aster-30/SPYDER & RSN Formidable domes while Heron-1, 24th SA TPQ-53, HIMARS & F-35B shatter MAF ASTROS II & SHORAD, followed by a high-speed armored breakout.',
        strategy: 'saf_killweb_riposte',
        fallbackStrategy: 'flanking_hook',
        expectedWinPct: 86,
      },
      {
        coaId: 'coa_3',
        coaLabel: 'COA 3 — Op Eastern Shield: Pasir Gudang 3-Bde Landing & 21st GGK Neutralization Hook',
        coaDesc: 'Concentrates 191st Sqdn Endurance LST, 21st Div Guards, 9th Div (10th SIB) & 42nd SAR Hunter across Eastern Johor Strait (Pasir Gudang–Tg Pengelih), sweeping north up FT3 Kota Tinggi to neutralize 21st GGK staging and turn Kluang from the East.',
        strategy: 'saf_east_kota_tinggi_hook',
        fallbackStrategy: 'east_coastal_hook',
        expectedWinPct: 87,
      },
    ],
  },
  {
    themeId: 'sgmy_sky_talon_vertical',
    sgMyOnly: true,
    posture: 0,
    littoralPreferred: false,
    icon: '🚁🗡️',
    themeTitle: 'Air-Land Vertical Coup, 1st Commando Deep Raid & 8th SAB Link-Up',
    codename: 'OP SKY TALON',
    themeSummary: 'Shatter MAF Two-Belt cohesion from the inside out by seizing Senai–Kulai highway bottlenecks via 21st Div Guards heliborne assault or decapitating Kluang ASTROS II/TOC via 1st Commando (1 CDO) night LRRP ahead of 8th SAB armor.',
    coas: [
      {
        coaId: 'coa_1',
        coaLabel: 'COA 1 — 127 Sqdn CH-47F Heliborne Guards Seizure of Senai–Kulai Neck + 120 Sqdn Apache Escort',
        coaDesc: 'Behind RSAF F-35B SEAD, 127th Sqdn CH-47F Chinooks escorted by 120th Sqdn AH-64D Apaches insert 21st Div (1st/3rd Singapore Guards) directly onto Senai–Kulai AH2 choke-point, severing JB Belt-1 from depth while 48th/42nd SAR link up.',
        strategy: 'saf_air_land_vertical_coup',
        fallbackStrategy: 'flanking_hook',
        expectedWinPct: 87,
      },
      {
        coaId: 'coa_2',
        coaLabel: 'COA 2 — 1st Commando Bn (1 CDO) Night Kluang ASTROS II/TOC Raid + 8th SAB AH2 Breakthrough',
        coaDesc: '1st Commando Bn (1 CDO, Hendon) infiltrates Kluang rear depth by night helo to unmask & laser-designate 51/52 RAD ASTROS II, 881st PUTD airfield & 3rd Div TOC for 23rd SA HIMARS & 149 Sqdn F-15SG destruction ahead of an 8th SAB AH2 armored thrust.',
        strategy: 'saf_commando_deep_decap',
        fallbackStrategy: 'breach_breakthrough',
        expectedWinPct: 85,
      },
      {
        coaId: 'coa_3',
        coaLabel: 'COA 3 — 3D Triple-Corridor Shock (Heliborne Kulai Block + West FT5 & East FT3 Pincers)',
        coaDesc: 'Full-spectrum 3D saturation: 21st Div Guards air-landed block at Kulai–Senai combined with simultaneous 42nd SAR Pontian West Hook, 9th Div Kota Tinggi East Hook, and 48th SAR Causeway–AH2 push.',
        strategy: 'saf_triple_axis_convergence',
        fallbackStrategy: 'double_pincer',
        expectedWinPct: 84,
      },
    ],
  },
  {
    themeId: 'sgmy_fortress_singapura_def',
    sgMyOnly: true,
    posture: 1,
    littoralPreferred: false,
    icon: '🇸🇬🛡️',
    themeTitle: 'Fortress Singapura — Layered Island IADS, Strait Kill-Zone & 8th SAB Counter-Stroke',
    codename: 'OP FORTRESS SINGAPURA',
    themeSummary: 'Defend Singapore across Kranji, Tuas, and Changi against MAF cross-strait invasion & 51/52 RAD ASTROS II bombardment under 163/165 Sqdn Aster-30/SPYDER IADS, 23rd SA HIMARS counter-battery, and 8th SAB Leopard 2SG / Hunter counter-attacks.',
    coas: [
      {
        coaId: 'coa_1',
        coaLabel: 'COA 1 — Silent EMCON Aster-30/SPYDER IADS Ambush + Mid-Strait HIMARS/Primus Kill-Zone',
        coaDesc: '2 PDF (8/9 SIR) & 3rd/9th Div hold +35% fortified Kranji, Tuas & Changi bastions behind mined crossings under EMCON Aster-30 ambush while 24th SA TPQ-53, 23rd SA HIMARS & RSN Formidable shatter MAF waves mid-Strait.',
        strategy: 'saf_def_iads_strait_killzone',
        fallbackStrategy: 'killzone_ambush',
        expectedWinPct: 91,
      },
      {
        coaId: 'coa_2',
        coaLabel: 'COA 2 — Coastal Smoke Canalization & 8th SAB (48th SAR Leopard 2SG + 42nd SAR Hunter) Counter-Stroke',
        coaDesc: 'Blinds MAF overwatch with 21st SA multi-spectral smoke, absorbs the initial landing at Kranji/Lim Chu Kang, and crushes the un-entrenched beachhead flank with 8th SAB Leopard 2SG & Hunter armor from Sungei Gedong.',
        strategy: 'saf_def_elastic_gedong_counterpunch',
        fallbackStrategy: 'killzone_ambush',
        expectedWinPct: 88,
      },
      {
        coaId: 'coa_3',
        coaLabel: 'COA 3 — Op Porcupine Strait: Night Pre-Emptive Kluang ASTROS II Decapitation & Spoiling Riposte',
        coaDesc: 'Active night thermal defense: DIS 11th C4I drones, 23rd SA HIMARS & 149 Sqdn F-15SG hunt Kluang 51/52 RAD ASTROS II at H-Hour before 8th SAB launches a spoiling counter-crossing.',
        strategy: 'saf_def_preemptive_riposte',
        fallbackStrategy: 'killzone_ambush',
        expectedWinPct: 86,
      },
    ],
  },

  // === GLOBAL / COALITION DOCTRINAL THEMATIC BATTLE PLANS ===
  {
    themeId: 'theme_coastal_hook',
    nonSgMyOnly: true,
    posture: 0,
    littoralPreferred: true,
    icon: '🌊🪝',
    themeTitle: 'Western Coastal Hook',
    codename: 'OP TRIDENT HORIZON',
    themeSummary: 'Pin the main enemy disposition along the central corridor while enveloping their western littoral flank to unhinge depth MLRS and headquarters.',
    coas: [
      {
        coaId: 'coa_1',
        coaLabel: 'COA 1 — Night Stealth, EMCON & Amphibious Left Hook',
        coaDesc: 'Pre-H stealth recce, radar EMCON silence, and night thermal amphibious crossing for maximum surprise and lowest friendly losses.',
        strategy: 'west_coastal_hook',
        fallbackStrategy: 'west_coastal_hook',
        expectedWinPct: 88,
        applyClientMods: true,
        mods: { night: true, emcon: true, smoke: true, droneSurge: false, precision: true },
      },
      {
        coaId: 'coa_2',
        coaLabel: 'COA 2 — Massed Rocket/Smoke Surge & Rapid Coastal Breakout',
        coaDesc: 'High-tempo day assault behind continuous -72% artillery smoke curtains, aggressive UAV swarms, and early H+02h reserve commitment.',
        strategy: 'west_coastal_hook',
        fallbackStrategy: 'flanking_hook',
        expectedWinPct: 84,
        applyClientMods: true,
        mods: { night: false, emcon: false, smoke: true, droneSurge: true, precision: false },
      },
      {
        coaId: 'coa_3',
        coaLabel: 'COA 3 — Twin-Axis Crossing Fix + Mechanized Flank Hook',
        coaDesc: 'Heavy central fixing demonstration paired with a synchronized western mechanized envelopment and precision counter-battery strikes.',
        strategy: 'twin_causeway_second_link',
        fallbackStrategy: 'double_pincer',
        expectedWinPct: 82,
        applyClientMods: true,
        mods: { night: false, emcon: false, smoke: true, droneSurge: true, precision: true },
      },
    ],
  },
  {
    themeId: 'theme_vertical_envelopment',
    nonSgMyOnly: true,
    posture: 0,
    littoralPreferred: false,
    icon: '🚁⚡',
    themeTitle: 'Air-Land Vertical & Flank Envelopment',
    codename: 'OP SABER HOOK',
    themeSummary: 'Fix the enemy frontally while bypassing fortified crust via air-land depth seizure and wide flanking hooks (1.65× flank shock).',
    coas: [
      {
        coaId: 'coa_1',
        coaLabel: 'COA 1 — Night Stealth Flank Hook & Precision SEAD Corridor',
        coaDesc: 'Night NVG thermal maneuver with EMCON radar silence and stealth forward recce screening the flanking column.',
        strategy: 'flanking_hook',
        fallbackStrategy: 'flanking_hook',
        expectedWinPct: 86,
        applyClientMods: true,
        mods: { night: true, emcon: true, smoke: true, droneSurge: false, precision: true },
      },
      {
        coaId: 'coa_2',
        coaLabel: 'COA 2 — High-Tempo Smoke, Drone Swarm & Wide Right Hook',
        coaDesc: 'Suppress central defenses under smoke and UAV swarms while swinging mechanized forces wide around the eastern flank.',
        strategy: 'east_coastal_hook',
        fallbackStrategy: 'flanking_hook',
        expectedWinPct: 82,
        applyClientMods: true,
        mods: { night: false, emcon: false, smoke: true, droneSurge: true, precision: false },
      },
      {
        coaId: 'coa_3',
        coaLabel: 'COA 3 — Double-Pincer Dual-Flank Envelopment',
        coaDesc: 'Hold enemy center with Overwatch SBF while simultaneous left and right hooks converge on enemy rear artillery.',
        strategy: 'double_pincer',
        fallbackStrategy: 'double_pincer',
        expectedWinPct: 84,
        applyClientMods: true,
        mods: { night: false, emcon: false, smoke: true, droneSurge: true, precision: true },
      },
    ],
  },
  {
    themeId: 'theme_armored_breach',
    posture: 0,
    littoralPreferred: false,
    icon: '🧨🛡️',
    themeTitle: 'Concentrated Engineer Breach & Armored Breakthrough',
    codename: 'OP SLEDGEHAMMER',
    themeSummary: 'Mass artillery, obscuring smoke, and combat engineers on a decisive breach point to rupture enemy defenses along the direct axis.',
    coas: [
      {
        coaId: 'coa_1',
        coaLabel: 'COA 1 — Massed Smoke Curtain + Sapper Lane + Heavy Armor Punch',
        coaDesc: 'Maximum direct-axis shock with -72% smoke obscuration, engineer mine-clearing, and immediate armored exploitation.',
        strategy: 'breach_breakthrough',
        fallbackStrategy: 'breach_breakthrough',
        expectedWinPct: 74,
        applyClientMods: true,
        mods: { night: false, emcon: false, smoke: true, droneSurge: false, precision: false },
      },
      {
        coaId: 'coa_2',
        coaLabel: 'COA 2 — Night Thermal Breach + FPV Counter-ATGM Sweep',
        coaDesc: 'Night NVG breach preceded by autonomous FPV drone strikes neutralizing enemy overwatch ATGM teams.',
        strategy: 'breach_breakthrough',
        fallbackStrategy: 'flanking_hook',
        expectedWinPct: 78,
        applyClientMods: true,
        mods: { night: true, emcon: true, smoke: true, droneSurge: true, precision: true },
      },
    ],
  },
  {
    themeId: 'theme_reverse_slope_ambush',
    posture: 1,
    littoralPreferred: false,
    icon: '⛰️🛡️',
    themeTitle: 'Reverse-Slope OCOKA Kill-Zone Ambush',
    codename: 'OP BASTION ANVIL',
    themeSummary: 'Entrench behind crestline defilade and obstacle belts (+35% entrenchment cover) so enemy spearheads crest blind into interlocking anti-armor crossfires.',
    coas: [
      {
        coaId: 'coa_1',
        coaLabel: 'COA 1 — Minefield Choke-Point + Reverse-Slope ATGM Crossfire',
        coaDesc: 'Channel enemy armor into mined choke-points covered by entrenched reverse-slope Overwatch SBF.',
        strategy: 'killzone_ambush',
        fallbackStrategy: 'killzone_ambush',
        expectedWinPct: 85,
        applyClientMods: true,
        mods: { night: false, emcon: true, smoke: false, droneSurge: false, precision: false, minefield: true },
      },
      {
        coaId: 'coa_2',
        coaLabel: 'COA 2 — Night Crestline Ambush + Spoiling Flank Counter-Attack',
        coaDesc: 'Hold enemy lead elements in night thermal defilade ambush while mobile reserves strike their exposed flank.',
        strategy: 'killzone_ambush',
        fallbackStrategy: 'killzone_ambush',
        expectedWinPct: 82,
        applyClientMods: true,
        mods: { night: true, emcon: true, smoke: true, droneSurge: true, precision: true, minefield: true },
      },
    ],
  },
];

function setMapActionHighlight(spec) {
  activeMapHoverHighlight = spec || null;
  sandModel.setActionPreviewHighlight(activeMapHoverHighlight);
  const idxSet = new Set(spec?.unitIndices || []);
  unitMarkerEls.forEach((m, idx) => {
    if (m && m.el) {
      m.el.classList.toggle('action-hover-highlight', idxSet.has(idx));
    }
  });
  const tagEl = document.getElementById('mapHoverSectorTag');
  if (tagEl && !activeMapHoverHighlight) {
    tagEl.style.display = 'none';
  }
}

function resolveActionHighlightFromText(actionText, explicitUnitId = '', explicitTx = 0, explicitTy = 0) {
  if (!currentReq?.scenario) return null;
  const sc = currentReq.scenario;
  const units = sc.units || [];
  const txt = String(actionText || '').toLowerCase();
  const unitSet = new Set();

  if (explicitUnitId) {
    const eIdx = units.findIndex(u => u.unit_id === explicitUnitId);
    if (eIdx >= 0) unitSet.add(eIdx);
  }

  // Match direct callsign fragments (>=4 chars)
  units.forEach((u, idx) => {
    const words = (u.callsign || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 5);
    if (words.some(w => txt.includes(w))) {
      unitSet.add(idx);
    }
  });

  // Match doctrinal role keywords
  if (/(smoke|mortar|artillery|arty|himars|rocket|salvo|barrage|suppression)/.test(txt)) {
    const i = units.findIndex(u => u.faction === 0 && u.salvo_size > 0);
    if (i >= 0) unitSet.add(i);
  }
  if (/(drone|fpv|uav|swarm|skyblade|recon)/.test(txt)) {
    const i = units.findIndex(u => u.faction === 0 && (classifyUnitBranch(u) === 'DRONE_SWARM' || classifyUnitBranch(u) === 'ROTARY_AIR'));
    if (i >= 0) unitSet.add(i);
  }
  if (/(iads|aster|patriot|spyder|air defense|shorad|c-uas|cuas|intercept)/.test(txt)) {
    const i = units.findIndex(u => u.faction === 0 && u.intercept_capacity > 0);
    if (i >= 0) unitSet.add(i);
  }
  if (/(frigate|formidable|naval|coastal|surface strike)/.test(txt)) {
    const i = units.findIndex(u => u.faction === 0 && (u.domain === 4 || classifyUnitBranch(u) === 'NAVAL'));
    if (i >= 0) unitSet.add(i);
  }
  if (/(amphib|m3g|sapper|engineer|breach|bridge)/.test(txt)) {
    const i = units.findIndex(u => u.faction === 0 && (u.domain === 1 || classifyUnitBranch(u) === 'ENGINEER'));
    if (i >= 0) unitSet.add(i);
  }
  if (txt.includes('reserve')) {
    let i = units.findIndex(u => u.unit_id === currentReq.plan?.reserve_unit_id);
    if (i < 0) {
      i = units.findIndex(u => u.faction === 0 && u.unit_id !== currentReq.plan?.main_effort_unit_id && u.salvo_size === 0);
    }
    if (i >= 0) unitSet.add(i);
  }
  if (/(tank|leopard|abrams|challenger|armor|flank|assault|advance|spearhead|rifle|infantry|main effort)/.test(txt)) {
    let i = units.findIndex(u => u.unit_id === currentReq.plan?.main_effort_unit_id);
    if (i < 0) i = units.findIndex(u => u.faction === 0 && u.salvo_size === 0);
    if (i >= 0) unitSet.add(i);
  }
  let redTargetIdx = -1;
  if (/(sead|counter-battery|a2\/ad|launcher|atgm|overwatch)/.test(txt)) {
    redTargetIdx = units.findIndex(u => u.faction === 1 && (u.salvo_size > 0 || (u.callsign || '').toLowerCase().includes('atgm')));
    if (redTargetIdx < 0) redTargetIdx = units.findIndex(u => u.faction === 1);
    if (redTargetIdx >= 0) unitSet.add(redTargetIdx);
  }

  if (unitSet.size === 0) {
    let fallbackIdx = units.findIndex(u => u.unit_id === currentReq.plan?.main_effort_unit_id);
    if (fallbackIdx < 0) fallbackIdx = units.findIndex(u => u.faction === 0);
    if (fallbackIdx >= 0) unitSet.add(fallbackIdx);
  }

  const unitIndices = Array.from(unitSet);
  const firstFriendlyIdx = unitIndices.find(i => units[i]?.faction === 0) ?? unitIndices[0] ?? 0;
  const livePose = liveCurrTickFrame?.units?.[firstFriendlyIdx];
  const refUx = livePose ? livePose.pos_x_m : (units[firstFriendlyIdx]?.pos_x_m ?? sc.objective_x_m * 0.5);
  const refUy = livePose ? livePose.pos_y_m : (units[firstFriendlyIdx]?.pos_y_m ?? sc.objective_y_m * 0.5);

  // Resolve target map coordinates & human-readable sector tag
  let tx = sc.objective_x_m;
  let ty = sc.objective_y_m;
  let targetRadiusM = sc.objective_radius_m || 420;
  let sectorName = 'OBJECTIVE SECTOR';

  if (explicitTx > 1 || explicitTy > 1) {
    tx = explicitTx;
    ty = explicitTy;
    const nearLm = (sc.landmarks || []).find(lm => Math.hypot(lm.pos_x_m - tx, lm.pos_y_m - ty) <= sc.terrain.cell_size_meters * 10);
    sectorName = nearLm ? nearLm.label : worldToMgrsString(tx, ty);
  } else {
    const matchedLm = (sc.landmarks || []).find(lm => {
      const lmWords = (lm.label || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 4);
      return lmWords.some(w => txt.includes(w));
    });
    if (matchedLm) {
      tx = matchedLm.pos_x_m;
      ty = matchedLm.pos_y_m;
      sectorName = matchedLm.label;
    } else if (/(smoke|crossing|causeway|second link|bridge|breach|mine)/.test(txt)) {
      if (sc.minefield_active && (sc.minefield_x_m > 1 || sc.minefield_y_m > 1)) {
        tx = sc.minefield_x_m;
        ty = sc.minefield_y_m;
      } else {
        tx = refUx + (sc.objective_x_m - refUx) * 0.72;
        ty = refUy + (sc.objective_y_m - refUy) * 0.72;
      }
      targetRadiusM = Math.max(320, sc.terrain.cell_size_meters * 4.5);
      sectorName = 'CROSSING / SMOKE SECTOR';
    } else if (redTargetIdx >= 0 && /(sead|counter-battery|a2\/ad|launcher)/.test(txt)) {
      const rp = liveCurrTickFrame?.units?.[redTargetIdx] || units[redTargetIdx];
      tx = rp.pos_x_m;
      ty = rp.pos_y_m;
      sectorName = `ENEMY TARGET: ${(units[redTargetIdx].callsign || 'LAUNCHER').slice(0, 24)}`;
    } else if (/(iads|air defense|shield|hold|entrench|dig in)/.test(txt) && units[firstFriendlyIdx]) {
      tx = refUx;
      ty = refUy;
      targetRadiusM = Math.max(420, Math.min(2200, (units[firstFriendlyIdx].weapon_range_m || 2500) * 0.35));
      sectorName = 'DEFENSIVE UMBRELLA';
    }
  }

  const callsignShort = units[firstFriendlyIdx]
    ? (units[firstFriendlyIdx].callsign || '').split('(')[0].trim().slice(0, 26)
    : 'UNIT';

  return {
    unitIndices,
    targetWorldXY: [tx, ty],
    targetRadiusM,
    colorHex: 0xfacc15,
    label: `🪖 ${callsignShort} ➔ 🎯 ${sectorName}`,
  };
}

// Resilient 320ms Watchdog: guarantees continuous 3D battle progression even if a WebSocket tick is delayed!
setInterval(async () => {
  if (!hasFiledActiveWar || liveGameStatus !== 1 || branchReplayPreviewMode || livePollInFlight) return;
  if (performance.now() - liveTickArrivedMs < 400) return;
  livePollInFlight = true;
  try {
    const viewerQ = mpActiveSeatId ? `?viewer_seat=${encodeURIComponent(mpActiveSeatId)}` : '';
    const r = await fetch(`/v1/games/${encodeURIComponent(activeLiveGameId)}${viewerQ}`, { cache: 'no-store' });
    if (r.ok) {
      const full = await r.json();
      if (full?.tick) ingestLiveTickFrame(full.tick);
    }
  } catch (_) {
  } finally {
    livePollInFlight = false;
  }
}, 320);

// --- Initialize 3D Sand Model, Procedural Spatial Audio & Camera Controls ---
const viewportEl = document.getElementById('viewport');
const overlayEl = document.getElementById('overlayLayer');
const advisorLayerEl = document.getElementById('advisorLayer');
const radialMenuEl = document.getElementById('unitRadialMenu');
const battleAudio = new BattleAudioEngine();
const commandBriefingEngine = new CommandVideoBriefingEngine();
const sandModel = new SandModel3D(viewportEl);
sandModel.setAudioEngine(battleAudio);
window.addEventListener('pointerdown', () => battleAudio.ensureContext(), { once: true });

const controls = new OrbitControls(sandModel.camera, sandModel.renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.screenSpacePanning = false; // Horizontal X-Z ground-plane panning (never flies vertically off map!)
controls.zoomToCursor = true;        // Zoom directly into cursor / pinch focal point!
controls.zoomSpeed = 1.26;
controls.panSpeed = 1.18;
controls.rotateSpeed = 0.82;
controls.target.set(0, 0.02, 0);
controls.maxPolarAngle = Math.PI * 0.485;
controls.minDistance = 0.0065; // Continuous slippy zoom all the way down to ~350m street intersections even on 109-333km maps!
controls.maxDistance = 5.40;   // Continuous zoom-out past 3.2km/9km tactical AOs to view surrounding regional backdrop!
// Map-First Gestures: 1-finger / Left-drag = PAN across map; 2-finger pinch = ZOOM + ROTATE; Right-drag = ORBIT/TILT
controls.mouseButtons = {
  LEFT: THREE.MOUSE.PAN,
  MIDDLE: THREE.MOUSE.DOLLY,
  RIGHT: THREE.MOUSE.ROTATE,
};
controls.touches = {
  ONE: THREE.TOUCH.PAN,
  TWO: THREE.TOUCH.DOLLY_ROTATE,
};

let isClampingCamera = false;
controls.addEventListener('change', () => {
  if (isClampingCamera || sandModel.renderer.xr.isPresenting) return;
  const tx = Math.max(-1.32, Math.min(1.32, controls.target.x));
  const ty = Math.max(-0.03, Math.min(0.16, controls.target.y));
  const tz = Math.max(-1.32, Math.min(1.32, controls.target.z));
  const dx = tx - controls.target.x;
  const dy = ty - controls.target.y;
  const dz = tz - controls.target.z;
  if (Math.abs(dx) > 1e-5 || Math.abs(dy) > 1e-5 || Math.abs(dz) > 1e-5) {
    isClampingCamera = true;
    controls.target.set(tx, ty, tz);
    sandModel.camera.position.x += dx;
    sandModel.camera.position.y += dy;
    sandModel.camera.position.z += dz;
    isClampingCamera = false;
  }
  scheduleDynamicStreetLodRefresh();
  if (currentReq?.scenario?.terrain) {
    const t = currentReq.scenario.terrain;
    const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
    const camDist = sandModel.camera.position.distanceTo(controls.target);
    const focus = sandModel.tableToWorld(controls.target);
    const visSpanM = Math.max(250, (camDist / 1.38) * spanW);
    sandModel.updateBuildingZoomAndBda(focus.wx, focus.wy, visSpanM, null);
  }
});

function scheduleDynamicStreetLodRefresh() {
  if (!currentReq?.scenario?.geo_bounds || mapStyle === 'relief' || heatmapMode !== 'none') {
    if (streetLodActiveKey) {
      streetLodActiveKey = '';
      sandModel.clearStreetLodPatch();
    }
    return;
  }
  const gb = currentReq.scenario.geo_bounds;
  const baseZ = Number(gb.map_tile_zoom || 0);
  if (baseZ <= 0 || baseZ >= 18) return;

  const camDist = sandModel.camera.position.distanceTo(controls.target);
  if (camDist > 0.56) {
    if (streetLodActiveKey) {
      streetLodActiveKey = '';
      sandModel.clearStreetLodPatch();
    }
    if (streetLodDebounceTimer) {
      clearTimeout(streetLodDebounceTimer);
      streetLodDebounceTimer = null;
    }
    return;
  }

  if (streetLodDebounceTimer) clearTimeout(streetLodDebounceTimer);
  streetLodDebounceTimer = setTimeout(async () => {
    if (!currentReq?.scenario?.terrain || mapStyle === 'relief' || heatmapMode !== 'none') return;
    const dNow = sandModel.camera.position.distanceTo(controls.target);
    if (dNow > 0.58) return;

    const t = currentReq.scenario.terrain;
    const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
    const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);
    const focus = sandModel.tableToWorld(controls.target);

    const zoomBoost = Math.max(1, Math.min(7, Math.round(Math.log2(1.18 / Math.max(0.005, dNow)))));
    const targetZoom = Math.min(18, baseZ + zoomBoost);
    if (targetZoom <= baseZ) return;

    const halfFrac = Math.max(0.008, Math.min(0.28, dNow * 0.46));
    const halfW = spanW * halfFrac;
    const halfH = spanH * halfFrac;
    // Quantize center to 4% grid steps so micro-pans don't thrash tiles
    const qx = Math.round((focus.wx / spanW) * 25) / 25;
    const qy = Math.round((focus.wy / spanH) * 25) / 25;
    const cx = qx * spanW;
    const cy = qy * spanH;
    const minWx = Math.max(0, cx - halfW);
    const maxWx = Math.min(spanW, cx + halfW);
    const minWy = Math.max(0, cy - halfH);
    const maxWy = Math.min(spanH, cy + halfH);

    const key = `${currentReq.scenario.scenario_id}|${mapStyle}|${targetZoom}|${Math.round(minWx)}|${Math.round(maxWx)}|${Math.round(minWy)}|${Math.round(maxWy)}`;
    if (key === streetLodActiveKey) return;

    const reqSeq = ++streetLodSeq;
    const patchCv = await renderViewportStreetLodCanvas({
      scenario: currentReq.scenario,
      mapStyle,
      minWx,
      maxWx,
      minWy,
      maxWy,
      targetZoom,
      urbanBuildings: sandModel.showBuildings ? sandModel.resolveActiveUrbanBuildings(currentReq.scenario) : null,
      infraOverlay: showInfraOverlay ? { dataset: infrastructureDataset, flags: infraLayerFlags } : null,
    });
    if (reqSeq !== streetLodSeq) return;
    if (patchCv && sandModel.camera.position.distanceTo(controls.target) <= 0.60) {
      streetLodActiveKey = key;
      sandModel.updateStreetLodPatch(patchCv, minWx, maxWx, minWy, maxWy);
    }
  }, 240);
}

// Meta Quest 3 Mixed-Reality Passthrough AR (`immersive-ar`) & VR (`immersive-vr`) 180° 3-Screen War-Game Rig
const questXrRig = new QuestMixedRealityRig(sandModel, {
  onTogglePlay: () => document.getElementById('playPauseBtn')?.click(),
  onCycleSpeed: () => document.getElementById('speedBtn')?.click(),
  onResetTime: () => document.getElementById('resetTimeBtn')?.click(),
  onRunSim: () => runSimulation(),
  onAllOutPush: () => document.getElementById('btnAbilityAllOutPush')?.click(),
  onDigInAll: () => document.getElementById('btnAbilityDigInAll')?.click(),
  onToggleGamerAssist: () => document.getElementById('btnGamerAssistQuick')?.click(),
  onQuickSmoke: () => {
    const ox = currentReq?.scenario?.objective_x_m || 0;
    const oy = currentReq?.scenario?.objective_y_m || 0;
    setCommandVerb('smoke');
    handleBattlefieldWorldClick(ox, oy, false);
  },
  onQuickArty: () => {
    const ox = currentReq?.scenario?.objective_x_m || 0;
    const oy = currentReq?.scenario?.objective_y_m || 0;
    setCommandVerb('arty');
    handleBattlefieldWorldClick(ox, oy, false);
  },
  onCycleStage: () => setStage(activeStage >= 3 ? 1 : activeStage + 1),
  onToggleGroundView: () => {
    isGroundBinocularView = !isGroundBinocularView;
    document.getElementById(isGroundBinocularView ? 'btnGroundView' : 'btnGiantView')?.click();
  },
  onApplyPlaybook: (playId) => {
    document.querySelector(`.playbook-card[data-play="${playId}"]`)?.click();
  },
  onSetStaffTier: (tier) => {
    document.querySelector(`.tier-btn[data-staff-tier="${tier}"]`)?.click();
  },
  onCycleMapStyle: () => {
    const seq = ['sat', 'topo', 'relief'];
    const cur = seq.indexOf(mapStyle);
    mapStyle = seq[(cur + 1) % seq.length];
    heatmapMode = 'none';
    syncCopQuickPills();
    refreshDrapedMap();
  },
  onCycleTheater: async () => {
    const sel = document.getElementById('presetSelect');
    if (!sel || !sel.options.length) return;
    sel.selectedIndex = (sel.selectedIndex + 1) % sel.options.length;
    await loadPreset(sel.value);
  },
  onSelectUnitIdx: (idx) => {
    if (currentReq?.scenario?.units?.[idx]) {
      allMyUnitsSelected = false;
      inspectUnit(idx, false);
      syncCommandDockUi();
    }
  },
  onSelectOrMoveAtWorld: async (wx, wy) => {
    setOrderCommandArmed(true, activeCommandVerb || 'attack');
    await handleBattlefieldWorldClick(wx, wy, false);
  },
  onToggleXrOrderArmed: (armed) => {
    setOrderCommandArmed(!!armed, activeCommandVerb || 'attack');
  },
  onSelectCommandVerb: (verb) => {
    setCommandVerb(verb);
    battleAudio.playUiPing(920);
  },
  onRestUnit: () => issueRestUnitOrder(false),
  onCallQrf: () => dispatchHigherHqReinforcements(),
  onQuickRecce: () => document.getElementById('btnAbilityForwardRecce')?.click(),
  onQuickSupply: () => document.getElementById('btnAbilityResupply')?.click(),
  onToggleRings: () => document.getElementById('btnCopQuickRings')?.click(),
  onToggleLos: () => document.getElementById('btnCopQuickLos')?.click(),
  onToggleLabels: () => document.getElementById('btnCopQuickLabels')?.click(),
  onCycleFow: () => {
    const sel = document.getElementById('fowSelect');
    if (sel && sel.options.length) {
      sel.selectedIndex = (sel.selectedIndex + 1) % sel.options.length;
      sel.dispatchEvent(new Event('change'));
    }
  },
  onToggleSelectAllUnits: () => document.getElementById('btnSelectAllMyUnits')?.click(),
  onClickTaskForceGroup: (slot) => document.querySelector(`.tf-group-btn[data-tfgroup="${slot}"]`)?.click(),
  onResolveDecisionOption: async (dpId, optionId, fragoCmd) => {
    setMapActionHighlight(null);
    battleAudio.playUiPing(1120);
    await submitLiveOrder({
      order_kind: 'DECISION_POINT_FRAGO',
      decision_id: dpId,
      option_id: optionId,
      frago_text: fragoCmd || '',
    });
  },
  onHoverDecisionHighlight: (spec) => setMapActionHighlight(spec),
  onOpenNewBattle: () => document.getElementById('btnOpenBattleSetup')?.click(),
  onOpenModeMenu: () => openAppModeLaunchSelector(false),
  onRequestNewBattlePlan: () => requestConfirmLeavePlayForPlanner(),
  onOpen3dReplay: () => openPostBattle3dReplay(null),
  onExitTo2dView: () => {
    setTriptychMode(true);
    requestAnimationFrame(() => syncViewportSize());
  },
});

function isDomModalVisible(id) {
  const el = document.getElementById(id);
  if (!el) return false;
  const disp = el.style.display || window.getComputedStyle(el).display;
  return !!(disp && disp !== 'none');
}

function computeNativeOpenXrCenter3dModal() {
  if (!nativeOpenXr3dTableActive) return false;
  return isDomModalVisible('matchResultOverlay') || isDomModalVisible('higherHqPreBattleModal');
}

function computeNativeOpenXrBlockingModal() {
  if (nativeOpenXrSelectOpen) return true;
  if (appActiveMode === 'simulation' || appActiveMode === 'trainer') return true;
  const modalIds = [
    'appModeLaunchOverlay',
    'playBattleLaunchModal',
    'battleSetupModal',
    'arsenalToolsModal',
    'mpModal',
    'aoModal',
    'orbatModal',
    'wcModal',
    'careerModal',
    'trainingModal',
    'trainingMapexModal',
    'confirmLeavePlayModal',
    'leaderboardModal',
    'platformDbModal',
    'pxQuickTourOverlay',
    'pxInteractiveCoach',
  ];
  // In 2D Console Mode, AAR and Pre-Battle Higher-HQ Briefing run on the 2D console;
  // In 3D Table Mode, they run on their own dedicated 3D Spatial Hologram Screen (`centerModalPanel3d`) with ZERO 2D map!
  if (!nativeOpenXr3dTableActive) {
    modalIds.push('matchResultOverlay', 'higherHqPreBattleModal');
  }
  for (let i = 0; i < modalIds.length; i++) {
    if (isDomModalVisible(modalIds[i])) return true;
  }
  return false;
}

function syncNativeOpenXrViewFlagsNow(force = false) {
  document.body.classList.toggle('openxr-3d-active', !!(isNativeOpenXrHybrid && nativeOpenXr3dTableActive));
  if (!isNativeOpenXrHybrid || !window.OrdinalQuestBridge || typeof window.OrdinalQuestBridge.setViewFlags !== 'function') {
    return false;
  }
  const blocking = computeNativeOpenXrBlockingModal();
  const center3dModal = !blocking && computeNativeOpenXrCenter3dModal();
  const orderArmed = !!(
    isOrderCommandArmed ||
    isTacticalPingArmed ||
    appActiveMode === 'planner' ||
    activeInteraction === 'los' ||
    (activeStage === 2 && s2ActiveMapTool !== 'none')
  );
  nativeOpenXrPassthroughOn = (nativeOpenXrRoomEnvMode !== 2);
  const key = `${nativeOpenXr3dTableActive ? 1 : 0}_${blocking ? 1 : 0}_${center3dModal ? 1 : 0}_${orderArmed ? 1 : 0}_${nativeOpenXrPassthroughOn ? 1 : 0}_${nativeOpenXrRoomEnvMode}`;
  if (force || key !== nativeOpenXrLastFlagsKey) {
    nativeOpenXrLastFlagsKey = key;
    try {
      if (typeof window.OrdinalQuestBridge.setCenter3dModal === 'function') {
        window.OrdinalQuestBridge.setCenter3dModal(!!center3dModal);
      }
      if (typeof window.OrdinalQuestBridge.setRoomEnvironmentMode === 'function') {
        window.OrdinalQuestBridge.setRoomEnvironmentMode(nativeOpenXrRoomEnvMode);
      }
      window.OrdinalQuestBridge.setViewFlags(
        !!nativeOpenXr3dTableActive,
        !!blocking,
        orderArmed,
        !!nativeOpenXrPassthroughOn
      );
    } catch (_) {}
  }
  return blocking || center3dModal;
}

function updateNativeOpenXrToggleButtonsUi() {
  const btn3d = document.getElementById('btnBottomEnter3dTable');
  if (btn3d && isNativeOpenXrHybrid) {
    if (nativeOpenXr3dTableActive) {
      btn3d.textContent = '🖥️ 2D View';
      btn3d.style.background = 'linear-gradient(135deg, #0284c7, #0d9488)';
      btn3d.style.borderColor = '#38bdf8';
      btn3d.style.color = '#ffffff';
      btn3d.title = 'Return immediately to 2D Curved Wide-Screen Console';
    } else {
      btn3d.textContent = '🥽 3D Table';
      btn3d.style.background = '';
      btn3d.style.borderColor = '';
      btn3d.style.color = '';
      btn3d.title = 'Enter Stereoscopic 6DoF 3D Topographic Sand-Table Mode';
    }
  }
  const btnPt = document.getElementById('btnBottomPassthroughToggle');
  if (btnPt && isNativeOpenXrHybrid) {
    btnPt.style.display = 'inline-flex';
    btnPt.classList.add('active');
    if (nativeOpenXrRoomEnvMode === 1) {
      btnPt.textContent = '🖥️ TOC Wall';
      btnPt.style.borderColor = '#38bdf8';
      btnPt.style.background = 'rgba(2, 132, 199, 0.28)';
      btnPt.style.color = '#e0f2fe';
      btnPt.title = 'TOC Wall Mode (Active): Desk passthrough ON + opaque JOC Situation Wall hiding desk monitor/clutter behind table. Tap for 🏛️ War Room (360° Screencast Studio).';
    } else if (nativeOpenXrRoomEnvMode === 2) {
      btnPt.textContent = '🏛️ War Room';
      btnPt.style.borderColor = '#facc15';
      btnPt.style.background = 'rgba(202, 138, 4, 0.30)';
      btnPt.style.color = '#fef08a';
      btnPt.title = '360° War Room Mode (Active): Camera passthrough OFF + full 360° Virtual Joint Operations Center for clean screencast videos. Tap for 🏠 Open Room (Co-Op See-Through).';
    } else {
      btnPt.textContent = '🏠 Open Room';
      btnPt.style.borderColor = '#34d399';
      btnPt.style.background = 'rgba(5, 150, 105, 0.26)';
      btnPt.style.color = '#d1fae5';
      btnPt.title = 'Open Room Co-Op Mode (Active): Clear center FOV above 3D Sand Table to see teammates across the table. Tap for 🖥️ TOC Wall.';
    }
  }
  const btnRec = document.getElementById('btnBottomRecenter3dTable');
  if (btnRec && isNativeOpenXrHybrid) {
    btnRec.style.display = nativeOpenXr3dTableActive ? 'inline-flex' : 'none';
  }
}

function toggleNativeOpenXr3dTable(enable) {
  if (!isNativeOpenXrHybrid) return;
  nativeOpenXr3dTableActive = !!enable;
  if (nativeOpenXr3dTableActive) {
    document.body.classList.remove('collapse-left-panel', 'collapse-right-panel');
    setTriptychMode(true);
  }
  updateNativeOpenXrToggleButtonsUi();
  syncNativeOpenXrViewFlagsNow(true);
  requestAnimationFrame(() => syncViewportSize());
}

function syncDrapedMapToNativeOpenXr(mapCv) {
  if (!isNativeOpenXrHybrid || !mapCv || !window.OrdinalQuestBridge || typeof window.OrdinalQuestBridge.uploadDrapedMapDataUrl !== 'function') {
    return;
  }
  try {
    const dataUrl = mapCv.toDataURL('image/jpeg', 0.86);
    window.OrdinalQuestBridge.uploadDrapedMapDataUrl(dataUrl);
  } catch (_) {}
}

function syncUrbanJungleZonesToNativeOpenXr(force = false) {
  if (!isNativeOpenXrHybrid || !window.OrdinalQuestBridge) return;
  try {
    if (typeof window.OrdinalQuestBridge.uploadUrbanBuildingsCsv === 'function') {
      window.OrdinalQuestBridge.uploadUrbanBuildingsCsv('', 0);
    }
    if (typeof window.OrdinalQuestBridge.setBuildingsVisible === 'function') {
      window.OrdinalQuestBridge.setBuildingsVisible(!!sandModel.showBuildings);
    }
    if (typeof window.OrdinalQuestBridge.uploadUrbanJungleZonesCsv !== 'function') return;

    const zones = typeof sandModel.getVisibleUrbanJungleZones === 'function'
      ? sandModel.getVisibleUrbanJungleZones()
      : (Array.isArray(sandModel.urbanJungleZones) ? sandModel.urbanJungleZones : []);
    if (!sandModel.showBuildings || !zones.length) {
      openXrActiveUrbanZoneBadgeItems = [];
      openXrLastUrbanZonesKey = 'empty';
      nativeOpenXrLastBadgeKey = '';
      window.OrdinalQuestBridge.uploadUrbanJungleZonesCsv('', 0);
      return;
    }

    const POSTURE_CODES = { MONITOR: 0, BYPASS: 1, ISOLATE: 2, CLEAR: 3, LEVEL: 4 };
    const sig = zones.map(z => `${z.zoneId}:${Math.round(z.integrityPct ?? 100)}:${z.posture || 'MONITOR'}:${Math.round(z.cx)}`).join('|');
    if (!force && sig === openXrLastUrbanZonesKey) return;
    openXrLastUrbanZonesKey = sig;

    const nums = [];
    const nextBadges = [];
    let zCnt = 0;
    for (let i = 0; i < zones.length && zCnt < 50; i++) {
      const z = zones[i];
      const poly = Array.isArray(z.polyWxWy) ? z.polyWxWy : [];
      if (poly.length < 3) continue;
      const pct = Math.max(0, Math.min(100, Math.round(Number(z.integrityPct ?? 100))));
      const posture = z.posture || 'MONITOR';
      const pCode = POSTURE_CODES[posture] || 0;
      const slotIdx = 172 + zCnt;

      nums.push(
        Number(z.cx || 0).toFixed(1),
        Number(z.cy || 0).toFixed(1),
        Number(z.tier || 2),
        Number(z.canopyHm || 28).toFixed(0),
        pct,
        pCode,
        slotIdx
      );
      for (let k = 0; k < 12; k++) {
        const pt = poly[k % poly.length];
        nums.push(Number(pt[0] || z.cx).toFixed(1), Number(pt[1] || z.cy).toFixed(1));
      }

      const tierGlyph = z.tier === 1 ? '🏙️' : (z.tier === 3 ? '🏭' : '🏘️');
      const baseHex = pct < 65 ? '#ef4444' : (z.tier === 1 ? '#fb923c' : (z.tier === 3 ? '#facc15' : '#f59e0b'));
      const posHex = { BYPASS: '#38bdf8', ISOLATE: '#c084fc', CLEAR: '#34d399', LEVEL: '#f87171' }[posture] || baseHex;
      const posTag = { BYPASS: '🚫BYP', ISOLATE: '🔒ISO', CLEAR: '🪖CLR', LEVEL: '💥LVL' }[posture] || '';
      const bdaTag = pct < 45 ? `💥${pct}% BREACH` : (pct < 85 ? `🔥${pct}% RUBBLE` : `🛡️${pct}%`);

      nextBadges.push({
        slot: slotIdx,
        placardKind: 'urban_zone',
        glyph: tierGlyph,
        colorHex: posHex,
        postureTag: posTag,
        callsign: String(z.name || 'URBAN JUNGLE').toUpperCase().slice(0, posTag ? 12 : 16),
        billet: `⛰️${z.canopyHm}m MASK · ${bdaTag}`,
      });
      zCnt++;
    }

    openXrActiveUrbanZoneBadgeItems = nextBadges;
    nativeOpenXrLastBadgeKey = '';
    window.OrdinalQuestBridge.uploadUrbanJungleZonesCsv(nums.join(','), zCnt);
  } catch (_) {}
}

function syncUrbanBuildingsToNativeOpenXr(scenario, _optWindow = null) {
  void scenario;
  syncUrbanJungleZonesToNativeOpenXr(true);
}

function syncBuildingsVisibleToNativeOpenXr(visible) {
  if (!isNativeOpenXrHybrid || !window.OrdinalQuestBridge || typeof window.OrdinalQuestBridge.setBuildingsVisible !== 'function') {
    return;
  }
  try {
    window.OrdinalQuestBridge.setBuildingsVisible(!!visible);
    syncUrbanJungleZonesToNativeOpenXr(true);
  } catch (_) {}
}

function syncBuildingBdaToNativeOpenXr(bdaList) {
  const arr = Array.isArray(bdaList) ? bdaList : [];
  const key = arr.map(s => `${s.bldg_idx}:${Math.round((s.integrity_pct ?? 100) / 3)}:${s.rubble_cleared ? 1 : 0}`).join('|');
  if (key === openXrLastBdaKey) return;
  openXrLastBdaKey = key;
  syncUrbanJungleZonesToNativeOpenXr(false);
  if (selectedS2UrbanZoneId && activeStage === 2) {
    const z = (sandModel.urbanJungleZones || []).find(x => x.zoneId === selectedS2UrbanZoneId);
    if (z) renderUrbanZoneInspectionCardUi(z);
    refreshS2UrbanBdaCountersUi();
  }
}

function syncInfrastructure3dToNativeOpenXr(scenario) {
  if (!isNativeOpenXrHybrid || !window.OrdinalQuestBridge || typeof window.OrdinalQuestBridge.uploadInfrastructure3dCsv !== 'function') {
    return;
  }
  try {
    const gb = scenario?.geo_bounds;
    const t = scenario?.terrain;
    if (!showInfraOverlay || !gb || !t || gb.max_lat_deg <= gb.min_lat_deg || gb.max_lon_deg <= gb.min_lon_deg) {
      openXrActiveInfraBadgeItems = [];
      nativeOpenXrLastBadgeKey = '';
      window.OrdinalQuestBridge.uploadInfrastructure3dCsv('', 0, '', 0, false);
      return;
    }
    const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
    const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);
    const lonSpan = gb.max_lon_deg - gb.min_lon_deg;
    const latSpan = gb.max_lat_deg - gb.min_lat_deg;

    // 1. Strategic & Tactical 3D Bridges (filtered by `infraAoScope`: Enemy AO + Cross-Border Crossings vs. All Zones)
    const bNums = [];
    let bCnt = 0;
    if (infraLayerFlags.bridges !== false && Array.isArray(infrastructureDataset?.bridges)) {
      const minLenM = spanW > 95000 ? 130 : 45;
      const candBridges = infrastructureDataset.bridges
        .filter(br => {
          const bLen = Number(br.length_m || 0);
          if (bLen < minLenM) return false;
          const hasLatLon01 = Number.isFinite(br.lat0) && Number.isFinite(br.lon0) && Number.isFinite(br.lat1) && Number.isFinite(br.lon1);
          const hasPts = Array.isArray(br.pts) && br.pts.length >= 2;
          if (!hasLatLon01 && !hasPts) return false;
          const midLat = Number.isFinite(br.lat) ? br.lat : ((br.pts[0][1] + br.pts[br.pts.length - 1][1]) * 0.5);
          const midLon = Number.isFinite(br.lon) ? br.lon : ((br.pts[0][0] + br.pts[br.pts.length - 1][0]) * 0.5);
          if (midLat < gb.min_lat_deg - 0.01 || midLat > gb.max_lat_deg + 0.01 ||
              midLon < gb.min_lon_deg - 0.01 || midLon > gb.max_lon_deg + 0.01) {
            return false;
          }
          const midWx = ((midLon - gb.min_lon_deg) / lonSpan) * spanW;
          const midWy = ((midLat - gb.min_lat_deg) / latSpan) * spanH;
          return sandModel.isWorldPointInEnemyOrContestedAo(midWx, midWy, midLat, midLon, bLen >= 150);
        })
        .sort((a, b) => Number(b.length_m || 0) - Number(a.length_m || 0))
        .slice(0, 180);

      for (let i = 0; i < candBridges.length; i++) {
        const br = candBridges[i];
        const lon0 = Number.isFinite(br.lon0) ? br.lon0 : br.pts[0][0];
        const lat0 = Number.isFinite(br.lat0) ? br.lat0 : br.pts[0][1];
        const lon1 = Number.isFinite(br.lon1) ? br.lon1 : br.pts[br.pts.length - 1][0];
        const lat1 = Number.isFinite(br.lat1) ? br.lat1 : br.pts[br.pts.length - 1][1];
        const wx0 = ((lon0 - gb.min_lon_deg) / lonSpan) * spanW;
        const wy0 = ((lat0 - gb.min_lat_deg) / latSpan) * spanH;
        const wx1 = ((lon1 - gb.min_lon_deg) / lonSpan) * spanW;
        const wy1 = ((lat1 - gb.min_lat_deg) / latSpan) * spanH;
        const lenM = Math.max(25, Number(br.length_m || Math.hypot(wx1 - wx0, wy1 - wy0)));
        const clsStr = String(br.cls || '').toLowerCase();
        const clsCode = clsStr === 'motorway' ? 1 : ((clsStr.includes('rail') || clsStr === 'transit') ? 2 : 0);
        bNums.push(wx0.toFixed(1), wy0.toFixed(1), wx1.toFixed(1), wy1.toFixed(1), lenM.toFixed(0), clsCode);
        bCnt++;
      }
    }

    // 2. Critical National Infrastructure (CNI) 3D Miniature Facilities + Floating Callout Placard Slots (112..171)
    const KIND_META = {
      power:    { code: 1, hex: '#facc15', glyph: '⚡', tag: 'POWER GRID' },
      water:    { code: 2, hex: '#38bdf8', glyph: '💧', tag: 'WATER ROE' },
      fuel:     { code: 3, hex: '#fb923c', glyph: '⛽', tag: 'POL / LNG' },
      airbase:  { code: 4, hex: '#60a5fa', glyph: '✈️', tag: 'AIRBASE' },
      port:     { code: 5, hex: '#2dd4bf', glyph: '⚓', tag: 'NAVAL/PORT' },
      rail_hub: { code: 6, hex: '#c084fc', glyph: '🚆', tag: 'RAIL HUB' },
      telecom:  { code: 7, hex: '#34d399', glyph: '📡', tag: 'SATCOM/FIBER' },
      hospital: { code: 8, hex: '#f87171', glyph: '🏥', tag: 'GENEVA ROE' },
    };
    const uNums = [];
    let uCnt = 0;
    const nextInfraBadges = [];
    const utils = Array.isArray(infrastructureDataset?.utilities) ? infrastructureDataset.utilities : [];
    for (let i = 0; i < utils.length && uCnt < 60; i++) {
      const u = utils[i];
      const isPowerFuel = (u.kind === 'power' || u.kind === 'fuel');
      if (isPowerFuel && infraLayerFlags.powerFuel === false) continue;
      if (!isPowerFuel && infraLayerFlags.waterAirPort === false) continue;
      if (u.lat < gb.min_lat_deg || u.lat > gb.max_lat_deg || u.lon < gb.min_lon_deg || u.lon > gb.max_lon_deg) continue;

      const wx = ((u.lon - gb.min_lon_deg) / lonSpan) * spanW;
      const wy = ((u.lat - gb.min_lat_deg) / latSpan) * spanH;
      const isCrossStraitPipe = String(u.id || '').includes('causeway');
      if (!sandModel.isWorldPointInEnemyOrContestedAo(wx, wy, u.lat, u.lon, isCrossStraitPipe)) continue;
      const meta = KIND_META[u.kind] || KIND_META.power;
      const slotIdx = 112 + uCnt;
      uNums.push(wx.toFixed(1), wy.toFixed(1), meta.code, u.protected ? 1 : 0, slotIdx);
      nextInfraBadges.push({
        slot: slotIdx,
        placardKind: 'cni_utility',
        glyph: meta.glyph,
        colorHex: meta.hex,
        callsign: String(u.name || 'CNI NODE').slice(0, 16),
        billet: `${String(u.capacity || meta.tag).slice(0, 11)} · ${u.protected ? '🛡️ROE' : meta.tag.slice(0, 6)}`,
      });
      uCnt++;
    }

    openXrActiveInfraBadgeItems = nextInfraBadges;
    nativeOpenXrLastBadgeKey = '';
    window.OrdinalQuestBridge.uploadInfrastructure3dCsv(bNums.join(','), bCnt, uNums.join(','), uCnt, true);
  } catch (_) {}
}

async function pollAndStreamOpenXrContinuousZoomWindow() {
  if (!isNativeOpenXrHybrid || !nativeOpenXr3dTableActive || openXrViewportBusy || !currentReq?.scenario?.geo_bounds) return;
  if (!window.OrdinalQuestBridge || typeof window.OrdinalQuestBridge.getViewportWindowCsv !== 'function') return;
  try {
    const csv = window.OrdinalQuestBridge.getViewportWindowCsv();
    if (!csv) return;
    const parts = csv.split(',').map(Number);
    if (parts.length < 5) return;
    const [zoomFactor, minWx, maxWx, minWy, maxWy] = parts;
    const gb = currentReq.scenario.geo_bounds;
    const t = currentReq.scenario.terrain;
    if (!t || gb.max_lat_deg <= gb.min_lat_deg) return;
    const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
    const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);

    const qMinX = Math.round(minWx / Math.max(10, (maxWx - minWx) * 0.04)) * Math.max(10, Math.round((maxWx - minWx) * 0.04));
    const qMinY = Math.round(minWy / Math.max(10, (maxWy - minWy) * 0.04)) * Math.max(10, Math.round((maxWy - minWy) * 0.04));
    const baseZ = Number(gb.map_tile_zoom || 12);
    const targetZ = Math.max(10, Math.min(18, baseZ + Math.round(Math.log2(Math.max(0.25, zoomFactor)))));
    const vpKey = `${currentReq.scenario.scenario_id}|${mapStyle}|${targetZ}|${qMinX}|${qMinY}|${Math.round(maxWx - minWx)}`;
    if (vpKey === openXrLastViewportKey) return;
    openXrLastViewportKey = vpKey;

    if (zoomFactor <= 1.04 && Math.abs(minWx) < spanW * 0.03 && Math.abs(maxWx - spanW) < spanW * 0.03) {
      // Back at 1.0x full AO overview — restore base scenario grid, full-AO top-4500 buildings & draped map
      if (typeof window.OrdinalQuestBridge.uploadViewportSubGridCsv === 'function') {
        window.OrdinalQuestBridge.uploadViewportSubGridCsv(0, 0, 0, 0, 0, 0, '');
      }
      if (openXrLastBldgViewportKey !== 'full') {
        openXrLastBldgViewportKey = 'full';
        syncUrbanBuildingsToNativeOpenXr(currentReq.scenario, null);
      }
      await refreshDrapedMap();
      return;
    }

    openXrViewportBusy = true;
    const bldgVpKey = `${qMinX}|${qMinY}|${Math.round(maxWx - minWx)}`;
    if (bldgVpKey !== openXrLastBldgViewportKey) {
      openXrLastBldgViewportKey = bldgVpKey;
      syncUrbanBuildingsToNativeOpenXr(currentReq.scenario, { minWx, maxWx, minWy, maxWy });
    }
    const subMinLon = gb.min_lon_deg + (minWx / spanW) * (gb.max_lon_deg - gb.min_lon_deg);
    const subMaxLon = gb.min_lon_deg + (maxWx / spanW) * (gb.max_lon_deg - gb.min_lon_deg);
    const subMinLat = gb.min_lat_deg + (minWy / spanH) * (gb.max_lat_deg - gb.min_lat_deg);
    const subMaxLat = gb.min_lat_deg + (maxWy / spanH) * (gb.max_lat_deg - gb.min_lat_deg);

    // 1. Resample 96x96 multi-resolution nested DEM grid for the active sand-table geographic window (<0.3ms!)
    if (typeof window.OrdinalQuestBridge.uploadViewportSubGridCsv === 'function') {
      const GW = 96, GH = 96;
      const elevCsv = [];
      for (let gy = 0; gy < GH; gy++) {
        const wy = minWy + (gy / (GH - 1)) * (maxWy - minWy);
        for (let gx = 0; gx < GW; gx++) {
          const wx = minWx + (gx / (GW - 1)) * (maxWx - minWx);
          const { elev, mob } = sandModel.sampleMultiResDemAtWorld(
            Math.max(0, Math.min(spanW, wx)),
            Math.max(0, Math.min(spanH, wy))
          );
          const effE = (mob <= 0.28 && elev <= 0.65) ? Math.min(-1.5, elev) : elev;
          elevCsv.push(effE.toFixed(1));
        }
      }
      window.OrdinalQuestBridge.uploadViewportSubGridCsv(GW, GH, minWx, maxWx, minWy, maxWy, elevCsv.join(','));
    }

    // 2. Render crisp z=10..16 slippy-tile viewport texture (+ vector roads/rail/bridges/CNI/buildings) for the active sand-table window
    const winCv = await renderGeoWindowTileCanvas({
      minLat: subMinLat,
      maxLat: subMaxLat,
      minLon: subMinLon,
      maxLon: subMaxLon,
      mapStyle,
      preferredZoom: targetZ,
      minZoom: 10,
      canvasWidth: 2048,
      urbanBuildings: sandModel.showBuildings ? sandModel.resolveActiveUrbanBuildings(currentReq.scenario) : null,
      infraOverlay: showInfraOverlay ? { dataset: infrastructureDataset, flags: infraLayerFlags } : null,
    });
    if (winCv) {
      syncDrapedMapToNativeOpenXr(winCv);
    }
  } catch (_) {
  } finally {
    openXrViewportBusy = false;
  }
}

function syncTerrainAndMapToNativeOpenXr(scenario, mapCv) {
  if (!isNativeOpenXrHybrid || !scenario?.terrain || !window.OrdinalQuestBridge) return;
  try {
    const t = scenario.terrain;
    if (typeof window.OrdinalQuestBridge.uploadTerrainGridCsv === 'function' && Array.isArray(t.elevation_m)) {
      const csv = t.elevation_m.map(v => Number(v || 0).toFixed(1)).join(',');
      window.OrdinalQuestBridge.uploadTerrainGridCsv(t.width, t.height, t.cell_size_meters, csv);
    }
  } catch (_) {}
  syncUrbanBuildingsToNativeOpenXr(scenario);
  syncInfrastructure3dToNativeOpenXr(scenario);
  syncDrapedMapToNativeOpenXr(mapCv);
}

function classifyOpenXrUnitArchetype(spec, branch) {
  const br = branch || classifyUnitBranch(spec);
  const name = String(spec?.callsign || '').toLowerCase();
  const sidc = String(spec?.sidc || '');
  if (br === 'SUBSURFACE') return 12;
  if (br === 'NAVAL') return 11;
  // High-Altitude Strategic Spy Drones (HALE ISR: RQ-4 Global Hawk, Triton, WZ-7, Strategic Spy UAVs — FL600 / 18km, Highest Tier!)
  if (/global hawk|triton|wz-7|rq-4|rq-170|rq-180|hale|spy|strat.*uav|strat.*isr|u-2/i.test(name)) return 15;
  const isUas = (br === 'DRONE_SWARM' || /drone|uav|uas|heron|hermes|fpv|loiter|skyblade|veloce|reaper|tb2|bayraktar|akinci|anka|harop|lancet|orlan/i.test(name));
  if (isUas) {
    const opAltM = Number(spec?.operating_alt_or_depth_m || 0);
    if (opAltM >= 11000 || /global hawk|triton|wz-7|rq-4|rq-170|rq-180|hale|spy|strat.*uav|strat.*isr|u-2/i.test(name)) {
      return 15; // HALE Strategic Spy Drone (FL550+ / 17 km)
    }
    if (opAltM >= 4000 || /heron|hermes|reaper|mq-9|mq-1|gray eagle|tb2|bayraktar|akinci|anka|wing loong|male|orlan/i.test(name)) {
      return 14; // Medium-Altitude Tactical MALE Recon/Strike Drone (FL180 / 5.2–6.2 km)
    }
    return 10; // Tactical Recon & Loitering UAV Swarm (Veloce-15 / Skyblade / Harop / Lancet — 2.0–2.4 km)
  }
  if (br === 'AEWC_AIR' || /aew|awacs|g550|sentry/i.test(name)) return 9;
  if (br === 'FIXED_AIR') return 8;
  if (br === 'ROTARY_AIR') return 7;
  if (br === 'AIR_DEFENSE' || /sam|spyder|aster|patriot|shorad|ad |buk|s-300|s-400/i.test(name)) return 6;
  if (br === 'ROCKET_ARTY' || /himars|mlrs|astros|rocket/i.test(name)) return 5;
  if (br === 'MORTAR_ARTY' || /primus|howitzer|arty|artillery|mortar|155mm|m109/i.test(name)) return 4;
  if (br === 'ENGINEER' || sidc.includes('1407') || /sapper|engr|engineer|breach|avlb|aev/i.test(name)) return 16;
  if (br === 'SUSTAINMENT' || /supply|css|convoy|farp|lrp|log|hq|command/i.test(name)) return 13;
  // Check Recon Scouts & Dismounted/Guards/ATGM Infantry BEFORE Mechanized IFVs so foot soldiers & scouts always render as 3D soldiers!
  if (/recce|recon|lrrp|scout|sniper|sf |commando|cdo|ranger/i.test(name) || sidc.includes('1105')) return 1;
  if (br === 'ARMOR') return 2;
  if (br === 'INFANTRY') return 0; // Pure 3D Soldier Rifleman Squad
  if (br === 'MECH_INF') return 3; // Combined IFV/ICV Carrier + Flanking Dismounted Riflemen!
  return 0; // 3-Soldier Infantry Fireteam
}

// Doctrinal 6-Band + OSINT Operating-Altitude Physical Table Height (meters above the 1.38m 3D Holographic Sand-Table terrain)
function resolveOpenXrTableAltitudeLiftM(arch, spec) {
  const isAirArch = (arch >= 7 && arch <= 10) || arch === 14 || arch === 15;
  if (!isAirArch) return 0.0;
  const opAltM = Number(spec?.operating_alt_or_depth_m || 0);
  if (arch === 15) return 0.305; // Band 6 (Highest): HALE Strategic Spy Drone (17.5 km / FL575 -> 30.5 cm)
  if (arch === 9)  return 0.270; // Band 5: AEW&C Airborne Radar Orbit (11.8 km / FL390 -> 27.0 cm)
  if (arch === 8)  return opAltM > 15 ? Math.max(0.215, Math.min(0.255, Math.sqrt(opAltM / 15000) * 0.245)) : 0.232; // Band 4: Fighter / Strike CAP (9–12 km -> 23.2 cm)
  if (arch === 14) return opAltM > 15 ? Math.max(0.168, Math.min(0.198, 0.145 + (opAltM / 16000) * 0.055)) : 0.180; // Band 3: MALE Tactical Recon/Strike UAV (5.2–6.2 km -> 18.0 cm)
  if (arch === 10) return opAltM > 15 ? Math.max(0.128, Math.min(0.152, 0.118 + (opAltM / 12000) * 0.042)) : 0.136; // Band 2: Tactical Recon/Loitering UAV Swarm (1.8–2.4 km -> 13.6 cm, cleanly above NOE helos & ground units!)
  if (arch === 7)  return 0.092; // Band 1 (Lowest Air): Rotary-Wing Attack/Assault Helo (50–250 m NOE -> 9.2 cm)
  return 0.0;
}

function resolveOpenXrEchelonMeta(spec) {
  const sidc = String(spec?.sidc || '');
  const code = sidc.slice(8, 10);
  const name = String(spec?.callsign || '');
  if (code === '21' || /\b(corps|army|jtf|fleet)\b/i.test(name)) return { amp: 'XXX', short: 'JTF', tier: 4 };
  if (code === '19' || code === '20' || /\b(div|division)\b/i.test(name)) return { amp: 'XX', short: 'DIV', tier: 4 };
  if (code === '18' || /\b(bde|brigade|wing|flotilla)\b/i.test(name)) return { amp: 'X', short: 'BDE', tier: 4 };
  if (code === '17' || /\b(regt|regiment|grp|group)\b/i.test(name)) return { amp: 'III', short: 'REGT', tier: 3 };
  if (code === '16' || /\b(bn|battalion|sqn|squadron|sar|sir|gds|cdo)\b/i.test(name)) return { amp: 'II', short: 'BN', tier: 3 };
  if (code === '14' || /\b(coy|company|bty|battery|troop|flt|flight)\b/i.test(name)) return { amp: 'I', short: 'COY', tier: 2 };
  if (code === '13' || /\b(plt|platoon|sec|patrol|team|det)\b/i.test(name)) return { amp: '•••', short: 'PLT', tier: 1 };
  const initStr = Number(spec?.original_initial_strength || spec?.initial_strength || 60);
  if (initStr >= 850) return { amp: 'X', short: 'BDE', tier: 4 };
  if (initStr >= 300) return { amp: 'II', short: 'BN', tier: 3 };
  if (initStr >= 95) return { amp: 'I', short: 'COY', tier: 2 };
  return { amp: '•••', short: 'PLT', tier: 1 };
}

function resolveOpenXrReconAndCombatStatus(info, arch) {
  const spec = info.spec;
  const pose = info.pose;
  const myFaction = getPlayerFaction();
  if (info.isGhost) {
    const hasSeen = liveLastKnownEnemyXY.has(spec.unit_id);
    return hasSeen
      ? { text: '❓ LAST KNW', bg: 'rgba(124,45,18,0.92)', border: '#fb923c', fg: '#ffedd5' }
      : { text: '❓ S2 EST', bg: 'rgba(113,63,18,0.92)', border: '#facc15', fg: '#fef9c3' };
  }
  const sup = Number(pose?.suppression || 0);
  if (spec.faction !== myFaction) {
    if (sup >= 2) return { text: '🚨 BROKEN', bg: 'rgba(127,29,29,0.94)', border: '#f87171', fg: '#fee2e2' };
    if (sup >= 1) return { text: '⚠️ PINNED', bg: 'rgba(124,45,18,0.94)', border: '#fb923c', fg: '#ffedd5' };
    return { text: '👁️ SPOTTED', bg: 'rgba(136,19,55,0.92)', border: '#fb7185', fg: '#ffe4e6' };
  }
  const airSortieSt = Number(pose?.air_sortie_state || 0);
  if (airSortieSt === 2) {
    return { text: '🔧 REFUEL/ARM', bg: 'rgba(6,95,70,0.95)', border: '#34d399', fg: '#ecfdf5' };
  }
  if (airSortieSt === 1) {
    return { text: '⛽ RTB BINGO', bg: 'rgba(146,64,14,0.96)', border: '#facc15', fg: '#fef08a' };
  }
  if (airSortieSt === 3) {
    return { text: '⚠️ RTB WINCH', bg: 'rgba(153,27,27,0.96)', border: '#fb923c', fg: '#ffedd5' };
  }
  const curAmmo = Number(pose?.ammo ?? spec.ammo_stock ?? 100);
  const curFuel = Number(pose?.fuel ?? spec.fuel_stock ?? 100);
  if (curAmmo <= 0.6 && ((spec.salvo_size || 0) > 0 || (spec.direct_fire_lethality || 0) > 0.02)) {
    return { text: '⚠️ WINCHESTER', bg: 'rgba(127,29,29,0.95)', border: '#f87171', fg: '#fee2e2' };
  }
  if (curFuel <= 1.0) return { text: '⛽ NO FUEL', bg: 'rgba(124,45,18,0.95)', border: '#fb923c', fg: '#ffedd5' };
  if (sup >= 2) return { text: '🚨 BROKEN', bg: 'rgba(127,29,29,0.94)', border: '#f87171', fg: '#fee2e2' };
  if (sup >= 1) return { text: '⚠️ PINNED', bg: 'rgba(113,63,18,0.94)', border: '#facc15', fg: '#fef9c3' };
  const activeTid = String(pose?.active_task_id || '');
  const opAltM = Number(spec?.operating_alt_or_depth_m || 0);
  const altTag = opAltM >= 1000 ? `${(opAltM / 1000).toFixed(1)}KM` : (opAltM > 15 ? `${Math.round(opAltM)}M` : '');
  if (arch === 15) return { text: `🔭 HALE·${altTag || '17.5KM'}`, bg: 'rgba(6,78,59,0.95)', border: '#34d399', fg: '#ecfdf5' };
  if (arch === 9)  return { text: `📡 AEW·${altTag || '11.8KM'}`, bg: 'rgba(12,74,110,0.95)', border: '#38bdf8', fg: '#e0f2fe' };
  if (arch === 8)  return { text: `✈️ CAP·${altTag || '9.2KM'}`, bg: 'rgba(12,74,110,0.94)', border: '#38bdf8', fg: '#e0f2fe' };
  if (arch === 14) return { text: `🔭 ISR·${altTag || '6.2KM'}`,  bg: 'rgba(6,78,59,0.94)', border: '#34d399', fg: '#d1fae5' };
  if (arch === 7)  return { text: `🚁 NOE·${altTag || '50M'}`, bg: 'rgba(15,23,42,0.94)', border: '#38bdf8', fg: '#bae6fd' };
  if (arch === 10) return { text: `🛸 UAV·${altTag || '2.2KM'}`, bg: 'rgba(15,23,42,0.94)', border: '#2dd4bf', fg: '#ccfbf1' };
  if (arch === 1 || activeTid.includes('recce')) {
    return { text: '🔭 RECCE', bg: 'rgba(6,78,59,0.94)', border: '#34d399', fg: '#d1fae5' };
  }
  if (activeTid.includes('live_rest_')) {
    return { text: '⚡ RESTING', bg: 'rgba(30,58,138,0.92)', border: '#60a5fa', fg: '#dbeafe' };
  }
  const entPct = Number(pose?.entrench_pct || 0);
  if (entPct >= 8) {
    return { text: `⛏️ DIG ${Math.round(entPct / 10) * 10}%`, bg: 'rgba(30,41,59,0.94)', border: '#94a3b8', fg: '#f1f5f9' };
  }
  if (info.isMoving) {
    return { text: '⏩ MOVING', bg: 'rgba(12,74,110,0.92)', border: '#38bdf8', fg: '#e0f2fe' };
  }
  return { text: '🛡️ IN POS', bg: 'rgba(15,23,42,0.92)', border: '#38bdf8', fg: '#bae6fd' };
}

function resolveCoalitionSeatVisual(seatId, idxFallback = 0) {
  const low = String(seatId || '').toLowerCase();
  for (let i = 0; i < COALITION_SEAT_PALETTE.length; i++) {
    if (low.includes(COALITION_SEAT_PALETTE[i].match)) {
      return COALITION_SEAT_PALETTE[i];
    }
  }
  return COALITION_SEAT_PALETTE[idxFallback % COALITION_SEAT_PALETTE.length];
}

function resolveUnitOwnerSeatInfo(spec) {
  if (!spec || (!mpRoomState && appActiveMode !== 'multiplayer')) return null;
  const myFaction = typeof getPlayerFaction === 'function' ? getPlayerFaction() : 0;
  if (fowRole !== 'god' && spec.faction !== myFaction) return null; // Never show enemy seat ownership!
  const seats = mpRoomState?.seats || currentReq?.plan?.command_seats || [];
  if (!Array.isArray(seats) || !seats.length) return null;

  // Prefer the most specific (lowest-echelon) seat directly controlling this unit
  const matching = seats.filter(s =>
    s.faction === spec.faction &&
    Array.isArray(s.controlled_unit_ids) &&
    s.controlled_unit_ids.includes(spec.unit_id)
  );
  if (!matching.length) return null;
  matching.sort((a, b) => (a.controlled_unit_ids?.length || 99) - (b.controlled_unit_ids?.length || 99));
  const ownerSeat = matching[0];
  const vis = resolveCoalitionSeatVisual(ownerSeat.seat_id);
  const mySeat = mpActiveSeatId ? seats.find(s => s.seat_id === mpActiveSeatId) : null;
  const myVis = mySeat ? resolveCoalitionSeatVisual(mySeat.seat_id) : null;
  const isMine = !!(mpActiveSeatId && ownerSeat.seat_id === mpActiveSeatId);
  const rawPlayer = String(ownerSeat.player_name || '').trim();
  const shortOwner = isMine
    ? 'YOU'
    : (ownerSeat.is_human_occupied && rawPlayer
      ? rawPlayer.toUpperCase().slice(0, 8)
      : vis.shortBillet);
  // Higher commanders in the chain of command can task subordinate seats; peers cannot overwrite another human teammate's unit
  const canCommand = isMine || !ownerSeat.is_human_occupied || !!(myVis && myVis.rank > vis.rank);
  return {
    seatId: ownerSeat.seat_id,
    shortOwner,
    pipText: isMine ? '★ YOU' : `● ${shortOwner}`,
    hex: isMine ? '#34d399' : vis.hex,
    rgb: isMine ? [0.20, 0.83, 0.60] : vis.rgb,
    isMine,
    isHumanTeammate: !!ownerSeat.is_human_occupied && !isMine,
    canCommand,
  };
}

function drawTeammateCrestPlacard2d(ctx, ox, oy, cellW, cellH, item) {
  ctx.save();
  const x0 = ox + 4, y0 = oy + 10, w = cellW - 8, h = cellH - 20, r = 14;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x0, y0, w, h, r) : ctx.rect(x0, y0, w, h);
  ctx.fillStyle = 'rgba(7, 13, 26, 0.94)';
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = item.colorHex || '#38bdf8';
  ctx.stroke();

  // Left coalition color bar
  ctx.fillStyle = item.colorHex || '#38bdf8';
  ctx.fillRect(x0 + 6, y0 + 10, 5, h - 20);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '900 13.5px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#f8fafc';
  const devIcon = item.deviceKind === 'vr_openxr' ? '🥽' : (item.deviceKind === 'bot_ally' ? '🎖️' : '🖥️');
  ctx.fillText(`${devIcon} ${String(item.callsign || 'ALLY').slice(0, 13)}`, x0 + 17, y0 + 24);

  // Echelon & Status Pill
  ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
  ctx.strokeStyle = item.colorHex || '#38bdf8';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x0 + 17, y0 + 40, w - 26, 24, 6) : ctx.rect(x0 + 17, y0 + 40, w - 26, 24);
  ctx.fill();
  ctx.stroke();

  ctx.font = '900 11px ui-monospace, Menlo, monospace';
  ctx.fillStyle = item.colorHex || '#bae6fd';
  ctx.fillText(String(item.billet || 'ALLIED TOC').slice(0, 18), x0 + 23, y0 + 52.5);
  ctx.restore();
}

function drawTacticalCalloutPlacard2d(ctx, ox, oy, cellW, cellH, item) {
  ctx.save();
  const x0 = ox + 4, y0 = oy + 12, w = cellW - 8, h = cellH - 24, r = 12;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x0, y0, w, h, r) : ctx.rect(x0, y0, w, h);
  ctx.fillStyle = 'rgba(9, 15, 28, 0.95)';
  ctx.fill();
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = item.colorHex || '#facc15';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 11.5px ui-monospace, Menlo, monospace';
  ctx.fillStyle = item.colorHex || '#fef08a';
  ctx.fillText(String(item.header || '📍 ALLIED PING').slice(0, 19), ox + cellW * 0.5, y0 + 22);

  ctx.font = '900 13px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(item.title || 'WATCH SECTOR').slice(0, 17), ox + cellW * 0.5, y0 + 48);
  ctx.restore();
}

function drawCniUtilityPlacard2d(ctx, ox, oy, cellW, cellH, item) {
  ctx.save();
  const x0 = ox + 5, y0 = oy + 12, w = cellW - 10, h = cellH - 24, r = 11;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x0, y0, w, h, r) : ctx.rect(x0, y0, w, h);
  ctx.fillStyle = 'rgba(7, 14, 28, 0.94)';
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = item.colorHex || '#facc15';
  ctx.stroke();

  ctx.fillStyle = item.colorHex || '#facc15';
  ctx.fillRect(x0 + 5, y0 + 8, 4.5, h - 16);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '900 13px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(`${item.glyph || '⚡'} ${String(item.callsign || 'CNI NODE').slice(0, 15)}`, x0 + 14, y0 + 23);

  ctx.font = '900 10.5px ui-monospace, Menlo, monospace';
  ctx.fillStyle = item.colorHex || '#fde68a';
  ctx.fillText(String(item.billet || 'STRATEGIC CNI').slice(0, 20), x0 + 15, y0 + 48);
  ctx.restore();
}

function drawUrbanZonePlacard2d(ctx, ox, oy, cellW, cellH, item) {
  ctx.save();
  const x0 = ox + 4, y0 = oy + 10, w = cellW - 8, h = cellH - 20, r = 12;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x0, y0, w, h, r) : ctx.rect(x0, y0, w, h);
  ctx.fillStyle = 'rgba(8, 14, 26, 0.94)';
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = item.colorHex || '#f97316';
  ctx.stroke();

  ctx.fillStyle = item.colorHex || '#f97316';
  ctx.fillRect(x0 + 5, y0 + 9, 4.5, h - 18);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '900 12.6px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(`${item.glyph || '🏙️'} ${String(item.callsign || 'URBAN JUNGLE')}`, x0 + 13, y0 + 22);

  if (item.postureTag) {
    ctx.textAlign = 'right';
    ctx.font = '900 10.5px ui-monospace, Menlo, monospace';
    ctx.fillStyle = item.colorHex || '#38bdf8';
    ctx.fillText(item.postureTag, x0 + w - 8, y0 + 22);
    ctx.textAlign = 'left';
  }

  ctx.font = '900 10.4px ui-monospace, Menlo, monospace';
  ctx.fillStyle = '#fde68a';
  ctx.fillText(String(item.billet || 'DENSE URBAN BUA').slice(0, 21), x0 + 14, y0 + 49);
  ctx.restore();
}

function drawNatoPlacardCell2d(ctx, ox, oy, cellW, cellH, item) {
  if (item.placardKind === 'crest') {
    drawTeammateCrestPlacard2d(ctx, ox, oy, cellW, cellH, item);
    return;
  }
  if (item.placardKind === 'callout') {
    drawTacticalCalloutPlacard2d(ctx, ox, oy, cellW, cellH, item);
    return;
  }
  if (item.placardKind === 'cni_utility') {
    drawCniUtilityPlacard2d(ctx, ox, oy, cellW, cellH, item);
    return;
  }
  if (item.placardKind === 'urban_zone') {
    drawUrbanZonePlacard2d(ctx, ox, oy, cellW, cellH, item);
    return;
  }
  const { spec, arch, ech, status, hpRatio, stamRatio, isSel, isGhost, ownerInfo } = item;
  const isBlue = spec.faction === 0;
  ctx.save();

  // Outer rounded tactical glass placard
  const r = 10;
  const x0 = ox + 3, y0 = oy + 5, w = cellW - 6, h = cellH - 10;
  ctx.beginPath();
  ctx.moveTo(x0 + r, y0);
  ctx.lineTo(x0 + w - r, y0);
  ctx.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
  ctx.lineTo(x0 + w, y0 + h - r);
  ctx.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
  ctx.lineTo(x0 + r, y0 + h);
  ctx.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
  ctx.lineTo(x0, y0 + r);
  ctx.quadraticCurveTo(x0, y0, x0 + r, y0);
  ctx.closePath();
  ctx.fillStyle = 'rgba(7, 13, 24, 0.90)';
  ctx.fill();
  ctx.lineWidth = isSel ? 3.0 : 1.8;
  if (isGhost) ctx.setLineDash([5, 3]);
  ctx.strokeStyle = isSel ? '#facc15' : (ownerInfo ? ownerInfo.hex : (isGhost ? '#fbbf24' : (isBlue ? '#38bdf8' : '#f87171')));
  ctx.stroke();
  ctx.setLineDash([]);

  if (ownerInfo && !isGhost) {
    ctx.fillStyle = ownerInfo.hex;
    ctx.fillRect(x0 + 2, y0 + 8, 3.5, h - 16);
  }

  // 1. Left Column: Authentic MIL-STD-2525D / NATO APP-6D Frame + Echelon Size Amplifier
  const cx = ox + 39;
  const cy = oy + 55;
  ctx.font = '900 13px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isSel ? '#fef08a' : '#f8fafc';
  ctx.fillText(ech.amp, cx, oy + 20);

  const isAir = (arch >= 7 && arch <= 10) || arch === 14 || arch === 15;
  const isSub = arch === 12;
  const fillCol = isGhost
    ? 'rgba(245, 158, 11, 0.28)'
    : (isBlue ? 'rgba(125, 211, 252, 0.94)' : 'rgba(252, 165, 165, 0.94)');
  const frameStroke = isGhost ? '#fbbf24' : '#090f1a';

  ctx.beginPath();
  if (isSub) {
    ctx.moveTo(cx - 19, cy - 12);
    ctx.lineTo(cx - 19, cy + 4);
    ctx.arc(cx, cy + 2, 19, Math.PI, 0, true);
    ctx.lineTo(cx + 19, cy - 12);
  } else if (isAir) {
    ctx.moveTo(cx - 19, cy + 13);
    ctx.lineTo(cx - 19, cy - 2);
    ctx.arc(cx, cy - 1, 19, Math.PI, 0, false);
    ctx.lineTo(cx + 19, cy + 13);
  } else if (isBlue) {
    ctx.rect(cx - 21, cy - 14, 42, 28);
  } else {
    ctx.moveTo(cx, cy - 19);
    ctx.lineTo(cx + 20, cy);
    ctx.lineTo(cx, cy + 19);
    ctx.lineTo(cx - 20, cy);
    ctx.closePath();
  }
  ctx.fillStyle = fillCol;
  ctx.fill();
  if (isGhost) ctx.setLineDash([4, 3]);
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = frameStroke;
  ctx.stroke();
  ctx.setLineDash([]);

  // NATO Branch Icon inside Frame
  ctx.strokeStyle = isGhost ? '#fef08a' : '#090f1a';
  ctx.fillStyle = isGhost ? '#fef08a' : '#090f1a';
  ctx.lineWidth = 2.3;
  if (isGhost) {
    ctx.font = '900 18px system-ui, sans-serif';
    ctx.fillText('?', cx, cy + 1);
  } else if (arch === 2 || arch === 3) {
    // NATO Armor Track Stadium Oval (+ X if Mechanized IFV!)
    ctx.beginPath();
    ctx.arc(cx - 7, cy, 6.5, Math.PI * 0.5, Math.PI * 1.5);
    ctx.arc(cx + 7, cy, 6.5, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.closePath();
    ctx.stroke();
    if (arch === 3) {
      ctx.beginPath();
      ctx.moveTo(cx - 14, cy - 9); ctx.lineTo(cx + 14, cy + 9);
      ctx.moveTo(cx + 14, cy - 9); ctx.lineTo(cx - 14, cy + 9);
      ctx.stroke();
    }
  } else if (arch === 0) {
    // NATO Infantry Crossed Bandoliers
    const dx = isBlue ? 20 : 13, dy = isBlue ? 13 : 12;
    ctx.beginPath();
    ctx.moveTo(cx - dx, cy - dy); ctx.lineTo(cx + dx, cy + dy);
    ctx.moveTo(cx + dx, cy - dy); ctx.lineTo(cx - dx, cy + dy);
    ctx.stroke();
  } else if (arch === 1) {
    // NATO Reconnaissance Diagonal Slash
    const dx = isBlue ? 20 : 13, dy = isBlue ? 13 : 12;
    ctx.beginPath();
    ctx.moveTo(cx - dx, cy + dy); ctx.lineTo(cx + dx, cy - dy);
    ctx.stroke();
  } else if (arch === 4 || arch === 5) {
    // NATO Artillery Solid Circle (+ Twin Rocket Chevrons for HIMARS/MLRS!)
    ctx.beginPath();
    ctx.arc(cx, cy + (arch === 5 ? 3 : 0), 5.2, 0, Math.PI * 2);
    ctx.fill();
    if (arch === 5) {
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy - 4); ctx.lineTo(cx, cy - 10); ctx.lineTo(cx + 7, cy - 4);
      ctx.moveTo(cx - 5, cy - 0.5); ctx.lineTo(cx, cy - 5.5); ctx.lineTo(cx + 5, cy - 0.5);
      ctx.stroke();
    }
  } else if (arch === 6) {
    // NATO Air Defense Dome + Missile
    ctx.beginPath();
    ctx.arc(cx, cy + 11, 14, Math.PI, 0, false);
    ctx.moveTo(cx, cy + 8); ctx.lineTo(cx, cy - 7);
    ctx.stroke();
  } else if (arch === 7 || arch === 8 || arch === 9) {
    // NATO Rotary / Fixed-Wing Bowtie
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy - 6); ctx.lineTo(cx + 12, cy + 6);
    ctx.lineTo(cx + 12, cy - 6); ctx.lineTo(cx - 12, cy + 6);
    ctx.closePath();
    if (arch === 7) ctx.fill(); else ctx.stroke();
  } else if (arch === 10 || arch === 14 || arch === 15) {
    // NATO UAV Gull-Wing Chevron (+ ISR sensor dot for MALE/HALE Recon & Spy Drones)
    ctx.beginPath();
    ctx.moveTo(cx - 13, cy - 3); ctx.lineTo(cx, cy + 5); ctx.lineTo(cx + 13, cy - 3);
    ctx.stroke();
    if (arch === 14 || arch === 15) {
      ctx.beginPath();
      ctx.arc(cx, cy - 5, arch === 15 ? 3.2 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (arch === 11 || arch === 12) {
    // NATO Naval Anchor / Sub Trident
    ctx.beginPath();
    ctx.moveTo(cx, cy - 9); ctx.lineTo(cx, cy + 8);
    ctx.moveTo(cx - 7, cy - 4); ctx.lineTo(cx + 7, cy - 4);
    ctx.arc(cx, cy + 2, 8, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
  } else if (arch === 16) {
    // NATO Combat Engineer Bridge Symbol (∏)
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy + 5); ctx.lineTo(cx - 12, cy - 4);
    ctx.lineTo(cx + 12, cy - 4); ctx.lineTo(cx + 12, cy + 5);
    ctx.moveTo(cx, cy - 4); ctx.lineTo(cx, cy + 5);
    ctx.stroke();
  } else {
    // NATO Combat Service Support (CSS) Base Band + CSS Label (never a medical cross!)
    ctx.beginPath();
    ctx.moveTo(cx - 18, cy + 8); ctx.lineTo(cx + 18, cy + 8);
    ctx.stroke();
    ctx.font = '900 9.5px system-ui, -apple-system, sans-serif';
    ctx.fillText('CSS', cx, cy - 1);
  }

  // 2. Right Column: Echelon + Short Callsign (+ Teammate Ownership Pip in Co-Op/MP), Recon/Combat Status Pill & Standardized 4-Color LACE Report Cells!
  const rx = ox + 71;
  const rw = cellW - 79;
  const cleanName = String(compactUnitCallsign(spec) || spec.callsign || 'UNIT').slice(0, ownerInfo ? 6 : 9);
  ctx.textAlign = 'left';
  ctx.font = '800 11.5px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(`${ech.short}·${cleanName}`, rx, oy + 20);

  if (ownerInfo && !isGhost) {
    const pipTxt = ownerInfo.pipText.slice(0, 8);
    ctx.font = '900 9.2px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = ownerInfo.hex;
    ctx.fillText(pipTxt, rx + rw, oy + 20);
    ctx.textAlign = 'left';
  }

  // Explicit Recon / Combat Status Pill (🔭 RECCE | 👁️ SPOTTED | ❓ S2 EST | ❓ LAST KNW | ⛏️ DIG | ⚠️ PINNED)
  const py = oy + 30, ph = 21;
  ctx.fillStyle = status.bg;
  ctx.strokeStyle = status.border;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(rx, py, rw, ph, 5) : ctx.rect(rx, py, rw, ph);
  ctx.fill();
  ctx.stroke();

  ctx.font = '900 10.6px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = status.fg;
  ctx.fillText(status.text, rx + 5, py + ph * 0.5 + 0.5);

  // Standardized Military LACE Report Color Cells (GREEN >=80%, AMBER 60-79%, RED 40-59%, BLACK <40% / Winchester)
  const lace = item.lace || computeUnitLaceReport({ spec, healthRatio: hpRatio, staminaRatio: stamRatio });
  const laceY = oy + 58;
  const cellBoxW = 17.5;
  const cellBoxH = 16.5;
  const cellGap = 3.0;
  const pillars = [
    ['L', lace.L],
    ['A', lace.A],
    ['C', lace.C],
    ['E', lace.E],
  ];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  pillars.forEach(([ch, tier], pi) => {
    const bx = rx + pi * (cellBoxW + cellGap);
    ctx.fillStyle = isGhost ? 'rgba(30, 41, 59, 0.88)' : tier.bg;
    ctx.strokeStyle = isGhost ? '#f59e0b' : tier.border;
    ctx.lineWidth = (!isGhost && tier.code === 'BLK') ? 1.6 : 1.1;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(bx, laceY, cellBoxW, cellBoxH, 3.5) : ctx.rect(bx, laceY, cellBoxW, cellBoxH);
    ctx.fill();
    ctx.stroke();

    ctx.font = '900 10px ui-monospace, Menlo, monospace';
    ctx.fillStyle = isGhost ? '#fde68a' : tier.fg;
    ctx.fillText(isGhost ? '?' : ch, bx + cellBoxW * 0.5, laceY + cellBoxH * 0.5 + 0.5);
  });

  const hpClamped = isGhost ? 1.0 : Math.max(0.0, Math.min(1.0, hpRatio));
  ctx.font = '900 10px ui-monospace, Menlo, monospace';
  ctx.fillStyle = isGhost ? '#fde68a' : (lace.C.code === 'AMB' ? '#fef08a' : (lace.C.code === 'GRN' ? '#86efac' : '#fecdd3'));
  ctx.textAlign = 'right';
  ctx.fillText(isGhost ? '??%' : `${Math.round(hpClamped * 100)}%`, rx + rw, laceY + cellBoxH * 0.5 + 0.5);

  ctx.restore();
}

function maybeSyncUnitBadgeAtlasToNativeOpenXr(badgeItems, nowMs) {
  if (!isNativeOpenXrHybrid || !window.OrdinalQuestBridge || typeof window.OrdinalQuestBridge.uploadUnitBadgeAtlasDataUrl !== 'function') {
    return;
  }
  if (!badgeItems.length) return;
  const sig = badgeItems
    .map(b => b.placardKind
      ? `${b.slot}:${b.placardKind}:${b.callsign || b.header || ''}:${b.billet || b.title || ''}:${b.colorHex || ''}`
      : `${b.slot}:${b.arch}:${b.ech.amp}:${b.status.text}:${b.lace?.key || ''}:${b.isSel}:${b.isGhost}:${b.ownerInfo?.pipText || ''}`)
    .join('|');
  if (sig === nativeOpenXrLastBadgeKey) return;
  if (nativeOpenXrLastBadgeKey !== '' && nowMs - nativeOpenXrLastBadgeSyncMs < 380) return;

  nativeOpenXrLastBadgeKey = sig;
  nativeOpenXrLastBadgeSyncMs = nowMs;

  const cols = 8;
  const maxSlot = badgeItems.reduce((m, b) => Math.max(m, b.slot), 0);
  const rows = Math.max(4, Math.min(28, Math.ceil((maxSlot + 1) / cols)));
  const cellW = 192;
  const cellH = 96;
  const needW = cols * cellW;
  const needH = rows * cellH;

  if (!nativeOpenXrBadgeCanvas) {
    nativeOpenXrBadgeCanvas = document.createElement('canvas');
  }
  if (nativeOpenXrBadgeCanvas.width !== needW || nativeOpenXrBadgeCanvas.height !== needH) {
    nativeOpenXrBadgeCanvas.width = needW;
    nativeOpenXrBadgeCanvas.height = needH;
  }
  const ctx = nativeOpenXrBadgeCanvas.getContext('2d');
  ctx.clearRect(0, 0, needW, needH);

  badgeItems.forEach((item) => {
    if (item.slot < 0 || item.slot >= cols * rows) return;
    const c = item.slot % cols;
    const r = Math.floor(item.slot / cols);
    drawNatoPlacardCell2d(ctx, c * cellW, r * cellH, cellW, cellH, item);
  });

  try {
    const dataUrl = nativeOpenXrBadgeCanvas.toDataURL('image/png');
    window.OrdinalQuestBridge.uploadUnitBadgeAtlasDataUrl(dataUrl, cols, rows);
  } catch (_) {}
}

function syncLiveEntitiesToNativeOpenXr(visUnits) {
  if (!isNativeOpenXrHybrid || !window.OrdinalQuestBridge) return;
  const nowMs = performance.now();
  const blocking = syncNativeOpenXrViewFlagsNow(false);
  if (!nativeOpenXr3dTableActive || blocking) return;
  if (nowMs - nativeOpenXrLastEntitySyncMs < 55) return;
  nativeOpenXrLastEntitySyncMs = nowMs;

  if (typeof window.OrdinalQuestBridge.syncFrameEntitiesPacked !== 'function' || !currentReq?.scenario) return;

  const ter = currentReq.scenario.terrain || { width: 64, height: 64, cell_size_meters: 100 };
  const mapDiagM = Math.hypot((ter.width - 1) * ter.cell_size_meters, (ter.height - 1) * ter.cell_size_meters);
  const simTimeSec = Number(liveCurrTickFrame?.sim_time_sec ?? 0);

  const uNums = [];
  let unitCount = 0;
  const activeBlue = [];
  const activeRed = [];
  const badgeItems = [];

  (visUnits || []).forEach((info, idx) => {
    if (!info || !info.spec) return;
    const spec = info.spec;
    const pose = info.pose;
    const wx = Number(info.wx ?? spec.pos_x_m ?? 0);
    const wy = Number(info.wy ?? spec.pos_y_m ?? 0);
    const arch = classifyOpenXrUnitArchetype(spec, info.branch);
    const ech = resolveOpenXrEchelonMeta(spec);
    const baseLiftM = resolveOpenXrTableAltitudeLiftM(arch, spec);
    const airSt = Number(info.airSt ?? pose?.air_sortie_state ?? 0);
    const isAirArch = (arch >= 7 && arch <= 10) || arch === 14 || arch === 15;
    let liftM = 0.0;
    if (isAirArch) {
      if (airSt === 2) {
        liftM = 0.0;
      } else if (typeof info.airLiftM === 'number' && info.airLiftM > 0) {
        liftM = info.airLiftM;
      } else {
        const hasHome = pose && (Number(pose.air_home_x_m || 0) > 0.1 || Number(pose.air_home_y_m || 0) > 0.1);
        const homeX = hasHome ? Number(pose.air_home_x_m) : Number(spec.pos_x_m || wx);
        const homeY = hasHome ? Number(pose.air_home_y_m) : Number(spec.pos_y_m || wy);
        const dHome = Math.hypot(wx - homeX, wy - homeY);
        const approachDistM = Math.max((ter.cell_size_meters || 100) * 3.0, Math.min(3200, mapDiagM * 0.05));
        if (airSt === 1 || airSt === 3) {
          const glideFrac = Math.max(0.12, Math.min(1.0, dHome / approachDistM));
          liftM = baseLiftM * (0.15 + 0.85 * glideFrac);
        } else {
          const climbDistM = Math.max((ter.cell_size_meters || 100) * 1.8, Math.min(2200, mapDiagM * 0.03));
          const minAirFrac = (arch === 10 || arch === 14 || arch === 15) ? 0.82 : 0.65;
          const climbFrac = minAirFrac + (1.0 - minAirFrac) * Math.min(1.0, dHome / climbDistM);
          liftM = baseLiftM * climbFrac;
        }
      }
    }
    const headingRad = Number(sandModel.unitYawById?.get(spec.unit_id) ?? (spec.faction === 0 ? 0 : Math.PI));
    const fatPct = Number(pose?.fatigue_pct ?? spec.initial_fatigue_pct ?? 0);
    const stamRatio = Math.max(0, Math.min(1, 1 - fatPct / 100));
    const hpRatio = Number(info.ratio ?? 1);
    const isSel = (idx === selectedUnitIdx || allMyUnitsSelected || selectedTaskForceUnitIds.has(spec.unit_id)) ? 1 : 0;
    const isGhost = info.isGhost ? 1 : 0;
    const showRing = (isSel || (showEnemyRings && spec.faction !== 0)) ? Number(spec.weapon_range_m || 0) : 0;
    const slotIdx = Math.min(127, idx);

    const status = resolveOpenXrReconAndCombatStatus(info, arch);
    const lace = computeUnitLaceReport({
      spec,
      pose,
      healthRatio: hpRatio,
      staminaRatio: stamRatio,
      baseAmmo: liveOriginalAmmoByUnitId.get(spec.unit_id),
      baseFuel: liveOriginalFuelByUnitId.get(spec.unit_id),
    });
    const ownerInfo = resolveUnitOwnerSeatInfo(spec);
    badgeItems.push({ slot: slotIdx, spec, arch, ech, status, lace, hpRatio, stamRatio, isSel, isGhost, ownerInfo });

    uNums.push(
      wx.toFixed(1), wy.toFixed(1), liftM.toFixed(3), headingRad.toFixed(3),
      spec.faction === 0 ? 0 : 1, arch,
      hpRatio.toFixed(3), stamRatio.toFixed(3),
      isSel, isGhost, Math.round(showRing),
      ech.tier, slotIdx
    );
    unitCount++;

    const curAmmo = Number(pose?.ammo ?? spec.ammo_stock ?? 100);
    if (!isGhost && curAmmo > 0.5) {
      const entry = { wx, wy, liftM, spec, pose, arch, branch: info.branch };
      if (spec.faction === 0) activeBlue.push(entry);
      else activeRed.push(entry);
    }
  });

  // Collect Allied Coalition Teammates, 3D Pings, Upward Support Request Pillars & Allied Order/Fires Overlays
  const alliedBundle = buildAlliedCoalitionSpatialBundle(badgeItems, nowMs, activeBlue, activeRed);
  if (showInfraOverlay && openXrActiveInfraBadgeItems.length > 0) {
    for (let i = 0; i < openXrActiveInfraBadgeItems.length; i++) {
      badgeItems.push(openXrActiveInfraBadgeItems[i]);
    }
  }
  if (sandModel.showBuildings && openXrActiveUrbanZoneBadgeItems.length > 0) {
    for (let i = 0; i < openXrActiveUrbanZoneBadgeItems.length; i++) {
      badgeItems.push(openXrActiveUrbanZoneBadgeItems[i]);
    }
  }

  maybeSyncUnitBadgeAtlasToNativeOpenXr(badgeItems, nowMs);

  // 100% Authoritative Engine-Driven 3D Kinetic Weapon Firing FX (Flying Tracer Bursts, 120mm Sabot, Arcing Howitzer Shells, HIMARS Rockets, Smoke & SAM/ATGMs!)
  const aNums = [];
  let arcCount = 0;
  const combatRunning = (liveGameStatus === 1 && isPlaying) || (branchReplayPreviewMode && isPlaying);
  if (combatRunning && (activeBlue.length || activeRed.length)) {
    const syncTasks = currentReq.plan?.sync_matrix || [];
    const emitCombatEngagements = (shooters, targets, faction) => {
      for (let i = 0; i < shooters.length && arcCount < 28; i++) {
        const s = shooters[i];
        const spec = s.spec;

        // Authoritative simulation firing telemetry (`0 = None`, `1 = Direct`, `2 = TubeSalvo`, `3 = RocketSalvo`, `4 = Air/Missile`, `5 = Smoke`)
        if (s.pose && typeof s.pose.firing_weapon_kind === 'number') {
          const fKind = Number(s.pose.firing_weapon_kind || 0);
          if (fKind <= 0) continue;
          const tx = Number(s.pose.firing_target_x_m || 0);
          const ty = Number(s.pose.firing_target_y_m || 0);
          const dShot = Math.hypot(tx - s.wx, ty - s.wy);
          if (dShot < 15) continue;
          const matchedTgt = targets.find(t => Math.hypot(t.wx - tx, t.wy - ty) <= Math.max(180, (ter.cell_size_meters || 100) * 1.6));
          const tLift = matchedTgt ? matchedTgt.liftM : 0.0;
          let fxKind = 0;
          if (fKind === 5) {
            fxKind = 5; // Obscuring Multi-Spectral Smoke Screen Volley
          } else if (fKind === 3) {
            fxKind = 3; // HIMARS / MLRS Rocket Volley
          } else if (fKind === 2) {
            fxKind = 2; // 155mm Tube Artillery / 120mm Mortar Salvo
          } else if (fKind === 4) {
            fxKind = 4; // Air-to-Ground / SAM / ATGM Guided Missile
          } else if (s.arch === 2) {
            fxKind = 1; // 120mm MBT APFSDS Sabot Round
          } else if (s.arch === 6 || tLift > 0.04) {
            fxKind = 4; // Anti-Air Missile
          } else {
            fxKind = 0; // 30mm Autocannon / Rifle Tracer Burst
          }
          aNums.push(s.wx.toFixed(0), s.wy.toFixed(0), s.liftM.toFixed(3), tx.toFixed(0), ty.toFixed(0), tLift.toFixed(3), faction, fxKind);
          arcCount++;
          continue;
        }

        // Legacy static-preview fallback (strictly requires live spotted target, non-recce ROE, and Danger Close MSD clearance!)
        const activeTid = String(s.pose?.active_task_id || '').split('__wp')[0];
        if (activeTid.includes('recce')) continue;
        const curAmmo = Number(s.pose?.ammo ?? spec.ammo_stock ?? 100);
        const unitTasks = syncTasks.filter(t => t.assigned_unit_id === spec.unit_id);
        let curTask = activeTid ? unitTasks.find(t => t.task_id === activeTid) : null;
        if (!curTask && unitTasks.length) {
          curTask = unitTasks.find(t => {
            const st = (t.earliest_start_sec ?? 0) + (t.c2_delay_sec ?? 0);
            const en = st + Math.max(60, t.expected_duration_sec ?? 3600);
            const noDeps = !Array.isArray(t.depends_on_task_ids) || t.depends_on_task_ids.length === 0;
            return noDeps && simTimeSec >= st && simTimeSec <= en;
          }) || null;
        }

        let bestEnemy = null;
        let bestDistM = Infinity;
        for (let j = 0; j < targets.length; j++) {
          const t = targets[j];
          const d = Math.hypot(t.wx - s.wx, t.wy - s.wy);
          if (d < bestDistM) { bestDistM = d; bestEnemy = t; }
        }
        if (!bestEnemy) continue;

        const isIndirectCapable = (spec.salvo_size > 0 || s.arch === 4 || s.arch === 5);
        if (isIndirectCapable && curAmmo > 1.5) {
          const curKind = curTask ? (curTask.kind ?? curTask.task_kind) : -1;
          const taskStart = curTask ? ((curTask.earliest_start_sec ?? 0) + (curTask.c2_delay_sec ?? 0)) : 0;
          const explicitSalvo = curTask && (curKind === 4 || curKind === 7 || curKind === 9) && simTimeSec >= taskStart;
          const msdM = Math.min(2400, Math.max(720, (ter.cell_size_meters || 100) * 1.45));
          const dangerClose = shooters.some(f => f !== s && f.liftM < 0.02 && Math.hypot(f.wx - bestEnemy.wx, f.wy - bestEnemy.wy) < msdM);
          if (explicitSalvo && !dangerClose) {
            const salvoDist = Math.hypot(bestEnemy.wx - s.wx, bestEnemy.wy - s.wy);
            const isDroneShooter = s.arch === 10 || s.arch === 14 || s.arch === 15;
            const isAirShooter = (s.arch >= 7 && s.arch <= 10) || s.arch === 14 || s.arch === 15;
            const effSalvoRange = isDroneShooter
              ? Math.min(spec.weapon_range_m * 1.02, 7500)
              : (isAirShooter ? Math.min(spec.weapon_range_m * 1.05, mapDiagM * 0.24) : spec.weapon_range_m * 1.05);
            if (salvoDist >= 40 && salvoDist <= effSalvoRange) {
              const fxKind = (s.arch === 5 || spec.salvo_size >= 20) ? 3 : 2;
              aNums.push(s.wx.toFixed(0), s.wy.toFixed(0), s.liftM.toFixed(3), bestEnemy.wx.toFixed(0), bestEnemy.wy.toFixed(0), bestEnemy.liftM.toFixed(3), faction, fxKind);
              arcCount++;
            }
          }
        }

        if ((spec.direct_fire_lethality || 0) > 0.01 && curAmmo > 0.5 && arcCount < 28) {
          const isDroneShooter = s.arch === 10 || s.arch === 14 || s.arch === 15;
          const isAirOrNav = (s.arch >= 7 && s.arch <= 12) || s.arch === 14 || s.arch === 15;
          const effDirectRange = isDroneShooter
            ? Math.min(spec.weapon_range_m, 7200)
            : (isAirOrNav
              ? Math.min(spec.weapon_range_m, Math.max(ter.cell_size_meters * 5.5, mapDiagM * 0.10))
              : spec.weapon_range_m * 1.02);
          if (bestDistM <= effDirectRange) {
            const fxKind = s.arch === 2 ? 1 : ((s.arch === 6 || bestEnemy.liftM > 0.04) ? 4 : 0);
            aNums.push(s.wx.toFixed(0), s.wy.toFixed(0), s.liftM.toFixed(3), bestEnemy.wx.toFixed(0), bestEnemy.wy.toFixed(0), bestEnemy.liftM.toFixed(3), faction, fxKind);
            arcCount++;
          }
        }
      }
    };
    emitCombatEngagements(activeBlue, activeRed, 0);
    emitCombatEngagements(activeRed, activeBlue, 1);
  }

  // OCOKA Top-3 Recommended Siting Beacons when Battle Planner siting candidates are active
  const pNums = [];
  let pinCount = 0;
  if (studioLatestSiting && Array.isArray(studioLatestSiting.candidates)) {
    studioLatestSiting.candidates.slice(0, 3).forEach((c, idx) => {
      pNums.push(Number(c.pos_x_m || 0).toFixed(0), Number(c.pos_y_m || 0).toFixed(0), idx + 1);
      pinCount++;
    });
  }

  let hasHl = false, hlWx = 0, hlWy = 0, hlRadM = 350;
  if (activeMapHoverHighlight && Array.isArray(activeMapHoverHighlight.targetWorldXY)) {
    hasHl = true;
    hlWx = Number(activeMapHoverHighlight.targetWorldXY[0] || 0);
    hlWy = Number(activeMapHoverHighlight.targetWorldXY[1] || 0);
    hlRadM = Math.max(220, (currentReq.scenario.terrain?.cell_size_meters || 100) * 4.2);
  }

  try {
    window.OrdinalQuestBridge.syncFrameEntitiesPacked(
      uNums.join(','), unitCount,
      aNums.join(','), arcCount,
      pNums.join(','), pinCount,
      hasHl, hlWx, hlWy, hlRadM
    );
    if (typeof window.OrdinalQuestBridge.syncAlliedTeammatesPacked === 'function') {
      window.OrdinalQuestBridge.syncAlliedTeammatesPacked(
        alliedBundle.peersCsv,
        alliedBundle.peerCount,
        alliedBundle.markersCsv,
        alliedBundle.markerCount,
        !!mpCoLocatedSameRoom
      );
    }
  } catch (_) {}
}

function broadcastLocalTeammatePresenceIfNeeded(nowMs) {
  if (!mpRoomState || !activeColocationWs || activeColocationWs.readyState !== WebSocket.OPEN) return;
  if (nowMs - lastPresenceBroadcastMs < 72) return; // ~14 Hz smooth low-bandwidth table-relative stream
  lastPresenceBroadcastMs = nowMs;

  const seatId = mpActiveSeatId || 'blue_bde';
  const mySeat = (mpRoomState.seats || []).find(s => s.seat_id === seatId);
  const myFaction = mySeat ? Number(mySeat.faction || 0) : (seatId.toLowerCase().startsWith('red') ? 1 : 0);
  const callsign = (document.getElementById('mpCallsignInput')?.value || mySeat?.player_name || 'Commander').trim();
  const vis = resolveCoalitionSeatVisual(seatId);

  let payload = {
    type: 'mp_teammate_pose',
    client_id: mpClientSessionId,
    room_id: mpRoomState.room_id,
    seat_id: seatId,
    faction: myFaction,
    callsign,
    billet: vis.shortBillet,
    colocated: !!mpCoLocatedSameRoom,
    device_kind: isNativeOpenXrHybrid ? 'vr_openxr' : 'desktop_2d',
    head_l: [0, 0.56, 0.78],
    head_yaw: 0,
    head_pitch: -0.35,
    l_hand: null,
    r_hand: null,
    aim_xy: desktopPointerAimXY ? [Math.round(desktopPointerAimXY[0]), Math.round(desktopPointerAimXY[1])] : null,
  };

  if (isNativeOpenXrHybrid && window.OrdinalQuestBridge && typeof window.OrdinalQuestBridge.getLocalTableRelativePoseCsv === 'function') {
    try {
      const csv = window.OrdinalQuestBridge.getLocalTableRelativePoseCsv();
      if (csv) {
        const p = csv.split(',').map(Number);
        if (p.length >= 19 && p[0] > 0.5) {
          payload.head_l = [+p[1].toFixed(3), +p[2].toFixed(3), +p[3].toFixed(3)];
          payload.head_yaw = +p[4].toFixed(3);
          payload.head_pitch = +p[5].toFixed(3);
          if (p[6] > 0.5) {
            payload.l_hand = [+p[7].toFixed(3), +p[8].toFixed(3), +p[9].toFixed(3), +p[10].toFixed(2)];
          }
          if (p[11] > 0.5) {
            payload.r_hand = [+p[12].toFixed(3), +p[13].toFixed(3), +p[14].toFixed(3), +p[15].toFixed(2)];
          }
          if (p[16] > 0.5) {
            payload.aim_xy = [Math.round(p[17]), Math.round(p[18])];
          }
        }
      }
    } catch (_) {}
  }

  try {
    activeColocationWs.send(JSON.stringify(payload));
  } catch (_) {}
}

function collectActiveCoalitionPeersAndMarkers(nowMs) {
  const myFaction = typeof getPlayerFaction === 'function' ? getPlayerFaction() : 0;
  const isUmpire = (fowRole === 'god');
  const ter = currentReq?.scenario?.terrain || { width: 64, height: 64, cell_size_meters: 100 };
  const spanW = Math.max(100, (ter.width - 1) * ter.cell_size_meters);
  const spanH = Math.max(100, (ter.height - 1) * ter.cell_size_meters);

  // Prune expired tactical pings (> 6.5s old) & disconnected stale peers (> 8s silent)
  const wallNow = Date.now();
  alliedTacticalPings = alliedTacticalPings.filter(p => p.expiresMs > wallNow);
  for (const [k, peer] of alliedRemotePeersByKey.entries()) {
    if (wallNow - peer.updatedMs > 8500) {
      alliedRemotePeersByKey.delete(k);
    }
  }

  const peers = [];
  let idxCounter = 0;

  // 1. Live Networked Allied Human Teammates (Strictly Same-Faction Only; Enemy Commanders NEVER Rendered!)
  for (const peer of alliedRemotePeersByKey.values()) {
    if (peer.clientId === mpClientSessionId) continue;
    if (mpRoomState && peer.roomId && peer.roomId !== mpRoomState.room_id) continue;
    if (!isUmpire && Number(peer.faction) !== Number(myFaction)) continue;

    const vis = resolveCoalitionSeatVisual(peer.seatId, idxCounter++);
    let hx = Number(peer.headL?.[0] ?? 0);
    let hy = Number(peer.headL?.[1] ?? 0.54);
    let hz = Number(peer.headL?.[2] ?? -0.82);
    let hYaw = Number(peer.headYaw ?? Math.PI);
    let hPitch = Number(peer.headPitch ?? -0.32);
    let lHand = peer.lHand;
    let rHand = peer.rHand;

    // If remote teammate is sitting at their own local South (+Z) desk edge (not co-located in the same physical room),
    // rotate their station pose to their tactical flank around the table so they face across the table toward you
    // instead of overlapping your own head position, while keeping their terrain aim (aimWx, aimWy) 100% exact!
    if (!mpCoLocatedSameRoom && hz > 0.32) {
      const ang = vis.stationAngle;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const rotXZ = (x, z) => [x * ca + z * sa, -x * sa + z * ca];
      [hx, hz] = rotXZ(hx, hz);
      hYaw += ang;
      if (lHand) {
        const [lx, lz] = rotXZ(lHand[0], lHand[2]);
        lHand = [lx, lHand[1], lz, lHand[3]];
      }
      if (rHand) {
        const [rx, rz] = rotXZ(rHand[0], rHand[2]);
        rHand = [rx, rHand[1], rz, rHand[3]];
      }
    }

    peers.push({
      seatId: peer.seatId,
      callsign: peer.callsign || vis.callsign,
      billet: `${vis.shortBillet} · ${peer.deviceKind === 'vr_openxr' ? 'VR' : 'C2'}`,
      deviceKind: peer.deviceKind || 'desktop_2d',
      colorHex: vis.hex,
      rgb: vis.rgb,
      headL: [hx, hy, hz],
      headYaw: hYaw,
      headPitch: hPitch,
      lHand,
      rHand,
      aimXY: peer.aimXY || null,
    });
  }

  // 2. Simulated Allied TOC Commanders around the 3D Sand Table ONLY when actively in Multi Player mode with Allied Staff Avatars enabled
  const mpActive = (appActiveMode === 'multiplayer' && !!mpRoomState);
  if (mpActive && mpSimulateAlliedPeers && peers.length < 2 && currentReq?.scenario) {
    const tSec = nowMs * 0.001;
    const objX = Number(currentReq.scenario.objective_x_m || spanW * 0.5);
    const objY = Number(currentReq.scenario.objective_y_m || spanH * 0.5);
    const units = currentReq.scenario.units || [];
    const friendlyUnits = units.filter(u => u.faction === myFaction);
    const simSeats = [
      { seatId: myFaction === 1 ? 'red_army' : 'blue_army', callsign: 'MG Tan', billet: '3 DIV · JTF TOC', angle: Math.PI * 0.80, phase: 0.0 },
      { seatId: myFaction === 1 ? 'red_coy_alpha' : 'blue_coy_alpha', callsign: 'CPT Krishnan', billet: '1ST ARMOR COY', angle: Math.PI * 0.52, phase: 2.1 },
    ];
    simSeats.forEach((ss, si) => {
      if (ss.seatId === mpActiveSeatId) return;
      if (peers.some(p => p.seatId === ss.seatId)) return;
      const vis = resolveCoalitionSeatVisual(ss.seatId, si + 1);
      const radius = 0.86;
      const sway = Math.sin(tSec * 0.55 + ss.phase) * 0.04;
      const hx = Math.sin(ss.angle + sway) * radius;
      const hz = Math.cos(ss.angle + sway) * radius;
      const hy = 0.46 + Math.sin(tSec * 0.9 + ss.phase) * 0.012;
      const faceCenterYaw = Math.atan2(hx, hz);

      // Aim smoothly toward frontline friendly unit or primary objective
      const refU = friendlyUnits[(si * 2) % Math.max(1, friendlyUnits.length)];
      const aimX = refU
        ? Math.max(0, Math.min(spanW, Number(refU.pos_x_m || objX) + Math.sin(tSec * 0.4 + ss.phase) * spanW * 0.06))
        : objX;
      const aimY = refU
        ? Math.max(0, Math.min(spanH, Number(refU.pos_y_m || objY) + Math.cos(tSec * 0.35 + ss.phase) * spanH * 0.06))
        : objY;

      const fwdX = -Math.sin(faceCenterYaw), fwdZ = -Math.cos(faceCenterYaw);
      const rightX = Math.cos(faceCenterYaw), rightZ = -Math.sin(faceCenterYaw);
      const lHand = [
        hx + fwdX * 0.24 - rightX * 0.15,
        0.22 + Math.sin(tSec * 1.1 + ss.phase) * 0.015,
        hz + fwdZ * 0.24 - rightZ * 0.15,
        0.15,
      ];
      const rPinch = (Math.sin(tSec * 0.8 + ss.phase) > 0.65) ? 0.85 : 0.2;
      const rHand = [
        hx + fwdX * 0.31 + rightX * (0.13 + Math.sin(tSec * 0.7 + ss.phase) * 0.03),
        0.25 + Math.cos(tSec * 1.2 + ss.phase) * 0.018,
        hz + fwdZ * 0.31 + rightZ * 0.13,
        rPinch,
      ];

      peers.push({
        seatId: ss.seatId,
        callsign: ss.callsign,
        billet: ss.billet,
        deviceKind: 'vr_openxr',
        colorHex: vis.hex,
        rgb: vis.rgb,
        headL: [hx, hy, hz],
        headYaw: faceCenterYaw,
        headPitch: -0.38,
        lHand,
        rHand,
        aimXY: [aimX, aimY],
      });
    });
  }

  // Update lobby badge with live coalition count
  const badgeEl = document.getElementById('mpCoalitionPeersBadge');
  if (badgeEl) {
    badgeEl.textContent = peers.length > 0
      ? `👥 ${peers.length} ALLIED COMMANDER${peers.length === 1 ? '' : 'S'} ON TABLE`
      : '👥 COALITION NET READY';
  }

  // 3. Build Allied Tactical Markers:
  //    0 = Live Teammate Laser Aim + Reticle
  //    1 = 6-Second Tactical Terrain Ping
  //    2 = 3D Upward Support Request Pillar
  //    3 = Allied Teammate Planned Order Vector
  //    4 = Allied Fires Danger-Close MSD Deconfliction Ring
  const markers = [];

  peers.forEach((p, pi) => {
    if (Array.isArray(p.aimXY) && p.aimXY.length >= 2) {
      markers.push({
        kind: 0,
        rgb: p.rgb,
        colorHex: p.colorHex,
        wx0: Number(p.aimXY[0]),
        wy0: Number(p.aimXY[1]),
        wx1: 0,
        wy1: 0,
        fromPeerIdx: pi,
        header: '',
        title: '',
      });
    }
  });

  alliedTacticalPings.forEach((pg) => {
    if (!isUmpire && Number(pg.faction) !== Number(myFaction)) return;
    const ageNorm = Math.max(0, Math.min(1, (wallNow - pg.createdMs) / Math.max(1000, pg.expiresMs - pg.createdMs)));
    markers.push({
      kind: 1,
      rgb: pg.rgb,
      colorHex: pg.colorHex,
      wx0: pg.wx,
      wy0: pg.wy,
      wx1: 0,
      wy1: ageNorm,
      fromPeerIdx: -1,
      header: `📍 ${pg.callsign}`.toUpperCase(),
      title: pg.label,
    });
  });

  if (mpRoomState && Array.isArray(mpRoomState.support_requests)) {
    mpRoomState.support_requests
      .filter(r => r.status === 'PENDING')
      .slice(-6)
      .forEach((r) => {
        const reqFaction = String(r.from_seat_id || '').toLowerCase().startsWith('red') ? 1 : 0;
        if (!isUmpire && reqFaction !== Number(myFaction)) return;
        const vis = resolveCoalitionSeatVisual(r.from_seat_id);
        markers.push({
          kind: 2,
          rgb: vis.rgb,
          colorHex: vis.hex,
          wx0: Number(r.target_x_m || spanW * 0.5),
          wy0: Number(r.target_y_m || spanH * 0.5),
          wx1: 0,
          wy1: 0,
          fromPeerIdx: -1,
          header: `📻 ${vis.shortBillet} REQ`,
          title: String(r.request_kind || 'FIRE SUPPORT').replace(/_/g, ' ').slice(0, 16),
        });
      });
  }

  // Allied Teammate Order Vectors & Danger-Close MSD Deconfliction Rings
  if (mpActive && currentReq?.plan?.sync_matrix && currentReq?.scenario?.units) {
    const msdM = Math.min(2200, Math.max(420, (ter.cell_size_meters || 100) * 1.45));
    const unitsById = new Map((currentReq.scenario.units || []).map((u, idx) => [u.unit_id, { u, idx }]));
    const tasks = currentReq.plan.sync_matrix || [];
    let vecCount = 0;
    for (let i = 0; i < tasks.length && vecCount < 12; i++) {
      const t = tasks[i];
      const entry = unitsById.get(t.assigned_unit_id);
      if (!entry || entry.u.faction !== myFaction) continue;
      const owner = resolveUnitOwnerSeatInfo(entry.u);
      if (!owner || owner.isMine) continue; // Only show allied TEAMMATE vectors/MSD rings so your own aren't duplicated
      const lp = typeof getLiveUnitPose === 'function' ? getLiveUnitPose(entry.idx) : null;
      const ux = Number(lp ? lp.x : entry.u.pos_x_m);
      const uy = Number(lp ? lp.y : entry.u.pos_y_m);
      const tx = Number(t.target_x_m ?? 0);
      const ty = Number(t.target_y_m ?? 0);
      if (Math.hypot(tx - ux, ty - uy) < 80) continue;
      const tKind = Number(t.kind ?? t.task_kind ?? 0);
      if (tKind === 4 || tKind === 7 || tKind === 9 || (entry.u.salvo_size > 0 && tKind !== 8)) {
        // Allied Fires Danger-Close MSD Ring!
        markers.push({
          kind: 4,
          rgb: owner.rgb,
          colorHex: owner.hex,
          wx0: tx,
          wy0: ty,
          wx1: msdM,
          wy1: 0,
          fromPeerIdx: -1,
          header: '',
          title: '',
        });
      } else {
        // Allied Maneuver Order Vector!
        markers.push({
          kind: 3,
          rgb: owner.rgb,
          colorHex: owner.hex,
          wx0: ux,
          wy0: uy,
          wx1: tx,
          wy1: ty,
          fromPeerIdx: -1,
          header: '',
          title: '',
        });
      }
      vecCount++;
    }
  }

  return { peers, markers };
}

function buildAlliedCoalitionSpatialBundle(badgeItems, nowMs) {
  broadcastLocalTeammatePresenceIfNeeded(nowMs);
  const { peers, markers } = collectActiveCoalitionPeersAndMarkers(nowMs);

  let nextSlot = badgeItems.length > 0
    ? Math.min(126, badgeItems.reduce((m, b) => Math.max(m, b.slot), 0) + 1)
    : 0;

  const pNums = [];
  let peerCount = 0;
  peers.slice(0, 6).forEach((p) => {
    let crestSlot = -1;
    if (nextSlot < 127) {
      crestSlot = nextSlot++;
      badgeItems.push({
        slot: crestSlot,
        placardKind: 'crest',
        callsign: p.callsign,
        billet: p.billet,
        deviceKind: p.deviceKind,
        colorHex: p.colorHex,
      });
    }
    const devCode = p.deviceKind === 'vr_openxr' ? 1 : 0;
    const lh = p.lHand;
    const rh = p.rHand;
    pNums.push(
      devCode,
      p.rgb[0].toFixed(3), p.rgb[1].toFixed(3), p.rgb[2].toFixed(3),
      p.headL[0].toFixed(3), p.headL[1].toFixed(3), p.headL[2].toFixed(3),
      p.headYaw.toFixed(3), p.headPitch.toFixed(3),
      lh ? 1 : 0,
      lh ? lh[0].toFixed(3) : 0, lh ? lh[1].toFixed(3) : 0, lh ? lh[2].toFixed(3) : 0, lh ? (lh[3] ?? 0).toFixed(2) : 0,
      rh ? 1 : 0,
      rh ? rh[0].toFixed(3) : 0, rh ? rh[1].toFixed(3) : 0, rh ? rh[2].toFixed(3) : 0, rh ? (rh[3] ?? 0).toFixed(2) : 0,
      crestSlot
    );
    peerCount++;
  });

  const mNums = [];
  let markerCount = 0;
  markers.slice(0, 24).forEach((m) => {
    let calloutSlot = -1;
    if ((m.kind === 1 || m.kind === 2) && m.title && nextSlot < 127) {
      calloutSlot = nextSlot++;
      badgeItems.push({
        slot: calloutSlot,
        placardKind: 'callout',
        header: m.header,
        title: m.title,
        colorHex: m.colorHex,
      });
    }
    mNums.push(
      m.kind,
      m.rgb[0].toFixed(3), m.rgb[1].toFixed(3), m.rgb[2].toFixed(3),
      m.wx0.toFixed(1), m.wy0.toFixed(1),
      m.wx1.toFixed(1), m.wy1.toFixed(3),
      m.fromPeerIdx,
      calloutSlot
    );
    markerCount++;
  });

  return {
    peersCsv: pNums.join(','),
    peerCount,
    markersCsv: mNums.join(','),
    markerCount,
  };
}

function renderAlliedTeammateOverlay2d(nowMs) {
  const layer = document.getElementById('teammateOverlayLayer');
  if (!layer) return;
  if (nowMs - lastTeammate2dRenderMs < 75) return;
  lastTeammate2dRenderMs = nowMs;

  broadcastLocalTeammatePresenceIfNeeded(nowMs);
  const { peers, markers } = collectActiveCoalitionPeersAndMarkers(nowMs);
  if (!peers.length && !markers.length) {
    if (layer.innerHTML !== '') layer.innerHTML = '';
    return;
  }

  const html = [];
  peers.forEach((p) => {
    const worldPt = new THREE.Vector3(p.headL[0], Math.max(0.08, p.headL[1] * 0.35), p.headL[2]);
    const scr = projectToScreen(worldPt);
    if (scr) {
      const icon = p.deviceKind === 'vr_openxr' ? '🥽' : '🖥️';
      html.push(
        `<div class="tm-2d-crest" style="left:${scr.x.toFixed(1)}px; top:${scr.y.toFixed(1)}px; border-color:${p.colorHex};">` +
        `${icon} <span style="color:${p.colorHex};">${p.callsign}</span> · <span style="color:#cbd5e1;">${p.billet}</span></div>`
      );
    }
  });

  markers.forEach((m) => {
    if (m.kind === 0) {
      const pt = sandModel.worldToTable(m.wx0, m.wy0);
      pt.y += 0.006;
      const scr = projectToScreen(pt);
      if (scr) {
        html.push(`<div class="tm-2d-aim" style="left:${scr.x.toFixed(1)}px; top:${scr.y.toFixed(1)}px; border-color:${m.colorHex};"></div>`);
      }
    } else if (m.kind === 1 || m.kind === 2) {
      const pt = sandModel.worldToTable(m.wx0, m.wy0);
      pt.y += 0.032;
      const scr = projectToScreen(pt);
      if (scr) {
        html.push(
          `<div class="tm-2d-ping" style="left:${scr.x.toFixed(1)}px; top:${scr.y.toFixed(1)}px; border-color:${m.colorHex}; color:${m.colorHex};">` +
          `${m.header}: <span style="color:#fff;">${m.title}</span></div>`
        );
      }
    }
  });

  layer.innerHTML = html.join('');
}

function emitAlliedTacticalPing(wx, wy) {
  if (!currentReq?.scenario) return;
  const myFaction = typeof getPlayerFaction === 'function' ? getPlayerFaction() : 0;
  const seatId = mpActiveSeatId || (myFaction === 1 ? 'red_bde' : 'blue_bde');
  const mySeat = (mpRoomState?.seats || []).find(s => s.seat_id === seatId);
  const vis = resolveCoalitionSeatVisual(seatId);
  const callsign = (document.getElementById('mpCallsignInput')?.value || mySeat?.player_name || vis.shortBillet).trim();

  // Context-aware tactical ping classification based on nearby spotted threats or friendly formations
  let label = 'WATCH SECTOR';
  const pickR = Math.max(220, (currentReq.scenario.terrain?.cell_size_meters || 100) * 3.0);
  const units = currentReq.scenario.units || [];
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    const lp = typeof getLiveUnitPose === 'function' ? getLiveUnitPose(i) : null;
    if (!lp || lp.strength <= 1) continue;
    if (lp.isHiddenFog && u.faction !== myFaction) continue;
    if (Math.hypot(lp.x - wx, lp.y - wy) <= pickR) {
      if (u.faction !== myFaction) {
        label = `CONTACT · ${compactUnitCallsign(u).slice(0, 9)}`;
        break;
      } else {
        label = `COVER · ${compactUnitCallsign(u).slice(0, 9)}`;
      }
    }
  }

  const nowWall = Date.now();
  const pingItem = {
    id: `ping_${nowWall}_${Math.random().toString(36).slice(2, 6)}`,
    seatId,
    faction: myFaction,
    callsign,
    label,
    wx: Math.round(wx),
    wy: Math.round(wy),
    colorHex: vis.hex,
    rgb: vis.rgb,
    createdMs: nowWall,
    expiresMs: nowWall + 6500,
  };
  alliedTacticalPings.push(pingItem);
  sandModel.spawnCommandRipple(wx, wy, 0x38bdf8);
  battleAudio.playUiPing(1160);
  setTimeout(() => battleAudio.playUiPing(1380), 90);
  setBanner(`📍 ALLIED PING TRANSMITTED (${vis.shortBillet}): ${label} @ ${worldToMgrsString(wx, wy)} — Visible ONLY to Coalition Teammates`);
  setTimeout(() => setBanner(''), 3800);

  if (activeColocationWs && activeColocationWs.readyState === WebSocket.OPEN) {
    try {
      activeColocationWs.send(JSON.stringify({
        type: 'mp_tactical_ping',
        client_id: mpClientSessionId,
        room_id: mpRoomState?.room_id || '',
        seat_id: seatId,
        faction: myFaction,
        callsign,
        label,
        wx: Math.round(wx),
        wy: Math.round(wy),
      }));
    } catch (_) {}
  }
}

window.onOrdinalOpenXrTerrainTap = async (wx, wy) => {
  await handleBattlefieldWorldClick(Number(wx || 0), Number(wy || 0), false);
};

function initOpenXrSpatialSelectPopover() {
  const pop = document.getElementById('openxrSelectPopover');
  if (!pop) return;
  let activeSelectEl = null;

  const closePopover = () => {
    pop.style.display = 'none';
    pop.innerHTML = '';
    activeSelectEl = null;
    nativeOpenXrSelectOpen = false;
    syncNativeOpenXrViewFlagsNow(true);
  };

  document.addEventListener('mousedown', (e) => {
    const sel = e.target && e.target.closest ? e.target.closest('select') : null;
    if (!sel) {
      if (nativeOpenXrSelectOpen && !pop.contains(e.target)) {
        closePopover();
      }
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (sel.disabled) return;
    if (activeSelectEl === sel && nativeOpenXrSelectOpen) {
      closePopover();
      return;
    }

    activeSelectEl = sel;
    pop.innerHTML = '';

    const appendOptBtn = (opt) => {
      if (opt.disabled && !opt.textContent.trim()) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'oxr-sel-opt' + (opt.value === sel.value ? ' selected' : '');
      btn.textContent = opt.textContent;
      if (opt.disabled) {
        btn.disabled = true;
        btn.style.opacity = '0.45';
      } else {
        btn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          sel.value = opt.value;
          closePopover();
          sel.dispatchEvent(new Event('input', { bubbles: true }));
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        });
      }
      pop.appendChild(btn);
    };

    Array.from(sel.children).forEach((child) => {
      if (child.tagName === 'OPTGROUP') {
        const gh = document.createElement('div');
        gh.className = 'oxr-sel-group';
        gh.textContent = child.label || 'Group';
        pop.appendChild(gh);
        Array.from(child.children).forEach((o) => {
          if (o.tagName === 'OPTION') appendOptBtn(o);
        });
      } else if (child.tagName === 'OPTION') {
        appendOptBtn(child);
      }
    });

    const r = sel.getBoundingClientRect();
    pop.style.display = 'block';
    const pw = Math.min(540, Math.max(240, r.width + 24));
    pop.style.width = `${pw}px`;
    const ph = Math.min(440, pop.scrollHeight || 300);
    const left = Math.max(12, Math.min(window.innerWidth - pw - 12, r.left));
    const top = (r.bottom + ph + 16 <= window.innerHeight)
      ? (r.bottom + 4)
      : Math.max(12, r.top - ph - 4);
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;

    nativeOpenXrSelectOpen = true;
    syncNativeOpenXrViewFlagsNow(true);
  }, true);
}

document.getElementById('mrBtn').addEventListener('click', () => {
  if (isNativeOpenXrHybrid) {
    if (nativeOpenXrRoomEnvMode === 2) nativeOpenXrRoomEnvMode = 1;
    nativeOpenXrPassthroughOn = true;
    toggleNativeOpenXr3dTable(!nativeOpenXr3dTableActive);
    return;
  }
  questXrRig.enterXr(true);
});
document.getElementById('vrBtn').addEventListener('click', () => {
  if (isNativeOpenXrHybrid) {
    nativeOpenXrRoomEnvMode = 2;
    nativeOpenXrPassthroughOn = false;
    toggleNativeOpenXr3dTable(true);
    return;
  }
  questXrRig.enterXr(false);
});
document.getElementById('btnBottomEnter3dTable')?.addEventListener('click', () => {
  if (isNativeOpenXrHybrid) {
    toggleNativeOpenXr3dTable(!nativeOpenXr3dTableActive);
    return;
  }
  questXrRig.enterXr(true);
});
document.getElementById('btnBottomPassthroughToggle')?.addEventListener('click', () => {
  if (!isNativeOpenXrHybrid) return;
  nativeOpenXrRoomEnvMode =
    nativeOpenXrRoomEnvMode === 1 ? 2 : (nativeOpenXrRoomEnvMode === 2 ? 0 : 1);
  nativeOpenXrPassthroughOn = (nativeOpenXrRoomEnvMode !== 2);
  updateNativeOpenXrToggleButtonsUi();
  syncNativeOpenXrViewFlagsNow(true);
  const bannerMsg =
    nativeOpenXrRoomEnvMode === 1
      ? '🖥️ TOC Wall Mode: Desk passthrough ON + forward JOC Situation Wall hiding monitor/clutter behind table.'
      : (nativeOpenXrRoomEnvMode === 2
        ? '🏛️ 360° War Room Studio: Camera passthrough OFF + full virtual Joint Operations Center for clean screencasts.'
        : '🏠 Open Room Co-Op Mode: Clear center FOV above 3D Sand Table to see teammates across the table.');
  setBanner(bannerMsg);
  setTimeout(() => setBanner(''), 2800);
});
document.getElementById('btnBottomRecenter3dTable')?.addEventListener('click', () => {
  if (!isNativeOpenXrHybrid || !window.OrdinalQuestBridge || typeof window.OrdinalQuestBridge.resetTablePose !== 'function') return;
  try {
    window.OrdinalQuestBridge.resetTablePose();
    setBanner('🎯 3D Sand Table recentered to default desk position & scale.');
    setTimeout(() => setBanner(''), 2200);
  } catch (_) {}
});

function getViewportRect() {
  const r = viewportEl.getBoundingClientRect();
  return (r.width > 40 && r.height > 40)
    ? r
    : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight, width: window.innerWidth, height: window.innerHeight };
}

function syncViewportSize() {
  const r = getViewportRect();
  sandModel.camera.aspect = r.width / Math.max(1, r.height);
  sandModel.camera.updateProjectionMatrix();
  sandModel.renderer.setSize(r.width, r.height);
}

window.addEventListener('resize', syncViewportSize);
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => syncViewportSize()).observe(viewportEl);
}

// --- Stage & Role Navigation ---
const STAGE_TITLES = {
  1: '🎯 MISSION BRIEF & OBJECTIVES',
  2: '🗺️ 3D MAP LAYERS & SIGHTLINES',
  3: '⚔️ YOUR SQUADS, PLAYBOOKS & TACTICS',
};

function setStage(stageNum) {
  let targetStage = Number(stageNum);
  if (targetStage < 1 || targetStage > 3) targetStage = 3;
  activeStage = targetStage;
  document.querySelectorAll('.step-tab').forEach(b => {
    b.classList.toggle('active', Number(b.dataset.stage) === activeStage);
  });
  document.querySelectorAll('.toc-subtab').forEach(b => {
    b.classList.toggle('active', Number(b.dataset.leftstage) === activeStage);
  });
  for (let s = 1; s <= 3; s++) {
    document.getElementById(`stagePane${s}`)?.classList.toggle('active', s === activeStage);
  }
  document.getElementById('drawerTitle').textContent = STAGE_TITLES[activeStage] || STAGE_TITLES[3];
  if (activeStage === 2) {
    populateS2UrbanZonesDropdownUi();
    populateS2UtilityDropdownUi();
    renderS2CustomEntriesListUi();
    refreshS2UrbanBdaCountersUi();
  } else {
    if (activeInteraction === 'los') {
      setBanner('');
      activeInteraction = 'none';
    }
    if (s2ActiveMapTool !== 'none') {
      s2ActiveMapTool = 'none';
      document.querySelectorAll('#stagePane2 [data-s2tool]').forEach(b => {
        b.classList.toggle('active', b.dataset.s2tool === 'none');
      });
      setBanner('');
    }
  }
  syncNativeOpenXrViewFlagsNow(true);
}

document.querySelectorAll('.step-tab').forEach(btn => {
  btn.addEventListener('click', () => setStage(btn.dataset.stage));
});
document.querySelectorAll('[data-goto-stage]').forEach(btn => {
  btn.addEventListener('click', () => setStage(btn.dataset.gotoStage));
});

// Role Switcher maps directly to tailored exercises & role UI
document.querySelectorAll('.role-btn').forEach(btn => {
  btn.addEventListener('click', async () => {
    const role = btn.dataset.role;
    const presetSel = document.getElementById('presetSelect');
    if (role === 'tactical') presetSel.value = 'ukraine-donbas';
    else if (role === 'operational') presetSel.value = 'europe-black-sea-crimea';
    else if (role === 'strategic') presetSel.value = 'strategic';
    await loadPreset(presetSel.value);
  });
});

document.getElementById('presetSelect').addEventListener('change', async (e) => {
  await loadPreset(e.target.value);
});

function syncRoleChrome() {
  if (!currentReq) return;
  const ech = currentReq.scenario.echelon;
  const roleKey = ech === 0 ? 'tactical' : (ech === 1 ? 'operational' : 'strategic');
  document.querySelectorAll('.role-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.role === roleKey);
  });
  document.getElementById('roleSubtitle').textContent =
    ech === 0 ? 'PLT / COY TEWT' : (ech === 1 ? 'BDE / DIV STAFF' : 'CHOD / NATIONAL CMD');

  // Toggle Stage 3 between Tactical/Operational Sync Matrix vs CHOD/President DIME Console
  document.getElementById('tacticalCoaBlock').style.display = ech === 2 ? 'none' : 'block';
  document.getElementById('strategicDimeBlock').style.display = ech === 2 ? 'block' : 'none';
}

function setBanner(msg) {
  const el = document.getElementById('toolBanner');
  if (!msg) {
    el.style.display = 'none';
    el.textContent = '';
  } else {
    el.textContent = msg;
    el.style.display = 'block';
  }
}

function getOperationalTimeScale() {
  const sc = Number(currentReq?.scenario?.operational_time_scale);
  return Number.isFinite(sc) && sc >= 1.0 ? sc : 1.0;
}

function formatClock(sec) {
  const raw = Math.max(0, Number(sec) || 0);
  const preH = Number(currentReq?.scenario?.pre_h_recce_duration_sec) || 0;
  const opScale = getOperationalTimeScale();
  if (preH > 0.5 && raw < preH - 0.5) {
    const preScale = Math.min(30.0, opScale);
    const rem = Math.max(0, Math.round((preH - raw) * preScale));
    const rh = Math.floor(rem / 3600);
    const rm = Math.floor((rem % 3600) / 60);
    const rs = rem % 60;
    return `🔭 H-${String(rh).padStart(2, '0')}:${String(rm).padStart(2, '0')}:${String(rs).padStart(2, '0')}`;
  }
  const adj = Math.round((preH > 0.5 ? Math.max(0, raw - preH) : raw) * opScale);
  const h = Math.floor(adj / 3600);
  const m = Math.floor((adj % 3600) / 60);
  const s = adj % 60;
  return `H+${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDeadlineClock(sec) {
  const raw = Math.max(0, Number(sec) || 0);
  const preH = Number(currentReq?.scenario?.pre_h_recce_duration_sec) || 0;
  const opScale = getOperationalTimeScale();
  const postOp = Math.max(60, Math.round((preH > 0.5 ? Math.max(0, raw - preH) : raw) * opScale));
  const totalMins = Math.floor((postOp + 30) / 60);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `H+${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function worldToMgrsString(wx, wy) {
  if (!currentReq) return '48N UG 000 000';
  const gb = currentReq.scenario.geo_bounds;
  const prefix = gb?.mgrs_grid_prefix || '48N UG';
  const e = String(Math.floor(6200 + (wx / 10)) % 10000).padStart(4, '0');
  const n = String(Math.floor(9800 + (wy / 10)) % 10000).padStart(4, '0');
  return `${prefix} ${e} ${n}`;
}

function starsString(n) {
  const s = Math.max(0, Math.min(3, Number(n) || 0));
  return '★'.repeat(s) + '☆'.repeat(3 - s);
}

function unitEmojiForTemplate(t) {
  const id = (t.template_id || t.unit_id || '').toLowerCase();
  const dom = t.domain ?? 0;
  if (id.includes('drone') || id.includes('fpv') || id.includes('lancet') || id.includes('skyblade')) return '🛸';
  if (id.includes('cuas') || id.includes('jammer')) return '🛡️';
  if (id.includes('convoy') || id.includes('farp') || id.includes('css') || id.includes('logistics')) return '🚚';
  if (id.includes('counter_battery') || id.includes('howitzer')) return '💥';
  if (dom === 3 || id.includes('f15')) return '✈️';
  if (dom === 2 || id.includes('helo') || id.includes('apache') || id.includes('chinook')) return '🚁';
  if (dom === 4 || id.includes('frigate') || id.includes('naval')) return '🚢';
  if (dom === 1 || id.includes('amphib') || id.includes('m3g')) return '🌊';
  if (id.includes('leopard') || id.includes('tank')) return '🐆';
  if (id.includes('himars') || id.includes('rocket')) return '🚀';
  if (id.includes('mortar')) return '🎯';
  if (id.includes('aster') || id.includes('iads')) return '📡';
  if (id.includes('engineer') || id.includes('sapper')) return '🧨';
  if (id.includes('hunter') || id.includes('mech')) return '🛡️';
  return t.faction === 1 ? '🟥' : '🪖';
}

function applyUrlSeatLock() {
  const params = new URLSearchParams(window.location.search);
  const roleParam = (params.get('role') || '').toLowerCase();
  const fowSel = document.getElementById('fowSelect');
  const chip = document.getElementById('seatLockChip');
  const wcBtn = document.getElementById('btnOpenWcModal');
  if (roleParam === 'blue' || roleParam === 'red') {
    seatRoleLocked = roleParam;
    fowRole = roleParam;
    if (fowSel) {
      fowSel.value = roleParam;
      fowSel.disabled = true;
    }
    if (wcBtn) wcBtn.style.display = 'none';
    if (chip) {
      chip.style.display = 'inline-block';
      chip.textContent = roleParam === 'blue' ? '🔒 BLUE STATION' : '🔒 RED STATION';
      chip.style.borderColor = roleParam === 'blue' ? '#38bdf8' : '#f87171';
    }
  }
}

async function refreshCareerProfile() {
  try {
    careerProfile = await fetch('/v1/career').then(r => r.json());
    renderCareerHud();
  } catch (_) {}
}

function renderCareerHud() {
  if (!careerProfile) return;
  document.getElementById('hdrRankText').textContent = `🎖️ ${careerProfile.current_rank_code}`;
  document.getElementById('hdrStarsText').textContent = `★${careerProfile.total_stars}`;
  const pct = Math.min(100, Math.round((careerProfile.total_xp / Math.max(1, careerProfile.next_rank_xp)) * 100));
  document.getElementById('hdrXpFill').style.width = `${Math.max(10, pct)}%`;

  document.getElementById('careerRankTitle').textContent = `🎖️ ${careerProfile.current_rank_title}`;
  document.getElementById('careerNextLabel').textContent =
    `Next: ${careerProfile.next_rank_title} (${careerProfile.total_xp} / ${careerProfile.next_rank_xp} XP)`;
  document.getElementById('careerTotalStars').textContent = `★ ${careerProfile.total_stars}`;
  document.getElementById('careerTotalXp').textContent = `${careerProfile.total_xp} XP`;
  document.getElementById('careerModalXpBar').style.width = `${Math.max(6, pct)}%`;

  const medBox = document.getElementById('careerMedalsBox');
  medBox.innerHTML = (careerProfile.medals && careerProfile.medals.length)
    ? careerProfile.medals.map(m => `<span class="medal-chip">${m}</span>`).join('')
    : '<span style="font-size:10.5px; color:var(--muted);">Win missions at Night, Stealth EMCON, or 100% Urban Safety to unlock mastery medals!</span>';

  const misBox = document.getElementById('careerMissionsBox');
  misBox.innerHTML = (careerProfile.mission_records && careerProfile.mission_records.length)
    ? careerProfile.mission_records.map(r => `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 8px; background:rgba(15,23,42,0.8); border:1px solid rgba(148,163,184,0.16); border-radius:6px; margin-bottom:5px;">
          <div>
            <div style="font-weight:700; color:#f1f5f9;">${r.scenario_title.slice(0, 44)}</div>
            <div style="font-size:9.5px; color:var(--muted);">${r.attempts} run(s) · Best Win ${(r.best_win_prob * 100).toFixed(0)}% · Score ${r.best_score.toFixed(0)}</div>
          </div>
          <span style="color:#facc15; font-size:14px; letter-spacing:2px; font-weight:900;">${starsString(r.best_stars)}</span>
        </div>
      `).join('')
    : '<div style="color:var(--muted); font-size:10.5px;">Complete your first Soft-Test to log mission stars!</div>';

  updateCurrentMissionBestBadge();
}

function updateCurrentMissionBestBadge() {
  const badge = document.getElementById('missionBestStarsBadge');
  if (!badge || !currentReq) return;
  const rec = (careerProfile?.mission_records || []).find(r => r.scenario_id === currentReq.scenario.scenario_id);
  badge.textContent = rec ? `${starsString(rec.best_stars)} Best (${rec.best_score.toFixed(0)})` : '☆☆☆ Unrated';
}

// --- Load Server Metadata, 3D Urban Buildings, & Initial Woodlands Tactical Exercise ---
async function initApp() {
  applyUrlSeatLock();
  try {
    const [health, cat, bld, infraResp, natResp, libResp, sopResp, nestedDemsResp, s2OverlayResp] = await Promise.all([
      fetch('/v1/health').then(r => r.json()),
      fetch('/v1/catalog').then(r => r.json()),
      fetch('/v1/buildings').then(r => r.json()),
      fetch('/v1/infrastructure').then(r => r.json()).catch(() => null),
      fetch('/v1/nations').then(r => r.json()).catch(() => null),
      fetch('/v1/battle-plans/library').then(r => r.json()).catch(() => null),
      fetch('/v1/doctrinal-sops').then(r => r.json()).catch(() => null),
      fetch('/v1/nested-dems').then(r => r.json()).catch(() => []),
      fetch('/v1/s2-urban-overlay').then(r => r.json()).catch(() => null),
    ]);
    if (libResp && Array.isArray(libResp.battles)) {
      battlePlansLibrary = libResp.battles;
    }
    if (sopResp && Array.isArray(sopResp.sops)) {
      doctrinalSopCatalog = sopResp.sops;
    }
    document.getElementById('gpuChip').textContent = health.gpu_available
      ? `⚡ ${health.gpu_adapter.replace('cardinal-gpu ', '')}`
      : 'CPU Multicore';
    if (health.https_quest3_url) {
      const qEl = document.getElementById('questHttpsLink');
      if (qEl) qEl.textContent = health.https_quest3_url;
    }
    equipmentCatalog = cat.templates || [];
    if (natResp && natResp.database) {
      nationalOrbatDb = natResp.database;
    }
    sandModel.urbanBuildingsDb = bld || { woodlands: [], tuas: [], jb_sentral: [], sg_marina: [], tuas_street: [], johor_peninsular: [] };
    if (infraResp && Array.isArray(infraResp.utilities)) {
      baselineInfrastructureDataset = JSON.parse(JSON.stringify(infraResp));
      infrastructureDataset = infraResp;
      sandModel.setInfrastructureDataset(infrastructureDataset);
      if (currentReq?.scenario) {
        syncInfrastructure3dToNativeOpenXr(currentReq.scenario);
      }
    }
    if (Array.isArray(nestedDemsResp)) {
      sandModel.setNestedDemPatches(nestedDemsResp);
    }
    if (s2OverlayResp && Array.isArray(s2OverlayResp.custom_entries)) {
      s2UrbanOverlayState = s2OverlayResp;
      sandModel.setS2CustomBuildings(s2OverlayResp.custom_entries);
    }
    populateCatalogDropdown();
    initNationalOrbatAndAtlasUi();
  } catch (err) {
    console.warn('Metadata init warning:', err);
  }

  await refreshCareerProfile();
  connectColocationWs();
  await loadCampaignList();
  initBattleSetupWizardUi();
  initThreeModeLaunchAndSimLabUi();
  initEchelonPlanStudioUi();
  initMapGestureNavPadUi();
  initFivePillarPlayerExperienceUi();
  initS2UrbanIntelligenceOverlayUi();
  await initStreamlinedPlayLauncherAndPlannerCoasUi();

  const urlParams = new URLSearchParams(window.location.search);
  const joinRoomParam = (urlParams.get('room') || '').trim();
  const autoXrParam = (urlParams.get('autoxr') || '').trim();
  const modeParam = (urlParams.get('mode') || '').trim().toLowerCase();
  if (joinRoomParam) {
    await applyBattleSetupFromWizard(false, true, false);
    await enterAppMode('multiplayer', { joinRoomCode: joinRoomParam.toUpperCase() });
  } else if (autoXrParam) {
    await applyBattleSetupFromWizard(false, true, false);
    appActiveMode = 'singleplayer';
    syncAppModeTopBadge();
    battlePlanApproved = true;
    updatePlayPauseButton();
  } else if (modeParam === 'planner' || modeParam === 'plan') {
    await applyBattleSetupFromWizard(false, true, false);
    await enterAppMode('planner', { preservePlan: true });
  } else if (modeParam === 'simulation' || modeParam === 'sim') {
    await applyBattleSetupFromWizard(false, true, false);
    await enterAppMode('simulation');
  } else if (modeParam === 'trainer' || modeParam === 'training') {
    await applyBattleSetupFromWizard(false, true, false);
    await enterAppMode('trainer', { preservePlan: true });
  } else if (modeParam === 'multiplayer' || modeParam === 'mp') {
    await applyBattleSetupFromWizard(false, true, false);
    await enterAppMode('multiplayer');
  } else if (modeParam === 'singleplayer' || modeParam === 'sp') {
    await applyBattleSetupFromWizard(false, true, false);
    await enterAppMode('singleplayer');
  } else {
    // Show the 3-Mode Launch Screen immediately while staging the default 3D sand-table terrain behind it
    openAppModeLaunchSelector(true);
    try {
      await applyBattleSetupFromWizard(false, true, false);
    } catch (err) {
      console.warn('Initial background scenario staging warning:', err);
    }
    openAppModeLaunchSelector(true);
  }
}

function syncWsViewerSeat() {
  try {
    if (activeColocationWs && activeColocationWs.readyState === WebSocket.OPEN) {
      activeColocationWs.send(JSON.stringify({
        type: 'set_viewer_seat',
        viewer_seat: mpActiveSeatId || 'blue_bde',
      }));
    }
  } catch (_e) {}
}

function connectColocationWs() {
  try {
    if (activeColocationWs && (activeColocationWs.readyState === WebSocket.OPEN || activeColocationWs.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const seatQ = mpActiveSeatId ? `?viewer_seat=${encodeURIComponent(mpActiveSeatId)}` : '';
    const ws = new WebSocket(`${proto}://${location.host}/v1/ws${seatQ}`);
    activeColocationWs = ws;
    ws.onopen = () => {
      syncWsViewerSeat();
    };
    ws.onclose = () => {
      activeColocationWs = null;
      setTimeout(connectColocationWs, 1800);
    };
    ws.onmessage = async (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'live_game_tick' && hasFiledActiveWar && msg.frame && msg.frame.game_id === activeLiveGameId) {
          ingestLiveTickFrame(msg.frame);
        } else if (msg.type === 's2_urban_overlay_updated') {
          refreshS2UrbanOverlayFromServer();
        } else if (msg.type === 'live_game_order' && hasFiledActiveWar && msg.game_id === activeLiveGameId) {
          if (msg.entry && !liveOrderJournal.some(e => e.seq_no === msg.entry.seq_no)) {
            liveOrderJournal.unshift(msg.entry);
            if (liveOrderJournal.length > 35) liveOrderJournal.length = 35;
          }
          if (msg.frame) ingestLiveTickFrame(msg.frame);
          renderLiveOrderJournal();
          syncLiveWarGameChrome();
        } else if (msg.type === 'live_game_forecast' && hasFiledActiveWar && msg.game_id === activeLiveGameId && msg.forecast) {
          await applyForecastOnlyToHud(msg.forecast, false);
        } else if (msg.type === 'kriegsspiel_adjudicated') {
          refreshKriegsspielRoom();
        } else if (msg.type === 'white_cell_inject' && msg.updated_request) {
          setBanner(`🚨 ${msg.announcement}`);
          setTimeout(() => setBanner(''), 7000);
          await loadMonteCarloRequestObject(msg.updated_request);
        } else if (msg.type === 'mp_teammate_pose') {
          if (msg.client_id && msg.client_id === mpClientSessionId) return;
          const pKey = msg.peer_id || msg.client_id || msg.seat_id;
          if (!pKey) return;
          alliedRemotePeersByKey.set(pKey, {
            peerId: pKey,
            clientId: msg.client_id || '',
            roomId: msg.room_id || '',
            seatId: msg.seat_id || 'blue_bde',
            faction: Number(msg.faction ?? 0),
            callsign: msg.callsign || 'Ally',
            billet: msg.billet || '',
            deviceKind: msg.device_kind || 'desktop_2d',
            headL: Array.isArray(msg.head_l) ? msg.head_l : [0, 0.5, -0.82],
            headYaw: Number(msg.head_yaw ?? Math.PI),
            headPitch: Number(msg.head_pitch ?? -0.32),
            lHand: Array.isArray(msg.l_hand) ? msg.l_hand : null,
            rHand: Array.isArray(msg.r_hand) ? msg.r_hand : null,
            aimXY: Array.isArray(msg.aim_xy) ? msg.aim_xy : null,
            updatedMs: Date.now(),
          });
        } else if (msg.type === 'mp_tactical_ping') {
          if (msg.client_id && msg.client_id === mpClientSessionId) return;
          if (mpRoomState && msg.room_id && msg.room_id !== mpRoomState.room_id) return;
          const vis = resolveCoalitionSeatVisual(msg.seat_id);
          const nowWall = Date.now();
          alliedTacticalPings.push({
            id: `rping_${nowWall}_${Math.random().toString(36).slice(2, 6)}`,
            seatId: msg.seat_id || 'blue_bde',
            faction: Number(msg.faction ?? 0),
            callsign: msg.callsign || vis.shortBillet,
            label: msg.label || 'WATCH SECTOR',
            wx: Number(msg.wx || 0),
            wy: Number(msg.wy || 0),
            colorHex: vis.hex,
            rgb: vis.rgb,
            createdMs: nowWall,
            expiresMs: nowWall + 6500,
          });
          sandModel.spawnCommandRipple(Number(msg.wx || 0), Number(msg.wy || 0), 0x38bdf8);
          battleAudio.playUiPing(1240);
          setBanner(`📍 ALLIED PING FROM ${(msg.callsign || vis.shortBillet).toUpperCase()}: ${msg.label || 'WATCH SECTOR'}`);
          setTimeout(() => setBanner(''), 4200);
        } else if (msg.type === 'mp_teammate_leave') {
          if (msg.peer_id) alliedRemotePeersByKey.delete(msg.peer_id);
        } else if (
          msg.type === 'mp_room_updated' ||
          msg.type === 'mp_orders_filed' ||
          msg.type === 'mp_support_update' ||
          msg.type === 'mp_room_adjudicated'
        ) {
          if (
            document.getElementById('mpModal')?.style.display === 'block' ||
            document.getElementById('appModeLaunchOverlay')?.style.display === 'flex'
          ) {
            refreshMpLobbyDiscovery();
          }
          if (mpRoomState && msg.room_id === mpRoomState.room_id) {
            if (msg.type === 'mp_orders_filed' && msg.summary) {
              setBanner(`📡 TOC NET: ${msg.summary}`);
              setTimeout(() => setBanner(''), 4200);
            } else if (msg.type === 'mp_support_update' && msg.request) {
              setBanner(`📻 RADIO NET [${msg.request.status}]: ${msg.request.decision_reason}`);
              battleAudio.playUiPing(960);
              setTimeout(() => setBanner(''), 4800);
            } else if (msg.type === 'mp_room_adjudicated') {
              setBanner(`🚀 MULTIPLAYER WAR LAUNCHED (${msg.room_id}) — Entering synchronized battlefield!`);
              battleAudio.playUiPing(1120);
              setTimeout(() => setBanner(''), 4800);
            }
            await refreshActiveMpRoom(msg.type === 'mp_room_adjudicated');
          }
        }
      } catch (_) {}
    };
  } catch (_) {}
}

function stampOriginalUnitStrengths(reqObj, resetBaseline = false) {
  if (!reqObj?.scenario?.units) return;
  if (resetBaseline) {
    liveOriginalStrengthByUnitId = new Map();
    liveOriginalAmmoByUnitId = new Map();
    liveOriginalFuelByUnitId = new Map();
    reqObj.scenario.units.forEach(u => {
      liveOriginalStrengthByUnitId.set(u.unit_id, u.initial_strength);
      liveOriginalAmmoByUnitId.set(u.unit_id, Math.max(20, u.ammo_stock || 100));
      liveOriginalFuelByUnitId.set(u.unit_id, Math.max(20, u.fuel_stock || 100));
    });
  }
  reqObj.scenario.units.forEach(u => {
    const orig = liveOriginalStrengthByUnitId.get(u.unit_id) ?? u.initial_strength;
    const origA = liveOriginalAmmoByUnitId.get(u.unit_id) ?? Math.max(20, u.ammo_stock || 100);
    const origF = liveOriginalFuelByUnitId.get(u.unit_id) ?? Math.max(20, u.fuel_stock || 100);
    if (!liveOriginalStrengthByUnitId.has(u.unit_id)) {
      liveOriginalStrengthByUnitId.set(u.unit_id, orig);
    }
    if (!liveOriginalAmmoByUnitId.has(u.unit_id)) {
      liveOriginalAmmoByUnitId.set(u.unit_id, origA);
    }
    if (!liveOriginalFuelByUnitId.has(u.unit_id)) {
      liveOriginalFuelByUnitId.set(u.unit_id, origF);
    }
    u.original_initial_strength = orig;
    u.original_ammo_stock = origA;
    u.original_fuel_stock = origF;
  });
}

function getResolvedVerdictInfo(frame = liveCurrTickFrame) {
  const aar = frame?.after_action_review || null;
  if (aar && (aar.verdict === 'VICTORY' || aar.verdict === 'DEFEAT')) {
    return {
      isVictory: aar.verdict === 'VICTORY',
      verdict: aar.verdict,
      grade: aar.letter_grade || (aar.verdict === 'VICTORY' ? 'A' : 'D'),
      score: Math.round(Number(aar.overall_score || 0)),
      stars: Number(aar.stars_earned || 0),
    };
  }
  if (frame?.outcome_verdict === 'VICTORY' || frame?.outcome_verdict === 'DEFEAT') {
    const won = frame.outcome_verdict === 'VICTORY';
    return { isVictory: won, verdict: frame.outcome_verdict, grade: won ? 'B' : 'D', score: won ? 75 : 38, stars: won ? 2 : 0 };
  }
  const won = !!(frame?.mission_succeeded);
  return { isVictory: won, verdict: won ? 'VICTORY' : 'DEFEAT', grade: won ? 'B' : 'D', score: won ? 75 : 38, stars: won ? 2 : 0 };
}

function syncLiveWarGameChrome() {
  const seq = liveCurrTickFrame?.last_seq_no ?? 0;
  const gid = activeLiveGameId || 'WAR-LIVE';
  const banner = liveCurrTickFrame?.status_banner || '';
  const seedMatch = banner.match(/SEED\s+#([0-9A-Fa-f]+)/);
  const seedTag = seedMatch
    ? ` · 🎲 #${seedMatch[1].toUpperCase()}`
    : (currentReq?.master_seed ? ` · 🎲 #${(Number(currentReq.master_seed) & 0xFFFF).toString(16).toUpperCase().padStart(4, '0')}` : '');
  const markovStep = liveCurrTickFrame?.markov_step_count ?? 0;
  const botOoda = liveCurrTickFrame?.bot_ooda_actions_count ?? 0;
  const markovTag = markovStep > 0 ? ` · ΔS#${markovStep}${botOoda > 0 ? ` · 🤖${botOoda}` : ''}` : '';
  const draftBadge = currentDraftPlanId ? ` #${currentDraftPlanId}` : '';
  const vInfo = getResolvedVerdictInfo(liveCurrTickFrame);
  const statusMap = {
    0: { txt: `📝 DRAFT PLAN${draftBadge} (UNFILED)${seedTag}`, bg: 'rgba(56,189,248,0.16)', bd: '#38bdf8', fg: '#bae6fd' },
    1: { txt: `⚔️ ${gid} LIVE${markovTag} · SEQ #${seq}${seedTag}`, bg: 'rgba(239,68,68,0.22)', bd: '#f87171', fg: '#fecaca' },
    2: { txt: `⏸ ${gid} PAUSED${markovTag} · SEQ #${seq}${seedTag}`, bg: 'rgba(234,179,8,0.20)', bd: '#facc15', fg: '#fef08a' },
    3: vInfo.isVictory
      ? { txt: `🏆 VICTORY (${vInfo.grade} · ${vInfo.score}/100) · AAR 📋`, bg: 'rgba(16,185,129,0.24)', bd: '#34d399', fg: '#6ee7b7' }
      : { txt: `💀 DEFEAT (${vInfo.grade} · ${vInfo.score}/100) · AAR 📋`, bg: 'rgba(220,38,38,0.25)', bd: '#f87171', fg: '#fecaca' },
  };
  const st = statusMap[liveGameStatus] || statusMap[0];
  ['liveWarStatusChip', 'bottomLiveDbChip'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = st.txt;
    el.style.background = st.bg;
    el.style.borderColor = st.bd;
    el.style.color = st.fg;
    el.style.cursor = liveGameStatus === 3 ? 'pointer' : '';
  });
  updatePlayPauseButton();
}

function spawnFloatingCombatTag(wx, wy, text, fgColor = '#ffffff', bgColor = 'rgba(15, 23, 42, 0.88)') {
  const layer = document.getElementById('combatFloatLayer');
  if (!layer || sandModel.renderer.xr.isPresenting) return;
  if (layer.childElementCount > 18) {
    layer.firstElementChild?.remove();
  }
  const p = sandModel.worldToTable(wx, wy);
  p.y += 0.036;
  const scr = projectToScreen(p);
  if (!scr) return;
  const el = document.createElement('div');
  el.className = 'combat-float-tag';
  el.textContent = text;
  el.style.left = `${scr.x}px`;
  el.style.top = `${scr.y}px`;
  el.style.color = fgColor;
  el.style.background = bgColor;
  el.style.border = `1px solid ${fgColor}`;
  layer.appendChild(el);
  setTimeout(() => el.remove(), 1400);
}

function showEndOfBattleMatchOverlay(frame, recordCareer = true) {
  const overlay = document.getElementById('matchResultOverlay');
  if (!overlay || !currentReq || !frame) return;

  const aar = frame.after_action_review || null;
  const vInfo = getResolvedVerdictInfo(frame);
  const isVictory = vInfo.isVictory;

  // Use authoritative server percentages (immune to client FOW scrubbing of Tier-0 concealed enemy units!)
  const bluePct = aar
    ? Math.round(aar.friendly_survival_pct)
    : Math.max(0, Math.min(100, Math.round(frame.blue_strength_pct ?? 50)));
  const blueCasPct = aar
    ? Math.round(aar.friendly_casualties_pct)
    : Math.max(0, 100 - bluePct);
  const redLostPct = aar
    ? Math.round(aar.enemy_neutralized_pct)
    : Math.max(0, Math.min(100, Math.round(100 - (frame.red_strength_pct ?? 50))));
  const exchangeRatio = aar
    ? Number(aar.force_exchange_ratio || 0).toFixed(1)
    : (redLostPct / Math.max(3, blueCasPct)).toFixed(1);
  const overallScore = aar ? Number(aar.overall_score || 0).toFixed(1) : String(vInfo.score);
  const letterGrade = aar ? (aar.letter_grade || vInfo.grade) : vInfo.grade;
  const stars = aar ? Number(aar.stars_earned || 0) : vInfo.stars;
  const durStr = aar?.duration_label || formatClock(frame.sim_time_sec || 0);

  overlay.style.borderColor = isVictory ? '#34d399' : '#f87171';
  const outEl = document.getElementById('mrOutcomeBanner');
  if (outEl) {
    outEl.textContent = isVictory ? '🏆 VICTORY!' : '💀 DEFEAT';
    outEl.style.color = isVictory ? '#facc15' : '#f87171';
  }
  const headEl = document.getElementById('mrHeadlineSub');
  if (headEl) {
    headEl.textContent = aar?.headline || (isVictory ? 'OBJECTIVE SECURED & CONSOLIDATED' : 'MISSION OBJECTIVE NOT ACHIEVED');
    headEl.style.color = isVictory ? '#6ee7b7' : '#fca5a5';
  }
  const scoreEl = document.getElementById('mrOverallScoreVal');
  if (scoreEl) {
    scoreEl.innerHTML = `${overallScore}<span style="font-size:11px; color:#94a3b8;">/100</span>`;
  }
  const gradeEl = document.getElementById('mrGradeBadge');
  if (gradeEl) {
    gradeEl.textContent = letterGrade;
    gradeEl.style.background = isVictory ? 'rgba(16,185,129,0.24)' : 'rgba(220,38,38,0.24)';
    gradeEl.style.borderColor = isVictory ? '#34d399' : '#f87171';
    gradeEl.style.color = isVictory ? '#6ee7b7' : '#fca5a5';
  }
  document.getElementById('mrStarsRow').textContent = starsString(stars);

  const sumEl = document.getElementById('mrSummaryText');
  if (sumEl) {
    sumEl.textContent = aar?.outcome_summary || frame.outcome_reason || frame.status_banner || (
      isVictory ? 'Friendly forces seized & consolidated the objective!' : 'Battle horizon expired before objective consolidation.'
    );
    sumEl.style.borderLeftColor = isVictory ? '#34d399' : '#f87171';
  }

  document.getElementById('mrBlueForceVal').textContent = `${bluePct}%`;
  const casEl = document.getElementById('mrBlueCasSub');
  if (casEl) casEl.textContent = `Casualties: ${blueCasPct}%`;

  document.getElementById('mrRedLossVal').textContent = `${redLostPct}%`;
  const exEl = document.getElementById('mrExchangeSub');
  if (exEl) exEl.textContent = `Exchange Ratio: ${exchangeRatio}:1`;

  document.getElementById('mrDurationVal').textContent = durStr;
  const dlSubEl = document.getElementById('mrDeadlineSub');
  if (dlSubEl) {
    dlSubEl.textContent = aar?.deadline_status_label || (frame.enemy_consolidated ? 'Deadline Exceeded' : 'Within Window');
    dlSubEl.style.color = (aar ? aar.deadline_met : !frame.enemy_consolidated) ? '#6ee7b7' : '#fca5a5';
  }

  const objCtrlEl = document.getElementById('mrObjControlVal');
  if (objCtrlEl) {
    objCtrlEl.textContent = aar?.objective_control_label || (isVictory ? 'Primary Objective Seized' : 'Objective Not Consolidated');
    objCtrlEl.style.color = (aar ? aar.objective_secured : isVictory) ? '#6ee7b7' : '#fca5a5';
  }

  const susEl = document.getElementById('mrSustainVal');
  if (susEl) {
    susEl.textContent = aar
      ? `🔶 ${Math.round(aar.avg_ammo_remaining_pct)}% · ⛽ ${Math.round(aar.avg_fuel_remaining_pct)}% · ⚡ ${Math.max(0, 100 - Math.round(aar.avg_fatigue_pct))}%`
      : 'Logistics Logged';
  }

  const intEl = document.getElementById('mrIntelC2Val');
  if (intEl) {
    intEl.textContent = aar
      ? `👁️ ${aar.enemy_contacts_discovered}/${aar.total_enemy_units} · 📜 ${aar.orders_issued_count} Ord · 🚁 ${aar.reinforcements_called} QRF`
      : `📜 ${frame.last_seq_no || 0} Orders`;
  }

  const pBarsEl = document.getElementById('mrPrincipleBars');
  if (pBarsEl) {
    const pillars = aar?.principle_scores || [];
    pBarsEl.innerHTML = pillars.map(p => {
      const sc = Math.max(0, Math.min(100, Math.round(p.score || 0)));
      const col = sc >= 75 ? '#34d399' : (sc >= 50 ? '#facc15' : '#ef4444');
      return `
        <div style="margin-bottom:6px;">
          <div style="display:flex; justify-content:space-between; font-size:9.8px; font-weight:700; color:#e2e8f0;">
            <span>${p.principle}</span>
            <span style="font-family:var(--mono); color:${col};">${sc}/100 (${p.status})</span>
          </div>
          <div class="pbar-track" style="height:5px; margin:2px 0;">
            <div class="pbar-fill" style="width:${sc}%; background:${col};"></div>
          </div>
          <div style="font-size:8.9px; color:#94a3b8; line-height:1.28;">${p.critique || ''}</div>
        </div>
      `;
    }).join('');
  }

  const hlEl = document.getElementById('mrHighlightsList');
  if (hlEl) {
    const list = aar?.key_highlights || [
      `⚔️ Friendly ${bluePct}% intact vs ${redLostPct}% enemy neutralized.`,
      `⏱️ Completed at ${durStr}.`,
    ];
    hlEl.innerHTML = list.map(item => `<div style="margin-bottom:3px;">• ${item}</div>`).join('');
  }

  const lesEl = document.getElementById('mrLessonBox');
  if (lesEl) {
    lesEl.textContent = aar?.primary_lesson_learned || (
      isVictory
        ? 'Synchronized fires, smoke, and flanking maneuver dislocated the defender ahead of consolidation.'
        : 'Bypass frontal kill-zones via coastal/flanking routes and mask crossings with Smoke (-72% enemy fire).'
    );
  }

  // v10.1 Battle Plan Origin vs. Enemy Battle Plan Difficulty & Weighted Leadership Points
  const planOrigin = (aar?.plan_origin || currentReq.plan?.plan_origin || 'TEMPLATE').toUpperCase();
  const planName = aar?.battle_plan_name || currentReq.plan?.coa_name || 'Doctrinal Operational Plan';
  const enemyPlanName = aar?.enemy_plan_name || currentReq.scenario?.enemy_plan_name || 'Standard Sector Defense';
  const enemyDiffLbl = aar?.enemy_difficulty_label || currentReq.scenario?.enemy_difficulty_label || 'MODERATE';
  const enemyDiffTier = Number(aar?.enemy_difficulty_tier || currentReq.scenario?.enemy_difficulty_tier || 2);
  const diffMult = Number(aar?.difficulty_multiplier || currentReq.scenario?.enemy_difficulty_multiplier || 1.0);
  const leadershipPts = aar?.leadership_points
    ? Number(aar.leadership_points)
    : Math.round(Number(overallScore || 0) * diffMult * (isVictory ? 10.0 : 3.5));

  const mrPlanNameEl = document.getElementById('mrPlanNameLbl');
  if (mrPlanNameEl) mrPlanNameEl.textContent = planName;
  const mrOrigEl = document.getElementById('mrPlanOriginBadge');
  if (mrOrigEl) {
    mrOrigEl.className = `origin-badge origin-${planOrigin}`;
    mrOrigEl.textContent = formatPlanOriginBadgeText(planOrigin);
  }
  const mrEnemyPlanEl = document.getElementById('mrEnemyPlanLbl');
  if (mrEnemyPlanEl) mrEnemyPlanEl.textContent = enemyPlanName;
  const mrDiffEl = document.getElementById('mrEnemyDiffBadge');
  if (mrDiffEl) {
    mrDiffEl.className = `diff-badge diff-tier-${Math.max(1, Math.min(5, enemyDiffTier))}`;
    mrDiffEl.textContent = `${enemyDiffLbl} ${diffMult.toFixed(2)}×`;
  }
  const mrPtsEl = document.getElementById('mrLeadershipPtsVal');
  if (mrPtsEl) mrPtsEl.textContent = leadershipPts.toLocaleString();

  renderAarTurningPointBookmarks(isVictory);
  overlay.style.display = 'block';
  syncNativeOpenXrViewFlagsNow(true);
  startAarVideoDebriefing({
    aar,
    isVictory,
    overallScore,
    letterGrade,
    leadershipPts,
    bluePct,
    redLostPct,
    exchangeRatio,
    durStr,
    planName,
    enemyDiffLbl,
  });
  if (!recordCareer) return;

  if (isVictory) battleAudio.playVictoryChord(Math.max(1, stars));
  else battleAudio.playUiPing(380);

  const cmdrName = (
    document.getElementById('bsCommanderNameInput')?.value ||
    document.getElementById('mpCallsignInput')?.value ||
    'Commander-1'
  ).trim();
  const bCode = document.getElementById('bsBlueNationSelect')?.value || 'SGP';
  const rCode = document.getElementById('bsRedNationSelect')?.value || 'MYS';

  fetch('/v1/leaderboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      game_id: `${frame.game_id || 'WAR-LIVE'}-${currentReq.master_seed || Date.now()}`,
      commander_name: cmdrName,
      rank_role: currentReq.scenario?.opord?.command_role_title || localSoloRoleTitle || 'Commander',
      scenario_id: currentReq.scenario?.scenario_id || 'live_wargame',
      scenario_title: currentReq.scenario?.title || 'Live Battle',
      blue_nation_code: bCode,
      red_nation_code: rCode,
      battle_plan_name: planName,
      plan_origin: planOrigin,
      plan_synopsis: aar?.plan_synopsis || `${(currentReq.plan?.sync_matrix || []).length} tasks · ${frame.last_seq_no || 0} orders`,
      enemy_plan_name: enemyPlanName,
      enemy_difficulty_label: enemyDiffLbl,
      enemy_difficulty_tier: enemyDiffTier,
      difficulty_multiplier: diffMult,
      verdict: isVictory ? 'VICTORY' : 'DEFEAT',
      raw_battle_score: Number(overallScore || 0),
      leadership_points: leadershipPts,
      friendly_survival_pct: bluePct,
      enemy_neutralized_pct: redLostPct,
      duration_label: durStr,
    }),
  }).catch(() => {});

  fetch('/v1/career/record', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      scenario_id: currentReq.scenario.scenario_id || 'live_wargame',
      scenario_title: currentReq.scenario.title || 'Live Battle',
      stars_earned: stars,
      xp_awarded: isVictory ? 150 + stars * 45 : 45,
      command_score: Math.round(Number(overallScore) || 50),
      win_prob: isVictory ? 1.0 : 0.0,
      medals_unlocked: stars >= 3 ? ['⚡ Decisive AAR Commander'] : [],
    }),
  }).then(r => r.json()).then(prof => {
    careerProfile = prof;
    renderCareerHud();
  }).catch(() => {});
}

function renderLiveOrderJournal() {
  const el = document.getElementById('tocOrderJournalList');
  if (!el) return;
  if (!liveOrderJournal.length) {
    el.innerHTML = hasFiledActiveWar
      ? `<div>#0 [H+00:00] ${activeLiveGameId} Battle Plan filed &amp; war active — issue FRAGOs or radial orders in real time.</div>`
      : `<div>#0 [DRAFT] Pre-battle draft workspace — customize orders or 💾 Save Draft, then 🚀 File Battle Plan to declare war.</div>`;
    return;
  }
  const slice = liveOrderJournal.slice(0, 12);
  el.innerHTML = slice.map((e, idx) =>
    `<div class="journal-item-row" data-jidx="${idx}" title="Hover to highlight unit &amp; target sector on 3D map"><b style="color:#fde047;">#${e.seq_no}</b> [${formatClock(e.submitted_sim_sec)}] <span style="color:#e2e8f0;">${e.summary}</span></div>`
  ).join('');

  el.querySelectorAll('.journal-item-row').forEach(row => {
    const entry = slice[Number(row.dataset.jidx)];
    if (!entry) return;
    row.addEventListener('pointerenter', () => {
      const spec = resolveActionHighlightFromText(
        `${entry.order_kind} ${entry.summary}`,
        entry.unit_id || '',
        entry.target_x_m || 0,
        entry.target_y_m || 0
      );
      setMapActionHighlight(spec);
    });
    row.addEventListener('pointerleave', () => setMapActionHighlight(null));
  });
}

async function syncLiveScenarioUnitsFromServer() {
  if (liveUnitSyncInFlight || !activeLiveGameId) return;
  liveUnitSyncInFlight = true;
  try {
    const viewerQ = mpActiveSeatId ? `?viewer_seat=${encodeURIComponent(mpActiveSeatId)}` : '';
    const resp = await fetch(`/v1/games/${encodeURIComponent(activeLiveGameId)}${viewerQ}`);
    if (resp.ok) {
      const full = await resp.json();
      if (full?.active_request?.scenario?.units) {
        currentReq = full.active_request;
        stampOriginalUnitStrengths(currentReq, (full.tick?.status ?? liveGameStatus) === 0);
        sandModel.scenario = currentReq.scenario;
        sandModel.setActivePlan(currentReq.plan);
        rebuildProjectedMarkers();
        renderCoaStageControls();
      }
    }
  } catch (_) {
  } finally {
    liveUnitSyncInFlight = false;
  }
}

function ingestLiveTickFrame(frame) {
  if (!frame) return;
  if (
    Array.isArray(frame.units) &&
    currentReq?.scenario?.units &&
    frame.units.length !== currentReq.scenario.units.length
  ) {
    syncLiveScenarioUnitsFromServer();
  }
  livePrevTickFrame = liveCurrTickFrame || frame;
  liveCurrTickFrame = frame;
  liveTickArrivedMs = performance.now();
  liveGameStatus = frame.status ?? 0;
  if (typeof frame.speed_multiplier === 'number' && frame.speed_multiplier > 0.1 && Math.abs(frame.speed_multiplier - playbackSpeed) > 0.05) {
    playbackSpeed = frame.speed_multiplier;
    syncSpeedControlsUi();
  }

  if (!branchReplayPreviewMode) {
    isPlaying = (liveGameStatus === 1);
  }
  syncLiveWarGameChrome();
  updateStorylineAndDeadlineHud(frame);
  if (Array.isArray(frame.building_bda)) {
    sandModel.updateBuildingZoomAndBda(null, null, null, frame.building_bda);
    syncBuildingBdaToNativeOpenXr(frame.building_bda);
    refreshS2UrbanBdaCountersUi();
  }

  // Progressive 3-Tier Fog-of-War Intel Discovery + Floating 3D Combat Damage Popups
  if (Array.isArray(frame.units) && currentReq?.scenario?.units) {
    const myFac = getPlayerFaction();
    frame.units.forEach((pose, idx) => {
      const spec = currentReq.scenario.units[idx];
      if (!spec || pose.is_active_on_map === false) return;
      const isEnemy = spec.faction !== myFac;
      const tier = isEnemy
        ? (myFac === 0 ? (pose.intel_tier_blue ?? (pose.detected_by_blue ? 2 : 1)) : (pose.intel_tier_red ?? (pose.detected_by_red ? 2 : 1)))
        : 2;

      if (isEnemy) {
        if (tier >= 2 && pose.strength > 1.0) {
          liveLastKnownEnemyXY.set(spec.unit_id, [pose.pos_x_m, pose.pos_y_m]);
          pose.last_known_x_m = pose.pos_x_m;
          pose.last_known_y_m = pose.pos_y_m;
          if (liveGameStatus === 1 && !liveConfirmedEnemyIds.has(spec.unit_id)) {
            liveConfirmedEnemyIds.add(spec.unit_id);
            const isReinf = String(spec.unit_id || '').startsWith('red_reinf_');
            const discTag = isReinf
              ? '🚨🚁 ENEMY QRF DISCOVERED!'
              : (spec.is_concealed_deployment ? '🚨👁️ HIDDEN ENEMY DISCOVERED!' : '🔭 RECCE CONFIRMED!');
            const discCol = isReinf ? '#fca5a5' : (spec.is_concealed_deployment ? '#fde047' : '#6ee7b7');
            sandModel.spawnCommandRipple(pose.pos_x_m, pose.pos_y_m, isReinf ? 0xef4444 : 0xfacc15);
            spawnFloatingCombatTag(pose.pos_x_m, pose.pos_y_m, discTag, discCol, 'rgba(15, 23, 42, 0.94)');
            battleAudio.playUiPing(isReinf ? 1280 : 1190);
            pushCrisisAlert(discTag, pose.pos_x_m, pose.pos_y_m, isReinf ? '#f87171' : '#facc15');
            recordBattleReplayBookmark(frame.sim_time_sec, `${isReinf ? '🚁' : '🔭'} ${compactUnitCallsign(spec)} Spotted`, pose.pos_x_m, pose.pos_y_m);
          }
        } else if (liveLastKnownEnemyXY.has(spec.unit_id)) {
          const [lx, ly] = liveLastKnownEnemyXY.get(spec.unit_id);
          pose.last_known_x_m = lx;
          pose.last_known_y_m = ly;
        }
      }

      if (liveGameStatus !== 1) return;
      if (isEnemy && fowRole !== 'god' && tier < 2) return;

      const px = pose.pos_x_m ?? pose.x_m ?? spec.pos_x_m;
      const py = pose.pos_y_m ?? pose.y_m ?? spec.pos_y_m;
      const prevStr = livePrevUnitStrengthMap.get(spec.unit_id);
      const curStr = pose.strength;
      if (typeof prevStr === 'number') {
        if (prevStr > 1.2 && curStr <= 1.0) {
          spawnFloatingCombatTag(
            px,
            py,
            `💀 ${spec.faction === 0 ? 'LOST' : 'DESTROYED'}!`,
            spec.faction === 0 ? '#fca5a5' : '#fde047',
            spec.faction === 0 ? 'rgba(127,29,29,0.92)' : 'rgba(6,78,59,0.92)'
          );
          if (spec.faction === myFac) {
            pushCrisisAlert(`💀 ${compactUnitCallsign(spec)} Lost in Action!`, px, py, '#ef4444');
          }
          recordBattleReplayBookmark(
            frame.sim_time_sec,
            `${spec.faction === myFac ? '💀 Lost' : '💥 Destroyed'} ${compactUnitCallsign(spec)}`,
            px,
            py
          );
          livePrevUnitStrengthMap.set(spec.unit_id, curStr);
        } else if (prevStr - curStr >= 5.5) {
          const hitDmg = Math.round(prevStr - curStr);
          spawnFloatingCombatTag(
            px,
            py,
            `-${hitDmg} 💥`,
            spec.faction === 0 ? '#fca5a5' : '#fef08a',
            'rgba(15, 23, 42, 0.88)'
          );
          if (spec.faction === myFac && hitDmg >= 8) {
            pushCrisisAlert(`🚨 ${compactUnitCallsign(spec)} Taking Heavy Fire (-${hitDmg}%)`, px, py, '#f87171');
          }
          spawnMinimapContactPing(px, py, spec.faction === myFac ? '#f87171' : '#facc15');
          livePrevUnitStrengthMap.set(spec.unit_id, curStr);
        }
      } else {
        livePrevUnitStrengthMap.set(spec.unit_id, curStr);
      }
    });
  }
  if (frame.status === 0 && Array.isArray(frame.units) && currentReq?.scenario?.units) {
    resetBattleReplayHistory(frame);
    livePrevUnitStrengthMap.clear();
    liveLastKnownEnemyXY.clear();
    liveConfirmedEnemyIds.clear();
    frame.units.forEach((pose, idx) => {
      const spec = currentReq.scenario.units[idx];
      if (spec) livePrevUnitStrengthMap.set(spec.unit_id, pose.strength);
    });
  } else if (frame.status === 1 || frame.status === 3) {
    captureLiveBattleReplayKeyframe(frame);
  }

  // Show Victory / Defeat Match Result Overlay once when live battle finishes
  if (frame.status === 3) {
    const mKey = `${frame.game_id}:${Math.round(frame.sim_time_sec)}`;
    if (!matchOverlayShownKey) {
      matchOverlayShownKey = mKey;
      showEndOfBattleMatchOverlay(frame);
    }
  } else {
    matchOverlayShownKey = '';
  }

  if (Array.isArray(frame.recent_events) && frame.recent_events.length) {
    const topEv = frame.recent_events[0];
    if (topEv && topEv !== lastLoggedEventStr) {
      lastLoggedEventStr = topEv;
      const ticker = document.getElementById('radioTickerText');
      if (ticker) ticker.textContent = topEv;
      if (tocLogLines[0] !== topEv) {
        tocLogLines.unshift(topEv);
        if (tocLogLines.length > 20) tocLogLines.length = 20;
      }
      if (
        liveGameStatus === 1 &&
        (topEv.includes('SIGINT INTERCEPT:') ||
          topEv.includes('H-HOUR CROSSING LINE OF DEPARTURE') ||
          topEv.includes('DEADLINE EXCEEDED') ||
          topEv.includes('BREACH DEADLINE LOST') ||
          topEv.includes('DEFENSIVE DEADLINE HELD'))
      ) {
        battleAudio.playUiPing(
          topEv.includes('DEADLINE EXCEEDED') || topEv.includes('BREACH DEADLINE LOST') || topEv.includes('APPROVED')
            ? 480
            : 1080
        );
        setBanner(topEv);
        setTimeout(() => setBanner(''), 5200);
      }
      if (
        liveGameStatus === 1 &&
        currentReq?.scenario?.units &&
        (topEv.includes('APPROACH AIR STRIKE') ||
          topEv.includes('APPROACH ARTILLERY') ||
          topEv.includes('Mobile Air Defense intercepted'))
      ) {
        const hitIdx = currentReq.scenario.units.findIndex(u => u.unit_id && topEv.includes(u.unit_id));
        if (hitIdx >= 0) {
          const lp = getLiveUnitPose(hitIdx);
          const u = currentReq.scenario.units[hitIdx];
          const hx = lp ? lp.x : u.pos_x_m;
          const hy = lp ? lp.y : u.pos_y_m;
          if (topEv.includes('Mobile Air Defense intercepted')) {
            sandModel.spawnCommandRipple(hx, hy, 0x38bdf8);
            spawnFloatingCombatTag(hx, hy, '🛡️ SHORAD INTERCEPT!', '#bae6fd', 'rgba(12,74,110,0.92)');
          } else if (topEv.includes('APPROACH AIR STRIKE')) {
            sandModel.spawnCommandRipple(hx, hy, 0xef4444);
            spawnFloatingCombatTag(hx, hy, '✈️ AIR STRIKE!', '#fef08a', 'rgba(153,27,27,0.92)');
          } else {
            sandModel.spawnCommandRipple(hx, hy, 0xf97316);
            spawnFloatingCombatTag(hx, hy, '🚀 ARTY INTERDICTION!', '#fed7aa', 'rgba(124,45,18,0.92)');
          }
        }
      }
    }
  } else if (frame.status_banner && liveGameStatus === 1) {
    const ticker = document.getElementById('radioTickerText');
    if (ticker) ticker.textContent = frame.status_banner;
  }

  // Right-Panel Persistent Ground-Intel Executive Decision Feed (Never pauses combat; retains greyed-out expiry outcomes!)
  renderExecutiveDecisionFeed(frame);
}

function buildLocalDraftPreviewTickFrame(reqObj) {
  const sc = reqObj?.scenario || {};
  const units = Array.isArray(sc.units) ? sc.units : [];
  const poseSamples = units.map(u => {
    const offmap = !!u.is_offmap_reinforcement;
    const concealed = !!u.is_concealed_deployment;
    const isBlue = u.faction === 0;
    const tierBlue = isBlue ? 2 : ((concealed || offmap) ? 0 : 1);
    const tierRed = !isBlue ? 2 : ((concealed || offmap) ? 0 : 1);
    return {
      unit_id: u.unit_id,
      pos_x_m: u.pos_x_m,
      pos_y_m: u.pos_y_m,
      strength: offmap ? 0 : u.initial_strength,
      ammo: u.ammo_stock ?? 100,
      fuel: u.fuel_stock ?? 100,
      intercepts_left: u.intercept_capacity ?? 0,
      fatigue_pct: u.initial_fatigue_pct ?? 0,
      entrench_pct: 0,
      suppression: 0,
      active_task_id: '',
      detected_by_blue: isBlue,
      detected_by_red: !isBlue,
      is_active_on_map: !offmap,
      intel_tier_blue: tierBlue,
      intel_tier_red: tierRed,
      last_known_x_m: u.pos_x_m,
      last_known_y_m: u.pos_y_m,
      observed_activity: (!isBlue && tierBlue === 1)
        ? 'S2 Pre-Battle Estimate (Await Forward Recce / Visual Contact)'
        : 'Assembly / Pre-Battle Readiness',
    };
  });
  return {
    game_id: activeLiveGameId || 'WAR-LIVE',
    status: 0,
    sim_time_sec: 0,
    total_horizon_sec: Math.max(60, Number(reqObj?.horizon_sec || 3600)),
    speed_multiplier: playbackSpeed,
    last_seq_no: 0,
    rolling_win_probability: 0.5,
    blue_strength_pct: 100,
    red_strength_pct: 100,
    supply_integrity_pct: 100,
    blue_reinforcements_available: 2,
    red_reinforcements_committed: 0,
    is_pre_h_recce_phase: (Number(sc.pre_h_recce_duration_sec || 0) > 0.5),
    enemy_consolidated: false,
    consolidation_deadline_sec: Number(sc.storyline?.consolidation_deadline_sec || 0),
    consolidation_remaining_sec: Number(sc.storyline?.consolidation_deadline_sec || 0),
    war_clock_label: Number(sc.pre_h_recce_duration_sec || 0) > 0.5 ? 'H-RECCE' : 'H+00:00',
    status_banner: '📝 DRAFT BATTLE PLAN (UNFILED) — Save draft or click File Battle Plan to formally declare & immediately start the war.',
    active_decision_point: null,
    dp_window_remaining_real_sec: 0,
    dp_window_progress_pct: 0,
    decision_feed: [],
    outcome_verdict: '',
    outcome_reason: '',
    mission_succeeded: false,
    after_action_review: null,
    markov_step_count: 0,
    bot_ooda_actions_count: 0,
    recent_events: [],
    units: poseSamples,
  };
}

async function createOrStageLiveGame(reqObj) {
  if (!reqObj) return;
  // v11.0 Strict Architectural Separation:
  // Pre-battle setup & plan editing remain 100% in local Draft Planning Mode (zero /v1/games active war created!).
  // An active war is ONLY created & immediately started when the player formally files their Battle Plan (/v1/battles/file-plan).
  hasFiledActiveWar = false;
  branchReplayPreviewMode = false;
  dismissedLiveDpIds.clear();
  triggeredDpIds.clear();
  lastDecisionFeedStructureKey = '__RESET__';
  closeFragoOrderPopup();
  matchOverlayShownKey = '';
  livePrevUnitStrengthMap.clear();
  liveLastKnownEnemyXY.clear();
  liveConfirmedEnemyIds.clear();
  const mrEl = document.getElementById('matchResultOverlay');
  if (mrEl) mrEl.style.display = 'none';
  stampOriginalUnitStrengths(reqObj, true);

  activeLiveGameId = (mpRoomState && mpRoomState.room_id)
    ? mpRoomState.room_id.trim().toUpperCase()
    : 'WAR-LIVE';

  if (speedModeMatch) {
    playbackSpeed = computeMatchTempoSpeed(reqObj);
  }
  syncSpeedControlsUi();
  document.getElementById('simTimingLabel').textContent =
    playbackSpeed === 1 ? '⏱️ 1:1 REAL-TIME' : (speedModeMatch ? `🎮 MATCH TEMPO (${playbackSpeed}×)` : `⏩ ${playbackSpeed}× REAL-TIME`);

  const draftTick = buildLocalDraftPreviewTickFrame(reqObj);
  liveOrderJournal = [];
  livePrevTickFrame = draftTick;
  liveCurrTickFrame = draftTick;
  liveTickArrivedMs = performance.now();
  liveGameStatus = 0;
  isPlaying = false;
  renderLiveOrderJournal();
  syncLiveWarGameChrome();
  updateTocWingDashboards([]);
}

async function fileBattlePlanAndStartWar(reqObj = currentReq) {
  if (!reqObj) return null;
  branchReplayPreviewMode = false;
  dismissedLiveDpIds.clear();
  triggeredDpIds.clear();
  lastDecisionFeedStructureKey = '__RESET__';
  closeFragoOrderPopup();
  matchOverlayShownKey = '';
  livePrevUnitStrengthMap.clear();
  liveLastKnownEnemyXY.clear();
  liveConfirmedEnemyIds.clear();
  const mrEl = document.getElementById('matchResultOverlay');
  if (mrEl) mrEl.style.display = 'none';
  stampOriginalUnitStrengths(reqObj, true);

  activeLiveGameId = (mpRoomState && mpRoomState.room_id)
    ? mpRoomState.room_id.trim().toUpperCase()
    : 'WAR-LIVE';
  const netMode = mpRoomState ? (mpSelectedMode || 'SINGLE_PLAYER') : 'SINGLE_PLAYER';
  const fowOn = !!(document.getElementById('chkMpFow')?.checked) || netMode === 'GLOBAL_WAN';
  const commanderName = (
    document.getElementById('bsCommanderNameInput')?.value ||
    document.getElementById('mpCallsignInput')?.value ||
    localSoloRoleTitle ||
    'Commander'
  ).trim();

  const resp = await fetch('/v1/battles/file-plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      game_id: activeLiveGameId,
      commander_name: commanderName,
      network_mode: netMode,
      fow_anti_cheat_enabled: fowOn,
      speed_multiplier: playbackSpeed,
      realtime_clock_mode: true,
      battle_plan_request: reqObj,
    }),
  });
  if (!resp.ok) {
    const errTxt = await resp.text();
    setBanner(`⚔️ Failed to file Battle Plan: ${errTxt}`);
    setTimeout(() => setBanner(''), 4200);
    return null;
  }
  const full = await resp.json();
  hasFiledActiveWar = true;
  if (full.active_request) {
    currentReq = full.active_request;
    stampOriginalUnitStrengths(currentReq, false);
    sandModel.scenario = currentReq.scenario;
    sandModel.setNightVisionMode(!!currentReq.scenario.is_night_operations);
    sandModel.setActivePlan(currentReq.plan);
  }
  liveOrderJournal = full.order_journal || [];
  ingestLiveTickFrame(full.tick);
  renderLiveOrderJournal();
  syncLiveWarGameChrome();
  updateTocWingDashboards([]);
  return full;
}

async function attachToExistingLiveGame(gameId) {
  const gid = (gameId || 'WAR-LIVE').trim().toUpperCase();
  syncWsViewerSeat();
  const viewerQ = mpActiveSeatId ? `?viewer_seat=${encodeURIComponent(mpActiveSeatId)}` : '';
  const resp = await fetch(`/v1/games/${encodeURIComponent(gid)}${viewerQ}`);
  if (!resp.ok) return false;
  const full = await resp.json();
  activeLiveGameId = gid;
  hasFiledActiveWar = true;
  branchReplayPreviewMode = false;
  liveOrderJournal = full.order_journal || [];
  livePrevTickFrame = full.tick;
  liveCurrTickFrame = full.tick;
  liveTickArrivedMs = performance.now();
  liveGameStatus = full.tick?.status ?? 0;
  isPlaying = (liveGameStatus === 1);
  renderLiveOrderJournal();
  syncLiveWarGameChrome();
  if (full.latest_forecast) {
    await applyForecastOnlyToHud(full.latest_forecast, false);
  }
  return true;
}

async function controlLiveGame(action, speedMult = playbackSpeed) {
  branchReplayPreviewMode = false;
  const act = String(action || '').trim().toUpperCase();
  if (!hasFiledActiveWar) {
    if (act === 'LAUNCH') {
      const filed = await fileBattlePlanAndStartWar(currentReq);
      return filed?.tick || null;
    }
    if (act === 'RESET') {
      await createOrStageLiveGame(currentReq);
      return liveCurrTickFrame;
    }
    // SPEED / SOLO_FREEZE while still in unfiled Draft Planning Mode stay purely local
    if (liveCurrTickFrame) {
      liveCurrTickFrame.speed_multiplier = speedMult;
    }
    syncLiveWarGameChrome();
    return liveCurrTickFrame;
  }
  const resp = await fetch(`/v1/games/${encodeURIComponent(activeLiveGameId)}/control`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action,
      speed_multiplier: speedMult,
    }),
  });
  if (!resp.ok) {
    const errTxt = await resp.text();
    setBanner(`⚔️ ${errTxt}`);
    setTimeout(() => setBanner(''), 3800);
    return null;
  }
  const tick = await resp.json();
  if (action === 'RESET') {
    liveOrderJournal = [];
    triggeredDpIds.clear();
    dismissedLiveDpIds.clear();
    liveLastKnownEnemyXY.clear();
    liveConfirmedEnemyIds.clear();
    renderLiveOrderJournal();
  }
  ingestLiveTickFrame(tick);
  return tick;
}

async function applyDraftOrderLocally(partialOrder) {
  if (!currentReq) return null;
  const kind = String(partialOrder.order_kind || 'MOVE_ATTACK').toUpperCase();
  const plan = currentReq.plan || (currentReq.plan = { coa_name: 'Draft Battle Plan', sync_matrix: [] });
  if (!Array.isArray(plan.sync_matrix)) plan.sync_matrix = [];
  const sc = currentReq.scenario;

  if (kind === 'STAFF_AUTOMATION' && partialOrder.staff_automation) {
    const resp = await fetch('/v1/automate-plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        staff_automation: partialOrder.staff_automation,
        current_request: currentReq,
      }),
    });
    if (resp.ok) {
      const autoRes = await resp.json();
      if (autoRes?.updated_request) {
        currentReq = autoRes.updated_request;
      }
    }
  } else if (kind === 'PLAYBOOK' && partialOrder.playbook_id) {
    const resp = await fetch('/v1/apply-playbook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playbook_id: partialOrder.playbook_id,
        current_request: currentReq,
      }),
    });
    if (resp.ok) {
      const pbRes = await resp.json();
      if (pbRes?.updated_request) {
        currentReq = pbRes.updated_request;
      }
    }
  } else if (kind === 'VOICE_INTENT' && partialOrder.frago_text) {
    const resp = await fetch('/v1/parse-intent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        raw_text: partialOrder.frago_text,
        current_request: currentReq,
      }),
    });
    if (resp.ok) {
      const parsed = await resp.json();
      if (Array.isArray(parsed?.generated_tasks) && parsed.generated_tasks.length) {
        plan.sync_matrix.push(...parsed.generated_tasks);
      }
    }
  } else if (kind === 'TOGGLE_POSTURE') {
    const pk = String(partialOrder.posture_key || '').toLowerCase();
    if (pk === 'night') sc.is_night_operations = !sc.is_night_operations;
    else if (pk === 'emcon') plan.emcon_active = !plan.emcon_active;
    else if (pk === 'minefield') sc.minefield_active = !sc.minefield_active;
    else if (pk === 'precision') plan.precision_strike_authorized = !plan.precision_strike_authorized;
  } else if (kind === 'REPOSITION_START') {
    const u = (sc.units || []).find(x => x.unit_id === partialOrder.unit_id);
    if (u) {
      u.pos_x_m = Number(partialOrder.target_x_m) || u.pos_x_m;
      u.pos_y_m = Number(partialOrder.target_y_m) || u.pos_y_m;
    }
  } else if (kind === 'DIG_IN_ALL') {
    const myFac = getPlayerFaction();
    (sc.units || []).filter(u => u.faction === myFac && u.domain <= 1).forEach(u => {
      plan.sync_matrix = plan.sync_matrix.filter(t => t.assigned_unit_id !== u.unit_id);
      plan.sync_matrix.push({
        task_id: `draft_hold_${u.unit_id}`,
        assigned_unit_id: u.unit_id,
        kind: 0,
        earliest_start_sec: 0,
        expected_duration_sec: Math.max(900, Number(currentReq.horizon_sec || 3600)),
        duration_sigma_sec: 15,
        c2_delay_sec: 4,
        target_x_m: u.pos_x_m,
        target_y_m: u.pos_y_m,
        target_unit_id: '',
        depends_on_task_ids: [],
        waypoints_xy_m: [],
      });
    });
  } else {
    const myFac = getPlayerFaction();
    let uid = partialOrder.unit_id || '';
    if (!uid) {
      const candidate = (sc.units || []).find(u =>
        u.faction === myFac &&
        (kind === 'SMOKE_SCREEN' || kind === 'PRECISION_SALVO'
          ? (u.salvo_size > 0 || u.weapon_range_m >= 5000)
          : (kind === 'FORWARD_RECCE' ? (u.sensor_range_m >= 2600 || u.max_speed_kmh >= 40) : true))
      );
      if (candidate) uid = candidate.unit_id;
    }
    if (uid) {
      const taskKindMap = {
        DEFEND_HOLD: 0,
        MOVE_ATTACK: 1,
        ATTACK_UNIT: 1,
        ALL_OUT_ASSAULT: 1,
        OVERWATCH_FIRE: 2,
        PRECISION_SALVO: 4,
        RESUPPLY_CONVOY: 6,
        SMOKE_SCREEN: 8,
        DRONE_SWARM: 9,
        FORWARD_RECCE: 10,
      };
      const tk = taskKindMap[kind] ?? 1;
      if (tk === 0 || tk === 1 || tk === 2 || tk === 10) {
        plan.sync_matrix = plan.sync_matrix.filter(t => !(t.assigned_unit_id === uid && (t.kind === 0 || t.kind === 1)));
      }
      plan.sync_matrix.push({
        task_id: `draft_${kind.toLowerCase()}_${uid}_${plan.sync_matrix.length + 1}`,
        assigned_unit_id: uid,
        kind: tk,
        earliest_start_sec: Math.max(0, Number(partialOrder.execution_delay_sec) || 0),
        expected_duration_sec: tk === 8 ? 220 : 900,
        duration_sigma_sec: 18,
        c2_delay_sec: 5,
        target_x_m: Number(partialOrder.target_x_m) || sc.objective_x_m || 0,
        target_y_m: Number(partialOrder.target_y_m) || sc.objective_y_m || 0,
        target_unit_id: partialOrder.target_unit_id || '',
        depends_on_task_ids: [],
        waypoints_xy_m: Array.isArray(partialOrder.waypoints_xy_m) ? partialOrder.waypoints_xy_m : [],
      });
    }
  }

  if (currentReq.plan && currentReq.plan.plan_origin === 'TEMPLATE' && kind !== 'STAFF_AUTOMATION') {
    currentReq.plan.plan_origin = 'MODIFIED_TEMPLATE';
  }
  stampOriginalUnitStrengths(currentReq, true);
  sandModel.scenario = currentReq.scenario;
  sandModel.setNightVisionMode(!!currentReq.scenario.is_night_operations);
  sandModel.setActivePlan(currentReq.plan);
  const draftTick = buildLocalDraftPreviewTickFrame(currentReq);
  livePrevTickFrame = draftTick;
  liveCurrTickFrame = draftTick;
  liveTickArrivedMs = performance.now();
  liveGameStatus = 0;
  isPlaying = false;
  renderCoaStageControls();
  rebuildProjectedMarkers();
  syncLiveWarGameChrome();
  updateTocWingDashboards([]);
  return {
    tick: draftTick,
    active_request: currentReq,
    latest_forecast: null,
    order_journal: [],
  };
}

async function submitLiveOrder(partialOrder) {
  if (!currentReq) return null;
  branchReplayPreviewMode = false;
  if (!hasFiledActiveWar || liveGameStatus === 0) {
    return await applyDraftOrderLocally(partialOrder);
  }
  const seatId = mpActiveSeatId || '';
  const actorName = (
    document.getElementById('bsCommanderNameInput')?.value ||
    document.getElementById('mpCallsignInput')?.value ||
    localSoloRoleTitle ||
    'Commander'
  ).trim();

  const payload = {
    seat_id: seatId,
    actor_name: actorName,
    order_kind: partialOrder.order_kind || 'MOVE_ATTACK',
    unit_id: partialOrder.unit_id || '',
    target_unit_id: partialOrder.target_unit_id || '',
    target_x_m: Number(partialOrder.target_x_m) || 0,
    target_y_m: Number(partialOrder.target_y_m) || 0,
    waypoints_xy_m: partialOrder.waypoints_xy_m || [],
    playbook_id: partialOrder.playbook_id || '',
    frago_text: partialOrder.frago_text || '',
    posture_key: partialOrder.posture_key || '',
    staff_automation: partialOrder.staff_automation || null,
    decision_id: partialOrder.decision_id || '',
    option_id: partialOrder.option_id || '',
    execution_delay_sec: Number(partialOrder.execution_delay_sec) || 0,
    roe_posture: partialOrder.roe_posture || '',
    approach_geometry: partialOrder.approach_geometry || '',
    coordinate_smoke: !!partialOrder.coordinate_smoke,
  };

  const resp = await fetch(`/v1/games/${encodeURIComponent(activeLiveGameId)}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    const errTxt = await resp.text();
    battleAudio.playUiPing(410);
    setBanner(`🔒 ${errTxt}`);
    setTimeout(() => setBanner(''), 4200);
    return null;
  }

  const full = await resp.json();
  const prevUnitCount = currentReq?.scenario?.units?.length || 0;
  currentReq = full.active_request;
  stampOriginalUnitStrengths(currentReq, (full.tick?.status ?? liveGameStatus) === 0);
  if (localSoloPlayerUnitIds.length > 0 && currentReq?.scenario?.units) {
    const myFac = getPlayerFaction();
    currentReq.scenario.units.forEach(u => {
      if (
        u.faction === myFac &&
        (String(u.unit_id || '').startsWith('blue_reinf_') || String(u.unit_id || '').startsWith('live_')) &&
        !localSoloPlayerUnitIds.includes(u.unit_id)
      ) {
        localSoloPlayerUnitIds.push(u.unit_id);
      }
    });
  }

  sandModel.scenario = currentReq.scenario;
  sandModel.setNightVisionMode(!!currentReq.scenario.is_night_operations);
  sandModel.setActivePlan(currentReq.plan);

  liveOrderJournal = full.order_journal || liveOrderJournal;
  ingestLiveTickFrame(full.tick);
  renderLiveOrderJournal();

  // Surface authentic military order-change battle-process feedback (C2 Delay, Under-Fire Pivot, Cover Break, FDC Lay)
  const latestOrd = liveOrderJournal[0];
  if (latestOrd && full.tick?.status === 1) {
    const uIdx = (currentReq.scenario.units || []).findIndex(u => u.unit_id === latestOrd.unit_id);
    const lp = uIdx >= 0 ? getLiveUnitPose(uIdx) : null;
    const fxX = lp ? lp.x : (latestOrd.target_x_m || currentReq.scenario.objective_x_m);
    const fxY = lp ? lp.y : (latestOrd.target_y_m || currentReq.scenario.objective_y_m);
    const delaySim = Math.max(0, (latestOrd.effective_sim_sec || 0) - (latestOrd.submitted_sim_sec || 0));
    if ((latestOrd.summary || '').includes('⚠️ Under-Fire Pivot')) {
      spawnFloatingCombatTag(fxX, fxY, '⚠️ UNDER-FIRE PIVOT! (Drop Smoke [R])', '#fde047', 'rgba(153,27,27,0.94)');
      setBanner(`⚠️ ${latestOrd.summary}`);
      setTimeout(() => setBanner(''), 4400);
    } else if ((latestOrd.summary || '').includes('⛏️ Broke Cover')) {
      spawnFloatingCombatTag(fxX, fxY, `⛏️ BREAKING COVER & MOUNTING (${Math.round(delaySim)}s)`, '#fcd34d', 'rgba(15,23,42,0.94)');
    } else if ((latestOrd.summary || '').includes('🎯 FDC')) {
      spawnFloatingCombatTag(fxX, fxY, `🎯 FDC LAY (${Math.round(delaySim)}s) → SPLASH`, '#fdba74', 'rgba(15,23,42,0.94)');
    } else if (delaySim >= 3.0) {
      spawnFloatingCombatTag(fxX, fxY, `📻 FRAGO C2 + PIVOT (${Math.round(delaySim)}s)`, '#fde047', 'rgba(15,23,42,0.92)');
    }
  }

  renderCoaStageControls();
  if (currentReq.scenario.units.length !== prevUnitCount) {
    rebuildProjectedMarkers();
  }
  if (selectedUnitIdx >= 0 && currentReq.scenario.units[selectedUnitIdx]) {
    sandModel.showUnitRanges(currentReq.scenario.units[selectedUnitIdx], showEnemyRings);
  }
  await refreshDrapedMap();
  refreshAdvisorBubbles();
  return full;
}

function populateCatalogDropdown(filterNationCode = 'ALL') {
  const sel = document.getElementById('catalogSelect');
  sel.innerHTML = equipmentCatalog.map((t, i) =>
    `<option value="${i}">[${t.nation_code || (t.faction === 0 ? 'BLUE' : 'RED')}] ${t.display_name}</option>`
  ).join('');

  const natFilter = document.getElementById('catalogNationFilter');
  if (natFilter && !natFilter.dataset.bound) {
    const seen = new Map();
    equipmentCatalog.forEach(t => {
      if (t.nation_code && !seen.has(t.nation_code)) {
        seen.set(t.nation_code, t.nation_name || t.nation_code);
      }
    });
    natFilter.innerHTML = `<option value="ALL">🌐 All ${seen.size} Armed Forces (${equipmentCatalog.length} Weapon Systems)</option>`
      + Array.from(seen.entries()).map(([code, name]) => `<option value="${code}">${name}</option>`).join('');
    natFilter.dataset.bound = '1';
    natFilter.addEventListener('change', () => populateCatalogDropdown(natFilter.value));
  }

  const grid = document.getElementById('visualCatalogGrid');
  if (grid) {
    const items = equipmentCatalog
      .map((t, i) => ({ t, i }))
      .filter(({ t }) => filterNationCode === 'ALL' || t.nation_code === filterNationCode);
    if (items.length) {
      sel.value = String(items[0].i);
    }
    grid.innerHTML = items.map(({ t, i }, k) => {
      const ico = unitEmojiForTemplate(t);
      const isRed = t.faction === 1;
      const shortName = t.display_name.replace(/\(.*?\)/g, '').trim().slice(0, 24);
      const invTag = t.active_inventory_count ? ` · Inv:${t.active_inventory_count}` : '';
      return `<div class="unit-pick-card ${isRed ? 'red-u' : ''} ${k === 0 ? 'active' : ''}" data-cat-idx="${i}" title="${t.nation_name || ''} — ${t.system_designation || t.display_name}">
        <span style="font-size:16px;">${ico}</span>
        <div style="overflow:hidden;">
          <div style="font-weight:700; color:${isRed ? '#fca5a5' : '#e0f2fe'}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${shortName}</div>
          <div style="font-size:8.8px; color:var(--muted);">${t.nation_code || ''} · ${(t.weapon_range_m / 1000).toFixed(1)}km${invTag}</div>
        </div>
      </div>`;
    }).join('');
    grid.querySelectorAll('.unit-pick-card').forEach(card => {
      card.addEventListener('click', () => {
        sel.value = card.dataset.catIdx;
        grid.querySelectorAll('.unit-pick-card').forEach(c => c.classList.toggle('active', c === card));
      });
    });
  }
}

async function loadPreset(presetKey) {
  localSoloPlayerUnitIds = [];
  localSoloRoleTitle = '';
  const res = await fetch(`/v1/presets/${presetKey}`);
  const reqObj = await res.json();
  await loadMonteCarloRequestObject(reqObj);
}

async function loadMonteCarloRequestObject(reqObj) {
  isPlaying = false;
  playFrameFloat = 0;
  selectedUnitIdx = -1;
  editingTaskIdx = -1;
  pendingWaypoints = [];
  triggeredDpIds.clear();
  document.getElementById('dpModal').style.display = 'none';
  document.getElementById('unitInspectorCard').style.display = 'none';
  updatePlayPauseButton();

  if (!reqObj.__keepProprietaryTheaterPack && activeProprietaryTheaterPack) {
    resetProprietaryTheaterOverridesState();
  }
  delete reqObj.__keepProprietaryTheaterPack;
  currentReq = reqObj;
  pendingRadialAction = null;
  radialOpenForUnitIdx = -1;
  if (radialMenuEl) radialMenuEl.style.display = 'none';
  document.getElementById('aiParetoResults').innerHTML = '';
  sandModel.setNightVisionMode(!!currentReq.scenario.is_night_operations);
  sandModel.setActivePlan(currentReq.plan);
  syncRoleChrome();
  renderOpordStage();
  renderCoaStageControls();
  renderDecisionPointSummary();

  // Reset camera to Overseeing Giant Sand-Table perspective
  sandModel.camera.position.set(0, 1.06, 1.15);
  controls.target.set(0, 0.02, 0);
  controls.update();

  // Pre-resolve dry-land urban buildings for 1:1 map-relative footprint rendering (ON by default!)
  sandModel.scenario = currentReq.scenario;
  sandModel.setInfraAoScope(infraAoScope, typeof getPlayerFaction === 'function' ? getPlayerFaction() : 0);
  const dryMapBldgs = sandModel.showBuildings
    ? sandModel.resolveActiveUrbanBuildings(currentReq.scenario)
    : null;

  // Stitch real satellite/topo tiles + OSM roads/rail/bridges/CNI + MGRS + FM 1-02.2 tactical graphics & build 3D terrain + Urban Jungle Zones
  let mapCv = await renderDoctrinalMapCanvas({
    scenario: currentReq.scenario,
    plan: currentReq.plan,
    mapStyle,
    heatmapMode: 'none',
    showMgrsGrid,
    showControlGraphics,
    urbanBuildings: dryMapBldgs,
    infraOverlay: showInfraOverlay ? { dataset: infrastructureDataset, flags: infraLayerFlags } : null,
  });
  sandModel.rebuildTerrainAndBuildings(currentReq.scenario, mapCv);
  openXrLastViewportKey = '';
  openXrLastBldgViewportKey = 'full';
  populateS2UrbanZonesDropdownUi();
  populateS2UtilityDropdownUi();
  const visZonesFirstLoad = sandModel.getVisibleUrbanJungleZones();
  if (sandModel.showBuildings && visZonesFirstLoad.length > 0) {
    mapCv = await renderDoctrinalMapCanvas({
      scenario: currentReq.scenario,
      plan: currentReq.plan,
      mapStyle,
      heatmapMode: 'none',
      showMgrsGrid,
      showControlGraphics,
      urbanBuildings: dryMapBldgs,
      urbanZones: visZonesFirstLoad,
      infraOverlay: showInfraOverlay ? { dataset: infrastructureDataset, flags: infraLayerFlags } : null,
    });
    sandModel.updateDrapedTexture(mapCv);
  }
  syncTerrainAndMapToNativeOpenXr(currentReq.scenario, mapCv);
  attachRegionalZoomOutBackdropIfNeeded(currentReq.scenario);
  refreshS2UrbanBdaCountersUi();
  sandModel.showUnitRanges(null, showEnemyRings);
  frameCameraOnBattleSector(currentReq, localSoloPlayerUnitIds);
  rebuildProjectedMarkers();
  await refreshAdvisorBubbles();

  await createOrStageLiveGame(currentReq);
}

async function refreshDrapedMap() {
  if (!currentReq) return;
  const dryMapBldgs = sandModel.showBuildings
    ? sandModel.resolveActiveUrbanBuildings(currentReq.scenario)
    : null;
  const mapCv = await renderDoctrinalMapCanvas({
    scenario: currentReq.scenario,
    plan: currentReq.plan,
    mapStyle,
    heatmapMode,
    latestResponse: latestRes,
    showMgrsGrid,
    showControlGraphics,
    urbanBuildings: dryMapBldgs,
    urbanZones: sandModel.showBuildings ? sandModel.getVisibleUrbanJungleZones() : null,
    infraOverlay: showInfraOverlay ? { dataset: infrastructureDataset, flags: infraLayerFlags } : null,
  });
  sandModel.updateDrapedTexture(mapCv);
  streetLodActiveKey = '';
  scheduleDynamicStreetLodRefresh();
  syncDrapedMapToNativeOpenXr(mapCv);
}

// --- Stage 1: Render Visual Icon Mission Cards + Collapsible 5-Paragraph OPORD ---
function firstSentence(txt, maxLen = 145) {
  if (!txt) return '—';
  const clean = txt.replace(/^MLCOA:\s*/i, '').replace(/^MDCOA:\s*/i, '').trim();
  const dot = clean.indexOf('. ');
  const s = dot > 20 ? clean.slice(0, dot + 1) : clean;
  return s.length > maxLen ? s.slice(0, maxLen - 1) + '…' : s;
}

function updateStorylineAndDeadlineHud(frame = liveCurrTickFrame) {
  const sl = currentReq?.scenario?.storyline || {};
  const codename = sl.operation_codename || 'OPERATION';
  const dlSec = Number(frame?.consolidation_deadline_sec || sl.consolidation_deadline_sec || 0);
  const consolidated = !!(frame?.enemy_consolidated);
  const simNow = Number(frame?.sim_time_sec || 0);
  const dlClockStr = dlSec > 0 ? formatDeadlineClock(dlSec) : '—';

  let dlTag = dlSec > 0 ? `⏳ Beat ${dlClockStr}` : '⏳ Ready';
  let dlCol = '#fef08a';
  let dlBg = 'rgba(234,179,8,0.16)';
  let dlBd = '#facc15';

  if (liveGameStatus === 3 && frame) {
    const vInfo = getResolvedVerdictInfo(frame);
    dlTag = vInfo.isVictory ? `🏆 VICTORY (${vInfo.grade})` : `💀 DEFEAT (${vInfo.grade})`;
    dlCol = vInfo.isVictory ? '#6ee7b7' : '#fecaca';
    dlBg = vInfo.isVictory ? 'rgba(6,78,59,0.48)' : 'rgba(153,27,27,0.52)';
    dlBd = vInfo.isVictory ? '#34d399' : '#f87171';
  } else if (consolidated) {
    dlTag = currentReq?.scenario?.mission_posture === 1
      ? '🛡️ DEADLINE HELD'
      : '🚨 ENEMY CONSOLIDATED!';
    dlCol = currentReq?.scenario?.mission_posture === 1 ? '#6ee7b7' : '#fecaca';
    dlBg = currentReq?.scenario?.mission_posture === 1 ? 'rgba(6,78,59,0.45)' : 'rgba(153,27,27,0.48)';
    dlBd = currentReq?.scenario?.mission_posture === 1 ? '#34d399' : '#f87171';
  } else if (liveGameStatus === 1 && dlSec > 0) {
    const rem = Math.max(0, Math.round(dlSec - simNow));
    const rm = Math.floor(rem / 60);
    const rs = rem % 60;
    const remStr = rm >= 99 ? `${Math.floor(rm / 60)}h${String(rm % 60).padStart(2, '0')}m` : `${String(rm).padStart(2, '0')}:${String(rs).padStart(2, '0')}`;
    dlTag = `⏳ ${remStr} → Consolidate`;
    if (rem <= 180) {
      dlCol = '#fecaca';
      dlBg = 'rgba(185,28,28,0.38)';
      dlBd = '#f87171';
    }
  }

  const topPill = document.getElementById('topStorylinePill');
  if (topPill) {
    topPill.textContent = `📜 ${codename} · ${dlTag}`;
    topPill.style.color = dlCol;
    topPill.style.borderColor = dlBd;
  }
  const botChip = document.getElementById('deadlineHudChip');
  if (botChip) {
    botChip.textContent = dlTag;
    botChip.style.color = dlCol;
    botChip.style.background = dlBg;
    botChip.style.borderColor = dlBd;
  }
  const leftCode = document.getElementById('leftOpCodenameChip');
  if (leftCode) leftCode.textContent = `🎯 ${codename}`;
  const leftDl = document.getElementById('leftDeadlineBadge');
  if (leftDl) {
    leftDl.textContent = dlTag;
    leftDl.style.color = dlCol;
    leftDl.style.borderColor = dlBd;
  }
  const leftObj = document.getElementById('leftObjShortText');
  if (leftObj && sl.primary_objective) {
    leftObj.textContent = sl.primary_objective;
  }
}

function renderOpordStage() {
  const op = currentReq.scenario.opord || {};
  const sl = currentReq.scenario.storyline || {};
  document.getElementById('classBanner').textContent = op.classification_banner || 'UNCLASSIFIED // EXERCISE';
  document.getElementById('opordRole').textContent = op.command_role_title || currentReq.scenario.title;

  const pane1Story = document.getElementById('pane1StorylineBox');
  if (pane1Story) {
    pane1Story.textContent = sl.storyline_narrative || op.higher_hq_mission || currentReq.scenario.description;
  }

  // Visual concise icon cards backed by tailored MissionStorylineSpec
  document.getElementById('visGoalText').textContent =
    sl.primary_objective || firstSentence(op.commanders_intent_end_state || op.higher_hq_mission || currentReq.scenario.description, 155);
  document.getElementById('visThreatText').textContent =
    sl.deadline_consequence || firstSentence(op.situation_enemy_mlcoa || 'Enemy holds primary crossing and counter-attacks with armor.', 165);

  const keyBadges = ['1️⃣', '2️⃣', '3️⃣', '4️⃣'];
  const tasks = (sl.win_criteria_chips && sl.win_criteria_chips.length)
    ? sl.win_criteria_chips
    : ((op.commanders_intent_key_tasks && op.commanders_intent_key_tasks.length)
      ? op.commanders_intent_key_tasks
      : ['Suppress enemy overwatch before crossing', 'Keep a backup reserve ready', 'Secure the objective before enemy consolidates']);
  document.getElementById('visKeysList').innerHTML = tasks.slice(0, 3).map((t, i) => {
    const stripped = t.replace(/^\d+\.\s*/, '');
    return `<div style="margin-bottom:4px;">${sl.win_criteria_chips?.length ? '' : keyBadges[i] + ' '}${firstSentence(stripped, 115)}</div>`;
  }).join('');

  // Full 5-Paragraph OPORD inside collapsible drawer
  document.getElementById('opordHigher').textContent = op.higher_hq_mission || currentReq.scenario.description;
  document.getElementById('opordMlcoa').textContent = op.situation_enemy_mlcoa || 'Enemy defends key terrain along primary approach.';
  document.getElementById('opordMdcoa').textContent = op.situation_enemy_mdcoa || 'Enemy counter-attacks or blows primary crossing.';
  document.getElementById('opordMission').textContent = op.mission_statement || currentReq.scenario.description;
  document.getElementById('opordPurpose').textContent = op.commanders_intent_purpose || 'Seize objective while preserving combat power.';
  document.getElementById('opordKeyTasks').innerHTML = (op.commanders_intent_key_tasks || [])
    .map(t => `<li>${t}</li>`).join('');
  document.getElementById('opordEndState').textContent = op.commanders_intent_end_state || 'Blue forces consolidated on objective; reserve intact.';
  document.getElementById('opordRoe').textContent = op.roe_and_constraints || 'Standard Rules of Engagement in effect.';
  updateCurrentMissionBestBadge();
  updateStorylineAndDeadlineHud();
}

// --- Stage 2: IPB & Terrain (OAKOC) Controls ---
document.querySelectorAll('.map-style-btn').forEach(btn => {
  btn.addEventListener('click', async () => {
    mapStyle = btn.dataset.map;
    document.querySelectorAll('.map-style-btn').forEach(b => b.classList.toggle('btn-active', b === btn));
    await refreshDrapedMap();
  });
});

document.getElementById('chkBuildings').addEventListener('change', async (e) => {
  const nextVis = !!e.target.checked;
  sandModel.setBuildingsVisible(nextVis);
  syncBuildingsVisibleToNativeOpenXr(nextVis);
  document.getElementById('btnCopToggleBuildings')?.classList.toggle('active', nextVis);
  const s2Chk = document.getElementById('chkS2Show3dBuildings');
  if (s2Chk) s2Chk.checked = nextVis;
  await refreshDrapedMap();
});
document.getElementById('chkMgrs').addEventListener('change', async (e) => {
  showMgrsGrid = e.target.checked;
  await refreshDrapedMap();
});
document.getElementById('chkGraphics').addEventListener('change', async (e) => {
  showControlGraphics = e.target.checked;
  await refreshDrapedMap();
});
document.getElementById('chkEnemyRings').addEventListener('change', (e) => {
  showEnemyRings = e.target.checked;
  const selUnit = selectedUnitIdx >= 0 ? currentReq.scenario.units[selectedUnitIdx] : null;
  sandModel.showUnitRanges(selUnit, showEnemyRings);
});

document.querySelectorAll('.heat-btn').forEach(btn => {
  btn.addEventListener('click', async () => {
    heatmapMode = btn.dataset.heat;
    document.querySelectorAll('.heat-btn').forEach(b => b.classList.toggle('btn-active', b === btn));
    await refreshDrapedMap();
  });
});

document.getElementById('btnLosTool').addEventListener('click', () => {
  activeInteraction = activeInteraction === 'los' ? 'none' : 'los';
  setBanner(activeInteraction === 'los'
    ? 'OAKOC 3D LOS SCANNER: Click any terrain crest, building block, or SBF position on the 3D Sand Model'
    : '');
});

document.getElementById('btnClearLos').addEventListener('click', () => {
  activeInteraction = 'none';
  setBanner('');
  sandModel.clearViewshed();
  document.getElementById('losReadout').textContent = 'Viewshed cleared.';
});

document.getElementById('btnGiantView').addEventListener('click', () => {
  document.getElementById('btnGiantView').classList.add('btn-active');
  document.getElementById('btnGroundView').classList.remove('btn-active');
  sandModel.camera.position.set(0, 1.06, 1.15);
  controls.target.set(0, 0.02, 0);
  controls.update();
});

document.getElementById('btnGroundView').addEventListener('click', () => {
  if (!currentReq) return;
  document.getElementById('btnGroundView').classList.add('btn-active');
  document.getElementById('btnGiantView').classList.remove('btn-active');
  // Position camera at 1:1 ground commander eye-level above Main Effort or selected Blue unit looking at Objective
  const u = (selectedUnitIdx >= 0 ? currentReq.scenario.units[selectedUnitIdx] : null)
    || currentReq.scenario.units.find(x => x.unit_id === currentReq.plan.main_effort_unit_id)
    || currentReq.scenario.units[0];
  const pUnit = sandModel.worldToTable(u.pos_x_m, u.pos_y_m);
  const pObj = sandModel.worldToTable(currentReq.scenario.objective_x_m, currentReq.scenario.objective_y_m);
  const backDir = pUnit.clone().sub(pObj).normalize().multiplyScalar(0.11);
  sandModel.camera.position.set(pUnit.x + backDir.x, pUnit.y + 0.055, pUnit.z + backDir.z);
  controls.target.set(pObj.x, pObj.y + 0.02, pObj.z);
  controls.update();
});

// --- Stage 3: COA, Warfighting-Function Sync Matrix, & DIME Console ---
function classifyWarfightingRow(unitSpec, task) {
  if (!unitSpec) return 'Maneuver';
  const br = classifyUnitBranch(unitSpec);
  if (task.kind === 3 || br === 'ENGINEER') return 'Mobility';
  if (task.kind === 4 || task.kind === 8 || br === 'MORTAR_ARTY' || br === 'ROCKET_ARTY') return 'Fires';
  if (task.kind === 5 || br === 'AIR_DEFENSE') return 'Air Def';
  if (task.kind === 6 || br === 'SUSTAINMENT') return 'Sustain';
  return 'Maneuver';
}

function syncTacticPills() {
  if (!currentReq) return;
  const isNight = !!currentReq.scenario.is_night_operations;
  const isStealth = !!currentReq.plan.radar_emcon_silent;
  const isSmart = !!currentReq.plan.precision_munitions_only;
  const isMines = !!currentReq.scenario.minefield_active;
  const isSplit = (currentReq.scenario.units || []).some(u => (u.unit_id || '').includes('__sub'));

  sandModel.setNightVisionMode(isNight);
  sandModel.setActivePlan(currentReq.plan);

  const bNight = document.getElementById('btnToggleNight');
  bNight.classList.toggle('on', isNight);
  document.getElementById('icoNight').textContent = isNight ? '🌙' : '☀️';
  document.getElementById('lblNight').textContent = isNight ? 'Night Thermal ON' : 'Daylight Ops';

  const bEmcon = document.getElementById('btnToggleEmcon');
  bEmcon.classList.toggle('on', isStealth);
  document.getElementById('icoEmcon').textContent = isStealth ? '🥷' : '📡';
  document.getElementById('lblEmcon').textContent = isStealth ? 'Radar Hidden' : 'Radar Active';

  const bPrec = document.getElementById('btnTogglePrecision');
  bPrec.classList.toggle('on', isSmart);
  document.getElementById('icoPrecision').textContent = isSmart ? '🎯' : '💥';
  document.getElementById('lblPrecision').textContent = isSmart ? 'Smart Ammo ON' : 'Heavy Bombs';

  const bMine = document.getElementById('btnToggleMinefield');
  if (bMine) {
    bMine.classList.toggle('on', isMines);
    document.getElementById('lblMinefield').textContent = isMines ? 'Minefield ACTIVE' : 'No Minefield';
  }

  const bDis = document.getElementById('btnDisaggregate');
  bDis.classList.toggle('on', isSplit);
  document.getElementById('lblDisagg').textContent = isSplit
    ? `${currentReq.scenario.units.length} Sub-Units Active`
    : 'Split Into Platoons';
  document.getElementById('subDisagg').textContent = isSplit ? 'Individual platoons unpacked on 3D map' : 'Unpack formations up to 128 miniature sub-units';

  document.querySelectorAll('.playbook-card').forEach(c => {
    c.classList.toggle('active-play', c.dataset.play === activePlaybookId);
  });
  syncStaffAutomationHud();
}

function renderCoaStageControls() {
  if (!currentReq) return;
  syncTacticPills();
  const blueUnits = currentReq.scenario.units.filter(u => u.faction === 0);

  const meSel = document.getElementById('selMainEffort');
  const resSel = document.getElementById('selReserve');
  meSel.innerHTML = blueUnits.map(u =>
    `<option value="${u.unit_id}" ${u.unit_id === currentReq.plan.main_effort_unit_id ? 'selected' : ''}>${u.callsign}</option>`
  ).join('');
  resSel.innerHTML = `<option value="">(None — Risk: No Reserve!)</option>` + blueUnits.map(u =>
    `<option value="${u.unit_id}" ${u.unit_id === currentReq.plan.reserve_unit_id ? 'selected' : ''}>${u.callsign}</option>`
  ).join('');

  meSel.onchange = () => {
    currentReq.plan.main_effort_unit_id = meSel.value;
    rebuildProjectedMarkers();
  };
  resSel.onchange = () => {
    currentReq.plan.reserve_unit_id = resSel.value;
  };

  renderSyncMatrixTable();

  // Populate Strategic DIME controls
  const dime = currentReq.plan.strategic_dime || {
    diplomatic_coalition_posture: 0.55,
    info_cyber_counter_c2: 0.45,
    military_roe_level: 1,
    economic_stockpile_surge: 0.50,
  };
  document.getElementById('rngDimeD').value = Math.round(dime.diplomatic_coalition_posture * 100);
  document.getElementById('lblDimeD').textContent = `${Math.round(dime.diplomatic_coalition_posture * 100)}%`;
  document.getElementById('rngDimeI').value = Math.round(dime.info_cyber_counter_c2 * 100);
  document.getElementById('lblDimeI').textContent = `${Math.round(dime.info_cyber_counter_c2 * 100)}%`;
  document.getElementById('selDimeRoe').value = String(dime.military_roe_level ?? 1);
  document.getElementById('rngDimeE').value = Math.round(dime.economic_stockpile_surge * 100);
  document.getElementById('lblDimeE').textContent = `${Math.round(dime.economic_stockpile_surge * 100)}%`;

  // Sync environmental sliders
  document.getElementById('rngMonsoon').value = Math.round((currentReq.scenario.weather_monsoon_severity || 0) * 100);
  document.getElementById('lblMonsoon').textContent = `${Math.round((currentReq.scenario.weather_monsoon_severity || 0) * 100)}%`;
  document.getElementById('rngEw').value = Math.round((currentReq.scenario.ew_jamming_severity || 0) * 100);
  document.getElementById('lblEw').textContent = `${Math.round((currentReq.scenario.ew_jamming_severity || 0) * 100)}%`;
}

function renderSyncMatrixTable() {
  const wrap = document.getElementById('syncMatrixTableWrap');
  const horizon = currentReq.horizon_sec || 3600;
  const p1End = horizon * 0.20;
  const p2End = horizon * 0.55;
  const rows = ['Maneuver', 'Fires', 'Mobility', 'Air Def', 'Sustain'];
  const grid = {};
  rows.forEach(r => { grid[r] = [[], [], []]; });

  (currentReq.plan.sync_matrix || []).forEach((task, idx) => {
    const u = currentReq.scenario.units.find(x => x.unit_id === task.assigned_unit_id);
    const row = classifyWarfightingRow(u, task);
    const col = task.earliest_start_sec < p1End ? 0 : (task.earliest_start_sec < p2End ? 1 : 2);
    grid[row][col].push({ task, idx, u });
  });

  let html = `<table class="sync-table">
    <thead>
      <tr>
        <th>WFF</th>
        <th>Phase I: Shape</th>
        <th>Phase II: Cross</th>
        <th>Phase III: Seize</th>
      </tr>
    </thead><tbody>`;

  rows.forEach(r => {
    const hasAny = grid[r][0].length + grid[r][1].length + grid[r][2].length > 0;
    if (!hasAny && r !== 'Maneuver' && r !== 'Fires' && r !== 'Mobility') return;
    html += `<tr><td class="sync-fn-cell">${r}</td>`;
    for (let c = 0; c < 3; c++) {
      html += `<td>` + grid[r][c].map(({ task, idx, u }) => {
        const isRed = u && u.faction === 1;
        const mins = Math.round(task.earliest_start_sec / 60);
        const call = u ? u.callsign.split(' ')[0] : task.assigned_unit_id;
        return `<div class="sync-chip ${isRed ? 'red' : ''}" data-task-idx="${idx}">
          <b>${call}</b> · H+${mins}m<br/>${TASK_NAMES[task.kind] || 'Task'}
        </div>`;
      }).join('') + `</td>`;
    }
    html += `</tr>`;
  });
  html += `</tbody></table>`;
  wrap.innerHTML = html;

  wrap.querySelectorAll('.sync-chip').forEach(chip => {
    chip.addEventListener('click', () => openTaskEditor(Number(chip.dataset.taskIdx)));
  });
}

function openTaskEditor(idx) {
  editingTaskIdx = idx;
  const t = currentReq.plan.sync_matrix[idx];
  if (!t) return;
  const card = document.getElementById('taskEditorCard');
  card.style.display = 'block';
  const unitOpts = currentReq.scenario.units.map(u =>
    `<option value="${u.unit_id}" ${u.unit_id === t.assigned_unit_id ? 'selected' : ''}>[${u.faction === 0 ? 'BLUE' : 'RED'}] ${u.callsign}</option>`
  ).join('');
  const kindOpts = TASK_NAMES.map((name, k) =>
    `<option value="${k}" ${k === t.kind ? 'selected' : ''}>${name}</option>`
  ).join('');

  card.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
      <span style="font-size:10.5px; font-weight:800; color:var(--blue);">EDIT TASK (${t.task_id})</span>
      <button id="btnCloseTaskEd" style="padding:1px 6px; font-size:10px;">✕</button>
    </div>
    <div style="display:grid; grid-template-columns:1fr 1fr; gap:5px; margin-bottom:6px;">
      <select id="edTaskUnit">${unitOpts}</select>
      <select id="edTaskKind">${kindOpts}</select>
    </div>
    <div style="display:flex; align-items:center; gap:6px; font-size:11px; margin-bottom:6px;">
      <span>Start (min):</span>
      <input type="number" id="edTaskStartMin" value="${Math.round(t.earliest_start_sec / 60)}" min="0" max="2880" style="width:72px; background:#090f1a; color:#fff; border:1px solid var(--border); padding:4px;" />
      <button id="btnSaveTaskEd" class="btn-primary" style="flex:1;">Apply Task</button>
      <button id="btnDelTaskEd" class="btn-danger">Del</button>
    </div>
  `;

  document.getElementById('btnCloseTaskEd').onclick = () => { card.style.display = 'none'; };
  document.getElementById('btnSaveTaskEd').onclick = () => {
    t.assigned_unit_id = document.getElementById('edTaskUnit').value;
    t.kind = Number(document.getElementById('edTaskKind').value);
    t.earliest_start_sec = Math.max(0, Number(document.getElementById('edTaskStartMin').value) * 60);
    card.style.display = 'none';
    renderSyncMatrixTable();
  };
  document.getElementById('btnDelTaskEd').onclick = () => {
    currentReq.plan.sync_matrix.splice(idx, 1);
    card.style.display = 'none';
    renderSyncMatrixTable();
  };
}

document.getElementById('btnAddTask').addEventListener('click', () => {
  if (!currentReq || currentReq.plan.sync_matrix.length >= 60) return;
  const u = currentReq.scenario.units.find(x => x.faction === 0) || currentReq.scenario.units[0];
  currentReq.plan.sync_matrix.push({
    task_id: `task_${Date.now() % 10000}`,
    assigned_unit_id: u.unit_id,
    kind: 1,
    earliest_start_sec: 300,
    depends_on_task_ids: [],
    c2_delay_sec: 15,
    target_x_m: currentReq.scenario.objective_x_m,
    target_y_m: currentReq.scenario.objective_y_m,
    target_unit_id: '',
    expected_duration_sec: 600,
    weibull_shape_k: 2.2,
  });
  renderSyncMatrixTable();
  openTaskEditor(currentReq.plan.sync_matrix.length - 1);
});

// Plotting tools in Stage 3
document.querySelectorAll('.plot-tool-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    activePlotTool = btn.dataset.tool;
    pendingGraphicStart = null;
    document.querySelectorAll('.plot-tool-btn').forEach(b => b.classList.toggle('btn-active', b === btn));

    const optWrap = document.getElementById('plotToolOptions');
    const catSel = document.getElementById('catalogSelect');
    const gPick = document.getElementById('graphicPicker');
    const wpBar = document.getElementById('waypointToolbar');
    wpBar.style.display = activePlotTool === 'waypoint' ? 'block' : 'none';
    pendingWaypoints = [];

    if (activePlotTool === 'waypoint') {
      optWrap.style.display = 'none';
      const selU = selectedUnitIdx >= 0 ? currentReq?.scenario?.units?.[selectedUnitIdx] : null;
      document.getElementById('wpStatusLabel').textContent = selU
        ? `Plotting waypoints for ${selU.callsign}: click 1–4 points on 3D map.`
        : 'Click a unit badge first (or default Main Effort will be routed), then click waypoints.';
      setBanner('MULTI-WAYPOINT ROUTE: Click intermediate terrain checkpoints (W1, W2…), then click Commit Route');
    } else if (activePlotTool === 'spawn') {
      optWrap.style.display = 'block';
      catSel.style.display = 'none';
      const nf = document.getElementById('catalogNationFilter');
      if (nf) nf.style.display = 'block';
      const vGrid = document.getElementById('visualCatalogGrid');
      if (vGrid) vGrid.style.display = 'grid';
      gPick.style.display = 'none';
      setBanner('➕ ADD UNIT: Filter by Armed Force or pick any weapon system card, then click on 3D terrain!');
    } else if (activePlotTool === 'graphic') {
      optWrap.style.display = 'block';
      catSel.style.display = 'none';
      const nf = document.getElementById('catalogNationFilter');
      if (nf) nf.style.display = 'none';
      const vGrid = document.getElementById('visualCatalogGrid');
      if (vGrid) vGrid.style.display = 'none';
      gPick.style.display = 'flex';
      setBanner('✏️ DRAW GRAPHIC: Click start point on the 3D Sand Model');
    } else if (activePlotTool === 'demo') {
      optWrap.style.display = 'none';
      setBanner('DEMOLITION: Click any Causeway / Bridge span to schedule demolition at H+05:00');
    } else {
      optWrap.style.display = 'none';
      setBanner('');
    }
  });
});

// Strategic DIME Sliders
['D', 'I', 'E'].forEach(k => {
  const rng = document.getElementById(`rngDime${k}`);
  const lbl = document.getElementById(`lblDime${k}`);
  rng.addEventListener('input', () => {
    lbl.textContent = `${rng.value}%`;
    if (!currentReq) return;
    currentReq.plan.strategic_dime = currentReq.plan.strategic_dime || {};
    if (k === 'D') currentReq.plan.strategic_dime.diplomatic_coalition_posture = Number(rng.value) / 100;
    if (k === 'I') currentReq.plan.strategic_dime.info_cyber_counter_c2 = Number(rng.value) / 100;
    if (k === 'E') currentReq.plan.strategic_dime.economic_stockpile_surge = Number(rng.value) / 100;
  });
});
document.getElementById('selDimeRoe').addEventListener('change', (e) => {
  if (!currentReq) return;
  currentReq.plan.strategic_dime = currentReq.plan.strategic_dime || {};
  currentReq.plan.strategic_dime.military_roe_level = Number(e.target.value);
});

// Voice & Natural-Language Order Parser
document.getElementById('applyIntentBtn').addEventListener('click', applyVoiceOrTextIntent);
document.getElementById('intentInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') applyVoiceOrTextIntent();
});

async function applyVoiceOrTextIntent() {
  const txt = document.getElementById('intentInput').value.trim();
  if (!txt || !currentReq) return;
  const full = await submitLiveOrder({
    order_kind: 'VOICE_TEXT_FRAGO',
    frago_text: txt,
  });
  if (full) {
    const latestEntry = (full.order_journal || [])[0];
    document.getElementById('intentFeedback').textContent =
      latestEntry ? `#${latestEntry.seq_no} [${formatClock(latestEntry.submitted_sim_sec)}] ${latestEntry.summary}` : `Sequenced FRAGO: "${txt}"`;
  }
}

document.getElementById('micBtn').addEventListener('click', () => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    document.getElementById('intentFeedback').textContent = 'Browser Web Speech unavailable; type order directly.';
    return;
  }
  const rec = new SR();
  rec.lang = 'en-US';
  rec.onresult = (ev) => {
    document.getElementById('intentInput').value = ev.results[0][0].transcript;
    applyVoiceOrTextIntent();
  };
  rec.start();
});

document.getElementById('runSimBtn').addEventListener('click', () => runSimulation(false));
document.getElementById('btnRunAndWargame').addEventListener('click', async () => {
  if (liveGameStatus !== 1) {
    battleAudio.playUiPing(1040);
    await controlLiveGame('LAUNCH', playbackSpeed);
  }
});

function setRadialRing(circleId, pct, color) {
  const el = document.getElementById(circleId);
  if (!el) return;
  const clamped = Math.max(0, Math.min(100, pct));
  const circ = 157;
  el.style.strokeDashoffset = String(circ * (1 - clamped / 100));
  if (color) el.style.stroke = color;
}

// --- v9.0 Pure Real-Time War-Game Sync (Zero Monte Carlo Order Testing) ---
async function runSimulation(_recordCareer = false, autoStartPlayback = false) {
  if (!currentReq) return;
  if (liveGameStatus === 0) {
    await createOrStageLiveGame(currentReq);
    if (autoStartPlayback) {
      await controlLiveGame('LAUNCH', playbackSpeed);
    }
  } else if (autoStartPlayback && (liveGameStatus === 2 || liveGameStatus === 3)) {
    await controlLiveGame('LAUNCH', playbackSpeed);
  }
  updateTocWingDashboards([]);
}

async function applyForecastOnlyToHud(res, recordCareer = false) {
  if (!res) return;
  latestRes = res;

  // Update Right HUD Visual SVG Radial Gauges & Stars
  const winPct = res.mission_success_probability * 100;
  const supPct = res.supply_line_integrity_pct ?? 100;
  const urbPct = res.urban_legitimacy_score ?? 100;
  const stars = res.stars_earned ?? (winPct >= 70 ? 3 : (winPct >= 48 ? 2 : (winPct >= 22 ? 1 : 0)));

  document.getElementById('hudStarsChip').textContent = starsString(stars);
  document.getElementById('simTimingLabel').textContent =
    `${res.completed_rollouts.toLocaleString()} runs · ${res.elapsed_ms.toFixed(1)}ms`;
  document.getElementById('kpiWin').textContent = `${winPct.toFixed(0)}%`;
  document.getElementById('kpiSupply').textContent = `${supPct.toFixed(0)}%`;
  document.getElementById('kpiUrban').textContent = `${urbPct.toFixed(0)}%`;

  setRadialRing('ringWinArc', winPct, winPct >= 70 ? '#10b981' : (winPct >= 45 ? '#eab308' : '#ef4444'));
  setRadialRing('ringSupplyArc', supPct, supPct >= 80 ? '#38bdf8' : '#f97316');
  setRadialRing('ringUrbanArc', urbPct, urbPct >= 80 ? '#a78bfa' : '#ef4444');

  // Update v5.0 Esports Spectator Tug-of-War Win-Probability Bar
  const ebBar = document.getElementById('esportsBlueBar');
  if (ebBar) {
    ebBar.style.width = `${Math.max(4, Math.min(96, winPct)).toFixed(1)}%`;
    document.getElementById('esportsBluePct').textContent = `BLUE ${winPct.toFixed(1)}%`;
    document.getElementById('esportsRedPct').textContent = `RED ${(100 - winPct).toFixed(1)}%`;
  }

  const shortGrade = (res.after_action_review.grade || 'B').split(' ')[0];
  document.getElementById('kpiGrade').textContent =
    `Grade ${shortGrade} (${res.after_action_review.command_score.toFixed(0)})`;
  document.getElementById('kpiP50').textContent = res.objective_arrival_p50_sec > 0
    ? formatClock(res.objective_arrival_p50_sec)
    : 'Stalled';
  document.getElementById('kpiEsc').textContent = res.mean_escalation_risk.toFixed(2);

  renderOutcomeBranches(res.outcome_branches || []);
  renderDoctrinalAar(res.after_action_review);
  if (heatmapMode !== 'none') {
    await refreshDrapedMap();
  }

  if (recordCareer) {
    if (stars >= 3) battleAudio.playVictoryChord(3);
    try {
      careerProfile = await fetch('/v1/career/record', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scenario_id: currentReq.scenario.scenario_id || 'custom_ao',
          scenario_title: currentReq.scenario.title || 'Tactical Exercise',
          stars_earned: stars,
          xp_awarded: res.xp_awarded || 120,
          command_score: res.after_action_review.command_score,
          win_prob: res.mission_success_probability,
          medals_unlocked: res.medals_unlocked || [],
        }),
      }).then(r => r.json());
      renderCareerHud();
    } catch (_) {}
  }
}

async function applySimulationResultToHud(res, recordCareer = false, autoStartPlayback = false) {
  await applyForecastOnlyToHud(res, recordCareer);
  if (autoStartPlayback && liveGameStatus !== 1) {
    await controlLiveGame('LAUNCH', playbackSpeed);
  }
}

async function loadReplayRollout(rolloutId, autoStartPlayback = false) {
  const rep = await fetch('/v1/replay', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ base_request: currentReq, rollout_id: rolloutId }),
  }).then(r => r.json());

  currentReplay = rep;
  playFrameFloat = 0;
  endHoldTimer = 0;
  triggeredDpIds.clear();
  isPlaying = !!autoStartPlayback;
  updatePlayPauseButton();

  const scrub = document.getElementById('timeScrubber');
  scrub.max = Math.max(0, (rep.frames?.length || 1) - 1);
  scrub.value = 0;
  document.getElementById('clockLabel').textContent = formatClock(rep.frames?.[0]?.time_sec || 0);
}

// --- Stage 4: Non-Pausing Live Flash Decision Points, Outcome Branches, Sweep, Red-Team & Kriegsspiel ---
function renderDecisionPointSummary() {
  const box = document.getElementById('dpSummaryCard');
  const dps = currentReq.scenario.decision_points || [];
  const jumpBtn = document.getElementById('jumpDpBtn');
  if (jumpBtn) jumpBtn.style.display = 'none';
  if (!dps.length) {
    box.innerHTML = 'No scripted time-critical dilemmas in this theater. Issue live radial, voice, or playbook FRAGO orders at any moment during continuous combat!';
    return;
  }
  const dp = dps[0];
  box.innerHTML = `
    <div style="font-size:10px; font-weight:800; color:#fde047;">${dp.dp_id} · ${dp.phase_name} (${formatClock(dp.trigger_time_sec)})</div>
    <div style="font-weight:700; margin:2px 0 4px;">${dp.title}</div>
    <div style="font-size:10.5px; color:#cbd5e1;">Appears right at the top of this <b>Right Panel</b> at <b>${formatClock(dp.trigger_time_sec)}</b> with a live countdown (auto-disappears once the moment passes; hover each action to highlight its unit &amp; map sector).</div>
  `;
}

function openDecisionPointModal(dp) {
  // v8.1.1: Rendered inline at the top of the Right Panel — NEVER blocks the Center 3D Map and NEVER pauses combat!
  const modal = document.getElementById('dpModal');
  if (!modal) return;
  modal.dataset.liveAutoOpened = '1';
  modal.dataset.activeDpId = dp.dp_id || '';
  document.getElementById('dpBadge').textContent = `⚡ ${dp.dp_id} · ${dp.phase_name}`;
  document.getElementById('dpTitle').textContent = dp.title;
  document.getElementById('dpDilemma').textContent = dp.tactical_dilemma;

  const list = document.getElementById('dpOptionsList');
  list.innerHTML = (dp.options || []).map((opt, i) => `
    <div class="dp-option" data-opt-idx="${i}" style="padding:7px 9px; margin-top:6px;">
      <div style="font-size:11px; font-weight:800; color:#fef08a;">▸ ${opt.label}</div>
      <div style="font-size:9.8px; color:#cbd5e1; margin-top:2px; line-height:1.35;">${opt.doctrinal_tradeoff}</div>
    </div>
  `).join('');

  list.querySelectorAll('.dp-option').forEach(el => {
    const opt = dp.options[Number(el.dataset.optIdx)];
    if (!opt) return;
    el.addEventListener('pointerenter', () => {
      const spec = resolveActionHighlightFromText(`${opt.label} ${opt.doctrinal_tradeoff} ${opt.frago_command}`);
      setMapActionHighlight(spec);
    });
    el.addEventListener('pointerleave', () => {
      setMapActionHighlight(null);
    });
    el.addEventListener('click', async () => {
      if (dp.dp_id) dismissedLiveDpIds.add(dp.dp_id);
      setMapActionHighlight(null);
      modal.style.display = 'none';
      modal.dataset.activeDpId = '';
      modal.dataset.liveAutoOpened = '0';
      await executeMidBattleFrago(0, opt.frago_command, `${dp.dp_id}: ${opt.label}`);
    });
  });

  modal.style.display = 'block';
  const rightScroll = document.getElementById('rightHudScroll');
  if (rightScroll) {
    rightScroll.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

document.getElementById('dpDismissBtn')?.addEventListener('click', () => {
  const modal = document.getElementById('dpModal');
  if (!modal) return;
  if (modal.dataset.activeDpId) dismissedLiveDpIds.add(modal.dataset.activeDpId);
  modal.dataset.activeDpId = '';
  modal.dataset.liveAutoOpened = '0';
  modal.style.display = 'none';
  setMapActionHighlight(null);
});

async function executeMidBattleFrago(_frameIndex, fragoCommand, label) {
  if (!currentReq) return;
  document.getElementById('campCoaInput').value = label.slice(0, 32);
  const full = await submitLiveOrder({
    order_kind: 'DECISION_POINT_FRAGO',
    frago_text: fragoCommand,
  });
  if (full) {
    battleAudio.playUiPing(1090);
    setBanner(`⚡ Sequenced Live FRAGO #${full.tick?.last_seq_no || ''} [${formatClock(full.tick?.sim_time_sec || 0)}]: ${label}`);
    setTimeout(() => setBanner(''), 4200);
  }
}

function renderOutcomeBranches(branches) {
  const wrap = document.getElementById('branchList');
  wrap.innerHTML = branches.map((b, i) => `
    <div class="dp-option" data-rollout="${b.medoid_rollout_id}" style="margin-top:5px; padding:7px 9px; border-color:${i === 0 ? 'rgba(56,189,248,0.6)' : 'rgba(148,163,184,0.25)'};">
      <div style="display:flex; justify-content:space-between; font-size:11.5px; font-weight:800;">
        <span>${b.label}</span>
        <span style="color:var(--blue); font-family:var(--mono);">${(b.probability_weight * 100).toFixed(1)}%</span>
      </div>
      <div style="font-size:10px; color:var(--muted); margin-top:2px;">
        ${b.failure_or_success_driver} · Blue Attrition ${b.median_blue_casualty_pct.toFixed(1)}%
      </div>
    </div>
  `).join('');

  wrap.querySelectorAll('[data-rollout]').forEach(el => {
    el.addEventListener('click', async () => {
      if (liveGameStatus === 1) {
        setBanner('⚔️ Live Continuous War is running — complete or freeze solo battle before scrubbing alternative Monte Carlo rollout replays!');
        setTimeout(() => setBanner(''), 3800);
        return;
      }
      branchReplayPreviewMode = true;
      await loadReplayRollout(Number(el.dataset.rollout), true);
    });
  });
}

document.getElementById('sweepBtn').addEventListener('click', async () => {
  if (!currentReq) return;
  const box = document.getElementById('stressResultsBox');
  box.innerHTML = 'Running 5-COA Timing & Posture Sensitivity Sweep…';
  const res = await fetch('/v1/sweep', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ baseline: currentReq, rollouts_per_variant: 3000 }),
  }).then(r => r.json());

  box.innerHTML = `<div class="opord-box">
    <div style="font-weight:800; color:#7dd3fc; margin-bottom:4px;">${res.recommendation_rationale}</div>
    ${res.variants.map(v => `
      <div style="display:flex; justify-content:space-between; border-top:1px solid rgba(148,163,184,0.15); padding:3px 0;">
        <span>${v.recommended ? '★ ' : ''}${v.variant_name}</span>
        <b style="font-family:var(--mono); color:${v.delta_success_probability >= 0 ? '#6ee7b7' : '#fca5a5'};">${(v.mission_success_probability * 100).toFixed(1)}%</b>
      </div>
    `).join('')}
  </div>`;
});

document.getElementById('redTeamBtn').addEventListener('click', async () => {
  if (!currentReq) return;
  const box = document.getElementById('stressResultsBox');
  box.innerHTML = 'Running 6-COA Adversarial OPFOR Red-Team Search (18,000 runs)…';
  const res = await fetch('/v1/red-team', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ blue_plan: currentReq, rollouts_per_counter: 3000 }),
  }).then(r => r.json());

  box.innerHTML = `<div class="opord-box enemy">
    <div style="font-weight:800; color:#fca5a5;">MDCOA Identified: ${res.most_dangerous_red_coa} (Blue Win drops to ${(res.worst_case_blue_success * 100).toFixed(1)}%)</div>
    <div style="margin-top:4px; color:#6ee7b7;"><b>Mitigation:</b> ${res.blue_counter_mitigation}</div>
  </div>`;
});

// Environmental friction sliders
document.getElementById('rngMonsoon').addEventListener('change', async (e) => {
  const v = Number(e.target.value);
  document.getElementById('lblMonsoon').textContent = `${v}%`;
  currentReq.scenario.weather_monsoon_severity = v / 100;
  await runSimulation();
});
document.getElementById('rngEw').addEventListener('change', async (e) => {
  const v = Number(e.target.value);
  document.getElementById('lblEw').textContent = `${v}%`;
  currentReq.scenario.ew_jamming_severity = v / 100;
  await runSimulation();
});

// Two-Sided Kriegsspiel Submit
async function submitKriegsspiel(factionInt) {
  const roomId = document.getElementById('ksRoomInput').value.trim() || 'toc-alpha';
  const st = await fetch('/v1/kriegsspiel/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ room_id: roomId, faction: factionInt, player_request: currentReq }),
  }).then(r => r.json());
  applyKriegsspielStatus(st);
}

async function refreshKriegsspielRoom() {
  const roomId = document.getElementById('ksRoomInput').value.trim() || 'toc-alpha';
  const st = await fetch(`/v1/kriegsspiel/${roomId}`).then(r => r.json());
  applyKriegsspielStatus(st);
}

async function applyKriegsspielStatus(st) {
  const txt = document.getElementById('ksStatusText');
  if (st.adjudicated && st.latest_result && st.merged_request) {
    currentReq = st.merged_request;
    latestRes = st.latest_result;
    txt.innerHTML = `<b style="color:#6ee7b7;">ADJUDICATED:</b> Blue Success ${(st.latest_result.mission_success_probability * 100).toFixed(1)}% · Grade ${st.latest_result.after_action_review.grade}`;
    renderDoctrinalAar(latestRes.after_action_review);
    await loadReplayRollout(0);
  } else {
    txt.textContent = `Room ${st.room_id}: Blue ${st.blue_locked ? 'LOCKED' : 'Pending'} | Red ${st.red_locked ? 'LOCKED' : 'Pending'}`;
  }
}

document.getElementById('ksSubmitBlue').addEventListener('click', () => submitKriegsspiel(0));
document.getElementById('ksSubmitRed').addEventListener('click', () => submitKriegsspiel(1));

// --- Stage 5: Visual Star Rating, Mastery Medals, Icon Skill Bars & 1-Click Auto-Fix ---
const SKILL_META = [
  { icon: '🎯', label: 'Fire & Move Sync' },
  { icon: '📐', label: 'Clear Fire Lanes' },
  { icon: '🛡️', label: 'Backup Reserve' },
  { icon: '🌉', label: 'Crossing Speed' },
  { icon: '🚚', label: 'Air & Supply Cover' },
  { icon: '⚖️', label: 'Mission & Safety' },
];

function renderDoctrinalAar(aar) {
  if (!aar) return;
  const stars = latestRes?.stars_earned ?? 0;
  const xp = latestRes?.xp_awarded ?? 0;
  const medals = latestRes?.medals_unlocked || [];
  const shortGrade = (aar.grade || 'B').split(' ')[0];

  document.getElementById('aarStarBanner').textContent = starsString(stars);
  document.getElementById('aarTitleScore').textContent = `Score ${aar.command_score.toFixed(0)} / 100`;
  document.getElementById('aarGradeBadge').textContent = `GRADE ${shortGrade}`;
  document.getElementById('aarXpEarned').textContent = `+${xp} XP Earned`;

  const medalStrip = document.getElementById('aarMedalStrip');
  medalStrip.innerHTML = medals.length
    ? medals.map(m => `<span class="medal-chip">${m}</span>`).join('')
    : '<span style="font-size:10px; color:var(--muted);">Tip: Try Night NVG + Smart Ammo or AI Co-Pilot to earn ★★★ &amp; Mastery Medals!</span>';

  document.getElementById('aarBottleneckBox').textContent = firstSentence(aar.primary_bottleneck, 150);
  document.getElementById('aarFixBox').textContent = firstSentence(aar.recommended_fix, 150);

  const pWrap = document.getElementById('principleScoreList');
  pWrap.innerHTML = (aar.principle_scores || []).map((p, idx) => {
    const meta = SKILL_META[idx] || { icon: '🎖️', label: p.principle };
    const sc = Math.round(p.score);
    const barColor = p.status === 'PASS' ? '#10b981' : (p.status === 'CAUTION' ? '#eab308' : '#ef4444');
    return `
      <div style="background:rgba(15,23,42,0.84); border:1px solid rgba(148,163,184,0.18); border-radius:6px; padding:7px 9px; margin-bottom:6px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span style="font-size:11px; font-weight:800; color:#f1f5f9;">${meta.icon} ${meta.label}</span>
          <span class="status-badge badge-${p.status}">${sc}%</span>
        </div>
        <div class="pbar-track"><div class="pbar-fill" style="width:${sc}%; background:${barColor};"></div></div>
        <div style="font-size:10px; color:#cbd5e1;">${firstSentence(p.critique, 110)}</div>
      </div>
    `;
  }).join('');

  drawFanChart(latestRes?.timeline_fan_chart || []);
}

function drawFanChart(points) {
  const cv = document.getElementById('fanCanvas');
  if (!cv || !points.length) return;
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  ctx.clearRect(0, 0, W, H);

  const maxV = Math.max(10, ...points.map(p => Math.max(p.blue_strength_p90, p.red_strength_p90)));
  const xOf = i => 10 + (i / Math.max(1, points.length - 1)) * (W - 20);
  const yOf = v => H - 14 - (v / maxV) * (H - 26);

  // Blue P10-P90 fan band
  ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.beginPath();
  points.forEach((p, i) => i === 0 ? ctx.moveTo(xOf(i), yOf(p.blue_strength_p90)) : ctx.lineTo(xOf(i), yOf(p.blue_strength_p90)));
  for (let i = points.length - 1; i >= 0; i--) ctx.lineTo(xOf(i), yOf(points[i].blue_strength_p10));
  ctx.closePath();
  ctx.fill();

  // Blue P50 median
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  points.forEach((p, i) => i === 0 ? ctx.moveTo(xOf(i), yOf(p.blue_strength_p50)) : ctx.lineTo(xOf(i), yOf(p.blue_strength_p50)));
  ctx.stroke();

  // Red P50 median
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  points.forEach((p, i) => i === 0 ? ctx.moveTo(xOf(i), yOf(p.red_strength_p50)) : ctx.lineTo(xOf(i), yOf(p.red_strength_p50)));
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '10px Inter, sans-serif';
  ctx.fillText('Blue P10–P90 Force Preservation vs Red P50', 10, 12);
}

async function loadCampaignList() {
  try {
    const list = await fetch('/v1/campaigns').then(r => r.json());
    const wrap = document.getElementById('campaignTreeList');
    if (!list.length) {
      wrap.innerHTML = '<div style="color:var(--muted);">No saved COA branches yet.</div>';
      return;
    }
    wrap.innerHTML = list.map(c => `
      <div style="display:flex; justify-content:space-between; align-items:center; padding:4px 6px; background:rgba(15,23,42,0.75); border-radius:4px; margin-bottom:4px; cursor:pointer;" data-cid="${c.id}">
        <span><b>${c.coa_label}</b> · ${c.scenario_title.slice(0, 22)}</span>
        <span style="font-family:var(--mono); color:#6ee7b7;">${(c.latest_success_prob * 100).toFixed(0)}% (${c.latest_aar_grade})</span>
      </div>
    `).join('');

    wrap.querySelectorAll('[data-cid]').forEach(el => {
      el.addEventListener('click', async () => {
        const full = await fetch(`/v1/campaigns/${el.dataset.cid}`).then(r => r.json());
        activeCampaignParentId = full.summary.id;
        currentReq = full.request;
        syncRoleChrome();
        renderOpordStage();
        renderCoaStageControls();
        const mapCv = await renderDoctrinalMapCanvas({
          scenario: currentReq.scenario,
          plan: currentReq.plan,
          mapStyle,
          heatmapMode,
          showMgrsGrid,
          showControlGraphics,
          urbanBuildings: sandModel.showBuildings ? sandModel.resolveActiveUrbanBuildings(currentReq.scenario) : null,
          infraOverlay: showInfraOverlay ? { dataset: infrastructureDataset, flags: infraLayerFlags } : null,
        });
        sandModel.rebuildTerrainAndBuildings(currentReq.scenario, mapCv);
  openXrLastViewportKey = '';
  syncTerrainAndMapToNativeOpenXr(currentReq.scenario, mapCv);
  attachRegionalZoomOutBackdropIfNeeded(currentReq.scenario);
  refreshS2UrbanBdaCountersUi();
        rebuildProjectedMarkers();
        await runSimulation();
      });
    });
  } catch (_) {}
}

document.getElementById('saveCampaignBtn').addEventListener('click', async () => {
  if (!currentReq || !latestRes) return;
  const coaLabel = document.getElementById('campCoaInput').value.trim() || 'COA-1';
  const saved = await fetch('/v1/campaigns', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      parent_id: activeCampaignParentId,
      campaign_name: currentReq.scenario.title,
      coa_label: coaLabel,
      request: currentReq,
      latest_success_prob: latestRes.mission_success_probability,
      latest_aar_score: latestRes.after_action_review.command_score,
      latest_aar_grade: latestRes.after_action_review.grade,
    }),
  }).then(r => r.json());
  activeCampaignParentId = saved.id;
  await loadCampaignList();
});

// --- Authoritative Continuous War-Clock Transport Controls ---
function updatePlayPauseButton() {
  const btn = document.getElementById('playPauseBtn');
  const topBtn = document.getElementById('btnTopQuickStart');
  if (!btn) return;
  const isMpNonSolo = !!(mpRoomState && mpSelectedMode !== 'SINGLE_PLAYER');
  if (liveGameStatus === 1) {
    btn.textContent = isMpNonSolo ? '⚔️ LIVE BATTLE' : '⏸ Pause Battle';
    btn.style.background = 'linear-gradient(135deg,#dc2626,#991b1b)';
    if (topBtn) {
      topBtn.textContent = isMpNonSolo ? '⚔️ BATTLE LIVE' : '⏸ PAUSE';
      topBtn.style.background = 'linear-gradient(135deg,#dc2626,#991b1b)';
    }
  } else if (liveGameStatus === 2) {
    btn.textContent = '▶ Resume Battle';
    btn.style.background = 'linear-gradient(135deg,#0284c7,#1d4ed8)';
    if (topBtn) {
      topBtn.textContent = '▶ RESUME BATTLE';
      topBtn.style.background = 'linear-gradient(135deg,#0284c7,#1d4ed8)';
    }
  } else if (liveGameStatus === 3) {
    const vInfo = getResolvedVerdictInfo(liveCurrTickFrame);
    btn.textContent = vInfo.isVictory ? '🏆 Victory · Play Again' : '💀 Defeat · Retry Battle';
    btn.style.background = vInfo.isVictory
      ? 'linear-gradient(135deg,#059669,#0284c7)'
      : 'linear-gradient(135deg,#b91c1c,#0284c7)';
    if (topBtn) {
      topBtn.textContent = '🔄 PLAY AGAIN';
      topBtn.style.background = 'linear-gradient(135deg,#059669,#0284c7)';
    }
  } else if (!battlePlanApproved) {
    btn.textContent = `📋 Step ${wizCurrentStep}/4: Plan →`;
    btn.style.background = 'linear-gradient(135deg,#ca8a04,#0284c7)';
    if (topBtn) topBtn.textContent = '📋 PLAN BATTLE';
  } else {
    const hasPreH = (currentReq?.scenario?.pre_h_recce_duration_sec || 0) > 0.5;
    btn.textContent = hasPreH ? '🔭 Start Recce & Battle' : '🚀 Start Battle';
    btn.style.background = 'linear-gradient(135deg,#059669,#0284c7)';
    if (topBtn) {
      topBtn.textContent = hasPreH ? '🔭 START RECCE & WAR' : '🚀 START BATTLE';
      topBtn.style.background = 'linear-gradient(135deg,#059669,#0284c7)';
    }
  }
}

document.getElementById('playPauseBtn').addEventListener('click', async () => {
  if (branchReplayPreviewMode && currentReplay?.frames?.length) {
    isPlaying = !isPlaying;
    updatePlayPauseButton();
    return;
  }
  if (liveGameStatus === 0 && !battlePlanApproved) {
    openBattleSetupModal(wizCurrentStep, false);
    return;
  }
  if (liveGameStatus === 0 || liveGameStatus === 3 || liveGameStatus === 2) {
    const mrEl = document.getElementById('matchResultOverlay');
    if (mrEl) mrEl.style.display = 'none';
    if (liveGameStatus === 3) {
      await controlLiveGame('RESET', playbackSpeed);
    }
    battleAudio.playUiPing(1040);
    await controlLiveGame('LAUNCH', playbackSpeed);
  } else if (liveGameStatus === 1) {
    if (mpRoomState && mpSelectedMode !== 'SINGLE_PLAYER') {
      battleAudio.playUiPing(410);
      setBanner('⚔️ Continuous Multiplayer War — The war clock never pauses after H-Hour! Issue live radial/FRAGO reactions in real time.');
      setTimeout(() => setBanner(''), 4200);
    } else {
      await controlLiveGame('SOLO_FREEZE', playbackSpeed);
    }
  }
});

const SPEED_TIERS = [1, 2, 5, 8, 12, 20, 35, 60];

function computeMatchTempoSpeed(req = currentReq) {
  // Balances full operational horizon to a ~9.5-minute (570s) tactical match length!
  const horizon = Math.max(900, Number(req?.horizon_sec || 4500));
  return Math.max(4, Math.min(15, Math.round(horizon / 570)));
}

function syncSpeedControlsUi() {
  const matchSpd = computeMatchTempoSpeed(currentReq);
  const isMatch = speedModeMatch || Math.abs(playbackSpeed - matchSpd) < 0.25;
  const spdBtn = document.getElementById('speedBtn');
  if (spdBtn) {
    if (playbackSpeed === 1) {
      spdBtn.textContent = '⏱️ 1× Real';
    } else if (isMatch) {
      spdBtn.textContent = `🎮 Match (${playbackSpeed}×)`;
    } else {
      spdBtn.textContent = `⏩ ${playbackSpeed}×`;
    }
    spdBtn.style.borderColor = playbackSpeed > 1 ? '#facc15' : '#34d399';
    spdBtn.style.color = playbackSpeed > 1 ? '#fef08a' : '#6ee7b7';
  }
  const timLbl = document.getElementById('simTimingLabel');
  if (timLbl) {
    timLbl.textContent = playbackSpeed === 1
      ? '⏱️ 1:1 REAL-TIME'
      : (isMatch ? `🎮 MATCH TEMPO (${playbackSpeed}×)` : `⏩ ${playbackSpeed}× REAL-TIME`);
  }
  document.querySelectorAll('.speed-preset-btn[data-spd]').forEach(b => {
    const key = b.dataset.spd;
    if (key === 'match') {
      b.classList.toggle('active', isMatch && playbackSpeed !== 1 && playbackSpeed !== 2 && playbackSpeed !== 20 && playbackSpeed !== 60);
    } else {
      b.classList.toggle('active', !speedModeMatch && Number(key) === playbackSpeed);
    }
  });
}

async function setBattleSpeed(targetSpeedOrMatch, notifyServer = true) {
  let clamped;
  if (targetSpeedOrMatch === 'match') {
    speedModeMatch = true;
    clamped = computeMatchTempoSpeed(currentReq);
  } else {
    speedModeMatch = false;
    clamped = Math.max(1, Math.min(120, Number(targetSpeedOrMatch) || 1));
  }
  playbackSpeed = clamped;
  syncSpeedControlsUi();
  battleAudio.playUiPing(840 + Math.min(480, Math.log2(Math.max(1, clamped)) * 75));
  if (notifyServer && !branchReplayPreviewMode) {
    await controlLiveGame('SPEED', playbackSpeed);
  }
}

document.getElementById('speedBtn').addEventListener('click', async () => {
  const matchSpd = computeMatchTempoSpeed(currentReq);
  const cycle = Array.from(new Set([1, 2, matchSpd, 20, 60])).sort((a, b) => a - b);
  const idx = cycle.findIndex(s => Math.abs(s - playbackSpeed) < 0.3);
  const nextSpd = idx >= 0 ? cycle[(idx + 1) % cycle.length] : matchSpd;
  await setBattleSpeed(nextSpd === matchSpd ? 'match' : nextSpd, true);
});

document.getElementById('speedDownBtn')?.addEventListener('click', async () => {
  const matchSpd = computeMatchTempoSpeed(currentReq);
  const tiers = Array.from(new Set([...SPEED_TIERS, matchSpd])).sort((a, b) => a - b);
  let prevSpd = 1;
  for (const s of tiers) {
    if (s < playbackSpeed - 0.1) prevSpd = s;
  }
  await setBattleSpeed(prevSpd === matchSpd ? 'match' : prevSpd, true);
});

document.getElementById('speedUpBtn')?.addEventListener('click', async () => {
  const matchSpd = computeMatchTempoSpeed(currentReq);
  const tiers = Array.from(new Set([...SPEED_TIERS, matchSpd])).sort((a, b) => a - b);
  const nextSpd = tiers.find(s => s > playbackSpeed + 0.1) || tiers[tiers.length - 1];
  await setBattleSpeed(nextSpd === matchSpd ? 'match' : nextSpd, true);
});

document.querySelectorAll('.speed-preset-btn[data-spd]').forEach(btn => {
  btn.addEventListener('click', async () => {
    const raw = btn.dataset.spd;
    await setBattleSpeed(raw === 'match' ? 'match' : Number(raw), true);
  });
});

document.getElementById('resetTimeBtn').addEventListener('click', async () => {
  branchReplayPreviewMode = false;
  playFrameFloat = 0;
  triggeredDpIds.clear();
  dismissedLiveDpIds.clear();
  document.getElementById('dpModal').style.display = 'none';
  document.getElementById('timeScrubber').value = 0;
  document.getElementById('clockLabel').textContent = 'H+00:00';
  await controlLiveGame('RESET', playbackSpeed);
});

document.getElementById('jumpDpBtn').addEventListener('click', () => {
  if (!currentReq) return;
  const dp = (currentReq.scenario.decision_points || [])[0];
  if (!dp) return;
  dismissedLiveDpIds.delete(dp.dp_id);
  openDecisionPointModal(dp);
});

document.getElementById('timeScrubber').addEventListener('input', (e) => {
  if (branchReplayPreviewMode && currentReplay?.frames?.length) {
    isPlaying = false;
    playFrameFloat = Number(e.target.value);
    updatePlayPauseButton();
  } else if (liveGameStatus === 1) {
    // Do NOT pause or scrub backwards during live continuous combat!
    const currPct = liveCurrTickFrame
      ? Math.round((liveCurrTickFrame.sim_time_sec / Math.max(1, liveCurrTickFrame.total_horizon_sec)) * 100)
      : 0;
    e.target.value = currPct;
  }
});

document.getElementById('fowSelect').addEventListener('change', (e) => {
  fowRole = e.target.value;
});

function getPlayerFaction() {
  if (mpRoomState && mpActiveSeatId) {
    const mySeat = (mpRoomState.seats || []).find(s => s.seat_id === mpActiveSeatId);
    if (mySeat) return mySeat.faction;
  }
  return seatRoleLocked === 'red' ? 1 : 0;
}

function canControlUnitQuiet(unit) {
  if (!unit) return false;
  if (unit.faction !== getPlayerFaction()) return false;
  if (mpRoomState && mpActiveSeatId) {
    const mySeat = (mpRoomState.seats || []).find(s => s.seat_id === mpActiveSeatId);
    if (mySeat) return (mySeat.controlled_unit_ids || []).includes(unit.unit_id);
  }
  if (localSoloPlayerUnitIds.length > 0) {
    return localSoloPlayerUnitIds.includes(unit.unit_id);
  }
  return true;
}

function getLiveUnitPose(idx) {
  const u = currentReq?.scenario?.units?.[idx];
  if (!u) return null;
  const pose = liveCurrTickFrame?.units?.[idx];
  const myFac = getPlayerFaction();
  if (pose) {
    const onMap = pose.is_active_on_map !== false;
    let tier = 2;
    if (fowRole !== 'god' && u.faction !== myFac) {
      tier = myFac === 0
        ? (pose.intel_tier_blue ?? (pose.detected_by_blue === false ? (u.is_concealed_deployment ? 0 : 1) : 2))
        : (pose.intel_tier_red ?? (pose.detected_by_red === false ? (u.is_concealed_deployment ? 0 : 1) : 2));
    }
    const useGhostCoords = tier === 1 && fowRole !== 'god' && u.faction !== myFac;
    const gx = (typeof pose.last_known_x_m === 'number' && pose.last_known_x_m > -90000)
      ? pose.last_known_x_m
      : u.pos_x_m;
    const gy = (typeof pose.last_known_y_m === 'number' && pose.last_known_y_m > -90000)
      ? pose.last_known_y_m
      : u.pos_y_m;
    return {
      x: useGhostCoords ? gx : (pose.pos_x_m ?? pose.x_m ?? u.pos_x_m),
      y: useGhostCoords ? gy : (pose.pos_y_m ?? pose.y_m ?? u.pos_y_m),
      strength: onMap ? pose.strength : 0,
      ammo: pose.ammo ?? u.ammo_stock ?? 100,
      fuel: pose.fuel ?? u.fuel_stock ?? 100,
      intercepts_left: pose.intercepts_left ?? u.intercept_capacity ?? 0,
      fatigue_pct: pose.fatigue_pct ?? u.initial_fatigue_pct ?? 0,
      entrench_pct: pose.entrench_pct ?? 0,
      intelTier: tier,
      isHiddenFog: !onMap || tier === 0,
      isGhost: !!pose.is_ghost_contact || tier === 1,
      suppression: pose.suppression || 0,
      observed_activity: pose.observed_activity || '',
    };
  }
  const initTier = (fowRole !== 'god' && u.faction !== myFac)
    ? ((u.is_concealed_deployment || u.is_offmap_reinforcement) ? 0 : 1)
    : 2;
  return {
    x: u.pos_x_m,
    y: u.pos_y_m,
    strength: u.is_offmap_reinforcement ? 0 : u.initial_strength,
    ammo: u.ammo_stock ?? 100,
    fuel: u.fuel_stock ?? 100,
    intercepts_left: u.intercept_capacity ?? 0,
    fatigue_pct: u.initial_fatigue_pct || 0,
    entrench_pct: 0,
    intelTier: initTier,
    isHiddenFog: u.is_offmap_reinforcement || initTier === 0,
    isGhost: initTier === 1,
    suppression: 0,
  };
}

function compactUnitCallsign(u) {
  let s = String(u?.callsign || u?.unit_id || 'Unit')
    .replace(/\([^)]*\)/g, '')
    .replace(/^(Enemy|Hostile|Friendly|Allied)\s+/i, '')
    .replace(/\b(AFU|RuAF|SAF|MAF|PLA|US|UK|NATO)\s+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.includes('—')) {
    const parts = s.split('—').map(p => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const shortEquip = parts[1].split('&')[0].trim().split(' ').slice(0, 2).join(' ');
      s = `${parts[0]} · ${shortEquip}`;
    }
  }
  return s.length > 20 ? `${s.slice(0, 19).trim()}…` : s;
}

function describeStaminaState(fatiguePct) {
  const fat = Math.max(0, Math.min(100, Number(fatiguePct) || 0));
  const stam = Math.round(100 - fat);
  if (fat >= 75) return { stam, fat: Math.round(fat), label: 'Exhausted', icon: '🔴', color: '#ef4444' };
  if (fat >= 50) return { stam, fat: Math.round(fat), label: 'Fatigued', icon: '🟠', color: '#fb923c' };
  if (fat >= 25) return { stam, fat: Math.round(fat), label: 'Tired', icon: '🟡', color: '#facc15' };
  return { stam, fat: Math.round(fat), label: 'Fresh', icon: '🟢', color: '#38bdf8' };
}

function getControllableFriendlyIndices() {
  if (!currentReq?.scenario?.units) return [];
  const out = [];
  currentReq.scenario.units.forEach((u, idx) => {
    const lp = getLiveUnitPose(idx);
    if (canControlUnitQuiet(u) && (!lp || lp.strength > 1.0)) {
      out.push(idx);
    }
  });
  return out;
}

function getActingFriendlyUnit(forVerb = 'attack') {
  if (!currentReq?.scenario?.units) return null;
  const units = currentReq.scenario.units;
  if (selectedUnitIdx >= 0 && units[selectedUnitIdx]) {
    const sel = units[selectedUnitIdx];
    const lp = getLiveUnitPose(selectedUnitIdx);
    if (canControlUnitQuiet(sel) && (!lp || lp.strength > 1.0)) {
      if ((forVerb === 'arty' || forVerb === 'level') && sel.salvo_size === 0) {
        const artyIdx = getControllableFriendlyIndices().find(i => units[i].salvo_size > 0);
        if (typeof artyIdx === 'number') return units[artyIdx];
      }
      if (forVerb === 'drone' && classifyUnitBranch(sel) !== 'DRONE_SWARM') {
        const drIdx = getControllableFriendlyIndices().find(i => classifyUnitBranch(units[i]) === 'DRONE_SWARM' || units[i].domain === 2);
        if (typeof drIdx === 'number') return units[drIdx];
      }
      return sel;
    }
  }
  const friendlyIndices = getControllableFriendlyIndices();
  if (!friendlyIndices.length) return null;
  if (forVerb === 'arty' || forVerb === 'smoke') {
    const artyIdx = friendlyIndices.find(i => units[i].salvo_size > 0);
    if (typeof artyIdx === 'number') return units[artyIdx];
  }
  if (forVerb === 'drone') {
    const drIdx = friendlyIndices.find(i => classifyUnitBranch(units[i]) === 'DRONE_SWARM' || units[i].domain === 2);
    if (typeof drIdx === 'number') return units[drIdx];
  }
  const mainIdx = friendlyIndices.find(i => units[i].unit_id === currentReq.plan?.main_effort_unit_id);
  const chosenIdx = typeof mainIdx === 'number' ? mainIdx : friendlyIndices[0];
  selectedUnitIdx = chosenIdx;
  return units[chosenIdx];
}

function setOrderCommandArmed(armed, optionalVerb = null) {
  isOrderCommandArmed = !!armed;
  if (optionalVerb) {
    activeCommandVerb = optionalVerb;
  }
  document.body.classList.toggle('order-mode-armed', isOrderCommandArmed);
  if (questXrRig) {
    questXrRig.xrOrderArmed = isOrderCommandArmed;
  }
  syncCommandDockUi();
}

function setCommandVerb(verb, armOrder = true) {
  const nextVerb = verb || 'attack';
  if (armOrder && isOrderCommandArmed && activeCommandVerb === nextVerb) {
    // Pressing the already-armed verb button toggles back to safe Pan/Zoom mode!
    setOrderCommandArmed(false);
    return;
  }
  activeCommandVerb = nextVerb;
  if (armOrder) {
    isOrderCommandArmed = true;
    document.body.classList.add('order-mode-armed');
  }
  if (selectedUnitIdx >= 0 && document.getElementById('unitInspectorCard')?.style.display !== 'none') {
    inspectUnit(selectedUnitIdx, false);
  }
  syncCommandDockUi();
}

function setTacticalPingArmed(armed) {
  isTacticalPingArmed = !!armed;
  if (isTacticalPingArmed && isOrderCommandArmed) {
    isOrderCommandArmed = false;
    document.body.classList.remove('order-mode-armed');
  }
  document.body.classList.toggle('order-mode-armed', isOrderCommandArmed || isTacticalPingArmed);
  syncCommandDockUi();
  syncNativeOpenXrViewFlagsNow(true);
}

function syncCommandDockUi() {
  if (isOrderCommandArmed && isTacticalPingArmed) {
    isTacticalPingArmed = false;
  }
  document.querySelectorAll('#gamerCommandDock [data-cmdverb]').forEach(btn => {
    btn.classList.toggle('active', isOrderCommandArmed && btn.dataset.cmdverb === activeCommandVerb);
  });
  const pingBtn = document.getElementById('btnTogglePingMode');
  if (pingBtn) {
    pingBtn.classList.toggle('active', isTacticalPingArmed);
    pingBtn.innerHTML = isTacticalPingArmed
      ? '<span>🖐️ Cancel Ping</span><span class="cmd-key-pill">Esc</span>'
      : '<span>📍 Ping Ally</span><span class="cmd-key-pill">P</span>';
  }
  const toggleBtn = document.getElementById('btnToggleOrderMode');
  if (toggleBtn) {
    toggleBtn.classList.toggle('active', isOrderCommandArmed);
    toggleBtn.innerHTML = isOrderCommandArmed
      ? '<span>🖐️ Cancel</span><span class="cmd-key-pill">Esc</span>'
      : '<span>🎯 Order</span><span class="cmd-key-pill">O</span>';
  }
  const padOrderBtn = document.getElementById('btnMapPadOrder');
  if (padOrderBtn) {
    padOrderBtn.classList.toggle('armed', isOrderCommandArmed);
    padOrderBtn.textContent = isOrderCommandArmed ? '🎯 ARMED' : '🎯 Order';
  }
  const inspArmBtn = document.getElementById('btnInspArmOrder');
  if (inspArmBtn) {
    inspArmBtn.textContent = isOrderCommandArmed
      ? '🎯 Order Armed — Tap Target on 3D Map (or Cancel)'
      : '🎯 Issue Change Order on Map [O]';
  }
  const bezelHint = document.getElementById('copGestureBezelHint');
  if (bezelHint) {
    bezelHint.textContent = isOrderCommandArmed
      ? '🎯 ORDER MODE ARMED — TAP TARGET / ENEMY ON MAP (ESC TO CANCEL)'
      : '🖐️ DRAG TO PAN · PINCH / SCROLL TO ZOOM · PRESS [🎯 ORDER] TO COMMAND';
  }

  const allBtn = document.getElementById('btnSelectAllMyUnits');
  if (allBtn) allBtn.classList.toggle('active', allMyUnitsSelected);

  const chip = document.getElementById('dockSelectedUnitChip');
  const hint = document.getElementById('dockHintText');
  if (chip) {
    if (allMyUnitsSelected) {
      chip.textContent = '🟦 ALL MY UNITS [A]';
      chip.style.borderColor = '#34d399';
      chip.style.color = '#a7f3d0';
    } else if (selectedTaskForceUnitIds.size > 1) {
      const gLbl = activeTaskForceSlot > 0 ? `G${activeTaskForceSlot} · ` : '';
      chip.textContent = `🟦 ${gLbl}TASK FORCE (${selectedTaskForceUnitIds.size} UNITS)`;
      chip.style.borderColor = '#34d399';
      chip.style.color = '#a7f3d0';
    } else if (selectedUnitIdx >= 0 && currentReq?.scenario?.units?.[selectedUnitIdx]) {
      const u = currentReq.scenario.units[selectedUnitIdx];
      const fList = getControllableFriendlyIndices();
      const hk = fList.indexOf(selectedUnitIdx);
      const hkTag = hk >= 0 && hk < 9 ? `[${hk + 1}] ` : '';
      chip.textContent = `${u.faction === 0 ? '🟦' : '🟥'} ${hkTag}${(u.callsign || u.unit_id).slice(0, 22)}`;
      chip.style.borderColor = u.faction === 0 ? '#38bdf8' : '#f87171';
      chip.style.color = u.faction === 0 ? '#bae6fd' : '#fecaca';
    } else {
      chip.textContent = '🟦 Roster [1–9]';
      chip.style.borderColor = '#38bdf8';
      chip.style.color = '#bae6fd';
    }
  }
  if (hint) {
    if (isTacticalPingArmed) {
      hint.innerHTML = '<b style="color:#38bdf8;">📍 Tap Terrain to Ping Allies</b><br/><span style="color:#fde047;">[Esc] Cancel</span>';
      return;
    }
    if (!isOrderCommandArmed) {
      hint.innerHTML = '🖐️ <b>Pan/Zoom Safe</b><br/>Press [O] or [P] Ping';
      return;
    }
    const shortLabels = {
      attack: '⚔️ Tap Target/Enemy',
      cover: '🎯 Tap SBF Crest',
      defend: '🛡️ Tap Dig-In Pos',
      smoke: '💨 Tap Smoke Sector',
      recce: '🔭 Tap Recce Sector',
      drone: '🛸 Tap Drone Target',
      arty: '💥 Tap Arty Target',
      level: '🏢💥 Tap Urban Sector to Level',
      resupply: '🚚 Tap Supply Unit',
      reinforce: '🚁 Tap QRF Drop',
    };
    hint.innerHTML = `<b>${shortLabels[activeCommandVerb] || shortLabels.attack}</b><br/><span style="color:#fde047;">[Esc] Cancel</span>`;
  }
}

async function issueAttackOnEnemyUnit(enemyIdx) {
  if (!currentReq?.scenario?.units?.[enemyIdx]) return;
  const enemy = currentReq.scenario.units[enemyIdx];
  const ep = getLiveUnitPose(enemyIdx);
  const ex = Math.round(ep ? ep.x : enemy.pos_x_m);
  const ey = Math.round(ep ? ep.y : enemy.pos_y_m);

  if (activeCommandVerb === 'reinforce') {
    await dispatchHigherHqReinforcements(ex, ey);
    setCommandVerb('attack');
    return;
  }

  const actor = allMyUnitsSelected ? null : getActingFriendlyUnit(activeCommandVerb);
  if (!allMyUnitsSelected && activeCommandVerb !== 'recce' && (!actor || !canControlUnitInActiveSeat(actor))) return;

  // Open 5-Element Quick Military Change-Order (FRAGO) Tactical Popup targeting this Enemy Formation!
  openFragoOrderPopup({
    wx: ex,
    wy: ey,
    actorUnit: actor,
    isAllUnits: allMyUnitsSelected,
    targetEnemy: enemy,
    initialVerb: activeCommandVerb,
  });
}

async function handleBattlefieldWorldClick(wx, wy, isRightClick = false) {
  if (!currentReq?.scenario) return;
  const units = currentReq.scenario.units || [];
  const myFaction = getPlayerFaction();

  // 0. If Commander clicked "📍 Map" on a specific formation row inside Step 3 Unit-by-Unit Plan Builder,
  //    assign this 3D terrain grid directly to that formation's planned task and return to Step 3!
  if (pendingStep3UnitTargetPick) {
    const pick = pendingStep3UnitTargetPick;
    pendingStep3UnitTargetPick = null;
    await applyStep3UnitTargetFromMap(pick.unitId, Math.round(wx), Math.round(wy));
    return;
  }

  // 0b. If Docked Echelon-Adaptive Battle Plan Studio (Step 3) is active, handle Zero-MGRS Smart-Snap,
  //     Multi-Waypoint Sketching, Friendly Unit Selection, or CHOD Strategic Objective Picking!
  if (isPlanStudioDockedActive()) {
    const handled = await handlePlanStudioMapClick(wx, wy, isRightClick);
    if (handled) return;
  }

  // 0b2. If Allied Tactical Terrain Ping (`📍 Ping Ally` / [P]) is armed, drop a 6-second coalition-only 3D ping & disarm back to Safe Pan/Zoom!
  if (isTacticalPingArmed) {
    emitAlliedTacticalPing(wx, wy);
    setTacticalPingArmed(false);
    return;
  }

  // 0b3. If S2 / GEOINT Urban Intelligence map delineation tool (`erect` / `demolish`) is active in the Left Monitor S2 Intel tab, apply zone mutation!
  if (s2ActiveMapTool !== 'none' && activeStage === 2) {
    await handleS2UrbanMapClick(wx, wy);
    return;
  }

  // 0c. Outside Step 3 Plan Studio, require explicit Order Mode button (`🎯 Issue Order`) so map pan/zoom
  //     NEVER accidentally selects units or triggers the Change-Order (FRAGO) popup!
  if (!isOrderCommandArmed) {
    const fp = document.getElementById('fragoOrderPopup');
    if (fp && fp.style.display === 'block') {
      closeFragoOrderPopup();
    }
    let hitUtil = null;
    if (showInfraOverlay) {
      hitUtil = inspectNearestUtilityAtWorld(wx, wy, false);
    }
    if (!hitUtil && sandModel.showBuildings) {
      inspectNearestUrbanZoneAtWorld(wx, wy, false);
    }
    return;
  }

  const pickRadius = Math.max(150, (currentReq.scenario.terrain?.cell_size_meters || 60) * 2.9);

  // Check if click landed on an alive 3D unit
  let hitIdx = -1;
  let bestDist = pickRadius;
  units.forEach((u, idx) => {
    const lp = getLiveUnitPose(idx);
    if (!lp || lp.strength <= 1.0) return;
    if (lp.isHiddenFog && fowRole !== 'god' && u.faction !== myFaction) return;
    if (
      lp.isGhost &&
      fowRole !== 'god' &&
      u.faction !== myFaction &&
      !['recce', 'drone', 'arty', 'smoke'].includes(activeCommandVerb)
    ) {
      return;
    }
    const d = Math.hypot(lp.x - wx, lp.y - wy);
    if (d < bestDist) {
      bestDist = d;
      hitIdx = idx;
    }
  });

  if (hitIdx >= 0) {
    const hitUnit = units[hitIdx];
    const hp = getLiveUnitPose(hitIdx);
    // Left-click on Friendly unit in Resupply mode -> open Change-Order popup pre-set to Resupply that unit
    if (!isRightClick && hitUnit.faction === myFaction && activeCommandVerb === 'resupply') {
      const tx = Math.round(hp ? hp.x : hitUnit.pos_x_m);
      const ty = Math.round(hp ? hp.y : hitUnit.pos_y_m);
      openFragoOrderPopup({
        wx: tx,
        wy: ty,
        actorUnit: hitUnit,
        isAllUnits: false,
        targetEnemy: null,
        initialVerb: 'resupply',
      });
      return;
    }
    // Left-click on Friendly unit in standard mode -> select unit (and close any open FRAGO popup)
    if (!isRightClick && hitUnit.faction === myFaction && activeCommandVerb === 'attack') {
      closeFragoOrderPopup();
      allMyUnitsSelected = false;
      inspectUnit(hitIdx, false);
      syncCommandDockUi();
      battleAudio.playUiPing(860);
      if (hp) sandModel.spawnCommandRipple(hp.x, hp.y, 0x38bdf8);
      return;
    }
    // Click or Right-click on Enemy unit -> open Quick Change-Order (FRAGO) Popup targeting Enemy!
    if (hitUnit.faction !== myFaction) {
      await issueAttackOnEnemyUnit(hitIdx);
      return;
    }
  }

  // Terrain click at (wx, wy)
  const rx = Math.round(wx);
  const ry = Math.round(wy);
  const verb = isRightClick ? 'attack' : activeCommandVerb;

  if (verb === 'reinforce') {
    await dispatchHigherHqReinforcements(rx, ry);
    setCommandVerb('attack');
    return;
  }

  // Pre-battle H+00:00 Assembly Reposition when in Staging & map editor bar is open & verb === 'attack'
  // STILL offers the Quick Change-Order popup (with an option to reposition OR assign mission task!),
  // so clicking terrain with a selected unit ALWAYS opens the structured Military Change-Order Popup!
  const actor = allMyUnitsSelected ? null : getActingFriendlyUnit(verb);
  if (!allMyUnitsSelected && verb !== 'recce' && (!actor || !canControlUnitInActiveSeat(actor))) return;

  openFragoOrderPopup({
    wx: rx,
    wy: ry,
    actorUnit: actor,
    isAllUnits: allMyUnitsSelected,
    targetEnemy: null,
    initialVerb: verb,
  });
}

function raycastTerrainEvent(e) {
  if (!sandModel.terrainMesh || !currentReq) return null;
  const vr = getViewportRect();
  const ndc = new THREE.Vector2(
    ((e.clientX - vr.left) / Math.max(1, vr.width)) * 2 - 1,
    -((e.clientY - vr.top) / Math.max(1, vr.height)) * 2 + 1
  );
  raycaster.setFromCamera(ndc, sandModel.camera);
  const hits = raycaster.intersectObject(sandModel.terrainMesh, false);
  if (!hits.length) return null;
  const localPt = sandModel.tableGroup.worldToLocal(hits[0].point.clone());
  return sandModel.tableToWorld(localPt);
}

// --- 3D Terrain Raycast Interaction with Multi-Touch Pinch & Drag Suppression Guard ---
const raycaster = new THREE.Raycaster();

sandModel.renderer.domElement.addEventListener('pointerdown', (e) => {
  activeMapPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (activeMapPointers.size >= 2) {
    gestureHadMultiTouch = true;
    gestureCooldownUntilMs = performance.now() + 420;
  } else {
    pointerDownXY = { x: e.clientX, y: e.clientY };
  }
});

sandModel.renderer.domElement.addEventListener('pointermove', (e) => {
  if (activeMapPointers.has(e.pointerId)) {
    const start = activeMapPointers.get(e.pointerId);
    if (activeMapPointers.size >= 2 || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 7) {
      gestureCooldownUntilMs = performance.now() + 260;
    }
    return;
  }
  // Lightweight callsign hover reveal while .mil-marker has pointer-events: none
  if (unitMarkerEls.length) {
    for (let i = 0; i < unitMarkerEls.length; i++) {
      const el = unitMarkerEls[i]?.el;
      if (!el || el.style.display === 'none') continue;
      const mx = parseFloat(el.style.left) || -999;
      const my = parseFloat(el.style.top) || -999;
      el.classList.toggle('hover-near', Math.hypot(e.clientX - mx, e.clientY - (my - 18)) <= 26);
    }
  }
});

const clearTrackedPointer = (e) => {
  activeMapPointers.delete(e.pointerId);
  if (activeMapPointers.size === 0) {
    setTimeout(() => { gestureHadMultiTouch = false; }, 80);
  }
};
sandModel.renderer.domElement.addEventListener('pointercancel', clearTrackedPointer);

sandModel.renderer.domElement.addEventListener('wheel', () => {
  gestureCooldownUntilMs = performance.now() + 260;
}, { passive: true });

sandModel.renderer.domElement.addEventListener('contextmenu', async (e) => {
  e.preventDefault();
  if (gestureHadMultiTouch || performance.now() < gestureCooldownUntilMs) return;
  if (Math.hypot(e.clientX - pointerDownXY.x, e.clientY - pointerDownXY.y) > 7) return;
  if (!isOrderCommandArmed && !isPlanStudioDockedActive()) return;
  const pt = raycastTerrainEvent(e);
  if (pt) {
    await handleBattlefieldWorldClick(pt.wx, pt.wy, true);
  }
});

sandModel.renderer.domElement.addEventListener('pointerup', async (e) => {
  const wasMulti = gestureHadMultiTouch || activeMapPointers.size >= 2;
  clearTrackedPointer(e);
  if (e.button === 2) return; // Handled by contextmenu right-click
  if (wasMulti || performance.now() < gestureCooldownUntilMs) return;
  if (Math.hypot(e.clientX - pointerDownXY.x, e.clientY - pointerDownXY.y) > 7) return;
  const pt = raycastTerrainEvent(e);
  if (!pt) return;
  const { wx, wy } = pt;

  // 0. Legacy Radial Action fallback
  if (pendingRadialAction) {
    await executeRadialTerrainOrder(pendingRadialAction, wx, wy);
    return;
  }

  // 1. 360-degree 3D Sightline (LOS) Scanner
  if (activeInteraction === 'los') {
    const maxRange = Math.max(1200, currentReq.scenario.terrain.cell_size_meters * 26);
    sandModel.cast3dViewshed(wx, wy, maxRange);
    const elev = sandModel.sampleElevationBilinear(wx, wy);
    document.getElementById('losReadout').textContent =
      `Observer: ${worldToMgrsString(wx, wy)} (${elev.toFixed(1)}m ASL) · Radius ${(maxRange / 1000).toFixed(1)}km`;
    return;
  }

  if (radialOpenForUnitIdx >= 0) {
    radialOpenForUnitIdx = -1;
    if (radialMenuEl) radialMenuEl.style.display = 'none';
  }

  // 2. Optional Map Editor Tools (Spawn Unit, Draw Tactical Graphic, Demo Crossing, Multi-Waypoint)
  if (activePlotTool === 'spawn' && equipmentCatalog.length) {
    if (currentReq.scenario.units.length >= 128) {
      setBanner('Maximum 128 tactical sub-units reached.');
      return;
    }
    const tpl = equipmentCatalog[Number(document.getElementById('catalogSelect').value) || 0];
    const uid = `u_${Date.now() % 10000}`;
    currentReq.scenario.units.push({
      unit_id: uid,
      callsign: tpl.display_name,
      sidc: tpl.sidc,
      faction: tpl.faction,
      pos_x_m: Math.round(wx),
      pos_y_m: Math.round(wy),
      initial_strength: tpl.initial_strength,
      max_speed_mps: tpl.max_speed_mps,
      weapon_range_m: tpl.weapon_range_m,
      sensor_range_m: tpl.sensor_range_m,
      ammo_stock: tpl.ammo_stock,
      fuel_stock: tpl.fuel_stock,
      direct_fire_lethality: tpl.direct_fire_lethality,
      salvo_size: tpl.salvo_size,
      salvo_p_hit: tpl.salvo_p_hit,
      intercept_capacity: tpl.intercept_capacity,
      intercept_p_kill: tpl.intercept_p_kill,
      armor_resilience: tpl.armor_resilience,
      domain: tpl.domain ?? 0,
    });
    if (currentReq.plan.sync_matrix.length < 64) {
      currentReq.plan.sync_matrix.push({
        task_id: `t_${Date.now() % 10000}`,
        assigned_unit_id: uid,
        kind: tpl.salvo_size > 0 && (tpl.domain ?? 0) === 0 ? 4 : (tpl.faction === 0 ? 1 : 0),
        earliest_start_sec: 10,
        depends_on_task_ids: [],
        c2_delay_sec: 2,
        target_x_m: currentReq.scenario.objective_x_m,
        target_y_m: currentReq.scenario.objective_y_m,
        waypoints_xy_m: [],
        target_unit_id: '',
        expected_duration_sec: 600,
        weibull_shape_k: 2.2,
      });
    }
    renderCoaStageControls();
    sandModel.rebuildSalvoArcs(currentReq.scenario);
    rebuildProjectedMarkers();
    await runSimulation();
    return;
  }

  if (activePlotTool === 'graphic') {
    const kind = document.getElementById('graphicKindSelect').value;
    const rawLbl = document.getElementById('graphicLabelInput').value.trim();
    currentReq.plan.control_graphics = currentReq.plan.control_graphics || [];

    if (kind === 'SUPPORT_BY_FIRE') {
      const ox = currentReq.scenario.objective_x_m, oy = currentReq.scenario.objective_y_m;
      const spread = currentReq.scenario.terrain.cell_size_meters * 4.5;
      currentReq.plan.control_graphics.push({
        graphic_id: `g_${Date.now() % 10000}`,
        graphic_kind: 'SUPPORT_BY_FIRE',
        label: rawLbl || 'SBF NEW',
        faction: 0,
        points_xy_m: [[wx, wy], [ox - spread, oy], [ox + spread, oy]],
      });
      setBanner('Plotted Overwatch sector on draped map.');
      await refreshDrapedMap();
      return;
    }

    if (!pendingGraphicStart) {
      pendingGraphicStart = [wx, wy];
      setBanner('Click end point on the 3D Map to complete tactical arrow/line…');
    } else {
      currentReq.plan.control_graphics.push({
        graphic_id: `g_${Date.now() % 10000}`,
        graphic_kind: kind,
        label: rawLbl || kind.replace('_', ' '),
        faction: 0,
        points_xy_m: [pendingGraphicStart, [wx, wy]],
      });
      pendingGraphicStart = null;
      setBanner('Tactical graphic added to map.');
      setTimeout(() => setBanner(''), 2600);
      await refreshDrapedMap();
    }
    return;
  }

  if (activePlotTool === 'demo') {
    currentReq.scenario.bridge_demolition_x_m = wx;
    currentReq.scenario.bridge_demolition_y_m = wy;
    currentReq.scenario.bridge_demolition_time_sec = 300;
    const d = currentReq.scenario.terrain.cell_size_meters * 3;
    currentReq.plan.control_graphics = currentReq.plan.control_graphics || [];
    currentReq.plan.control_graphics.push({
      graphic_id: `demo_${Date.now() % 1000}`,
      graphic_kind: 'OBSTACLE_BELT',
      label: 'SPAN DEMO (H+5m)',
      faction: 1,
      points_xy_m: [[wx - d, wy], [wx + d, wy]],
    });
    setBanner('💥 Scheduled Bridge/Crossing Demolition at H+05:00!');
    await refreshDrapedMap();
    await runSimulation();
    setTimeout(() => setBanner(''), 3000);
    return;
  }

  if (activePlotTool === 'waypoint') {
    if (pendingWaypoints.length < 4) {
      pendingWaypoints.push([Math.round(wx), Math.round(wy)]);
      sandModel.spawnCommandRipple(wx, wy, 0x38bdf8);
      document.getElementById('wpStatusLabel').textContent =
        `Queued ${pendingWaypoints.length} waypoint(s): ${pendingWaypoints.map((_, i) => 'W' + (i + 1)).join(' → ')} → Objective`;
    }
    return;
  }

  // 3. Default Direct Gamer RTS Click-to-Select / Click-to-Engage / Click-to-Command (works from EVERY screen!)
  await handleBattlefieldWorldClick(wx, wy, false);
});

// --- Projected MIL-STD-2525D SVG Callouts & Geographic Landmark Pins ---
function rebuildProjectedMarkers() {
  overlayEl.innerHTML = '';
  unitMarkerEls = [];
  landmarkEls = [];
  if (!currentReq) return;

  // Geographic landmarks
  (currentReq.scenario.landmarks || []).forEach(lm => {
    const el = document.createElement('div');
    el.className = 'geo-pin';
    el.textContent = lm.label;
    overlayEl.appendChild(el);
    landmarkEls.push({ lm, el });
  });

  // MIL-STD-2525D Unit Symbols
  const mySeat = mpRoomState && mpActiveSeatId
    ? (mpRoomState.seats || []).find(s => s.seat_id === mpActiveSeatId)
    : null;
  const myUnitSet = new Set(mySeat?.controlled_unit_ids || []);

  (currentReq.scenario.units || []).forEach((u, idx) => {
    const el = document.createElement('div');
    const inMySlice = mySeat && myUnitSet.has(u.unit_id);
    const ownerSeat = mpRoomState
      ? (mpRoomState.seats || []).find(s => (s.controlled_unit_ids || []).includes(u.unit_id))
      : null;
    const isBotUnit = ownerSeat && !ownerSeat.is_human_occupied;
    el.className = `mil-marker ${inMySlice ? 'my-slice' : ''} ${isBotUnit ? 'bot-slice' : ''}`;
    el.title = u.callsign || u.unit_id;
    const badgePrefix = inMySlice ? '★ ' : (mpRoomState && isBotUnit ? '🤖 ' : '');
    const initStamRatio = Math.max(0, Math.min(1, 1 - (u.initial_fatigue_pct || 0) / 100));
    const initLace = computeUnitLaceReport({ spec: u, healthRatio: 1.0, staminaRatio: initStamRatio });
    el.innerHTML = `
      <div class="mil-callsign">${badgePrefix}${compactUnitCallsign(u)}</div>
      <div class="mil-svg-slot">${buildMilStd2525Svg(u, 1.0, u.unit_id === currentReq.plan.main_effort_unit_id, initStamRatio, initLace)}</div>
      <div class="mil-status-slot"></div>
      <div class="mil-stem"></div>
    `;
    el.addEventListener('click', async (ev) => {
      if (!isOrderCommandArmed) return;
      ev.stopPropagation();
      const myFaction = getPlayerFaction();
      if (u.faction === myFaction) {
        allMyUnitsSelected = false;
        inspectUnit(idx, false);
        syncCommandDockUi();
        battleAudio.playUiPing(860);
      } else {
        await issueAttackOnEnemyUnit(idx);
      }
    });
    el.addEventListener('contextmenu', async (ev) => {
      if (!isOrderCommandArmed) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (u.faction !== getPlayerFaction()) {
        await issueAttackOnEnemyUnit(idx);
      }
    });
    overlayEl.appendChild(el);
    unitMarkerEls.push({ el, badgePrefix, baseCallsign: compactUnitCallsign(u), lastLaceKey: initLace.key, lastStatusKey: '', wasGhost: false });
  });
}

function inspectUnit(idx, openRadial = false) {
  selectedUnitIdx = idx;
  const u = currentReq?.scenario?.units?.[idx];
  unitMarkerEls.forEach((m, i) => m.el.classList.toggle('selected', i === idx));
  if (!u) {
    radialOpenForUnitIdx = -1;
    if (radialMenuEl) radialMenuEl.style.display = 'none';
    document.getElementById('unitInspectorCard').style.display = 'none';
    sandModel.showUnitRanges(null, showEnemyRings);
    return;
  }
  sandModel.showUnitRanges(u, showEnemyRings);
  const mySeat = mpRoomState && mpActiveSeatId
    ? (mpRoomState.seats || []).find(s => s.seat_id === mpActiveSeatId)
    : null;
  const allowedFaction = mySeat ? mySeat.faction : 0;
  if (openRadial && u.faction === allowedFaction && canControlUnitInActiveSeat(u)) {
    radialOpenForUnitIdx = idx;
    battleAudio.playUiPing(840);
  } else {
    radialOpenForUnitIdx = -1;
    if (radialMenuEl) radialMenuEl.style.display = 'none';
  }
  const card = document.getElementById('unitInspectorCard');
  card.style.display = 'block';
  document.getElementById('inspCallsign').textContent = u.callsign;
  const lp = getLiveUnitPose(idx);
  const st = describeStaminaState(lp ? lp.fatigue_pct : (u.initial_fatigue_pct || 0));
  const fatPenaltyNote = st.fat >= 35
    ? ` <span style="color:${st.color}; font-size:9.5px;">(-${Math.round(42 * (st.fat / 100) ** 2)}% spd, +${Math.round(85 * (st.fat / 100))}% C2 lag)</span>`
    : '';
  const entPct = Math.round(lp ? (lp.entrench_pct || 0) : 0);
  const entLine = u.domain <= 1 && (entPct > 4 || u.armor_resilience >= 1.22)
    ? `<div><b>🛡️ Entrenchment:</b> <span style="color:${entPct >= 95 ? '#34d399' : '#fde047'}; font-weight:800;">${entPct >= 95 ? 'Fortified 100% (+35% cover)' : `⛏️ Digging In ${entPct}% (+${Math.round(0.35 * entPct)}% cover)`}</span></div>`
    : '';
  const curAmmo = lp ? lp.ammo : (u.ammo_stock ?? 100);
  const curFuel = lp ? lp.fuel : (u.fuel_stock ?? 100);
  const baseAmmo = Math.max(20, liveOriginalAmmoByUnitId.get(u.unit_id) || u.original_ammo_stock || u.ammo_stock || 100);
  const baseFuel = Math.max(20, liveOriginalFuelByUnitId.get(u.unit_id) || u.original_fuel_stock || u.fuel_stock || 100);
  const ammoPctInsp = Math.min(140, Math.round((curAmmo / baseAmmo) * 100));
  const fuelPctInsp = Math.min(140, Math.round((curFuel / baseFuel) * 100));
  const curStrVal = lp ? lp.strength : u.initial_strength;
  const initStrVal = Math.max(10, liveOriginalStrengthByUnitId.get(u.unit_id) || u.original_initial_strength || u.initial_strength || 100);
  const inspLace = computeUnitLaceReport({
    spec: u,
    pose: lp,
    healthRatio: curStrVal / initStrVal,
    staminaRatio: st.stam / 100,
    baseAmmo,
    baseFuel,
  });
  const mkLacePill = (ltr, tier) =>
    `<span style="display:inline-block; padding:1px 5px; border-radius:3px; background:${tier.bg}; border:1px solid ${tier.border}; color:${tier.fg}; font-family:var(--mono); font-weight:900; font-size:9.5px;">${ltr}:${tier.label}</span>`;
  const laceLine = `<div style="margin:3px 0;"><b>📋 LACE Status:</b> ${mkLacePill('L', inspLace.L)} ${mkLacePill('A', inspLace.A)} ${mkLacePill('C', inspLace.C)} ${mkLacePill('E', inspLace.E)}</div>`;
  const ammoColInsp = inspLace.A.code === 'BLK' ? '#f43f5e' : (inspLace.A.code === 'RED' ? '#ef4444' : (inspLace.A.code === 'AMB' ? '#facc15' : '#34d399'));
  const fuelColInsp = inspLace.L.code === 'BLK' ? '#f43f5e' : (inspLace.L.code === 'RED' ? '#ef4444' : (inspLace.L.code === 'AMB' ? '#facc15' : '#34d399'));
  const curIntLeft = lp ? lp.intercepts_left : u.intercept_capacity;
  const obsAct = (lp && lp.observed_activity) ? lp.observed_activity : '';
  const obsLine = obsAct
    ? `<div><b>🔭 Activity / Intel:</b> <span style="color:${lp?.isGhost ? '#fde047' : '#6ee7b7'}; font-weight:800;">${obsAct}</span></div>`
    : '';
  document.getElementById('inspDetails').innerHTML = `
    <div><b>Location:</b> <span style="font-family:var(--mono);">${worldToMgrsString(lp ? lp.x : u.pos_x_m, lp ? lp.y : u.pos_y_m)}</span></div>
    ${laceLine}
    ${obsLine}
    <div><b>Strength:</b> ${(lp ? lp.strength : u.initial_strength).toFixed(0)} · <b>Armor:</b> ${u.armor_resilience.toFixed(2)}x</div>
    <div><b>🔶 Ammo:</b> <span style="color:${ammoColInsp}; font-weight:800;">${curAmmo <= 0.6 ? 'WINCHESTER (0%)' : `${curAmmo.toFixed(0)} (${ammoPctInsp}%)`}</span> · <b>⛽ Fuel:</b> <span style="color:${fuelColInsp}; font-weight:800;">${curFuel.toFixed(0)} (${fuelPctInsp}%)</span></div>
    <div><b>⚡ Stamina:</b> <span style="color:${st.color}; font-weight:800;">${st.icon} ${st.stam}% (${st.label})</span>${fatPenaltyNote}</div>
    ${entLine}
    <div><b>Weapon / Sensor:</b> ${(u.weapon_range_m / 1000).toFixed(1)}km / ${(u.sensor_range_m / 1000).toFixed(1)}km</div>
    ${u.salvo_size > 0 ? `<div><b>Precision Salvo:</b> ${u.salvo_size} rds (Hit ${(u.salvo_p_hit * 100).toFixed(0)}%)</div>` : ''}
    ${(u.intercept_capacity > 0 || curIntLeft > 0) ? `<div><b>Air/Drone Shield:</b> ${curIntLeft} SAM intercepts ready</div>` : ''}
  `;
}

document.getElementById('btnCloseInsp').addEventListener('click', () => inspectUnit(-1));

function projectToScreen(vec3) {
  const world = sandModel.tableGroup.localToWorld(vec3.clone());
  world.project(sandModel.camera);
  if (world.z > 1.0) return null;
  const vr = getViewportRect();
  return {
    x: vr.left + (world.x * 0.5 + 0.5) * vr.width,
    y: vr.top + (-world.y * 0.5 + 0.5) * vr.height,
  };
}

// --- Main Render & Controlled Rehearsal Loop ---
const clock = new THREE.Clock();

sandModel.renderer.setAnimationLoop(() => {
  if (isNativeOpenXrHybrid) {
    syncNativeOpenXrViewFlagsNow(false);
  }
  if ((appActiveMode === 'simulation' || appActiveMode === 'trainer') && !sandModel.renderer.xr.isPresenting) {
    return;
  }
  const dt = Math.min(0.1, clock.getDelta());
  const nowSec = clock.elapsedTime;
  controls.update();

  let frame0 = null;
  let frame1 = null;
  let alpha = 0;
  if (!branchReplayPreviewMode && liveCurrTickFrame) {
    const prevF = livePrevTickFrame || liveCurrTickFrame;
    const currF = liveCurrTickFrame;
    alpha = (liveGameStatus === 1)
      ? Math.min(1, Math.max(0, (performance.now() - liveTickArrivedMs) / 250))
      : 1.0;
    frame0 = { time_sec: prevF.sim_time_sec, units: prevF.units };
    frame1 = { time_sec: currF.sim_time_sec, units: currF.units };
    const interpTime = prevF.sim_time_sec + (currF.sim_time_sec - prevF.sim_time_sec) * alpha;
    document.getElementById('clockLabel').textContent = formatClock(interpTime);
    const scrub = document.getElementById('timeScrubber');
    if (scrub) {
      scrub.max = 100;
      scrub.value = Math.round((interpTime / Math.max(1, currF.total_horizon_sec)) * 100);
    }
  } else if (branchReplayPreviewMode && currentReplay?.frames?.length) {
    const frames = currentReplay.frames;
    if (isPlaying) {
      playFrameFloat += dt * 2.4 * playbackSpeed;
      if (playFrameFloat >= frames.length - 1) {
        playFrameFloat = frames.length - 1;
        endHoldTimer += dt;
        if (endHoldTimer >= 1.6) {
          playFrameFloat = 0;
          endHoldTimer = 0;
        }
      }
      const fIdx = Math.floor(playFrameFloat);
      document.getElementById('timeScrubber').value = fIdx;
    }
    const i0 = Math.min(frames.length - 1, Math.max(0, Math.floor(playFrameFloat)));
    const i1 = Math.min(frames.length - 1, i0 + 1);
    alpha = Math.max(0, Math.min(1, playFrameFloat - i0));
    frame0 = frames[i0];
    frame1 = frames[i1];
    if (frame0) {
      const interpTime = frame0.time_sec + ((frame1 ? frame1.time_sec : frame0.time_sec) - frame0.time_sec) * alpha;
      document.getElementById('clockLabel').textContent = formatClock(interpTime);
    }
  }

  const camDist = sandModel.camera.position.distanceTo(controls.target);
  const visUnits = sandModel.updateMiniaturesAndFx({
    frame: frame0,
    nextFrame: frame1,
    alpha,
    isPlaying,
    dt,
    fowRole,
    cameraDist: camDist,
  });

  // Update projected 2D MIL-STD-2525D callouts & landmarks
  if (!sandModel.renderer.xr.isPresenting && currentReq) {
    landmarkEls.forEach(({ lm, el }) => {
      const p = sandModel.worldToTable(lm.pos_x_m, lm.pos_y_m);
      p.y += 0.012;
      const scr = projectToScreen(p);
      if (!scr) { el.style.display = 'none'; return; }
      el.style.display = 'block';
      el.style.left = `${scr.x}px`;
      el.style.top = `${scr.y}px`;
    });

    updateFloatingSitingPins2d();
    renderTacticalMinimap2d(visUnits);
    renderAlliedTeammateOverlay2d(performance.now());
    syncPostBattleReplayHud();

    visUnits.forEach((info, idx) => {
      const m = unitMarkerEls[idx];
      if (!m) return;
      if (!info) {
        m.el.style.display = 'none';
        return;
      }
      const anchor = info.center.clone();
      anchor.y += 0.024;
      const scr = projectToScreen(anchor);
      if (!scr) {
        m.el.style.display = 'none';
        return;
      }
      m.el.style.display = 'flex';
      m.el.style.left = `${scr.x}px`;
      m.el.style.top = `${scr.y}px`;
      m.el.classList.toggle('ghost-contact', !!info.isGhost);

      if (info.isGhost) {
        const hasSeen = liveLastKnownEnemyXY.has(info.spec?.unit_id);
        const ghostLbl = hasSeen ? '❓ LAST KNOWN' : '❓ S2 ESTIMATE';
        if (!m.wasGhost || m.lastGhostLbl !== ghostLbl) {
          m.wasGhost = true;
          m.lastGhostLbl = ghostLbl;
          m.lastLaceKey = '';
          m.el.querySelector('.mil-svg-slot').innerHTML = `<div class="ghost-badge">${ghostLbl}</div>`;
          m.el.querySelector('.mil-status-slot').innerHTML = '';
        }
        return;
      } else if (m.wasGhost) {
        m.wasGhost = false;
        m.lastLaceKey = '';
      }

      const fatPct = info.pose?.fatigue_pct ?? info.spec?.initial_fatigue_pct ?? 0;
      const stamRatio = Math.max(0, Math.min(1, 1 - fatPct / 100));
      const lace = computeUnitLaceReport({
        spec: info.spec,
        pose: info.pose,
        healthRatio: info.ratio,
        staminaRatio: stamRatio,
        baseAmmo: liveOriginalAmmoByUnitId.get(info.spec.unit_id),
        baseFuel: liveOriginalFuelByUnitId.get(info.spec.unit_id),
      });
      const ownerInfo = resolveUnitOwnerSeatInfo(info.spec);
      const laceWithOwnerKey = `${lace.key}_${ownerInfo ? ownerInfo.pipText : ''}`;
      if (laceWithOwnerKey !== m.lastLaceKey) {
        m.lastLaceKey = laceWithOwnerKey;
        m.el.querySelector('.mil-svg-slot').innerHTML =
          buildMilStd2525Svg(info.spec, info.ratio, info.spec.unit_id === currentReq.plan.main_effort_unit_id, stamRatio, lace);
        const csEl = m.el.querySelector('.mil-callsign');
        if (csEl) {
          const ownerTag = ownerInfo
            ? `<span style="display:inline-block;padding:0 4px;margin-right:3px;border-radius:3px;background:rgba(9,15,26,0.94);border:1px solid ${ownerInfo.hex};color:${ownerInfo.hex};font-size:8px;font-weight:900;">${ownerInfo.pipText}</span>`
            : '';
          const dot = (t, l) => `<span style="display:inline-block;padding:0 3px;margin-left:2px;border-radius:2px;background:${t.bg};border:1px solid ${t.border};color:${t.fg};font-size:8px;font-weight:900;">${l}</span>`;
          csEl.innerHTML = `${ownerTag}${m.badgePrefix || ''}${m.baseCallsign || compactUnitCallsign(info.spec)} ${dot(lace.L, 'L')}${dot(lace.A, 'A')}${dot(lace.C, 'C')}${dot(lace.E, 'E')}`;
        }
      }

      const sup = info.pose ? info.pose.suppression : 0;
      const activeTid = String(info.pose?.active_task_id || '');
      const isResting = activeTid.includes('live_rest_');
      const isRecceActive = activeTid.includes('recce');
      const isExh = fatPct >= 75;
      const entPct = info.pose?.entrench_pct ?? 0;
      const isDiggingNow =
        liveGameStatus === 1 &&
        !isResting &&
        (activeTid.includes('entrench') || activeTid.includes('hold') || activeTid.includes('ord_')) &&
        entPct >= 4 &&
        entPct < 96;
      const digBucket = isDiggingNow ? Math.max(10, Math.round(entPct / 10) * 10) : 0;
      const airSt2d = Number(info.pose?.air_sortie_state || 0);
      const statusKey = `${sup}_${isResting ? 1 : 0}_${isExh ? 1 : 0}_${digBucket}_${isRecceActive ? 1 : 0}_${airSt2d}`;
      if (statusKey !== m.lastStatusKey) {
        m.lastStatusKey = statusKey;
        const slot = m.el.querySelector('.mil-status-slot');
        if (airSt2d === 2) {
          slot.innerHTML = `<div class="mil-status-tag tag-resting" style="border-color:#34d399; color:#ecfdf5;">🔧 REFUEL/ARM</div>`;
        } else if (airSt2d === 1) {
          slot.innerHTML = `<div class="mil-status-tag tag-pinned">⛽ RTB BINGO</div>`;
        } else if (airSt2d === 3) {
          slot.innerHTML = `<div class="mil-status-tag tag-broken" style="border-color:#fb923c;">⚠️ RTB WINCH</div>`;
        } else if (sup === 2) {
          slot.innerHTML = `<div class="mil-status-tag tag-broken">BROKEN</div>`;
        } else if (sup === 1) {
          slot.innerHTML = `<div class="mil-status-tag tag-pinned">PINNED</div>`;
        } else if (isResting) {
          slot.innerHTML = `<div class="mil-status-tag tag-resting">⚡ REST</div>`;
        } else if (isExh) {
          slot.innerHTML = `<div class="mil-status-tag tag-exhausted">💤 EXH</div>`;
        } else if (isRecceActive) {
          slot.innerHTML = `<div class="mil-status-tag tag-resting" style="border-color:#34d399; color:#a7f3d0;">🔭 RECCE</div>`;
        } else if (digBucket > 0) {
          slot.innerHTML = `<div class="mil-status-tag tag-digging">⛏️${digBucket}%</div>`;
        } else {
          slot.innerHTML = '';
        }
      }
    });

    // Track 3D Radial Action Ring around selected friendly unit
    if (radialOpenForUnitIdx >= 0 && visUnits[radialOpenForUnitIdx] && !visUnits[radialOpenForUnitIdx].isGhost) {
      const rAnchor = visUnits[radialOpenForUnitIdx].center.clone();
      rAnchor.y += 0.020;
      const rScr = projectToScreen(rAnchor);
      if (rScr) {
        radialMenuEl.style.display = 'block';
        radialMenuEl.style.left = `${rScr.x}px`;
        radialMenuEl.style.top = `${rScr.y - 18}px`;
      } else {
        radialMenuEl.style.display = 'none';
      }
    } else if (radialMenuEl) {
      radialMenuEl.style.display = 'none';
    }

    // Project AI Chief-of-Staff Floating Map Warning Bubbles ONLY during Pre-Battle H+00:00 Staging (no distracting popups during live combat!)
    const vr = getViewportRect();
    advisorBubbleItems.forEach(({ tip, el }) => {
      if (!showAdvisorHints || liveGameStatus === 1) {
        el.style.display = 'none';
        return;
      }
      const p = sandModel.worldToTable(tip.pos_x_m, tip.pos_y_m);
      p.y += 0.038;
      const scr = projectToScreen(p);
      const minX = isTriptychMode ? vr.left + 16 : 410;
      const maxX = isTriptychMode ? vr.right - 16 : window.innerWidth - 315;
      const minY = isTriptychMode ? vr.top + 34 : 95;
      const maxY = isTriptychMode ? vr.bottom - 18 : window.innerHeight - 65;
      if (!scr || scr.x < minX || scr.x > maxX || scr.y < minY || scr.y > maxY) {
        el.style.display = 'none';
        return;
      }
      el.style.display = 'flex';
      el.style.left = `${scr.x}px`;
      el.style.top = `${scr.y}px`;
    });

    // Project 3D Map Hover Sector Callout Pill when hovering Right-Panel Time-Critical Actions or Order Journal rows
    const hoverTagEl = document.getElementById('mapHoverSectorTag');
    if (hoverTagEl) {
      if (activeMapHoverHighlight && Array.isArray(activeMapHoverHighlight.targetWorldXY)) {
        const [hx, hy] = activeMapHoverHighlight.targetWorldXY;
        const hp = sandModel.worldToTable(hx, hy);
        hp.y += 0.048;
        const hScr = projectToScreen(hp);
        if (hScr && hScr.x >= vr.left + 10 && hScr.x <= vr.right - 10 && hScr.y >= vr.top + 20 && hScr.y <= vr.bottom - 10) {
          hoverTagEl.textContent = activeMapHoverHighlight.label || '🎯 TARGET SECTOR';
          hoverTagEl.style.display = 'block';
          hoverTagEl.style.left = `${hScr.x}px`;
          hoverTagEl.style.top = `${hScr.y}px`;
        } else {
          hoverTagEl.style.display = 'none';
        }
      } else {
        hoverTagEl.style.display = 'none';
      }
    }

    tocHudAccumSec += dt;
    if (tocHudAccumSec >= 0.25) {
      tocHudAccumSec = 0;
      updateTocWingDashboards(visUnits);
    }
  }

  if (isNativeOpenXrHybrid) {
    syncLiveEntitiesToNativeOpenXr(visUnits);
    if (nativeOpenXr3dTableActive && !computeNativeOpenXrBlockingModal()) {
      return;
    }
  }

  sandModel.renderer.render(sandModel.scene, sandModel.camera);
  questXrRig.updateFrame({
    stage: activeStage,
    req: currentReq,
    res: latestRes,
    clockStr: document.getElementById('clockLabel').textContent,
    deadlineStr: document.getElementById('deadlineHudChip')?.textContent || '',
    isPlaying,
    playbackSpeed,
    speedModeMatch,
    liveGameStatus,
    liveAar: liveCurrTickFrame?.after_action_review || null,
    decisionFeed: liveCurrTickFrame?.decision_feed || [],
    supplyPct: parseFloat(document.getElementById('kpiSupply')?.textContent) || 100,
    selectedCallsign: selectedUnitIdx >= 0 ? currentReq?.scenario?.units?.[selectedUnitIdx]?.callsign : null,
    selectedUnitBadge: document.getElementById('dockSelectedUnitChip')?.textContent || '🟦 Unit [1–9]',
    selectedUnitIdx,
    allMyUnitsSelected,
    activeTaskForceSlot,
    aiStaffCount: Object.values(currentReq?.plan?.staff_automation || {}).filter(Boolean).length,
    isOrderCommandArmed,
    activeCommandVerb,
    showEnemyRings,
    losActive: activeInteraction === 'los',
    fowRole,
    visUnits,
    mpRoomState,
    mpActiveSeatId,
    mapStyle,
    heatmapMode,
    tocLogLines,
    orderJournalLines: liveOrderJournal.slice(0, 5).map(e => `#${e.seq_no} [${formatClock(e.submitted_sim_sec)}] ${e.summary}`),
  });
});

// --- Multi-Waypoint Commit, On-Demand Any-Location AO Modal, White-Cell Injects, & GeoJSON/OPORD Export ---
document.getElementById('btnClearWaypoints').addEventListener('click', () => {
  pendingWaypoints = [];
  document.getElementById('wpStatusLabel').textContent = 'Waypoints cleared. Click 1–4 points on 3D terrain.';
});

document.getElementById('btnCommitWaypoints').addEventListener('click', async () => {
  if (!currentReq || !pendingWaypoints.length) return;
  const targetUnit = (selectedUnitIdx >= 0 ? currentReq.scenario.units[selectedUnitIdx] : null)
    || currentReq.scenario.units.find(u => u.unit_id === currentReq.plan.main_effort_unit_id)
    || currentReq.scenario.units.find(u => u.faction === 0);
  if (!targetUnit || !canControlUnitInActiveSeat(targetUnit)) return;

  const wps = pendingWaypoints.slice();
  pendingWaypoints = [];
  const full = await submitLiveOrder({
    order_kind: 'WAYPOINT_ROUTE',
    unit_id: targetUnit.unit_id,
    target_x_m: currentReq.scenario.objective_x_m,
    target_y_m: currentReq.scenario.objective_y_m,
    waypoints_xy_m: wps,
  });
  if (full) {
    setBanner(`Committed ${wps.length}-waypoint maneuver route for ${targetUnit.callsign} (SEQ #${full.tick?.last_seq_no || ''})!`);
    setTimeout(() => setBanner(''), 3500);
  }
});

// On-Demand Global Conflict, European Continent & Worldwide GIS Battlebox Modal
document.getElementById('btnOpenAoModal').addEventListener('click', () => {
  renderWorldAtlasQuickGrid();
  document.getElementById('aoModal').style.display = 'block';
});
document.getElementById('btnCloseAoModal').addEventListener('click', () => {
  document.getElementById('aoModal').style.display = 'none';
});

document.getElementById('btnGenerateAo').addEventListener('click', async () => {
  const statusEl = document.getElementById('aoStatusMsg');
  statusEl.textContent = 'Downloading real SRTM DEM, Satellite/Topo tiles & deploying National Military ORBATs…';
  try {
    const payload = {
      title: document.getElementById('aoTitleInput').value.trim() || 'Custom Global Topographic AO',
      min_lat_deg: parseFloat(document.getElementById('aoMinLat').value),
      max_lat_deg: parseFloat(document.getElementById('aoMaxLat').value),
      min_lon_deg: parseFloat(document.getElementById('aoMinLon').value),
      max_lon_deg: parseFloat(document.getElementById('aoMaxLon').value),
      echelon: 0,
      blue_nation_code: document.getElementById('aoBlueNationSelect')?.value || '',
      red_nation_code: document.getElementById('aoRedNationSelect')?.value || '',
    };
    const res = await fetch('/v1/generate-ao', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(await res.text());
    const generatedReq = await res.json();
    if (!generatedReq.scenario.storyline?.operation_codename) {
      const dl = Math.round((generatedReq.horizon_sec || 1800) * 0.65);
      generatedReq.scenario.storyline = {
        operation_codename: 'OP CUSTOM AO',
        archetype_badge: '⚔️⏱️ PRE-CONSOLIDATION BREAKTHROUGH',
        storyline_narrative: `${generatedReq.scenario.title}: Enemy forces are hastily fortifying key terrain while awaiting Theater reserves. Strike rapidly before their defensive belt solidifies.`,
        primary_objective: `Seize primary objective before enemy consolidates at ${formatDeadlineClock(dl)}.`,
        consolidation_deadline_sec: dl,
        deadline_consequence: 'Past deadline, surviving defenders harden fortifications (+22% cover) and commit an Operational Reserve TF beyond S2 assumptions!',
        win_criteria_chips: ['🎯 Seize Objective', `⏳ Beat ${formatDeadlineClock(dl)}`, '🟦 Preserve ≥35% Force'],
        plan_part_summaries: [],
      };
    }
    statusEl.textContent = 'Global Topographic & National ORBAT Battlebox ready!';
    document.getElementById('aoModal').style.display = 'none';
    await loadMonteCarloRequestObject(generatedReq);
    battlePlanApproved = false;
    wizMaxUnlockedStep = 2;
    openBattleSetupModal(2, false);
  } catch (err) {
    statusEl.textContent = `Generation error: ${err.message}`;
  }
});

// White-Cell Instructor Injects & GeoJSON / OPORD Dossier Export
document.getElementById('btnOpenWcModal').addEventListener('click', () => {
  document.getElementById('wcModal').style.display = 'block';
});
document.getElementById('btnCloseWcModal').addEventListener('click', () => {
  document.getElementById('wcModal').style.display = 'none';
});

document.querySelectorAll('.wc-inject-btn').forEach(btn => {
  btn.addEventListener('click', async () => {
    if (!currentReq) return;
    const kind = btn.dataset.inject;
    const roomId = document.getElementById('ksRoomInput').value.trim() || 'toc-alpha';
    document.getElementById('wcInjectStatus').textContent = `Broadcasting ${kind} to TOC…`;
    const resp = await fetch('/v1/white-cell/inject', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        room_id: roomId,
        inject_kind: kind,
        severity: 0.85,
        target_x_m: 0,
        target_y_m: 0,
        current_request: currentReq,
      }),
    }).then(r => r.json());
    document.getElementById('wcInjectStatus').textContent = resp.announcement;
    document.getElementById('wcModal').style.display = 'none';
    await loadMonteCarloRequestObject(resp.updated_request);
  });
});

function downloadBlob(filename, mimeType, textContent) {
  const blob = new Blob([textContent], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

document.getElementById('btnExportGeoJson').addEventListener('click', async () => {
  if (!currentReq) return;
  const gj = await fetch('/v1/export-geojson', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(currentReq),
  }).then(r => r.json());
  const slug = (currentReq.scenario.scenario_id || 'coa_overlay').replace(/[^a-z0-9_-]/gi, '_');
  downloadBlob(`${slug}_c4isr.geojson`, 'application/geo+json', JSON.stringify(gj, null, 2));
});

document.getElementById('btnExportDossier').addEventListener('click', () => {
  if (!currentReq || !latestRes) return;
  const op = currentReq.scenario.opord || {};
  const aar = latestRes.after_action_review || {};
  const md = [
    `# ${op.classification_banner || 'UNCLASSIFIED // EXERCISE'}`,
    `## ${currentReq.scenario.title}`,
    `**Command Billet:** ${op.command_role_title || 'Commander'}`,
    `**Course of Action:** ${currentReq.plan.coa_name}`,
    '',
    '### 1. SITUATION',
    `- **Higher HQ Mission:** ${op.higher_hq_mission || ''}`,
    `- **Enemy MLCOA:** ${op.situation_enemy_mlcoa || ''}`,
    `- **Enemy MDCOA:** ${op.situation_enemy_mdcoa || ''}`,
    '',
    '### 2. MISSION',
    `> ${op.mission_statement || currentReq.scenario.description}`,
    '',
    "### 3. EXECUTION — COMMANDER'S INTENT",
    `- **Purpose:** ${op.commanders_intent_purpose || ''}`,
    ...(op.commanders_intent_key_tasks || []).map(k => `  - ${k}`),
    `- **End State:** ${op.commanders_intent_end_state || ''}`,
    `- **ROE & Constraints:** ${op.roe_and_constraints || ''}`,
    '',
    '### 4. MONTE CARLO SOFT-TEST & DIRECTING-STAFF AAR',
    `- **Rollouts Evaluated:** ${latestRes.completed_rollouts} (${latestRes.engine_backend}, ${latestRes.elapsed_ms.toFixed(1)} ms)`,
    `- **Mission Success Probability:** ${(latestRes.mission_success_probability * 100).toFixed(1)}%`,
    `- **Directing-Staff Grade:** ${aar.grade} (${(aar.command_score || 0).toFixed(1)} / 100)`,
    `- **Primary Bottleneck:** ${aar.primary_bottleneck || ''}`,
    `- **Recommended Doctrinal Fix:** ${aar.recommended_fix || ''}`,
    '',
    '#### 6-Principle Doctrinal Evaluation',
    ...(aar.principle_scores || []).map(p => `- **[${p.status} · ${p.score.toFixed(0)}/100] ${p.principle}:** ${p.critique}`),
  ].join('\n');
  const slug = (currentReq.scenario.scenario_id || 'opord_aar').replace(/[^a-z0-9_-]/gi, '_');
  downloadBlob(`${slug}_dossier.md`, 'text/markdown', md);
});

// --- v3.0 1-Click Tactic Switches, Sub-Unit Disaggregation, AI Co-Pilot, GeoJSON Import, Auto-Fix & Career Modal ---
document.getElementById('btnToggleNight').addEventListener('click', async () => {
  if (!currentReq) return;
  await submitLiveOrder({ order_kind: 'TOGGLE_POSTURE', posture_key: 'night' });
});

document.getElementById('btnToggleEmcon').addEventListener('click', async () => {
  if (!currentReq) return;
  await submitLiveOrder({ order_kind: 'TOGGLE_POSTURE', posture_key: 'emcon' });
});

document.getElementById('btnTogglePrecision').addEventListener('click', async () => {
  if (!currentReq) return;
  await submitLiveOrder({ order_kind: 'TOGGLE_POSTURE', posture_key: 'precision' });
});

document.getElementById('btnDisaggregate').addEventListener('click', async () => {
  if (!currentReq) return;
  const resp = await fetch('/v1/disaggregate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ current_request: currentReq }),
  }).then(r => r.json());
  setBanner(`🧩 ${resp.summary}`);
  setTimeout(() => setBanner(''), 3500);
  await loadMonteCarloRequestObject(resp.updated_request);
});

async function toggleFullGamerAiAssist() {
  if (!currentReq) return;
  const cfg = getStaffCfg();
  const curCount = STAFF_KEYS.filter(k => !!cfg[k]).length;
  const turnOn = curCount < 5;
  const nextCfg = {
    auto_fires_and_smoke: turnOn,
    auto_breach_and_traffic: turnOn,
    auto_recon_and_air_defense: turnOn,
    auto_logistics_and_rally: turnOn,
    auto_reserve_and_contingencies: turnOn,
  };
  await applyStaffAutomationConfig(nextCfg);
  syncStaffAutomationHud();
  setBanner(
    turnOn
      ? '🎮 AI Staff Co-Pilot ON (5/5): Auto-smoke, artillery shoot-&-scoot, drones, sappers & flank reserves active!'
      : '🏆 Manual Pro Mode: AI Staff Co-Pilot turned OFF.'
  );
  setTimeout(() => setBanner(''), 3600);
}

document.getElementById('btnAiOptimize').addEventListener('click', toggleFullGamerAiAssist);
document.getElementById('btnGamerAssistQuick')?.addEventListener('click', toggleFullGamerAiAssist);

// GeoJSON Plan Import
function triggerGeoJsonUpload() {
  document.getElementById('geojsonFileInput').click();
}
document.getElementById('btnImportGeoJson').addEventListener('click', triggerGeoJsonUpload);
document.getElementById('btnWcImportGeoJson').addEventListener('click', () => {
  document.getElementById('wcModal').style.display = 'none';
  triggerGeoJsonUpload();
});

document.getElementById('geojsonFileInput').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file || !currentReq) return;
  try {
    const text = await file.text();
    const resp = await fetch('/v1/import-geojson', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ geojson_text: text, base_request: currentReq }),
    });
    if (!resp.ok) throw new Error(await resp.text());
    const data = await resp.json();
    setBanner(`📥 ${data.summary}`);
    setTimeout(() => setBanner(''), 4000);
    await loadMonteCarloRequestObject(data.updated_request);
  } catch (err) {
    setBanner(`GeoJSON Import Error: ${err.message}`);
    setTimeout(() => setBanner(''), 4500);
  } finally {
    e.target.value = '';
  }
});

document.getElementById('btnAutoFixFlaw').addEventListener('click', toggleFullGamerAiAssist);

// Career Academy Modal
document.getElementById('careerBadgeBtn').addEventListener('click', async () => {
  await refreshCareerProfile();
  document.getElementById('careerModal').style.display = 'block';
});
document.getElementById('btnCloseCareerModal').addEventListener('click', () => {
  document.getElementById('careerModal').style.display = 'none';
});

// --- v4.0 Guided General UX: Easy/Pro Switch, Audio/Voice, Playbooks, AI Map Bubbles, 3D Radial Ring & 60s Bootcamp ---
document.getElementById('btnModeSwitch').addEventListener('click', () => {
  isEasyMode = !isEasyMode;
  document.body.classList.toggle('easy-mode', isEasyMode);
  const btn = document.getElementById('btnModeSwitch');
  btn.classList.toggle('pro', !isEasyMode);
  btn.textContent = isEasyMode ? '✨ Easy Mode' : '⚙️ Pro Staff';
  battleAudio.playUiPing(isEasyMode ? 940 : 720);
});

document.getElementById('btnToggleAudio').addEventListener('click', () => {
  const on = battleAudio.toggleAudio();
  const btn = document.getElementById('btnToggleAudio');
  btn.textContent = on ? '🔊 SFX' : '🔇 Mute';
  btn.classList.toggle('btn-active', on);
});

document.getElementById('btnToggleVoice').addEventListener('click', () => {
  const on = battleAudio.toggleVoice();
  const btn = document.getElementById('btnToggleVoice');
  btn.textContent = on ? '🗣️ Voice ON' : '🗣️ Voice Off';
  btn.classList.toggle('btn-active', on);
});

document.getElementById('btnToggleHints').addEventListener('click', () => {
  showAdvisorHints = !showAdvisorHints;
  const btn = document.getElementById('btnToggleHints');
  btn.textContent = showAdvisorHints ? '💬 Hints ON' : '💬 Hints Off';
  btn.classList.toggle('btn-active', showAdvisorHints);
});

document.getElementById('btnToggleMinefield').addEventListener('click', async () => {
  if (!currentReq) return;
  const full = await submitLiveOrder({ order_kind: 'TOGGLE_POSTURE', posture_key: 'minefield' });
  if (full && currentReq.scenario.minefield_active) {
    setBanner('💣 Minefield active on approach sector! Check the 3D hazard cones & AI Advisor.');
    setTimeout(() => setBanner(''), 3800);
  }
  sandModel.rebuildMinefieldMarkers();
});

async function refreshAdvisorBubbles() {
  if (!currentReq || !advisorLayerEl) return;
  advisorLayerEl.innerHTML = '';
  advisorBubbleItems = [];
  try {
    const diag = await fetch('/v1/advisor-diagnose', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(currentReq),
    }).then(r => r.json());

    const badge = document.getElementById('advisorScoreBadge');
    if (badge) {
      const pct = Math.round(diag.readiness_pct || 85);
      badge.textContent = `Readiness ${pct}%`;
      badge.className = `status-badge ${pct >= 85 ? 'badge-PASS' : (pct >= 65 ? 'badge-CAUTION' : 'badge-FAIL')}`;
    }
    const bar = document.getElementById('advisorSummaryBar');
    if (bar) {
      bar.textContent = diag.headline || '✅ Battle Plan Ready!';
    }

    (diag.tips || []).slice(0, 3).forEach(tip => {
      const el = document.createElement('div');
      el.className = `advisor-bubble ${tip.severity === 'danger' ? 'danger' : ''}`;
      el.innerHTML = `
        <div class="adv-msg">${tip.icon || '💡'} ${tip.message}</div>
        <button class="adv-fix-btn" type="button">${tip.fix_label || 'Fix It'} ✨</button>
      `;
      el.querySelector('.adv-fix-btn').addEventListener('click', async (ev) => {
        ev.stopPropagation();
        await applyPlaybookById(tip.fix_play_id);
      });
      advisorLayerEl.appendChild(el);
      advisorBubbleItems.push({ tip, el });
    });
  } catch (_) {}
}

async function applyPlaybookById(playId) {
  if (!currentReq || !playId) return;
  activePlaybookId = playId;
  try {
    if (playId.includes('smoke')) battleAudio.playSmokeWhoosh();
    else battleAudio.playUiPing(980);

    const full = await submitLiveOrder({
      order_kind: 'PLAYBOOK',
      playbook_id: playId,
    });
    if (full) {
      const latestEntry = (full.order_journal || [])[0];
      const msg = latestEntry ? latestEntry.summary : `Applied Playbook ${playId}`;
      battleAudio.speak(msg);
      syncTacticPills();
      setBanner(`⚡ SEQ #${full.tick?.last_seq_no || ''}: ${msg}`);
      setTimeout(() => setBanner(''), 4200);
    }

    if (bootcampStep === 1 && (playId === 'smoke_dash' || playId === 'add_smoke')) {
      advanceBootcamp(2);
    }
  } catch (err) {
    setBanner(`Playbook error: ${err.message}`);
    setTimeout(() => setBanner(''), 3500);
  }
}

document.querySelectorAll('.playbook-card').forEach(btn => {
  btn.addEventListener('click', () => applyPlaybookById(btn.dataset.play));
});

// 3D Radial Unit Action Ring Handlers
document.getElementById('btnCloseRadial').addEventListener('click', (ev) => {
  ev.stopPropagation();
  radialOpenForUnitIdx = -1;
  radialMenuEl.style.display = 'none';
});

document.querySelectorAll('#unitRadialMenu .radial-btn').forEach(btn => {
  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const action = btn.dataset.raction;
    if (selectedUnitIdx < 0 || !currentReq) return;
    pendingRadialAction = { action, unitIdx: selectedUnitIdx };
    radialOpenForUnitIdx = -1;
    radialMenuEl.style.display = 'none';
    battleAudio.playUiPing(1040);

    const prompts = {
      attack: '➡️ TAP 3D MAP: Click anywhere on the terrain to send this unit attacking / advancing there!',
      cover: '🎯 TAP 3D MAP: Click the kill-zone or enemy approach to cover with Overwatch Fire!',
      defend: '🛡️ TAP 3D MAP: Click high ground or urban cover to place & entrench this unit (+1.30x cover)!',
      smoke: '💨 TAP 3D MAP: Click where to drop a thick Artillery Smoke Screen (-72% enemy fire)!',
      drone: '🛸 TAP 3D MAP: Click where to launch Recon & FPV Strike Drones!',
    };
    setBanner(prompts[action] || 'Click target spot on 3D map…');
  });
});

async function executeRadialTerrainOrder(order, wx, wy) {
  pendingRadialAction = null;
  if (!currentReq) return;
  const rx = Math.round(wx), ry = Math.round(wy);
  const selectedUnit = currentReq.scenario.units[order.unitIdx];
  if (!selectedUnit || !canControlUnitInActiveSeat(selectedUnit)) return;

  const actionToKind = {
    attack: 'MOVE_ATTACK',
    cover: 'OVERWATCH_COVER',
    defend: 'DIG_IN_ENTRENCH',
    smoke: 'SMOKE_SCREEN',
    drone: 'DRONE_STRIKE',
  };
  const orderKind = actionToKind[order.action] || 'MOVE_ATTACK';

  if (order.action === 'smoke') battleAudio.playSmokeWhoosh();
  else battleAudio.playUiPing(order.action === 'drone' ? 1180 : 960);

  const full = await submitLiveOrder({
    order_kind: orderKind,
    unit_id: selectedUnit.unit_id,
    target_x_m: rx,
    target_y_m: ry,
  });

  if (full) {
    const seqTag = `SEQ #${full.tick?.last_seq_no || ''} [${formatClock(full.tick?.sim_time_sec || 0)}]`;
    const latestEntry = (full.order_journal || [])[0];
    setBanner(`⚡ ${seqTag}: ${latestEntry ? latestEntry.summary : `${orderKind} issued to ${selectedUnit.callsign}`}`);
    setTimeout(() => setBanner(''), 3800);
  }

  if (bootcampStep === 2) {
    advanceBootcamp(3);
  }
}

// 60-Second Interactive 3-Step Quick-Play Gamer Guide
const BOOTCAMP_STEPS = {
  1: {
    badge: '🎓 HOW TO PLAY — STEP 1 OF 3 (SELECT & BLIND ENEMY)',
    text: 'Click any Blue Unit on the left or press [1], then tap [💨 Smoke & Dash] (or press [R] and click the map) to blind enemy anti-tank fire by 72%!',
  },
  2: {
    badge: '🎓 HOW TO PLAY — STEP 2 OF 3 (DIRECT CLICK-TO-ATTACK)',
    text: 'With a Blue Unit (or [🪖 All]) selected, click directly on any RED Enemy unit to focus fire, or click 3D terrain to Attack-Move!',
  },
  3: {
    badge: '🎓 HOW TO PLAY — STEP 3 OF 3 (LAUNCH REAL-TIME BATTLE)',
    text: 'Press [🚀 START BATTLE] (or Spacebar)! Watch live 3D combat unfold continuously — time-critical Flash Events appear on the Right Panel and highlight units on hover!',
  },
};

function advanceBootcamp(stepNum) {
  bootcampStep = stepNum;
  const bar = document.getElementById('bootcampBar');
  if (!stepNum || !BOOTCAMP_STEPS[stepNum]) {
    bootcampStep = 0;
    bar.style.display = 'none';
    return;
  }
  bar.style.display = 'block';
  document.getElementById('bcStepBadge').textContent = BOOTCAMP_STEPS[stepNum].badge;
  document.getElementById('bcStepText').textContent = BOOTCAMP_STEPS[stepNum].text;
  document.getElementById('btnBcNext').textContent = stepNum === 3 ? '🚀 Start Battle!' : 'Next Step →';
  document.getElementById('btnBcDoForMe').style.display = stepNum < 3 ? 'inline-block' : 'none';
  battleAudio.playUiPing(880 + stepNum * 90);
}

document.getElementById('btnBootcamp').addEventListener('click', () => {
  setStage(3);
  advanceBootcamp(1);
});
document.getElementById('btnCloseBootcamp').addEventListener('click', () => advanceBootcamp(0));
document.getElementById('btnBcNext').addEventListener('click', () => {
  if (bootcampStep >= 3) {
    advanceBootcamp(0);
    if (liveGameStatus !== 1) document.getElementById('playPauseBtn')?.click();
  } else {
    advanceBootcamp(bootcampStep + 1);
  }
});
document.getElementById('btnBcDoForMe').addEventListener('click', async () => {
  if (bootcampStep === 1) {
    await applyPlaybookById('smoke_dash');
  } else if (bootcampStep === 2) {
    await applyPlaybookById('sky_hook');
    advanceBootcamp(3);
  }
});

// --- v5.0 Five Composable AI Military Staff Automation Engines & Esports 90s Blitz Clock ---
const STAFF_KEYS = [
  'auto_fires_and_smoke',
  'auto_breach_and_traffic',
  'auto_recon_and_air_defense',
  'auto_logistics_and_rally',
  'auto_reserve_and_contingencies',
];

function getStaffCfg() {
  if (!currentReq) return {};
  currentReq.plan.staff_automation = currentReq.plan.staff_automation || {
    auto_fires_and_smoke: false,
    auto_breach_and_traffic: false,
    auto_recon_and_air_defense: false,
    auto_logistics_and_rally: false,
    auto_reserve_and_contingencies: false,
  };
  return currentReq.plan.staff_automation;
}

function syncStaffAutomationHud() {
  if (!currentReq) return;
  const cfg = getStaffCfg();
  let count = 0;
  STAFF_KEYS.forEach(k => {
    if (cfg[k]) count++;
  });
  document.querySelectorAll('.staff-chip').forEach(btn => {
    btn.classList.toggle('on', !!cfg[btn.dataset.scell]);
  });
  const badge = document.getElementById('staffActiveBadge');
  if (badge) {
    badge.textContent = `${count}/5 ON`;
    badge.className = `status-badge ${count >= 4 ? 'badge-PASS' : (count >= 1 ? 'badge-CAUTION' : 'badge-PASS')}`;
  }
  document.querySelectorAll('[data-staff-tier]').forEach(btn => {
    const t = btn.dataset.staffTier;
    const match = (t === 'gamer' && count === 5)
      || (t === 'ranked' && count === 3 && cfg.auto_fires_and_smoke && cfg.auto_breach_and_traffic && cfg.auto_recon_and_air_defense)
      || (t === 'pro' && count === 0);
    btn.classList.toggle('active', match);
  });

  const hcBtn = document.getElementById('btnToggleHardcoreChallenges');
  if (hcBtn) {
    const isHc = (currentReq.scenario.s2_intel_uncertainty_radius_m || 0) > 50
      || (currentReq.scenario.objective_hold_duration_sec || 0) > 10;
    hcBtn.classList.toggle('btn-active', isHc);
    hcBtn.textContent = isHc ? '🎯 S2 Fog + 2m Hold ON' : '🎯 +S2 Fog & 2m Hold';
  }
  const qBtn = document.getElementById('btnGamerAssistQuick');
  if (qBtn) {
    qBtn.textContent = count > 0 ? `🤖 AI ${count}/5` : '🤖 AI';
    qBtn.classList.toggle('btn-active', count >= 3);
  }
  const optBtn = document.getElementById('btnAiOptimize');
  if (optBtn) {
    optBtn.textContent = count === 5
      ? '🤖 AI Staff Co-Pilot Active (5/5) — Tap for Manual Mode'
      : '🤖 Enable 5/5 AI Staff Co-Pilot (Auto-Smoke, Drones & Reserves)';
  }
}

async function applyStaffAutomationConfig(newCfg) {
  if (!currentReq) return;
  try {
    battleAudio.playUiPing(990);
    const full = await submitLiveOrder({
      order_kind: 'STAFF_AUTOMATION',
      staff_automation: newCfg,
    });
    if (full) {
      const activeCount = STAFF_KEYS.filter(k => !!newCfg[k]).length;
      const logBox = document.getElementById('staffActionLogBox');
      if (logBox) {
        logBox.innerHTML = activeCount > 0
          ? `<div style="font-weight:800; color:#6ee7b7;">⚡ Sequenced AI Staff Assist (${activeCount}/5 cells active · SEQ #${full.tick?.last_seq_no || ''})</div>`
          : '🏆 Hardcore Manual Staff (0/5 AI Cells) — 100% manual synchronization active.';
      }
    }
  } catch (err) {
    setBanner(`AI Staff Automation error: ${err.message}`);
    setTimeout(() => setBanner(''), 3500);
  }
}

document.querySelectorAll('.staff-chip').forEach(btn => {
  btn.addEventListener('click', async () => {
    if (!currentReq) return;
    const cfg = { ...getStaffCfg() };
    const key = btn.dataset.scell;
    cfg[key] = !cfg[key];
    await applyStaffAutomationConfig(cfg);
  });
});

document.querySelectorAll('[data-staff-tier]').forEach(btn => {
  btn.addEventListener('click', async () => {
    if (!currentReq) return;
    const tier = btn.dataset.staffTier;
    const cfg = {
      auto_fires_and_smoke: tier === 'gamer' || tier === 'ranked',
      auto_breach_and_traffic: tier === 'gamer' || tier === 'ranked',
      auto_recon_and_air_defense: tier === 'gamer' || tier === 'ranked',
      auto_logistics_and_rally: tier === 'gamer',
      auto_reserve_and_contingencies: tier === 'gamer',
    };
    await applyStaffAutomationConfig(cfg);
  });
});

// Esports 90-Second Blitz Planning Clock & Military Hardcore Challenge Toggle
document.getElementById('btnStartBlitz').addEventListener('click', async () => {
  const chip = document.getElementById('blitzClockChip');
  const btn = document.getElementById('btnStartBlitz');
  if (blitzInterval) {
    clearInterval(blitzInterval);
    blitzInterval = null;
    chip.textContent = 'LOCKED!';
    chip.style.color = '#38bdf8';
    btn.textContent = '⏱️ Start 90s Blitz Clock';
    battleAudio.playVictoryChord(3);
    setBanner('🏆 ESPORTS BLITZ LOCKED — Adjudicating 10,000 Symmetric Philox Rollouts!');
    setTimeout(() => setBanner(''), 3800);
    await runSimulation(true);
    return;
  }

  blitzRemainingSec = 90;
  btn.textContent = '🔒 Lock Plan Now!';
  chip.style.color = '#fde047';
  chip.textContent = '01:30';
  battleAudio.playUiPing(1050);
  setStage(3);
  setBanner('⏱️ 90s ESPORTS BLITZ STARTED — Build your plan before 00:00 or tap Lock Plan Now!');
  setTimeout(() => setBanner(''), 3600);

  blitzInterval = setInterval(async () => {
    blitzRemainingSec--;
    const mm = String(Math.floor(Math.max(0, blitzRemainingSec) / 60)).padStart(2, '0');
    const ss = String(Math.max(0, blitzRemainingSec) % 60).padStart(2, '0');
    chip.textContent = `${mm}:${ss}`;
    if (blitzRemainingSec <= 10 && blitzRemainingSec > 0) {
      chip.style.color = '#f87171';
      battleAudio.playUiPing(1250);
    }
    if (blitzRemainingSec <= 0) {
      clearInterval(blitzInterval);
      blitzInterval = null;
      chip.textContent = 'TIME! ADJUDICATING';
      btn.textContent = '⏱️ Start 90s Blitz Clock';
      battleAudio.playVictoryChord(3);
      setStage(4);
      await runSimulation(true);
      chip.textContent = 'MATCH COMPLETE';
      chip.style.color = '#6ee7b7';
    }
  }, 1000);
});

document.getElementById('btnToggleHardcoreChallenges').addEventListener('click', async () => {
  if (!currentReq) return;
  const active = (currentReq.scenario.s2_intel_uncertainty_radius_m || 0) > 50;
  if (active) {
    currentReq.scenario.s2_intel_uncertainty_radius_m = 0;
    currentReq.scenario.objective_hold_duration_sec = 0;
    setBanner('Standard Intel & Capture mode restored.');
  } else {
    currentReq.scenario.s2_intel_uncertainty_radius_m = 450;
    currentReq.scenario.objective_hold_duration_sec = 120;
    setBanner('🎯 MILITARY CHALLENGE ON: Enemy positions jitter ±450m per rollout & Objective must be held 2 min against counter-attack!');
  }
  setTimeout(() => setBanner(''), 4200);
  syncStaffAutomationHud();
  await runSimulation(true);
});

// =============================================================================
// v6.0 Unified 10-Seat Chain-of-Command (Stochastic Bots + Local LAN + Global WAN)
// =============================================================================

const BOT_PERSONA_OPTIONS = [
  { val: 0, label: '🔵 Standard Regular Bot' },
  { val: 1, label: '🟢 Elite Veteran Bot (Fast + Scoot)' },
  { val: 2, label: '🟡 Green Conscript Bot (Hesitates)' },
  { val: 3, label: '🔥 Aggressive Maneuver Bot (Flank)' },
  { val: 4, label: '🛡️ Cautious Methodical Bot (Cover)' },
];

const TIER_LABELS = ['NATIONAL', 'ARMY', 'DIV / BDE', 'COY / PLT'];

function canControlUnitInActiveSeat(unit) {
  if (!unit) return true;
  if (mpRoomState && mpActiveSeatId) {
    const mySeat = (mpRoomState.seats || []).find(s => s.seat_id === mpActiveSeatId);
    if (!mySeat) return true;
    if ((mySeat.controlled_unit_ids || []).includes(unit.unit_id)) return true;
    const owner = (mpRoomState.seats || []).find(s => (s.controlled_unit_ids || []).includes(unit.unit_id));
    battleAudio.playUiPing(410);
    setBanner(
      `🔒 Slice-Locked Authority: "${unit.callsign}" is commanded by ${owner ? owner.display_title : 'another billet'}. Send an 📻 Upward Radio Request or claim that seat in 🌐 Chain of Command!`
    );
    setTimeout(() => setBanner(''), 4400);
    return false;
  }
  if (localSoloPlayerUnitIds.length > 0) {
    if (localSoloPlayerUnitIds.includes(unit.unit_id)) return true;
    battleAudio.playUiPing(410);
    setBanner(
      unit.faction === 0
        ? `🤖 "${unit.callsign}" is commanded by a Friendly Stochastic Commander Bot (You are ${localSoloRoleTitle}). Use ⚔️ Battle Setup or 🌐 Chain of Command to switch rank!`
        : `🟥 "${unit.callsign}" is commanded by the Enemy Stochastic Commander Bot!`
    );
    setTimeout(() => setBanner(''), 4400);
    return false;
  }
  return true;
}

function syncMpModeButtons() {
  document.querySelectorAll('[data-mpmode]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mpmode === mpSelectedMode);
  });
  const fowChk = document.getElementById('chkMpFow');
  if (fowChk && mpSelectedMode === 'GLOBAL_WAN') {
    fowChk.checked = true;
  }
}

document.querySelectorAll('[data-mpmode]').forEach(btn => {
  btn.addEventListener('click', () => {
    mpSelectedMode = btn.dataset.mpmode;
    syncMpModeButtons();
  });
});

function openMpModal() {
  renderMpModalTree();
  document.getElementById('mpModal').style.display = 'block';
}

document.getElementById('btnOpenMpModal').addEventListener('click', openMpModal);
document.getElementById('btnStage3OpenMp').addEventListener('click', openMpModal);
document.getElementById('btnCloseMpModal').addEventListener('click', () => {
  document.getElementById('mpModal').style.display = 'none';
});
document.getElementById('btnMpDoneClose').addEventListener('click', () => {
  document.getElementById('mpModal').style.display = 'none';
});

document.getElementById('btnMpLeaveRoom').addEventListener('click', () => {
  mpRoomState = null;
  mpActiveSeatId = null;
  const fowSel = document.getElementById('fowSelect');
  if (fowSel && !seatRoleLocked) {
    fowSel.disabled = false;
  }
  syncMpChrome();
  rebuildProjectedMarkers();
  setBanner('Exited Chain-of-Command Room — Solo Sandbox authority restored.');
  setTimeout(() => setBanner(''), 3200);
});

async function fetchOrInitMpRoom(roomCode) {
  const viewerQ = mpActiveSeatId ? `?viewer_seat=${encodeURIComponent(mpActiveSeatId)}` : '';
  try {
    const res = await fetch(`/v1/mp/rooms/${encodeURIComponent(roomCode)}${viewerQ}`);
    if (res.ok) {
      const room = await res.json();
      await applyMpRoomState(room, true);
      return;
    }
  } catch (_) {}
  await createOrSyncMpRoom('blue_bde');
}

async function createOrSyncMpRoom(defaultSeatId = 'blue_bde') {
  if (!currentReq) {
    await applyMpMissionSelectionToStage(false);
  }
  if (!currentReq) return;
  const roomCode = (document.getElementById('mpRoomCodeInput').value || 'TOC-842').trim().toUpperCase();
  const callsign = (document.getElementById('mpCallsignInput').value || 'Commander-1').trim();
  const fowOn = document.getElementById('chkMpFow').checked || mpSelectedMode === 'GLOBAL_WAN';

  // Fresh room reset: clear old command_seats so server maps current exercise units cleanly
  const seedReq = JSON.parse(JSON.stringify(currentReq));
  seedReq.plan.command_seats = [];

  const seatToClaim = mpActiveSeatId || defaultSeatId;
  let room = await fetch(`/v1/mp/rooms?viewer_seat=${encodeURIComponent(seatToClaim || '')}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      room_id: roomCode,
      network_mode: mpSelectedMode,
      fow_anti_cheat_enabled: fowOn,
      initial_request: seedReq,
    }),
  }).then(r => r.json());

  if (seatToClaim) {
    mpActiveSeatId = seatToClaim;
    room = await fetch(`/v1/mp/rooms/${encodeURIComponent(room.room_id)}/claim?viewer_seat=${encodeURIComponent(seatToClaim)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        seat_id: seatToClaim,
        is_human: true,
        player_name: callsign,
        bot_persona: 0,
      }),
    }).then(r => r.json());
  }

  battleAudio.playUiPing(980);
  await applyMpRoomState(room, true);
  await refreshMpLobbyDiscovery();
  await runSimulation(false);
}

document.getElementById('btnMpSyncRoom').addEventListener('click', () => createOrSyncMpRoom(mpActiveSeatId || 'blue_bde'));

async function refreshMpLobbyDiscovery() {
  const listEl = document.getElementById('mpLobbyRoomsList');
  const launchBadge = document.getElementById('launchMpRoomsBadge');
  try {
    const disc = await fetch('/v1/mp/discover').then(r => r.json());
    const rooms = Array.isArray(disc.active_rooms) ? disc.active_rooms : [];
    if (launchBadge) {
      launchBadge.textContent = rooms.length > 0
        ? `🟢 ${rooms.length} ACTIVE LOBB${rooms.length === 1 ? 'Y' : 'IES'}`
        : 'LAN & WAN WAITING LOBBY';
    }
    if (!listEl) return;
    if (!rooms.length) {
      listEl.innerHTML = `<div style="padding:4px 2px; color:#94a3b8;">No open multiplayer rooms yet · Host Endpoint: <code>${disc.https_quest3_url || disc.lan_http_url}</code> · Enter a Lobby Code below and click <b>➕ Host / Join Lobby</b>.</div>`;
      return;
    }
    listEl.innerHTML = rooms.map(r => {
      const totH = (r.blue_humans || 0) + (r.red_humans || 0);
      const rdyH = r.ready_humans || 0;
      const isCur = mpRoomState && mpRoomState.room_id === r.room_id;
      const stPill = r.lobby_status === 'BATTLE_LIVE'
        ? `<span class="class-pill" style="font-size:8.6px; background:rgba(239,68,68,0.22); border-color:#f87171; color:#fecaca;">⚔️ LIVE</span>`
        : (r.lobby_status === 'READY_TO_LAUNCH'
          ? `<span class="class-pill" style="font-size:8.6px; background:rgba(16,185,129,0.24); border-color:#34d399; color:#6ee7b7;">✅ ${rdyH}/${totH} READY</span>`
          : `<span class="class-pill" style="font-size:8.6px; background:rgba(234,179,8,0.2); border-color:#facc15; color:#fef08a;">⏳ WAITING (${rdyH}/${totH} READY)</span>`);
      return `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; background:rgba(15,23,42,0.92); border:1px solid ${isCur ? '#38bdf8' : 'rgba(148,163,184,0.25)'}; border-radius:7px; padding:5px 8px;">
        <div style="min-width:0; flex:1;">
          <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            <b style="color:#f8fafc; font-family:var(--mono);">${r.room_id}</b>
            ${stPill}
            <span style="font-size:9px; color:#7dd3fc;">${r.network_mode}</span>
          </div>
          <div style="font-size:9.3px; color:#94a3b8; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${r.scenario_title} · 👤 ${totH} Human${totH === 1 ? '' : 's'} (🟦${r.blue_humans} / 🟥${r.red_humans}) + 🤖 ${r.bot_seats} Bots</div>
        </div>
        <button type="button" class="mp-join-discovered btn-primary" data-r="${r.room_id}" style="padding:4px 10px; font-size:9.8px; font-weight:800;">${isCur ? '✓ Joined' : 'Join Lobby →'}</button>
      </div>`;
    }).join('');

    listEl.querySelectorAll('.mp-join-discovered').forEach(b => {
      b.addEventListener('click', async () => {
        document.getElementById('mpRoomCodeInput').value = b.dataset.r;
        await fetchOrInitMpRoom(b.dataset.r);
        await refreshMpLobbyDiscovery();
      });
    });
  } catch (err) {
    if (listEl) listEl.textContent = `Lobby discovery error: ${err.message}`;
  }
}

document.getElementById('btnMpDiscover').addEventListener('click', refreshMpLobbyDiscovery);

async function refreshActiveMpRoom(applyAdjudicatedResult = false) {
  if (!mpRoomState) return;
  const viewerQ = mpActiveSeatId ? `?viewer_seat=${encodeURIComponent(mpActiveSeatId)}` : '';
  const res = await fetch(`/v1/mp/rooms/${encodeURIComponent(mpRoomState.room_id)}${viewerQ}`);
  if (!res.ok) return;
  const room = await res.json();
  await applyMpRoomState(room, applyAdjudicatedResult);
}

async function applyMpRoomState(room, syncPlanAndResult = false) {
  mpRoomState = room;
  mpSelectedMode = room.network_mode || 'SINGLE_PLAYER';
  document.getElementById('mpRoomCodeInput').value = room.room_id;
  document.getElementById('chkMpFow').checked = !!room.fow_anti_cheat_enabled;
  syncMpModeButtons();

  // Enforce Fog-of-War perspective when server anti-cheat FOW is enabled
  const mySeat = mpActiveSeatId ? (room.seats || []).find(s => s.seat_id === mpActiveSeatId) : null;
  const fowSel = document.getElementById('fowSelect');
  if (room.fow_anti_cheat_enabled && mySeat && fowSel) {
    fowRole = mySeat.faction === 1 ? 'red' : 'blue';
    fowSel.value = fowRole;
    fowSel.disabled = true;
  } else if (fowSel && !seatRoleLocked) {
    fowSel.disabled = false;
  }

  if (syncPlanAndResult && room.active_request) {
    currentReq = room.active_request;
    sandModel.setNightVisionMode(!!currentReq.scenario.is_night_operations);
    sandModel.setActivePlan(currentReq.plan);
    renderCoaStageControls();
    rebuildProjectedMarkers();
    await refreshDrapedMap();
  }

  if (syncPlanAndResult && room.adjudicated) {
    if (room.latest_result) {
      await applyForecastOnlyToHud(room.latest_result, false);
    }
    const attached = await attachToExistingLiveGame(room.room_id);
    if (attached) {
      const modal = document.getElementById('mpModal');
      if (modal) modal.style.display = 'none';
      battlePlanApproved = true;
      setStage(3);
    }
  }

  syncWsViewerSeat();
  syncMpChrome();
  renderMpModalTree();
}

async function claimOrConfigureMpSeat(seatId, claimAsHuman, botPersonaVal = 0) {
  if (!mpRoomState) {
    mpActiveSeatId = claimAsHuman ? seatId : mpActiveSeatId;
    await createOrSyncMpRoom(seatId);
    if (!claimAsHuman) {
      await claimOrConfigureMpSeat(seatId, false, botPersonaVal);
    }
    return;
  }

  const callsign = (document.getElementById('mpCallsignInput').value || 'Commander-1').trim();
  const roomId = mpRoomState.room_id;

  // In Single-Player mode, moving to a new human seat automatically hands the previous human seat back to its Stochastic Bot!
  if (claimAsHuman && mpSelectedMode === 'SINGLE_PLAYER' && mpActiveSeatId && mpActiveSeatId !== seatId) {
    const prevSeat = (mpRoomState.seats || []).find(s => s.seat_id === mpActiveSeatId);
    if (prevSeat && prevSeat.is_human_occupied) {
      await fetch(`/v1/mp/rooms/${encodeURIComponent(roomId)}/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seat_id: prevSeat.seat_id,
          is_human: false,
          player_name: '',
          bot_persona: prevSeat.bot_persona ?? 0,
        }),
      });
    }
  }

  if (claimAsHuman) {
    mpActiveSeatId = seatId;
  } else if (mpActiveSeatId === seatId) {
    mpActiveSeatId = null;
  }

  const viewerQ = mpActiveSeatId ? `?viewer_seat=${encodeURIComponent(mpActiveSeatId)}` : '';
  const room = await fetch(`/v1/mp/rooms/${encodeURIComponent(roomId)}/claim${viewerQ}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      seat_id: seatId,
      is_human: claimAsHuman,
      player_name: claimAsHuman ? callsign : '',
      bot_persona: Number(botPersonaVal) || 0,
    }),
  }).then(r => r.json());

  battleAudio.playUiPing(claimAsHuman ? 1020 : 780);
  await applyMpRoomState(room, true);
  await runSimulation(false);
}

function renderMpModalTree() {
  const blueCol = document.getElementById('mpBlueTreeCol');
  const redCol = document.getElementById('mpRedTreeCol');
  const joinBar = document.getElementById('mpJoinUrlBar');
  if (!blueCol || !redCol) return;

  if (!mpRoomState) {
    const emptyMsg = `<div class="opord-box" style="font-size:10.5px;">Click <b>⚡ Start / Sync Command Tree</b> above to map all 10 Blue &amp; Red echelon seats (CHOD → Army → Div/Bde → Company &amp; Platoon) onto this exercise!</div>`;
    blueCol.innerHTML = emptyMsg;
    redCol.innerHTML = emptyMsg;
    if (joinBar) joinBar.style.display = 'none';
    return;
  }

  if (joinBar) {
    const totHumans = (mpRoomState.blue_human_count || 0) + (mpRoomState.red_human_count || 0);
    const readyHumans = mpRoomState.ready_human_count || (mpRoomState.seats || []).filter(s => s.is_human_occupied && s.orders_locked).length;
    const connectedNames = (mpRoomState.seats || [])
      .filter(s => s.is_human_occupied)
      .map(s => `<span style="color:${s.faction === 0 ? '#7dd3fc' : '#fca5a5'}; font-weight:800;">${s.human_player_name || 'Cmdr'} (${s.orders_locked ? '✅ Ready' : '⏳ Planning'})</span>`)
      .join(' · ') || 'No human seats claimed yet';
    joinBar.style.display = 'block';
    joinBar.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:3px;">
        <span>👥 <b>Waiting Commanders (${readyHumans}/${totHumans} Ready):</b> ${connectedNames}</span>
        <span>🤖 <b>${mpRoomState.bot_seat_count} Bot Seats Auto-Staffed</b></span>
      </div>
      <div style="color:#a7f3d0;">🔗 <b>Invite Other Players (Quest 3 / Browser):</b> <code>${mpRoomState.lan_join_url}</code> · <b>Mode:</b> ${mpRoomState.network_mode}</div>
    `;
  }

  const lobbyBadge = document.getElementById('mpLobbyStateBadge');
  if (lobbyBadge && mpRoomState) {
    const totH = (mpRoomState.blue_human_count || 0) + (mpRoomState.red_human_count || 0);
    const rdyH = mpRoomState.ready_human_count || (mpRoomState.seats || []).filter(s => s.is_human_occupied && s.orders_locked).length;
    if (mpRoomState.adjudicated) {
      lobbyBadge.textContent = `⚔️ BATTLE LIVE (${mpRoomState.room_id})`;
      lobbyBadge.style.borderColor = '#f87171';
      lobbyBadge.style.color = '#fecaca';
    } else if (totH > 0 && rdyH >= totH) {
      lobbyBadge.textContent = `✅ ALL READY (${rdyH}/${totH}) — READY TO LAUNCH`;
      lobbyBadge.style.borderColor = '#34d399';
      lobbyBadge.style.color = '#6ee7b7';
    } else {
      lobbyBadge.textContent = `⏳ WAITING IN LOBBY (${rdyH}/${totH} READY)`;
      lobbyBadge.style.borderColor = '#facc15';
      lobbyBadge.style.color = '#fef08a';
    }
  }

  const rdyBtn = document.getElementById('btnMpToggleReady');
  if (rdyBtn && mpRoomState) {
    const mySeat = mpActiveSeatId ? (mpRoomState.seats || []).find(s => s.seat_id === mpActiveSeatId && s.is_human_occupied) : null;
    if (!mySeat) {
      rdyBtn.textContent = '🎮 Claim a Seat First';
      rdyBtn.disabled = true;
    } else {
      rdyBtn.disabled = false;
      rdyBtn.textContent = mySeat.orders_locked ? '⏳ Unready (Edit Plan)' : '✅ Mark Ready in Lobby';
    }
  }

  const renderSeatList = (factionNum) => {
    return (mpRoomState.seats || [])
      .filter(s => s.faction === factionNum)
      .map(s => {
        const isMe = s.seat_id === mpActiveSeatId && s.is_human_occupied;
        const isOtherHuman = s.is_human_occupied && !isMe;
        const indentCls = s.tier > 0 ? `mp-indent-${Math.min(3, s.tier)}` : '';
        const sideCls = factionNum === 0 ? 'blue-side' : 'red-side';
        const stateCls = isMe ? 'my-seat' : (isOtherHuman ? 'human-ally' : '');
        const unitCount = (s.controlled_unit_ids || []).length;
        const unitLabel = s.tier === 0 ? 'ROE & DIME Authority' : `${unitCount} unit${unitCount === 1 ? '' : 's'}`;

        const botSelectHtml = !s.is_human_occupied
          ? `<select class="mp-bot-sel" data-seat="${s.seat_id}" style="width:100%; margin-top:5px; font-size:10px; padding:3px 5px;">
              ${BOT_PERSONA_OPTIONS.map(o => `<option value="${o.val}" ${Number(s.bot_persona) === o.val ? 'selected' : ''}>${o.label}</option>`).join('')}
            </select>`
          : '';

        const occupantHtml = isMe
          ? `<span class="status-badge badge-PASS">⭐ YOU (${s.human_player_name || 'Cmdr'}) ${s.orders_locked ? '· ✅ READY' : '· ⏳'}</span>`
          : (isOtherHuman
            ? `<span class="status-badge badge-CAUTION">👤 ${s.human_player_name} ${s.orders_locked ? '· ✅ READY' : '· ⏳ WAITING'}</span>`
            : `<span class="status-badge" style="background:rgba(56,189,248,0.14); color:#bae6fd; border:1px solid rgba(56,189,248,0.35);">🤖 BOT</span>`);

        const actionBtnHtml = isMe
          ? `<button type="button" class="mp-vacate-btn" data-seat="${s.seat_id}" data-persona="${s.bot_persona}" style="font-size:9.5px; padding:3px 7px;">🤖 Hand to Bot</button>`
          : `<button type="button" class="mp-claim-btn btn-primary" data-seat="${s.seat_id}" data-persona="${s.bot_persona}" style="font-size:9.5px; padding:3px 8px;">🎮 Command</button>`;

        return `<div class="mp-seat-card ${sideCls} ${stateCls} ${indentCls}">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:5px;">
            <div>
              <div style="font-size:11px; font-weight:800; color:#f8fafc;">${s.display_title}</div>
              <div style="font-size:9.5px; color:var(--muted);">${TIER_LABELS[s.tier] || 'CMD'} · ${unitLabel}</div>
            </div>
            <div style="display:flex; align-items:center; gap:5px;">
              ${occupantHtml}
              ${actionBtnHtml}
            </div>
          </div>
          ${botSelectHtml}
        </div>`;
      })
      .join('');
  };

  blueCol.innerHTML = renderSeatList(0);
  redCol.innerHTML = renderSeatList(1);

  document.querySelectorAll('.mp-claim-btn').forEach(btn => {
    btn.addEventListener('click', () => claimOrConfigureMpSeat(btn.dataset.seat, true, Number(btn.dataset.persona) || 0));
  });
  document.querySelectorAll('.mp-vacate-btn').forEach(btn => {
    btn.addEventListener('click', () => claimOrConfigureMpSeat(btn.dataset.seat, false, Number(btn.dataset.persona) || 0));
  });
  document.querySelectorAll('.mp-bot-sel').forEach(sel => {
    sel.addEventListener('change', () => claimOrConfigureMpSeat(sel.dataset.seat, false, Number(sel.value) || 0));
  });
}

function syncMpChrome() {
  const topBtn = document.getElementById('btnOpenMpModal');
  const line = document.getElementById('mpSeatStatusLine');
  const radioWrap = document.getElementById('mpRadioNetControls');
  const incBox = document.getElementById('mpIncomingRadioBox');
  const feedBox = document.getElementById('mpRadioFeedBox');

  if (!mpRoomState) {
    if (topBtn) topBtn.textContent = '🌐 Chain of Command';
    if (line) {
      line.innerHTML = 'Solo Sandbox (All units editable) — Tap <b>Org-Chart &amp; Bots</b> to activate 10-Seat Stochastic Bot / LAN / WAN Command Tree!';
    }
    if (radioWrap) radioWrap.style.display = 'none';
    return;
  }

  const mySeat = mpActiveSeatId ? (mpRoomState.seats || []).find(s => s.seat_id === mpActiveSeatId) : null;
  const shortBillet = mySeat ? mySeat.display_title.replace(/^[^\s]+\s+(Blue|Red)\s+/i, '') : 'Observer';
  if (topBtn) {
    topBtn.textContent = `🎖️ ${shortBillet.slice(0, 16)} · ${mpRoomState.bot_seat_count} Bots`;
  }
  if (line) {
    if (mySeat) {
      const cnt = (mySeat.controlled_unit_ids || []).length;
      line.innerHTML = `Seated as <b style="color:#fef08a;">${mySeat.display_title}</b> (${cnt} slice units · ${mpRoomState.bot_seat_count} Stochastic Bot seats · ${mpRoomState.blue_human_count + mpRoomState.red_human_count} Human${mpRoomState.blue_human_count + mpRoomState.red_human_count === 1 ? '' : 's'}).`;
    } else {
      line.innerHTML = `Observing Room <b>${mpRoomState.room_id}</b> (${mpRoomState.bot_seat_count} Stochastic Bots active) — click <b>Org-Chart &amp; Bots</b> to claim a seat!`;
    }
  }
  if (radioWrap) {
    radioWrap.style.display = 'block';
  }

  // Incoming PENDING requests addressed to YOUR human-occupied superior seat (shown in both Left Radio Net AND Right Executive Decision Panel!)
  const rightSupInbox = document.getElementById('mpRightPanelSupportInbox');
  const pendingForMe = mySeat
    ? (mpRoomState.support_requests || []).filter(r => r.to_seat_id === mySeat.seat_id && r.status === 'PENDING')
    : [];
  const buildSupHtml = () => pendingForMe.map(r => {
    const vis = resolveCoalitionSeatVisual(r.from_seat_id);
    return `
      <div class="mp-sup-card" data-tx="${r.target_x_m || 0}" data-ty="${r.target_y_m || 0}" style="background:linear-gradient(135deg,rgba(234,179,8,0.18),rgba(15,23,42,0.95)); border:1.5px solid ${vis.hex}; border-radius:8px; padding:7px 9px; margin-bottom:7px; font-size:10px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <span style="font-weight:900; color:${vis.hex};">📻 ALLIED SUPPORT REQ · ${vis.shortBillet}</span>
          <span class="class-pill" style="font-size:8.4px; border-color:${vis.hex}; color:#f8fafc;">${r.request_kind}</span>
        </div>
        <div style="color:#e2e8f0; margin:3px 0 6px; line-height:1.35;">${r.message || `Requesting ${r.request_kind} at MGRS ${worldToMgrsString(r.target_x_m || 0, r.target_y_m || 0)}`}</div>
        <div style="display:flex; gap:6px;">
          <button type="button" class="mp-sup-approve btn-primary" data-reqid="${r.request_id}" style="flex:1; padding:5px 8px; font-size:10px; font-weight:900;">✓ Approve &amp; Task</button>
          <button type="button" class="mp-sup-deny btn-danger" data-reqid="${r.request_id}" style="padding:5px 10px; font-size:10px; font-weight:800;">✕ Deny</button>
        </div>
      </div>
    `;
  }).join('');

  [incBox, rightSupInbox].forEach((container) => {
    if (!container) return;
    container.innerHTML = buildSupHtml();
    container.querySelectorAll('.mp-sup-approve').forEach(b => {
      b.addEventListener('click', () => resolveMpSupport(b.dataset.reqid, true));
    });
    container.querySelectorAll('.mp-sup-deny').forEach(b => {
      b.addEventListener('click', () => resolveMpSupport(b.dataset.reqid, false));
    });
    container.querySelectorAll('.mp-sup-card').forEach(card => {
      card.addEventListener('mouseenter', () => {
        activeMapHoverHighlight = { targetWorldXY: [Number(card.dataset.tx || 0), Number(card.dataset.ty || 0)] };
      });
      card.addEventListener('mouseleave', () => {
        activeMapHoverHighlight = null;
      });
    });
  });

  if (feedBox) {
    const recent = (mpRoomState.support_requests || []).slice(-3).reverse();
    feedBox.innerHTML = recent.map(r =>
      `<div>• <b>[${r.status}]</b> ${r.decision_reason}</div>`
    ).join('');
  }
}

async function sendMpSupportRequest(requestKind) {
  if (!mpRoomState) {
    await createOrSyncMpRoom('blue_coy_alpha');
  }
  if (!mpRoomState) return;
  const fromSeat = mpActiveSeatId || 'blue_coy_alpha';
  const selU = selectedUnitIdx >= 0 ? currentReq?.scenario?.units?.[selectedUnitIdx] : null;
  const tx = selU ? selU.pos_x_m : (currentReq?.scenario?.objective_x_m || 4500);
  const ty = selU ? selU.pos_y_m : (currentReq?.scenario?.objective_y_m || 4500);

  const viewerQ = mpActiveSeatId ? `?viewer_seat=${encodeURIComponent(mpActiveSeatId)}` : '';
  const room = await fetch(`/v1/mp/rooms/${encodeURIComponent(mpRoomState.room_id)}/request-support${viewerQ}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from_seat_id: fromSeat,
      request_kind: requestKind,
      target_x_m: tx,
      target_y_m: ty,
      message: '',
    }),
  }).then(r => r.json());

  const latestReq = (room.support_requests || [])[room.support_requests.length - 1];
  if (latestReq) {
    battleAudio.playUiPing(latestReq.status.startsWith('APPROVED') ? 1080 : 620);
    setBanner(`📻 ${latestReq.decision_reason}`);
    setTimeout(() => setBanner(''), 4500);
  }
  await applyMpRoomState(room, true);
  if (latestReq && latestReq.status.startsWith('APPROVED')) {
    await runSimulation(false);
  }
}

async function resolveMpSupport(requestId, approved) {
  if (!mpRoomState || !mpActiveSeatId) return;
  const room = await fetch(`/v1/mp/rooms/${encodeURIComponent(mpRoomState.room_id)}/resolve-support?viewer_seat=${encodeURIComponent(mpActiveSeatId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      request_id: requestId,
      resolver_seat_id: mpActiveSeatId,
      approved,
    }),
  }).then(r => r.json());

  battleAudio.playUiPing(approved ? 1080 : 520);
  await applyMpRoomState(room, true);
  if (approved) {
    await runSimulation(false);
  }
}

document.querySelectorAll('.radio-req-btn').forEach(btn => {
  btn.addEventListener('click', () => sendMpSupportRequest(btn.dataset.supkind));
});

async function submitSliceAndAdjudicateMpRoom() {
  if (!mpRoomState) {
    await createOrSyncMpRoom('blue_bde');
  }
  if (!mpRoomState) return;
  const roomId = mpRoomState.room_id;
  const viewerQ = mpActiveSeatId ? `?viewer_seat=${encodeURIComponent(mpActiveSeatId)}` : '';

  if (mpActiveSeatId && currentReq) {
    await fetch(`/v1/mp/rooms/${encodeURIComponent(roomId)}/submit-orders${viewerQ}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        seat_id: mpActiveSeatId,
        lock_ready: true,
        player_plan_request: currentReq,
      }),
    });
  }

  setBanner(`⚔️ Locking 10-Seat Command Tree Orders & Launching Live Battle (${roomId})…`);
  const room = await fetch(`/v1/mp/rooms/${encodeURIComponent(roomId)}/adjudicate${viewerQ}`, {
    method: 'POST',
  }).then(r => r.json());

  document.getElementById('mpModal').style.display = 'none';
  battleAudio.playUiPing(1080);
  await applyMpRoomState(room, true);
  setStage(3);
  if (liveGameStatus !== 1) {
    openHigherHqPreBattleBriefing(
      async () => {
        await controlLiveGame('LAUNCH', playbackSpeed);
        battleAudio.playUiPing(1100);
        setBanner(`🚀 MULTIPLAYER OPERATION COMMENCED (${roomId})!`);
        setTimeout(() => setBanner(''), 4200);
      },
      () => {
        document.getElementById('mpModal').style.display = 'block';
      }
    );
  }
}

document.getElementById('btnMpSubmitAndAdjudicate').addEventListener('click', submitSliceAndAdjudicateMpRoom);
document.getElementById('btnMpModalAdjudicate').addEventListener('click', submitSliceAndAdjudicateMpRoom);

// =============================================================================
// v7.0 National Military Inventories, Multi-Echelon ORBATs & World Atlas UI
// =============================================================================

function buildGroupedNationOptionsHtml(defaultCode) {
  const nations = nationalOrbatDb.nations || [];
  const groups = new Map();
  nations.forEach(n => {
    const g = n.region_group || 'Armed Forces';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(n);
  });
  return Array.from(groups.entries()).map(([gName, list]) =>
    `<optgroup label="${gName}">` +
    list.map(n => `<option value="${n.nation_code}" ${n.nation_code === defaultCode ? 'selected' : ''}>${n.display_name}</option>`).join('') +
    `</optgroup>`
  ).join('');
}

function initNationalOrbatAndAtlasUi() {
  const selBlue = document.getElementById('selBlueNation');
  const selRed = document.getElementById('selRedNation');
  const aoBlue = document.getElementById('aoBlueNationSelect');
  const aoRed = document.getElementById('aoRedNationSelect');

  if (selBlue) {
    selBlue.innerHTML = buildGroupedNationOptionsHtml('UKR');
    selBlue.addEventListener('change', () => renderNationalOrbatCard(selBlue.value, 'blueOrbatCard'));
  }
  if (selRed) {
    selRed.innerHTML = buildGroupedNationOptionsHtml('RUS');
    selRed.addEventListener('change', () => renderNationalOrbatCard(selRed.value, 'redOrbatCard'));
  }
  if (aoBlue) aoBlue.innerHTML = buildGroupedNationOptionsHtml('POL');
  if (aoRed) aoRed.innerHTML = buildGroupedNationOptionsHtml('RUS');

  renderNationalOrbatCard('UKR', 'blueOrbatCard');
  renderNationalOrbatCard('RUS', 'redOrbatCard');
  renderWorldAtlasQuickGrid();
}

function renderNationalOrbatCard(nationCode, containerId) {
  const box = document.getElementById(containerId);
  if (!box) return;
  const prof = (nationalOrbatDb.nations || []).find(n => n.nation_code === nationCode);
  if (!prof) {
    box.innerHTML = '<div style="font-size:10.5px; color:var(--muted);">Loading national armed forces dossier…</div>';
    return;
  }
  const inv = prof.inventory || {};
  const tplLookup = new Map(equipmentCatalog.map(t => [t.template_id, t]));

  const invHtml = `
    <div style="font-size:10px; color:#93c5fd; font-weight:700; margin-bottom:2px;">${prof.alliance_or_bloc} · ${prof.supreme_command_title}</div>
    <div class="inv-grid">
      <div class="inv-chip"><span class="ic-val">${((inv.active_personnel || 0) / 1000).toFixed(0)}k</span><span class="ic-lbl">👥 Active (+${((inv.reserve_personnel || 0) / 1000).toFixed(0)}k Res)</span></div>
      <div class="inv-chip"><span class="ic-val">${(inv.main_battle_tanks || 0).toLocaleString()}</span><span class="ic-lbl">🐆 MBTs</span></div>
      <div class="inv-chip"><span class="ic-val">${(inv.ifv_apc_afvs || 0).toLocaleString()}</span><span class="ic-lbl">🛡️ IFVs / AFVs</span></div>
      <div class="inv-chip"><span class="ic-val">${(inv.artillery_mlrs || 0).toLocaleString()}</span><span class="ic-lbl">💥 Arty / MLRS</span></div>
      <div class="inv-chip"><span class="ic-val">${(inv.combat_aircraft || 0).toLocaleString()}</span><span class="ic-lbl">✈️ Combat Jets</span></div>
      <div class="inv-chip"><span class="ic-val">${(inv.attack_helicopters_uavs || 0).toLocaleString()}</span><span class="ic-lbl">🛸 Helos &amp; UAVs</span></div>
      <div class="inv-chip"><span class="ic-val">${(inv.air_defense_batteries || 0).toLocaleString()}</span><span class="ic-lbl">📡 IADS Btys</span></div>
      <div class="inv-chip"><span class="ic-val">${(inv.naval_combatants || 0).toLocaleString()}</span><span class="ic-lbl">🚢 Naval Ships</span></div>
    </div>
    <div class="opord-box" style="font-size:10px; padding:6px 8px; margin-bottom:6px;">
      <b>National Combat Doctrine:</b> ${prof.doctrine_summary}
    </div>
    <div style="font-size:9.5px; font-weight:800; color:#fde047; margin-bottom:4px; letter-spacing:0.05em;">
      HISTORICAL ORDER OF BATTLE (${(prof.orbat_formations || []).length} DEPLOYABLE FORMATIONS):
    </div>
  `;

  const orbatRows = (prof.orbat_formations || []).map(f => {
    const t = tplLookup.get(f.template_id);
    const sys = t ? (t.system_designation || t.display_name) : f.template_id;
    const ico = t ? unitEmojiForTemplate(t) : '🪖';
    const subs = (f.subordinate_elements || []).join(' · ');
    return `<div class="orbat-unit-row">
      <div style="display:flex; justify-content:space-between; font-weight:800; color:#f8fafc;">
        <span>${ico} ${f.historical_designation}</span>
        <span style="color:#7dd3fc; font-family:var(--mono); font-size:9px;">${TIER_LABELS[f.echelon_tier] || 'TAC'}</span>
      </div>
      <div style="color:#6ee7b7; font-size:9.5px; margin-top:1px;">Platform: ${sys}</div>
      ${subs ? `<div style="color:var(--muted); font-size:9px; margin-top:1px;">Sub-Units: ${subs}</div>` : ''}
    </div>`;
  }).join('');

  box.innerHTML = invHtml + orbatRows;
}

document.getElementById('btnOpenOrbatModal').addEventListener('click', () => {
  renderNationalOrbatCard(document.getElementById('selBlueNation').value, 'blueOrbatCard');
  renderNationalOrbatCard(document.getElementById('selRedNation').value, 'redOrbatCard');
  document.getElementById('orbatModal').style.display = 'block';
});
document.getElementById('btnCloseOrbatModal').addEventListener('click', () => {
  document.getElementById('orbatModal').style.display = 'none';
});

document.getElementById('btnSwapOrbatSides').addEventListener('click', () => {
  const sb = document.getElementById('selBlueNation');
  const sr = document.getElementById('selRedNation');
  const tmp = sb.value;
  sb.value = sr.value;
  sr.value = tmp;
  renderNationalOrbatCard(sb.value, 'blueOrbatCard');
  renderNationalOrbatCard(sr.value, 'redOrbatCard');
  battleAudio.playUiPing(880);
});

document.getElementById('btnApplyNationalOrbats').addEventListener('click', async () => {
  if (!currentReq) return;
  const blueCode = document.getElementById('selBlueNation').value;
  const redCode = document.getElementById('selRedNation').value;
  setBanner(`🪖 Deploying ${blueCode} vs. ${redCode} National Military ORBATs onto 3D terrain…`);
  try {
    const resp = await fetch('/v1/apply-national-orbat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        blue_nation_code: blueCode,
        red_nation_code: redCode,
        current_request: currentReq,
      }),
    }).then(r => r.json());

    document.getElementById('orbatModal').style.display = 'none';
    battleAudio.playUiPing(1040);
    await loadMonteCarloRequestObject(resp.updated_request);
    if (mpRoomState) {
      await createOrSyncMpRoom(mpActiveSeatId || 'blue_bde');
    }
    setBanner(`✅ ${resp.summary}`);
    setTimeout(() => setBanner(''), 4500);
  } catch (err) {
    setBanner(`ORBAT error: ${err.message}`);
    setTimeout(() => setBanner(''), 3800);
  }
});

const BUILTIN_ATLAS_TO_PRESET = {
  ukraine_donbas_pokrovsk: 'ukraine-donbas',
  ukraine_dnipro_kherson: 'ukraine-dnipro-kherson',
  levant_golan_litani: 'levant-golan-litani',
  red_sea_bab_el_mandeb: 'red-sea-bab-el-mandeb',
  sudan_khartoum_nile: 'sudan-khartoum-nile',
  myanmar_shan_lashio: 'myanmar-shan-lashio',
  europe_suwalki_gap: 'europe-suwalki-gap',
  europe_estonia_narva: 'europe-baltic-narva',
  europe_finland_karelia: 'europe-finland-karelia',
  europe_romania_black_sea: 'europe-black-sea-crimea',
  europe_germany_fulda_gap: 'europe-central-fulda-gap',
  indopac_taiwan_strait: 'indopac-taiwan-strait',
};

function renderWorldAtlasQuickGrid() {
  const grid = document.getElementById('worldAtlasQuickGrid');
  if (!grid) return;
  const list = (nationalOrbatDb.world_atlas || []).filter(a => a.region === activeAtlasRegion);
  grid.innerHTML = list.map(a => {
    const isEmbedded = !!BUILTIN_ATLAS_TO_PRESET[a.atlas_id];
    return `<button type="button" class="atlas-pick-btn" data-aid="${a.atlas_id}" style="text-align:left; padding:6px 8px; font-size:10.5px; border-color:${isEmbedded ? 'rgba(52,211,153,0.45)' : 'var(--border)'};">
      <div style="font-weight:800; color:#f8fafc;">${a.title}</div>
      <div style="font-size:9px; color:${isEmbedded ? '#6ee7b7' : 'var(--muted)'};">${a.blue_nation} vs ${a.red_nation} · ${isEmbedded ? '⚡ Instant Offline SRTM Pack' : '🌍 Live SRTM + OSM Download'}</div>
    </button>`;
  }).join('');

  grid.querySelectorAll('.atlas-pick-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const a = (nationalOrbatDb.world_atlas || []).find(x => x.atlas_id === btn.dataset.aid);
      if (!a) return;
      document.getElementById('aoTitleInput').value = a.title;
      document.getElementById('aoMinLat').value = a.min_lat.toFixed(3);
      document.getElementById('aoMaxLat').value = a.max_lat.toFixed(3);
      document.getElementById('aoMinLon').value = a.min_lon.toFixed(3);
      document.getElementById('aoMaxLon').value = a.max_lon.toFixed(3);
      if (document.getElementById('aoBlueNationSelect')) document.getElementById('aoBlueNationSelect').value = a.blue_nation;
      if (document.getElementById('aoRedNationSelect')) document.getElementById('aoRedNationSelect').value = a.red_nation;

      // If this atlas sector has an embedded pre-cached SRTM pack AND nations weren't overridden, double-convenience: fill inputs & highlight!
      const embeddedSlug = BUILTIN_ATLAS_TO_PRESET[a.atlas_id];
      if (embeddedSlug) {
        document.getElementById('aoStatusMsg').innerHTML =
          `⚡ <b>${a.title}</b> is pre-cached offline! Click <a href="#" id="lnkInstantLoadPreset" style="color:#fde047; font-weight:800;">Launch Instant Pre-Built Pack</a> or customize Armed Forces / Lat-Lon &amp; click Fetch below.`;
        const lnk = document.getElementById('lnkInstantLoadPreset');
        if (lnk) {
          lnk.addEventListener('click', async (ev) => {
            ev.preventDefault();
            document.getElementById('aoModal').style.display = 'none';
            const bsTh = document.getElementById('bsTheaterSelect');
            if (bsTh) {
              bsTh.value = embeddedSlug;
              bsTh.dispatchEvent(new Event('change'));
            }
            openBattleSetupModal(1, true);
            await advanceWizardStep1ToStep2();
          });
        }
      } else {
        document.getElementById('aoStatusMsg').textContent =
          `Selected ${a.title} (${a.blue_nation} vs ${a.red_nation}) — click Fetch Real SRTM Topography below to generate!`;
      }
    });
  });
}

document.querySelectorAll('[data-atlasreg]').forEach(btn => {
  btn.addEventListener('click', () => {
    activeAtlasRegion = btn.dataset.atlasreg;
    document.querySelectorAll('[data-atlasreg]').forEach(b => b.classList.toggle('active', b === btn));
    renderWorldAtlasQuickGrid();
  });
});

// ============================================================================
// v7.2 — 180° 3-Screen Command Post Triptych Controller
// ============================================================================
function syncCopQuickPills() {
  document.querySelectorAll('[data-qmap]').forEach(b => {
    b.classList.toggle('active', b.dataset.qmap === mapStyle && heatmapMode === 'none');
  });
  document.querySelectorAll('[data-qheat]').forEach(b => {
    b.classList.toggle('active', b.dataset.qheat === heatmapMode);
  });
}

function setTriptychMode(enabled) {
  isTriptychMode = !!enabled;
  document.body.classList.toggle('triptych-180', isTriptychMode);

  const btn = document.getElementById('btnToggleTriptych');
  if (btn) {
    btn.classList.toggle('active', isTriptychMode);
    btn.textContent = isTriptychMode ? '🖥️ 180° 3-Screen' : '💻 1-Screen Mode';
  }
  setStage(activeStage);
  requestAnimationFrame(() => syncViewportSize());
}
window.setOrdinalTriptychMode = setTriptychMode;

function focusCameraOnUnitIdx(idx) {
  const lp = getLiveUnitPose(idx);
  if (!lp) return;
  const tp = sandModel.worldToTable(lp.x, lp.y);
  const offset = sandModel.camera.position.clone().sub(controls.target);
  const dist = Math.min(0.85, Math.max(0.32, offset.length()));
  offset.normalize().multiplyScalar(dist);
  controls.target.set(tp.x, tp.y + 0.015, tp.z);
  sandModel.camera.position.copy(controls.target).add(offset);
  controls.update();
}

function updateTocWingDashboards(visUnits = []) {
  if (!currentReq) return;
  const units = currentReq.scenario.units || [];
  const tasks = currentReq.plan?.sync_matrix || [];
  const taskByUnit = new Map();
  tasks.forEach(t => {
    if (t.assigned_unit_id) taskByUnit.set(t.assigned_unit_id, t);
  });

  const ox = currentReq.scenario.objective_x_m || 0;
  const oy = currentReq.scenario.objective_y_m || 0;
  const myFaction = getPlayerFaction();
  const simNow = liveCurrTickFrame?.sim_time_sec || 0;

  // Track units currently in C2 Radio Transmission / Formation Wheel / Mount-Up / FDC Lay transition
  const latestOrdByUnit = new Map();
  const c2PendingIds = new Set();
  for (const ord of liveOrderJournal) {
    if (ord.unit_id && !latestOrdByUnit.has(ord.unit_id)) {
      latestOrdByUnit.set(ord.unit_id, ord);
      if (liveGameStatus === 1 && (ord.effective_sim_sec || 0) > simNow + 0.5) {
        c2PendingIds.add(ord.unit_id);
      }
    }
  }
  sandModel.setC2PendingUnitIds(c2PendingIds);

  let blueCur = 0, blueInit = 0, redCur = 0, redInit = 0;
  let blueAlive = 0, redAlive = 0, blueSupSum = 0, blueStamSum = 0;
  let redConfirmed = 0, redGhosts = 0, blueReinfWaves = 0;
  let minBlueObjDistM = Infinity;
  const friendlyCards = [];
  let mySlotNum = 0;

  units.forEach((u, idx) => {
    if (u.faction === 0 && String(u.unit_id || '').startsWith('blue_reinf_')) {
      blueReinfWaves++;
    }
    const info = visUnits[idx];
    const lp = getLiveUnitPose(idx);
    if (u.faction !== myFaction && lp && lp.strength > 1.0) {
      if (lp.intelTier >= 2) redConfirmed++;
      else if (lp.intelTier === 1) redGhosts++;
    }
    const baseStr = Math.max(1, u.original_initial_strength || u.initial_strength || 100);
    const ratio = info
      ? Math.max(0, Math.min(1, info.ratio))
      : (lp ? Math.max(0, Math.min(1, lp.strength / baseStr)) : 1.0);
    const curStr = baseStr * ratio;
    const ux = lp ? lp.x : u.pos_x_m;
    const uy = lp ? lp.y : u.pos_y_m;

    if (u.faction === 0) {
      blueInit += baseStr;
      blueCur += curStr;
      if (curStr > 1.0) {
        blueAlive++;
        const curA = info?.pose?.ammo ?? lp?.ammo ?? u.ammo_stock ?? 100;
        const curF = info?.pose?.fuel ?? lp?.fuel ?? u.fuel_stock ?? 100;
        const baseA = Math.max(20, u.original_ammo_stock || u.ammo_stock || 100);
        const baseF = Math.max(20, u.original_fuel_stock || u.fuel_stock || 100);
        const supVal = Math.max(0, Math.min(100, Math.round(((curA / baseA) * 0.65 + (curF / baseF) * 0.35) * 100)));
        const uFat = info?.pose?.fatigue_pct ?? lp?.fatigue_pct ?? u.initial_fatigue_pct ?? 0;
        blueSupSum += supVal;
        blueStamSum += Math.max(0, Math.min(100, 100 - uFat));
        const dObj = Math.hypot(ux - ox, uy - oy);
        if (dObj < minBlueObjDistM) minBlueObjDistM = dObj;
      }
    } else {
      redInit += baseStr;
      redCur += curStr;
      if (curStr > 1.0) redAlive++;
    }

    if (u.faction === myFaction && friendlyCards.length < 14) {
      const controllable = canControlUnitQuiet(u);
      if (controllable && curStr > 1.0) mySlotNum++;
      const hkLabel = controllable && curStr > 1.0 && mySlotNum <= 9 ? `[${mySlotNum}]` : '🤖';
      const hpPct = Math.round(ratio * 100);
      const isKia = curStr <= 1.0;
      const sup = info?.pose?.suppression ?? lp?.suppression ?? 0;
      const uFatPct = info?.pose?.fatigue_pct ?? lp?.fatigue_pct ?? u.initial_fatigue_pct ?? 0;
      const stamInfo = describeStaminaState(uFatPct);
      const t = taskByUnit.get(u.unit_id);
      const pendingOrd = c2PendingIds.has(u.unit_id) ? latestOrdByUnit.get(u.unit_id) : null;

      const isCssUnit = u.combat_class === 7 || (u.sidc || '').includes('1636');
      const curAmmoVal = info?.pose?.ammo ?? lp?.ammo ?? u.ammo_stock ?? 100;
      const curFuelVal = info?.pose?.fuel ?? lp?.fuel ?? u.fuel_stock ?? 100;
      const baseAmmoVal = Math.max(20, u.original_ammo_stock || u.ammo_stock || (isCssUnit ? 320 : 100));
      const baseFuelVal = Math.max(20, u.original_fuel_stock || u.fuel_stock || (isCssUnit ? 340 : 100));
      const ammoPct = isKia ? 0 : Math.max(0, Math.min(100, Math.round((curAmmoVal / baseAmmoVal) * 100)));
      const fuelPct = isKia ? 0 : Math.max(0, Math.min(100, Math.round((curFuelVal / baseFuelVal) * 100)));
      const ammoBarCol = curAmmoVal <= 0.6 ? '#ef4444' : (ammoPct <= 25 ? '#fb923c' : '#facc15');
      const fuelTxtCol = curFuelVal <= 1.5 ? '#ef4444' : (fuelPct <= 25 ? '#fb923c' : '#94a3b8');

      let actTag = isCssUnit ? '🚚 CSS Depot' : '⏸ Ready';
      let actCol = isCssUnit ? '#fde047' : '#93c5fd';
      if (isKia) { actTag = '💀 KIA'; actCol = '#94a3b8'; }
      else if (pendingOrd) {
        const remS = Math.max(1, Math.ceil((pendingOrd.effective_sim_sec || 0) - simNow));
        const sumTxt = pendingOrd.summary || '';
        if (sumTxt.includes('Under-Fire')) { actTag = `⚠️ Contact Pivot ${remS}s`; actCol = '#f87171'; }
        else if (sumTxt.includes('Broke Cover')) { actTag = `⛏️ Mounting ${remS}s`; actCol = '#fbbf24'; }
        else if (sumTxt.includes('FDC')) { actTag = `🎯 FDC Lay ${remS}s`; actCol = '#fb923c'; }
        else { actTag = `📻 C2/Wheel ${remS}s`; actCol = '#fbbf24'; }
      }
      else if (!isCssUnit && curAmmoVal <= 0.6) { actTag = '弹 OUT OF AMMO!'; actCol = '#ef4444'; }
      else if (!isCssUnit && curFuelVal <= 1.5) { actTag = '⛽ OUT OF FUEL!'; actCol = '#ef4444'; }
      else if (sup === 2) { actTag = '🚨 Broken'; actCol = '#f87171'; }
      else if (sup === 1) { actTag = '⚠️ Pinned'; actCol = '#facc15'; }
      else if (!isCssUnit && ammoPct <= 24) { actTag = `弹 Low Ammo ${ammoPct}%`; actCol = '#fb923c'; }
      else if (t && String(t.task_id || '').includes('live_rest_')) {
        actTag = '🛑 Resting ⚡';
        actCol = '#38bdf8';
      }
      else if (uFatPct >= 75) {
        actTag = '😮‍💨 Exhausted';
        actCol = '#fb923c';
      }
      else if (t) {
        const tid = String(t.task_id || '');
        if (tid.includes('sg_p1_west_bridgehead') || tid.includes('sg_p1_second_link')) { actTag = liveGameStatus === 1 ? '🌊 P1: Cross W.Strait' : '🌊 P1: W.Strait Swim'; actCol = '#38bdf8'; }
        else if (tid.includes('sg_p1_causeway_breach')) { actTag = liveGameStatus === 1 ? '🧨 P1: Breach Causeway' : '🧨 P1: Causeway Breach'; actCol = '#fb923c'; }
        else if (tid.includes('sg_p1_kranji_sbf')) { actTag = liveGameStatus === 1 ? '🎯 P1: Strait Overwatch' : '🎯 P1: Kranji SBF'; actCol = '#fde047'; }
        else if (tid.includes('sg_p1_jb_bridgehead')) { actTag = liveGameStatus === 1 ? '⚔️ P1: Storm JB Shore' : '⚔️ P1: JB Bridgehead'; actCol = '#34d399'; }
        else if (tid.includes('sg_p1_east_bridgehead')) { actTag = liveGameStatus === 1 ? '🌊 P1: Pasir Gudang' : '🌊 P1: E.Strait Cross'; actCol = '#38bdf8'; }
        else if (tid.includes('sg_p1_strait_smoke')) { actTag = liveGameStatus === 1 ? '💨 P1: Strait Smoke' : '💨 P1: Crossing Smoke'; actCol = '#e2e8f0'; }
        else if (tid.includes('sg_p1_rsaf_strait_sead')) { actTag = liveGameStatus === 1 ? '✈️ P1: Strait SEAD' : '✈️ P1: Shore SEAD'; actCol = '#c084fc'; }
        else if (tid.includes('sg_p1_uav_strait_isr')) { actTag = liveGameStatus === 1 ? '🛸 P1: Strait ISR' : '🛸 P1: Recon Lead'; actCol = '#c084fc'; }
        else if (tid.includes('sg_p1_island_iads')) { actTag = '📡 Aster-30 Dome'; actCol = '#38bdf8'; }
        else if (tid.includes('sg_p1_rsn_malacca_seal')) { actTag = liveGameStatus === 1 ? '⚓ P1: Seal Malacca' : '⚓ P1: Sea Flank'; actCol = '#7dd3fc'; }
        else if (tid.includes('sg_p2_west_coast_hook')) { actTag = '🌊 P2: West Coast Hook'; actCol = '#34d399'; }
        else if (tid.includes('sg_p2_ah2_north')) { actTag = '⚔️ P2: North AH2 Drive'; actCol = '#34d399'; }
        else if (tid.includes('sg_p2_central_fixing') || tid.includes('sg_p2_jb_hold')) { actTag = '🎭 P2: Fix Kulai Front'; actCol = '#fde047'; }
        else if (tid.includes('sg_p2_east_ft3')) { actTag = '🧭 P2: North FT3 Flank'; actCol = '#34d399'; }
        else if (tid.includes('sg_p2_himars')) { actTag = '🚀 P2: Kluang CB Fires'; actCol = '#fb923c'; }
        else if (tid.includes('sg_p2_rsaf_northern')) { actTag = '✈️ P2: Deep North CAS'; actCol = '#c084fc'; }
        else if (tid.includes('sg_p2_rsn_offshore')) { actTag = '⚓ P2: Naval Salvos'; actCol = '#7dd3fc'; }
        else if (tid.includes('sg_p2_css_senai')) { actTag = liveGameStatus === 1 ? '🚚 P2: Senai FARP' : '🚚 Plan: Senai MSR'; actCol = '#fde047'; }
        else if (tid.includes('css_') || tid.includes('resupply') || t.kind === 6) { actTag = liveGameStatus === 1 ? '🚚 Resupply Run' : '🚚 Plan: CSS FARP'; actCol = '#fde047'; }
        else if (tid.includes('sbf_fix')) { actTag = liveGameStatus === 1 ? '🎭 Fixing (Distract)' : '🎭 Plan: Fix Front'; actCol = '#fde047'; }
        else if (tid.includes('west_coast_hook')) { actTag = liveGameStatus === 1 ? '🌊 West Coast Hook' : '🌊 Plan: W-Coast Hook'; actCol = '#38bdf8'; }
        else if (tid.includes('second_link_hook')) { actTag = liveGameStatus === 1 ? '🌉 2nd-Link Hook' : '🌉 Plan: 2nd-Link'; actCol = '#38bdf8'; }
        else if (tid.includes('east_coast_hook')) { actTag = liveGameStatus === 1 ? '🌊 East Coast Hook' : '🌊 Plan: E-Coast Hook'; actCol = '#34d399'; }
        else if (tid.includes('naval_coast') || tid.includes('naval_salvo')) { actTag = liveGameStatus === 1 ? '⚓ Offshore Frigate' : '⚓ Plan: Sea Escort'; actCol = '#7dd3fc'; }
        else if (tid.includes('flank_right')) { actTag = liveGameStatus === 1 ? '🦀 Right Hook' : '🦀 Plan: R-Hook'; actCol = '#34d399'; }
        else if (tid.includes('flank_left')) { actTag = liveGameStatus === 1 ? '🦀 Left Hook' : '🦀 Plan: L-Hook'; actCol = '#34d399'; }
        else if (tid.includes('flank')) { actTag = liveGameStatus === 1 ? '🪝 1.65× Flank Hook' : '🪝 Plan: Hook'; actCol = '#34d399'; }
        else if (tid.includes('spearhead')) { actTag = liveGameStatus === 1 ? '⚔️ Spearhead' : '⚔️ Plan: Assault'; actCol = '#38bdf8'; }
        else if (tid.includes('reserve') || tid.includes('catk')) { actTag = liveGameStatus === 1 ? '⚡ Reserve' : '⚡ Plan: Reserve'; actCol = '#a78bfa'; }
        else if (tid.includes('pre_h_') || tid.includes('recce') || t.kind === 10) { actTag = liveGameStatus === 1 ? '🔭 Stealth Recce' : '🔭 Plan: Pre-H Recce'; actCol = '#6ee7b7'; }
        else if (tid.includes('reinf_task')) { actTag = liveGameStatus === 1 ? '🚁 HQ QRF Surge' : '🚁 HQ QRF Ready'; actCol = '#e9d5ff'; }
        else if (t.kind === 1) { actTag = liveGameStatus === 1 ? '⚔️ Advancing' : '⚔️ Plan: Assault'; actCol = '#34d399'; }
        else if (t.kind === 2) { actTag = '🎯 SBF Overwatch'; actCol = '#fde047'; }
        else if (t.kind === 3) { actTag = '🧨 Breaching'; actCol = '#fb923c'; }
        else if (t.kind === 8) { actTag = '💨 Smoke+Scoot'; actCol = '#e2e8f0'; }
        else if (t.kind === 4) { actTag = '💥 Prep Fires'; actCol = '#fb923c'; }
        else if (t.kind === 9) { actTag = '🛸 Recon/FPV'; actCol = '#c084fc'; }
        else if (t.kind === 5) { actTag = '📡 Air Shield'; actCol = '#38bdf8'; }
        else if (t.kind === 0) {
          const uEnt = Math.round(info?.pose?.entrench_pct ?? lp?.entrench_pct ?? 0);
          if (liveGameStatus === 0) {
            actTag = '⛏️ Plan: Dig In';
            actCol = '#fde047';
          } else if (uEnt < 96 && u.armor_resilience < 1.28) {
            actTag = `⛏️ Digging ${uEnt}%`;
            actCol = '#fde047';
          } else {
            actTag = '🛡️ Dug In (+35%)';
            actCol = '#34d399';
          }
        }
      } else if (u.armor_resilience >= 1.22) {
        actTag = '🛡️ Dug In (+30%)';
        actCol = '#34d399';
      }

      const hpBarCol = hpPct >= 65 ? '#34d399' : (hpPct >= 35 ? '#facc15' : '#ef4444');
      const isSel = allMyUnitsSelected
        ? (controllable && !isKia)
        : (selectedTaskForceUnitIds.size > 1 ? selectedTaskForceUnitIds.has(u.unit_id) : idx === selectedUnitIdx);
      friendlyCards.push(`
        <div class="gamer-unit-card ${isSel ? 'selected' : ''} ${isKia ? 'kia' : ''}" data-tocunit="${idx}">
          <span class="cmd-key-pill" style="min-width:22px; text-align:center;">${hkLabel}</span>
          <span style="font-size:15px;">${unitEmojiForTemplate(u)}</span>
          <div style="flex:1; min-width:0;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
              <span style="font-size:10.6px; font-weight:800; color:#f1f5f9; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${compactUnitCallsign(u)}</span>
              <span style="font-size:9.3px; font-weight:800; color:${actCol}; white-space:nowrap;">${actTag}</span>
            </div>
            <div style="display:flex; align-items:center; gap:5px; margin-top:2px;">
              <div style="flex:1; height:4.5px; background:rgba(30,41,59,0.95); border-radius:99px; overflow:hidden;" title="Unit Combat Strength: ${hpPct}%">
                <div style="width:${hpPct}%; height:100%; background:${hpBarCol};"></div>
              </div>
              <span style="font-family:var(--mono); font-size:8.8px; font-weight:800; color:#cbd5e1; min-width:26px; text-align:right;">${hpPct}%</span>
            </div>
            <div style="display:flex; align-items:center; gap:4px; margin-top:2px;" title="Ammo: ${curAmmoVal.toFixed(0)} (${ammoPct}%) · Fuel: ${curFuelVal.toFixed(0)} (${fuelPct}%) · Stamina: ${stamInfo.stam}%">
              <div style="flex:1; height:3px; background:rgba(15,23,42,0.95); border-radius:99px; overflow:hidden;">
                <div style="width:${ammoPct}%; height:100%; background:${ammoBarCol};"></div>
              </div>
              <span style="font-family:var(--mono); font-size:8.2px; font-weight:800; color:${ammoBarCol};">🔶${ammoPct}%</span>
              <span style="font-family:var(--mono); font-size:8.2px; font-weight:800; color:${fuelTxtCol};">⛽${fuelPct}%</span>
              <span style="font-family:var(--mono); font-size:8.2px; font-weight:800; color:${stamInfo.color};">⚡${isKia ? 0 : stamInfo.stam}%</span>
            </div>
          </div>
          <div style="display:flex; gap:3px; flex-shrink:0;">
            <button type="button" class="unit-order-btn" data-ordunit="${idx}" title="Arm Change-Order for this unit (then tap target on 3D map)" style="padding:2px 5px; font-size:9.5px; border-color:rgba(250,204,21,0.55); color:#fef08a;">🎯</button>
            <button type="button" class="unit-cam-btn" data-camunit="${idx}" title="Center 3D camera on this unit" style="padding:2px 5px; font-size:9.5px;">📷</button>
          </div>
        </div>
      `);
    }
  });

  const blueForcePct = Math.round((blueCur / Math.max(1, blueInit)) * 100);
  const redForcePct = Math.round((redCur / Math.max(1, redInit)) * 100);
  const enemyHitPct = Math.max(0, Math.min(100, 100 - redForcePct));
  const ammoSupPct = blueAlive > 0 ? Math.round(blueSupSum / blueAlive) : 0;
  const meanStamPct = blueAlive > 0 ? Math.round(blueStamSum / blueAlive) : 100;
  const tugShare = Math.max(4, Math.min(96, Math.round((blueCur / Math.max(1, blueCur + redCur)) * 100)));

  // 1. Update Top Live Combat Power Tug-of-War Scoreboard
  const topBlueLbl = document.getElementById('topBlueScoreLbl');
  const topRedLbl = document.getElementById('topRedScoreLbl');
  const topTugFill = document.getElementById('topBlueTugFill');
  const topObjChip = document.getElementById('topObjStatusChip');
  if (topBlueLbl) topBlueLbl.textContent = `🟦 YOU ${blueForcePct}%`;
  if (topRedLbl) topRedLbl.textContent = `${redForcePct}% ENEMY 🟥`;
  if (topTugFill) topTugFill.style.width = `${tugShare}%`;

  const objDistStr = !Number.isFinite(minBlueObjDistM)
    ? '—'
    : (minBlueObjDistM <= 260 ? 'ON OBJ!' : `${(minBlueObjDistM / 1000).toFixed(1)} km`);
  if (topObjChip) {
    if (liveGameStatus === 0) {
      topObjChip.textContent = bsPosture === 1 ? '🛡️ DEFEND — STAGE' : '⚔️ ATTACK — STAGE';
      topObjChip.style.borderColor = '#facc15';
      topObjChip.style.color = '#fef08a';
      topObjChip.style.cursor = '';
    } else if (liveGameStatus === 3) {
      const vInfo = getResolvedVerdictInfo(liveCurrTickFrame);
      topObjChip.textContent = vInfo.isVictory
        ? `🏆 VICTORY · ${vInfo.grade} (${vInfo.score}) 📋`
        : `💀 DEFEAT · ${vInfo.grade} (${vInfo.score}) 📋`;
      topObjChip.style.borderColor = vInfo.isVictory ? '#34d399' : '#f87171';
      topObjChip.style.color = vInfo.isVictory ? '#6ee7b7' : '#fecaca';
      topObjChip.style.background = vInfo.isVictory ? 'rgba(6,78,59,0.45)' : 'rgba(153,27,27,0.48)';
      topObjChip.style.cursor = 'pointer';
      topObjChip.title = 'Click to view full After-Action Review (AAR)';
    } else {
      topObjChip.textContent = `🎯 OBJ ${objDistStr}`;
      topObjChip.style.borderColor = '#facc15';
      topObjChip.style.color = '#fef08a';
      topObjChip.style.cursor = '';
    }
  }

  // 2. Update Right-Panel Live Real-Time Gauges & Clear End-of-Battle Verdict
  const starsChip = document.getElementById('hudStarsChip');
  if (starsChip) {
    if (liveGameStatus === 1) {
      starsChip.textContent = '⚔️ LIVE COMBAT';
      starsChip.style.color = '#facc15';
      starsChip.style.cursor = '';
    } else if (liveGameStatus === 3) {
      const vInfo = getResolvedVerdictInfo(liveCurrTickFrame);
      starsChip.textContent = vInfo.isVictory
        ? `🏆 VICTORY ${starsString(vInfo.stars)} (${vInfo.grade})`
        : `💀 DEFEAT (${vInfo.grade} · ${vInfo.score}/100)`;
      starsChip.style.color = vInfo.isVictory ? '#6ee7b7' : '#f87171';
      starsChip.style.cursor = 'pointer';
      starsChip.title = 'Click to reopen After-Action Review (AAR)';
    } else if (liveGameStatus === 2) {
      starsChip.textContent = '⏸ PAUSED';
      starsChip.style.color = '#facc15';
    } else {
      starsChip.textContent = '⏸ H+00:00 STAGED';
      starsChip.style.color = '#facc15';
    }
  }
  const kpiWinEl = document.getElementById('kpiWin');
  const kpiUrbanEl = document.getElementById('kpiUrban');
  const kpiSupplyEl = document.getElementById('kpiSupply');
  if (kpiWinEl) kpiWinEl.textContent = `${blueForcePct}%`;
  if (kpiUrbanEl) kpiUrbanEl.textContent = `${enemyHitPct}%`;
  if (kpiSupplyEl) kpiSupplyEl.textContent = `${ammoSupPct}%`;
  setRadialRing('ringWinArc', blueForcePct, blueForcePct >= 65 ? '#38bdf8' : (blueForcePct >= 35 ? '#eab308' : '#ef4444'));
  setRadialRing('ringUrbanArc', enemyHitPct, '#ef4444');
  setRadialRing('ringSupplyArc', ammoSupPct, ammoSupPct >= 65 ? '#10b981' : '#f97316');

  const kpiGradeEl = document.getElementById('kpiGrade');
  const kpiP50El = document.getElementById('kpiP50');
  const kpiEscEl = document.getElementById('kpiEsc');
  if (kpiGradeEl) {
    kpiGradeEl.textContent = fowRole === 'god'
      ? `${blueAlive} Blue · ${redAlive} Red`
      : `${blueAlive} Blue · ${redConfirmed}👁️+${redGhosts}?`;
  }
  const s2BarEl = document.getElementById('tocS2IntelBar');
  if (s2BarEl) {
    const qrfLeft = Math.max(0, 2 - blueReinfWaves);
    const preH = Number(currentReq?.scenario?.pre_h_recce_duration_sec) || 0;
    const inPreH = preH > 0.5 && simNow < preH - 0.5;
    s2BarEl.textContent = fowRole === 'god'
      ? `👁️ GOD VIEW (${redAlive} Red) · HQ QRF ${qrfLeft}/2`
      : `${inPreH ? '🔭 PRE-H RECCE' : '🌫️ FOW'}: ${redConfirmed} Live · ${redGhosts} ? Ghost · QRF ${qrfLeft}/2`;
  }
  if (kpiP50El) kpiP50El.textContent = objDistStr;
  if (kpiEscEl) {
    kpiEscEl.textContent = `⚡${meanStamPct}% STAM`;
    kpiEscEl.style.color = meanStamPct >= 68 ? '#38bdf8' : (meanStamPct >= 40 ? '#facc15' : '#fb923c');
  }

  // 3. Update Left-Panel Squad Cards
  const fillEl = document.getElementById('tocBluePowerFill');
  if (fillEl) fillEl.style.width = `${tugShare}%`;
  const ratioBadge = document.getElementById('tocPowerRatioBadge');
  if (ratioBadge) ratioBadge.textContent = `${blueAlive} SQUADS · ${blueForcePct}% HP · ⚡${meanStamPct}%`;

  const rosterEl = document.getElementById('tocUnitRosterList');
  if (rosterEl) {
    rosterEl.innerHTML = friendlyCards.join('');
    rosterEl.querySelectorAll('.gamer-unit-card').forEach(card => {
      const uIdx = Number(card.dataset.tocunit);
      card.addEventListener('click', (ev) => {
        if (ev.target.closest('.unit-cam-btn') || ev.target.closest('.unit-order-btn')) return;
        allMyUnitsSelected = false;
        const clickedUnit = units[uIdx];
        if (ev.shiftKey && clickedUnit) {
          // Shift+Click builds a Multi-Unit Task-Force Group!
          if (selectedTaskForceUnitIds.size === 0 && selectedUnitIdx >= 0 && units[selectedUnitIdx]) {
            selectedTaskForceUnitIds.add(units[selectedUnitIdx].unit_id);
          }
          if (selectedTaskForceUnitIds.has(clickedUnit.unit_id)) {
            selectedTaskForceUnitIds.delete(clickedUnit.unit_id);
          } else {
            selectedTaskForceUnitIds.add(clickedUnit.unit_id);
          }
          activeTaskForceSlot = 0;
          syncTaskForceGroupButtonsUi();
        } else {
          selectedTaskForceUnitIds.clear();
          activeTaskForceSlot = 0;
          syncTaskForceGroupButtonsUi();
        }
        inspectUnit(uIdx, false);
        syncCommandDockUi();
        battleAudio.playUiPing(860);
      });
      card.addEventListener('pointerenter', () => {
        const u = units[uIdx];
        const t = u ? taskByUnit.get(u.unit_id) : null;
        setMapActionHighlight({
          unitIndices: [uIdx],
          targetWorldXY: t ? [t.target_x_m, t.target_y_m] : null,
          label: u ? `🟦 ${u.callsign}` : '',
        });
      });
      card.addEventListener('pointerleave', () => setMapActionHighlight(null));
    });
    rosterEl.querySelectorAll('.unit-cam-btn').forEach(btn => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const uIdx = Number(btn.dataset.camunit);
        allMyUnitsSelected = false;
        inspectUnit(uIdx, false);
        syncCommandDockUi();
        focusCameraOnUnitIdx(uIdx);
      });
    });
    rosterEl.querySelectorAll('.unit-order-btn').forEach(btn => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const uIdx = Number(btn.dataset.ordunit);
        allMyUnitsSelected = false;
        inspectUnit(uIdx, false);
        setOrderCommandArmed(true, 'attack');
        battleAudio.playUiPing(960);
      });
    });
  }

  const roleChip = document.getElementById('tocLeftRoleChip');
  if (roleChip) {
    const ech = currentReq.scenario.echelon;
    roleChip.textContent = ech === 2 ? 'STRATEGIC' : (ech === 1 ? 'BRIGADE / DIV' : 'PLATOON / COY');
  }

  const c2Sum = document.getElementById('tocRightSeatSummary');
  if (c2Sum) {
    if (mpRoomState && mpRoomState.seats?.length) {
      const humans = mpRoomState.seats.filter(s => s.is_human).length;
      const bots = mpRoomState.seats.length - humans;
      const mySeat = mpRoomState.seats.find(s => s.seat_id === mpActiveSeatId);
      c2Sum.innerHTML = `Room <b>${mpRoomState.room_id}</b> · <b>${humans}</b>P / <b>${bots}</b> Bots${mySeat ? ` · <span style="color:#fde047;">${mySeat.display_title}</span>` : ''}`;
    } else {
      c2Sum.innerHTML = `Solo Commander + Allied/Enemy Bots · Tap <b>10-Seat Tree ▸</b> for LAN/WAN`;
    }
  }

  const logEl = document.getElementById('tocCombatLogList');
  if (logEl) {
    logEl.innerHTML = tocLogLines.slice(0, 7).map(l => `<div>• ${l}</div>`).join('');
  }
  if (selectedUnitIdx >= 0 && document.getElementById('unitInspectorCard')?.style.display !== 'none') {
    inspectUnit(selectedUnitIdx, false);
  }
  syncCommandDockUi();
}

document.getElementById('btnToggleTriptych')?.addEventListener('click', () => {
  setTriptychMode(!isTriptychMode);
});

document.querySelectorAll('.toc-subtab').forEach(btn => {
  btn.addEventListener('click', () => setStage(Number(btn.dataset.leftstage)));
});

document.getElementById('btnTocQuickSetup')?.addEventListener('click', () => {
  openBattleSetupModal();
});
document.getElementById('btnTocQuickOrbat')?.addEventListener('click', () => {
  document.getElementById('btnOpenOrbatModal')?.click();
});
document.getElementById('btnTocQuickAtlas')?.addEventListener('click', () => {
  document.getElementById('btnOpenAoModal')?.click();
});
document.getElementById('btnTocRightOpenMp')?.addEventListener('click', () => {
  document.getElementById('btnOpenMpModal')?.click();
});

// ============================================================================
// v8.0 — Pre-Battle Command Setup Console (Attack/Defend · Theater · Rank · Nations & Units · Enemy Bot)
// ============================================================================
const THEATER_DEFAULT_NATIONS = {
  'ukraine-donbas': ['UKR', 'RUS'],
  'ukraine-dnipro-kherson': ['UKR', 'RUS'],
  'levant-golan-litani': ['ISR', 'LEV'],
  'red-sea-bab-el-mandeb': ['USA', 'RSA'],
  'sudan-khartoum-nile': ['SDN', 'RSF'],
  'myanmar-shan-lashio': ['MMR', 'MYA'],
  'europe-suwalki-gap': ['POL', 'RUS'],
  'europe-baltic-narva': ['BAL', 'RUS'],
  'europe-finland-karelia': ['FIN', 'RUS'],
  'europe-black-sea-crimea': ['ROU', 'RUS'],
  'europe-central-fulda-gap': ['DEU', 'RUS'],
  'indopac-taiwan-strait': ['TWN', 'CHN'],
  'woodlands-tactical': ['SGP', 'MYS'],
  'tuas-tactical': ['SGP', 'MYS'],
  'jb-sentral-street': ['SGP', 'MYS'],
  'sg-marina-street': ['SGP', 'MYS'],
  'singapore-johor': ['SGP', 'MYS'],
  'peninsular-malaysia': ['SGP', 'MYS'],
  'strategic': ['SGP', 'MYS'],
  'tactical': ['USA', 'RUS'],
};

const ROLE_UNIT_LABELS = [
  { hdr: 'Your Personal Platoon (•••):', suffix: 'Platoon (•••)' },
  { hdr: 'Your Lead Company Team (I):', suffix: 'Company Team (I)' },
  { hdr: 'Your Brigade / Division Spearhead (X):', suffix: 'Brigade / Regt (X)' },
  { hdr: 'Your Theater Army Lead Force (XXX):', suffix: 'Task Force (XXX)' },
  { hdr: 'Your National Strategic Force:', suffix: 'Joint Command' },
];

function populateRoleMatchedUnitSelect(selectId, nationCode, roleNum, isEnemy = false) {
  const sel = document.getElementById(selectId);
  if (!sel) return;
  const roleInfo = ROLE_UNIT_LABELS[roleNum] || ROLE_UNIT_LABELS[0];
  if (!isEnemy) {
    const lbl = document.getElementById('bsBlueUnitLabel');
    if (lbl) lbl.textContent = roleInfo.hdr;
  }

  const prof = (nationalOrbatDb.nations || []).find(n => n.nation_code === nationCode);
  const templates = equipmentCatalog.filter(t =>
    t.nation_code === nationCode &&
    !(roleNum <= 1 && (t.domain === 3 || t.domain === 4 || (t.salvo_size >= 28 && t.weapon_range_m >= 90000)))
  );

  const opts = [];
  if (roleNum >= 2 && prof && prof.orbat_formations?.length) {
    prof.orbat_formations.forEach(f => {
      opts.push(`<option value="${f.formation_id}">🎖️ ${f.historical_designation}</option>`);
    });
  }
  templates.forEach(t => {
    const ico = unitEmojiForTemplate(t);
    const baseName = (t.system_designation || t.display_name).replace(/\(.*?\)/g, '').trim();
    opts.push(`<option value="${t.template_id}">${ico} ${baseName} — ${roleInfo.suffix}</option>`);
  });

  if (!opts.length) {
    opts.push(`<option value="auto">⚔️ Standard ${nationCode} ${roleInfo.suffix}</option>`);
  }
  sel.innerHTML = opts.join('');
}

function updateBattleSetupDoctrinePreview() {
  const box = document.getElementById('bsDoctrinePreview');
  if (!box) return;
  const blueCode = document.getElementById('bsBlueNationSelect')?.value || 'UKR';
  const redCode = document.getElementById('bsRedNationSelect')?.value || 'RUS';
  const blueUnitTxt = document.getElementById('bsBlueUnitSelect')?.selectedOptions?.[0]?.textContent || blueCode;
  const personaTxt = document.getElementById('bsEnemyPersonaSelect')?.selectedOptions?.[0]?.textContent || 'Standard Bot';
  const ratioTxt = document.getElementById('bsForceRatioSelect')?.selectedOptions?.[0]?.textContent || '3:1 Doctrinal Norm';
  const stratVal = document.getElementById('bsStrategySelect')?.value || 'flanking_hook';
  const stratTxt = document.getElementById('bsStrategySelect')?.selectedOptions?.[0]?.textContent || 'Flanking Hook + Fixing Distraction';

  const modeChip = document.getElementById('step1PlanModeChip');
  if (modeChip) {
    if (stratVal === 'from_scratch') {
      modeChip.className = 'origin-badge origin-FROM_SCRATCH';
      modeChip.textContent = '✏️ FROM-SCRATCH MODE';
    } else {
      modeChip.className = 'origin-badge origin-TEMPLATE';
      modeChip.textContent = '📐 TEMPLATE MODE';
    }
  }

  if (bsPosture === 0) {
    if (stratVal === 'sg_total_strait_campaign') {
      box.innerHTML =
        `🇸🇬⚔️ <b>TOTAL-MILITARY TWO-PHASE WAR (Tri-Service Joint Command — Army Divs + RSAF + RSN vs Two-Belt ${redCode}):</b> ` +
        `Starts <b>out of direct-fire range</b> inside deep assembly bases (zero T+0 shooting). ` +
        `<b>PHASE 1 (First Battle — Crossing the Straits):</b> Under 155mm Smoke (-72% ATGM fire), RSAF SEAD, Aster-30 IADS &amp; Kranji Leopard Overwatch, Engineers breach the mined/blown Woodlands Causeway while M3G/Terrex forces swim across the Western &amp; Eastern Johor Strait to smash Belt 1 shore bastions. ` +
        `<b>PHASE 2 (Northern Campaign):</b> Once bridgeheads are won, divisions break out North along the Central AH2 Spine while the <b>Western Coastal Hook + RSN Frigate</b> sweeps up Pontian–Benut / Melaka and hooks 90° East into <b>OBJ NORTHERN GATE</b> (${personaTxt}).`;
    } else if (stratVal === 'west_coastal_hook') {
      box.innerHTML =
        `🌊 <b>WESTERN COASTAL HOOK (${ratioTxt}):</b> You command <b>${blueUnitTxt}</b>. ` +
        `Your central Causeway/spine fixing force + smoke distracts the entrenched <b>${redCode}</b> main disposition while a littoral attack segment (+ offshore Naval support where available) sweeps up the <b>Western Coast</b> and hooks <b>90° East</b> into their exposed flank (<b>1.65× penetration</b> · ${personaTxt}).`;
    } else if (stratVal === 'twin_causeway_second_link') {
      box.innerHTML =
        `🌉 <b>TWIN STRAIT CROSSING (${ratioTxt}):</b> You command <b>${blueUnitTxt}</b>. ` +
        `Central Causeway SBF &amp; engineers breach and fix <b>${redCode}</b> forward while your <b>Tuas Second-Link Western Coastal Hook</b> &amp; Eastern FT3 flank guard envelop from the coast (<b>1.65× penetration</b> · ${personaTxt}).`;
    } else if (stratVal === 'east_coastal_hook') {
      box.innerHTML =
        `🧭 <b>EASTERN COASTAL / FT3 HOOK (${ratioTxt}):</b> You command <b>${blueUnitTxt}</b>. ` +
        `Central fixing force pins <b>${redCode}</b> forward while your eastern littoral segment drives up the <b>Eastern Coast / FT3</b> and hooks <b>90° West</b> into their flank (<b>1.65× penetration</b> · ${personaTxt}).`;
    } else {
      box.innerHTML =
        `⚔️ <b>OFFENSIVE PLAN (${ratioTxt}):</b> You command <b>${blueUnitTxt}</b> executing <b>${stratTxt}</b>. ` +
        `Your frontal fixing element + smoke distracts the entrenched <b>${redCode}</b> defenders (+35% cover &amp; minefield) while your main-effort hook swings wide for <b>1.65× side-armor penetration</b> (${personaTxt}).`;
    }
  } else {
    box.innerHTML =
      `🛡️ <b>DEFENSIVE PLAN (${ratioTxt}):</b> You hold <b>OBJ BASTION</b> with <b>${blueUnitTxt}</b> against an attacking <b>3× larger ${redCode} Task Force</b> (${personaTxt}). ` +
      `Spend Phase I digging <b>+35% entrenchments</b> &amp; interdicting the enemy approach march before their frontal fixing force + flanking hook arrive!`;
  }
  scheduleStep1BriefingPrewarm();
}

function scheduleStep1BriefingPrewarm() {
  if (prewarmTimerId) clearTimeout(prewarmTimerId);
  prewarmTimerId = setTimeout(() => {
    const blueCode = document.getElementById('bsBlueNationSelect')?.value || 'SGP';
    const strat = document.getElementById('bsStrategySelect')?.value || 'saf_dis_drone_coup_de_main';
    const isDefend = bsPosture === 1;
    const useSg = commandBriefingEngine.isSingaporeVoiceActive(blueCode);
    const segs = useSg
      ? buildSingaporeSafStorylineSegments({
          strat,
          isDefend,
          dlStr: 'H+18:00',
          narrative: '',
          objText: '',
          dlRisk: '',
        })
      : buildNeutralCampaignStorylineSegments({
          strat,
          isDefend,
          dlStr: 'H+18:00',
          narrative: '',
          objText: '',
          dlRisk: '',
        });
    if (segs && segs.length && segs[0].spokenText) {
      commandBriefingEngine.prewarmSegments(segs, blueCode, 'storyline', true);
    }
  }, 180);
}

function setWizardStep(stepNum) {
  wizCurrentStep = Math.max(1, Math.min(4, Number(stepNum) || 1));
  const paneIds = ['bsStep1Forces', 'bsStep2Storyline', 'bsStep3Plan', 'bsStep4Launch'];
  paneIds.forEach((pid, idx) => {
    const el = document.getElementById(pid);
    if (el) el.classList.toggle('active', idx + 1 === wizCurrentStep);
  });
  document.querySelectorAll('#wizStepperBar [data-wizstep]').forEach(btn => {
    const s = Number(btn.dataset.wizstep);
    btn.classList.toggle('active', s === wizCurrentStep);
    btn.classList.toggle('done', s < wizCurrentStep && s <= wizMaxUnlockedStep);
    btn.classList.toggle('locked', s > wizMaxUnlockedStep);
  });
  const modal = document.getElementById('battleSetupModal');
  if (modal) modal.scrollTop = 0;
  if (wizCurrentStep === 2 && modal && modal.style.display !== 'none') {
    startStorylineVideoBriefing();
  } else {
    commandBriefingEngine.stop();
    if (wizCurrentStep === 1 && modal && modal.style.display !== 'none') {
      scheduleStep1BriefingPrewarm();
    }
  }
  syncPlanStudioOnStepChange();
  updatePlayPauseButton();
}

function populateWizardStorylineAndPlanCards() {
  if (!currentReq?.scenario) return;
  const sc = currentReq.scenario;
  const sl = sc.storyline || {};
  const dlStr = sl.consolidation_deadline_sec > 0 ? formatDeadlineClock(sl.consolidation_deadline_sec) : 'H+00:30';

  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setTxt('wizOpCodename', sl.operation_codename || 'OP SPEARHEAD');
  setTxt('wizArchetypeBadge', sl.archetype_badge || '⏱️ PRE-CONSOLIDATION MISSION');
  setTxt('wizStorylineText', sl.storyline_narrative || sc.description || 'Forces staged for battle.');
  setTxt('wizPrimaryObjText', sl.primary_objective || sc.opord?.mission_statement || 'Seize primary objective.');
  setTxt('wizDeadlineClock', dlStr);
  setTxt('wizDeadlineConsequence', sl.deadline_consequence || 'Enemy consolidates fortifications and operational reserves after deadline.');

  const chipsEl = document.getElementById('wizWinChipsRow');
  if (chipsEl) {
    const chips = sl.win_criteria_chips?.length
      ? sl.win_criteria_chips
      : ['🎯 Seize Objective', `⏳ Beat ${dlStr}`, '🟦 Preserve ≥35% Force'];
    chipsEl.innerHTML = chips.map(c =>
      `<span class="class-pill" style="font-size:9.5px; padding:3px 7px; background:rgba(15,23,42,0.88); border-color:rgba(52,211,153,0.5); color:#a7f3d0;">${c}</span>`
    ).join('');
  }

  const parts = sl.plan_part_summaries || [];
  for (let i = 0; i < 5; i++) {
    if (parts[i]) setTxt(`wizPlanSum${i + 1}`, parts[i]);
  }

  const stratSel = document.getElementById('bsStrategySelect');
  const wizStratSel = document.getElementById('wizPlanStrategySelect');
  syncStep3RankedLibraryPlansSelect();
  if (stratSel && wizStratSel) {
    wizStratSel.value = stratSel.value;
  }
  updateStep3ExpectedWinBadge();

  // Sync Template vs. From-Scratch Mode Tabs, Custom Plan Name & Unit-by-Unit Plan Builder Table!
  const isScratch = (currentReq.plan?.plan_origin === 'FROM_SCRATCH') || (stratSel?.value === 'from_scratch');
  document.getElementById('btnModeTemplate')?.classList.toggle('active', !isScratch);
  document.getElementById('btnModeScratch')?.classList.toggle('active', isScratch);
  const tplCard = document.getElementById('wizTemplatePickerCard');
  if (tplCard) tplCard.style.opacity = isScratch ? '0.62' : '1';
  const planNameInp = document.getElementById('wizCustomPlanNameInput');
  if (planNameInp && (!planNameInp.dataset.userEdited || planNameInp.dataset.userEdited === '0')) {
    planNameInp.value = currentReq.plan?.coa_name || '';
  }
  syncWizardPlanOriginBadge();
  const builderDetails = document.getElementById('wizUnitOrderBuilderDetails');
  if (builderDetails && isScratch) {
    builderDetails.open = true;
  }
  renderWizardUnitPlanTable();

  const hasSmoke = (currentReq.plan?.sync_matrix || []).some(t => t.kind === 8);
  document.getElementById('wizBtnSmoke')?.classList.toggle('active', hasSmoke);
  document.getElementById('wizBtnNight')?.classList.toggle('active', !!sc.is_night_operations);
  document.getElementById('wizBtnEmcon')?.classList.toggle('active', !!currentReq.plan?.radar_emcon_silent);

  const blueCnt = (sc.units || []).filter(u => u.faction === 0 && !u.is_offmap_reinforcement).length;
  const redCnt = (sc.units || []).filter(u => u.faction === 1 && !u.is_offmap_reinforcement).length;
  setTxt('wizReadyOpTitle', `${sl.operation_codename || 'OPERATION'} — ${blueCnt} FRIENDLY vs ${redCnt} ENEMY FORMATIONS`);
  setTxt('wizReadyObjLine', sl.primary_objective || 'All 5 Battle Plan parts verified and staged.');
  setTxt('wizReadyDeadlineChip', `⏳ Critical Deadline: ${dlStr}`);
}

async function advanceWizardStep1ToStep2() {
  commandBriefingEngine.unlockAudioContextFromGesture();
  const btn = document.getElementById('btnWizToStep2');
  const origTxt = btn?.textContent;
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Generating Mission Storyline & Plan…';
  }
  try {
    await applyBattleSetupFromWizard(false, true, false);
    populateWizardStorylineAndPlanCards();
    wizMaxUnlockedStep = Math.max(wizMaxUnlockedStep, 2);
    setWizardStep(2);
    battleAudio.playUiPing(960);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = origTxt || '2️⃣ Next: Mission Storyline & Objective →';
    }
  }
}

function markStep1Dirty() {
  battlePlanApproved = false;
  wizMaxUnlockedStep = 1;
  document.querySelectorAll('#wizStepperBar [data-wizstep]').forEach(btn => {
    const s = Number(btn.dataset.wizstep);
    btn.classList.toggle('locked', s > 1);
    btn.classList.remove('done');
  });
  updatePlayPauseButton();
}

function isSafSignatureStrategy(strat) {
  return [
    'saf_dis_drone_coup_de_main',
    'saf_mrcv_maritime_hook',
    'saf_air_land_vertical_coup',
    'saf_killweb_riposte',
    'sg_total_strait_campaign',
    'saf_mersing_twin_envelopment',
    'saf_east_kota_tinggi_hook',
    'saf_commando_deep_decap',
    'saf_triple_axis_convergence',
    'saf_def_iads_strait_killzone',
    'saf_def_elastic_gedong_counterpunch',
    'saf_def_preemptive_riposte',
  ].includes(strat);
}

function initBattleSetupWizardUi() {
  const mainPreset = document.getElementById('presetSelect');
  const bsTheater = document.getElementById('bsTheaterSelect');
  if (mainPreset && bsTheater) {
    bsTheater.innerHTML = mainPreset.innerHTML;
    bsTheater.value = mainPreset.value || 'singapore-johor';
  }

  const bsBlueNat = document.getElementById('bsBlueNationSelect');
  const bsRedNat = document.getElementById('bsRedNationSelect');
  if (bsBlueNat) bsBlueNat.innerHTML = buildGroupedNationOptionsHtml('SGP');
  if (bsRedNat) bsRedNat.innerHTML = buildGroupedNationOptionsHtml('MYS');

  const refreshUnitPickers = () => {
    populateRoleMatchedUnitSelect('bsBlueUnitSelect', bsBlueNat?.value || 'SGP', bsCommandRole, false);
    populateRoleMatchedUnitSelect('bsRedUnitSelect', bsRedNat?.value || 'MYS', bsCommandRole, true);
    updateBattleSetupDoctrinePreview();
  };

  bsTheater?.addEventListener('change', () => {
    markStep1Dirty();
    const pair = THEATER_DEFAULT_NATIONS[bsTheater.value];
    if (pair && bsBlueNat && bsRedNat) {
      bsBlueNat.value = pair[0];
      bsRedNat.value = pair[1];
    }
    const sSel = document.getElementById('bsStrategySelect');
    if (sSel && bsPosture === 0) {
      if (bsTheater.value === 'jb-sentral-street' || bsTheater.value === 'sg-marina-street') {
        sSel.value = 'saf_dis_drone_coup_de_main';
        bsCommandRole = 1;
        document.querySelectorAll('[data-bsrole]').forEach(b => b.classList.toggle('active', Number(b.dataset.bsrole) === bsCommandRole));
      } else if (bsTheater.value === 'singapore-johor' || bsTheater.value === 'peninsular-malaysia' || bsTheater.value === 'woodlands-tactical') {
        sSel.value = 'saf_dis_drone_coup_de_main';
        bsCommandRole = 3;
        document.querySelectorAll('[data-bsrole]').forEach(b => b.classList.toggle('active', Number(b.dataset.bsrole) === bsCommandRole));
      } else if (bsTheater.value === 'tuas-tactical') {
        sSel.value = 'saf_mrcv_maritime_hook';
        bsCommandRole = 3;
        document.querySelectorAll('[data-bsrole]').forEach(b => b.classList.toggle('active', Number(b.dataset.bsrole) === bsCommandRole));
      } else {
        sSel.value = 'flanking_hook';
      }
    }
    refreshUnitPickers();
  });

  bsBlueNat?.addEventListener('change', () => {
    markStep1Dirty();
    const sSel = document.getElementById('bsStrategySelect');
    if (sSel && bsPosture === 0 && bsBlueNat.value === 'SGP' && bsRedNat?.value === 'MYS') {
      sSel.value = 'saf_dis_drone_coup_de_main';
    }
    refreshUnitPickers();
  });
  bsRedNat?.addEventListener('change', () => { markStep1Dirty(); refreshUnitPickers(); });
  document.getElementById('bsBlueUnitSelect')?.addEventListener('change', () => { markStep1Dirty(); updateBattleSetupDoctrinePreview(); });
  document.getElementById('bsRedUnitSelect')?.addEventListener('change', () => { markStep1Dirty(); updateBattleSetupDoctrinePreview(); });
  document.getElementById('bsEnemyPersonaSelect')?.addEventListener('change', () => { markStep1Dirty(); updateBattleSetupDoctrinePreview(); });
  document.getElementById('bsForceRatioSelect')?.addEventListener('change', () => { markStep1Dirty(); updateBattleSetupDoctrinePreview(); });
  document.getElementById('bsStrategySelect')?.addEventListener('change', (e) => {
    if (isSafSignatureStrategy(e.target.value) && bsCommandRole < 2) {
      bsCommandRole = 3;
      document.querySelectorAll('[data-bsrole]').forEach(b => b.classList.toggle('active', Number(b.dataset.bsrole) === bsCommandRole));
      refreshUnitPickers();
    } else {
      updateBattleSetupDoctrinePreview();
    }
  });

  document.querySelectorAll('[data-bsposture]').forEach(btn => {
    btn.addEventListener('click', () => {
      markStep1Dirty();
      bsPosture = Number(btn.dataset.bsposture);
      document.querySelectorAll('[data-bsposture]').forEach(b => b.classList.toggle('on', b === btn));
      const pSel = document.getElementById('bsEnemyPersonaSelect');
      if (pSel) pSel.value = bsPosture === 1 ? '3' : '4';
      const sSel = document.getElementById('bsStrategySelect');
      if (sSel) {
        sSel.value = bsPosture === 1
          ? 'killzone_ambush'
          : (bsBlueNat?.value === 'SGP' && bsRedNat?.value === 'MYS' ? 'saf_dis_drone_coup_de_main' : 'flanking_hook');
      }
      updateBattleSetupDoctrinePreview();
    });
  });

  document.querySelectorAll('[data-bsrole]').forEach(btn => {
    btn.addEventListener('click', () => {
      markStep1Dirty();
      userExplicitlyPickedRole = true;
      bsCommandRole = Number(btn.dataset.bsrole);
      document.querySelectorAll('[data-bsrole]').forEach(b => b.classList.toggle('active', Number(b.dataset.bsrole) === bsCommandRole));
      refreshUnitPickers();
      syncStudioModeFromCommandRole();
    });
  });

  // 4-Step Stepper Navigation & Strict Sequence Handlers
  document.querySelectorAll('#wizStepperBar [data-wizstep]').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetStep = Number(btn.dataset.wizstep);
      if (targetStep <= wizMaxUnlockedStep) {
        setWizardStep(targetStep);
        battleAudio.playUiPing(880);
      }
    });
  });

  document.getElementById('btnWizToStep2')?.addEventListener('click', advanceWizardStep1ToStep2);
  document.getElementById('btnWizBackTo1')?.addEventListener('click', () => setWizardStep(1));
  document.getElementById('btnWizToStep3')?.addEventListener('click', () => {
    populateWizardStorylineAndPlanCards();
    wizMaxUnlockedStep = Math.max(wizMaxUnlockedStep, 3);
    setWizardStep(3);
    battleAudio.playUiPing(980);
  });
  document.getElementById('btnWizBackTo2')?.addEventListener('click', () => setWizardStep(2));

  // Step 3 Interactive Battle Plan Builder: Template vs. From Scratch + Per-Unit Assignment Table
  document.getElementById('btnModeTemplate')?.addEventListener('click', async () => {
    const sSel = document.getElementById('bsStrategySelect');
    const bsBlue = document.getElementById('bsBlueNationSelect')?.value || 'SGP';
    const bsRed = document.getElementById('bsRedNationSelect')?.value || 'MYS';
    if (sSel && sSel.value === 'from_scratch') {
      sSel.value = bsPosture === 1
        ? 'killzone_ambush'
        : (bsBlue === 'SGP' && bsRed === 'MYS' ? 'saf_dis_drone_coup_de_main' : 'flanking_hook');
    }
    const nameInp = document.getElementById('wizCustomPlanNameInput');
    if (nameInp) nameInp.dataset.userEdited = '0';
    await applyBattleSetupFromWizard(false, true, false);
    populateWizardStorylineAndPlanCards();
    battleAudio.playUiPing(960);
  });

  document.getElementById('btnModeScratch')?.addEventListener('click', async () => {
    const sSel = document.getElementById('bsStrategySelect');
    if (sSel) sSel.value = 'from_scratch';
    const nameInp = document.getElementById('wizCustomPlanNameInput');
    if (nameInp && (!nameInp.dataset.userEdited || nameInp.dataset.userEdited === '0')) {
      const bCode = document.getElementById('bsBlueNationSelect')?.value || 'SGP';
      nameInp.value = `${bCode} Custom Battle Plan — ${currentReq?.scenario?.storyline?.operation_codename || 'Op Spearhead'}`;
    }
    await applyBattleSetupFromWizard(false, true, false);
    populateWizardStorylineAndPlanCards();
    battleAudio.playUiPing(1020);
  });

  document.getElementById('wizCustomPlanNameInput')?.addEventListener('input', (e) => {
    e.target.dataset.userEdited = '1';
    if (currentReq?.plan) {
      currentReq.plan.coa_name = e.target.value.trim() || currentReq.plan.coa_name;
      if (currentReq.plan.plan_origin === 'TEMPLATE') {
        currentReq.plan.plan_origin = 'MODIFIED_TEMPLATE';
      }
      syncWizardPlanOriginBadge();
    }
  });

  document.getElementById('wizPlanStrategySelect')?.addEventListener('change', async (e) => {
    currentDraftPlanId = null;
    const sSel = document.getElementById('bsStrategySelect');
    if (sSel) sSel.value = e.target.value;
    const nameInp = document.getElementById('wizCustomPlanNameInput');
    if (nameInp) nameInp.dataset.userEdited = '0';
    if (isSafSignatureStrategy(e.target.value) && bsCommandRole < 2) {
      bsCommandRole = 3;
      document.querySelectorAll('[data-bsrole]').forEach(b => b.classList.toggle('active', Number(b.dataset.bsrole) === bsCommandRole));
      refreshUnitPickers();
    }
    await applyBattleSetupFromWizard(false, true, false);
    populateWizardStorylineAndPlanCards();
    battleAudio.playUiPing(960);
  });

  document.getElementById('wizBtnSmoke')?.addEventListener('click', async (e) => {
    e.currentTarget.classList.toggle('active');
    if (e.currentTarget.classList.contains('active') && currentReq) {
      await submitLiveOrder({
        order_kind: 'SMOKE_SCREEN',
        target_x_m: Math.round(currentReq.scenario.objective_x_m * 0.72),
        target_y_m: Math.round(currentReq.scenario.objective_y_m * 0.72),
      });
    }
    battleAudio.playUiPing(920);
  });
  document.getElementById('wizBtnNight')?.addEventListener('click', async (e) => {
    e.currentTarget.classList.toggle('active');
    await submitLiveOrder({ order_kind: 'TOGGLE_POSTURE', posture_key: 'night' });
    battleAudio.playUiPing(920);
  });
  document.getElementById('wizBtnEmcon')?.addEventListener('click', async (e) => {
    e.currentTarget.classList.toggle('active');
    await submitLiveOrder({ order_kind: 'TOGGLE_POSTURE', posture_key: 'emcon' });
    battleAudio.playUiPing(920);
  });

  // v11.0 Convenience Draft Battle Plan Save / Load / Delete (Strictly separate from Active Wars!)
  async function refreshDraftPlansDrawerList() {
    const listEl = document.getElementById('wizDraftPlansList');
    if (!listEl) return;
    try {
      const resp = await fetch('/v1/battle-plans/drafts');
      if (!resp.ok) {
        listEl.innerHTML = '<div style="color:#fca5a5;">Could not load saved drafts.</div>';
        return;
      }
      const drafts = await resp.json();
      if (!Array.isArray(drafts) || drafts.length === 0) {
        listEl.innerHTML = '<div style="color:#94a3b8; padding:4px 2px;">No saved Draft Battle Plans yet. Click <b>💾 Save Draft</b> above to save your work-in-progress plan without starting a war.</div>';
        return;
      }
      listEl.innerHTML = drafts.map(d => {
        const ts = d.updated_at_unix ? new Date(d.updated_at_unix * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
        const isCur = currentDraftPlanId === d.draft_id;
        return `<div style="display:flex; justify-content:space-between; align-items:center; gap:6px; background:rgba(30,41,59,0.88); border:1px solid ${isCur ? '#38bdf8' : 'rgba(148,163,184,0.28)'}; border-radius:6px; padding:5px 8px;">
          <div style="min-width:0; flex:1;">
            <div style="font-weight:800; color:#f8fafc; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">#${d.draft_id} · ${d.draft_name}</div>
            <div style="font-size:9px; color:#94a3b8;">${d.blue_nation_code} vs ${d.red_nation_code} · ${d.scenario_title} · ${d.plan_origin}${ts ? ` · ${ts}` : ''}</div>
          </div>
          <div style="display:flex; gap:4px; flex-shrink:0;">
            <button type="button" class="btn-load-draft-item btn-primary" data-did="${d.draft_id}" style="padding:3px 8px; font-size:9.5px; font-weight:800;">📂 Load</button>
            <button type="button" class="btn-del-draft-item" data-did="${d.draft_id}" style="padding:3px 6px; font-size:9.5px; color:#fca5a5; border-color:rgba(248,113,113,0.4);">✕</button>
          </div>
        </div>`;
      }).join('');

      listEl.querySelectorAll('.btn-load-draft-item').forEach(btn => {
        btn.addEventListener('click', async () => {
          const did = Number(btn.dataset.did);
          if (!did) return;
          const r = await fetch(`/v1/battle-plans/drafts/${did}`);
          if (!r.ok) return;
          const rec = await r.json();
          if (rec?.draft_request) {
            currentDraftPlanId = rec.summary?.draft_id || did;
            await loadMonteCarloRequestObject(rec.draft_request);
            const nameInp = document.getElementById('wizCustomPlanNameInput');
            if (nameInp) {
              nameInp.value = rec.summary?.draft_name || 'Custom Battle Plan';
              nameInp.dataset.userEdited = '1';
            }
            const coaInp = document.getElementById('plannerCoaNameInput');
            if (coaInp) {
              coaInp.value = rec.draft_request.plan?.coa_name || rec.summary?.coa_name || `COA ${plannerActiveCoaSlot} — Custom Execution`;
            }
            plannerCoaSlotsMemory[plannerActiveCoaSlot] = {
              draftId: currentDraftPlanId,
              coaName: coaInp ? coaInp.value : '',
              reqSnapshot: JSON.parse(JSON.stringify(rec.draft_request)),
            };
            populateWizardStorylineAndPlanCards();
            renderWizardUnitPlanTable();
            syncLiveWarGameChrome();
            await refreshDraftPlansDrawerList();
            await refreshSavedDraftPlansCache();
            battleAudio.playUiPing(1020);
            setBanner(`📂 Loaded "${rec.summary?.draft_name || ''}" → "${rec.draft_request.plan?.coa_name || ''}" (#${currentDraftPlanId})`);
            setTimeout(() => setBanner(''), 4400);
          }
        });
      });

      listEl.querySelectorAll('.btn-del-draft-item').forEach(btn => {
        btn.addEventListener('click', async () => {
          const did = Number(btn.dataset.did);
          if (!did) return;
          await fetch(`/v1/battle-plans/drafts/${did}`, { method: 'DELETE' });
          if (currentDraftPlanId === did) {
            currentDraftPlanId = null;
            syncLiveWarGameChrome();
          }
          battleAudio.playUiPing(640);
          await refreshDraftPlansDrawerList();
          await refreshSavedDraftPlansCache();
        });
      });
    } catch (_) {}
  }

  document.getElementById('btnWizSaveDraftPlan')?.addEventListener('click', async () => {
    if (!currentReq) return;
    const themeName = document.getElementById('wizCustomPlanNameInput')?.value?.trim() || 'Custom Thematic Battle Plan';
    const coaExecName = document.getElementById('plannerCoaNameInput')?.value?.trim() || `COA ${plannerActiveCoaSlot} — Custom Execution`;
    if (currentReq.plan) currentReq.plan.coa_name = coaExecName;
    const commanderName = (
      document.getElementById('bsCommanderNameInput')?.value ||
      document.getElementById('mpCallsignInput')?.value ||
      'Commander'
    ).trim();
    const blueCode = document.getElementById('bsBlueNationSelect')?.value || 'SGP';
    const redCode = document.getElementById('bsRedNationSelect')?.value || 'MYS';
    const theaterId = document.getElementById('bsTheaterSelect')?.value || currentReq.scenario?.scenario_id || 'singapore-johor';
    const slotMem = plannerCoaSlotsMemory[plannerActiveCoaSlot];
    const slotDraftId = slotMem?.draftId || currentDraftPlanId || null;
    const metaNotes = JSON.stringify({
      theater_preset_id: theaterId,
      posture: bsPosture,
      red_unit: document.getElementById('bsRedUnitSelect')?.value || 'auto',
      coa_slot: plannerActiveCoaSlot,
      role: bsCommandRole,
    });
    const resp = await fetch('/v1/battle-plans/drafts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        draft_id: slotDraftId,
        draft_name: themeName,
        commander_name: commanderName,
        theater_id: theaterId,
        blue_nation_code: blueCode,
        red_nation_code: redCode,
        notes: metaNotes,
        draft_request: currentReq,
      }),
    });
    if (resp.ok) {
      const saved = await resp.json();
      currentDraftPlanId = saved.draft_id;
      plannerCoaSlotsMemory[plannerActiveCoaSlot] = {
        draftId: saved.draft_id,
        coaName: coaExecName,
        reqSnapshot: JSON.parse(JSON.stringify(currentReq)),
      };
      syncLiveWarGameChrome();
      await refreshSavedDraftPlansCache();
      const drawer = document.getElementById('wizDraftPlansDrawer');
      if (drawer && drawer.style.display !== 'none') {
        await refreshDraftPlansDrawerList();
      }
      battleAudio.playUiPing(1040);
      setBanner(`💾 Saved Battle Plan "${saved.draft_name}" → "${coaExecName}" (#${saved.draft_id}) — Now selectable in Single & Multi Player!`);
      setTimeout(() => setBanner(''), 4400);
    }
  });

  document.getElementById('btnWizLoadDraftPlan')?.addEventListener('click', async () => {
    const drawer = document.getElementById('wizDraftPlansDrawer');
    if (!drawer) return;
    const opening = drawer.style.display === 'none';
    drawer.style.display = opening ? 'block' : 'none';
    battleAudio.playUiPing(920);
    if (opening) {
      await refreshDraftPlansDrawerList();
    }
  });

  document.getElementById('btnCloseDraftPlansDrawer')?.addEventListener('click', () => {
    const drawer = document.getElementById('wizDraftPlansDrawer');
    if (drawer) drawer.style.display = 'none';
  });

  // Temporary 3D Map Fine-Tuning Mode inside Step 3
  document.getElementById('btnWizPlotOnMap')?.addEventListener('click', () => {
    document.getElementById('battleSetupModal').style.display = 'none';
    const bar = document.getElementById('mapPlanStepBar');
    if (bar) bar.style.display = 'flex';
    battleAudio.playUiPing(940);
  });
  document.getElementById('btnMapBarBackPlan')?.addEventListener('click', () => {
    const bar = document.getElementById('mapPlanStepBar');
    if (bar) bar.style.display = 'none';
    openBattleSetupModal(3, false);
  });

  const finalizeStep3ToStep4 = async () => {
    pendingStep3UnitTargetPick = null;
    const bar = document.getElementById('mapPlanStepBar');
    if (bar) bar.style.display = 'none';
    const customName = document.getElementById('wizCustomPlanNameInput')?.value?.trim();
    if (currentReq?.plan && customName) {
      currentReq.plan.coa_name = customName;
    }
    const isScratchPlan = currentReq?.plan?.plan_origin === 'FROM_SCRATCH';
    if (currentReq && currentReq.scenario.echelon !== 2 && !isScratchPlan) {
      const aiMode = document.getElementById('wizOptAiStaff')?.value || 'ranked';
      const autoSup = (document.getElementById('wizOptSupply')?.value || 'auto') === 'auto';
      const cfg = {
        auto_fires_and_smoke: aiMode === 'gamer' || aiMode === 'ranked',
        auto_breach_and_traffic: aiMode === 'gamer' || aiMode === 'ranked',
        auto_recon_and_air_defense: aiMode === 'gamer' || aiMode === 'ranked',
        auto_logistics_and_rally: aiMode === 'gamer' || autoSup,
        auto_reserve_and_contingencies: aiMode === 'gamer',
      };
      await applyStaffAutomationConfig(cfg);
    } else if (currentReq && isScratchPlan) {
      await createOrStageLiveGame(currentReq);
    }
    if (document.getElementById('wizOptRecce')?.value === 'drone_surge' && currentReq) {
      await submitLiveOrder({
        order_kind: 'FORWARD_RECCE',
        target_x_m: Math.round(currentReq.scenario.objective_x_m),
        target_y_m: Math.round(currentReq.scenario.objective_y_m),
      });
    }
    populateWizardStorylineAndPlanCards();
    battlePlanApproved = true;
    wizMaxUnlockedStep = 4;
    document.getElementById('battleSetupModal').style.display = 'block';
    setWizardStep(4);
    battleAudio.playUiPing(1060);
  };

  document.getElementById('btnWizToStep4')?.addEventListener('click', finalizeStep3ToStep4);
  document.getElementById('btnMapBarToLaunch')?.addEventListener('click', finalizeStep3ToStep4);
  document.getElementById('btnWizBackTo3')?.addEventListener('click', () => setWizardStep(3));

  // Step 4: Final Authoritative FILE BATTLE PLAN & START WAR Button (/v1/battles/file-plan)
  document.getElementById('btnWizLaunchBattle')?.addEventListener('click', async () => {
    commandBriefingEngine.unlockAudioContextFromGesture();
    if (appActiveMode === 'simulation') {
      document.getElementById('battleSetupModal').style.display = 'none';
      const bar = document.getElementById('mapPlanStepBar');
      if (bar) bar.style.display = 'none';
      document.body.classList.add('sim-mode-active');
      syncSimPostureButtonsFromReq();
      await runPlanSimulationMatrix();
      return;
    }
    if (appActiveMode === 'planner') {
      appActiveMode = 'singleplayer';
      syncAppModeTopBadge();
    }
    battlePlanApproved = true;
    const rawSpd = document.getElementById('wizLaunchSpeedSelect')?.value || 'match';
    if (rawSpd === 'match') {
      speedModeMatch = true;
      playbackSpeed = computeMatchTempoSpeed(currentReq);
    } else {
      speedModeMatch = false;
      playbackSpeed = Math.max(1, Math.min(120, Number(rawSpd) || 1));
    }
    syncSpeedControlsUi();
    document.getElementById('battleSetupModal').style.display = 'none';
    closePlanStudioOverlays();
    const bar = document.getElementById('mapPlanStepBar');
    if (bar) bar.style.display = 'none';
    const filed = await fileBattlePlanAndStartWar(currentReq);
    if (!filed) return;
    battleAudio.playUiPing(1120);
    const codename = currentReq?.scenario?.storyline?.operation_codename || 'OPERATION';
    const dl = currentReq?.scenario?.storyline?.consolidation_deadline_sec
      ? formatDeadlineClock(currentReq.scenario.storyline.consolidation_deadline_sec)
      : 'H-Hour';
    const spdDesc = playbackSpeed === 1 ? '1× True Real-Time' : (speedModeMatch ? `Match Tempo ${playbackSpeed}×` : `${playbackSpeed}× Real-Time`);
    setBanner(`🚀 BATTLE PLAN FILED — ${codename} WAR DECLARED & RUNNING (${spdDesc}) · Beat ${dl}!`);
    setTimeout(() => setBanner(''), 5500);
    setStage(3);
  });

  // 🧰 Command Tools & Encyclopedias 3x4 Spatial Touch-Card Drawer
  const arsenalModalEl = document.getElementById('arsenalToolsModal');
  const closeArsenalToolsDrawer = () => {
    if (arsenalModalEl) arsenalModalEl.style.display = 'none';
    syncNativeOpenXrViewFlagsNow(true);
  };
  document.getElementById('btnOpenArsenalTools')?.addEventListener('click', () => {
    if (!arsenalModalEl) return;
    const isOpen = arsenalModalEl.style.display === 'block';
    arsenalModalEl.style.display = isOpen ? 'none' : 'block';
    battleAudio.playUiPing(isOpen ? 760 : 980);
    syncNativeOpenXrViewFlagsNow(true);
  });
  document.getElementById('btnCloseArsenalTools')?.addEventListener('click', () => {
    closeArsenalToolsDrawer();
    battleAudio.playUiPing(760);
  });
  arsenalModalEl?.querySelectorAll('[data-close-arsenal="1"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (arsenalModalEl) arsenalModalEl.style.display = 'none';
      requestAnimationFrame(() => syncNativeOpenXrViewFlagsNow(true));
    });
  });
  arsenalModalEl?.querySelectorAll('[data-proxy-click]').forEach((card) => {
    card.addEventListener('click', (ev) => {
      const targetId = card.getAttribute('data-proxy-click');
      if (!targetId) return;
      const inner = document.getElementById(targetId);
      if (inner && ev.target !== inner && !inner.contains(ev.target)) {
        inner.click();
      }
    });
  });
  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && arsenalModalEl && arsenalModalEl.style.display === 'block') {
      closeArsenalToolsDrawer();
    }
  });

  // Clicking New Battle or Plans Library opens Step 1; clicking Storyline pills opens Step 2!
  document.getElementById('btnTopDemoBattles')?.addEventListener('click', () => {
    setStep1LibraryTabMode('library');
    openBattleSetupModal(1, true);
  });
  document.getElementById('btnOpenBattleSetup')?.addEventListener('click', () => {
    if (appActiveMode !== 'singleplayer') {
      enterAppMode('singleplayer');
      return;
    }
    openBattleSetupModal(1, true);
  });
  document.getElementById('btnTopBattlePlanner')?.addEventListener('click', () => {
    enterAppMode('planner', { preservePlan: true });
  });
  document.getElementById('btnOpenPlansLibrary')?.addEventListener('click', () => {
    setStep1LibraryTabMode('library');
    if (appActiveMode === 'simulation' || appActiveMode === 'trainer') {
      enterAppMode('planner', { preservePlan: true, startAtStep: 1 });
      return;
    }
    openBattleSetupModal(1, appActiveMode !== 'planner');
    battleAudio.playUiPing(990);
  });
  document.getElementById('btnStep1TabLibrary')?.addEventListener('click', () => {
    setStep1LibraryTabMode('library');
    syncWizardControlsFromLibrarySelection();
    battleAudio.playUiPing(920);
  });
  document.getElementById('btnStep1TabCustom')?.addEventListener('click', () => {
    setStep1LibraryTabMode('custom');
    battleAudio.playUiPing(880);
  });
  document.getElementById('btnCustomQuickScratch')?.addEventListener('click', () => {
    const sSel = document.getElementById('bsStrategySelect');
    if (sSel) sSel.value = 'from_scratch';
    markStep1Dirty();
    updateBattleSetupDoctrinePreview();
    battleAudio.playUiPing(1000);
  });
  const openStorylineView = () => {
    if (appActiveMode === 'singleplayer' || appActiveMode === 'multiplayer') {
      document.body.classList.remove('collapse-left-panel');
      syncCinemaButtonUi();
      setStage(1);
      battleAudio.playUiPing(910);
      return;
    }
    populateWizardStorylineAndPlanCards();
    wizMaxUnlockedStep = Math.max(wizMaxUnlockedStep, 2);
    openBattleSetupModal(2, false);
  };
  document.getElementById('topStorylinePill')?.addEventListener('click', openStorylineView);
  document.getElementById('deadlineHudChip')?.addEventListener('click', openStorylineView);
  document.getElementById('leftMissionObjectiveCard')?.addEventListener('click', openStorylineView);

  document.getElementById('btnCloseBattleSetup')?.addEventListener('click', () => {
    commandBriefingEngine.stop();
    document.getElementById('battleSetupModal').style.display = 'none';
    closePlanStudioOverlays();
  });
  document.getElementById('btnApplyBattleSetup')?.addEventListener('click', () => {
    applyBattleSetupFromWizard(false, false, false);
  });
  document.getElementById('btnApplyBattleSetupGamer')?.addEventListener('click', () => {
    applyBattleSetupFromWizard(true, false, false);
  });
  document.getElementById('btnApplyAndStartLive')?.addEventListener('click', () => {
    applyBattleSetupFromWizard(false, false, true);
  });

  const DEMO_SHOWCASE_PRESETS = {
    create_from_scratch: {
      theater: 'singapore-johor',
      posture: 0,
      role: 2,
      blue: 'SGP',
      red: 'MYS',
      persona: 4,
      ratio: 'doctrinal_3_to_1',
      strategy: 'from_scratch',
      banner: '✏️ CREATE FROM SCRATCH: Blank OPORD Staged in Assembly Area — Build Your Own Custom Battle Plan!',
    },
    saf_dis_aegis: {
      theater: 'singapore-johor',
      posture: 0,
      role: 3,
      blue: 'SGP',
      red: 'MYS',
      persona: 4,
      ratio: 'doctrinal_3_to_1',
      strategy: 'saf_dis_drone_coup_de_main',
      banner: '🤖🇸🇬 OP LION AEGIS 2040: 4th-Service DIS Cyber-EW + MUM-T Drone Wall + Urban-JB Dual-Flank Bypass',
    },
    saf_mrcv_hook: {
      theater: 'singapore-johor',
      posture: 0,
      role: 3,
      blue: 'SGP',
      red: 'MYS',
      persona: 4,
      ratio: 'doctrinal_3_to_1',
      strategy: 'saf_mrcv_maritime_hook',
      banner: '🚢🛸 OP TRIDENT HORIZON: RSN MRCV Unmanned Mothership & Malacca Strait 3-Brigade Amphibious Left Hook',
    },
    saf_vertical_coup: {
      theater: 'singapore-johor',
      posture: 0,
      role: 3,
      blue: 'SGP',
      red: 'MYS',
      persona: 4,
      ratio: 'doctrinal_3_to_1',
      strategy: 'saf_air_land_vertical_coup',
      banner: '🚁⚡ OP SKY TALON: RSAF F-35B SEAD + CH-47F Chinook / Apache Heliborne Senai-Kulai Choke Seizure',
    },
    saf_killweb_riposte: {
      theater: 'singapore-johor',
      posture: 0,
      role: 3,
      blue: 'SGP',
      red: 'MYS',
      persona: 4,
      ratio: 'doctrinal_3_to_1',
      strategy: 'saf_killweb_riposte',
      banner: '🎯🛡️ OP IRON PORCUPINE: Zero-Loss Dual-Dome Standoff Kill-Web Shaping → Timed Armored Riposte',
    },
    total_war_sg_my: {
      theater: 'singapore-johor',
      posture: 0,
      role: 3,
      blue: 'SGP',
      red: 'MYS',
      persona: 4,
      ratio: 'doctrinal_3_to_1',
      strategy: 'sg_total_strait_campaign',
      banner: '🇸🇬🇲🇾 OP LION RAMPART: Phase 1 Johor Strait Crossing → Phase 2 Northern Drive & West Coast Hook',
    },
    total_war_peninsula: {
      theater: 'peninsular-malaysia',
      posture: 0,
      role: 3,
      blue: 'SGP',
      red: 'MYS',
      persona: 4,
      ratio: 'doctrinal_3_to_1',
      strategy: 'saf_mrcv_maritime_hook',
      banner: '🇸🇬🇲🇾 OP TRIDENT PENINSULA: RSN MRCV Malacca Sea-Base → Melaka, Port Dickson & Seremban Gateway',
    },
    west_hook_johor: {
      theater: 'singapore-johor',
      posture: 0,
      role: 2, // 9-Unit SAF Brigade/JTF vs 3-Unit MAF Defense (3:1 + RSN Formidable Frigate)
      blue: 'SGP',
      red: 'MYS',
      persona: 4,
      ratio: 'doctrinal_3_to_1',
      strategy: 'west_coastal_hook',
      banner: '🇸🇬🇲🇾 DEMO: 3:1 SAF Western Coastal Hook (Tuas → Pontian–Benut → 90° East Flank)',
    },
    twin_link_strait: {
      theater: 'singapore-johor',
      posture: 0,
      role: 2, // 9-Unit SAF Division TF vs 3-Unit MAF Defense (Causeway Fix + 2nd-Link West Hook + East FT3)
      blue: 'SGP',
      red: 'MYS',
      persona: 4,
      ratio: 'doctrinal_3_to_1',
      strategy: 'twin_causeway_second_link',
      banner: '🇸🇬🇲🇾 DEMO: 3:1 Twin Crossing — Causeway Fix + Second-Link West Hook + FT3 Screen',
    },
    west_hook_peninsula: {
      theater: 'peninsular-malaysia',
      posture: 0,
      role: 3, // 9-Unit SAF Joint Task Force vs 3-Unit MAF Corps (Malacca Strait West Coast Hook)
      blue: 'SGP',
      red: 'MYS',
      persona: 4,
      ratio: 'doctrinal_3_to_1',
      strategy: 'west_coastal_hook',
      banner: '🇸🇬🇲🇾 DEMO: 3:1 Malacca Strait West Coast Hook (Melaka → Port Dickson → Seremban Flank)',
    },
    east_hook_johor: {
      theater: 'singapore-johor',
      posture: 0,
      role: 1, // 7-Unit SAF TF vs 3-Unit MAF Sector (Changi/Tekong -> Kota Tinggi FT3 Hook)
      blue: 'SGP',
      red: 'MYS',
      persona: 4,
      ratio: 'doctrinal_3_to_1',
      strategy: 'east_coastal_hook',
      banner: '🇸🇬🇲🇾 DEMO: 3:1 Eastern Coastal / FT3 Hook (Causeway Fix + Kota Tinggi Flank)',
    },
    hook_donbas: {
      theater: 'ukraine-donbas',
      posture: 0,
      role: 1, // Company Task Force (7 Blue vs 3 Red ~3:1)
      blue: 'UKR',
      red: 'RUS',
      persona: 4,
      ratio: 'doctrinal_3_to_1',
      strategy: 'flanking_hook',
      banner: '🎬 DEMO: 3:1 Flanking Hook & Frontal Fixing Feint (Donbas Steppe)',
    },
    pincer_suwalki: {
      theater: 'europe-suwalki-gap',
      posture: 0,
      role: 2, // Brigade TF (9 Blue vs 3 Red = exact 3:1)
      blue: 'POL',
      red: 'RUS',
      persona: 4,
      ratio: 'doctrinal_3_to_1',
      strategy: 'double_pincer',
      banner: '🎬 DEMO: 3:1 NATO Double Pincer Envelopment (Suwałki Gap)',
    },
    breach_woodlands: {
      theater: 'woodlands-tactical',
      posture: 0,
      role: 1, // Company TF (7 SGP vs 3 MYS)
      blue: 'SGP',
      red: 'MYS',
      persona: 4,
      ratio: 'doctrinal_3_to_1',
      strategy: 'breach_breakthrough',
      banner: '🇸🇬🇲🇾 DEMO: 3:1 Woodlands Causeway Smoke, Sapper Breach & Breakthrough',
    },
    defend_sg_strait: {
      theater: 'singapore-johor',
      posture: 1,
      role: 2, // 3 SAF Defenders vs 9 Attacking MAF Formations (1:3 Cross-Strait Defense vs West Coastal Hook)
      blue: 'SGP',
      red: 'MYS',
      persona: 3,
      ratio: 'doctrinal_3_to_1',
      strategy: 'west_coastal_hook',
      banner: '🇸🇬🇲🇾 DEMO: 1:3 Singapore Strait Defense vs 3:1 Coastal + Causeway Offensive',
    },
    defend_fulda: {
      theater: 'europe-central-fulda-gap',
      posture: 1,
      role: 2,
      blue: 'DEU',
      red: 'RUS',
      persona: 1,
      ratio: 'doctrinal_3_to_1',
      strategy: 'killzone_ambush',
      banner: '🎬 DEMO: 1:3 Outnumbered Kill-Zone Defense vs 3:1 Enemy Assault',
    },
  };

  document.querySelectorAll('[data-demopreset]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const cfg = DEMO_SHOWCASE_PRESETS[btn.dataset.demopreset];
      if (!cfg) return;
      document.querySelectorAll('[data-demopreset]').forEach(b => b.classList.toggle('on', b === btn));
      markStep1Dirty();
      bsPosture = cfg.posture;
      bsCommandRole = cfg.role;
      document.querySelectorAll('[data-bsposture]').forEach(b => b.classList.toggle('on', Number(b.dataset.bsposture) === bsPosture));
      document.querySelectorAll('[data-bsrole]').forEach(b => b.classList.toggle('active', Number(b.dataset.bsrole) === bsCommandRole));
      if (bsTheater) bsTheater.value = cfg.theater;
      if (bsBlueNat) bsBlueNat.value = cfg.blue;
      if (bsRedNat) bsRedNat.value = cfg.red;
      refreshUnitPickers();
      const pSel = document.getElementById('bsEnemyPersonaSelect');
      if (pSel) pSel.value = String(cfg.persona);
      const rSel = document.getElementById('bsForceRatioSelect');
      if (rSel) rSel.value = cfg.ratio;
      const sSel = document.getElementById('bsStrategySelect');
      if (sSel) sSel.value = cfg.strategy;
      const nameInp = document.getElementById('wizCustomPlanNameInput');
      if (nameInp) nameInp.dataset.userEdited = '0';
      updateBattleSetupDoctrinePreview();

      // Advance strictly to Step 2 (Mission Storyline & Objective) rather than skipping straight into combat!
      await advanceWizardStep1ToStep2();
    });
  });

  refreshUnitPickers();
  initBattlePlansLibraryUi();
}

function openBattleSetupModal(stepNum = 1, resetNewBattleSequence = true) {
  // Strict mode boundary: Battle planning UI (#battleSetupModal) is ONLY permitted in Mode 3 (Battle Planner)!
  if (appActiveMode === 'singleplayer') {
    openPlayBattleLaunchModal();
    return;
  }
  if (appActiveMode === 'multiplayer') {
    const mpM = document.getElementById('mpModal');
    if (mpM) mpM.style.display = 'block';
    return;
  }
  const modal = document.getElementById('battleSetupModal');
  if (!modal) return;
  const bar = document.getElementById('mapPlanStepBar');
  if (bar) bar.style.display = 'none';
  if (resetNewBattleSequence) {
    battlePlanApproved = false;
    wizMaxUnlockedStep = 1;
    wizCurrentStep = 1;
  }
  updateBattleSetupDoctrinePreview();
  populateWizardStorylineAndPlanCards();
  const hdrBadge = document.getElementById('battleSetupHeaderBadge');
  if (hdrBadge) {
    if (appActiveMode === 'planner') {
      hdrBadge.textContent = '🗺️ MODE 3 · 3D BATTLE PLANNER & OCOKA SITING STUDIO (DRAFT WORKSPACE)';
      hdrBadge.style.borderColor = '#2dd4bf';
      hdrBadge.style.color = '#99f6e4';
      hdrBadge.style.background = 'rgba(13,148,136,0.24)';
    } else {
      hdrBadge.textContent = '📚 BATTLE PLANS LIBRARY & COMMAND SETUP';
      hdrBadge.style.borderColor = '#facc15';
      hdrBadge.style.color = '#fef08a';
      hdrBadge.style.background = 'rgba(234,179,8,0.22)';
    }
  }
  const launchBtn = document.getElementById('btnWizLaunchBattle');
  if (launchBtn) {
    launchBtn.textContent = appActiveMode === 'simulation'
      ? '🎲 RETURN & RUN ALL 6 ENEMY COA SIMULATIONS!'
      : '🚀 FILE BATTLE PLAN & START LIVE WAR!';
  }
  modal.style.display = 'block';
  setWizardStep(resetNewBattleSequence ? 1 : stepNum);
}

function frameCameraOnBattleSector(reqObj, leadUnitIds = []) {
  if (!reqObj?.scenario) return;
  const units = reqObj.scenario.units || [];
  const blues = units.filter(u => u.faction === 0);
  const reds = units.filter(u => u.faction === 1);
  if (!blues.length) return;

  const bx = blues.reduce((s, u) => s + u.pos_x_m, 0) / blues.length;
  const by = blues.reduce((s, u) => s + u.pos_y_m, 0) / blues.length;
  const rx = reds.length
    ? reds.reduce((s, u) => s + u.pos_x_m, 0) / reds.length
    : reqObj.scenario.objective_x_m;
  const ry = reds.length
    ? reds.reduce((s, u) => s + u.pos_y_m, 0) / reds.length
    : reqObj.scenario.objective_y_m;

  const pBlue = sandModel.worldToTable(bx, by);
  const pRed = sandModel.worldToTable(rx, ry);
  const mid = pBlue.clone().lerp(pRed, 0.48);
  const spanTable = Math.max(0.32, pBlue.distanceTo(pRed));

  controls.target.set(mid.x, 0.02, mid.z);
  const dist = Math.min(1.62, Math.max(0.54, spanTable * 1.34));
  sandModel.camera.position.set(mid.x, dist * 0.78, mid.z + dist * 0.82);
  controls.update();
}

async function applyBattleSetupFromWizard(
  enableFullAiStaff = false,
  silentBoot = false,
  autoStartLive = false,
  demoSpeed = 2.0,
  customBanner = ''
) {
  const theaterId = document.getElementById('bsTheaterSelect')?.value || 'ukraine-donbas';
  const blueCode = document.getElementById('bsBlueNationSelect')?.value || 'UKR';
  const blueUnit = document.getElementById('bsBlueUnitSelect')?.value || 'auto';
  const redCode = document.getElementById('bsRedNationSelect')?.value || 'RUS';
  const redUnit = document.getElementById('bsRedUnitSelect')?.value || 'auto';
  const enemyPersona = Number(document.getElementById('bsEnemyPersonaSelect')?.value ?? 4);
  const includeFriendlyBots = document.getElementById('chkBsFriendlyBots')?.checked ?? true;
  const forceRatioMode = document.getElementById('bsForceRatioSelect')?.value || 'doctrinal_3_to_1';
  const engagementStrategy = document.getElementById('bsStrategySelect')?.value || 'flanking_hook';
  const enemyBattlePlan = document.getElementById('bsEnemyBattlePlanInput')?.value || '';
  const nameInp = document.getElementById('wizCustomPlanNameInput');
  const customPlanName = (nameInp && nameInp.dataset.userEdited === '1') ? nameInp.value.trim() : '';

  const mainPreset = document.getElementById('presetSelect');
  if (mainPreset) mainPreset.value = theaterId;

  const resp = await fetch('/v1/setup-battle', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      theater_preset_id: theaterId,
      mission_posture: bsPosture,
      command_role: bsCommandRole,
      blue_nation_code: blueCode,
      blue_unit_choice: blueUnit,
      red_nation_code: redCode,
      red_unit_choice: redUnit,
      enemy_bot_persona: enemyPersona,
      include_friendly_bot_hierarchy: includeFriendlyBots,
      force_ratio_mode: forceRatioMode,
      engagement_strategy: engagementStrategy,
      enemy_battle_plan: enemyBattlePlan,
      custom_plan_name: customPlanName,
    }),
  }).then(r => r.json());

  // Enforce slice-locked authority for Platoon & Company roles (Brigade+ and SAF Signature Campaigns command full Blue force)
  if (bsCommandRole <= 1 && includeFriendlyBots && !isSafSignatureStrategy(engagementStrategy)) {
    localSoloPlayerUnitIds = resp.player_unit_ids || [];
    localSoloRoleTitle = resp.player_role_title || 'Tactical Commander';
  } else {
    localSoloPlayerUnitIds = [];
    localSoloRoleTitle = resp.player_role_title || '';
  }

  let configured = resp.configured_request;
  if (enableFullAiStaff && configured.scenario.echelon !== 2) {
    const autoRes = await fetch('/v1/automate-plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        staff_automation: {
          auto_fires_and_smoke: true,
          auto_breach_and_traffic: true,
          auto_recon_and_air_defense: true,
          auto_logistics_and_rally: true,
          auto_reserve_and_contingencies: true,
        },
        current_request: configured,
      }),
    }).then(r => r.json());
    configured = autoRes.updated_request;
  }

  if (!silentBoot) {
    document.getElementById('battleSetupModal').style.display = 'none';
  }
  await loadMonteCarloRequestObject(configured);
  syncStaffAutomationHud();
  frameCameraOnBattleSector(configured, resp.player_unit_ids || []);

  // Ensure clock remains strictly PAUSED at H-Recce / H+00:00 ready for Commander's review & orders!
  isPlaying = false;
  playFrameFloat = 0;
  document.getElementById('timeScrubber').value = 0;
  document.getElementById('clockLabel').textContent = formatClock(0);
  updatePlayPauseButton();
  updateStorylineAndDeadlineHud();

  // Auto-highlight Player's lead unit on the 3D Sand Table
  const leadIdx = (configured.scenario.units || []).findIndex(u => (resp.player_unit_ids || []).includes(u.unit_id));
  if (leadIdx >= 0) {
    inspectUnit(leadIdx, false);
  }

  tocLogLines.unshift(`H+00:00 — ${resp.enemy_doctrine_brief}`);
  if (autoStartLive) {
    playbackSpeed = demoSpeed || 2.0;
    syncSpeedControlsUi();
    await controlLiveGame('LAUNCH', playbackSpeed);
    battleAudio.playUiPing(1080);
    setBanner(customBanner ? `${customBanner} — LIVE (${playbackSpeed}×)` : `🚀 LIVE BATTLE LAUNCHED: ${resp.summary}`);
    setTimeout(() => setBanner(''), 6500);
    setStage(3);
  } else {
    document.getElementById('radioTickerText').textContent =
      `⏸ H+00:00 PAUSED — ${bsPosture === 1 ? 'DEFEND OBJ BASTION' : 'ATTACK OBJ CITADEL'}: Click your unit(s) to position/order, then press 🚀 Launch Battle!`;
    if (!silentBoot) {
      battleAudio.playUiPing(980);
      setBanner(`⏸ H+00:00 DEPLOYED: ${resp.summary}`);
      setTimeout(() => setBanner(''), 6500);
      setStage(3);
    }
  }
}

document.querySelectorAll('[data-qmap]').forEach(btn => {
  btn.addEventListener('click', () => {
    mapStyle = btn.dataset.qmap;
    heatmapMode = 'none';
    syncCopQuickPills();
    refreshDrapedMap();
  });
});
document.querySelectorAll('[data-qheat]').forEach(btn => {
  btn.addEventListener('click', () => {
    heatmapMode = (heatmapMode === btn.dataset.qheat) ? 'none' : btn.dataset.qheat;
    syncCopQuickPills();
    refreshDrapedMap();
  });
});
document.getElementById('btnCopQuickLos')?.addEventListener('click', () => {
  document.getElementById('btnLosTool')?.click();
});
document.getElementById('btnCopQuickRings')?.addEventListener('click', (e) => {
  showEnemyRings = !showEnemyRings;
  const chk = document.getElementById('chkEnemyRings');
  if (chk) chk.checked = showEnemyRings;
  e.currentTarget.classList.toggle('active', showEnemyRings);
  const selU = selectedUnitIdx >= 0 ? currentReq?.scenario?.units?.[selectedUnitIdx] : null;
  sandModel.showUnitRanges(selU, showEnemyRings);
});
document.getElementById('btnCopQuickLabels')?.addEventListener('click', (e) => {
  const on = document.body.classList.toggle('show-all-map-labels');
  e.currentTarget.classList.toggle('active', on);
});
document.getElementById('btnCopQuickCam')?.addEventListener('click', (e) => {
  isGroundBinocularView = !isGroundBinocularView;
  e.currentTarget.classList.toggle('active', isGroundBinocularView);
  document.getElementById(isGroundBinocularView ? 'btnGroundView' : 'btnGiantView')?.click();
});

// v9.0 Gamer RTS Command Dock, Instant Army Abilities, Match Overlay & Hotkeys
document.getElementById('btnTopQuickStart')?.addEventListener('click', () => {
  document.getElementById('playPauseBtn')?.click();
});
document.querySelectorAll('#gamerCommandDock [data-cmdverb]').forEach(btn => {
  btn.addEventListener('click', () => {
    setCommandVerb(btn.dataset.cmdverb);
    battleAudio.playUiPing(920);
  });
});
document.getElementById('btnSelectAllMyUnits')?.addEventListener('click', () => {
  allMyUnitsSelected = !allMyUnitsSelected;
  syncCommandDockUi();
  battleAudio.playUiPing(allMyUnitsSelected ? 990 : 780);
});
document.getElementById('btnAbilityAllOutPush')?.addEventListener('click', async () => {
  if (!currentReq) return;
  const ox = currentReq.scenario.objective_x_m || 0;
  const oy = currentReq.scenario.objective_y_m || 0;
  battleAudio.playUiPing(1120);
  sandModel.spawnCommandRipple(ox, oy, 0x34d399);
  spawnFloatingCombatTag(ox, oy, '🔥 FULL-FORCE PUSH!', '#a7f3d0', 'rgba(6,78,59,0.92)');
  await submitLiveOrder({ order_kind: 'ALL_OUT_ASSAULT', target_x_m: ox, target_y_m: oy });
});
async function issueRestUnitOrder(restAllTired = false) {
  if (!currentReq) return;
  if (restAllTired || allMyUnitsSelected) {
    battleAudio.playUiPing(840);
    await submitLiveOrder({ order_kind: 'REST_ROTATE', unit_id: '' });
    setBanner('🛑 Fatigued squads pulling back / standing down to recover ⚡ Stamina!');
    setTimeout(() => setBanner(''), 3000);
    return;
  }
  const actor = (selectedUnitIdx >= 0 && currentReq.scenario.units[selectedUnitIdx]?.faction === getPlayerFaction())
    ? currentReq.scenario.units[selectedUnitIdx]
    : getActingFriendlyUnit('defend');
  if (!actor || !canControlUnitInActiveSeat(actor)) return;
  const aIdx = currentReq.scenario.units.findIndex(u => u.unit_id === actor.unit_id);
  const lp = aIdx >= 0 ? getLiveUnitPose(aIdx) : null;
  const ax = Math.round(lp ? lp.x : actor.pos_x_m);
  const ay = Math.round(lp ? lp.y : actor.pos_y_m);
  battleAudio.playUiPing(840);
  sandModel.spawnCommandRipple(ax, ay, 0x38bdf8);
  spawnFloatingCombatTag(ax, ay, '🛑 REST & RECOVER ⚡', '#bae6fd', 'rgba(12,74,110,0.92)');
  await submitLiveOrder({ order_kind: 'REST_ROTATE', unit_id: actor.unit_id });
}

document.getElementById('btnCmdRestUnit')?.addEventListener('click', async () => {
  await issueRestUnitOrder(false);
});
async function dispatchQuickResupplyOrder() {
  if (!currentReq) return;
  const units = currentReq.scenario.units || [];
  let targetUnitId = '';
  let tx = 0;
  let ty = 0;
  if (!allMyUnitsSelected && selectedUnitIdx >= 0 && units[selectedUnitIdx]?.faction === getPlayerFaction() && units[selectedUnitIdx].combat_class !== 7) {
    targetUnitId = units[selectedUnitIdx].unit_id;
    const lp = getLiveUnitPose(selectedUnitIdx);
    tx = Math.round(lp ? lp.x : units[selectedUnitIdx].pos_x_m);
    ty = Math.round(lp ? lp.y : units[selectedUnitIdx].pos_y_m);
  }
  battleAudio.playUiPing(1040);
  if (tx > 0 || ty > 0) {
    sandModel.spawnCommandRipple(tx, ty, 0xfacc15);
    spawnFloatingCombatTag(tx, ty, '🚚 CSS SUPPLY EN ROUTE!', '#fef08a', 'rgba(120,53,15,0.92)');
  }
  const full = await submitLiveOrder({
    order_kind: 'RESUPPLY_CONVOY',
    unit_id: targetUnitId,
  });
  const latest = (full?.order_journal || [])[0];
  setBanner(latest ? `🚚 ${latest.summary}` : '🚚 CSS Forward Sustainment Convoy dispatched to resupply frontline!');
  setTimeout(() => setBanner(''), 3400);
}

async function dispatchForwardRecceOrder() {
  if (!currentReq) return;
  const units = currentReq.scenario.units || [];
  const myFac = getPlayerFaction();
  const selUnitId = (!allMyUnitsSelected && selectedUnitIdx >= 0 && units[selectedUnitIdx]?.faction === myFac)
    ? units[selectedUnitIdx].unit_id
    : '';
  // Target nearest unconfirmed ? Ghost enemy or scenario objective
  let tx = Math.round(currentReq.scenario.objective_x_m || 0);
  let ty = Math.round(currentReq.scenario.objective_y_m || 0);
  const ghostIdx = units.findIndex((u, idx) => {
    if (u.faction === myFac) return false;
    const lp = getLiveUnitPose(idx);
    return lp && lp.strength > 1.0 && lp.intelTier === 1;
  });
  if (ghostIdx >= 0) {
    const gp = getLiveUnitPose(ghostIdx);
    tx = Math.round(gp ? gp.x : units[ghostIdx].pos_x_m);
    ty = Math.round(gp ? gp.y : units[ghostIdx].pos_y_m);
  }
  battleAudio.playUiPing(1140);
  sandModel.spawnCommandRipple(tx, ty, 0x34d399);
  spawnFloatingCombatTag(tx, ty, '🔭 STEALTH FORWARD RECCE!', '#6ee7b7', 'rgba(6, 78, 59, 0.94)');
  const full = await submitLiveOrder({
    order_kind: 'FORWARD_RECCE',
    unit_id: selUnitId,
    target_x_m: tx,
    target_y_m: ty,
  });
  const latest = (full?.order_journal || [])[0];
  setBanner(latest ? `🔭 ${latest.summary}` : '🔭 Forward Reconnaissance patrol infiltrating toward enemy NAI!');
  setTimeout(() => setBanner(''), 3600);
}

async function dispatchHigherHqReinforcements(explicitX = 0, explicitY = 0) {
  if (!currentReq) return;
  let tx = Math.round(explicitX || 0);
  let ty = Math.round(explicitY || 0);
  if (tx <= 1 && ty <= 1) {
    if (!allMyUnitsSelected && selectedUnitIdx >= 0 && currentReq.scenario.units[selectedUnitIdx]) {
      const lp = getLiveUnitPose(selectedUnitIdx);
      tx = Math.round(lp ? lp.x : currentReq.scenario.units[selectedUnitIdx].pos_x_m);
      ty = Math.round(lp ? lp.y : currentReq.scenario.units[selectedUnitIdx].pos_y_m);
    } else {
      tx = Math.round(currentReq.scenario.objective_x_m || 0);
      ty = Math.round(currentReq.scenario.objective_y_m || 0);
    }
  }
  battleAudio.playUiPing(1220);
  sandModel.spawnCommandRipple(tx, ty, 0xc084fc);
  spawnFloatingCombatTag(tx, ty, '🚁 HIGHER-HQ QRF CALLED!', '#e9d5ff', 'rgba(88, 28, 135, 0.94)');
  const full = await submitLiveOrder({
    order_kind: 'CALL_REINFORCEMENTS',
    target_x_m: tx,
    target_y_m: ty,
  });
  const latest = (full?.order_journal || [])[0];
  setBanner(latest ? `🚁 ${latest.summary}` : '🚁 Higher-HQ QRF Reinforcements committed to battle!');
  setTimeout(() => setBanner(''), 4200);
}

document.getElementById('btnAbilityForwardRecce')?.addEventListener('click', async () => {
  await dispatchForwardRecceOrder();
});
document.getElementById('btnAbilityCallReinforce')?.addEventListener('click', async () => {
  await dispatchHigherHqReinforcements();
});
document.getElementById('btnRightCallReinforce')?.addEventListener('click', async () => {
  await dispatchHigherHqReinforcements();
});
document.getElementById('btnAbilityResupply')?.addEventListener('click', async () => {
  await dispatchQuickResupplyOrder();
});
document.getElementById('btnAbilityRestTired')?.addEventListener('click', async () => {
  await issueRestUnitOrder(true);
});
document.getElementById('btnAbilityDigInAll')?.addEventListener('click', async () => {
  if (!currentReq) return;
  battleAudio.playUiPing(950);
  await submitLiveOrder({ order_kind: 'DIG_IN_ALL' });
  setBanner('🛡️ All friendly squads digging in for +30% armor/cover!');
  setTimeout(() => setBanner(''), 2800);
});
document.getElementById('btnMrReplayAgain')?.addEventListener('click', async () => {
  commandBriefingEngine.stop();
  document.getElementById('matchResultOverlay').style.display = 'none';
  syncNativeOpenXrViewFlagsNow(true);
  await controlLiveGame('RESET', playbackSpeed);
  await controlLiveGame('LAUNCH', playbackSpeed);
});
document.getElementById('btnMrNewSetup')?.addEventListener('click', () => {
  commandBriefingEngine.stop();
  document.getElementById('matchResultOverlay').style.display = 'none';
  syncNativeOpenXrViewFlagsNow(true);
  openBattleSetupModal();
});
document.getElementById('btnMrDismiss')?.addEventListener('click', () => {
  commandBriefingEngine.stop();
  document.getElementById('matchResultOverlay').style.display = 'none';
  syncNativeOpenXrViewFlagsNow(true);
});
['topObjStatusChip', 'hudStarsChip', 'liveWarStatusChip'].forEach(id => {
  document.getElementById(id)?.addEventListener('click', () => {
    if (liveGameStatus === 3 && liveCurrTickFrame) {
      showEndOfBattleMatchOverlay(liveCurrTickFrame, false);
    }
  });
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const fp = document.getElementById('fragoOrderPopup');
    if (fp && fp.style.display === 'block') {
      e.preventDefault();
      closeFragoOrderPopup();
      return;
    }
    if (isOrderCommandArmed) {
      e.preventDefault();
      setOrderCommandArmed(false);
      battleAudio.playUiPing(760);
      return;
    }
    const lb = document.getElementById('leaderboardModal');
    if (lb && lb.style.display === 'block') {
      lb.style.display = 'none';
      return;
    }
  }
  if (e.key === 'Enter') {
    const fp = document.getElementById('fragoOrderPopup');
    if (fp && fp.style.display === 'block') {
      e.preventDefault();
      transmitFragoOrderPopup();
      return;
    }
  }
  if (e.key === 'Tab') {
    const tag = (e.target?.tagName || '').toUpperCase();
    if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !isPlanStudioDockedActive()) {
      e.preventDefault();
      toggleFullMapCinemaPanels();
      return;
    }
  }
  if (e.key === ' ' || e.code === 'Space') {
    const tag = (e.target?.tagName || '').toUpperCase();
    if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && tag !== 'BUTTON') {
      if (latestCrisisSpot || preCrisisSavedView) {
        e.preventDefault();
        jumpOrReturnCrisisCamera();
        return;
      }
    }
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && isPlanStudioDockedActive()) {
    e.preventDefault();
    if (e.shiftKey) redoPlanStudioEdit();
    else undoPlanStudioEdit();
    return;
  }
  const tag = (e.target?.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k >= '1' && k <= '9') {
    const slot = Number(k) - 1;
    const fList = getControllableFriendlyIndices();
    if (slot < fList.length) {
      const uIdx = fList[slot];
      const now = performance.now();
      allMyUnitsSelected = false;
      inspectUnit(uIdx, false);
      syncCommandDockUi();
      battleAudio.playUiPing(860);
      if (lastHotkeyUnitIdx === uIdx && now - lastHotkeyPressMs < 450) {
        focusCameraOnUnitIdx(uIdx);
      }
      lastHotkeyUnitIdx = uIdx;
      lastHotkeyPressMs = now;
    }
    return;
  }
  if (k === 'a') {
    allMyUnitsSelected = !allMyUnitsSelected;
    syncCommandDockUi();
    battleAudio.playUiPing(950);
  } else if (k === 'q') { setCommandVerb('attack'); battleAudio.playUiPing(900); }
  else if (k === 'w') { setCommandVerb('cover'); battleAudio.playUiPing(900); }
  else if (k === 'e') { setCommandVerb('defend'); battleAudio.playUiPing(900); }
  else if (k === 'r') { setCommandVerb('smoke'); battleAudio.playUiPing(900); }
  else if (k === 'c') { setCommandVerb('recce'); battleAudio.playUiPing(980); }
  else if (k === 't') { setCommandVerb('drone'); battleAudio.playUiPing(900); }
  else if (k === 'f') { setCommandVerb('arty'); battleAudio.playUiPing(900); }
  else if (k === 'l') { setCommandVerb('level'); battleAudio.playUiPing(940); }
  else if (k === 's') { setCommandVerb('resupply'); battleAudio.playUiPing(960); }
  else if (k === 'o') { setOrderCommandArmed(!isOrderCommandArmed, activeCommandVerb || 'attack'); battleAudio.playUiPing(isOrderCommandArmed ? 980 : 760); }
  else if (k === '=' || k === '+') { e.preventDefault(); zoomMapCameraByFactor(0.78); }
  else if (k === '-' || k === '_') { e.preventDefault(); zoomMapCameraByFactor(1.28); }
  else if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    panMapCameraAxes(
      e.key === 'ArrowLeft' ? -1 : (e.key === 'ArrowRight' ? 1 : 0),
      e.key === 'ArrowUp' ? -1 : (e.key === 'ArrowDown' ? 1 : 0)
    );
  }
  else if (k === 'g') { issueRestUnitOrder(false); }
  else if (k === 'h') { dispatchHigherHqReinforcements(); }
  else if (k === ']' || k === '=' || k === '+') {
    document.getElementById('speedUpBtn')?.click();
  } else if (k === '[' || k === '-') {
    document.getElementById('speedDownBtn')?.click();
  } else if (k === ' ') {
    e.preventDefault();
    document.getElementById('playPauseBtn')?.click();
  }
});

// Enable 180° 3-Screen War Room automatically on Meta Quest 3 (Single-Window WebXR Browser) & wide displays
{
  const urlSearch = new URLSearchParams(window.location.search);
  const layoutParam = (urlSearch.get('layout') || '').toLowerCase();
  const isQuestSingleWin = urlSearch.get('singlewindow') === '1' || /Quest|OculusBrowser/i.test(navigator.userAgent || '');
  const preferTriptych = layoutParam !== 'single' && (isNativeOpenXrHybrid || !!window.OrdinalQuestBridge || isQuestSingleWin || window.innerWidth >= 1020 || layoutParam === 'triptych');
  if (isNativeOpenXrHybrid) {
    document.body.classList.add('openxr-hybrid');
    initOpenXrSpatialSelectPopover();
    updateNativeOpenXrToggleButtonsUi();
    syncNativeOpenXrViewFlagsNow(true);
  }
  setTriptychMode(preferTriptych);
  syncCopQuickPills();
  if (selectedUnitIdx >= 0 && document.getElementById('unitInspectorCard')?.style.display !== 'none') {
    inspectUnit(selectedUnitIdx, false);
  }
  syncCommandDockUi();

  // In Single-Window Quest Browser mode, allow tapping #gpuChip to toggle between On-Device ARM64 (18080) and USB Host GPU (8080)
  document.getElementById('gpuChip')?.addEventListener('click', async () => {
    if (!isQuestSingleWin && location.port !== '18080') return;
    if (location.port === '18080') {
      try {
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 500);
        const r = await fetch('http://127.0.0.1:8080/v1/health', { signal: ctrl.signal });
        clearTimeout(tid);
        if (r.ok) {
          window.location.href = `http://127.0.0.1:8080/?singlewindow=1&layout=triptych&v=0.1.0-alpha&cb=${Date.now()}`;
          return;
        }
      } catch (_) {}
      setBanner('🥽 Host server not detected over USB — running 100% untethered on Quest 3 On-Device ARM64!');
      setTimeout(() => setBanner(''), 3400);
    } else if (location.port === '8080') {
      try {
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 500);
        const r = await fetch('http://127.0.0.1:18080/v1/health', { signal: ctrl.signal });
        clearTimeout(tid);
        if (r.ok) {
          window.location.href = `http://127.0.0.1:18080/?singlewindow=1&layout=triptych&v=0.1.0-alpha&cb=${Date.now()}`;
          return;
        }
      } catch (_) {}
    }
  });
}

// ============================================================================
// v10.1 — Template vs. From-Scratch Unit Plan Table, Leadership Scoreboard,
//         5-Element Quick Change-Order (FRAGO) Popup & Decision Feed Controller
// ============================================================================
try {
  const savedCmdr = localStorage.getItem('cardinal_commander_name');
  if (savedCmdr) {
    const inp = document.getElementById('bsCommanderNameInput');
    if (inp) inp.value = savedCmdr;
  }
  document.getElementById('bsCommanderNameInput')?.addEventListener('change', (e) => {
    const v = e.target.value.trim();
    if (v) {
      try { localStorage.setItem('cardinal_commander_name', v); } catch (_) {}
    }
  });
} catch (_) {}

function formatPlanOriginBadgeText(origin) {
  const key = String(origin || 'TEMPLATE').toUpperCase();
  if (key === 'FROM_SCRATCH') return '✏️ FROM SCRATCH';
  if (key === 'MODIFIED_TEMPLATE') return '🛠️ MODIFIED TEMPLATE';
  return '📐 TEMPLATE';
}

function syncWizardPlanOriginBadge() {
  const badge = document.getElementById('wizPlanOriginBadge');
  if (!badge || !currentReq?.plan) return;
  const orig = (currentReq.plan.plan_origin || 'TEMPLATE').toUpperCase();
  badge.className = `origin-badge origin-${orig}`;
  badge.textContent = formatPlanOriginBadgeText(orig);
}

function inferUnitPlanRoleKey(unit, task) {
  if (!task) return 'hold';
  const k = Number(task.kind ?? 0);
  if (k === 10) return 'recce';
  if (k === 2) return 'sbf';
  if (k === 3) return 'breach';
  if (k === 4) return 'salvo';
  if (k === 8) return 'smoke';
  if (k === 9) return 'drone';
  if (k === 5) return 'ad';
  if (k === 6) return 'supply';
  if (k === 1) {
    const tid = String(task.task_id || '');
    if (tid.includes('left') || tid.includes('west')) return 'left_flank';
    if (tid.includes('right') || tid.includes('east') || tid.includes('flank')) return 'right_flank';
    return 'assault';
  }
  return 'hold';
}

function renderWizardUnitPlanTable() {
  const tbl = document.getElementById('wizUnitPlanTable');
  if (!tbl || !currentReq?.scenario) return;
  const blues = (currentReq.scenario.units || []).filter(u => u.faction === 0 && !u.is_offmap_reinforcement);
  const tasks = currentReq.plan?.sync_matrix || [];
  const chip = document.getElementById('wizUnitBuilderCountChip');
  if (chip) chip.textContent = `${blues.length} FORMATIONS`;

  const roleOpts = [
    ['assault', '⚔️ Assault Objective'],
    ['left_flank', '↰ Left-Flank Hook (1.65×)'],
    ['right_flank', '↱ Right-Flank Hook (1.65×)'],
    ['sbf', '🎯 Overwatch SBF'],
    ['recce', '🔭 Stealth Forward Recce'],
    ['hold', '🛡️ Hold / Dig In'],
    ['breach', '🧨 Breach Obstacle'],
    ['salvo', '💥 Artillery Salvo'],
    ['smoke', '💨 Smoke Screen'],
    ['drone', '🛸 Drone Swarm'],
    ['ad', '📡 Air Defense Dome'],
    ['supply', '🚚 CSS Supply FARP'],
  ];
  const phaseOpts = [
    ['0', '⚡ H+00m'],
    ['60', '⏱️ H+01m'],
    ['180', '⏱️ H+03m'],
    ['360', '🛡️ H+06m Res'],
  ];

  tbl.innerHTML = blues.map(u => {
    const uTasks = tasks.filter(t => t.assigned_unit_id === u.unit_id);
    const primaryTask = uTasks[uTasks.length - 1] || uTasks[0] || null;
    const curRole = inferUnitPlanRoleKey(u, primaryTask);
    const startSec = Number(primaryTask?.earliest_start_sec || 0);
    const curPhase = startSec >= 300 ? '360' : (startSec >= 120 ? '180' : (startSec >= 45 ? '60' : '0'));
    const tx = Math.round(primaryTask?.target_x_m || u.pos_x_m);
    const ty = Math.round(primaryTask?.target_y_m || u.pos_y_m);
    const mgrsShort = worldToMgrsString(tx, ty).split(' ').slice(-2).join(' ');
    return `
      <div class="unit-plan-row" data-uplanid="${u.unit_id}">
        <div style="min-width:0; font-weight:800; color:#f1f5f9; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${u.callsign}">
          ${unitEmojiForTemplate(u)} ${compactUnitCallsign(u)}
        </div>
        <select class="uplan-role-sel" data-uid="${u.unit_id}" style="padding:3px 5px; font-size:10px; font-weight:700;">
          ${roleOpts.map(([val, lbl]) => `<option value="${val}" ${val === curRole ? 'selected' : ''}>${lbl}</option>`).join('')}
        </select>
        <select class="uplan-phase-sel" data-uid="${u.unit_id}" style="padding:3px 5px; font-size:10px; font-weight:700;">
          ${phaseOpts.map(([val, lbl]) => `<option value="${val}" ${val === curPhase ? 'selected' : ''}>${lbl}</option>`).join('')}
        </select>
        <button type="button" class="uplan-pick-btn" data-uid="${u.unit_id}" style="padding:3px 7px; font-size:9.5px; border-color:rgba(250,204,21,0.5); color:#fef08a;" title="Click to pick exact target MGRS on 3D Sand Table (Current: ${mgrsShort})">📍 ${mgrsShort}</button>
      </div>
    `;
  }).join('');

  tbl.querySelectorAll('.uplan-role-sel, .uplan-phase-sel').forEach(sel => {
    sel.addEventListener('change', async () => {
      const uid = sel.dataset.uid;
      const row = tbl.querySelector(`.unit-plan-row[data-uplanid="${uid}"]`);
      if (!row) return;
      const roleKey = row.querySelector('.uplan-role-sel')?.value || 'assault';
      const delaySec = Number(row.querySelector('.uplan-phase-sel')?.value || 0);
      await applyStep3UnitOrderRowEdit(uid, roleKey, delaySec, null, null);
    });
  });

  tbl.querySelectorAll('.uplan-pick-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const uid = btn.dataset.uid;
      const u = (currentReq?.scenario?.units || []).find(x => x.unit_id === uid);
      pendingStep3UnitTargetPick = { unitId: uid, callsign: u?.callsign || uid };
      document.getElementById('battleSetupModal').style.display = 'none';
      const bar = document.getElementById('mapPlanStepBar');
      if (bar) bar.style.display = 'flex';
      setBanner(`📍 Click any target point on the 3D Sand Table for ${u?.callsign || uid}…`);
      battleAudio.playUiPing(960);
    });
  });
}

async function applyStep3UnitOrderRowEdit(uid, roleKey, delaySec, explicitX, explicitY) {
  if (!currentReq?.scenario || !currentReq?.plan) return;
  const u = (currentReq.scenario.units || []).find(x => x.unit_id === uid);
  if (!u) return;
  const ox = explicitX ?? currentReq.scenario.objective_x_m;
  const oy = explicitY ?? currentReq.scenario.objective_y_m;
  const mx = currentReq.scenario.minefield_x_m > 1 ? currentReq.scenario.minefield_x_m : (u.pos_x_m * 0.4 + ox * 0.6);
  const my = currentReq.scenario.minefield_y_m > 1 ? currentReq.scenario.minefield_y_m : (u.pos_y_m * 0.4 + oy * 0.6);
  const cs = Math.max(40, currentReq.scenario.terrain?.cell_size_meters || 60);
  const wM = Math.max(cs * 4, ((currentReq.scenario.terrain?.width || 40) - 1) * cs);
  const hM = Math.max(cs * 4, ((currentReq.scenario.terrain?.height || 40) - 1) * cs);

  // Remove old tasks for this formation
  currentReq.plan.sync_matrix = (currentReq.plan.sync_matrix || []).filter(t => t.assigned_unit_id !== uid);

  let kind = 1;
  let tx = ox;
  let ty = oy;
  let wps = [];
  let tidSuffix = roleKey;
  const dx = ox - u.pos_x_m;
  const dy = oy - u.pos_y_m;
  const dist = Math.max(1, Math.hypot(dx, dy));

  if (roleKey === 'hold') {
    kind = 0;
    tx = explicitX ?? u.pos_x_m;
    ty = explicitY ?? u.pos_y_m;
  } else if (roleKey === 'sbf') {
    kind = 2;
    tx = explicitX ?? Math.round(u.pos_x_m + dx * 0.62);
    ty = explicitY ?? Math.round(u.pos_y_m + dy * 0.62);
  } else if (roleKey === 'recce') {
    kind = 10;
    tx = explicitX ?? Math.round(mx);
    ty = explicitY ?? Math.round(my);
  } else if (roleKey === 'breach') {
    kind = 3;
    tx = explicitX ?? Math.round(mx);
    ty = explicitY ?? Math.round(my);
  } else if (roleKey === 'salvo') {
    kind = 4;
  } else if (roleKey === 'smoke') {
    kind = 8;
    tx = explicitX ?? Math.round(mx);
    ty = explicitY ?? Math.round(my);
  } else if (roleKey === 'drone') {
    kind = 9;
  } else if (roleKey === 'ad') {
    kind = 5;
    tx = explicitX ?? u.pos_x_m;
    ty = explicitY ?? u.pos_y_m;
  } else if (roleKey === 'supply') {
    kind = 6;
    tx = explicitX ?? Math.round(u.pos_x_m + dx * 0.52);
    ty = explicitY ?? Math.round(u.pos_y_m + dy * 0.52);
  } else if (roleKey === 'left_flank' || roleKey === 'right_flank') {
    kind = 1;
    const sign = roleKey === 'left_flank' ? -1 : 1;
    const nx = dx / dist;
    const ny = dy / dist;
    const latD = Math.max(cs * 2.5, dist * 0.36);
    const wpX = Math.max(cs, Math.min(wM - cs, Math.round(u.pos_x_m + nx * dist * 0.62 - ny * sign * latD)));
    const wpY = Math.max(cs, Math.min(hM - cs, Math.round(u.pos_y_m + ny * dist * 0.62 + nx * sign * latD)));
    wps = [[wpX, wpY]];
  }

  currentReq.plan.sync_matrix.push({
    task_id: `custom_${tidSuffix}_${uid}`,
    assigned_unit_id: uid,
    kind,
    earliest_start_sec: delaySec,
    depends_on_task_ids: [],
    c2_delay_sec: 2.0,
    target_x_m: tx,
    target_y_m: ty,
    waypoints_xy_m: wps,
    target_unit_id: '',
    expected_duration_sec: Math.max(300, (currentReq.horizon_sec || 3600) * 0.72),
    weibull_shape_k: 2.2,
    shoot_and_scoot_m: (kind === 4 || kind === 8) ? 180.0 : 0.0,
  });

  if (currentReq.plan.plan_origin !== 'FROM_SCRATCH') {
    currentReq.plan.plan_origin = 'MODIFIED_TEMPLATE';
  }
  syncWizardPlanOriginBadge();
  sandModel.setActivePlan(currentReq.plan);
  await createOrStageLiveGame(currentReq);
  renderWizardUnitPlanTable();
  battleAudio.playUiPing(940);
}

async function applyStep3UnitTargetFromMap(uid, wx, wy) {
  const tbl = document.getElementById('wizUnitPlanTable');
  const row = tbl?.querySelector(`.unit-plan-row[data-uplanid="${uid}"]`);
  const roleKey = row?.querySelector('.uplan-role-sel')?.value || 'assault';
  const delaySec = Number(row?.querySelector('.uplan-phase-sel')?.value || 0);
  await applyStep3UnitOrderRowEdit(uid, roleKey, delaySec, wx, wy);
  sandModel.spawnCommandRipple(wx, wy, 0xfacc15);
  setBanner('');
  const bar = document.getElementById('mapPlanStepBar');
  if (bar) bar.style.display = 'none';
  openBattleSetupModal(3, false);
}

// --- Difficulty-Weighted Command Leadership & Battle Plan Scoreboard Modal ---
async function openLeaderboardModal() {
  const modal = document.getElementById('leaderboardModal');
  if (!modal) return;
  modal.style.display = 'block';
  battleAudio.playUiPing(1020);
  await refreshLeaderboardTable();
}

async function refreshLeaderboardTable() {
  const tbody = document.getElementById('leaderboardTableBody');
  if (!tbody) return;
  const filterMode = document.getElementById('lbTheaterFilter')?.value || 'all';
  const q = (filterMode === 'current' && currentReq?.scenario?.scenario_id)
    ? `?scenario_id=${encodeURIComponent(currentReq.scenario.scenario_id)}`
    : '';
  try {
    const data = await fetch(`/v1/leaderboard${q}`).then(r => r.json());
    const rows = data?.entries || [];
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:16px; color:#94a3b8;">No battles recorded for this theater filter yet.</td></tr>';
      return;
    }
    tbody.innerHTML = rows.map((e, idx) => {
      const rankMedal = idx === 0 ? '🥇 1' : (idx === 1 ? '🥈 2' : (idx === 2 ? '🥉 3' : `#${idx + 1}`));
      const orig = (e.plan_origin || 'TEMPLATE').toUpperCase();
      const tier = Math.max(1, Math.min(5, Number(e.enemy_difficulty_tier || 2)));
      const isWin = (e.verdict || 'VICTORY').toUpperCase() === 'VICTORY';
      return `
        <tr>
          <td style="font-family:var(--mono); font-weight:900; color:${idx < 3 ? '#facc15' : '#94a3b8'}; white-space:nowrap;">${rankMedal}</td>
          <td>
            <div style="font-weight:800; color:#f8fafc;">${e.commander_name}</div>
            <div style="font-size:9.3px; color:#94a3b8;">${e.blue_nation_code || ''} vs ${e.red_nation_code || ''} · ${(e.scenario_title || '').slice(0, 32)}</div>
          </td>
          <td>
            <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; margin-bottom:2px;">
              <span style="font-weight:800; color:#e0f2fe;">${e.battle_plan_name}</span>
              <span class="origin-badge origin-${orig}">${formatPlanOriginBadgeText(orig)}</span>
            </div>
            <div style="font-size:9.2px; color:#94a3b8;">${e.plan_synopsis || ''}</div>
          </td>
          <td>
            <div style="margin-bottom:2px;">
              <span class="diff-badge diff-tier-${tier}">${e.enemy_difficulty_label} ${Number(e.difficulty_multiplier || 1).toFixed(2)}×</span>
            </div>
            <div style="font-size:9.3px; color:#cbd5e1;">${e.enemy_plan_name}</div>
          </td>
          <td style="text-align:right; font-family:var(--mono);">
            <div style="font-weight:800; color:${isWin ? '#6ee7b7' : '#fca5a5'};">${Number(e.raw_battle_score || 0).toFixed(1)}/100</div>
            <div style="font-size:8.8px; color:#94a3b8;">${isWin ? '🏆 WIN' : '💀 LOSS'} · ${e.duration_label || ''}</div>
          </td>
          <td style="text-align:right; font-family:var(--mono); font-size:14px; font-weight:900; color:#facc15;">
            ${Number(e.leadership_points || 0).toLocaleString()}
          </td>
        </tr>
      `;
    }).join('');
  } catch (_) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:14px; color:#fca5a5;">Unable to load scoreboard.</td></tr>';
  }
}

document.getElementById('btnOpenLeaderboard')?.addEventListener('click', openLeaderboardModal);
document.getElementById('btnMrOpenScoreboard')?.addEventListener('click', () => {
  document.getElementById('matchResultOverlay').style.display = 'none';
  openLeaderboardModal();
});
document.getElementById('btnCloseLeaderboard')?.addEventListener('click', () => {
  document.getElementById('leaderboardModal').style.display = 'none';
});
document.getElementById('lbTheaterFilter')?.addEventListener('change', refreshLeaderboardTable);

// --- 5-Element Quick Military Change-Order (FRAGO) Tactical Popup ---
function estimateUnitC2LatencySec(unit) {
  if (liveGameStatus === 0) return 0;
  const ech = currentReq?.scenario?.echelon ?? 0;
  const base = ech === 2 ? 60 : (ech === 1 ? 22 : 8);
  const ew = 1 + 1.35 * Number(currentReq?.scenario?.ew_jamming_severity || 0);
  const fat = 1 + 0.85 * (Number(unit?.initial_fatigue_pct || 0) / 100);
  const breakCover = (unit && unit.armor_resilience >= 1.22 && (unit.domain ?? 0) === 0) ? 10 : 0;
  return Math.round(Math.min(180, Math.max(3, base * ew * fat)) + breakCover);
}

function openFragoOrderPopup({ wx, wy, actorUnit, isAllUnits, targetEnemy, initialVerb }) {
  const popup = document.getElementById('fragoOrderPopup');
  if (!popup || !currentReq?.scenario) return;

  // Enforce Coalition Chain-of-Command Seat Lock so peers never accidentally overwrite an allied human teammate's unit!
  if (actorUnit && !isAllUnits) {
    const owner = resolveUnitOwnerSeatInfo(actorUnit);
    if (owner && !owner.canCommand) {
      battleAudio.playUiPing(640);
      setBanner(`🔒 ${actorUnit.callsign} is under allied teammate ${owner.shortOwner}'s command — use [📍 Ping Ally] or Support Request to coordinate!`);
      setTimeout(() => setBanner(''), 4400);
      return;
    }
  }

  const taskKey = ['attack', 'cover', 'defend', 'recce', 'smoke', 'arty', 'level', 'drone', 'resupply'].includes(initialVerb)
    ? initialVerb
    : 'attack';
  pendingFragoContext = {
    wx,
    wy,
    actorUnit,
    isAllUnits: !!isAllUnits,
    targetEnemy: targetEnemy || null,
    task: taskKey,
    geometry: 'direct',
    delaySec: 0,
    roe: 'standard',
  };

  // Highlight clicked target sector & unit on 3D Sand Table
  const uIndices = [];
  if (actorUnit) {
    const aIdx = (currentReq.scenario.units || []).findIndex(u => u.unit_id === actorUnit.unit_id);
    if (aIdx >= 0) uIndices.push(aIdx);
  }
  const mgrs = worldToMgrsString(wx, wy);
  const elev = sandModel.sampleElevationBilinear ? sandModel.sampleElevationBilinear(wx, wy) : 0;
  sandModel.spawnCommandRipple(wx, wy, targetEnemy ? 0xef4444 : 0x38bdf8);
  setMapActionHighlight({
    unitIndices: uIndices,
    targetWorldXY: [wx, wy],
    label: targetEnemy ? `🎯 FRAGO TARGET: ${compactUnitCallsign(targetEnemy)}` : `📍 FRAGO OBJ: ${mgrs}`,
  });

  const unitLbl = document.getElementById('fragoUnitLabel');
  if (unitLbl) {
    unitLbl.textContent = isAllUnits
      ? '🪖 ALL CONTROLLABLE FORMATIONS (Coordinated Element)'
      : (actorUnit ? `${unitEmojiForTemplate(actorUnit)} ${actorUnit.callsign}` : '🔭 Forward Reconnaissance Element');
  }
  const c2Badge = document.getElementById('fragoC2EstBadge');
  if (c2Badge) {
    const est = estimateUnitC2LatencySec(actorUnit);
    c2Badge.textContent = liveGameStatus === 0
      ? '📋 H+00:00 Pre-Battle OPORD (0s lag)'
      : `📻 Est. C2 + Pivot: ~${est}s`;
  }
  const tgtInfo = document.getElementById('fragoTargetInfo');
  if (tgtInfo) {
    tgtInfo.textContent = targetEnemy
      ? `🎯 Target: ${targetEnemy.callsign} @ ${mgrs} (${elev.toFixed(0)}m ASL)`
      : `📍 Grid: ${mgrs} (${elev.toFixed(0)}m ASL)`;
  }

  document.querySelectorAll('#fragoTaskPills [data-fragotask]').forEach(b => {
    b.classList.toggle('active', b.dataset.fragotask === taskKey);
  });
  document.querySelectorAll('#fragoGeomPills [data-fragogeom]').forEach(b => {
    b.classList.toggle('active', b.dataset.fragogeom === 'direct');
  });
  document.querySelectorAll('#fragoTimingPills [data-fragodelay]').forEach(b => {
    b.classList.toggle('active', b.dataset.fragodelay === '0');
  });
  document.querySelectorAll('#fragoRoePills [data-fragoroe]').forEach(b => {
    b.classList.toggle('active', b.dataset.fragoroe === 'standard');
  });
  const chkSmk = document.getElementById('chkFragoCoordSmoke');
  if (chkSmk) chkSmk.checked = false;

  // In WebXR 3D Table Mode (immersive-ar / immersive-vr), 2D DOM popups are not rendered in stereo WebGL —
  // transmit the 5-element FRAGO immediately and return to safe pan/scale mode!
  if (sandModel.renderer.xr.isPresenting || (isNativeOpenXrHybrid && nativeOpenXr3dTableActive)) {
    transmitFragoOrderPopup();
    return;
  }

  // Position popup near projected 3D click point, clamped strictly inside the Center Viewport!
  const tp = sandModel.worldToTable(wx, wy);
  const scr = projectToScreen(tp);
  const vr = getViewportRect();
  const popW = 358;
  const popH = 345;
  let leftPx = scr ? (scr.x + 18) : (vr.left + vr.width * 0.5 - popW * 0.5);
  let topPx = scr ? (scr.y - popH * 0.45) : (vr.top + 80);
  leftPx = Math.max(vr.left + 10, Math.min(vr.right - popW - 10, leftPx));
  topPx = Math.max(Math.max(58, vr.top + 8), Math.min(window.innerHeight - popH - 64, topPx));
  popup.style.left = `${Math.round(leftPx)}px`;
  popup.style.top = `${Math.round(topPx)}px`;
  popup.style.display = 'block';
  battleAudio.playUiPing(910);
}

function closeFragoOrderPopup() {
  pendingFragoContext = null;
  const popup = document.getElementById('fragoOrderPopup');
  if (popup) popup.style.display = 'none';
  setMapActionHighlight(null);
  // Automatically return to safe Pan/Zoom Map Navigation mode once popup closes or transmits!
  if (isOrderCommandArmed) {
    setOrderCommandArmed(false);
  }
}

async function transmitFragoOrderPopup() {
  if (!pendingFragoContext || !currentReq) return;
  const ctx = pendingFragoContext;
  closeFragoOrderPopup();

  const coordSmoke = !!document.getElementById('chkFragoCoordSmoke')?.checked;
  let orderKind = 'MOVE_ATTACK';
  let rippleHex = 0x34d399;
  let tagTxt = '📻 FRAGO TRANSMITTED';
  let fgCol = '#a7f3d0';

  if (ctx.isAllUnits && (ctx.task === 'attack' || ctx.task === 'defend')) {
    orderKind = ctx.task === 'defend' ? 'DIG_IN_ALL' : 'ALL_OUT_ASSAULT';
    tagTxt = ctx.task === 'defend' ? '🛡️ ALL DIGGING IN!' : '🔥 COORDINATED ASSAULT!';
    if (coordSmoke) {
      await submitLiveOrder({ order_kind: 'SMOKE_SCREEN', target_x_m: ctx.wx, target_y_m: ctx.wy });
    }
    sandModel.spawnCommandRipple(ctx.wx, ctx.wy, rippleHex);
    spawnFloatingCombatTag(ctx.wx, ctx.wy, tagTxt, fgCol, 'rgba(6,78,59,0.94)');
    await submitLiveOrder({
      order_kind: orderKind,
      target_x_m: ctx.wx,
      target_y_m: ctx.wy,
      execution_delay_sec: ctx.delaySec,
      roe_posture: ctx.roe,
    });
    setCommandVerb('attack', false);
    return;
  }

  if (ctx.task === 'attack') {
    if (ctx.targetEnemy) {
      orderKind = 'ATTACK_UNIT';
      rippleHex = 0xef4444;
      tagTxt = '🎯 FRAGO: ENGAGING!';
      fgCol = '#fef08a';
    } else if (liveGameStatus === 0 && ctx.geometry === 'direct' && ctx.delaySec === 0 && !coordSmoke) {
      orderKind = 'MOVE_ATTACK';
      tagTxt = '📍 OPORD ROUTE PLOTTED';
    } else {
      orderKind = 'MOVE_ATTACK';
      tagTxt = ctx.geometry === 'left_flank'
        ? '↰ FRAGO: LEFT-FLANK HOOK'
        : (ctx.geometry === 'right_flank' ? '↱ FRAGO: RIGHT-FLANK HOOK' : '⚔️ FRAGO: ATTACK-MOVE');
    }
  } else if (ctx.task === 'cover') {
    orderKind = 'OVERWATCH_COVER';
    rippleHex = 0xfacc15;
    tagTxt = '🎯 FRAGO: OVERWATCH SBF';
    fgCol = '#fef08a';
  } else if (ctx.task === 'defend') {
    orderKind = 'DIG_IN_ENTRENCH';
    rippleHex = 0x10b981;
    tagTxt = '🛡️ FRAGO: ENTRENCH';
    fgCol = '#6ee7b7';
  } else if (ctx.task === 'recce') {
    orderKind = 'FORWARD_RECCE';
    rippleHex = 0x34d399;
    tagTxt = '🔭 FRAGO: STEALTH RECCE';
    fgCol = '#6ee7b7';
  } else if (ctx.task === 'smoke') {
    orderKind = 'SMOKE_SCREEN';
    rippleHex = 0xe2e8f0;
    tagTxt = '💨 FRAGO: SMOKE SCREEN';
    fgCol = '#f8fafc';
  } else if (ctx.task === 'arty') {
    orderKind = 'ARTILLERY_STRIKE';
    rippleHex = 0xf97316;
    tagTxt = '💥 FRAGO: FIRE SALVO';
    fgCol = '#fed7aa';
  } else if (ctx.task === 'level') {
    orderKind = 'LEVEL_URBAN_SECTOR';
    rippleHex = 0xea580c;
    tagTxt = '🏢💥 FRAGO: LEVEL URBAN SECTOR';
    fgCol = '#fdba74';
  } else if (ctx.task === 'drone') {
    orderKind = 'DRONE_STRIKE';
    rippleHex = 0xc084fc;
    tagTxt = '🛸 FRAGO: DRONE SWARM';
    fgCol = '#e9d5ff';
  } else if (ctx.task === 'resupply') {
    orderKind = 'RESUPPLY_CONVOY';
    rippleHex = 0xfacc15;
    tagTxt = '🚚 FRAGO: CSS RESUPPLY';
    fgCol = '#fef08a';
  }

  if (ctx.task === 'smoke' || coordSmoke) battleAudio.playSmokeWhoosh();
  else battleAudio.playUiPing(1050);

  sandModel.spawnCommandRipple(ctx.wx, ctx.wy, rippleHex);
  spawnFloatingCombatTag(ctx.wx, ctx.wy, tagTxt, fgCol, 'rgba(15, 23, 42, 0.94)');

  if (liveCurrTickFrame) {
    recordBattleReplayBookmark(liveCurrTickFrame.sim_time_sec || 0, `📝 ${tagTxt.replace(/^FRAGO:\s*/, '')}`, ctx.wx, ctx.wy);
  }

  // Multi-Unit Task-Force Group Dispatch (with lateral dispersion so grouped units don't stack on 1 meter!)
  if (!ctx.isAllUnits && selectedTaskForceUnitIds.size > 1 && currentReq?.scenario?.units) {
    const groupUnits = currentReq.scenario.units.filter(u => selectedTaskForceUnitIds.has(u.unit_id));
    const cs = Math.max(45, currentReq.scenario.terrain?.cell_size_meters || 60);
    for (let gi = 0; gi < groupUnits.length; gi++) {
      const gu = groupUnits[gi];
      const lateralOffset = (gi - (groupUnits.length - 1) * 0.5) * Math.min(140, cs * 1.15);
      const gx = Math.round(ctx.wx + lateralOffset);
      const gy = Math.round(ctx.wy + (gi % 2 === 0 ? 1 : -1) * 28);
      await submitLiveOrder({
        order_kind: orderKind,
        unit_id: gu.unit_id,
        target_unit_id: ctx.targetEnemy ? ctx.targetEnemy.unit_id : '',
        target_x_m: ctx.targetEnemy ? ctx.wx : gx,
        target_y_m: ctx.targetEnemy ? ctx.wy : gy,
        execution_delay_sec: ctx.delaySec,
        roe_posture: ctx.roe,
        approach_geometry: ctx.geometry,
        coordinate_smoke: gi === 0 ? coordSmoke : false,
      });
    }
  } else {
    await submitLiveOrder({
      order_kind: orderKind,
      unit_id: ctx.actorUnit ? ctx.actorUnit.unit_id : '',
      target_unit_id: ctx.targetEnemy ? ctx.targetEnemy.unit_id : '',
      target_x_m: ctx.wx,
      target_y_m: ctx.wy,
      execution_delay_sec: ctx.delaySec,
      roe_posture: ctx.roe,
      approach_geometry: ctx.geometry,
      coordinate_smoke: coordSmoke,
    });
  }

  syncWizardPlanOriginBadge();
  if (selectedUnitIdx >= 0) inspectUnit(selectedUnitIdx, false);
  setCommandVerb('attack', false);
}

document.querySelectorAll('#fragoTaskPills [data-fragotask]').forEach(btn => {
  btn.addEventListener('click', () => {
    if (!pendingFragoContext) return;
    pendingFragoContext.task = btn.dataset.fragotask;
    document.querySelectorAll('#fragoTaskPills [data-fragotask]').forEach(b => b.classList.toggle('active', b === btn));
  });
});
document.querySelectorAll('#fragoGeomPills [data-fragogeom]').forEach(btn => {
  btn.addEventListener('click', () => {
    if (!pendingFragoContext) return;
    pendingFragoContext.geometry = btn.dataset.fragogeom;
    document.querySelectorAll('#fragoGeomPills [data-fragogeom]').forEach(b => b.classList.toggle('active', b === btn));
  });
});
document.querySelectorAll('#fragoTimingPills [data-fragodelay]').forEach(btn => {
  btn.addEventListener('click', () => {
    if (!pendingFragoContext) return;
    pendingFragoContext.delaySec = Number(btn.dataset.fragodelay || 0);
    document.querySelectorAll('#fragoTimingPills [data-fragodelay]').forEach(b => b.classList.toggle('active', b === btn));
  });
});
document.querySelectorAll('#fragoRoePills [data-fragoroe]').forEach(btn => {
  btn.addEventListener('click', () => {
    if (!pendingFragoContext) return;
    pendingFragoContext.roe = btn.dataset.fragoroe;
    document.querySelectorAll('#fragoRoePills [data-fragoroe]').forEach(b => b.classList.toggle('active', b === btn));
  });
});
document.getElementById('btnFragoTransmit')?.addEventListener('click', transmitFragoOrderPopup);
document.getElementById('btnFragoClose')?.addEventListener('click', closeFragoOrderPopup);
document.getElementById('btnFragoCancel')?.addEventListener('click', closeFragoOrderPopup);

// --- Right-Panel Persistent Ground-Intel Executive Decision Feed ---
function renderExecutiveDecisionFeed(frame) {
  const listEl = document.getElementById('executiveDecisionFeedList');
  const badgeEl = document.getElementById('dpFeedPendingBadge');
  if (!listEl) return;

  const feed = Array.isArray(frame?.decision_feed) ? frame.decision_feed : [];
  const pendingItems = feed.filter(d => d.resolution_state === 'PENDING');
  const historyItems = feed.filter(d => d.resolution_state !== 'PENDING');
  const ordered = [...pendingItems, ...historyItems];

  if (badgeEl) {
    if (pendingItems.length > 0) {
      badgeEl.textContent = `⚡ ${pendingItems.length} ACTION REQUIRED`;
      badgeEl.style.background = 'rgba(234,179,8,0.28)';
      badgeEl.style.borderColor = '#facc15';
      badgeEl.style.color = '#fef08a';
    } else {
      badgeEl.textContent = feed.length ? `${feed.length} LOGGED` : 'MONITORING';
      badgeEl.style.background = 'rgba(15,23,42,0.9)';
      badgeEl.style.borderColor = 'rgba(148,163,184,0.4)';
      badgeEl.style.color = '#cbd5e1';
    }
  }

  // Play crisp audio alert once when a brand-new Ground-Intel Decision arrives & auto-peek Right Panel!
  pendingItems.forEach(d => {
    if (d.dp_id && !triggeredDpIds.has(d.dp_id)) {
      triggeredDpIds.add(d.dp_id);
      battleAudio.playUiPing(1180);
      if (document.body.classList.contains('collapse-right-panel')) {
        document.body.classList.remove('collapse-right-panel');
        syncCinemaButtonUi();
      }
      const dx = d.target_x_m || currentReq?.scenario?.objective_x_m || 0;
      const dy = d.target_y_m || currentReq?.scenario?.objective_y_m || 0;
      pushCrisisAlert(`⚡ Intel Decision: ${(d.title || 'Ground Report').slice(0, 32)}`, dx, dy, '#facc15');
      recordBattleReplayBookmark(frame?.sim_time_sec || 0, `⚡ ${(d.title || 'Ground Decision').slice(0, 26)}`, dx, dy);
    }
  });

  const structureKey = ordered.map(d => `${d.dp_id}:${d.resolution_state}:${d.selected_option_id}`).join('|');

  if (structureKey !== lastDecisionFeedStructureKey) {
    lastDecisionFeedStructureKey = structureKey;
    if (!ordered.length) {
      listEl.innerHTML = `
        <div style="text-align:center; padding:16px 10px; color:#94a3b8; font-size:10.3px; line-height:1.5; background:rgba(9,15,26,0.55); border:1px dashed rgba(148,163,184,0.22); border-radius:8px;">
          📡 <b>Ground-Intel Net Monitoring</b><br/>
          Tactical SPOTREPs &amp; executive options appear here without pausing battle. Expired urgent windows remain greyed-out showing <b>Inaction</b> or <b>Ground CO Initiative</b>.
        </div>
      `;
      return;
    }

    listEl.innerHTML = ordered.map(d => {
      const isPending = d.resolution_state === 'PENDING';
      const isResolved = d.resolution_state === 'RESOLVED_BY_COMMANDER';
      const isExpired = !isPending && !isResolved;
      const cardCls = isPending
        ? `dp-feed-card pending ${d.has_expiry ? '' : 'standing'}`
        : (isResolved ? 'dp-feed-card resolved' : 'dp-feed-card expired');

      const trigClk = formatClock(d.triggered_sim_sec || 0);
      const repCall = d.reporting_callsign || 'Forward Recon Element';
      const secs = Math.max(1, Math.ceil(d.remaining_real_sec || 0));
      const pct = Math.max(2, Math.min(100, d.progress_pct || 0));

      let statusRightHtml = '';
      if (isPending && d.has_expiry) {
        statusRightHtml = `<span class="dp-live-timer-txt" data-dpid="${d.dp_id}" style="font-family:var(--mono); font-size:9.6px; font-weight:900; color:${secs <= 6 ? '#f87171' : '#fde047'};">⏱️ ${secs}s</span>`;
      } else if (isPending) {
        statusRightHtml = `<span style="font-family:var(--mono); font-size:8.8px; font-weight:800; color:#7dd3fc;">📌 STANDING</span>`;
      } else if (isResolved) {
        statusRightHtml = `<span style="font-family:var(--mono); font-size:8.8px; font-weight:900; color:#6ee7b7;">✅ ORDERED</span>`;
      } else if (d.resolution_state === 'EXPIRED_SUBORDINATE_INITIATIVE') {
        statusRightHtml = `<span style="font-family:var(--mono); font-size:8.8px; font-weight:900; color:#93c5fd;">⏱️ GROUND CO ACTED</span>`;
      } else {
        statusRightHtml = `<span style="font-family:var(--mono); font-size:8.8px; font-weight:900; color:#94a3b8;">⏱️ EXPIRED · INACTION</span>`;
      }

      const timerBarHtml = (isPending && d.has_expiry)
        ? `<div class="dp-timer-track"><div class="dp-timer-fill dp-live-timer-fill" data-dpid="${d.dp_id}" style="width:${pct.toFixed(1)}%;"></div></div>`
        : '';

      const optsHtml = (d.options || []).map(opt => {
        const isChosen = d.selected_option_id && d.selected_option_id === opt.option_id;
        return `
          <button type="button" class="dp-feed-opt ${isChosen ? 'chosen-opt' : ''}"
            data-dpid="${d.dp_id}" data-optid="${opt.option_id}" data-frago="${(opt.frago_command || '').replace(/"/g, '&quot;')}"
            ${isPending ? '' : 'disabled'}>
            <div style="font-size:10.3px; font-weight:800; color:${isChosen ? '#6ee7b7' : (isPending ? '#fef08a' : '#cbd5e1')};">
              ${isChosen ? '✓ ' : '▸ '}${opt.label}
            </div>
            <div style="font-size:9.1px; color:#94a3b8; margin-top:1px; line-height:1.3;">${opt.doctrinal_tradeoff || ''}</div>
          </button>
        `;
      }).join('');

      let outcomeHtml = '';
      if (!isPending && d.resolution_summary) {
        const outCls = isResolved
          ? 'dp-outcome-commander'
          : (d.resolution_state === 'EXPIRED_SUBORDINATE_INITIATIVE' ? 'dp-outcome-subordinate' : 'dp-outcome-inaction');
        outcomeHtml = `<div class="dp-outcome-banner ${outCls}">${d.resolution_summary}</div>`;
      }

      return `
        <div class="${cardCls}" data-feedcard="${d.dp_id}">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:5px; margin-bottom:3px;">
            <span class="class-pill" style="font-size:8.6px; padding:1px 6px; background:rgba(234,179,8,0.18); border-color:rgba(250,204,21,0.45); color:#fef08a;">⚡ ${d.dp_id} · ${trigClk}</span>
            ${statusRightHtml}
          </div>
          ${timerBarHtml}
          <div style="font-size:9px; font-weight:800; color:#7dd3fc; margin-bottom:2px;">📻 From: ${repCall}</div>
          <div style="font-size:10.8px; font-weight:800; color:#f8fafc; margin-bottom:3px;">${d.title}</div>
          <div style="font-size:9.6px; line-height:1.36; color:#cbd5e1; background:rgba(9,15,26,0.75); padding:5px 7px; border-radius:5px; border-left:2.5px solid ${isPending ? '#facc15' : '#64748b'};">${d.tactical_dilemma}</div>
          <div>${optsHtml}</div>
          ${outcomeHtml}
        </div>
      `;
    }).join('');

    // Wire hover-to-highlight on cards & options, and 1-click executive resolution on PENDING options!
    listEl.querySelectorAll('[data-feedcard]').forEach(cardEl => {
      const dpItem = ordered.find(x => x.dp_id === cardEl.dataset.feedcard);
      if (!dpItem) return;
      cardEl.addEventListener('pointerenter', () => {
        const repIdx = (currentReq?.scenario?.units || []).findIndex(u => u.unit_id === dpItem.reporting_unit_id);
        setMapActionHighlight({
          unitIndices: repIdx >= 0 ? [repIdx] : [],
          targetWorldXY: (dpItem.target_x_m > 1 || dpItem.target_y_m > 1) ? [dpItem.target_x_m, dpItem.target_y_m] : null,
          label: `⚡ ${dpItem.dp_id}: ${dpItem.title.slice(0, 38)}`,
        });
      });
      cardEl.addEventListener('pointerleave', () => setMapActionHighlight(null));
    });

    listEl.querySelectorAll('.dp-feed-opt:not([disabled])').forEach(optBtn => {
      optBtn.addEventListener('pointerenter', () => {
        const dpItem = ordered.find(x => x.dp_id === optBtn.dataset.dpid);
        const spec = resolveActionHighlightFromText(`${optBtn.textContent} ${optBtn.dataset.frago}`);
        if (dpItem && (dpItem.target_x_m > 1 || dpItem.target_y_m > 1) && !spec.targetWorldXY) {
          spec.targetWorldXY = [dpItem.target_x_m, dpItem.target_y_m];
        }
        setMapActionHighlight(spec);
      });
      optBtn.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        const dpId = optBtn.dataset.dpid || '';
        const optId = optBtn.dataset.optid || '';
        const fragoCmd = optBtn.dataset.frago || '';
        setMapActionHighlight(null);
        battleAudio.playUiPing(1120);
        await submitLiveOrder({
          order_kind: 'DECISION_POINT_FRAGO',
          decision_id: dpId,
          option_id: optId,
          frago_text: fragoCmd,
        });
      });
    });
  } else {
    // Structure unchanged: update live countdown timers smoothly in-place without rebuilding DOM!
    pendingItems.forEach(d => {
      if (!d.has_expiry) return;
      const secs = Math.max(1, Math.ceil(d.remaining_real_sec || 0));
      const pct = Math.max(2, Math.min(100, d.progress_pct || 0));
      const txtEl = listEl.querySelector(`.dp-live-timer-txt[data-dpid="${d.dp_id}"]`);
      if (txtEl) {
        txtEl.textContent = `⏱️ ${secs}s`;
        txtEl.style.color = secs <= 6 ? '#f87171' : '#fde047';
      }
      const fillEl = listEl.querySelector(`.dp-live-timer-fill[data-dpid="${d.dp_id}"]`);
      if (fillEl) {
        fillEl.style.width = `${pct.toFixed(1)}%`;
        fillEl.style.background = secs <= 6
          ? 'linear-gradient(90deg, #ef4444, #f97316)'
          : 'linear-gradient(90deg, #facc15, #34d399)';
      }
    });
  }
}

// ============================================================================
// v10.2 — Hierarchical 3-Tier Battle Plans Library Controller
//   1. Strategic Battle (Blue vs Red + Strategically Important Area of Operations)
//   2. Permutations of Enemy Size & Operational Dispositions
//   3. Ranked Battle Plans in Decreasing Order of Expected Success Rate
// ============================================================================

function diffTierNumberFromLabel(lbl) {
  const u = String(lbl || 'MODERATE').toUpperCase();
  if (u.includes('EXTREME')) return 5;
  if (u.includes('VERY HIGH')) return 4;
  if (u.includes('HIGH')) return 3;
  if (u.includes('LOW')) return 1;
  return 2;
}

function getSelectedLibraryBattle() {
  if (!battlePlansLibrary.length) return null;
  return battlePlansLibrary.find(b => b.battle_id === bplSelectedBattleId) || battlePlansLibrary[0];
}

function getSelectedLibraryPermutation(battle = getSelectedLibraryBattle()) {
  if (!battle || !Array.isArray(battle.enemy_permutations) || !battle.enemy_permutations.length) {
    return null;
  }
  return (
    battle.enemy_permutations.find(p => p.permutation_id === bplSelectedPermId) ||
    battle.enemy_permutations[1] ||
    battle.enemy_permutations[0]
  );
}

function setStep1LibraryTabMode(mode) {
  bplStep1Mode = mode === 'custom' ? 'custom' : 'library';
  document.getElementById('btnStep1TabLibrary')?.classList.toggle('active', bplStep1Mode === 'library');
  document.getElementById('btnStep1TabCustom')?.classList.toggle('active', bplStep1Mode === 'custom');
  const libPane = document.getElementById('step1LibraryBrowserPane');
  const custPane = document.getElementById('step1CustomForcesPane');
  if (libPane) libPane.style.display = bplStep1Mode === 'library' ? 'block' : 'none';
  if (custPane) custPane.style.display = bplStep1Mode === 'custom' ? 'block' : 'none';
}

function initBattlePlansLibraryUi() {
  if (!battlePlansLibrary.length) return;
  const firstBattle = getSelectedLibraryBattle();
  if (firstBattle) {
    bplSelectedBattleId = firstBattle.battle_id;
    const perm = getSelectedLibraryPermutation(firstBattle);
    if (perm) {
      bplSelectedPermId = perm.permutation_id;
      if (perm.ranked_plans?.length) {
        bplSelectedTemplateId = perm.ranked_plans[0].template_id;
      }
    }
  }
  setStep1LibraryTabMode('library');
  renderBattlePlansLibraryStep1();
  syncWizardControlsFromLibrarySelection();
}

function syncWizardControlsFromLibrarySelection() {
  const battle = getSelectedLibraryBattle();
  const perm = getSelectedLibraryPermutation(battle);
  if (!battle || !perm) return;

  bsPosture = Number(perm.mission_posture ?? 0);
  document.querySelectorAll('[data-bsposture]').forEach(b => {
    b.classList.toggle('on', Number(b.dataset.bsposture) === bsPosture);
  });

  const sortedPlans = [...(perm.ranked_plans || [])].sort(
    (a, b) => (b.expected_success_rate || 0) - (a.expected_success_rate || 0)
  );
  const chosenPlan = sortedPlans.find(p => p.template_id === bplSelectedTemplateId);
  const targetRole = chosenPlan
    ? Number(chosenPlan.recommended_role ?? battle.default_command_role ?? 3)
    : Number(battle.default_command_role ?? 3);
  if (!userExplicitlyPickedRole) {
    bsCommandRole = targetRole;
  }
  document.querySelectorAll('[data-bsrole]').forEach(b => {
    b.classList.toggle('active', Number(b.dataset.bsrole) === bsCommandRole);
  });

  const bsTheater = document.getElementById('bsTheaterSelect');
  const bsBlueNat = document.getElementById('bsBlueNationSelect');
  const bsRedNat = document.getElementById('bsRedNationSelect');
  if (bsTheater) bsTheater.value = battle.theater_preset_id;
  if (bsBlueNat) bsBlueNat.value = battle.blue_nation_code;
  if (bsRedNat) bsRedNat.value = battle.red_nation_code;

  populateRoleMatchedUnitSelect('bsBlueUnitSelect', battle.blue_nation_code, bsCommandRole, false);
  populateRoleMatchedUnitSelect('bsRedUnitSelect', battle.red_nation_code, bsCommandRole, true);

  const rSel = document.getElementById('bsForceRatioSelect');
  if (rSel && perm.force_ratio_mode) rSel.value = perm.force_ratio_mode;

  const pSel = document.getElementById('bsEnemyPersonaSelect');
  if (pSel) pSel.value = String(perm.enemy_bot_persona ?? 4);

  const ebInp = document.getElementById('bsEnemyBattlePlanInput');
  if (ebInp) ebInp.value = perm.enemy_battle_plan || '';

  const sSel = document.getElementById('bsStrategySelect');
  if (sSel) {
    const stratVal = bplSelectedTemplateId === 'from_scratch'
      ? 'from_scratch'
      : (chosenPlan?.template_id || sortedPlans[0]?.template_id || 'flanking_hook');
    // Ensure option exists in hidden #bsStrategySelect
    if (!Array.from(sSel.options).some(o => o.value === stratVal)) {
      const opt = document.createElement('option');
      opt.value = stratVal;
      opt.textContent = chosenPlan?.plan_name || stratVal;
      sSel.appendChild(opt);
    }
    sSel.value = stratVal;
  }

  const nameInp = document.getElementById('wizCustomPlanNameInput');
  if (nameInp) nameInp.dataset.userEdited = '0';

  markStep1Dirty();
  updateBattleSetupDoctrinePreview();
}

function renderBattlePlansLibraryStep1() {
  const bGrid = document.getElementById('bplBattlesGrid');
  const pGrid = document.getElementById('bplPermutationsGrid');
  const rList = document.getElementById('bplRankedPlansList');
  if (!bGrid || !pGrid || !rList || !battlePlansLibrary.length) return;

  const activeBattle = getSelectedLibraryBattle();
  const activePerm = getSelectedLibraryPermutation(activeBattle);
  if (!activeBattle || !activePerm) return;

  // 1. Render Strategic Battles (Blue vs Red + Strategic Area of Operations)
  bGrid.innerHTML = battlePlansLibrary.map(b => {
    const isAct = b.battle_id === activeBattle.battle_id;
    return `
      <button type="button" class="bpl-battle-card ${isAct ? 'active' : ''}" data-bplbattle="${b.battle_id}" title="${b.strategic_ao_name}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; width:100%;">
          <span style="font-size:12.5px;">${b.icon || '⚔️'}</span>
          <span style="font-family:var(--mono); font-size:8.6px; font-weight:900; color:${isAct ? '#fef08a' : '#7dd3fc'};">${b.blue_nation_code} vs ${b.red_nation_code}</span>
        </div>
        <div style="font-size:10px; font-weight:900; color:#f8fafc; line-height:1.25;">${b.title}</div>
        <div style="font-size:8.6px; color:#94a3b8; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; width:100%;">📍 ${b.strategic_ao_name}</div>
      </button>
    `;
  }).join('');

  const teamsChip = document.getElementById('bplSelectedTeamsChip');
  if (teamsChip) {
    teamsChip.textContent = `🟦 ${activeBattle.blue_team_label} vs 🟥 ${activeBattle.red_team_label}`;
  }
  const aoSig = document.getElementById('bplAoSignificanceBanner');
  if (aoSig) {
    aoSig.innerHTML = `📍 <b style="color:#7dd3fc;">${activeBattle.strategic_ao_name}:</b> ${activeBattle.strategic_significance}`;
  }

  // 2. Render Permutations of Enemy Force Size & Operational Dispositions
  const perms = activeBattle.enemy_permutations || [];
  pGrid.innerHTML = perms.map((perm, idx) => {
    const isAct = perm.permutation_id === activePerm.permutation_id;
    const tier = diffTierNumberFromLabel(perm.enemy_difficulty_label);
    const postureTag = Number(perm.mission_posture) === 1 ? '🛡️ DEFEND' : '⚔️ ATTACK';
    return `
      <button type="button" class="bpl-perm-card ${isAct ? 'active' : ''}" data-bplperm="${perm.permutation_id}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; width:100%;">
          <span style="font-family:var(--mono); font-size:8.4px; font-weight:900; color:#fde047;">#${idx + 1} · ${postureTag}</span>
          <span class="diff-badge diff-tier-${tier}" style="font-size:8px; padding:1px 5px;">${perm.enemy_difficulty_label} ${Number(perm.difficulty_multiplier || 1).toFixed(2)}×</span>
        </div>
        <div style="font-size:9.3px; font-weight:900; color:#fca5a5;">🟥 ${perm.enemy_size_badge}</div>
        <div style="font-size:9.5px; font-weight:800; color:#f1f5f9; line-height:1.25;">${perm.enemy_disposition_title}</div>
      </button>
    `;
  }).join('');

  const diffChip = document.getElementById('bplSelectedPermDiffChip');
  if (diffChip) {
    const tNum = diffTierNumberFromLabel(activePerm.enemy_difficulty_label);
    diffChip.className = `diff-badge diff-tier-${tNum}`;
    diffChip.textContent = `${activePerm.enemy_difficulty_label} ${Number(activePerm.difficulty_multiplier || 1).toFixed(2)}× SCORE WEIGHT`;
  }
  const g2Brief = document.getElementById('bplG2DispositionBrief');
  if (g2Brief) {
    g2Brief.innerHTML = `🟥 <b>G2 ENEMY SIZE &amp; DISPOSITION (${activePerm.enemy_size_badge}):</b> ${activePerm.g2_disposition_brief}`;
  }

  // 3. Render Ranked Battle Plans in Strictly Decreasing Order of Expected Success Rate!
  const sortedPlans = [...(activePerm.ranked_plans || [])].sort(
    (a, b) => (b.expected_success_rate || 0) - (a.expected_success_rate || 0)
  );
  if (
    bplSelectedTemplateId !== 'from_scratch' &&
    !sortedPlans.some(p => p.template_id === bplSelectedTemplateId)
  ) {
    bplSelectedTemplateId = sortedPlans[0]?.template_id || 'flanking_hook';
  }

  const plansHtml = sortedPlans.map((p, idx) => {
    const rankNum = idx + 1;
    const isAct = bplSelectedTemplateId === p.template_id;
    const winPct = Math.round((p.expected_success_rate || 0) * 100);
    const lossPct = Number(p.expected_friendly_loss_pct || 15).toFixed(1);
    const barCol = winPct >= 80
      ? 'linear-gradient(90deg, #10b981, #34d399)'
      : (winPct >= 65 ? 'linear-gradient(90deg, #0284c7, #38bdf8)' : 'linear-gradient(90deg, #ea580c, #facc15)');
    const pctCol = winPct >= 80 ? '#6ee7b7' : (winPct >= 65 ? '#7dd3fc' : '#fdba74');
    const medal = rankNum === 1 ? '🥇 #1' : (rankNum === 2 ? '🥈 #2' : (rankNum === 3 ? '🥉 #3' : `#${rankNum}`));
    const tagsHtml = (p.capability_tags || []).map(t => `<span class="bpl-tag-chip">${t}</span>`).join('');
    return `
      <div class="bpl-plan-card ${isAct ? 'active' : ''}" data-bplplan="${p.template_id}">
        <div style="text-align:center;">
          <div style="font-family:var(--mono); font-size:11.5px; font-weight:900; color:${rankNum === 1 ? '#fef08a' : '#cbd5e1'};">${medal}</div>
          ${rankNum === 1 ? '<div style="font-size:8px; font-weight:900; color:#34d399; margin-top:1px;">TOP WIN %</div>' : ''}
        </div>
        <div style="min-width:0;">
          <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:2px;">
            <span class="class-pill" style="font-size:8.4px; padding:1px 6px; background:rgba(234,179,8,0.2); border-color:#facc15; color:#fef08a;">${p.codename || 'OPLAN'}</span>
            <span style="font-size:10.6px; font-weight:900; color:#f8fafc;">${p.plan_name}</span>
            <span style="font-size:8.6px; font-weight:800; color:#a7f3d0;">${p.expected_tempo_badge || ''}</span>
          </div>
          <div style="font-size:9.4px; color:#cbd5e1; line-height:1.32; margin-bottom:4px;">${p.why_it_works}</div>
          <div style="display:flex; flex-wrap:wrap; gap:4px;">${tagsHtml}</div>
        </div>
        <div style="text-align:right;">
          <div style="font-family:var(--mono); font-size:17px; font-weight:900; color:${pctCol}; line-height:1;">${winPct}%</div>
          <div style="font-size:8.1px; font-weight:900; color:#94a3b8; letter-spacing:0.04em;">EXPECTED WIN</div>
          <div class="bpl-prob-track"><div style="width:${winPct}%; height:100%; background:${barCol};"></div></div>
          <div style="font-family:var(--mono); font-size:8.3px; color:#cbd5e1; margin-top:3px;">Est. Loss ~${lossPct}%</div>
        </div>
      </div>
    `;
  }).join('');

  const isScratchAct = bplSelectedTemplateId === 'from_scratch';
  const scratchCardHtml = `
    <div class="bpl-plan-card scratch-card ${isScratchAct ? 'active' : ''}" data-bplplan="from_scratch">
      <div style="text-align:center; font-size:18px;">✏️</div>
      <div>
        <div style="font-size:10.5px; font-weight:900; color:#fef08a;">Create Custom Battle Plan From Scratch (Blank OPORD)</div>
        <div style="font-size:9.3px; color:#cbd5e1; line-height:1.3;">Stage all ${activeBattle.blue_nation_code} formations in Assembly Areas against <b>${activePerm.enemy_size_badge} — ${activePerm.enemy_disposition_title}</b> and plot your own unit missions!</div>
      </div>
      <div style="text-align:right;">
        <span class="origin-badge origin-FROM_SCRATCH">✏️ CUSTOM</span>
        <div style="font-size:8.3px; color:#fde047; margin-top:4px; font-weight:800;">${Number(activePerm.difficulty_multiplier || 1).toFixed(2)}× Score Mult</div>
      </div>
    </div>
  `;

  rList.innerHTML = plansHtml + scratchCardHtml;

  // Bind click events across all 3 tiers
  bGrid.querySelectorAll('[data-bplbattle]').forEach(btn => {
    btn.addEventListener('click', () => {
      const nextId = btn.dataset.bplbattle;
      if (nextId === bplSelectedBattleId) return;
      bplSelectedBattleId = nextId;
      const nb = getSelectedLibraryBattle();
      const defPerm = nb?.enemy_permutations?.[1] || nb?.enemy_permutations?.[0];
      if (defPerm) {
        bplSelectedPermId = defPerm.permutation_id;
        if (bplSelectedTemplateId !== 'from_scratch') {
          bplSelectedTemplateId = defPerm.ranked_plans?.[0]?.template_id || 'flanking_hook';
        }
      }
      renderBattlePlansLibraryStep1();
      syncWizardControlsFromLibrarySelection();
      battleAudio.playUiPing(940);
    });
  });

  pGrid.querySelectorAll('[data-bplperm]').forEach(btn => {
    btn.addEventListener('click', () => {
      bplSelectedPermId = btn.dataset.bplperm;
      const np = getSelectedLibraryPermutation(activeBattle);
      if (np && bplSelectedTemplateId !== 'from_scratch') {
        bplSelectedTemplateId = np.ranked_plans?.[0]?.template_id || 'flanking_hook';
      }
      renderBattlePlansLibraryStep1();
      syncWizardControlsFromLibrarySelection();
      battleAudio.playUiPing(980);
    });
  });

  rList.querySelectorAll('[data-bplplan]').forEach(card => {
    card.addEventListener('click', () => {
      bplSelectedTemplateId = card.dataset.bplplan;
      renderBattlePlansLibraryStep1();
      syncWizardControlsFromLibrarySelection();
      battleAudio.playUiPing(1040);
    });
    card.addEventListener('dblclick', async () => {
      bplSelectedTemplateId = card.dataset.bplplan;
      syncWizardControlsFromLibrarySelection();
      await advanceWizardStep1ToStep2();
    });
  });
}

function findMatchingLibraryPermutationForCurrentSetup() {
  if (!battlePlansLibrary.length) return null;
  if (bplStep1Mode === 'library') {
    const b = getSelectedLibraryBattle();
    const p = getSelectedLibraryPermutation(b);
    if (b && p) return { battle: b, perm: p };
  }
  const th = document.getElementById('bsTheaterSelect')?.value || '';
  const bCode = document.getElementById('bsBlueNationSelect')?.value || '';
  const rCode = document.getElementById('bsRedNationSelect')?.value || '';
  const ratio = document.getElementById('bsForceRatioSelect')?.value || 'doctrinal_3_to_1';
  const persona = Number(document.getElementById('bsEnemyPersonaSelect')?.value ?? 4);
  const matchedBattle =
    battlePlansLibrary.find(b => b.theater_preset_id === th && b.blue_nation_code === bCode && b.red_nation_code === rCode) ||
    battlePlansLibrary.find(b => b.theater_preset_id === th) ||
    battlePlansLibrary[0];
  if (!matchedBattle) return null;
  const perms = matchedBattle.enemy_permutations || [];
  const matchedPerm =
    perms.find(p => Number(p.mission_posture) === bsPosture && Number(p.enemy_bot_persona) === persona && p.force_ratio_mode === ratio) ||
    perms.find(p => Number(p.mission_posture) === bsPosture && Number(p.enemy_bot_persona) === persona) ||
    perms.find(p => Number(p.mission_posture) === bsPosture) ||
    perms[0];
  return matchedPerm ? { battle: matchedBattle, perm: matchedPerm } : null;
}

function syncStep3RankedLibraryPlansSelect() {
  const wizSel = document.getElementById('wizPlanStrategySelect');
  if (!wizSel) return;
  const ctx = findMatchingLibraryPermutationForCurrentSetup();
  if (!ctx || !ctx.perm?.ranked_plans?.length) return;
  const curVal = document.getElementById('bsStrategySelect')?.value || wizSel.value;
  const sorted = [...ctx.perm.ranked_plans].sort(
    (a, b) => (b.expected_success_rate || 0) - (a.expected_success_rate || 0)
  );
  const opts = sorted.map((p, i) => {
    const pct = Math.round((p.expected_success_rate || 0) * 100);
    return `<option value="${p.template_id}">#${i + 1} [${pct}% Win] ${p.codename} — ${p.plan_name}</option>`;
  });
  opts.push(`<option value="from_scratch">✏️ Blank OPORD — Create Battle Plan From Scratch</option>`);
  wizSel.innerHTML = opts.join('');
  if (Array.from(wizSel.options).some(o => o.value === curVal)) {
    wizSel.value = curVal;
  }
}

function updateStep3ExpectedWinBadge() {
  const chip = document.getElementById('wizPlanExpectedWinChip');
  if (!chip) return;
  const stratVal = document.getElementById('wizPlanStrategySelect')?.value || document.getElementById('bsStrategySelect')?.value || '';
  if (stratVal === 'from_scratch' || currentReq?.plan?.plan_origin === 'FROM_SCRATCH') {
    chip.textContent = '✏️ CUSTOM FROM-SCRATCH PLAN';
    chip.style.borderColor = '#facc15';
    chip.style.color = '#fef08a';
    return;
  }
  const ctx = findMatchingLibraryPermutationForCurrentSetup();
  const planEntry = ctx?.perm?.ranked_plans?.find(p => p.template_id === stratVal);
  if (planEntry) {
    const pct = Math.round((planEntry.expected_success_rate || 0) * 100);
    chip.textContent = `RANK #${planEntry.rank} · ${pct}% EXP. WIN · ~${Number(planEntry.expected_friendly_loss_pct || 14).toFixed(0)}% LOSS`;
    chip.style.borderColor = pct >= 80 ? '#34d399' : (pct >= 65 ? '#38bdf8' : '#fb923c');
    chip.style.color = pct >= 80 ? '#6ee7b7' : (pct >= 65 ? '#bae6fd' : '#fed7aa');
  } else {
    chip.textContent = 'LIBRARY PLAN READY';
  }
}

// ============================================================================
// v10.3 — Higher-Command Text-to-Video & Text-to-Audio VTC Briefing Wiring
//         (Step 2 Mission Storyline & Post-Battle After-Action Review)
// ============================================================================

function syncBriefingVoiceControls() {
  const on = commandBriefingEngine.autoVoiceEnabled;
  const c1 = document.getElementById('chkWizBriefAutoVoice');
  const c2 = document.getElementById('chkAarBriefAutoVoice');
  const c3 = document.getElementById('chkHqPreBattleAutoVoice');
  if (c1) c1.checked = on;
  if (c2) c2.checked = on;
  if (c3) c3.checked = on;

  const vPref = commandBriefingEngine.voicePreference || 'neutral';
  const s1 = document.getElementById('wizBriefVoiceSelect');
  const s2 = document.getElementById('aarBriefVoiceSelect');
  const s3 = document.getElementById('hqPreBattleVoiceSelect');
  if (s1) s1.value = vPref;
  if (s2) s2.value = vPref;
  if (s3) s3.value = vPref;
}
syncBriefingVoiceControls();

['chkWizBriefAutoVoice', 'chkAarBriefAutoVoice', 'chkHqPreBattleAutoVoice'].forEach(id => {
  document.getElementById(id)?.addEventListener('change', (e) => {
    commandBriefingEngine.setAutoVoiceEnabled(e.target.checked);
    syncBriefingVoiceControls();
  });
});

document.getElementById('wizBriefVoiceSelect')?.addEventListener('change', (e) => {
  commandBriefingEngine.setVoicePreference(e.target.value);
  syncBriefingVoiceControls();
  startStorylineVideoBriefing(true);
});

document.getElementById('hqPreBattleVoiceSelect')?.addEventListener('change', (e) => {
  commandBriefingEngine.setVoicePreference(e.target.value);
  syncBriefingVoiceControls();
  startPreBattleHigherHqVideoBriefing(true);
});

document.getElementById('aarBriefVoiceSelect')?.addEventListener('change', (e) => {
  commandBriefingEngine.setVoicePreference(e.target.value);
  syncBriefingVoiceControls();
  if (latestAarBriefCtx) startAarVideoDebriefing(latestAarBriefCtx, true);
});

document.getElementById('btnWizBriefPlay')?.addEventListener('click', () => {
  commandBriefingEngine.togglePlayPause();
});
document.getElementById('btnWizBriefReplay')?.addEventListener('click', () => {
  commandBriefingEngine.replay();
});
document.getElementById('btnWizBriefSaveVideo')?.addEventListener('click', async () => {
  setBanner('🎬 Recording Higher-Command Storyline VTC Video + Voice (.webm)…');
  await commandBriefingEngine.recordAndDownloadVideoClip('cardinal_storyline_briefing');
  setTimeout(() => setBanner(''), 4200);
});

document.getElementById('btnAarBriefPlay')?.addEventListener('click', () => {
  commandBriefingEngine.togglePlayPause();
});
document.getElementById('btnAarBriefReplay')?.addEventListener('click', () => {
  commandBriefingEngine.replay();
});
document.getElementById('btnAarBriefSaveVideo')?.addEventListener('click', async () => {
  setBanner('🎬 Recording Directing-Staff AAR Video + Voice Debrief (.webm)…');
  await commandBriefingEngine.recordAndDownloadVideoClip('cardinal_aar_debrief');
  setTimeout(() => setBanner(''), 4200);
});

document.getElementById('btnHqPreBattlePlay')?.addEventListener('click', () => {
  commandBriefingEngine.togglePlayPause();
});
document.getElementById('btnHqPreBattleReplay')?.addEventListener('click', () => {
  commandBriefingEngine.replay();
});

function startPreBattleHigherHqVideoBriefing(forcePlay = true) {
  const cv = document.getElementById('hqPreBattleVideoCanvas');
  if (!cv || !currentReq?.scenario) return;
  const sc = currentReq.scenario;
  const sl = sc.storyline || {};
  const codename = sl.operation_codename || 'OP SPEARHEAD';
  const dlStr = sl.consolidation_deadline_sec > 0 ? formatDeadlineClock(sl.consolidation_deadline_sec) : 'H+00:30';
  const narrative = sl.storyline_narrative || sc.description || 'Our forward elements are in position and awaiting your execution order.';
  const objText = sl.primary_objective || sc.opord?.mission_statement || 'Seize and secure the primary objective.';
  const dlRisk = sl.deadline_consequence || 'Enemy reserves will fortify the sector beyond our initial assumptions.';
  const blueCode = sc.blue_nation_code || document.getElementById('bsBlueNationSelect')?.value || 'SGP';
  const strat = currentReq.plan?.template_id || document.getElementById('wizPlanStrategySelect')?.value || '';
  const isDefend = Number(sc.mission_posture || 0) === 1;
  const useSgSpeech = commandBriefingEngine.isSingaporeVoiceActive(blueCode);

  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setTxt('hqPreBattleCodename', codename);
  setTxt('hqPreBattleCoaBadge', currentReq.plan?.coa_name || 'APPROVED COA');
  setTxt('hqPreBattleDeadlineChip', `⏳ Critical Deadline: ${dlStr}`);
  setTxt('hqPreBattleNarrative', narrative);
  setTxt('hqPreBattleObjective', objText);
  setTxt('hqPreBattleDeadlineRisk', `${dlStr} — ${dlRisk}`);

  const segments = useSgSpeech
    ? buildSingaporeSafStorylineSegments({ strat, isDefend, dlStr, narrative, objText, dlRisk })
    : buildNeutralCampaignStorylineSegments({ strat, isDefend, dlStr, narrative, objText, dlRisk });

  commandBriefingEngine.loadAndPlay({
    mode: 'storyline',
    blueNationCode: blueCode,
    isVictory: true,
    codename,
    canvas: cv,
    subtitleEl: document.getElementById('hqPreBattleSubtitleBox'),
    statusEl: document.getElementById('hqPreBattleStatusLbl'),
    playBtnEl: document.getElementById('btnHqPreBattlePlay'),
    autoPlay: forcePlay || commandBriefingEngine.autoVoiceEnabled,
    segments,
  });
}

function openHigherHqPreBattleBriefing(onCommenceFn, onBackFn) {
  const modal = document.getElementById('higherHqPreBattleModal');
  if (!modal || !currentReq?.scenario) {
    if (typeof onCommenceFn === 'function') onCommenceFn();
    return;
  }
  pendingHqBriefCommenceFn = onCommenceFn || null;
  pendingHqBriefBackFn = onBackFn || null;
  syncBriefingVoiceControls();
  modal.style.display = 'block';
  syncNativeOpenXrViewFlagsNow(true);
  startPreBattleHigherHqVideoBriefing(true);
}

document.getElementById('btnHqPreBattleBack')?.addEventListener('click', () => {
  commandBriefingEngine.stop();
  const modal = document.getElementById('higherHqPreBattleModal');
  if (modal) modal.style.display = 'none';
  const backFn = pendingHqBriefBackFn;
  pendingHqBriefBackFn = null;
  pendingHqBriefCommenceFn = null;
  if (typeof backFn === 'function') backFn();
  syncNativeOpenXrViewFlagsNow(true);
});

document.getElementById('btnCommenceBattleAfterBriefing')?.addEventListener('click', async () => {
  const btn = document.getElementById('btnCommenceBattleAfterBriefing');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Launching Operation…'; }
  try {
    commandBriefingEngine.stop();
    const modal = document.getElementById('higherHqPreBattleModal');
    if (modal) modal.style.display = 'none';
    const commenceFn = pendingHqBriefCommenceFn;
    pendingHqBriefCommenceFn = null;
    pendingHqBriefBackFn = null;
    syncNativeOpenXrViewFlagsNow(true);
    if (typeof commenceFn === 'function') {
      await commenceFn();
    } else {
      await controlLiveGame('LAUNCH', playbackSpeed);
    }
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '⚔️ COMMENCE OPERATION (H-HOUR) →'; }
  }
});

function buildSingaporeSafStorylineSegments({ strat, isDefend, dlStr, narrative, objText, dlRisk }) {
  if (isDefend) {
    return [
      {
        spokenText: 'Morning Commanders, listen up. Right now opposing forces are pushing a three-to-one combined-arms assault straight towards our sector before Theatre HQ can move up our reserves.',
        captionText: narrative,
      },
      {
        spokenText: 'Your mission is crystal clear. Hold your ground at Objective Bastion, use your dug-in kill-zones and artillery properly, and keep their lead armour outside our inner line.',
        captionText: `Objective: ${objText}`,
      },
      {
        spokenText: `Hold steady past ${dlStr} and our relief Q R F arrives automatically. Let them break through before that, and they will throw in their second-echelon armour. Steady on the ground, look after your men, carry on.`,
        captionText: `Deadline (${dlStr}): ${dlRisk}`,
      },
    ];
  }

  if (strat === 'saf_dis_drone_coup_de_main') {
    return [
      {
        spokenText: 'Morning Commanders, listen up. Right now across Johor Strait, opposing forces have wired the Causeway and deployed Astros rockets and armour deep inside Kluang.',
        captionText: narrative,
      },
      {
        spokenText: 'We are not going to fight street by street inside Johor Bahru. D I S will black out their command network first, while our drones and High-Mars knock out their deep rockets, and our brigades hook round Tanjong Kupang and Pasir Gudang to secure Northern Gate.',
        captionText: `Objective: ${objText}`,
      },
      {
        spokenText: `Watch your timing carefully. You must settle this objective before ${dlStr}, cannot let them dig in and bring up reserve armour, understand? Send your rekki out early, look after your men, carry on.`,
        captionText: `Deadline (${dlStr}): ${dlRisk}`,
      },
    ];
  }

  if (strat === 'saf_mrcv_maritime_hook' || strat === 'west_coastal_hook') {
    return [
      {
        spokenText: 'Morning Commanders, listen up. Opposing forces have massed heavy defences along the southern Causeway neck, expecting a frontal crossing.',
        captionText: narrative,
      },
      {
        spokenText: 'We will fix their front along Highway Two, while R S N M R C V motherships and stealth frigates cover a three-brigade amphibious left hook sweeping up the Malacca coast into Northern Gate.',
        captionText: `Objective: ${objText}`,
      },
      {
        spokenText: `You must turn their western flank and lock down Northern Gate before ${dlStr}, cannot give them time to swing their inland armour west, understand? Keep your tempo sharp, carry on.`,
        captionText: `Deadline (${dlStr}): ${dlRisk}`,
      },
    ];
  }

  if (strat === 'saf_air_land_vertical_coup') {
    return [
      {
        spokenText: 'Morning Commanders, listen up. Right behind our F thirty-five B and High-Mars suppression strikes, R S A F Chinooks and Apaches are inserting Twenty-First Division Guards straight onto the Senai Kulai choke-point.',
        captionText: narrative,
      },
      {
        spokenText: 'Cut off their frontline belt from inland supplies, push Forty-Eighth S A R Leopard and Hunter armour rapidly across the Strait to link up, and secure Northern Gate.',
        captionText: `Objective: ${objText}`,
      },
      {
        spokenText: `Armoured link-up must happen before ${dlStr} — drag beyond that and heavy reserve armour closes in on our airhead, understand? Move fast, keep your fires tight, carry on.`,
        captionText: `Deadline (${dlStr}): ${dlRisk}`,
      },
    ];
  }

  if (strat === 'saf_killweb_riposte') {
    return [
      {
        spokenText: 'Morning Commanders, listen up. Phase One is force preservation — not a single S A F soldier enters the crossing kill-zone until enemy fires are broken.',
        captionText: narrative,
      },
      {
        spokenText: 'Under our Aster-Thirty and R S N Formidable dual air-defence dome, use D I S electronic warfare, loitering drones, and High-Mars strikes to smash their artillery first, then launch our dual-axis armoured riposte into Northern Gate.',
        captionText: `Objective: ${objText}`,
      },
      {
        spokenText: `Once their guns go quiet, punch across decisively and secure the objective before ${dlStr}, cannot let them rebuild Belt Two bunkers, understand? Steady on the trigger, carry on.`,
        captionText: `Deadline (${dlStr}): ${dlRisk}`,
      },
    ];
  }

  if (strat === 'sg_total_strait_campaign') {
    return [
      {
        spokenText: 'Morning Commanders, listen up. Full hostilities have broken out across Johor Strait, with causeways rigged and second-belt rocket and armour reserves moving forward.',
        captionText: narrative,
      },
      {
        spokenText: 'Phase One, push across Johor Strait under heavy smoke and suppression. Phase Two, break out north and up the western coast to secure Northern Gate.',
        captionText: `Objective: ${objText}`,
      },
      {
        spokenText: `Window is tight — settle Northern Gate before ${dlStr}, cannot let their Theatre Armour Division seal the interior, understand? Send rekki early, look after your men, carry on.`,
        captionText: `Deadline (${dlStr}): ${dlRisk}`,
      },
    ];
  }

  // General Singaporean SAF Commander conversational adaptation for any custom/global mission
  return [
    {
      spokenText: `Morning Commanders, listen up. Ground situation right now: ${narrative}`,
      captionText: narrative,
    },
    {
      spokenText: `Your mission on this bound is very clear. ${objText}`,
      captionText: `Objective: ${objText}`,
    },
    {
      spokenText: `Watch your timeline carefully — settle this objective before ${dlStr}, cannot let them dig in and consolidate, understand? Send your rekki forward early, look after your men, carry on.`,
      captionText: `Deadline (${dlStr}): ${dlRisk}`,
    },
  ];
}

function buildNeutralCampaignStorylineSegments({ strat, isDefend, dlStr, narrative, objText, dlRisk }) {
  if (isDefend) {
    return [
      {
        spokenText: 'Commanders, opposing forces have launched a three-to-one combined-arms offensive toward your sector ahead of Theater reserve arrival.',
        captionText: narrative,
      },
      {
        spokenText: 'Your orders are to hold Objective Bastion, leverage your prepared kill-zones and indirect fires, and break their lead armor outside the inner perimeter.',
        captionText: `Objective: ${objText}`,
      },
      {
        spokenText: `Hold the line past ${dlStr} until our relief quick reaction force arrives. Do not allow an early breach that draws in their second-echelon armor.`,
        captionText: `Deadline (${dlStr}): ${dlRisk}`,
      },
    ];
  }

  if (strat === 'saf_dis_drone_coup_de_main') {
    return [
      {
        spokenText: 'Commanders, across the Johor Strait, opposing forces have rigged the Causeway and positioned Astros rocket batteries and armored reserves in depth around Kluang.',
        captionText: narrative,
      },
      {
        spokenText: 'We will bypass urban fighting inside Johor Bahru. Digital and Intelligence forces will disrupt their command network while drones and High-Mars neutralize their deep rocket artillery, allowing our brigades to envelop via Tanjung Kupang and Pasir Gudang into Northern Gate.',
        captionText: `Objective: ${objText}`,
      },
      {
        spokenText: `Operational tempo is critical. Secure Objective Northern Gate before ${dlStr}, ahead of enemy reserve consolidation. Push forward reconnaissance early and execute cleanly.`,
        captionText: `Deadline (${dlStr}): ${dlRisk}`,
      },
    ];
  }

  if (strat === 'saf_mrcv_maritime_hook' || strat === 'west_coastal_hook') {
    return [
      {
        spokenText: 'Commanders, opposing forces have concentrated heavy defenses along the central Causeway corridor, anticipating a frontal assault.',
        captionText: narrative,
      },
      {
        spokenText: 'Our central force will fix their front along Highway Two, while offshore naval motherships and stealth frigates protect a three-brigade western coastal left hook advancing up the inland coastal highway into Northern Gate.',
        captionText: `Objective: ${objText}`,
      },
      {
        spokenText: `Turn their western flank and secure Northern Gate before ${dlStr}, before their interior armored reserves can reorient west.`,
        captionText: `Deadline (${dlStr}): ${dlRisk}`,
      },
    ];
  }

  if (strat === 'saf_air_land_vertical_coup') {
    return [
      {
        spokenText: 'Commanders, immediately behind our F thirty-five B and High-Mars suppression strikes, Chinook and Apache formations are inserting Guards forces onto the Senai Kulai choke-point.',
        captionText: narrative,
      },
      {
        spokenText: 'Isolate their frontline belt from inland supplies, advance Leopard and Hunter armored brigades rapidly across the Strait to link up, and seize Northern Gate.',
        captionText: `Objective: ${objText}`,
      },
      {
        spokenText: `Complete the armored link-up and consolidate the objective before ${dlStr}, ahead of enemy armored counter-concentration.`,
        captionText: `Deadline (${dlStr}): ${dlRisk}`,
      },
    ];
  }

  if (strat === 'saf_killweb_riposte') {
    return [
      {
        spokenText: 'Commanders, Phase One prioritizes force preservation. No maneuver units enter the crossing zone until enemy long-range fires are neutralized.',
        captionText: narrative,
      },
      {
        spokenText: 'Under our dual air-defense umbrella, employ electronic warfare, loitering drones, and High-Mars precision strikes to dismantle enemy artillery, then launch our synchronized dual-axis armored riposte into Northern Gate.',
        captionText: `Objective: ${objText}`,
      },
      {
        spokenText: `Once enemy batteries are suppressed, advance decisively and secure the objective before ${dlStr} so they cannot reconstitute their second defensive belt.`,
        captionText: `Deadline (${dlStr}): ${dlRisk}`,
      },
    ];
  }

  if (strat === 'sg_total_strait_campaign') {
    return [
      {
        spokenText: 'Commanders, full-scale hostilities have opened across the Johor Strait, with cross-strait causeways rigged and second-belt rocket and armor reserves mobilizing in depth.',
        captionText: narrative,
      },
      {
        spokenText: 'In Phase One, breach and force the Strait bridgeheads under multi-spectral smoke and air-defense suppression. In Phase Two, break out north and along the western coastal corridor to seize Northern Gate.',
        captionText: `Objective: ${objText}`,
      },
      {
        spokenText: `The operational window is narrow. Secure Northern Gate before ${dlStr}, before theater armor reserves seal the interior.`,
        captionText: `Deadline (${dlStr}): ${dlRisk}`,
      },
    ];
  }

  if (!narrative && !objText) return [];
  return [
    {
      spokenText: `Commanders, here is the current operational situation. ${narrative}`,
      captionText: `${narrative}`,
    },
    {
      spokenText: `Your primary mission is clear. ${objText}`,
      captionText: `Objective: ${objText}`,
    },
    {
      spokenText: `Maintain strict operational tempo and decide this objective before ${dlStr}. Beyond that deadline, ${dlRisk.charAt(0).toLowerCase()}${dlRisk.slice(1)} Execute your plan with precision.`,
      captionText: `Deadline (${dlStr}): ${dlRisk}`,
    },
  ];
}

function startStorylineVideoBriefing(forcePlay = false) {
  const cv = document.getElementById('wizBriefingVideoCanvas');
  if (!cv || !currentReq?.scenario) return;
  const sc = currentReq.scenario;
  const sl = sc.storyline || {};
  const codename = sl.operation_codename || 'OP SPEARHEAD';
  const dlStr = sl.consolidation_deadline_sec > 0 ? formatDeadlineClock(sl.consolidation_deadline_sec) : 'H+00:30';
  const narrative = sl.storyline_narrative || sc.description || 'Our forward elements are in position and awaiting your execution order.';
  const objText = sl.primary_objective || sc.opord?.mission_statement || 'Seize and secure the primary objective.';
  const dlRisk = sl.deadline_consequence || 'Enemy reserves will fortify the sector beyond our initial assumptions.';
  const blueCode = document.getElementById('bsBlueNationSelect')?.value || 'SGP';
  const strat = document.getElementById('wizPlanStrategySelect')?.value || document.getElementById('bsStrategySelect')?.value || '';
  const isDefend = bsPosture === 1;
  const useSgSpeech = commandBriefingEngine.isSingaporeVoiceActive(blueCode);

  const segments = useSgSpeech
    ? buildSingaporeSafStorylineSegments({ strat, isDefend, dlStr, narrative, objText, dlRisk })
    : buildNeutralCampaignStorylineSegments({ strat, isDefend, dlStr, narrative, objText, dlRisk });

  commandBriefingEngine.loadAndPlay({
    mode: 'storyline',
    blueNationCode: blueCode,
    isVictory: true,
    codename,
    canvas: cv,
    subtitleEl: document.getElementById('wizBriefingSubtitleBox'),
    statusEl: document.getElementById('wizBriefingStatusLbl'),
    playBtnEl: document.getElementById('btnWizBriefPlay'),
    autoPlay: forcePlay || commandBriefingEngine.autoVoiceEnabled,
    segments,
  });
}

function startAarVideoDebriefing(ctx, forcePlay = false) {
  latestAarBriefCtx = ctx;
  const cv = document.getElementById('aarBriefingVideoCanvas');
  if (!cv) return;
  const {
    aar,
    isVictory,
    letterGrade,
    leadershipPts,
    bluePct,
    redLostPct,
    planName,
  } = ctx;
  const blueCode = document.getElementById('bsBlueNationSelect')?.value || 'SGP';
  const rawName = (
    document.getElementById('bsCommanderNameInput')?.value ||
    document.getElementById('mpCallsignInput')?.value ||
    'Commander'
  ).trim();
  const cmdrName = rawName.replace(/-\d+$/, '');
  const summary = aar?.outcome_summary || (isVictory ? 'You secured and held the objective ahead of the enemy counter-move.' : 'We ran out of time before our lead elements could consolidate the objective.');
  const lesson = aar?.primary_lesson_learned || 'Keep your fires, smoke, and flanking maneuver tightly synchronized so the defender can never recover balance.';
  const useSgSpeech = commandBriefingEngine.isSingaporeVoiceActive(blueCode);

  let segments;
  if (useSgSpeech) {
    segments = isVictory
      ? [
          {
            spokenText: `Solid effort out there, ${cmdrName}. Your execution on ${planName} was steady, sharp, and decisive.`,
            captionText: `Grade ${letterGrade} Commendation · ${Number(leadershipPts || 0).toLocaleString()} Leadership Pts`,
          },
          {
            spokenText: `${summary} You brought ${bluePct} percent of our boys home intact and knocked out ${redLostPct} percent of the opposing force — well deserved Grade ${letterGrade}.`,
            captionText: `${summary}`,
          },
          {
            spokenText: `Key takeaway from this bound: ${lesson} First-class command, well done.`,
            captionText: `Takeaway: ${lesson}`,
          },
        ]
      : [
          {
            spokenText: `Okay ${cmdrName}, sit down first — let's go through what happened on ${planName} properly.`,
            captionText: `Grade ${letterGrade} Operational Debrief · ${bluePct}% Force Intact`,
          },
          {
            spokenText: `${summary} At the end of the bound, ${bluePct} percent of our force remained standing, putting this run at Grade ${letterGrade}.`,
            captionText: `${summary}`,
          },
          {
            spokenText: `Main point to tighten up: ${lesson} Rework your fire-and-movement timing, sort out your flanks, and we go again.`,
            captionText: `Takeaway: ${lesson}`,
          },
        ];
  } else {
    segments = isVictory
      ? [
          {
            spokenText: `Well done, ${cmdrName}. Your execution of ${planName} was decisive command under pressure.`,
            captionText: `Grade ${letterGrade} Commendation · ${Number(leadershipPts || 0).toLocaleString()} Leadership Pts`,
          },
          {
            spokenText: `${summary} You brought ${bluePct} percent of our force through intact while neutralizing ${redLostPct} percent of the opposing formations, earning a Grade ${letterGrade} commendation.`,
            captionText: `${summary}`,
          },
          {
            spokenText: `${lesson} Outstanding leadership.`,
            captionText: `Takeaway: ${lesson}`,
          },
        ]
      : [
          {
            spokenText: `${cmdrName}, let's talk honestly about what happened out there on ${planName}.`,
            captionText: `Grade ${letterGrade} Operational Debrief · ${bluePct}% Force Intact`,
          },
          {
            spokenText: `${summary} We finished with ${bluePct} percent of our force standing, at a Grade ${letterGrade}.`,
            captionText: `${summary}`,
          },
          {
            spokenText: `Here is what matters for the next run. ${lesson} Adjust your scheme of maneuver, and take another shot at it.`,
            captionText: `Takeaway: ${lesson}`,
          },
        ];
  }

  commandBriefingEngine.loadAndPlay({
    mode: 'aar',
    blueNationCode: blueCode,
    isVictory,
    codename: isVictory ? 'COMMENDATION' : 'DEBRIEF',
    canvas: cv,
    subtitleEl: document.getElementById('aarBriefingSubtitleBox'),
    statusEl: document.getElementById('aarBriefingStatusLbl'),
    playBtnEl: document.getElementById('btnAarBriefPlay'),
    autoPlay: forcePlay || commandBriefingEngine.autoVoiceEnabled,
    segments,
  });
}

// =============================================================================
// v12.0 Three-Mode Launch Screen, Multiplayer Waiting Lobby Ready-Check &
//       Mapless Multi-COA Monte Carlo Battle Plan Simulation Console
// =============================================================================

function syncAppModeTopBadge() {
  const btn = document.getElementById('btnOpenModeSelector');
  if (!btn) return;
  if (appActiveMode === 'multiplayer') {
    btn.textContent = '🌐 Mode: Multi Player ▾';
    btn.style.borderColor = '#38bdf8';
  } else if (appActiveMode === 'planner') {
    btn.textContent = '🗺️ Mode: Battle Planner ▾';
    btn.style.borderColor = '#2dd4bf';
  } else if (appActiveMode === 'simulation') {
    btn.textContent = '🎲 Mode: Monte Carlo Simulator ▾';
    btn.style.borderColor = '#facc15';
  } else if (appActiveMode === 'trainer') {
    btn.textContent = '🎓 Mode: Command & Tactics Trainer ▾';
    btn.style.borderColor = '#a78bfa';
  } else {
    btn.textContent = '⚔️ Mode: Single Player ▾';
    btn.style.borderColor = '#34d399';
  }
}

function openAppModeLaunchSelector(isInitialLaunch = false) {
  commandBriefingEngine.stop();
  const overlay = document.getElementById('appModeLaunchOverlay');
  if (!overlay) return;
  const bsModal = document.getElementById('battleSetupModal');
  if (bsModal) bsModal.style.display = 'none';
  const playModal = document.getElementById('playBattleLaunchModal');
  if (playModal) playModal.style.display = 'none';
  const hqPreModal = document.getElementById('higherHqPreBattleModal');
  if (hqPreModal) hqPreModal.style.display = 'none';
  const confirmModal = document.getElementById('confirmLeavePlayModal');
  if (confirmModal) confirmModal.style.display = 'none';
  const mpModal = document.getElementById('mpModal');
  if (mpModal) mpModal.style.display = 'none';
  if (appActiveMode !== 'trainer') {
    const trnModal = document.getElementById('trainingMapexModal');
    if (trnModal) trnModal.style.display = 'none';
  }
  closePlanStudioOverlays();
  const dismissBtn = document.getElementById('btnDismissModeOverlay');
  if (dismissBtn) {
    dismissBtn.style.display = (!isInitialLaunch && appActiveMode !== 'launch') ? 'inline-block' : 'none';
  }
  overlay.style.display = 'flex';
  refreshMpLobbyDiscovery();
}

async function enterAppMode(mode, opts = {}) {
  const overlay = document.getElementById('appModeLaunchOverlay');
  if (overlay) overlay.style.display = 'none';
  appActiveMode = mode;
  syncAppModeTopBadge();
  const pingByMode = { singleplayer: 940, multiplayer: 990, planner: 1010, simulation: 1050, trainer: 1080 };
  battleAudio.playUiPing(pingByMode[mode] || 940);

  // Cleanly reset cross-mode workspace classes & floating modals before activating target mode
  commandBriefingEngine.stop();
  document.body.classList.remove('sim-mode-active', 'trainer-mode-active', 'play-mode-active', 'planner-mode-active');
  document.body.classList.toggle('play-mode-active', mode === 'singleplayer' || mode === 'multiplayer');
  document.body.classList.toggle('planner-mode-active', mode === 'planner');
  closePlanStudioOverlays();
  const bsModal = document.getElementById('battleSetupModal');
  const playModal = document.getElementById('playBattleLaunchModal');
  const confirmModal = document.getElementById('confirmLeavePlayModal');
  const mpModal = document.getElementById('mpModal');
  const trnModal = document.getElementById('trainingMapexModal');
  if (bsModal) bsModal.style.display = 'none';
  if (playModal) playModal.style.display = 'none';
  if (confirmModal) confirmModal.style.display = 'none';
  if (mpModal) mpModal.style.display = 'none';
  if (trnModal) trnModal.style.display = 'none';

  // MODE 4: MONTE CARLO SIMULATOR
  if (mode === 'simulation') {
    document.body.classList.add('sim-mode-active');
    await populateSimModeSelectors();
    syncSimPostureButtonsFromReq();
    await runPlanSimulationMatrix();
    return;
  }

  // MODE 5: COMMAND AND TACTICS TRAINER
  if (mode === 'trainer') {
    document.body.classList.add('trainer-mode-active');
    await openTrainingMapexModal(opts.tab || trainerActiveTab || 'drills');
    return;
  }

  // MODE 3: 3D BATTLE PLANNER (Exclusive Unified Battle Planning & Multi-COA OCOKA Siting Studio)
  if (mode === 'planner') {
    if (!currentReq) {
      await applyBattleSetupFromWizard(false, true, false);
    }
    syncPlannerCoaInputsFromCurrentReq();
    studioDockedEnabled = true;
    wizMaxUnlockedStep = 3;
    const targetStep = opts.startAtStep || 3;
    openBattleSetupModal(targetStep, false);
    return;
  }

  // MODE 2: MULTI PLAYER LOBBY (Pure Execution — Theater -> Offense/Defense -> Enemy Unit -> Battle Plan -> COA)
  if (mode === 'multiplayer') {
    await refreshSavedDraftPlansCache();
    syncMpMissionSelectorsUi();
    if (!opts.keepNetworkMode && mpSelectedMode === 'SINGLE_PLAYER') {
      mpSelectedMode = 'LOCAL_LAN';
      syncMpModeButtons();
    }
    if (mpModal) mpModal.style.display = 'block';
    await refreshMpLobbyDiscovery();
    if (opts.joinRoomCode) {
      document.getElementById('mpRoomCodeInput').value = opts.joinRoomCode;
      await fetchOrInitMpRoom(opts.joinRoomCode);
      await refreshMpLobbyDiscovery();
    } else if (!mpRoomState) {
      const code = (document.getElementById('mpRoomCodeInput')?.value || 'TOC-842').trim().toUpperCase();
      await fetchOrInitMpRoom(code);
      await refreshMpLobbyDiscovery();
    }
    return;
  }

  // MODE 1: SINGLE PLAYER LIVE WARGAME (Pure Execution — Streamlined Single-Screen Play Battle Launcher)
  if (!hasFiledActiveWar || opts.openStep4Ready || !opts.keepCurrentBattleRunning) {
    await openPlayBattleLaunchModal();
  }
}

async function toggleMyMpLobbyReady() {
  if (!mpRoomState || !mpActiveSeatId) {
    setBanner('🎮 Claim a Blue or Red command seat in the lobby first!');
    setTimeout(() => setBanner(''), 3200);
    return;
  }
  const mySeat = (mpRoomState.seats || []).find(s => s.seat_id === mpActiveSeatId && s.is_human_occupied);
  if (!mySeat) return;
  const targetReady = !mySeat.orders_locked;

  // If locking Ready, also sync current slice orders into the room first
  const viewerQ = `?viewer_seat=${encodeURIComponent(mpActiveSeatId)}`;
  if (targetReady && currentReq) {
    await fetch(`/v1/mp/rooms/${encodeURIComponent(mpRoomState.room_id)}/submit-orders${viewerQ}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        seat_id: mpActiveSeatId,
        lock_ready: true,
        player_plan_request: currentReq,
      }),
    }).catch(() => {});
  }

  const resp = await fetch(`/v1/mp/rooms/${encodeURIComponent(mpRoomState.room_id)}/ready${viewerQ}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      seat_id: mpActiveSeatId,
      ready: targetReady,
    }),
  });
  if (resp.ok) {
    const room = await resp.json();
    battleAudio.playUiPing(targetReady ? 1080 : 760);
    await applyMpRoomState(room, false);
    await refreshMpLobbyDiscovery();
  }
}

function syncSimPostureButtonsFromReq() {
  if (!currentReq) return;
  const hasSmoke = (currentReq.plan?.sync_matrix || []).some(t => Number(t.kind) === 8);
  const isNight = !!currentReq.scenario?.is_night_operations;
  const isEmcon = !!(currentReq.plan?.radar_emcon_silent || currentReq.plan?.emcon_active);
  const staffCfg = currentReq.plan?.staff_automation || {};
  const staffCount = STAFF_KEYS.filter(k => !!staffCfg[k]).length;

  document.getElementById('btnSimToggleSmoke')?.classList.toggle('active', hasSmoke);
  document.getElementById('btnSimToggleNight')?.classList.toggle('active', isNight);
  document.getElementById('btnSimToggleEmcon')?.classList.toggle('active', isEmcon);
  document.getElementById('btnSimToggleAiStaff')?.classList.toggle('active', staffCount >= 3);
}

async function populateSimModeSelectors() {
  const thSel = document.getElementById('simTheaterSelect');
  const plSel = document.getElementById('simPlanTemplateSelect');
  const drSel = document.getElementById('simDraftLoadSelect');

  if (thSel && battlePlansLibrary.length > 0 && thSel.options.length === 0) {
    thSel.innerHTML = battlePlansLibrary.map(b =>
      `<option value="${b.battle_id}" data-preset="${b.theater_preset_id}" data-blue="${b.blue_nation_code}" data-red="${b.red_nation_code}" data-role="${b.default_command_role ?? 3}">${b.icon} ${b.title}</option>`
    ).join('');
    if (bplSelectedBattleId && Array.from(thSel.options).some(o => o.value === bplSelectedBattleId)) {
      thSel.value = bplSelectedBattleId;
    }
  }

  if (plSel && thSel) {
    const battle = battlePlansLibrary.find(b => b.battle_id === thSel.value) || battlePlansLibrary[0];
    const perm = battle?.enemy_permutations?.[0];
    if (perm?.ranked_plans?.length) {
      const curStrat = document.getElementById('bsStrategySelect')?.value || bplSelectedTemplateId;
      plSel.innerHTML = perm.ranked_plans.map(p =>
        `<option value="${p.template_id}">#${p.rank} ${p.codename} — ${p.plan_name}</option>`
      ).join('');
      if (curStrat && Array.from(plSel.options).some(o => o.value === curStrat)) {
        plSel.value = curStrat;
      }
    }
  }

  if (drSel) {
    try {
      const r = await fetch('/v1/battle-plans/drafts');
      if (r.ok) {
        const drafts = await r.json();
        drSel.innerHTML = `<option value="">📂 Load Saved Draft (${drafts.length})…</option>` +
          drafts.map(d => `<option value="${d.draft_id}">#${d.draft_id} · ${d.draft_name} (${d.blue_nation_code} vs ${d.red_nation_code})</option>`).join('');
      }
    } catch (_) {}
  }
}

function formatSimMinutesClock(sec) {
  const mins = Math.max(0, Math.round(Number(sec || 0) / 60));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `H+${String(h).padStart(2, '0')}h${String(m).padStart(2, '0')}m`;
}

async function runPlanSimulationMatrix() {
  if (!currentReq || simMatrixRunning) return;
  simMatrixRunning = true;
  const runBtn = document.getElementById('btnRunSimMatrix');
  if (runBtn) {
    runBtn.disabled = true;
    runBtn.textContent = '⏳ Simulating 6 Enemy COAs…';
  }
  const rolloutsPerCoa = Math.max(200, Number(document.getElementById('simRolloutsPerCoaSelect')?.value || 1500));
  const stressConfig = {
    include_library_dispositions: document.getElementById('btnSimStressLibDisps')?.classList.contains('active') ?? true,
    enemy_force_ratio_mult: Number(document.getElementById('simEnemyForceRatioSelect')?.value || 1.0),
    force_monsoon_squall: document.getElementById('btnSimStressMonsoon')?.classList.contains('active') ?? false,
    force_ew_blackout: document.getElementById('btnSimStressEw')?.classList.contains('active') ?? false,
    force_bridge_demolition: document.getElementById('btnSimStressBridge')?.classList.contains('active') ?? false,
    enabled_coa_codes: [],
  };

  try {
    const resp = await fetch('/v1/simulations/evaluate-plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        battle_plan_request: currentReq,
        rollouts_per_enemy_coa: rolloutsPerCoa,
        prefer_gpu: true,
        stress_config: stressConfig,
      }),
    });
    if (!resp.ok) {
      const errTxt = await resp.text();
      setBanner(`🎲 Monte Carlo simulation error: ${errTxt}`);
      setTimeout(() => setBanner(''), 4200);
      return;
    }
    const data = await resp.json();
    if (simMatrixResult && simMatrixResult.scenario_title === data.scenario_title) {
      simPrevMatrixResult = simMatrixResult;
    } else {
      simPrevMatrixResult = null;
    }
    simMatrixResult = data;
    if (simSelectedCoaIdx >= (data.enemy_coa_results?.length || 1)) {
      simSelectedCoaIdx = 0;
    }
    renderSimMatrixConsole();
    battleAudio.playUiPing(1090);
  } catch (err) {
    setBanner(`🎲 Simulation error: ${err.message}`);
    setTimeout(() => setBanner(''), 4000);
  } finally {
    simMatrixRunning = false;
    if (runBtn) {
      runBtn.disabled = false;
      runBtn.textContent = '🎲 Run All 6 Enemy COAs';
    }
  }
}

async function runBlackSwanRedTeamSearch() {
  if (!currentReq || blackSwanRunning) return;
  blackSwanRunning = true;
  const bsBtn = document.getElementById('btnRunBlackSwanSearch');
  if (bsBtn) {
    bsBtn.disabled = true;
    bsBtn.textContent = '🧬 Evolving Black-Swan…';
  }
  try {
    const resp = await fetch('/v1/battles/adversarial-red-team', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        battle_plan_request: currentReq,
        generations: 3,
        population_per_generation: 6,
        rollouts_per_candidate: 384,
        prefer_gpu: true,
      }),
    });
    if (!resp.ok) {
      const errTxt = await resp.text();
      setBanner(`🧬 Black-Swan Red-Team error: ${errTxt}`);
      setTimeout(() => setBanner(''), 4200);
      return;
    }
    const data = await resp.json();
    const card = document.getElementById('simBlackSwanCard');
    if (card && data.discovered_black_swan) {
      const bs = data.discovered_black_swan;
      const basePct = ((data.baseline_win_probability || 0) * 100).toFixed(1);
      const bsPct = ((data.black_swan_win_probability || 0) * 100).toFixed(1);
      const dropPct = ((data.max_vulnerability_drop || 0) * 100).toFixed(1);
      document.getElementById('simBsTitle').textContent = bs.title || 'Discovered Black-Swan Counter-COA';
      document.getElementById('simBsMeta').innerHTML =
        `Win: <b>${basePct}% → <span style="color:#fda4af;">${bsPct}%</span> (-${dropPct}%)</b> · ${data.generations_executed} Gens × ${data.total_candidates_evaluated} COAs (${Number(data.total_rollouts_executed || 0).toLocaleString()} runs in ${Math.round(data.elapsed_ms || 0)} ms)`;
      document.getElementById('simBsMechanism').innerHTML =
        `<b>🎯 Target Focus:</b> ${bs.target_focus_label} · <b>⚠️ Mechanism:</b> ${bs.tactical_mechanism} <i>(Primary Driver: ${bs.primary_failure_driver})</i>`;
      document.getElementById('simBsMitigation').innerHTML =
        `🛡️ <b>Recommended Counter-Order:</b> ${bs.recommended_commander_counter}`;
      card.style.display = 'block';
    }
    battleAudio.playUiPing(1180);
  } catch (err) {
    setBanner(`🧬 Black-Swan search error: ${err.message}`);
    setTimeout(() => setBanner(''), 4000);
  } finally {
    blackSwanRunning = false;
    if (bsBtn) {
      bsBtn.disabled = false;
      bsBtn.textContent = '🧬 Black-Swan Search';
    }
  }
}

function renderSimMatrixConsole() {
  const res = simMatrixResult;
  if (!res) return;
  const coas = res.enemy_coa_results || [];

  document.getElementById('simKpiTotalRuns').textContent =
    `${Number(res.total_simulations_executed || 0).toLocaleString()} Runs`;
  document.getElementById('simKpiBackendTime').textContent =
    `${res.total_permutations_tested} Enemy COAs · ${Math.round(res.elapsed_ms || 0)} ms (${(res.engine_backend || 'Cardinal').replace('cardinal-gpu ', '')})`;

  const expPct = (res.overall_expected_win_probability || 0) * 100;
  const expEl = document.getElementById('simKpiExpectedWin');
  expEl.textContent = `${expPct.toFixed(1)}%`;
  expEl.style.color = expPct >= 70 ? '#34d399' : (expPct >= 50 ? '#facc15' : '#f87171');

  const deltaEl = document.getElementById('simKpiDeltaPrev');
  if (simPrevMatrixResult) {
    const diff = expPct - (simPrevMatrixResult.overall_expected_win_probability || 0) * 100;
    const sign = diff >= 0 ? '+' : '';
    deltaEl.innerHTML = `<b style="color:${diff >= 0 ? '#6ee7b7' : '#fca5a5'};">${sign}${diff.toFixed(1)}% ${diff >= 0 ? '▲' : '▼'}</b> vs previous plan run`;
  } else {
    deltaEl.textContent = `Plan: ${res.plan_name}`;
  }

  const worstPct = (res.worst_case_win_probability || 0) * 100;
  document.getElementById('simKpiWorstWin').textContent = `${worstPct.toFixed(1)}%`;
  document.getElementById('simKpiWorstName').textContent = res.worst_case_enemy_coa_title || '—';

  const bestPct = (res.best_case_win_probability || 0) * 100;
  document.getElementById('simKpiBestWin').textContent = `${bestPct.toFixed(1)}%`;
  document.getElementById('simKpiMeanSurv').textContent = `${(res.mean_friendly_survival_p50_pct || 0).toFixed(1)}%`;

  const gradeEl = document.getElementById('simKpiGrade');
  gradeEl.textContent = `GRADE ${res.overall_robustness_grade || 'B'} (${Math.round(res.overall_robustness_score || 0)})`;
  const robustCnt = coas.filter(c => c.robustness_status === 'ROBUST').length;
  document.getElementById('simKpiRobustCount').textContent = `${robustCnt} / ${coas.length} Enemy COAs ≥70% Robust`;

  document.getElementById('simExecVerdictLine').textContent = res.executive_verdict || '';
  const crossEl = document.getElementById('simCrossCoaNuancesList');
  if (crossEl) {
    crossEl.innerHTML = (res.cross_coa_nuances || [])
      .map(n => `<div>• ${n}</div>`)
      .join('');
  }

  const listEl = document.getElementById('simCoaMatrixList');
  if (listEl) {
    listEl.innerHTML = coas.map((c, idx) => {
      const winPct = (c.win_probability || 0) * 100;
      const barCol = winPct >= 70 ? 'linear-gradient(90deg,#059669,#34d399)' : (winPct >= 48 ? 'linear-gradient(90deg,#ca8a04,#facc15)' : 'linear-gradient(90deg,#b91c1c,#f87171)');
      const stCol = c.robustness_status === 'ROBUST' ? '#6ee7b7' : (c.robustness_status === 'CONTESTED' ? '#fde047' : '#fca5a5');
      const prevCoa = simPrevMatrixResult?.enemy_coa_results?.[idx];
      let abTag = '';
      if (prevCoa) {
        const d = winPct - (prevCoa.win_probability || 0) * 100;
        if (Math.abs(d) >= 0.1) {
          abTag = `<span style="font-family:var(--mono); font-size:9.2px; font-weight:900; color:${d >= 0 ? '#6ee7b7' : '#fca5a5'}; margin-left:5px;">${d >= 0 ? '+' : ''}${d.toFixed(1)}%</span>`;
        }
      }
      const mdTag = c.most_dangerous_coa
        ? `<span class="class-pill" style="font-size:8.2px; padding:1px 5px; background:rgba(220,38,38,0.28); border-color:#f87171; color:#fecaca;">⚠️ MOST DANGEROUS</span>`
        : '';
      const dlTag = c.beats_consolidation_deadline
        ? `<span style="color:#6ee7b7;">✅ On-Time (${formatSimMinutesClock(c.arrival_p50_sec)})</span>`
        : `<span style="color:#fca5a5;">⏰ Late (${formatSimMinutesClock(c.arrival_p50_sec)})</span>`;

      return `<div class="sim-coa-row ${idx === simSelectedCoaIdx ? 'active' : ''}" data-simcoa="${idx}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
          <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; min-width:0;">
            <span class="diff-badge diff-tier-${Math.min(5, Math.max(1, c.difficulty_tier || 3))}">${c.enemy_coa_code} · T${c.difficulty_tier}</span>
            <span style="font-size:11px; font-weight:900; color:#f8fafc;">${c.enemy_coa_title}</span>
            ${mdTag}
          </div>
          <div style="flex-shrink:0; text-align:right;">
            <span style="font-family:var(--mono); font-size:13.5px; font-weight:900; color:${stCol};">${winPct.toFixed(1)}%</span>${abTag}
          </div>
        </div>
        <div class="pbar-track" style="height:6px; background:rgba(15,23,42,0.95); margin-bottom:5px;">
          <div class="pbar-fill" style="width:${Math.max(2, Math.min(100, winPct))}%; background:${barCol};"></div>
        </div>
        <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px; font-size:9px; color:#93c5fd; margin-bottom:4px;">
          <span>⚖️ ${c.enemy_force_ratio_label || 'Doctrinal ORBAT'}</span>
          <span>🧭 ${c.spatial_axis_label || 'Primary Corridor'}</span>
        </div>
        <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px; font-size:9.3px; font-family:var(--mono); color:#cbd5e1;">
          <span>🟦 Surv P10–P90: <b>${c.friendly_survival_p10_pct.toFixed(0)}%–${c.friendly_survival_p90_pct.toFixed(0)}%</b> (Med ${c.friendly_survival_p50_pct.toFixed(0)}%)</span>
          <span>💥 Enemy Hit: <b>${c.enemy_neutralized_p50_pct.toFixed(0)}%</b></span>
          <span>🚚 Sup: <b>${c.supply_integrity_pct.toFixed(0)}%</b></span>
          ${dlTag}
        </div>
      </div>`;
    }).join('');

    listEl.querySelectorAll('.sim-coa-row').forEach(row => {
      row.addEventListener('click', () => {
        simSelectedCoaIdx = Number(row.dataset.simcoa) || 0;
        renderSimMatrixConsole();
        battleAudio.playUiPing(880);
      });
    });
  }

  renderSimSelectedCoaDetail();
}

function renderSimSelectedCoaDetail() {
  const coas = simMatrixResult?.enemy_coa_results || [];
  const c = coas[simSelectedCoaIdx];
  if (!c) return;

  document.getElementById('simCoaCycleCounter').textContent = `${simSelectedCoaIdx + 1} / ${coas.length}`;
  document.getElementById('simDetailCoaBadge').textContent =
    `${c.enemy_coa_code} · ${c.enemy_force_ratio_label || c.enemy_doctrine_tag} · ${c.spatial_axis_label || ''} · ${Number(c.rollouts_executed || 0).toLocaleString()} SIMULATIONS`;
  document.getElementById('simDetailCoaTitle').textContent = c.enemy_coa_title;
  document.getElementById('simDetailCoaSummary').textContent = c.enemy_disposition_summary;

  const winPct = (c.win_probability || 0) * 100;
  const winEl = document.getElementById('simDetailWinBig');
  winEl.textContent = `${winPct.toFixed(1)}% WIN`;
  winEl.style.color = winPct >= 70 ? '#34d399' : (winPct >= 48 ? '#facc15' : '#f87171');
  document.getElementById('simDetailArrivalLine').textContent =
    `Arrival P50 ${formatSimMinutesClock(c.arrival_p50_sec)} · P90 ${formatSimMinutesClock(c.arrival_p90_sec)}`;

  document.getElementById('simDetailNuanceHeadline').textContent = c.key_nuance_headline || '';

  const clGrid = document.getElementById('simDetailClustersGrid');
  if (clGrid) {
    clGrid.innerHTML = (c.outcome_branches || []).map((b, i) => {
      const sharePct = (b.probability_weight || 0) * 100;
      const bdCol = i === 0 ? 'rgba(52,211,153,0.48)' : (i === 1 ? 'rgba(250,204,21,0.42)' : 'rgba(248,113,113,0.42)');
      return `<div style="background:rgba(15,23,42,0.92); border:1px solid ${bdCol}; border-radius:7px; padding:7px 9px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:5px; margin-bottom:3px;">
          <span style="font-size:10px; font-weight:900; color:#f8fafc;">${b.label}</span>
          <span style="font-family:var(--mono); font-size:11px; font-weight:900; color:#7dd3fc;">${sharePct.toFixed(1)}%</span>
        </div>
        <div style="font-size:9.3px; color:#cbd5e1; line-height:1.35; margin-bottom:4px;">${b.failure_or_success_driver}</div>
        <div style="font-family:var(--mono); font-size:8.9px; color:#94a3b8;">
          ⏱️ Med ${formatSimMinutesClock(b.median_completion_time_sec)} · 🩸 Loss ${Number(b.median_blue_casualty_pct || 0).toFixed(1)}%
        </div>
      </div>`;
    }).join('');
  }

  const attrBox = document.getElementById('simDetailAttributionsList');
  if (attrBox) {
    const attrs = c.unit_phase_attributions || simMatrixResult?.top_failure_attributions || [];
    attrBox.innerHTML = attrs.map(a => {
      const pct = Math.max(2, Math.min(100, Number(a.failure_attribution_pct || 0)));
      const catCol = a.category === 'UNIT' ? '#38bdf8' : (a.category === 'PHASE' ? '#facc15' : '#c084fc');
      return `<div style="background:rgba(9,15,26,0.9); border:1px solid rgba(148,163,184,0.2); border-radius:6px; padding:5px 8px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:3px;">
          <span style="font-size:9.8px; font-weight:800; color:#f8fafc;"><span style="color:${catCol};">[${a.category}]</span> ${a.subject_label}</span>
          <span style="font-family:var(--mono); font-size:10px; font-weight:900; color:#fca5a5;">${pct.toFixed(0)}% Failure Weight</span>
        </div>
        <div class="pbar-track" style="height:4px; background:rgba(30,41,59,0.9); margin-bottom:4px;">
          <div class="pbar-fill" style="width:${pct}%; background:linear-gradient(90deg,${catCol},#f87171);"></div>
        </div>
        <div style="font-size:9px; color:#cbd5e1;"><b>Driver:</b> ${a.stress_driver} · <span style="color:#6ee7b7;"><b>Fix:</b> ${a.mitigation_hint}</span></div>
      </div>`;
    }).join('');
  }

  document.getElementById('simDetailBottleneck').textContent = c.primary_bottleneck || 'No critical structural bottleneck detected.';
  const fList = document.getElementById('simDetailFindingsList');
  if (fList) {
    const items = (c.causal_findings || []).slice(0, 4);
    fList.innerHTML = items.length
      ? items.map(f => `<div style="margin-bottom:2px;">• ${f}</div>`).join('')
      : '<div>• Synchronization and force protection held across majority of stochastic seeds.</div>';
  }
  document.getElementById('simDetailFix').textContent = c.recommended_fix || 'Plan is well balanced against this Enemy COA.';
  const pBox = document.getElementById('simDetailPrinciples');
  if (pBox) {
    pBox.innerHTML = (c.principle_scores || []).map(p => {
      const col = p.status === 'PASS' ? '#34d399' : (p.status === 'CAUTION' ? '#facc15' : '#f87171');
      return `<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:2px;">
        <span>${p.principle}</span>
        <span style="font-family:var(--mono); font-weight:800; color:${col};">${Math.round(p.score)} (${p.status})</span>
      </div>`;
    }).join('');
  }

  drawSimMatrixFanChart(c.timeline_fan_chart || []);
}

function drawSimMatrixFanChart(points) {
  const cv = document.getElementById('simMatrixFanCanvas');
  if (!cv || !points.length) return;
  const ctx = cv.getContext('2d');
  const W = cv.width;
  const H = cv.height;
  ctx.clearRect(0, 0, W, H);

  const padL = 36;
  const padR = 14;
  const padT = 12;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const xAt = (i) => padL + (i / Math.max(1, points.length - 1)) * plotW;
  const yAt = (pct) => padT + (1 - Math.max(0, Math.min(100, pct)) / 100) * plotH;

  // Reference grid lines (25%, 50%, 75%, 100%)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#64748b';
  ctx.font = '10px monospace';
  [25, 50, 75, 100].forEach(pct => {
    const y = yAt(pct);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(W - padR, y);
    ctx.stroke();
    ctx.fillText(`${pct}%`, 4, y + 3);
  });

  // Shaded Blue P10-P90 Survival Uncertainty Band
  ctx.beginPath();
  points.forEach((pt, i) => {
    const x = xAt(i);
    const y = yAt(pt.blue_strength_p90);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  for (let i = points.length - 1; i >= 0; i--) {
    ctx.lineTo(xAt(i), yAt(points[i].blue_strength_p10));
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
  ctx.fill();

  // Blue Supply P50 Dashed Line
  ctx.beginPath();
  ctx.setLineDash([4, 4]);
  points.forEach((pt, i) => {
    const x = xAt(i);
    const y = yAt(pt.blue_supply_p50);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.setLineDash([]);

  // Red Force P50 Line
  ctx.beginPath();
  points.forEach((pt, i) => {
    const x = xAt(i);
    const y = yAt(pt.red_strength_p50);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#f87171';
  ctx.lineWidth = 2.0;
  ctx.stroke();

  // Blue Force P50 Median Line
  ctx.beginPath();
  points.forEach((pt, i) => {
    const x = xAt(i);
    const y = yAt(pt.blue_strength_p50);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Time Axis Labels
  const lastT = points[points.length - 1]?.time_sec || 3600;
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('H+00m', padL, H - 5);
  ctx.fillText(formatSimMinutesClock(lastT * 0.5), padL + plotW * 0.46, H - 5);
  ctx.fillText(formatSimMinutesClock(lastT), W - padR - 46, H - 5);
}

function initThreeModeLaunchAndSimLabUi() {
  document.getElementById('btnOpenModeSelector')?.addEventListener('click', () => openAppModeLaunchSelector(false));
  document.getElementById('btnMpSwitchModeMenu')?.addEventListener('click', () => openAppModeLaunchSelector(false));
  document.getElementById('btnDismissModeOverlay')?.addEventListener('click', () => {
    const overlay = document.getElementById('appModeLaunchOverlay');
    if (overlay) overlay.style.display = 'none';
    if (appActiveMode === 'planner') {
      openBattleSetupModal(wizCurrentStep || 3, false);
    } else if (appActiveMode === 'singleplayer' && !hasFiledActiveWar) {
      openPlayBattleLaunchModal();
    } else if (appActiveMode === 'multiplayer' && !hasFiledActiveWar) {
      const mpModal = document.getElementById('mpModal');
      if (mpModal) mpModal.style.display = 'block';
    } else if (appActiveMode === 'trainer') {
      document.body.classList.add('trainer-mode-active');
      const trnModal = document.getElementById('trainingMapexModal');
      if (trnModal) trnModal.style.display = 'flex';
    }
  });

  document.getElementById('cardLaunchSinglePlayer')?.addEventListener('click', () => enterAppMode('singleplayer'));
  document.getElementById('cardLaunchMultiplayer')?.addEventListener('click', () => enterAppMode('multiplayer'));
  document.getElementById('cardLaunchBattlePlanner')?.addEventListener('click', () => {
    if (appActiveMode === 'singleplayer' || appActiveMode === 'multiplayer') {
      document.getElementById('appModeLaunchOverlay').style.display = 'none';
      requestConfirmLeavePlayForPlanner();
      return;
    }
    enterAppMode('planner', { preservePlan: true });
  });
  document.getElementById('cardLaunchSimulation')?.addEventListener('click', () => enterAppMode('simulation'));
  document.getElementById('cardLaunchTrainer')?.addEventListener('click', () => enterAppMode('trainer', { tab: 'drills', preservePlan: true }));

  document.getElementById('btnMpToggleReady')?.addEventListener('click', toggleMyMpLobbyReady);

  document.getElementById('btnRunSimMatrix')?.addEventListener('click', runPlanSimulationMatrix);
  document.getElementById('btnRunBlackSwanSearch')?.addEventListener('click', runBlackSwanRedTeamSearch);
  document.getElementById('simEnemyForceRatioSelect')?.addEventListener('change', runPlanSimulationMatrix);
  ['btnSimStressLibDisps', 'btnSimStressMonsoon', 'btnSimStressEw', 'btnSimStressBridge'].forEach(btnId => {
    document.getElementById(btnId)?.addEventListener('click', async (ev) => {
      ev.currentTarget.classList.toggle('active');
      await runPlanSimulationMatrix();
    });
  });
  document.getElementById('btnSimPrevCoa')?.addEventListener('click', () => {
    const n = simMatrixResult?.enemy_coa_results?.length || 0;
    if (n > 0) {
      simSelectedCoaIdx = (simSelectedCoaIdx - 1 + n) % n;
      renderSimMatrixConsole();
      battleAudio.playUiPing(860);
    }
  });
  document.getElementById('btnSimNextCoa')?.addEventListener('click', () => {
    const n = simMatrixResult?.enemy_coa_results?.length || 0;
    if (n > 0) {
      simSelectedCoaIdx = (simSelectedCoaIdx + 1) % n;
      renderSimMatrixConsole();
      battleAudio.playUiPing(920);
    }
  });

  window.addEventListener('keydown', (e) => {
    if (appActiveMode !== 'simulation') return;
    const tag = (e.target?.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const n = simMatrixResult?.enemy_coa_results?.length || 0;
    if (!n) return;
    if (e.key === '[' || e.key === 'ArrowUp') {
      e.preventDefault();
      simSelectedCoaIdx = (simSelectedCoaIdx - 1 + n) % n;
      renderSimMatrixConsole();
    } else if (e.key === ']' || e.key === 'ArrowDown') {
      e.preventDefault();
      simSelectedCoaIdx = (simSelectedCoaIdx + 1) % n;
      renderSimMatrixConsole();
    }
  });

  document.getElementById('simTheaterSelect')?.addEventListener('change', async (e) => {
    const opt = e.target.selectedOptions?.[0];
    if (!opt) return;
    bplSelectedBattleId = opt.value;
    await populateSimModeSelectors();
    const strat = document.getElementById('simPlanTemplateSelect')?.value || 'saf_dis_drone_coup_de_main';
    const thSel = document.getElementById('bsTheaterSelect');
    const bSel = document.getElementById('bsBlueNationSelect');
    const rSel = document.getElementById('bsRedNationSelect');
    const sSel = document.getElementById('bsStrategySelect');
    if (thSel && opt.dataset.preset) thSel.value = opt.dataset.preset;
    if (bSel && opt.dataset.blue) bSel.value = opt.dataset.blue;
    if (rSel && opt.dataset.red) rSel.value = opt.dataset.red;
    if (sSel) sSel.value = strat;
    bsCommandRole = Number(opt.dataset.role ?? 3);
    simMatrixResult = null;
    await applyBattleSetupFromWizard(false, true, false);
    syncSimPostureButtonsFromReq();
    await runPlanSimulationMatrix();
  });

  document.getElementById('simPlanTemplateSelect')?.addEventListener('change', async (e) => {
    const strat = e.target.value;
    bplSelectedTemplateId = strat;
    const sSel = document.getElementById('bsStrategySelect');
    if (sSel) sSel.value = strat;
    await applyBattleSetupFromWizard(false, true, false);
    syncSimPostureButtonsFromReq();
    await runPlanSimulationMatrix();
  });

  document.getElementById('simDraftLoadSelect')?.addEventListener('change', async (e) => {
    const did = Number(e.target.value);
    if (!did) return;
    const r = await fetch(`/v1/battle-plans/drafts/${did}`);
    if (!r.ok) return;
    const rec = await r.json();
    if (rec?.draft_request) {
      currentDraftPlanId = rec.summary?.draft_id || did;
      simMatrixResult = null;
      await loadMonteCarloRequestObject(rec.draft_request);
      syncSimPostureButtonsFromReq();
      await runPlanSimulationMatrix();
      setBanner(`📂 Loaded Draft #${currentDraftPlanId} ("${rec.summary?.draft_name || ''}") into Monte Carlo Simulator.`);
      setTimeout(() => setBanner(''), 3600);
    }
  });

  document.getElementById('btnSimCustomizePlan')?.addEventListener('click', () => {
    enterAppMode('planner', { preservePlan: true });
  });

  // Battle Planner Mode Cross-Mode Handoff Bar
  document.getElementById('btnPlannerSaveDraft')?.addEventListener('click', () => {
    document.getElementById('btnWizSaveDraftPlan')?.click();
  });
  document.getElementById('btnPlannerExportGeoJson')?.addEventListener('click', () => {
    document.getElementById('btnExportGeoJson')?.click();
  });
  document.getElementById('btnPlannerToMonteCarlo')?.addEventListener('click', () => {
    enterAppMode('simulation', { preservePlan: true });
  });
  document.getElementById('btnPlannerToTrainer')?.addEventListener('click', () => {
    enterAppMode('trainer', { tab: 'training', preservePlan: true });
  });
  document.getElementById('btnPlannerToSinglePlayer')?.addEventListener('click', () => {
    enterAppMode('singleplayer', { preservePlan: true, openStep4Ready: true });
  });
  document.getElementById('btnPlannerToMultiPlayer')?.addEventListener('click', () => {
    enterAppMode('multiplayer', { preservePlan: true });
  });

  document.getElementById('btnSimToggleSmoke')?.addEventListener('click', async (e) => {
    if (!currentReq) return;
    const active = e.currentTarget.classList.toggle('active');
    if (active) {
      await applyDraftOrderLocally({
        order_kind: 'SMOKE_SCREEN',
        target_x_m: Math.round(currentReq.scenario.objective_x_m * 0.68),
        target_y_m: Math.round(currentReq.scenario.objective_y_m * 0.68),
      });
    } else {
      currentReq.plan.sync_matrix = (currentReq.plan.sync_matrix || []).filter(t => Number(t.kind) !== 8);
    }
    await runPlanSimulationMatrix();
  });

  document.getElementById('btnSimToggleNight')?.addEventListener('click', async () => {
    if (!currentReq) return;
    await applyDraftOrderLocally({ order_kind: 'TOGGLE_POSTURE', posture_key: 'night' });
    syncSimPostureButtonsFromReq();
    await runPlanSimulationMatrix();
  });

  document.getElementById('btnSimToggleEmcon')?.addEventListener('click', async () => {
    if (!currentReq) return;
    currentReq.plan.radar_emcon_silent = !currentReq.plan.radar_emcon_silent;
    currentReq.plan.emcon_active = currentReq.plan.radar_emcon_silent;
    syncSimPostureButtonsFromReq();
    await runPlanSimulationMatrix();
  });

  document.getElementById('btnSimToggleAiStaff')?.addEventListener('click', async (e) => {
    if (!currentReq) return;
    const on = !e.currentTarget.classList.contains('active');
    await applyDraftOrderLocally({
      order_kind: 'STAFF_AUTOMATION',
      staff_automation: {
        auto_fires_and_smoke: on,
        auto_breach_and_traffic: on,
        auto_recon_and_air_defense: on,
        auto_logistics_and_rally: on,
        auto_reserve_and_contingencies: on,
      },
    });
    syncSimPostureButtonsFromReq();
    await runPlanSimulationMatrix();
  });

  document.getElementById('btnSimSaveDraft')?.addEventListener('click', async () => {
    if (!currentReq) return;
    const planName = currentReq.plan?.coa_name || 'Tested Monte Carlo Battle Plan';
    const resp = await fetch('/v1/battle-plans/drafts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        draft_id: currentDraftPlanId,
        draft_name: planName,
        commander_name: document.getElementById('bsCommanderNameInput')?.value || 'Commander',
        theater_id: currentReq.scenario?.scenario_id || '',
        blue_nation_code: document.getElementById('bsBlueNationSelect')?.value || 'SGP',
        red_nation_code: document.getElementById('bsRedNationSelect')?.value || 'MYS',
        notes: simMatrixResult
          ? `Monte Carlo Validated: ${(simMatrixResult.overall_expected_win_probability * 100).toFixed(1)}% Expected Win (Grade ${simMatrixResult.overall_robustness_grade})`
          : 'Saved from Monte Carlo Simulation Lab',
        draft_request: currentReq,
      }),
    });
    if (resp.ok) {
      const saved = await resp.json();
      currentDraftPlanId = saved.draft_id;
      await populateSimModeSelectors();
      battleAudio.playUiPing(1040);
      setBanner(`💾 Saved Tested Draft #${saved.draft_id} ("${saved.draft_name}")`);
      setTimeout(() => setBanner(''), 3800);
    }
  });

  document.getElementById('btnSimPromoteToLiveWar')?.addEventListener('click', async () => {
    await enterAppMode('singleplayer', { preservePlan: true, openStep4Ready: true });
  });

  initPlatformEncyclopediaModal();
  initTrainingAndMapexModal();
}

// --- All-Domain 617+ Platform, Radar Horizon & 3D Sonar Encyclopedia + SQLite Classified Override Controller ---
async function fetchAndRenderPlatformEncyclopedia() {
  const q = (document.getElementById('platDbSearchInput')?.value || '').trim();
  const dom = document.getElementById('platDbDomainSelect')?.value ?? '';
  const nat = document.getElementById('platDbNationSelect')?.value ?? '';
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (dom !== '') params.set('domain', dom);
  if (nat !== '') params.set('nation', nat);

  const [platResp, ovResp] = await Promise.all([
    fetch(`/v1/platforms?${params.toString()}`),
    fetch('/v1/platforms/overrides'),
  ]);
  if (!platResp.ok) return;
  const data = await platResp.json();
  const ovList = ovResp.ok ? await ovResp.json() : [];
  platDbOverridesById = new Map((ovList || []).map(o => [o.template_id, o]));
  platDbRecords = data.templates || data.platforms || [];

  const chip = document.getElementById('platDbCountChip');
  if (chip) {
    chip.textContent = `${platDbRecords.length} / ${data.total_catalog_count || platDbRecords.length} Platforms · ${data.active_overrides_count ?? data.active_override_count ?? 0} Classified Overrides`;
  }

  renderPlatformEncyclopediaList();
  if (platDbRecords.length > 0) {
    const cur = platDbRecords.find(p => p.template_id === platSelectedTemplateId) || platDbRecords[0];
    selectPlatformForInspector(cur.template_id);
  }
}

function renderPlatformEncyclopediaList() {
  const box = document.getElementById('platDbListBox');
  if (!box) return;
  if (!platDbRecords.length) {
    box.innerHTML = `<div style="padding:16px; font-size:11px; color:#94a3b8; text-align:center;">No platforms match current filters.</div>`;
    return;
  }
  box.innerHTML = platDbRecords.slice(0, 260).map(p => {
    const dm = PLAT_DOMAIN_META[p.domain] || PLAT_DOMAIN_META[0];
    const hasOv = platDbOverridesById.has(p.template_id);
    const isSel = p.template_id === platSelectedTemplateId;
    const altStr = p.domain === 5
      ? `Depth ${Math.round(Math.abs(p.operating_alt_or_depth_m || -90))}m · Draft ${Math.round(p.min_water_depth_or_draft_m || 16)}m`
      : (p.domain === 4
        ? `Mast +${Math.round(p.operating_alt_or_depth_m || 24)}m · Draft ${Math.round(p.min_water_depth_or_draft_m || 6)}m`
        : (p.domain === 2 || p.domain === 3
          ? `Alt +${Math.round(p.operating_alt_or_depth_m || 450)}m`
          : `Mast +${Math.round(p.operating_alt_or_depth_m || 4)}m`));
    return `<div class="gamer-unit-card ${isSel ? 'selected' : ''}" data-plat-id="${p.template_id}" style="justify-content:space-between;">
      <div style="min-width:0; flex:1;">
        <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
          <span>${dm.icon}</span>
          <span style="font-size:10.8px; font-weight:900; color:#f8fafc;">${p.display_name}</span>
          ${p.nation_code ? `<span class="bpl-tag-chip">${p.nation_code}</span>` : ''}
          ${hasOv ? `<span class="class-pill" style="font-size:8.2px; padding:1px 5px; background:rgba(245,158,11,0.25); border-color:#f59e0b; color:#fde68a;">🔒 OVERRIDE</span>` : ''}
        </div>
        <div style="font-family:var(--mono); font-size:9.2px; color:#94a3b8; margin-top:2px;">
          Wpn ${(p.weapon_range_m / 1000).toFixed(1)}km · Sens ${(p.sensor_range_m / 1000).toFixed(1)}km · ${Math.round(p.max_speed_mps)}m/s · ${altStr}
        </div>
      </div>
    </div>`;
  }).join('');

  box.querySelectorAll('[data-plat-id]').forEach(el => {
    el.addEventListener('click', () => selectPlatformForInspector(el.dataset.platId));
  });
}

function selectPlatformForInspector(templateId) {
  platSelectedTemplateId = templateId;
  const p = platDbRecords.find(x => x.template_id === templateId);
  if (!p) return;
  renderPlatformEncyclopediaList();

  const dm = PLAT_DOMAIN_META[p.domain] || PLAT_DOMAIN_META[0];
  const ov = platDbOverridesById.get(p.template_id);
  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('platInspClassBadge', ov?.classification_marking || (p.is_classified_override ? 'SECRET // CLASSIFIED OVERRIDE' : 'UNCLASSIFIED // OSINT'));
  setTxt('platInspTitle', p.display_name);
  setTxt('platInspIdLine', `${p.template_id} · ${p.nation_code || 'GLOBAL'} · ${p.platform_category || dm.label}`);
  const dChip = document.getElementById('platInspDomainChip');
  if (dChip) {
    dChip.textContent = `${dm.icon} ${dm.label}`;
    dChip.style.borderColor = dm.color;
    dChip.style.color = dm.color;
  }

  const hObs = Math.max(2.2, p.operating_alt_or_depth_m || 4.0);
  const horizVsShipKm = (4.12 * (Math.sqrt(hObs) + Math.sqrt(22.0))).toFixed(1);
  const horizVsSkimmerKm = (4.12 * (Math.sqrt(hObs) + Math.sqrt(8.0))).toFixed(1);
  const physEl = document.getElementById('platInspPhysicsStrip');
  if (physEl) {
    if (p.domain === 5) {
      physEl.innerHTML = `<b>3D Bathymetry &amp; WOA23 Sonar:</b> Operating depth <b>${Math.round(p.operating_alt_or_depth_m)}m</b> · Minimum shoal water depth <b>${(p.min_water_depth_or_draft_m || 16).toFixed(1)}m</b> · Acoustic quietness factor <b>${(p.acoustic_or_fuel_alt_factor || 0.24).toFixed(2)}×</b> · Suite: ${p.primary_sensor_suite || 'Flank/Towed Sonar'} · Loadout: ${p.loadout_profile || '533mm Heavy Torpedoes'}`;
    } else {
      physEl.innerHTML = `<b>4/3 Spherical Radar Horizon:</b> <b>${horizVsShipKm} km</b> vs surface mast (22m) · <b>${horizVsSkimmerKm} km</b> vs sea-skimmer (8m) · Alt/Fuel factor <b>${(p.acoustic_or_fuel_alt_factor || 1.0).toFixed(2)}×</b> · Loadout: ${p.loadout_profile || p.system_designation || 'Standard'} · Sensor: ${p.primary_sensor_suite || 'Multi-spectral'}`;
    }
  }

  const caps = p.capability_flags || 0;
  const capBadges = [];
  if (caps & 1) capBadges.push('📡 AEW&C OTH CEC / Link-16');
  if (caps & 2) capBadges.push('🔊 Hull Passive/Active Sonar');
  if (caps & 4) capBadges.push('🌊 Below-Layer VDS / Towed / Dipping Sonar');
  if (caps & 8) capBadges.push('🎯 Heavy/Light ASW Torpedo');
  if (caps & 16) capBadges.push('🚀 Sea-Skimming Salvo (<15m)');
  if (caps & 32) capBadges.push('🔋 Ultra-Quiet AIP Fuel-Cell');
  const capsEl = document.getElementById('platInspCapsRow');
  if (capsEl) {
    capsEl.innerHTML = capBadges.map(c =>
      `<span class="bpl-tag-chip" style="border-color:#22d3ee; color:#a5f3fc;">${c}</span>`
    ).join('');
  }

  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v ?? ''; };
  setVal('platOvWeaponRange', Math.round(p.weapon_range_m || 0));
  setVal('platOvSensorRange', Math.round(p.sensor_range_m || 0));
  setVal('platOvMaxSpeed', Number((p.max_speed_mps || 0).toFixed(2)));
  setVal('platOvDirectLeth', Number((p.direct_fire_lethality || 0).toFixed(3)));
  setVal('platOvAltDepth', Number((p.operating_alt_or_depth_m || 0).toFixed(1)));
  setVal('platOvDraft', Number((p.min_water_depth_or_draft_m || 0).toFixed(1)));
  setVal('platOvBanner', ov?.classification_marking || 'SECRET // LOCAL CALIBRATION OVERRIDE');
  setVal('platOvNotes', ov?.override_notes || '');
}

function initPlatformEncyclopediaModal() {
  const modal = document.getElementById('platformDbModal');
  document.getElementById('btnOpenPlatformModal')?.addEventListener('click', async () => {
    if (modal) modal.style.display = 'block';
    await fetchAndRenderPlatformEncyclopedia();
  });
  document.getElementById('btnClosePlatformModal')?.addEventListener('click', () => {
    if (modal) modal.style.display = 'none';
  });
  document.getElementById('btnPlatDbRefresh')?.addEventListener('click', fetchAndRenderPlatformEncyclopedia);
  document.getElementById('platDbDomainSelect')?.addEventListener('change', fetchAndRenderPlatformEncyclopedia);
  document.getElementById('platDbNationSelect')?.addEventListener('change', fetchAndRenderPlatformEncyclopedia);
  let searchTimer = null;
  document.getElementById('platDbSearchInput')?.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(fetchAndRenderPlatformEncyclopedia, 180);
  });

  document.getElementById('btnSavePlatOverride')?.addEventListener('click', async () => {
    if (!platSelectedTemplateId) return;
    const statusEl = document.getElementById('platOvStatusMsg');
    const body = {
      template_id: platSelectedTemplateId,
      weapon_range_m: Number(document.getElementById('platOvWeaponRange')?.value || 0),
      sensor_range_m: Number(document.getElementById('platOvSensorRange')?.value || 0),
      max_speed_mps: Number(document.getElementById('platOvMaxSpeed')?.value || 0),
      direct_fire_lethality: Number(document.getElementById('platOvDirectLeth')?.value || 0),
      operating_alt_or_depth_m: Number(document.getElementById('platOvAltDepth')?.value || 0),
      min_water_depth_or_draft_m: Number(document.getElementById('platOvDraft')?.value || 0),
      classification_marking: document.getElementById('platOvBanner')?.value || 'SECRET // LOCAL OVERRIDE',
      override_notes: document.getElementById('platOvNotes')?.value || '',
    };
    const r = await fetch('/v1/platforms/overrides', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (r.ok) {
      if (statusEl) statusEl.textContent = `✅ Saved SQLite override for ${platSelectedTemplateId}`;
      const catResp = await fetch('/v1/catalog');
      if (catResp.ok) {
        const catJson = await catResp.json();
        equipmentCatalog = catJson.templates || equipmentCatalog;
      }
      await fetchAndRenderPlatformEncyclopedia();
    }
  });

  document.getElementById('btnRevertPlatOverride')?.addEventListener('click', async () => {
    if (!platSelectedTemplateId) return;
    const statusEl = document.getElementById('platOvStatusMsg');
    const r = await fetch(`/v1/platforms/overrides/${encodeURIComponent(platSelectedTemplateId)}`, {
      method: 'DELETE',
    });
    if (r.ok) {
      if (statusEl) statusEl.textContent = `↺ Reverted ${platSelectedTemplateId} to OSINT baseline`;
      const catResp = await fetch('/v1/catalog');
      if (catResp.ok) {
        const catJson = await catResp.json();
        equipmentCatalog = catJson.templates || equipmentCatalog;
      }
      await fetchAndRenderPlatformEncyclopedia();
    }
  });
}

// --- Mode 5: Command and Tactics Trainer (Guided 3D Tactical Drills, Staff College Syllabus & DS Grading, MAPEX Multi-COA MDMP) ---
function setTrainingMapexTab(tab) {
  trainerActiveTab = ['drills', 'training', 'mapex'].includes(tab) ? tab : 'drills';
  const pDrills = document.getElementById('paneTacticalDrillsSuite');
  const pTrn = document.getElementById('paneTrainingCourseSuite');
  const pMpx = document.getElementById('paneMapexCompareSuite');
  if (pDrills) pDrills.style.display = trainerActiveTab === 'drills' ? 'block' : 'none';
  if (pTrn) pTrn.style.display = trainerActiveTab === 'training' ? 'block' : 'none';
  if (pMpx) pMpx.style.display = trainerActiveTab === 'mapex' ? 'block' : 'none';
  document.getElementById('btnTabTacticalDrills')?.classList.toggle('btn-primary', trainerActiveTab === 'drills');
  document.getElementById('btnTabTrainingCourse')?.classList.toggle('btn-primary', trainerActiveTab === 'training');
  document.getElementById('btnTabMapexCompare')?.classList.toggle('btn-primary', trainerActiveTab === 'mapex');
}

function renderTrainerDrillsAndDoctrinePane() {
  const grid = document.getElementById('trnTacticalDrillsGrid');
  if (grid) {
    grid.innerHTML = TACTICAL_DRILLS_CATALOG.map(d => `
      <div style="background:rgba(15,23,42,0.94); border:1.5px solid rgba(148,163,184,0.26); border-top:3px solid ${d.badgeColor}; border-radius:9px; padding:10px; display:flex; flex-direction:column; justify-content:space-between; gap:7px;">
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:5px; margin-bottom:4px;">
            <span style="font-family:var(--mono); font-size:9px; font-weight:900; color:${d.badgeColor};">${d.code}</span>
            <span class="bpl-tag-chip" style="font-size:8.5px;">${d.echelon}</span>
          </div>
          <div style="font-size:11.2px; font-weight:900; color:#f8fafc; margin-bottom:4px;">${d.title}</div>
          <div style="font-size:9.6px; color:#cbd5e1; line-height:1.4; margin-bottom:6px;">${d.principle}</div>
          <div style="font-family:var(--mono); font-size:8.8px; color:#6ee7b7; background:rgba(6,78,59,0.32); border:1px solid rgba(52,211,153,0.3); border-radius:5px; padding:3px 6px;">🎯 ${d.criteria}</div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:5px;">
          <button type="button" class="btn-drill-plan" data-drillid="${d.id}" style="padding:6px 6px; font-size:9.4px; font-weight:800; border-color:#2dd4bf; color:#99f6e4;">🗺️ Plan in 3D</button>
          <button type="button" class="btn-primary btn-drill-live" data-drillid="${d.id}" style="padding:6px 6px; font-size:9.4px; font-weight:900; background:linear-gradient(135deg,#059669,#0284c7); border-color:#34d399;">▶️ Live 3D Drill</button>
        </div>
      </div>
    `).join('');

    grid.querySelectorAll('.btn-drill-plan').forEach(btn => {
      btn.addEventListener('click', () => launchTacticalDrillScenario(btn.dataset.drillid, 'planner'));
    });
    grid.querySelectorAll('.btn-drill-live').forEach(btn => {
      btn.addEventListener('click', () => launchTacticalDrillScenario(btn.dataset.drillid, 'live'));
    });
  }

  const careerStrip = document.getElementById('trnCareerSummaryStrip');
  if (careerStrip) {
    const rank = careerProfile?.rank_title || '2LT Platoon Leader';
    const xp = careerProfile?.total_xp ?? 0;
    const stars = careerProfile?.total_stars ?? 0;
    const medals = careerProfile?.medals_unlocked || [];
    careerStrip.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:5px;">
        <div>
          <div style="font-size:9px; font-weight:900; color:#94a3b8;">COMMANDER QUALIFICATION RECORD</div>
          <div style="font-size:14px; font-weight:900; color:#fef08a;">🎖️ ${rank}</div>
        </div>
        <div style="text-align:right; font-family:var(--mono);">
          <div style="font-size:14px; font-weight:900; color:#facc15;">★ ${stars}</div>
          <div style="font-size:10px; color:#6ee7b7;">${xp} XP · ${medals.length} Medal${medals.length === 1 ? '' : 's'}</div>
        </div>
      </div>
      <div style="font-size:9.4px; color:#cbd5e1;">Complete Guided 3D Drills, pass Staff College Syllabus gates, or win difficulty-weighted Live Battles to unlock higher echelon command medals.</div>
    `;
  }

  const sopBox = document.getElementById('trnDoctrinalSopsBox');
  if (sopBox) {
    const sops = Array.isArray(doctrinalSopCatalog) ? doctrinalSopCatalog : [];
    if (!sops.length) {
      sopBox.innerHTML = `<div style="color:#94a3b8; padding:6px;">Doctrinal SOP catalog ready — select any drill on the left to practice live combined-arms synchronization.</div>`;
    } else {
      sopBox.innerHTML = sops.slice(0, 12).map(s => `
        <div style="background:rgba(15,23,42,0.9); border:1px solid rgba(56,189,248,0.24); border-left:3px solid #38bdf8; border-radius:6px; padding:6px 8px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:2px;">
            <span style="font-weight:900; color:#e0f2fe; font-size:10px;">${s.name || s.title || s.sop_id || 'Doctrinal SOP'}</span>
            <span style="font-family:var(--mono); font-size:8.6px; color:#7dd3fc;">${s.category || s.echelon || 'COMBINED ARMS'}</span>
          </div>
          <div style="color:#cbd5e1; line-height:1.36; font-size:9.3px;">${s.description || s.summary || s.trigger_condition || ''}</div>
        </div>
      `).join('');
    }
  }
}

async function launchTacticalDrillScenario(drillId, modeTarget = 'live') {
  const drill = TACTICAL_DRILLS_CATALOG.find(d => d.id === drillId);
  if (!drill) return;
  try {
    const resp = await fetch('/v1/setup-battle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        theater_preset_id: drill.setup.theater_preset_id,
        mission_posture: drill.setup.mission_posture,
        command_role: drill.setup.command_role,
        blue_nation_code: drill.setup.blue_nation_code,
        blue_unit_choice: 'auto',
        red_nation_code: drill.setup.red_nation_code,
        red_unit_choice: 'auto',
        enemy_bot_persona: drill.setup.enemy_bot_persona,
        include_friendly_bot_hierarchy: true,
        force_ratio_mode: drill.setup.force_ratio_mode,
        engagement_strategy: drill.setup.engagement_strategy,
        enemy_battle_plan: '',
        custom_plan_name: `${drill.code}: ${drill.title}`,
      }),
    }).then(r => r.json());

    bsPosture = drill.setup.mission_posture;
    bsCommandRole = drill.setup.command_role;
    if (resp?.configured_request) {
      await loadMonteCarloRequestObject(resp.configured_request);
      frameCameraOnBattleSector(resp.configured_request, resp.player_unit_ids || []);
    }

    if (modeTarget === 'planner') {
      await enterAppMode('planner', { preservePlan: true });
      setBanner(`🗺️ ${drill.code} staged in 3D Battle Planner — inspect Top-3 OCOKA siting pins & refine unit tasks!`);
      setTimeout(() => setBanner(''), 5200);
    } else {
      document.body.classList.remove('sim-mode-active', 'trainer-mode-active');
      const trnModal = document.getElementById('trainingMapexModal');
      if (trnModal) trnModal.style.display = 'none';
      const bsModal = document.getElementById('battleSetupModal');
      if (bsModal) bsModal.style.display = 'none';
      appActiveMode = 'singleplayer';
      syncAppModeTopBadge();
      battlePlanApproved = true;
      showAdvisorHints = true;
      updatePlayPauseButton();
      bootcampStep = 1;
      const bcCard = document.getElementById('bootcampCard');
      if (bcCard && BOOTCAMP_STEPS[1]) {
        document.getElementById('bcStepBadge').textContent = `🎓 ${drill.code} — GUIDED TACTICAL DRILL`;
        document.getElementById('bcStepText').textContent = `${drill.principle} (${drill.criteria})`;
        bcCard.style.display = 'block';
      }
      setBanner(`🎯 ${drill.code}: ${drill.title} staged on 3D Sand Table — issue orders or press Start Battle!`);
      setTimeout(() => setBanner(''), 5600);
      battleAudio.playUiPing(1040);
    }
  } catch (err) {
    console.warn('Tactical drill launch error:', err);
  }
}

async function openTrainingMapexModal(tab = 'drills') {
  const modal = document.getElementById('trainingMapexModal');
  if (modal) modal.style.display = appActiveMode === 'trainer' ? 'flex' : 'block';
  setTrainingMapexTab(tab);
  if (trainerActiveTab === 'drills') {
    renderTrainerDrillsAndDoctrinePane();
  } else if (trainerActiveTab === 'training') {
    await loadTrainingSyllabusAndCohort();
  } else {
    await refreshMapexDraftPicker();
  }
}

async function loadTrainingSyllabusAndCohort() {
  if (!trnModules.length) {
    const r = await fetch('/v1/training/modules');
    if (r.ok) trnModules = await r.json();
  }
  renderTrainingModuleCards();
  await refreshTrainingCohortTable();
}

function renderTrainingModuleCards() {
  const box = document.getElementById('trnModuleCardsList');
  const objBox = document.getElementById('trnModuleObjectivesBox');
  if (!box) return;
  if (!trnModules.length) {
    box.innerHTML = `<div style="font-size:10.5px; color:#94a3b8;">Loading Staff College modules…</div>`;
    return;
  }
  const cur = trnModules.find(m => m.module_id === trnSelectedModuleId) || trnModules[0];
  trnSelectedModuleId = cur.module_id;

  box.innerHTML = trnModules.map(m => {
    const sel = m.module_id === trnSelectedModuleId;
    const assistTag = m.allow_ai_staff_assist
      ? `<span class="bpl-tag-chip" style="border-color:#34d399; color:#a7f3d0;">🤖 AI Assist OK</span>`
      : `<span class="bpl-tag-chip" style="border-color:#f59e0b; color:#fde68a;">🔒 Unassisted Exam</span>`;
    return `<div class="gamer-unit-card ${sel ? 'selected' : ''}" data-trn-mod="${m.module_id}" style="flex-direction:column; align-items:flex-start; gap:3px;">
      <div style="display:flex; justify-content:space-between; width:100%; align-items:center; gap:6px;">
        <span style="font-family:var(--mono); font-size:9.5px; font-weight:900; color:#7dd3fc;">${m.course_code}</span>
        ${assistTag}
      </div>
      <div style="font-size:10.8px; font-weight:900; color:#f8fafc;">${m.title}</div>
      <div style="font-size:9.2px; color:#94a3b8;">
        Gates: Exp Win ≥${Math.round(m.min_expected_win_prob * 100)}% · MDCOA ≥${Math.round(m.min_mdcoa_win_prob * 100)}% · Max Cas ≤${Math.round(m.max_casualty_ceiling_pct)}% · Rubric ≥${Math.round(m.min_doctrinal_rubric_score)}
      </div>
    </div>`;
  }).join('');

  box.querySelectorAll('[data-trn-mod]').forEach(el => {
    el.addEventListener('click', async () => {
      trnSelectedModuleId = el.dataset.trnMod;
      renderTrainingModuleCards();
      await refreshTrainingCohortTable();
    });
  });

  if (objBox && cur) {
    objBox.innerHTML = `<div style="font-weight:900; color:#a7f3d0; margin-bottom:3px;">${cur.target_audience} (Seed #${cur.exam_seed})</div>` +
      (cur.learning_objectives || []).map(o => `• ${o}`).join('<br/>');
  }
}

async function refreshTrainingCohortTable() {
  const box = document.getElementById('trnCohortTableBox');
  if (!box) return;
  const r = await fetch(`/v1/training/cohort?module_id=${encodeURIComponent(trnSelectedModuleId)}`);
  if (!r.ok) return;
  const rows = await r.json();
  if (!rows.length) {
    box.innerHTML = `<div style="color:#94a3b8; padding:8px; text-align:center;">No syndicate submissions recorded yet for this module. Submit a plan to populate the Instructor Cohort Gradebook.</div>`;
    return;
  }
  box.innerHTML = `<table style="width:100%; border-collapse:collapse; font-size:9.5px;">
    <thead>
      <tr style="color:#93c5fd; text-align:left; border-bottom:1px solid rgba(148,163,184,0.25);">
        <th style="padding:3px 4px;">#</th>
        <th style="padding:3px 4px;">Officer</th>
        <th style="padding:3px 4px;">Syndicate</th>
        <th style="padding:3px 4px;">Status</th>
        <th style="padding:3px 4px;">DS Score</th>
        <th style="padding:3px 4px;">Exp / MDCOA</th>
        <th style="padding:3px 4px;">Cas</th>
      </tr>
    </thead>
    <tbody>
      ${rows.map((rec, i) => {
        const col = rec.qualification_status === 'DISTINCTION' ? '#34d399'
          : (rec.qualification_status === 'PASS' ? '#38bdf8'
          : (rec.qualification_status === 'RE-PLAN REQUIRED' ? '#facc15' : '#f87171'));
        return `<tr style="border-bottom:1px solid rgba(148,163,184,0.12);">
          <td style="padding:3px 4px; font-family:var(--mono);">${i + 1}</td>
          <td style="padding:3px 4px; font-weight:800; color:#f8fafc;">${rec.student_name}</td>
          <td style="padding:3px 4px; color:#cbd5e1;">${rec.syndicate_group}</td>
          <td style="padding:3px 4px; font-weight:900; color:${col};">${rec.qualification_status}</td>
          <td style="padding:3px 4px; font-family:var(--mono); font-weight:900;">${rec.overall_ds_score.toFixed(1)}</td>
          <td style="padding:3px 4px; font-family:var(--mono);">${(rec.expected_win_probability * 100).toFixed(0)}% / ${(rec.worst_case_mdcoa_win_probability * 100).toFixed(0)}%</td>
          <td style="padding:3px 4px; font-family:var(--mono);">${rec.mean_casualty_pct.toFixed(0)}%</td>
        </tr>`;
      }).join('')}
    </tbody>
  </table>`;
}

async function refreshMapexDraftPicker() {
  const row = document.getElementById('mapexDraftPickerRow');
  if (!row) return;
  const r = await fetch('/v1/battle-plans/drafts');
  const drafts = r.ok ? await r.json() : [];
  const activeName = currentReq?.plan?.coa_name || 'Current Active Battle Plan';
  let html = `<span style="font-weight:800; color:#fde047;">COAs in Comparison:</span>
    <span class="bpl-tag-chip" style="border-color:#34d399; color:#a7f3d0;">✓ Active: ${activeName}</span>`;
  if (drafts.length > 0) {
    html += drafts.slice(0, 5).map((d, idx) =>
      `<label style="display:inline-flex; align-items:center; gap:4px; background:rgba(15,23,42,0.9); border:1px solid rgba(56,189,248,0.35); border-radius:999px; padding:2px 8px; cursor:pointer;">
        <input type="checkbox" class="chk-mapex-draft" value="${d.draft_id}" ${idx < 2 ? 'checked' : ''} />
        <span>Draft #${d.draft_id}: ${d.draft_name}</span>
      </label>`
    ).join('');
  } else {
    html += `<span style="color:#94a3b8;">(No saved drafts checked — engine will auto-synthesize 2 contrasting Flank &amp; Night/EMCON COAs on this map for a 3-COA MDMP comparison)</span>`;
  }
  row.innerHTML = html;
}

function renderMapexComparisonResult(res) {
  latestMapexResponse = res;
  const briefEl = document.getElementById('mapexDecisionBriefBox');
  if (briefEl) {
    briefEl.innerHTML = `<b>🎖️ COMMANDER'S MDMP DECISION BRIEF:</b> ${res.commander_decision_brief}`;
  }
  const expBtn = document.getElementById('btnExportMapexMarkdown');
  if (expBtn) expBtn.disabled = false;

  const box = document.getElementById('mapexTablesContainer');
  if (!box) return;
  const headers = (res.enemy_coa_headers || []).map(h => h.split(' ')[0]);

  box.innerHTML = `
    <div style="background:rgba(12,21,38,0.96); border:1px solid rgba(52,211,153,0.35); border-radius:8px; padding:8px 10px; overflow-x:auto;">
      <div style="font-size:10px; font-weight:900; color:#6ee7b7; margin-bottom:5px;">1️⃣ WEIGHTED MDMP STEP 5 MULTI-COA DECISION MATRIX (${res.total_rollouts_executed.toLocaleString()} STOCHASTIC RUNS · ${res.elapsed_ms.toFixed(0)} ms · ${res.engine_backend})</div>
      <table style="width:100%; border-collapse:collapse; font-size:10px;">
        <thead>
          <tr style="color:#93c5fd; text-align:left; border-bottom:1px solid rgba(148,163,184,0.26);">
            <th style="padding:4px 6px;">Rank</th>
            <th style="padding:4px 6px;">Friendly Course of Action</th>
            <th style="padding:4px 6px;">MDMP Score</th>
            <th style="padding:4px 6px;">Expected Win</th>
            <th style="padding:4px 6px;">Worst-Case (MDCOA)</th>
            <th style="padding:4px 6px;">P50 Survival</th>
            <th style="padding:4px 6px;">Supply</th>
            <th style="padding:4px 6px;">Doctrine</th>
            <th style="padding:4px 6px;">Primary Vulnerability</th>
          </tr>
        </thead>
        <tbody>
          ${(res.ranked_coas || []).map(r => {
            const isWin = r.coa_id === res.recommended_coa_id;
            const isMax = r.coa_id === res.maximin_hedge_coa_id;
            return `<tr style="border-bottom:1px solid rgba(148,163,184,0.14); background:${isWin ? 'rgba(6,78,59,0.26)' : 'transparent'};">
              <td style="padding:5px 6px; font-family:var(--mono); font-weight:900; color:${isWin ? '#34d399' : '#e2e8f0'};">#${r.rank}</td>
              <td style="padding:5px 6px; font-weight:800; color:#f8fafc;">
                ${r.coa_label}
                ${isWin ? `<span class="bpl-tag-chip" style="border-color:#34d399; color:#a7f3d0;">★ RECOMMENDED</span>` : ''}
                ${isMax && !isWin ? `<span class="bpl-tag-chip" style="border-color:#facc15; color:#fef08a;">🛡️ MAXIMIN HEDGE</span>` : ''}
              </td>
              <td style="padding:5px 6px; font-family:var(--mono); font-weight:900; color:#fde047;">${r.weighted_mdmp_score.toFixed(1)} (${r.robustness_grade})</td>
              <td style="padding:5px 6px; font-family:var(--mono); font-weight:800; color:#34d399;">${(r.expected_win_probability * 100).toFixed(1)}%</td>
              <td style="padding:5px 6px; font-family:var(--mono); color:#fca5a5;">${(r.worst_case_mdcoa_win_probability * 100).toFixed(1)}% (${r.worst_case_enemy_coa_code})</td>
              <td style="padding:5px 6px; font-family:var(--mono);">${r.friendly_survival_p50_pct.toFixed(0)}%</td>
              <td style="padding:5px 6px; font-family:var(--mono);">${r.sustainment_endurance_pct.toFixed(0)}%</td>
              <td style="padding:5px 6px; font-family:var(--mono);">${r.doctrinal_sync_score.toFixed(0)}</td>
              <td style="padding:5px 6px; font-size:9.4px; color:#cbd5e1;">${r.key_risk}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>

    <div style="background:rgba(12,21,38,0.96); border:1px solid rgba(56,189,248,0.32); border-radius:8px; padding:8px 10px; overflow-x:auto;">
      <div style="font-size:10px; font-weight:900; color:#7dd3fc; margin-bottom:5px;">2️⃣ GAME-THEORETIC FRIENDLY × ENEMY COA STOCHASTIC WIN-RATE PAYOFF MATRIX</div>
      <table style="width:100%; border-collapse:collapse; font-size:10px;">
        <thead>
          <tr style="color:#fde047; text-align:left; border-bottom:1px solid rgba(148,163,184,0.26);">
            <th style="padding:4px 6px;">Friendly COA \\ Enemy COA</th>
            ${headers.map(h => `<th style="padding:4px 6px; text-align:center; font-family:var(--mono);">${h}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${(res.ranked_coas || []).map(r => `
            <tr style="border-bottom:1px solid rgba(148,163,184,0.14);">
              <td style="padding:5px 6px; font-weight:800; color:#f8fafc;">${r.coa_label}</td>
              ${(r.payoff_vs_enemy_coas || []).map(p => {
                const pct = p * 100;
                const bg = pct >= 75 ? 'rgba(16,185,129,0.26)' : (pct >= 55 ? 'rgba(234,179,8,0.20)' : 'rgba(239,68,68,0.24)');
                const fg = pct >= 75 ? '#6ee7b7' : (pct >= 55 ? '#fef08a' : '#fca5a5');
                return `<td style="padding:5px 6px; text-align:center; font-family:var(--mono); font-weight:900; background:${bg}; color:${fg};">${pct.toFixed(1)}%</td>`;
              }).join('')}
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function initTrainingAndMapexModal() {
  const modal = document.getElementById('trainingMapexModal');
  document.getElementById('btnOpenTrainingMapexModal')?.addEventListener('click', () => enterAppMode('trainer', { tab: trainerActiveTab || 'drills', preservePlan: true }));
  document.getElementById('btnLaunchTrainingSuite')?.addEventListener('click', () => enterAppMode('trainer', { tab: 'training', preservePlan: true }));
  document.getElementById('btnLaunchMapexSuite')?.addEventListener('click', () => enterAppMode('trainer', { tab: 'mapex', preservePlan: true }));
  document.getElementById('btnSimOpenMapexCompare')?.addEventListener('click', () => enterAppMode('trainer', { tab: 'mapex', preservePlan: true }));
  document.getElementById('btnSimOpenCourseGrade')?.addEventListener('click', () => enterAppMode('trainer', { tab: 'training', preservePlan: true }));
  document.getElementById('btnTrainerOpenPlanner')?.addEventListener('click', () => enterAppMode('planner', { preservePlan: true }));
  document.getElementById('btnTrainerOpenMonteCarlo')?.addEventListener('click', () => enterAppMode('simulation', { preservePlan: true }));
  document.getElementById('btnTrainerOpenSinglePlayer')?.addEventListener('click', () => enterAppMode('singleplayer', { preservePlan: true, openStep4Ready: true }));
  document.getElementById('btnCloseTrainingMapexModal')?.addEventListener('click', () => {
    if (appActiveMode === 'trainer') {
      openAppModeLaunchSelector(false);
    } else if (modal) {
      modal.style.display = 'none';
    }
  });
  document.getElementById('btnTabTacticalDrills')?.addEventListener('click', () => {
    setTrainingMapexTab('drills');
    renderTrainerDrillsAndDoctrinePane();
  });
  document.getElementById('btnTabTrainingCourse')?.addEventListener('click', async () => {
    setTrainingMapexTab('training');
    await loadTrainingSyllabusAndCohort();
  });
  document.getElementById('btnTabMapexCompare')?.addEventListener('click', async () => {
    setTrainingMapexTab('mapex');
    await refreshMapexDraftPicker();
  });

  document.getElementById('btnLoadTrainingModuleMap')?.addEventListener('click', async () => {
    const r = await fetch(`/v1/training/modules/${encodeURIComponent(trnSelectedModuleId)}/baseline`);
    if (!r.ok) return;
    const data = await r.json();
    if (data?.configured_request) {
      await loadMonteCarloRequestObject(data.configured_request);
      await enterAppMode('planner', { preservePlan: true });
      setBanner(`🎓 Loaded ${data.module?.course_code || ''}: ${data.module?.title || ''} (Seed #${data.module?.exam_seed || ''}) into 3D Battle Planner — refine siting & click [🎓 DS Trainer Grade →]!`);
      setTimeout(() => setBanner(''), 5500);
    }
  });

  document.getElementById('btnSubmitTrainingExam')?.addEventListener('click', async () => {
    const btn = document.getElementById('btnSubmitTrainingExam');
    const box = document.getElementById('trnGradeResultBox');
    const chip = document.getElementById('trnQualStatusChip');
    if (!currentReq) return;
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Evaluating 6 Enemy COAs…'; }
    try {
      const r = await fetch('/v1/training/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          module_id: trnSelectedModuleId,
          student_name: document.getElementById('trnStudentNameInput')?.value || 'MAJ Student',
          syndicate_group: document.getElementById('trnSyndicateInput')?.value || 'Syndicate Alpha',
          submitted_plan_request: currentReq,
          rollouts_per_coa: 256,
          prefer_gpu: true,
        }),
      });
      if (r.ok) {
        const g = await r.json();
        if (chip) {
          chip.textContent = `${g.qualification_status} · ${g.overall_ds_score.toFixed(1)}/100`;
          chip.style.borderColor = (g.qualification_status === 'DISTINCTION' || g.qualification_status === 'PASS') ? '#34d399' : '#facc15';
        }
        if (box) {
          box.innerHTML = `<div style="font-weight:800; color:#f8fafc; margin-bottom:5px;">${g.ds_instructor_critique}</div>
            <div style="display:flex; gap:5px; flex-wrap:wrap; margin-bottom:6px;">
              <span class="bpl-tag-chip">${g.passed_win_gate ? '✅' : '❌'} Exp Win ${(g.expected_win_probability * 100).toFixed(1)}%</span>
              <span class="bpl-tag-chip">${g.passed_mdcoa_gate ? '✅' : '❌'} MDCOA ${(g.worst_case_mdcoa_win_probability * 100).toFixed(1)}%</span>
              <span class="bpl-tag-chip">${g.passed_casualty_gate ? '✅' : '❌'} Casualties ${g.mean_casualty_pct.toFixed(1)}%</span>
              <span class="bpl-tag-chip">${g.passed_doctrine_gate ? '✅' : '❌'} Rubric ${g.doctrinal_rubric_mean.toFixed(1)}</span>
              <span class="bpl-tag-chip">${g.passed_ai_assist_rule ? '✅' : '❌'} AI Rule</span>
            </div>
            <div style="font-weight:800; color:#fde047; margin-bottom:2px;">Directing-Staff Remedial Coaching:</div>
            ${(g.remedial_coaching_steps || []).map(s => `• ${s}`).join('<br/>')}`;
        }
        await refreshTrainingCohortTable();
      }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '📝 Submit Plan for DS Grading'; }
    }
  });

  document.getElementById('btnRunMapexComparison')?.addEventListener('click', async () => {
    const btn = document.getElementById('btnRunMapexComparison');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Running N×6 Payoff Matrix…'; }
    try {
      const friendly_coas = [];
      if (currentReq) {
        friendly_coas.push({
          coa_id: 'coa_active',
          coa_label: `COA 1 — ${currentReq.plan?.coa_name || 'Active Operational Plan'}`,
          request: currentReq,
        });
      }
      const checkedIds = Array.from(document.querySelectorAll('.chk-mapex-draft:checked')).map(el => Number(el.value));
      for (let i = 0; i < checkedIds.length; i++) {
        const dr = await fetch(`/v1/battle-plans/drafts/${checkedIds[i]}`);
        if (dr.ok) {
          const rec = await dr.json();
          if (rec?.draft_request) {
            friendly_coas.push({
              coa_id: `draft_${checkedIds[i]}`,
              coa_label: `COA ${friendly_coas.length + 1} — ${rec.summary?.draft_name || 'Draft COA'}`,
              request: rec.draft_request,
            });
          }
        }
      }
      const r = await fetch('/v1/mapex/compare-coas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          exercise_title: document.getElementById('mapexTitleInput')?.value || 'MAPEX Multi-COA Comparison',
          friendly_coas,
          rollouts_per_matchup: 200,
          prefer_gpu: true,
        }),
      });
      if (r.ok) {
        const res = await r.json();
        renderMapexComparisonResult(res);
      }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '📊 Run N×6 Multi-COA Matrix'; }
    }
  });

  document.getElementById('btnExportMapexMarkdown')?.addEventListener('click', () => {
    if (!latestMapexResponse?.markdown_decision_dossier) return;
    const blob = new Blob([latestMapexResponse.markdown_decision_dossier], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'MAPEX_MDMP_COA_Decision_Dossier.md';
    a.click();
    URL.revokeObjectURL(url);
  });
}

// ============================================================================
// ECHELON-ADAPTIVE BATTLE PLAN STUDIO (PLATOON -> CHOD) & MODEL-ASSISTED OCOKA SITING
// ============================================================================
function isPlanStudioDockedActive() {
  const modal = document.getElementById('battleSetupModal');
  return !!(modal && modal.style.display !== 'none' && wizCurrentStep === 3);
}

function closePlanStudioOverlays() {
  document.body.classList.remove('plan-studio-open');
  pendingChodMapPick = null;
  studioLatestSiting = null;
  studioFloatingPinEls = [];
  const layer = document.getElementById('sitingFloatingLayer');
  if (layer) layer.innerHTML = '';
  if (typeof sandModel?.clearSitingRecommendations === 'function') {
    sandModel.clearSitingRecommendations();
  }
}

function syncStudioModeFromCommandRole() {
  if (bsCommandRole <= 1) {
    setPlanStudioMode('tactical', false);
  } else if (bsCommandRole === 2) {
    setPlanStudioMode('operational', false);
  } else {
    setPlanStudioMode('strategic', false);
  }
}

function syncPlanStudioOnStepChange() {
  const modal = document.getElementById('battleSetupModal');
  const openStep3 = !!(modal && modal.style.display !== 'none' && wizCurrentStep === 3);
  if (!openStep3) {
    closePlanStudioOverlays();
    return;
  }
  document.body.classList.toggle('plan-studio-open', studioDockedEnabled);
  const dockBtn = document.getElementById('btnStudioToggleDock');
  if (dockBtn) {
    dockBtn.textContent = studioDockedEnabled ? '◧ Docked 3D' : '⤢ Wide View';
  }
  syncStudioModeFromCommandRole();
  refreshEchelonPlanStudio();
}

function setPlanStudioMode(modeKey, triggerScan = true) {
  studioActiveMode = ['tactical', 'operational', 'strategic'].includes(modeKey) ? modeKey : 'tactical';
  document.querySelectorAll('[data-studiomode]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.studiomode === studioActiveMode);
  });
  const pTac = document.getElementById('studioPaneTactical');
  const pOp = document.getElementById('studioPaneOperational');
  const pStr = document.getElementById('studioPaneStrategic');
  if (pTac) pTac.style.display = studioActiveMode === 'tactical' ? 'block' : 'none';
  if (pOp) pOp.style.display = studioActiveMode === 'operational' ? 'block' : 'none';
  if (pStr) pStr.style.display = studioActiveMode === 'strategic' ? 'block' : 'none';

  const echBadge = document.getElementById('studioActiveEchelonBadge');
  const rankNames = ['PLATOON (•••)', 'COMPANY / BN (I/II)', 'BRIGADE / DIV (X/XX)', 'ARMY / JTF (XXX)', 'CHIEF OF DEFENSE (CHOD)'];
  if (echBadge) echBadge.textContent = rankNames[bsCommandRole] || 'ADAPTIVE';

  if (isPlanStudioDockedActive()) {
    refreshEchelonPlanStudio(triggerScan);
  }
}

function studioVerbToSitingRoleAndTaskKind(verb) {
  switch (verb) {
    case 'overwatch_sbf': return { sitingRole: 'overwatch_sbf', taskKind: 2, roleKey: 'sbf' };
    case 'hold': return { sitingRole: 'reverse_slope_ambush', taskKind: 0, roleKey: 'hold' };
    case 'recce': return { sitingRole: 'stealth_forward_recce', taskKind: 10, roleKey: 'recce' };
    case 'breach': return { sitingRole: 'assault_staging', taskKind: 3, roleKey: 'breach' };
    case 'smoke': return { sitingRole: 'indirect_fires_defilade', taskKind: 8, roleKey: 'smoke' };
    case 'left_flank': return { sitingRole: 'auto', taskKind: 1, roleKey: 'left_flank' };
    case 'right_flank': return { sitingRole: 'auto', taskKind: 1, roleKey: 'right_flank' };
    default: return { sitingRole: 'auto', taskKind: 1, roleKey: 'assault' };
  }
}

function refreshEchelonPlanStudio(triggerScan = true) {
  if (!currentReq?.scenario) return;
  const blues = (currentReq.scenario.units || []).filter(u => u.faction === 0 && !u.is_offmap_reinforcement);
  if (!blues.length) return;
  if (!studioSelectedUnitId || !blues.some(u => u.unit_id === studioSelectedUnitId)) {
    studioSelectedUnitId = blues[0].unit_id;
  }

  // 1. Render Unit Chip Strip (Tactical Sketchpad)
  const strip = document.getElementById('studioUnitChipsRow');
  if (strip) {
    strip.innerHTML = blues.map(u => {
      const isAct = u.unit_id === studioSelectedUnitId;
      return `<button type="button" class="studio-unit-chip ${isAct ? 'active' : ''}" data-suid="${u.unit_id}" title="${u.callsign}">
        ${unitEmojiForTemplate(u)} ${compactUnitCallsign(u)}
      </button>`;
    }).join('');
    strip.querySelectorAll('[data-suid]').forEach(btn => {
      btn.addEventListener('click', () => {
        studioSelectedUnitId = btn.dataset.suid;
        const uSpec = blues.find(x => x.unit_id === studioSelectedUnitId);
        if (uSpec) sandModel.showUnitRanges(uSpec, false);
        refreshEchelonPlanStudio(true);
        battleAudio.playUiPing(900);
      });
    });
  }

  // 2. Render 4-Phase Combined-Arms Operational Timeline (Brigade / Division Mode)
  renderStudioOperationalTimeline(blues);

  // 3. Trigger Model-Assisted OCOKA Siting Scan for Selected Unit when in Tactical or Operational Mode
  if (triggerScan && (studioActiveMode === 'tactical' || studioActiveMode === 'operational')) {
    requestStudioUnitSiting(studioSelectedUnitId);
  } else if (studioActiveMode === 'strategic') {
    sandModel.clearSitingRecommendations();
    const layer = document.getElementById('sitingFloatingLayer');
    if (layer) layer.innerHTML = '';
    studioFloatingPinEls = [];
  }
}

function renderStudioOperationalTimeline(blues) {
  const box = document.getElementById('studioOperationalTimelineBox');
  if (!box || !currentReq?.plan) return;
  const tasks = currentReq.plan.sync_matrix || [];
  const phases = [
    { key: '0', title: '⚡ PHASE I (H+00): PRE-H RECCE, IADS & SHAPING FIRES', color: '#38bdf8', items: [] },
    { key: '90', title: '🧨 PHASE II: SMOKE, OBSTACLE BREACH & FIXING SBF', color: '#facc15', items: [] },
    { key: '240', title: '⚔️ PHASE III: MAIN EFFORT ENVELOPMENT & BREAKOUT', color: '#34d399', items: [] },
    { key: '480', title: '🛡️ PHASE IV: OPERATIONAL RESERVE & CSS SUSTAINMENT', color: '#c084fc', items: [] },
  ];

  blues.forEach(u => {
    const uTasks = tasks.filter(t => t.assigned_unit_id === u.unit_id);
    const pt = uTasks[uTasks.length - 1] || uTasks[0] || null;
    const tSec = Number(pt?.earliest_start_sec || 0);
    const kind = pt?.kind ?? 1;
    let bucket = 0;
    if (tSec >= 360 || kind === 6) bucket = 3;
    else if (tSec >= 170 || (kind === 1 && (pt?.depends_on_task_ids?.length || 0) > 0)) bucket = 2;
    else if (tSec >= 45 || kind === 3 || kind === 2 || kind === 8) bucket = 1;
    else if (kind === 1) bucket = 2;
    phases[bucket].items.push({ u, pt });
  });

  box.innerHTML = phases.map(ph => `
    <div style="background:rgba(9,15,26,0.9); border:1px solid rgba(148,163,184,0.22); border-left:3px solid ${ph.color}; border-radius:7px; padding:6px 8px;">
      <div style="font-size:9px; font-weight:900; color:${ph.color}; margin-bottom:4px;">${ph.title} (${ph.items.length})</div>
      ${ph.items.length === 0
        ? '<div style="font-size:8.8px; color:#64748b;">No units assigned to this phase.</div>'
        : ph.items.map(({ u, pt }) => {
            const tx = Math.round(pt?.target_x_m || u.pos_x_m);
            const ty = Math.round(pt?.target_y_m || u.pos_y_m);
            const mgrs = worldToMgrsString(tx, ty).split(' ').slice(-2).join(' ');
            const wpsCnt = (pt?.waypoints_xy_m || []).length;
            return `<div style="display:flex; justify-content:space-between; align-items:center; gap:5px; padding:3px 0; border-top:1px solid rgba(148,163,184,0.12); font-size:9.4px;">
              <span style="font-weight:800; color:#f1f5f9; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${unitEmojiForTemplate(u)} ${compactUnitCallsign(u)} <span style="color:#94a3b8; font-family:var(--mono); font-size:8.5px;">[${mgrs}${wpsCnt ? ` · ${wpsCnt}wp` : ''}]</span></span>
              <div style="display:flex; gap:3px; flex-shrink:0;">
                <button type="button" class="btn-op-focus-ocoka" data-uid="${u.unit_id}" style="padding:2px 6px; font-size:8.6px; font-weight:800; border-color:#34d399; color:#a7f3d0;" title="Show Top-3 OCOKA Terrain Pins on 3D Map &amp; switch to Unit Sketchpad">📍 Best Terrain</button>
              </div>
            </div>`;
          }).join('')}
    </div>
  `).join('');

  box.querySelectorAll('.btn-op-focus-ocoka').forEach(btn => {
    btn.addEventListener('click', () => {
      studioSelectedUnitId = btn.dataset.uid;
      setPlanStudioMode('tactical', true);
      battleAudio.playUiPing(940);
    });
  });
}

async function requestStudioUnitSiting(unitId, anchorX = null, anchorY = null) {
  if (!currentReq?.scenario || !unitId) return null;
  const { sitingRole, taskKind } = studioVerbToSitingRoleAndTaskKind(studioSelectedVerb);
  const payload = {
    scenario: currentReq.scenario,
    unit_id: unitId,
    siting_role: sitingRole,
    task_kind: taskKind,
    focus_target_x_m: currentReq.scenario.objective_x_m,
    focus_target_y_m: currentReq.scenario.objective_y_m,
    top_k: 3,
    compute_route_from_current: true,
  };
  if (anchorX !== null && anchorY !== null) {
    payload.anchor_hint_x_m = anchorX;
    payload.anchor_hint_y_m = anchorY;
  }
  try {
    const resp = await fetch('/v1/plan/recommend-siting', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) return null;
    const rec = await resp.json();
    studioLatestSiting = rec;
    studioActivePinRank = 1;
    sandModel.setSitingRecommendations(rec, 1);
    renderStudioOcokaCandidates(rec);
    rebuildFloatingSitingPinsDom(rec);
    return rec;
  } catch (_) {
    return null;
  }
}

function renderStudioOcokaCandidates(rec) {
  const listEl = document.getElementById('studioOcokaCandidatesList');
  const hdrEl = document.getElementById('studioOcokaHeaderLbl');
  if (!listEl) return;
  if (!rec || !Array.isArray(rec.candidates) || !rec.candidates.length) {
    listEl.innerHTML = '<div style="font-size:9px; color:#94a3b8; padding:4px;">Select a friendly formation to compute OCOKA terrain pins.</div>';
    return;
  }
  if (hdrEl) {
    hdrEl.textContent = `★ ${rec.role_display_label.toUpperCase()} — TOP ${rec.candidates.length} PINS`;
  }
  listEl.innerHTML = rec.candidates.map(pin => {
    const mgrs = worldToMgrsString(pin.pos_x_m, pin.pos_y_m).split(' ').slice(-3).join(' ');
    const rankIcon = pin.rank === 1 ? '★ #1' : `#${pin.rank}`;
    const scoreCol = pin.suitability_score_pct >= 76 ? '#34d399' : '#38bdf8';
    return `
      <div class="siting-cand-card" data-pinrank="${pin.rank}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:5px; margin-bottom:2px;">
          <span style="font-size:9.6px; font-weight:900; color:${scoreCol};">${rankIcon} (${pin.suitability_score_pct.toFixed(0)}%) · ${pin.terrain_badge}</span>
          <span style="font-family:var(--mono); font-size:8.4px; color:#94a3b8;" title="Auto-computed read-only MGRS">${mgrs}</span>
        </div>
        <div style="font-size:8.8px; color:#cbd5e1; margin-bottom:4px; line-height:1.34;">${pin.ocoka_rationale}</div>
        <div style="display:flex; gap:4px;">
          <button type="button" class="btn-apply-pin-target btn-primary" data-prank="${pin.rank}" style="flex:1; padding:3px 6px; font-size:8.9px; font-weight:900;">🎯 Set Battle Pos + A* Route</button>
          <button type="button" class="btn-apply-pin-deploy" data-prank="${pin.rank}" style="padding:3px 6px; font-size:8.8px; font-weight:800; border-color:#facc15; color:#fef08a;" title="Move unit's initial H+00 deployment directly to this viable terrain cell">📍 H+00 Pos</button>
        </div>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('.siting-cand-card').forEach(card => {
    card.addEventListener('mouseenter', () => {
      studioActivePinRank = Number(card.dataset.pinrank || 1);
      if (studioLatestSiting) sandModel.setSitingRecommendations(studioLatestSiting, studioActivePinRank);
    });
  });

  listEl.querySelectorAll('.btn-apply-pin-target').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const pin = rec.candidates.find(c => Number(c.rank) === Number(btn.dataset.prank));
      if (pin) await applyOcokaPinToUnit(rec.unit_id, pin, false);
    });
  });

  listEl.querySelectorAll('.btn-apply-pin-deploy').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const pin = rec.candidates.find(c => Number(c.rank) === Number(btn.dataset.prank));
      if (pin) await applyOcokaPinToUnit(rec.unit_id, pin, true);
    });
  });
}

function rebuildFloatingSitingPinsDom(rec) {
  const layer = document.getElementById('sitingFloatingLayer');
  if (!layer) return;
  layer.innerHTML = '';
  studioFloatingPinEls = [];
  if (!rec || !Array.isArray(rec.candidates) || !isPlanStudioDockedActive()) return;

  rec.candidates.forEach(pin => {
    const el = document.createElement('div');
    el.className = `siting-floating-pin rank-${pin.rank}`;
    el.innerHTML = `<span>${pin.rank === 1 ? '★ #1' : `#${pin.rank}`}</span><span>${pin.suitability_score_pct.toFixed(0)}% · ${pin.terrain_badge}</span>`;
    el.title = `${pin.ocoka_rationale}\nClick to snap ${rec.unit_callsign} to this terrain position!`;
    el.addEventListener('mouseenter', () => {
      studioActivePinRank = Number(pin.rank);
      sandModel.setSitingRecommendations(rec, studioActivePinRank);
    });
    el.addEventListener('click', async (e) => {
      e.stopPropagation();
      const asDeploy = studioMapClickMode === 'snap_deploy';
      await applyOcokaPinToUnit(rec.unit_id, pin, asDeploy);
    });
    layer.appendChild(el);
    studioFloatingPinEls.push({ pin, el });
  });
  updateFloatingSitingPins2d();
}

function updateFloatingSitingPins2d() {
  if (!studioFloatingPinEls.length) return;
  if (!isPlanStudioDockedActive()) {
    closePlanStudioOverlays();
    return;
  }
  for (const item of studioFloatingPinEls) {
    const p = sandModel.worldToTable(item.pin.pos_x_m, item.pin.pos_y_m);
    p.y += 0.055;
    const scr = projectToScreen(p);
    if (!scr) {
      item.el.style.display = 'none';
      continue;
    }
    item.el.style.display = 'inline-flex';
    item.el.style.left = `${scr.x}px`;
    item.el.style.top = `${scr.y}px`;
  }
}

async function applyOcokaPinToUnit(unitId, pin, setAsInitialDeploy = false) {
  if (!currentReq?.scenario || !currentReq?.plan || !pin) return;
  const u = (currentReq.scenario.units || []).find(x => x.unit_id === unitId);
  if (!u) return;
  pushPlanStudioUndoSnapshot();

  if (setAsInitialDeploy) {
    u.pos_x_m = pin.pos_x_m;
    u.pos_y_m = pin.pos_y_m;
    await loadMonteCarloRequestObject(currentReq);
    await createOrStageLiveGame(currentReq);
    sandModel.spawnCommandRipple(pin.pos_x_m, pin.pos_y_m, 0xfacc15);
    showStudioStatus(`📍 Snapped <b>${compactUnitCallsign(u)}</b> H+00 deployment to <b>${pin.terrain_badge}</b> (${pin.suitability_score_pct.toFixed(0)}% OCOKA).`);
    await requestStudioUnitSiting(unitId);
    battleAudio.playUiPing(1020);
    return;
  }

  const { taskKind, roleKey } = studioVerbToSitingRoleAndTaskKind(studioSelectedVerb);
  const delaySec = Number(document.getElementById('studioPhaseDelaySel')?.value || 0);
  const waitBreach = !!document.getElementById('chkStudioAfterBreach')?.checked;
  const appendSequel = !!document.getElementById('chkStudioAppendPhase')?.checked;

  const existingTasks = (currentReq.plan.sync_matrix || []).filter(t => t.assigned_unit_id === unitId);
  let depIds = [];
  if (waitBreach) {
    const breachIds = (currentReq.plan.sync_matrix || [])
      .filter(t => t.kind === 3 && t.assigned_unit_id !== unitId)
      .map(t => t.task_id);
    depIds.push(...breachIds);
  }
  if (appendSequel && existingTasks.length > 0) {
    const prevTask = existingTasks[existingTasks.length - 1];
    if (prevTask?.task_id) depIds.push(prevTask.task_id);
  } else {
    currentReq.plan.sync_matrix = (currentReq.plan.sync_matrix || []).filter(t => t.assigned_unit_id !== unitId);
  }

  const seqNum = appendSequel ? existingTasks.length + 1 : 1;
  currentReq.plan.sync_matrix.push({
    task_id: `studio_${roleKey}_${unitId}_p${seqNum}`,
    assigned_unit_id: unitId,
    kind: taskKind,
    earliest_start_sec: appendSequel ? Math.max(delaySec, 120 * seqNum) : delaySec,
    depends_on_task_ids: [...new Set(depIds)],
    c2_delay_sec: 2.0,
    target_x_m: pin.pos_x_m,
    target_y_m: pin.pos_y_m,
    waypoints_xy_m: Array.isArray(pin.route_waypoints_xy_m) ? pin.route_waypoints_xy_m : [],
    target_unit_id: '',
    expected_duration_sec: Math.max(300, (currentReq.horizon_sec || 3600) * 0.72),
    weibull_shape_k: 2.2,
    shoot_and_scoot_m: (taskKind === 4 || taskKind === 8) ? 200.0 : 0.0,
  });

  if (currentReq.plan.plan_origin !== 'FROM_SCRATCH') {
    currentReq.plan.plan_origin = 'MODIFIED_TEMPLATE';
  }
  syncWizardPlanOriginBadge();
  sandModel.setActivePlan(currentReq.plan);
  await createOrStageLiveGame(currentReq);
  renderWizardUnitPlanTable();
  renderStudioOperationalTimeline((currentReq.scenario.units || []).filter(x => x.faction === 0 && !x.is_offmap_reinforcement));
  sandModel.spawnCommandRipple(pin.pos_x_m, pin.pos_y_m, 0x34d399);
  const mgrs = worldToMgrsString(pin.pos_x_m, pin.pos_y_m).split(' ').slice(-3).join(' ');
  showStudioStatus(`🧲 Sited <b>${compactUnitCallsign(u)}</b> → <b>${pin.terrain_badge}</b> (${pin.suitability_score_pct.toFixed(0)}% OCOKA · ${mgrs}${depIds.length ? ' · Chained' : ''}).`);
  battleAudio.playUiPing(1040);
}

async function handlePlanStudioMapClick(wx, wy, isRightClick = false) {
  if (!currentReq?.scenario) return false;

  // 1. CHOD Main / Supporting Objective Map Picker
  if (pendingChodMapPick) {
    const mode = pendingChodMapPick;
    pendingChodMapPick = null;
    const mgrs = worldToMgrsString(wx, wy).split(' ').slice(-2).join(' ');
    if (mode === 'main') {
      chodMainObjXY = [Math.round(wx), Math.round(wy)];
      currentReq.scenario.objective_x_m = chodMainObjXY[0];
      currentReq.scenario.objective_y_m = chodMainObjXY[1];
      const b = document.getElementById('btnChodPickMainObj');
      if (b) b.textContent = `🎯 Main Obj: ${mgrs}`;
      sandModel.spawnCommandRipple(wx, wy, 0xfacc15);
      showStudioStatus(`🎯 Main Effort Objective set to <b>${mgrs}</b>. Click <b>Compile Joint Directive</b> to site forces.`);
    } else {
      chodSuppObjXY = [Math.round(wx), Math.round(wy)];
      const b = document.getElementById('btnChodPickSuppObj');
      if (b) b.textContent = `📌 Fix Sector: ${mgrs}`;
      sandModel.spawnCommandRipple(wx, wy, 0x38bdf8);
      showStudioStatus(`📌 Supporting Effort Fixing Sector set to <b>${mgrs}</b>.`);
    }
    setBanner('');
    battleAudio.playUiPing(980);
    return true;
  }

  // 2. Check if user clicked directly on a friendly 3D unit to select it in the Plan Studio
  const cs = Math.max(40, currentReq.scenario.terrain?.cell_size_meters || 60);
  const pickRadius = Math.max(150, cs * 2.6);
  const blues = (currentReq.scenario.units || []).filter(u => u.faction === 0 && !u.is_offmap_reinforcement);
  if (!isRightClick && studioMapClickMode !== 'add_waypoint') {
    let hitUnit = null;
    let bestD = pickRadius;
    for (const u of blues) {
      const d = Math.hypot(u.pos_x_m - wx, u.pos_y_m - wy);
      if (d < bestD) {
        bestD = d;
        hitUnit = u;
      }
    }
    if (hitUnit && hitUnit.unit_id !== studioSelectedUnitId) {
      studioSelectedUnitId = hitUnit.unit_id;
      sandModel.showUnitRanges(hitUnit, false);
      sandModel.spawnCommandRipple(hitUnit.pos_x_m, hitUnit.pos_y_m, 0x38bdf8);
      if (studioActiveMode === 'strategic') {
        setPlanStudioMode('tactical', true);
      } else {
        refreshEchelonPlanStudio(true);
      }
      battleAudio.playUiPing(880);
      return true;
    }
  }

  // 3. In Tactical or Operational Mode: Magnetic Smart-Snap or Multi-Waypoint Route Sketching on 3D Terrain!
  if (!studioSelectedUnitId && blues.length) {
    studioSelectedUnitId = blues[0].unit_id;
  }
  if (!studioSelectedUnitId) return false;

  if (studioMapClickMode === 'add_waypoint') {
    // Snap waypoint to viable domain terrain nearby so ground routes never place waypoints in ocean/cliffs!
    const rec = await requestStudioUnitSiting(studioSelectedUnitId, Math.round(wx), Math.round(wy));
    const snapX = rec?.candidates?.[0]?.pos_x_m ?? Math.round(wx);
    const snapY = rec?.candidates?.[0]?.pos_y_m ?? Math.round(wy);
    const uTasks = (currentReq.plan.sync_matrix || []).filter(t => t.assigned_unit_id === studioSelectedUnitId);
    let task = uTasks[uTasks.length - 1];
    if (!task) {
      await applyOcokaPinToUnit(studioSelectedUnitId, rec?.candidates?.[0] || {
        pos_x_m: snapX,
        pos_y_m: snapY,
        suitability_score_pct: 80,
        terrain_badge: 'Route Target',
        route_waypoints_xy_m: [],
      }, false);
    } else {
      pushPlanStudioUndoSnapshot();
      if (!Array.isArray(task.waypoints_xy_m)) task.waypoints_xy_m = [];
      // Previous target becomes intermediate waypoint and newly clicked point becomes the next leg!
      if (task.target_x_m > 1 && task.target_y_m > 1) {
        task.waypoints_xy_m.push([task.target_x_m, task.target_y_m]);
      }
      task.target_x_m = snapX;
      task.target_y_m = snapY;
      sandModel.setActivePlan(currentReq.plan);
      await createOrStageLiveGame(currentReq);
      renderWizardUnitPlanTable();
      sandModel.spawnCommandRipple(snapX, snapY, 0x38bdf8);
      showStudioStatus(`✏️ Added viable terrain waypoint leg (#${task.waypoints_xy_m.length}) for selected formation.`);
      battleAudio.playUiPing(960);
    }
    return true;
  }

  // Magnetic Smart-Snap around clicked sector (`snap_target` or `snap_deploy`)
  const rec = await requestStudioUnitSiting(studioSelectedUnitId, Math.round(wx), Math.round(wy));
  if (rec?.candidates?.length) {
    await applyOcokaPinToUnit(studioSelectedUnitId, rec.candidates[0], studioMapClickMode === 'snap_deploy');
  }
  return true;
}

function showStudioStatus(htmlMsg) {
  const el = document.getElementById('studioQuickStatusBar');
  if (!el) return;
  el.style.display = 'block';
  el.innerHTML = htmlMsg;
}

function initEchelonPlanStudioUi() {
  document.getElementById('btnStudioToggleDock')?.addEventListener('click', () => {
    studioDockedEnabled = !studioDockedEnabled;
    syncPlanStudioOnStepChange();
    battleAudio.playUiPing(880);
  });

  document.querySelectorAll('[data-studiomode]').forEach(btn => {
    btn.addEventListener('click', () => {
      setPlanStudioMode(btn.dataset.studiomode, true);
      battleAudio.playUiPing(920);
    });
  });

  document.querySelectorAll('#studioVerbGrid [data-sverb]').forEach(btn => {
    btn.addEventListener('click', () => {
      studioSelectedVerb = btn.dataset.sverb;
      document.querySelectorAll('#studioVerbGrid [data-sverb]').forEach(b => b.classList.toggle('active', b === btn));
      if (studioSelectedUnitId) requestStudioUnitSiting(studioSelectedUnitId);
      battleAudio.playUiPing(900);
    });
  });

  document.querySelectorAll('[data-smapmode]').forEach(btn => {
    btn.addEventListener('click', () => {
      studioMapClickMode = btn.dataset.smapmode;
      document.querySelectorAll('[data-smapmode]').forEach(b => b.classList.toggle('active', b === btn));
      battleAudio.playUiPing(880);
    });
  });

  document.getElementById('btnStudioRefreshPins')?.addEventListener('click', () => {
    if (studioSelectedUnitId) requestStudioUnitSiting(studioSelectedUnitId);
  });

  // 1-Click Global OCOKA Auto-Siting Across All Friendly Formations
  document.getElementById('btnStudioAutoSiteAll')?.addEventListener('click', async () => {
    if (!currentReq) return;
    pushPlanStudioUndoSnapshot();
    const btn = document.getElementById('btnStudioAutoSiteAll');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Auto-Siting OCOKA…'; }
    try {
      const resp = await fetch('/v1/plan/auto-site-formation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          current_request: currentReq,
          reposition_initial_deployment: true,
          optimize_battle_positions_and_routes: true,
        }),
      });
      if (resp.ok) {
        const res = await resp.json();
        await loadMonteCarloRequestObject(res.updated_request);
        await createOrStageLiveGame(currentReq);
        renderWizardUnitPlanTable();
        refreshEchelonPlanStudio(studioActiveMode !== 'strategic');
        showStudioStatus(
          `✅ <b>Auto-Sited ${res.sited_unit_count} Formations:</b> Mean Terrain Suitability <b>${res.mean_suitability_pct.toFixed(1)}%</b> · Min Dispersion <b>${res.deconfliction_min_spacing_m}m</b> + A* Viable Routes.`
        );
        battleAudio.playUiPing(1080);
      }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '🧭 Auto-Site All Units (OCOKA)'; }
    }
  });

  // 1-Click Instant 250-Run GPU Monte Carlo Quick-Test + Doctrinal Coach
  document.getElementById('btnStudioQuickTest')?.addEventListener('click', async () => {
    if (!currentReq) return;
    const btn = document.getElementById('btnStudioQuickTest');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Simulating…'; }
    try {
      const testReq = JSON.parse(JSON.stringify(currentReq));
      testReq.num_rollouts = 250;
      testReq.prefer_gpu = true;
      const [simResp, advResp] = await Promise.all([
        fetch('/v1/simulate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(testReq),
        }),
        fetch('/v1/advisor-diagnose', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(testReq),
        }),
      ]);
      if (simResp.ok) {
        const sim = await simResp.json();
        const adv = advResp.ok ? await advResp.json() : null;
        const winPct = ((sim.mission_success_probability || 0) * 100).toFixed(1);
        const survP50 = (sim.blue_strength_end_p50 || 0).toFixed(1);
        const tip = adv?.recommended_fix || sim.aar?.executive_summary || 'Combined-arms geometry validated.';
        const col = Number(winPct) >= 68 ? '#34d399' : (Number(winPct) >= 48 ? '#fde047' : '#fca5a5');
        showStudioStatus(
          `⚡ <b>250 Runs (${sim.elapsed_ms?.toFixed(0) || 12}ms):</b> <b style="color:${col};">${winPct}% Win Rate</b> · <b>${survP50}% P50 Survival</b><br/><span style="color:#93c5fd;">💡 Coach:</span> ${tip}`
        );
        battleAudio.playUiPing(1060);
      }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '⚡ Quick-Test (250)'; }
    }
  });

  // CHOD Joint Campaign Directive Controls
  document.querySelectorAll('#chodSchemeGrid [data-cscheme]').forEach(btn => {
    btn.addEventListener('click', () => {
      chodSelectedScheme = btn.dataset.cscheme;
      document.querySelectorAll('#chodSchemeGrid [data-cscheme]').forEach(b => b.classList.toggle('active', b === btn));
      battleAudio.playUiPing(900);
    });
  });

  const bindRangeLbl = (rngId, lblId, fmt) => {
    const r = document.getElementById(rngId);
    const l = document.getElementById(lblId);
    r?.addEventListener('input', () => { if (l) l.textContent = fmt(r.value); });
  };
  bindRangeLbl('rngChodAir', 'lblChodAir', v => `${v}%`);
  bindRangeLbl('rngChodSea', 'lblChodSea', v => `${v}%`);
  bindRangeLbl('rngChodCyber', 'lblChodCyber', v => `${v}%`);
  bindRangeLbl('rngChodFires', 'lblChodFires', v => `${v}%`);
  bindRangeLbl('rngChodResHr', 'lblChodResHr', v => `H+${Number(v).toFixed(1)}h`);

  document.getElementById('btnChodPickMainObj')?.addEventListener('click', () => {
    pendingChodMapPick = 'main';
    setBanner('🎯 Click any target location on the right-hand 3D Sand Table to designate the Campaign Main Effort Objective…');
    battleAudio.playUiPing(960);
  });
  document.getElementById('btnChodPickSuppObj')?.addEventListener('click', () => {
    pendingChodMapPick = 'supp';
    setBanner('📌 Click any location on the right-hand 3D Sand Table to designate the Supporting Effort Fixing Sector…');
    battleAudio.playUiPing(960);
  });

  document.getElementById('btnCompileChodDirective')?.addEventListener('click', async () => {
    if (!currentReq) return;
    pushPlanStudioUndoSnapshot();
    const btn = document.getElementById('btnCompileChodDirective');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Compiling Joint Directive & OCOKA Siting…'; }
    try {
      const payload = {
        command_role: bsCommandRole,
        campaign_scheme: chodSelectedScheme,
        main_effort_target_x_m: chodMainObjXY ? chodMainObjXY[0] : null,
        main_effort_target_y_m: chodMainObjXY ? chodMainObjXY[1] : null,
        supporting_effort_target_x_m: chodSuppObjXY ? chodSuppObjXY[0] : null,
        supporting_effort_target_y_m: chodSuppObjXY ? chodSuppObjXY[1] : null,
        air_sead_aewc_priority: Number(document.getElementById('rngChodAir')?.value || 85) / 100,
        maritime_asw_denial_priority: Number(document.getElementById('rngChodSea')?.value || 80) / 100,
        cyber_ew_pre_h_intensity: Number(document.getElementById('rngChodCyber')?.value || 80) / 100,
        fires_precision_prep_intensity: Number(document.getElementById('rngChodFires')?.value || 85) / 100,
        reserve_release_phase_hours: Number(document.getElementById('rngChodResHr')?.value || 3.0),
        roe_posture: document.getElementById('selChodRoe')?.value || 'surgical_low_collateral',
        auto_site_all_echelons: true,
        current_request: currentReq,
      };
      const resp = await fetch('/v1/plan/compile-echelon-directive', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (resp.ok) {
        const res = await resp.json();
        await loadMonteCarloRequestObject(res.updated_request);
        await createOrStageLiveGame(currentReq);
        syncWizardPlanOriginBadge();
        renderWizardUnitPlanTable();
        const logBox = document.getElementById('chodSubordinateLogBox');
        if (logBox) {
          logBox.style.display = 'block';
          logBox.innerHTML = `<div style="font-weight:900; color:#6ee7b7; margin-bottom:3px;">🏛️ ${res.command_role_label} — ${res.total_tasks_compiled} Tasks · ${res.mean_terrain_suitability_pct.toFixed(1)}% Mean OCOKA:</div>` +
            (res.subordinate_directives || []).map(d => `<div style="margin-bottom:3px;">• ${d}</div>`).join('');
        }
        showStudioStatus(
          `🏛️ <b>Compiled ${res.campaign_scheme_label}:</b> ${res.total_tasks_compiled} multi-domain orders &amp; OCOKA-sited across Land, Air, Sea &amp; Subsurface.`
        );
        battleAudio.playUiPing(1100);
      }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '🏛️ Compile Joint Directive & Auto-Site All Theater Forces'; }
    }
  });
}

// ============================================================================
// FLOATING MAP GESTURE, SMOOTH ZOOM & EXPLICIT ORDER-MODE PAD CONTROLLER
// ============================================================================
function zoomMapCameraByFactor(scaleFactor) {
  const offset = sandModel.camera.position.clone().sub(controls.target);
  const curDist = Math.max(0.05, offset.length());
  const nextDist = Math.max(controls.minDistance, Math.min(controls.maxDistance, curDist * scaleFactor));
  offset.setLength(nextDist);
  sandModel.camera.position.copy(controls.target).add(offset);
  controls.update();
}

function panMapCameraAxes(dirX, dirZ) {
  const offset = sandModel.camera.position.clone().sub(controls.target);
  const dist = Math.max(0.18, offset.length());
  const step = dist * 0.14;
  // Project camera forward & right onto horizontal X-Z ground plane so pan always matches screen orientation!
  const forward = new THREE.Vector3();
  sandModel.camera.getWorldDirection(forward);
  forward.y = 0;
  if (forward.lengthSq() < 1e-4) forward.set(0, 0, -1);
  forward.normalize();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();

  const move = new THREE.Vector3()
    .addScaledVector(right, dirX * step)
    .addScaledVector(forward, -dirZ * step);

  controls.target.add(move);
  sandModel.camera.position.add(move);
  controls.update();
}

function initMapGestureNavPadUi() {
  const toggleOrder = () => {
    setOrderCommandArmed(!isOrderCommandArmed, activeCommandVerb || 'attack');
    battleAudio.playUiPing(isOrderCommandArmed ? 980 : 760);
  };
  document.getElementById('btnToggleOrderMode')?.addEventListener('click', toggleOrder);
  document.getElementById('btnTogglePingMode')?.addEventListener('click', () => {
    setTacticalPingArmed(!isTacticalPingArmed);
    battleAudio.playUiPing(isTacticalPingArmed ? 1120 : 760);
  });

  // Allied 3D Sand-Table Controls: Remote LAN Host Link, Co-Located Same-Room Passthrough, 2-Corner Shared Desk Alignment & Simulated Allied Staff
  document.getElementById('chkMpCoLocatedRoom')?.addEventListener('change', (ev) => {
    mpCoLocatedSameRoom = !!ev.target.checked;
    battleAudio.playUiPing(mpCoLocatedSameRoom ? 1040 : 820);
    setBanner(mpCoLocatedSameRoom
      ? '👥 Same-Room Co-Located Passthrough ON: Virtual heads/hands hidden; Rank Crests, 3D Lasers & Pings active!'
      : '🥽 Remote Spatial Stations ON: Allied VR Commander Visors & Gloved Hands projected around table flanks.');
    setTimeout(() => setBanner(''), 4200);
  });
  document.getElementById('chkMpSimAllies')?.addEventListener('change', (ev) => {
    mpSimulateAlliedPeers = !!ev.target.checked;
    battleAudio.playUiPing(mpSimulateAlliedPeers ? 980 : 780);
  });
  document.getElementById('btnMpCalibrateSharedDesk')?.addEventListener('click', () => {
    if (isNativeOpenXrHybrid && window.OrdinalQuestBridge && typeof window.OrdinalQuestBridge.startTwoCornerDeskAlignment === 'function') {
      mpCoLocatedSameRoom = true;
      const chk = document.getElementById('chkMpCoLocatedRoom');
      if (chk) chk.checked = true;
      document.getElementById('mpModal').style.display = 'none';
      toggleNativeOpenXr3dTable(true);
      window.OrdinalQuestBridge.startTwoCornerDeskAlignment();
      battleAudio.playUiPing(1180);
      setBanner('📐 SHARED DESK ALIGNMENT: Pinch Corner 1 (Front-Left of physical desk), then Corner 2 (Front-Right of physical desk)!');
      setTimeout(() => setBanner(''), 7000);
    } else {
      setBanner('📐 2-Corner Physical Desk Alignment runs inside Meta Quest 3 3D Sand-Table Passthrough Mode.');
      setTimeout(() => setBanner(''), 4000);
    }
  });
  document.getElementById('btnMpConnectRemote')?.addEventListener('click', async () => {
    const raw = (document.getElementById('mpRemoteServerInput')?.value || '').trim().replace(/\/+$/, '');
    if (!raw) {
      setBanner('🌐 Using Local Cardinal Engine.');
      setTimeout(() => setBanner(''), 2800);
      return;
    }
    const url = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
    try {
      setBanner(`🔗 Probing LAN/WAN Host ${url}/health …`);
      const resp = await fetch(`${url}/health`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      battleAudio.playUiPing(1180);
      const q = isNativeOpenXrHybrid ? '?openxr_hybrid=1&layout=triptych' : '?layout=triptych';
      window.location.href = `${url}/${q}`;
    } catch (err) {
      battleAudio.playUiPing(540);
      setBanner(`⚠️ Could not reach ${url} (${err.message}) — ensure both devices are on the same Wi-Fi LAN.`);
      setTimeout(() => setBanner(''), 5000);
    }
  });

  // Track 2D desktop mouse aim over the 3D Sand Table for live cross-play pointer sync & [P] / [Esc] hotkeys
  const vpEl = document.getElementById('viewport');
  vpEl?.addEventListener('pointermove', (ev) => {
    if (!mpRoomState || !currentReq?.scenario || !sandModel?.terrainMesh) return;
    const vr = getViewportRect();
    if (vr.width < 10 || vr.height < 10) return;
    const ndcX = ((ev.clientX - vr.left) / vr.width) * 2 - 1;
    const ndcY = -((ev.clientY - vr.top) / vr.height) * 2 + 1;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), sandModel.camera);
    const hits = ray.intersectObject(sandModel.terrainMesh, false);
    if (hits && hits.length > 0) {
      const localPt = sandModel.tableGroup.worldToLocal(hits[0].point.clone());
      const wxy = sandModel.tableToWorld ? sandModel.tableToWorld(localPt.x, localPt.z) : null;
      if (Array.isArray(wxy)) {
        desktopPointerAimXY = wxy;
      }
    }
  });
  window.addEventListener('keydown', (ev) => {
    if (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
    if ((ev.key === 'p' || ev.key === 'P') && !ev.metaKey && !ev.ctrlKey) {
      setTacticalPingArmed(!isTacticalPingArmed);
      battleAudio.playUiPing(isTacticalPingArmed ? 1120 : 760);
    } else if (ev.key === 'Escape' && isTacticalPingArmed) {
      setTacticalPingArmed(false);
      battleAudio.playUiPing(760);
    }
  });
  document.getElementById('btnMapPadOrder')?.addEventListener('click', toggleOrder);
  document.getElementById('btnInspArmOrder')?.addEventListener('click', () => {
    setOrderCommandArmed(!isOrderCommandArmed, 'attack');
    battleAudio.playUiPing(isOrderCommandArmed ? 980 : 760);
  });

  // Press-and-hold smooth 60fps Zoom In / Zoom Out buttons
  const bindHoldZoom = (btnId, perStepFactor, perFrameFactor) => {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    let holdRaf = 0;
    let holdTimer = 0;
    const stopHold = () => {
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
      if (holdRaf) { cancelAnimationFrame(holdRaf); holdRaf = 0; }
    };
    const tickHold = () => {
      zoomMapCameraByFactor(perFrameFactor);
      holdRaf = requestAnimationFrame(tickHold);
    };
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      zoomMapCameraByFactor(perStepFactor);
      battleAudio.playUiPing(perStepFactor < 1 ? 940 : 820);
      stopHold();
      holdTimer = setTimeout(() => { holdRaf = requestAnimationFrame(tickHold); }, 180);
    });
    btn.addEventListener('pointerup', stopHold);
    btn.addEventListener('pointerleave', stopHold);
    btn.addEventListener('pointercancel', stopHold);
  };
  bindHoldZoom('btnMapZoomIn', 0.80, 0.972);
  bindHoldZoom('btnMapZoomOut', 1.25, 1.028);

  document.getElementById('btnMapFitAll')?.addEventListener('click', () => {
    if (currentReq) {
      frameCameraOnBattleSector(currentReq);
    } else {
      controls.target.set(0, 0.02, 0);
      sandModel.camera.position.set(0, 1.05, 1.15);
      controls.update();
    }
    mapOverhead2dActive = false;
    const tiltBtn = document.getElementById('btnMapTiltToggle');
    if (tiltBtn) tiltBtn.classList.remove('armed');
    battleAudio.playUiPing(900);
  });

  document.getElementById('btnMapTiltToggle')?.addEventListener('click', (e) => {
    mapOverhead2dActive = !mapOverhead2dActive;
    e.currentTarget.classList.toggle('armed', mapOverhead2dActive);
    const dist = Math.max(0.28, sandModel.camera.position.distanceTo(controls.target));
    if (mapOverhead2dActive) {
      // Crisp Overhead 2D Tactical Map View (easy top-down panning & zooming!)
      sandModel.camera.position.set(controls.target.x, controls.target.y + dist * 0.98, controls.target.z + dist * 0.06);
    } else {
      // 45° 3D Sand-Table Relief View
      sandModel.camera.position.set(controls.target.x, controls.target.y + dist * 0.72, controls.target.z + dist * 0.72);
    }
    controls.update();
    battleAudio.playUiPing(920);
  });

  document.getElementById('btnMapDragMode')?.addEventListener('click', (e) => {
    mapOneHandDragMode = mapOneHandDragMode === 'pan' ? 'orbit' : 'pan';
    const isOrbit = mapOneHandDragMode === 'orbit';
    controls.mouseButtons.LEFT = isOrbit ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
    controls.mouseButtons.RIGHT = isOrbit ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    controls.touches.ONE = isOrbit ? THREE.TOUCH.ROTATE : THREE.TOUCH.PAN;
    e.currentTarget.textContent = isOrbit ? '🔄 Orbit' : '🖐️ Pan';
    e.currentTarget.classList.toggle('armed', isOrbit);
    battleAudio.playUiPing(880);
  });

  syncCommandDockUi();
}

// ============================================================================
// 5-PILLAR PLAYER EXPERIENCE SUITE:
// 1. Interactive 2D Tactical Radar Minimap (Tap & Drag Camera Jump)
// 2. 1-Tap Crisis / Contact Alert Jump Pill ([Spacebar] Jump & Return)
// 3. Plan Studio 12-Step Undo/Redo/Clear + Multi-Unit Task-Force Groups (G1–G3)
// 4. Collapsible Full-Map Cinema Panels ([Tab] + Urgent Decision Auto-Peek) & 4-Step Coach
// 5. Post-Battle 3D Replay Scrubber with Turning-Point Bookmarks
// ============================================================================
function ensureMinimapTerrainBackdrop() {
  const tr = currentReq?.scenario?.terrain;
  if (!tr || !tr.width || !tr.height || !Array.isArray(tr.elevation_m)) return null;
  const key = `${currentReq.scenario.scenario_id}:${tr.width}x${tr.height}:${tr.elevation_m[0]}:${tr.elevation_m[tr.elevation_m.length - 1]}`;
  if (key === minimapBgCacheKey && minimapBgCanvas) return minimapBgCanvas;

  minimapBgCacheKey = key;
  const c = document.createElement('canvas');
  c.width = tr.width;
  c.height = tr.height;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(tr.width, tr.height);
  let maxE = 25;
  for (let i = 0; i < tr.elevation_m.length; i++) {
    if (tr.elevation_m[i] > maxE) maxE = tr.elevation_m[i];
  }
  for (let gy = 0; gy < tr.height; gy++) {
    for (let gx = 0; gx < tr.width; gx++) {
      const idx = gy * tr.width + gx;
      const e = tr.elevation_m[idx] ?? 0;
      const mob = tr.mobility_factor?.[idx] ?? 0.8;
      // Note: world Y=0 is north/south mapped consistently with worldToTable
      const pOff = idx * 4;
      if (e <= 0.15) {
        const depthT = Math.min(1, (-e) / 75);
        img.data[pOff] = Math.round(12 - depthT * 6);
        img.data[pOff + 1] = Math.round(38 - depthT * 16);
        img.data[pOff + 2] = Math.round(74 - depthT * 20);
        img.data[pOff + 3] = 255;
      } else {
        const hT = Math.min(1, e / Math.max(30, maxE));
        const roadBoost = mob >= 0.9 ? 14 : 0;
        img.data[pOff] = Math.min(255, Math.round(24 + hT * 46 + roadBoost));
        img.data[pOff + 1] = Math.min(255, Math.round(44 + hT * 52 + roadBoost));
        img.data[pOff + 2] = Math.min(255, Math.round(34 + hT * 28 + roadBoost));
        img.data[pOff + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  minimapBgCanvas = c;
  return minimapBgCanvas;
}

function spawnMinimapContactPing(wx, wy, color = '#f87171') {
  minimapContactPings.push({ wx, wy, color, bornMs: performance.now() });
  if (minimapContactPings.length > 10) minimapContactPings.shift();
}

function renderTacticalMinimap2d(visUnits = []) {
  const nowMs = performance.now();
  if (nowMs - minimapLastDrawMs < 75) return; // Crisp ~13 Hz radar update
  minimapLastDrawMs = nowMs;

  const card = document.getElementById('tacticalMinimapCard');
  const canvas = document.getElementById('tacticalMinimapCanvas');
  if (!card || !canvas || card.classList.contains('minimized') || !currentReq?.scenario?.terrain) return;
  if (isPlanStudioDockedActive() || appActiveMode === 'simulation' || appActiveMode === 'trainer') return;

  const tr = currentReq.scenario.terrain;
  const cs = Math.max(10, tr.cell_size_meters || 60);
  const mapW = Math.max(cs, (tr.width - 1) * cs);
  const mapH = Math.max(cs, (tr.height - 1) * cs);
  const W = canvas.width;
  const H = canvas.height;
  const ctx = canvas.getContext('2d');

  const bg = ensureMinimapTerrainBackdrop();
  if (bg) {
    ctx.drawImage(bg, 0, 0, W, H);
  } else {
    ctx.fillStyle = '#0b1526';
    ctx.fillRect(0, 0, W, H);
  }

  // Subtle tactical grid overlay
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.13)';
  ctx.lineWidth = 1;
  for (let g = 1; g < 4; g++) {
    ctx.beginPath(); ctx.moveTo((W * g) / 4, 0); ctx.lineTo((W * g) / 4, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, (H * g) / 4); ctx.lineTo(W, (H * g) / 4); ctx.stroke();
  }

  // Objective gold crosshair
  const ox = (currentReq.scenario.objective_x_m / mapW) * W;
  const oy = (currentReq.scenario.objective_y_m / mapH) * H;
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(ox, oy, 5.5, 0, Math.PI * 2);
  ctx.stroke();

  // Pulsing combat contact rings
  minimapContactPings = minimapContactPings.filter(p => nowMs - p.bornMs < 1800);
  for (const p of minimapContactPings) {
    const prog = (nowMs - p.bornMs) / 1800;
    const px = (p.wx / mapW) * W;
    const py = (p.wy / mapH) * H;
    ctx.strokeStyle = p.color;
    ctx.globalAlpha = Math.max(0.08, 1 - prog);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(px, py, 4 + prog * 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1.0;
  }

  // Friendly & FOW-gated Enemy unit blips
  const units = currentReq.scenario.units || [];
  const myFac = getPlayerFaction();
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    const lp = getLiveUnitPose(i);
    if (!lp || lp.strength <= 1.0) continue;
    if (lp.isHiddenFog && fowRole !== 'god' && u.faction !== myFac) continue;
    const ux = Math.max(2, Math.min(W - 2, (lp.x / mapW) * W));
    const uy = Math.max(2, Math.min(H - 2, (lp.y / mapH) * H));

    if (u.faction === myFac) {
      const isSel = allMyUnitsSelected || i === selectedUnitIdx || selectedTaskForceUnitIds.has(u.unit_id);
      if (isSel) {
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(ux, uy, 5.0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(ux, uy, 2.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (lp.isGhost && fowRole !== 'god') {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(ux, uy, 3.2, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(ux, uy, 2.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Live 3D Camera View Box centered on controls.target
  if (sandModel?.scenario?.terrain && typeof sandModel?.tableToWorld === 'function') {
    const wTarget = sandModel.tableToWorld(controls.target);
    const cx = Math.max(0, Math.min(W, (wTarget.wx / mapW) * W));
    const cy = Math.max(0, Math.min(H, (wTarget.wy / mapH) * H));
    const camDist = sandModel.camera.position.distanceTo(controls.target);
    const boxFrac = Math.max(0.10, Math.min(0.92, camDist * 0.56));
    const bw = W * boxFrac;
    const bh = H * boxFrac;
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.88)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx - bw * 0.5, cy - bh * 0.5, bw, bh);
  }
}

function jumpCameraToWorldXY(wx, wy, desiredDist = null) {
  if (!currentReq?.scenario) return;
  const newTarget = sandModel.worldToTable(wx, wy);
  newTarget.y = Math.max(-0.02, Math.min(0.14, newTarget.y));
  const offset = sandModel.camera.position.clone().sub(controls.target);
  if (desiredDist !== null) {
    offset.setLength(Math.max(controls.minDistance, Math.min(controls.maxDistance, desiredDist)));
  }
  controls.target.copy(newTarget);
  sandModel.camera.position.copy(newTarget).add(offset);
  controls.update();
}

// --- 2. Crisis / Contact Alert Pill & [Spacebar] Camera Bookmarking ---
function pushCrisisAlert(label, wx, wy, borderColor = '#f87171') {
  latestCrisisSpot = { label, wx, wy, tsMs: performance.now() };
  preCrisisSavedView = null;
  spawnMinimapContactPing(wx, wy, borderColor);

  const pill = document.getElementById('crisisAlertJumpPill');
  const txt = document.getElementById('crisisAlertText');
  if (!pill || !txt) return;
  txt.textContent = label;
  pill.style.borderColor = borderColor;
  pill.style.display = 'inline-flex';

  if (crisisAutoHideTimer) clearTimeout(crisisAutoHideTimer);
  crisisAutoHideTimer = setTimeout(() => {
    if (!preCrisisSavedView && pill) pill.style.display = 'none';
  }, 11000);
}

function jumpOrReturnCrisisCamera() {
  const pill = document.getElementById('crisisAlertJumpPill');
  const txt = document.getElementById('crisisAlertText');
  if (preCrisisSavedView) {
    controls.target.copy(preCrisisSavedView.target);
    sandModel.camera.position.copy(preCrisisSavedView.pos);
    controls.update();
    preCrisisSavedView = null;
    if (pill) pill.style.display = 'none';
    battleAudio.playUiPing(840);
    return;
  }
  if (!latestCrisisSpot) return;
  preCrisisSavedView = {
    target: controls.target.clone(),
    pos: sandModel.camera.position.clone(),
  };
  const curDist = sandModel.camera.position.distanceTo(controls.target);
  jumpCameraToWorldXY(latestCrisisSpot.wx, latestCrisisSpot.wy, Math.min(curDist, 0.58));
  sandModel.spawnCommandRipple(latestCrisisSpot.wx, latestCrisisSpot.wy, 0xfacc15);
  if (txt) txt.textContent = '↩️ Press [Space] or Click to Return to Previous View';
  battleAudio.playUiPing(1020);
}

// --- 3a. Battle Plan Studio 12-Step Undo / Redo & Clear Unit Route ---
function captureStudioSnapshotObj() {
  if (!currentReq?.scenario || !currentReq?.plan) return null;
  return JSON.stringify({
    unitsXY: (currentReq.scenario.units || []).map(u => [u.unit_id, u.pos_x_m, u.pos_y_m]),
    objectiveXY: [currentReq.scenario.objective_x_m, currentReq.scenario.objective_y_m],
    plan: currentReq.plan,
  });
}

function syncStudioUndoRedoButtons() {
  const uBtn = document.getElementById('btnStudioUndo');
  const rBtn = document.getElementById('btnStudioRedo');
  if (uBtn) uBtn.disabled = studioUndoStack.length === 0;
  if (rBtn) rBtn.disabled = studioRedoStack.length === 0;
}

function pushPlanStudioUndoSnapshot() {
  const snap = captureStudioSnapshotObj();
  if (!snap) return;
  if (studioUndoStack[studioUndoStack.length - 1] !== snap) {
    studioUndoStack.push(snap);
    if (studioUndoStack.length > 12) studioUndoStack.shift();
  }
  studioRedoStack = [];
  syncStudioUndoRedoButtons();
}

async function applyStudioSnapshotJson(snapJson) {
  if (!snapJson || !currentReq?.scenario) return;
  const parsed = JSON.parse(snapJson);
  const xyMap = new Map(parsed.unitsXY || []);
  (currentReq.scenario.units || []).forEach(u => {
    const xy = xyMap.get(u.unit_id);
    if (xy) { u.pos_x_m = xy[0]; u.pos_y_m = xy[1]; }
  });
  if (Array.isArray(parsed.objectiveXY)) {
    currentReq.scenario.objective_x_m = parsed.objectiveXY[0];
    currentReq.scenario.objective_y_m = parsed.objectiveXY[1];
  }
  currentReq.plan = parsed.plan;
  await loadMonteCarloRequestObject(currentReq);
  await createOrStageLiveGame(currentReq);
  syncWizardPlanOriginBadge();
  renderWizardUnitPlanTable();
  refreshEchelonPlanStudio(studioActiveMode !== 'strategic');
  syncStudioUndoRedoButtons();
}

async function undoPlanStudioEdit() {
  if (!studioUndoStack.length) return;
  const cur = captureStudioSnapshotObj();
  if (cur) studioRedoStack.push(cur);
  const prev = studioUndoStack.pop();
  await applyStudioSnapshotJson(prev);
  showStudioStatus('↩️ Undid last Battle Plan change.');
  battleAudio.playUiPing(820);
}

async function redoPlanStudioEdit() {
  if (!studioRedoStack.length) return;
  const cur = captureStudioSnapshotObj();
  if (cur) studioUndoStack.push(cur);
  const next = studioRedoStack.pop();
  await applyStudioSnapshotJson(next);
  showStudioStatus('↪️ Redid Battle Plan change.');
  battleAudio.playUiPing(920);
}

// --- 3b. Multi-Unit Task-Force Control Groups (G1 / G2 / G3) ---
function syncTaskForceGroupButtonsUi() {
  document.querySelectorAll('.tf-group-btn[data-tfgroup]').forEach(btn => {
    const slot = Number(btn.dataset.tfgroup);
    const cnt = (taskForceGroups[slot] || []).length;
    btn.textContent = cnt > 0 ? `G${slot}(${cnt})` : `G${slot}`;
    btn.classList.toggle('active', activeTaskForceSlot === slot && selectedTaskForceUnitIds.size > 0);
  });
}

// --- 4. Collapsible Full-Map Cinema Panels & 4-Step Interactive Coach ---
function syncCinemaButtonUi() {
  const bothCollapsed =
    document.body.classList.contains('collapse-left-panel') &&
    document.body.classList.contains('collapse-right-panel');
  document.getElementById('btnCopQuickCinema')?.classList.toggle('active', bothCollapsed);
}

function toggleFullMapCinemaPanels() {
  const bothCollapsed =
    document.body.classList.contains('collapse-left-panel') &&
    document.body.classList.contains('collapse-right-panel');
  document.body.classList.toggle('collapse-left-panel', !bothCollapsed);
  document.body.classList.toggle('collapse-right-panel', !bothCollapsed);
  syncCinemaButtonUi();
  battleAudio.playUiPing(bothCollapsed ? 860 : 980);
}

function renderPxTourStep() {
  const card = document.getElementById('pxInteractiveCoach');
  if (!card) return;
  const step = PX_TOUR_STEPS[pxTourIdx] || PX_TOUR_STEPS[0];
  document.getElementById('pxCoachStepBadge').textContent = `🎓 QUICK TOUR · ${pxTourIdx + 1} / ${PX_TOUR_STEPS.length}`;
  document.getElementById('pxCoachTitle').textContent = step.title;
  document.getElementById('pxCoachBody').innerHTML = step.body;
  const prevBtn = document.getElementById('btnPxCoachPrev');
  const nextBtn = document.getElementById('btnPxCoachNext');
  if (prevBtn) prevBtn.style.visibility = pxTourIdx === 0 ? 'hidden' : 'visible';
  if (nextBtn) nextBtn.textContent = pxTourIdx >= PX_TOUR_STEPS.length - 1 ? '✅ Got It!' : 'Next Tip →';
  card.style.display = 'block';
}

// --- 5. Post-Battle 3D Replay Scrubber & Turning-Point Bookmarks ---
function resetBattleReplayHistory(initialFrame = null) {
  liveBattleReplayFrames = [];
  liveBattleBookmarks = [];
  lastCapturedReplaySimSec = -999;
  postBattle3dScrubActive = false;
  const bar = document.getElementById('postBattleReplayBar');
  if (bar) bar.style.display = 'none';
  if (initialFrame && Array.isArray(initialFrame.units)) {
    captureLiveBattleReplayKeyframe(initialFrame, true);
    recordBattleReplayBookmark(
      0,
      '🚀 H+00 Battle Staged',
      currentReq?.scenario?.objective_x_m || 0,
      currentReq?.scenario?.objective_y_m || 0
    );
  }
}

function captureLiveBattleReplayKeyframe(frame, forceCapture = false) {
  if (!frame || !Array.isArray(frame.units)) return;
  const tSec = Number(frame.sim_time_sec || 0);
  if (!forceCapture && frame.status !== 3 && Math.abs(tSec - lastCapturedReplaySimSec) < 2.0) {
    return;
  }
  lastCapturedReplaySimSec = tSec;
  liveBattleReplayFrames.push({
    time_sec: tSec,
    units: JSON.parse(JSON.stringify(frame.units)),
  });
  if (liveBattleReplayFrames.length > 260) {
    // Evenly thin interior frames so full start-to-finish battle timeline stays preserved
    liveBattleReplayFrames = liveBattleReplayFrames.filter((_, idx, arr) => idx === 0 || idx === arr.length - 1 || idx % 2 === 0);
  }
}

function recordBattleReplayBookmark(simSec, label, wx = 0, wy = 0) {
  if (liveBattleBookmarks.length >= 16) return;
  const prev = liveBattleBookmarks[liveBattleBookmarks.length - 1];
  if (prev && prev.label === label && Math.abs(prev.simSec - simSec) < 8) return;
  liveBattleBookmarks.push({
    simSec: Number(simSec || 0),
    label,
    wx: Number(wx || 0),
    wy: Number(wy || 0),
  });
}

function renderAarTurningPointBookmarks(isVictory) {
  if (liveCurrTickFrame) {
    captureLiveBattleReplayKeyframe(liveCurrTickFrame, true);
    recordBattleReplayBookmark(
      liveCurrTickFrame.sim_time_sec || 0,
      isVictory ? '🏆 Objective Won' : '💀 Battle Ended',
      currentReq?.scenario?.objective_x_m || 0,
      currentReq?.scenario?.objective_y_m || 0
    );
  }
  const row = document.getElementById('mrReplayBookmarksRow');
  if (!row) return;
  if (!liveBattleReplayFrames.length) {
    row.textContent = 'No 3D keyframes recorded for this session.';
    return;
  }
  row.innerHTML = liveBattleBookmarks.map((bm, idx) =>
    `<button type="button" class="replay-bm-chip" data-bmindex="${idx}" title="Jump 3D Replay &amp; Camera to ${formatClock(bm.simSec)}">${formatClock(bm.simSec)} · ${bm.label}</button>`
  ).join('');
  row.querySelectorAll('[data-bmindex]').forEach(btn => {
    btn.addEventListener('click', () => {
      const bm = liveBattleBookmarks[Number(btn.dataset.bmindex)];
      openPostBattle3dReplay(bm);
    });
  });
}

function openPostBattle3dReplay(targetBookmark = null) {
  if (!liveBattleReplayFrames.length) return;
  commandBriefingEngine.stop();
  document.getElementById('matchResultOverlay').style.display = 'none';
  syncNativeOpenXrViewFlagsNow(true);

  currentReplay = { frames: liveBattleReplayFrames };
  branchReplayPreviewMode = true;
  postBattle3dScrubActive = true;
  isPlaying = !targetBookmark;

  let startIdx = 0;
  if (targetBookmark) {
    let bestDiff = Infinity;
    liveBattleReplayFrames.forEach((f, idx) => {
      const d = Math.abs((f.time_sec || 0) - targetBookmark.simSec);
      if (d < bestDiff) { bestDiff = d; startIdx = idx; }
    });
    if (targetBookmark.wx > 1 || targetBookmark.wy > 1) {
      jumpCameraToWorldXY(targetBookmark.wx, targetBookmark.wy, 0.56);
      sandModel.spawnCommandRipple(targetBookmark.wx, targetBookmark.wy, 0xfacc15);
    }
  }
  playFrameFloat = startIdx;

  const bar = document.getElementById('postBattleReplayBar');
  const slider = document.getElementById('pbReplaySlider');
  const strip = document.getElementById('pbReplayBookmarksStrip');
  if (slider) {
    slider.max = Math.max(1, liveBattleReplayFrames.length - 1);
    slider.value = startIdx;
  }
  if (strip) {
    strip.innerHTML = liveBattleBookmarks.map((bm, idx) =>
      `<button type="button" class="replay-bm-chip" data-pbbm="${idx}">${formatClock(bm.simSec)} · ${bm.label}</button>`
    ).join('');
    strip.querySelectorAll('[data-pbbm]').forEach(btn => {
      btn.addEventListener('click', () => {
        const bm = liveBattleBookmarks[Number(btn.dataset.pbbm)];
        if (!bm) return;
        isPlaying = false;
        let bIdx = 0;
        let bDiff = Infinity;
        liveBattleReplayFrames.forEach((f, idx) => {
          const d = Math.abs((f.time_sec || 0) - bm.simSec);
          if (d < bDiff) { bDiff = d; bIdx = idx; }
        });
        playFrameFloat = bIdx;
        if (slider) slider.value = bIdx;
        if (bm.wx > 1 || bm.wy > 1) {
          jumpCameraToWorldXY(bm.wx, bm.wy, 0.54);
          sandModel.spawnCommandRipple(bm.wx, bm.wy, 0xfacc15);
        }
        battleAudio.playUiPing(960);
      });
    });
  }
  if (bar) bar.style.display = 'flex';
  battleAudio.playUiPing(1020);
}

function syncPostBattleReplayHud() {
  if (!postBattle3dScrubActive || !liveBattleReplayFrames.length) return;
  const slider = document.getElementById('pbReplaySlider');
  const clk = document.getElementById('pbReplayClockLbl');
  const pp = document.getElementById('btnPbReplayPlayPause');
  const idx = Math.min(liveBattleReplayFrames.length - 1, Math.max(0, Math.floor(playFrameFloat)));
  if (slider && document.activeElement !== slider) slider.value = idx;
  if (clk) clk.textContent = formatClock(liveBattleReplayFrames[idx]?.time_sec || 0);
  if (pp) pp.textContent = isPlaying ? '⏸ Pause' : '▶ Play';
}

function initFivePillarPlayerExperienceUi() {
  // 1. Interactive 2D Minimap Tap & Drag-Pan
  const mmCanvas = document.getElementById('tacticalMinimapCanvas');
  const mmCard = document.getElementById('tacticalMinimapCard');
  let mmDragging = false;
  const jumpFromMinimapEvent = (e) => {
    if (!mmCanvas || !currentReq?.scenario?.terrain) return;
    const rect = mmCanvas.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const v = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    const tr = currentReq.scenario.terrain;
    const cs = Math.max(10, tr.cell_size_meters || 60);
    const wx = u * (tr.width - 1) * cs;
    const wy = v * (tr.height - 1) * cs;
    jumpCameraToWorldXY(wx, wy);
  };
  mmCanvas?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    mmDragging = true;
    mmCanvas.setPointerCapture?.(e.pointerId);
    jumpFromMinimapEvent(e);
    battleAudio.playUiPing(880);
  });
  mmCanvas?.addEventListener('pointermove', (e) => {
    if (!mmDragging) return;
    jumpFromMinimapEvent(e);
  });
  const endMmDrag = () => { mmDragging = false; };
  mmCanvas?.addEventListener('pointerup', endMmDrag);
  mmCanvas?.addEventListener('pointercancel', endMmDrag);

  document.getElementById('btnToggleMinimap')?.addEventListener('click', (e) => {
    if (!mmCard) return;
    const min = mmCard.classList.toggle('minimized');
    e.currentTarget.textContent = min ? '▴' : '▾';
  });

  // 2. Crisis Alert Pill Click & Dismiss
  document.getElementById('crisisAlertJumpPill')?.addEventListener('click', (e) => {
    if (e.target.closest('#btnDismissCrisisPill')) return;
    jumpOrReturnCrisisCamera();
  });
  document.getElementById('btnDismissCrisisPill')?.addEventListener('click', (e) => {
    e.stopPropagation();
    preCrisisSavedView = null;
    const pill = document.getElementById('crisisAlertJumpPill');
    if (pill) pill.style.display = 'none';
  });

  // 3a. Plan Studio Undo / Redo / Clear Unit Route
  document.getElementById('btnStudioUndo')?.addEventListener('click', undoPlanStudioEdit);
  document.getElementById('btnStudioRedo')?.addEventListener('click', redoPlanStudioEdit);
  document.getElementById('btnStudioClearUnitRoute')?.addEventListener('click', async () => {
    if (!currentReq?.plan || !studioSelectedUnitId) return;
    pushPlanStudioUndoSnapshot();
    let cleared = 0;
    (currentReq.plan.sync_matrix || []).forEach(t => {
      if (t.assigned_unit_id === studioSelectedUnitId && Array.isArray(t.waypoints_xy_m) && t.waypoints_xy_m.length) {
        cleared += t.waypoints_xy_m.length;
        t.waypoints_xy_m = [];
      }
    });
    if (cleared === 0) {
      currentReq.plan.sync_matrix = (currentReq.plan.sync_matrix || []).filter(t => t.assigned_unit_id !== studioSelectedUnitId);
    }
    sandModel.setActivePlan(currentReq.plan);
    await createOrStageLiveGame(currentReq);
    renderWizardUnitPlanTable();
    refreshEchelonPlanStudio(false);
    showStudioStatus(cleared > 0 ? `🗑️ Cleared ${cleared} intermediate waypoint(s) on selected unit.` : '🗑️ Reset selected formation tasks.');
    battleAudio.playUiPing(780);
  });

  // 3b. Multi-Unit Task-Force Group Buttons (G1 / G2 / G3)
  document.querySelectorAll('.tf-group-btn[data-tfgroup]').forEach(btn => {
    btn.addEventListener('click', (ev) => {
      if (!currentReq?.scenario?.units) return;
      const slot = Number(btn.dataset.tfgroup);
      const units = currentReq.scenario.units;
      const shouldSave = ev.shiftKey || (taskForceGroups[slot].length === 0 && (selectedTaskForceUnitIds.size > 0 || selectedUnitIdx >= 0));
      if (shouldSave) {
        let ids = Array.from(selectedTaskForceUnitIds);
        if (ids.length === 0 && selectedUnitIdx >= 0 && units[selectedUnitIdx]) {
          ids = [units[selectedUnitIdx].unit_id];
        }
        if (!ids.length) {
          setBanner(`Hold Shift+Click on 2+ squad cards in the Left Roster, then click G${slot} to save a Task Force!`);
          setTimeout(() => setBanner(''), 3400);
          return;
        }
        taskForceGroups[slot] = ids;
        selectedTaskForceUnitIds = new Set(ids);
        activeTaskForceSlot = slot;
        allMyUnitsSelected = false;
        syncTaskForceGroupButtonsUi();
        syncCommandDockUi();
        setBanner(`✅ Saved Task Force G${slot} (${ids.length} unit${ids.length > 1 ? 's' : ''}) — press [🎯 Issue Order] to command together!`);
        setTimeout(() => setBanner(''), 3200);
        battleAudio.playUiPing(1020);
      } else {
        const aliveIds = (taskForceGroups[slot] || []).filter(uid => {
          const uIdx = units.findIndex(u => u.unit_id === uid);
          const lp = uIdx >= 0 ? getLiveUnitPose(uIdx) : null;
          return uIdx >= 0 && (!lp || lp.strength > 1.0);
        });
        if (!aliveIds.length) return;
        allMyUnitsSelected = false;
        selectedTaskForceUnitIds = new Set(aliveIds);
        activeTaskForceSlot = slot;
        const firstIdx = units.findIndex(u => u.unit_id === aliveIds[0]);
        if (firstIdx >= 0) inspectUnit(firstIdx, false);
        syncTaskForceGroupButtonsUi();
        syncCommandDockUi();
        battleAudio.playUiPing(920);
      }
    });
  });

  // 4. Collapsible Left & Right Panels + Full-Map Cinema Toggle + 4-Step Interactive Tour
  document.getElementById('btnCollapseLeftWing')?.addEventListener('click', () => {
    document.body.classList.add('collapse-left-panel');
    syncCinemaButtonUi();
    battleAudio.playUiPing(800);
  });
  document.getElementById('btnExpandLeftWing')?.addEventListener('click', () => {
    document.body.classList.remove('collapse-left-panel');
    syncCinemaButtonUi();
    battleAudio.playUiPing(920);
  });
  document.getElementById('btnCollapseRightWing')?.addEventListener('click', () => {
    document.body.classList.add('collapse-right-panel');
    syncCinemaButtonUi();
    battleAudio.playUiPing(800);
  });
  document.getElementById('btnExpandRightWing')?.addEventListener('click', () => {
    document.body.classList.remove('collapse-right-panel');
    syncCinemaButtonUi();
    battleAudio.playUiPing(920);
  });
  document.getElementById('btnCopQuickCinema')?.addEventListener('click', toggleFullMapCinemaPanels);

  document.getElementById('btnTopStartTour')?.addEventListener('click', () => {
    pxTourIdx = 0;
    renderPxTourStep();
    battleAudio.playUiPing(960);
  });
  document.getElementById('btnPxCoachPrev')?.addEventListener('click', () => {
    if (pxTourIdx > 0) { pxTourIdx--; renderPxTourStep(); battleAudio.playUiPing(860); }
  });
  document.getElementById('btnPxCoachNext')?.addEventListener('click', () => {
    if (pxTourIdx < PX_TOUR_STEPS.length - 1) {
      pxTourIdx++;
      renderPxTourStep();
      battleAudio.playUiPing(940);
    } else {
      document.getElementById('pxInteractiveCoach').style.display = 'none';
      try { localStorage.setItem('cardinal_px_tour_seen_v1', '1'); } catch (_) {}
      battleAudio.playUiPing(1060);
    }
  });
  document.getElementById('btnPxCoachSkip')?.addEventListener('click', () => {
    document.getElementById('pxInteractiveCoach').style.display = 'none';
    try { localStorage.setItem('cardinal_px_tour_seen_v1', '1'); } catch (_) {}
  });
  document.getElementById('cardLaunchSinglePlayer')?.addEventListener('click', () => {
    try {
      if (!localStorage.getItem('cardinal_px_tour_seen_v1')) {
        setTimeout(() => {
          const setupOpen = document.getElementById('battleSetupModal')?.style.display === 'block';
          if (!setupOpen) { pxTourIdx = 0; renderPxTourStep(); }
        }, 900);
      }
    } catch (_) {}
  });

  // 5. Post-Battle 3D Replay Controls
  document.getElementById('btnMrOpen3dReplay')?.addEventListener('click', () => openPostBattle3dReplay(null));
  document.getElementById('btnPbReplayPlayPause')?.addEventListener('click', () => {
    isPlaying = !isPlaying;
    syncPostBattleReplayHud();
    battleAudio.playUiPing(900);
  });
  document.getElementById('pbReplaySlider')?.addEventListener('input', (e) => {
    isPlaying = false;
    playFrameFloat = Number(e.target.value || 0);
    syncPostBattleReplayHud();
  });
  document.getElementById('btnPbBackToAar')?.addEventListener('click', () => {
    postBattle3dScrubActive = false;
    branchReplayPreviewMode = false;
    isPlaying = false;
    document.getElementById('postBattleReplayBar').style.display = 'none';
    if (liveCurrTickFrame) showEndOfBattleMatchOverlay(liveCurrTickFrame, false);
    battleAudio.playUiPing(940);
  });
}

// ============================================================================
// v15.0 — Streamlined Play Battle Launcher (Theater -> Posture -> Enemy Unit ->
//         Thematic Battle Plan -> Course of Action), Confirmed Leave-Play Gate
//         & Unified Battle Planner Multi-COA Variant Manager
// ============================================================================
async function refreshSavedDraftPlansCache() {
  try {
    const r = await fetch('/v1/battle-plans/drafts');
    if (r.ok) {
      cachedSavedDraftPlans = await r.json();
    }
  } catch (_) {}
}

function parseDraftMetaNotes(notesStr) {
  if (!notesStr || typeof notesStr !== 'string' || !notesStr.trim().startsWith('{')) return {};
  try {
    return JSON.parse(notesStr);
  } catch (_) {
    return {};
  }
}

function populateTheaterEnemyUnitsSelect(selectEl, theaterId, postureNum = playSelectedPosture) {
  if (!selectEl) return;
  const pair = THEATER_DEFAULT_NATIONS[theaterId] || ['SGP', 'MYS'];
  const redCode = pair[1] || 'MYS';
  const prof = (nationalOrbatDb.nations || []).find(n => n.nation_code === redCode);
  const templates = equipmentCatalog.filter(t => t.nation_code === redCode);

  const opts = [];
  if (redCode === 'MYS') {
    if (Number(postureNum) === 1) {
      opts.push(
        `<option value="maf_off_coa_astros_amphib_surge">🇲🇾🚀 MAF Offensive COA 1: 51/52 RAD ASTROS II Saturation + 11th KAD &amp; 4th Mech Twin-Crossing Assault</option>`,
        `<option value="maf_off_coa_para_ggk_coup">🇲🇾🚁 MAF Offensive COA 2: 21st GGK Littoral Raid (Changi) + 10th Bgd Para Air-Assault Coup on IADS</option>`,
        `<option value="maf_off_coa_strait_siege_blockade">🇲🇾⚓ MAF Offensive COA 3: RMAF/RMN Air-Sea Strait Siege, Shoot-&amp;-Scoot ASTROS II &amp; Echeloned Waves</option>`,
      );
    } else {
      opts.push(
        `<option value="maf_coa_hanruh_twobelt">🇲🇾⚔️ MAF COA 1 (MLCOA): 3rd Div HANRUH Two-Belt Johor Crust, Span Demo &amp; Kluang 51/52 RAD ASTROS II</option>`,
        `<option value="maf_coa_mobile_pendekar_counterstroke">🇲🇾🐆 MAF COA 2 (MDCOA): Elastic Strait Delay &amp; 11th KAD PT-91M + 4th Mech Bgd Converging Counter-Blitz</option>`,
        `<option value="maf_coa_ggk_para_hybrid_ambush">🇲🇾🗡️ MAF COA 3: 21st GGK (Mersing) &amp; 10th Bgd Para Oil-Palm/Urban Metis-M1 Web &amp; Rear MSR Raid</option>`,
        `<option value="maf_coa_full_a2ad_strait_denial">🇲🇾📡 MAF COA 4 (Near-Peer 1:1): Western Field Cmd Full Joint A2/AD (GAPU GM400α + FT5 Block + RMAF)</option>`,
        `<option value="maf_coa_forward_urban_crust">🇲🇾🏙️ MAF COA 5: 7th Inf Bgd (5/6/10 RAMD) Fortified JB/2nd-Link Urban Bastions &amp; 881st PUTD Helo QRF</option>`,
      );
    }
  }
  if (prof && Array.isArray(prof.orbat_formations) && prof.orbat_formations.length) {
    prof.orbat_formations.forEach(f => {
      opts.push(`<option value="${f.formation_id}">🎖️ ${f.historical_designation} (${redCode})</option>`);
    });
  }
  templates.forEach(t => {
    const ico = unitEmojiForTemplate(t);
    const baseName = (t.system_designation || t.display_name).replace(/\(.*?\)/g, '').trim();
    opts.push(`<option value="${t.template_id}">${ico} ${baseName} Task Group (${redCode})</option>`);
  });
  if (!opts.length) {
    opts.push(`<option value="auto">🟥 Standard ${redCode} Theater Defense Force</option>`);
  }
  const prev = selectEl.value;
  selectEl.innerHTML = opts.join('');
  if (prev && Array.from(selectEl.options).some(o => o.value === prev)) {
    selectEl.value = prev;
  }
}

function getAvailableThematicPlansForContext(theaterId, postureNum) {
  const isLittoral = LITTORAL_THEATER_IDS.has(theaterId);
  const pair = THEATER_DEFAULT_NATIONS[theaterId] || ['SGP', 'MYS'];
  const isSgMy = pair[0] === 'SGP' && pair[1] === 'MYS';

  // 1. User-authored Thematic Battle Plans & COAs saved in SQLite from Battle Planner
  const customThemesMap = new Map();
  (cachedSavedDraftPlans || []).forEach(d => {
    const meta = parseDraftMetaNotes(d.notes);
    const draftTheater = meta.theater_preset_id || d.theater_id || '';
    const theaterMatches = !draftTheater || draftTheater === theaterId;
    const postureMatches = meta.posture === undefined || Number(meta.posture) === Number(postureNum);
    if (!theaterMatches || !postureMatches) return;

    const themeKey = `custom_theme::${(d.draft_name || 'Custom Battle Plan').trim()}`;
    if (!customThemesMap.has(themeKey)) {
      customThemesMap.set(themeKey, {
        themeId: themeKey,
        isCustom: true,
        posture: Number(postureNum),
        icon: '⭐',
        themeTitle: (d.draft_name || 'Custom Battle Plan').trim(),
        codename: 'CUSTOM PLAN',
        themeSummary: `Authored in 3D Battle Planner by ${d.commander_name || 'Commander'} (${pair[0]} vs ${pair[1]}).`,
        coas: [],
      });
    }
    const group = customThemesMap.get(themeKey);
    group.coas.push({
      coaId: `draft_${d.draft_id}`,
      draftId: d.draft_id,
      coaLabel: d.coa_name && d.coa_name !== d.draft_name ? d.coa_name : `COA ${group.coas.length + 1} — Saved Execution (#${d.draft_id})`,
      coaDesc: `Saved 3D OCOKA terrain positions, A* routes & synchronized unit orders (Draft #${d.draft_id}).`,
      expectedWinPct: null,
    });
  });

  // 2. Built-in Doctrinal Thematic Battle Plans filtered by Offense/Defense, Nation Doctrine & Theater Geography
  const builtin = THEMATIC_BATTLE_PLANS_CATALOG
    .filter(p => Number(p.posture) === Number(postureNum))
    .filter(p => !p.sgMyOnly || isSgMy)
    .filter(p => !p.nonSgMyOnly || !isSgMy)
    .filter(p => !p.littoralPreferred || isLittoral)
    .map(p => ({
      ...p,
      isCustom: false,
      coas: p.coas.map(c => ({
        ...c,
        resolvedStrategy: (isSgMy || !isSafSignatureStrategy(c.strategy))
          ? c.strategy
          : (c.fallbackStrategy || 'flanking_hook'),
      })),
    }));

  return [...Array.from(customThemesMap.values()), ...builtin];
}

async function openPlayBattleLaunchModal() {
  await refreshSavedDraftPlansCache();
  const modal = document.getElementById('playBattleLaunchModal');
  if (!modal) return;

  const thSel = document.getElementById('playTheaterSelect');
  const mainPreset = document.getElementById('presetSelect');
  if (thSel && mainPreset && !thSel.options.length) {
    thSel.innerHTML = mainPreset.innerHTML;
    thSel.value = playSelectedTheaterId || 'singapore-johor';
  }
  if (thSel && playSelectedTheaterId) {
    thSel.value = playSelectedTheaterId;
  }
  renderPlayBattleLauncherState(true);
  modal.style.display = 'block';
}

function renderPlayBattleLauncherState(repopulateEnemyUnits = false) {
  const thSel = document.getElementById('playTheaterSelect');
  playSelectedTheaterId = thSel?.value || playSelectedTheaterId || 'singapore-johor';
  const pair = THEATER_DEFAULT_NATIONS[playSelectedTheaterId] || ['SGP', 'MYS'];

  const flagsChip = document.getElementById('playMatchupFlagsChip');
  if (flagsChip) flagsChip.textContent = `🟦 ${pair[0]} vs 🟥 ${pair[1]}`;
  const enemyChip = document.getElementById('playEnemyNationChip');
  if (enemyChip) enemyChip.textContent = `${pair[1]} ORBAT`;

  document.getElementById('btnPlayPostureOffense')?.classList.toggle('on', playSelectedPosture === 0);
  document.getElementById('btnPlayPostureDefense')?.classList.toggle('on', playSelectedPosture === 1);

  const enemySel = document.getElementById('playEnemyUnitSelect');
  if (enemySel && (repopulateEnemyUnits || !enemySel.options.length)) {
    populateTheaterEnemyUnitsSelect(enemySel, playSelectedTheaterId, playSelectedPosture);
  }
  playSelectedEnemyUnit = enemySel?.value || 'auto';

  const plans = getAvailableThematicPlansForContext(playSelectedTheaterId, playSelectedPosture);
  if (!plans.some(p => p.themeId === playSelectedPlanThemeId)) {
    playSelectedPlanThemeId = plans[0]?.themeId || '';
  }
  const activePlan = plans.find(p => p.themeId === playSelectedPlanThemeId) || plans[0];

  const countChip = document.getElementById('playPlansCountChip');
  if (countChip) countChip.textContent = `${plans.length} PLAN${plans.length === 1 ? '' : 'S'}`;

  const plansBox = document.getElementById('playPlansCardsList');
  if (plansBox) {
    plansBox.innerHTML = plans.map(p => {
      const sel = activePlan && p.themeId === activePlan.themeId;
      const tag = p.isCustom
        ? `<span class="bpl-tag-chip" style="border-color:#2dd4bf; color:#99f6e4;">⭐ CUSTOM PLAN (${p.coas.length} COA${p.coas.length === 1 ? '' : 's'})</span>`
        : `<span class="bpl-tag-chip" style="border-color:#38bdf8; color:#bae6fd;">${p.codename} · ${p.coas.length} COAs</span>`;
      return `<div class="play-plan-card ${sel ? 'active' : ''}" data-playtheme="${p.themeId}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:3px;">
          <span style="font-size:11.2px; font-weight:900; color:#f8fafc;">${p.icon} ${p.themeTitle}</span>
          ${tag}
        </div>
        <div style="font-size:9.6px; color:#cbd5e1; line-height:1.36;">${p.themeSummary}</div>
      </div>`;
    }).join('');

    plansBox.querySelectorAll('[data-playtheme]').forEach(card => {
      card.addEventListener('click', () => {
        playSelectedPlanThemeId = card.dataset.playtheme;
        playSelectedCoaId = '';
        renderPlayBattleLauncherState(false);
        battleAudio.playUiPing(900);
      });
    });
  }

  const coas = activePlan?.coas || [];
  if (!coas.some(c => c.coaId === playSelectedCoaId)) {
    playSelectedCoaId = coas[0]?.coaId || '';
  }
  const activeCoa = coas.find(c => c.coaId === playSelectedCoaId) || coas[0];

  const themeTag = document.getElementById('playActiveThemeTag');
  if (themeTag) themeTag.textContent = activePlan ? activePlan.themeTitle.toUpperCase() : '—';

  const coasBox = document.getElementById('playCoasCardsList');
  if (coasBox) {
    coasBox.innerHTML = coas.map(c => {
      const sel = activeCoa && c.coaId === activeCoa.coaId;
      const winBadge = c.expectedWinPct != null
        ? `<span class="class-pill" style="font-size:8.6px; padding:1px 6px; background:rgba(6,95,70,0.45); border-color:#34d399; color:#6ee7b7;">EXP. WIN ${c.expectedWinPct}%</span>`
        : `<span class="class-pill" style="font-size:8.6px; padding:1px 6px; background:rgba(13,148,136,0.3); border-color:#2dd4bf; color:#99f6e4;">3D OCOKA SAVED</span>`;
      return `<div class="play-coa-card ${sel ? 'active' : ''}" data-playcoa="${c.coaId}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:3px;">
          <span style="font-size:10.6px; font-weight:900; color:#fef08a;">🧭 ${c.coaLabel}</span>
          ${winBadge}
        </div>
        <div style="font-size:9.5px; color:#cbd5e1; line-height:1.36;">${c.coaDesc}</div>
      </div>`;
    }).join('');

    coasBox.querySelectorAll('[data-playcoa]').forEach(card => {
      card.addEventListener('click', () => {
        playSelectedCoaId = card.dataset.playcoa;
        renderPlayBattleLauncherState(false);
        battleAudio.playUiPing(950);
      });
    });
  }

  const enemyLabel = enemySel?.selectedOptions?.[0]?.textContent || `${pair[1]} Force`;
  const thLabel = thSel?.selectedOptions?.[0]?.textContent || playSelectedTheaterId;
  const briefHead = document.getElementById('playBriefHeadline');
  const briefMeta = document.getElementById('playBriefMeta');
  const briefTxt = document.getElementById('playBriefSummaryText');
  if (briefHead) {
    briefHead.textContent = `${activePlan ? activePlan.codename : 'MISSION'}: ${activePlan ? activePlan.themeTitle : ''} → ${activeCoa ? activeCoa.coaLabel : ''}`;
  }
  if (briefMeta) {
    const roleVal = Number(document.getElementById('playCommandRoleSelect')?.value ?? 3);
    const scaleTag = playSelectedTheaterId === 'singapore-johor'
      ? (roleVal === 0 ? ' · 🗺️ 3.2KM STREET (25m · z16)'
        : (roleVal === 1 ? ' · 🗺️ 9–11KM TACTICAL (70m · z15)'
          : (roleVal === 4 ? ' · 🗺️ 333KM PENINSULAR (z10→z16)' : ' · 🗺️ 109KM JOHOR (z11→z16)')))
      : '';
    briefMeta.textContent = `${playSelectedPosture === 0 ? '⚔️ OFFENSE' : '🛡️ DEFENSE'} · VS ${pair[1]}${scaleTag}`;
  }
  if (briefTxt) {
    briefTxt.innerHTML = `<b>Theater:</b> ${thLabel} · <b>Opposing Force:</b> ${enemyLabel}. ${activeCoa ? activeCoa.coaDesc : ''}`;
  }
}

async function stagePlaySelectedMissionToCurrentReq({
  theaterId,
  postureNum,
  enemyUnitVal,
  planThemeId,
  coaId,
  roleNum,
}) {
  const plans = getAvailableThematicPlansForContext(theaterId, postureNum);
  const chosenPlan = plans.find(p => p.themeId === planThemeId) || plans[0];
  const chosenCoa = (chosenPlan?.coas || []).find(c => c.coaId === coaId) || chosenPlan?.coas?.[0];
  const pair = THEATER_DEFAULT_NATIONS[theaterId] || ['SGP', 'MYS'];

  bsPosture = Number(postureNum) || 0;
  bsCommandRole = Number(roleNum ?? bsCommandRole ?? 3);

  // Case A: Custom saved COA from Battle Planner SQLite database
  if (chosenCoa?.draftId) {
    const r = await fetch(`/v1/battle-plans/drafts/${chosenCoa.draftId}`);
    if (r.ok) {
      const rec = await r.json();
      if (rec?.draft_request) {
        currentDraftPlanId = chosenCoa.draftId;
        await loadMonteCarloRequestObject(rec.draft_request);
        frameCameraOnBattleSector(rec.draft_request, []);
        return rec.draft_request;
      }
    }
  }

  // Case B: Built-in Thematic Battle Plan + COA Execution Modifiers
  const strategyKey = chosenCoa?.resolvedStrategy || chosenCoa?.strategy || (bsPosture === 1 ? 'saf_def_iads_strait_killzone' : 'flanking_hook');
  const fullPlanTitle = `${chosenPlan ? chosenPlan.themeTitle : 'Battle Plan'} (${chosenCoa ? chosenCoa.coaLabel : 'COA 1'})`;
  const evLc = String(enemyUnitVal || 'auto').toLowerCase();
  const resolvedForceRatio = evLc.includes('full_a2ad') ? 'symmetric_1_to_1' : 'doctrinal_3_to_1';
  const resolvedEnemyPlan = (evLc.includes('full_a2ad') || evLc.includes('ggk') || evLc.includes('siege'))
    ? 'tier5_a2ad'
    : (evLc.includes('pendekar') || evLc.includes('counterstroke') || evLc.includes('11_kad') || evLc.includes('4_bgd') || bsPosture === 1)
      ? 'tier4_blitz'
      : 'tier3_twobelt';
  const resolvedEnemyPersona = (resolvedEnemyPlan === 'tier5_a2ad')
    ? 5
    : (resolvedEnemyPlan === 'tier4_blitz')
      ? 4
      : 3;

  const resp = await fetch('/v1/setup-battle', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      theater_preset_id: theaterId,
      mission_posture: bsPosture,
      command_role: bsCommandRole,
      blue_nation_code: pair[0],
      blue_unit_choice: 'auto',
      red_nation_code: pair[1],
      red_unit_choice: enemyUnitVal || 'auto',
      enemy_bot_persona: resolvedEnemyPersona,
      include_friendly_bot_hierarchy: true,
      force_ratio_mode: resolvedForceRatio,
      engagement_strategy: strategyKey,
      enemy_battle_plan: resolvedEnemyPlan,
      custom_plan_name: fullPlanTitle,
    }),
  }).then(r => r.json());

  let configured = resp.configured_request;
  if (configured && chosenCoa?.applyClientMods && chosenCoa?.mods) {
    const m = chosenCoa.mods;
    configured.scenario.is_night_operations = !!m.night;
    configured.plan.radar_emcon_silent = !!m.emcon;
    configured.plan.emcon_active = !!m.emcon;
    configured.plan.use_precision_munitions = !!m.precision;
    if (m.minefield !== undefined) {
      configured.scenario.minefield_active = !!m.minefield;
      configured.plan.minefield_active = !!m.minefield;
    }
    if (!m.smoke) {
      configured.plan.sync_matrix = (configured.plan.sync_matrix || []).filter(t => Number(t.kind) !== 8);
    }
    if (m.droneSurge) {
      const uavUnit = (configured.scenario.units || []).find(u => u.faction === 0 && (u.domain === 2 || /drone|uav|skyblade|fpv/i.test(u.callsign || '')));
      if (uavUnit && !(configured.plan.sync_matrix || []).some(t => t.assigned_unit_id === uavUnit.unit_id && Number(t.kind) === 9)) {
        configured.plan.sync_matrix.push({
          task_id: 'coa_uav_surge',
          phase: 1,
          kind: 9,
          assigned_unit_id: uavUnit.unit_id,
          start_sec: 0,
          duration_sec: 900,
          target_x_m: configured.scenario.objective_x_m,
          target_y_m: configured.scenario.objective_y_m,
          waypoints_xy_m: [],
          depends_on_breach: false,
        });
      }
    }
    configured.plan.coa_name = fullPlanTitle;
  } else if (configured) {
    configured.plan.coa_name = fullPlanTitle;
  }

  if (bsCommandRole <= 1 && !isSafSignatureStrategy(strategyKey)) {
    localSoloPlayerUnitIds = resp.player_unit_ids || [];
    localSoloRoleTitle = resp.player_role_title || 'Tactical Commander';
  } else {
    localSoloPlayerUnitIds = [];
    localSoloRoleTitle = resp.player_role_title || '';
  }

  await loadMonteCarloRequestObject(configured);
  syncStaffAutomationHud();
  frameCameraOnBattleSector(configured, resp.player_unit_ids || []);
  updateStorylineAndDeadlineHud();
  return configured;
}

function syncMpMissionSelectorsUi() {
  const thSel = document.getElementById('mpLobbyTheaterSelect');
  const mainPreset = document.getElementById('presetSelect');
  if (thSel && mainPreset && thSel.options.length <= 1) {
    thSel.innerHTML = mainPreset.innerHTML;
    thSel.value = playSelectedTheaterId || 'singapore-johor';
  }
  const theaterId = thSel?.value || 'singapore-johor';
  const postureNum = Number(document.getElementById('mpLobbyPostureSelect')?.value || 0);
  const enemySel = document.getElementById('mpLobbyEnemyUnitSelect');
  if (enemySel) populateTheaterEnemyUnitsSelect(enemySel, theaterId, postureNum);

  const planSel = document.getElementById('mpLobbyPlanThemeSelect');
  const coaSel = document.getElementById('mpLobbyCoaSelect');
  const plans = getAvailableThematicPlansForContext(theaterId, postureNum);
  if (planSel) {
    const prevPlan = planSel.value;
    planSel.innerHTML = plans.map(p => `<option value="${p.themeId}">${p.icon} ${p.themeTitle}</option>`).join('');
    if (prevPlan && plans.some(p => p.themeId === prevPlan)) planSel.value = prevPlan;
  }
  const activePlan = plans.find(p => p.themeId === planSel?.value) || plans[0];
  if (coaSel && activePlan) {
    coaSel.innerHTML = (activePlan.coas || []).map(c => `<option value="${c.coaId}">🧭 ${c.coaLabel}</option>`).join('');
  }
}

async function applyMpMissionSelectionToStage(syncExistingRoom = true) {
  const theaterId = document.getElementById('mpLobbyTheaterSelect')?.value || 'singapore-johor';
  const postureNum = Number(document.getElementById('mpLobbyPostureSelect')?.value || 0);
  const enemyUnitVal = document.getElementById('mpLobbyEnemyUnitSelect')?.value || 'auto';
  const planThemeId = document.getElementById('mpLobbyPlanThemeSelect')?.value || '';
  const coaId = document.getElementById('mpLobbyCoaSelect')?.value || '';
  await stagePlaySelectedMissionToCurrentReq({
    theaterId,
    postureNum,
    enemyUnitVal,
    planThemeId,
    coaId,
    roleNum: 3,
  });
  if (syncExistingRoom) {
    await createOrSyncMpRoom(mpActiveSeatId || 'blue_bde');
    battleAudio.playUiPing(1010);
    setBanner('📡 Synchronized Multiplayer Lobby with selected Theater, Enemy Unit, Battle Plan & COA!');
    setTimeout(() => setBanner(''), 4000);
  }
}

function requestConfirmLeavePlayForPlanner() {
  const confirmModal = document.getElementById('confirmLeavePlayModal');
  if (!confirmModal) {
    enterAppMode('planner', { preservePlan: true });
    return;
  }
  const bodyEl = document.getElementById('confirmLeavePlayBody');
  if (bodyEl) {
    const activeMsg = hasFiledActiveWar
      ? 'You currently have an <b>active battle in progress</b>. Confirming will pause/leave your current Playing Mode session and forward you to <b>Mode 3: Battle Planner</b>.'
      : 'Battle Plans and Courses of Action can only be created or edited in <b>Battle Planner</b> mode. Confirming will exit Playing Mode and open the <b>3D Battle Planner</b>.';
    bodyEl.innerHTML = activeMsg;
  }
  confirmModal.style.display = 'block';
  battleAudio.playUiPing(860);
}

function syncPlannerCoaInputsFromCurrentReq() {
  const themeInp = document.getElementById('wizCustomPlanNameInput');
  const coaInp = document.getElementById('plannerCoaNameInput');
  if (themeInp && !themeInp.value.trim()) {
    themeInp.value = 'Western Coastal Hook';
  }
  if (coaInp && currentReq?.plan?.coa_name) {
    coaInp.value = currentReq.plan.coa_name;
  }
  document.querySelectorAll('#plannerCoaTabsRow [data-coaslot]').forEach(btn => {
    btn.classList.toggle('active', Number(btn.dataset.coaslot) === plannerActiveCoaSlot);
  });
}

async function initStreamlinedPlayLauncherAndPlannerCoasUi() {
  await refreshSavedDraftPlansCache();

  // Play Battle Launcher controls
  document.getElementById('playTheaterSelect')?.addEventListener('change', () => {
    playSelectedPlanThemeId = '';
    playSelectedCoaId = '';
    renderPlayBattleLauncherState(true);
    battleAudio.playUiPing(880);
  });
  document.getElementById('btnPlayPostureOffense')?.addEventListener('click', () => {
    playSelectedPosture = 0;
    playSelectedPlanThemeId = '';
    playSelectedCoaId = '';
    renderPlayBattleLauncherState(true);
    battleAudio.playUiPing(900);
  });
  document.getElementById('btnPlayPostureDefense')?.addEventListener('click', () => {
    playSelectedPosture = 1;
    playSelectedPlanThemeId = '';
    playSelectedCoaId = '';
    renderPlayBattleLauncherState(true);
    battleAudio.playUiPing(900);
  });
  document.getElementById('playEnemyUnitSelect')?.addEventListener('change', () => {
    renderPlayBattleLauncherState(false);
    battleAudio.playUiPing(870);
  });
  document.getElementById('btnPlayLaunchSwitchMode')?.addEventListener('click', () => {
    openAppModeLaunchSelector(false);
  });
  document.getElementById('btnClosePlayLaunchModal')?.addEventListener('click', () => {
    document.getElementById('playBattleLaunchModal').style.display = 'none';
  });

  document.getElementById('playCommandRoleSelect')?.addEventListener('change', () => {
    renderPlayBattleLauncherState(false);
    battleAudio.playUiPing(920);
  });

  document.getElementById('btnPlayStartBattleNow')?.addEventListener('click', async () => {
    const btn = document.getElementById('btnPlayStartBattleNow');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Staging & Launching Live Battle…'; }
    try {
      commandBriefingEngine.unlockAudioContextFromGesture();
      const roleNum = Number(document.getElementById('playCommandRoleSelect')?.value ?? 3);
      const rawTempo = document.getElementById('playTempoSelect')?.value || 'match';
      await stagePlaySelectedMissionToCurrentReq({
        theaterId: playSelectedTheaterId,
        postureNum: playSelectedPosture,
        enemyUnitVal: document.getElementById('playEnemyUnitSelect')?.value || 'auto',
        planThemeId: playSelectedPlanThemeId,
        coaId: playSelectedCoaId,
        roleNum,
      });

      battlePlanApproved = true;
      if (rawTempo === 'match') {
        speedModeMatch = true;
        playbackSpeed = computeMatchTempoSpeed(currentReq);
      } else {
        speedModeMatch = false;
        playbackSpeed = Math.max(1, Math.min(120, Number(rawTempo) || 1));
      }
      syncSpeedControlsUi();
      document.getElementById('playBattleLaunchModal').style.display = 'none';
      openHigherHqPreBattleBriefing(
        async () => {
          await controlLiveGame('LAUNCH', playbackSpeed);
          battleAudio.playUiPing(1100);
          setBanner(`🚀 LIVE BATTLE STARTED: ${currentReq?.plan?.coa_name || 'Operation Active'}!`);
          setTimeout(() => setBanner(''), 5200);
        },
        () => {
          document.getElementById('playBattleLaunchModal').style.display = 'block';
        }
      );
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '📡 HIGHER-HQ BRIEFING & START →'; }
    }
  });

  // Multiplayer 5-Selector Mission Bar
  document.getElementById('mpLobbyTheaterSelect')?.addEventListener('change', () => {
    syncMpMissionSelectorsUi();
  });
  document.getElementById('mpLobbyPostureSelect')?.addEventListener('change', () => {
    syncMpMissionSelectorsUi();
  });
  document.getElementById('mpLobbyPlanThemeSelect')?.addEventListener('change', () => {
    const th = document.getElementById('mpLobbyTheaterSelect')?.value || 'singapore-johor';
    const pos = Number(document.getElementById('mpLobbyPostureSelect')?.value || 0);
    const plans = getAvailableThematicPlansForContext(th, pos);
    const activePlan = plans.find(p => p.themeId === document.getElementById('mpLobbyPlanThemeSelect')?.value) || plans[0];
    const coaSel = document.getElementById('mpLobbyCoaSelect');
    if (coaSel && activePlan) {
      coaSel.innerHTML = (activePlan.coas || []).map(c => `<option value="${c.coaId}">🧭 ${c.coaLabel}</option>`).join('');
    }
  });
  document.getElementById('btnMpApplyMissionSelection')?.addEventListener('click', () => {
    applyMpMissionSelectionToStage(true);
  });

  // Confirmed "➕ New Battle Plan" Leave-Playing-Mode Triggers & Modal Buttons
  document.getElementById('btnTopNewBattlePlan')?.addEventListener('click', requestConfirmLeavePlayForPlanner);
  document.getElementById('btnPlayLaunchNewPlan')?.addEventListener('click', requestConfirmLeavePlayForPlanner);
  document.getElementById('btnMpNewBattlePlan')?.addEventListener('click', requestConfirmLeavePlayForPlanner);
  document.getElementById('btnCancelLeavePlay')?.addEventListener('click', () => {
    document.getElementById('confirmLeavePlayModal').style.display = 'none';
    battleAudio.playUiPing(780);
  });
  document.getElementById('btnConfirmLeavePlayToPlanner')?.addEventListener('click', async () => {
    document.getElementById('confirmLeavePlayModal').style.display = 'none';
    if (hasFiledActiveWar && liveGameStatus === 1) {
      await controlLiveGame('SOLO_FREEZE', playbackSpeed).catch(() => {});
    }
    isPlaying = false;
    hasFiledActiveWar = false;

    // Carry the player's currently selected Theater, Posture & Enemy Unit directly into Battle Planner!
    const srcTheater = appActiveMode === 'multiplayer'
      ? (document.getElementById('mpLobbyTheaterSelect')?.value || playSelectedTheaterId)
      : playSelectedTheaterId;
    const srcPosture = appActiveMode === 'multiplayer'
      ? Number(document.getElementById('mpLobbyPostureSelect')?.value || 0)
      : playSelectedPosture;
    const srcEnemy = appActiveMode === 'multiplayer'
      ? (document.getElementById('mpLobbyEnemyUnitSelect')?.value || 'auto')
      : (document.getElementById('playEnemyUnitSelect')?.value || 'auto');

    const bsTh = document.getElementById('bsTheaterSelect');
    if (bsTh && srcTheater) {
      bsTh.value = srcTheater;
      bsTh.dispatchEvent(new Event('change'));
    }
    bsPosture = srcPosture;
    document.querySelectorAll('[data-bsposture]').forEach(b => b.classList.toggle('on', Number(b.dataset.bsposture) === bsPosture));
    const bsRedUnit = document.getElementById('bsRedUnitSelect');
    if (bsRedUnit && srcEnemy && Array.from(bsRedUnit.options).some(o => o.value === srcEnemy)) {
      bsRedUnit.value = srcEnemy;
    }
    await applyBattleSetupFromWizard(false, true, false);
    const themeInp = document.getElementById('wizCustomPlanNameInput');
    if (themeInp) {
      themeInp.value = '';
      themeInp.placeholder = 'Name your new Battle Plan theme (e.g. Western Coastal Hook)';
    }
    const coaInp = document.getElementById('plannerCoaNameInput');
    if (coaInp) coaInp.value = 'COA 1 — Primary Execution';
    plannerActiveCoaSlot = 1;
    plannerCoaSlotsMemory = { 1: null, 2: null, 3: null };
    currentDraftPlanId = null;

    await enterAppMode('planner', { startAtStep: 3, preservePlan: true });
    setBanner('🗺️ Switched to Battle Planner — design your Thematic Battle Plan & COA variants, then click [💾 Save Plan & COA]!');
    setTimeout(() => setBanner(''), 5200);
  });

  // Battle Planner Multi-COA Variant Tabs (COA 1 / COA 2 / COA 3 + Clone to Next COA)
  const switchPlannerCoaSlot = async (targetSlot) => {
    if (!currentReq || targetSlot === plannerActiveCoaSlot) return;
    const curCoaTitle = document.getElementById('plannerCoaNameInput')?.value?.trim() || `COA ${plannerActiveCoaSlot}`;
    plannerCoaSlotsMemory[plannerActiveCoaSlot] = {
      draftId: plannerCoaSlotsMemory[plannerActiveCoaSlot]?.draftId || currentDraftPlanId || null,
      coaName: curCoaTitle,
      reqSnapshot: JSON.parse(JSON.stringify(currentReq)),
    };

    plannerActiveCoaSlot = targetSlot;
    document.querySelectorAll('#plannerCoaTabsRow [data-coaslot]').forEach(b => {
      b.classList.toggle('active', Number(b.dataset.coaslot) === plannerActiveCoaSlot);
    });

    const targetMem = plannerCoaSlotsMemory[targetSlot];
    if (targetMem?.reqSnapshot) {
      currentDraftPlanId = targetMem.draftId || null;
      await loadMonteCarloRequestObject(JSON.parse(JSON.stringify(targetMem.reqSnapshot)));
      const coaInp = document.getElementById('plannerCoaNameInput');
      if (coaInp) coaInp.value = targetMem.coaName || `COA ${targetSlot} — Variant Execution`;
    } else {
      // Initialize fresh variant cloned from active terrain/forces so commander can tweak execution
      currentDraftPlanId = null;
      const defaultLabels = {
        1: 'COA 1 — Night Stealth & EMCON Execution',
        2: 'COA 2 — Massed Smoke & High-Tempo Surge',
        3: 'COA 3 — Wide Envelopment & Reserve Exploitation',
      };
      const coaInp = document.getElementById('plannerCoaNameInput');
      if (coaInp) coaInp.value = defaultLabels[targetSlot] || `COA ${targetSlot} — Variant Execution`;
      if (currentReq.plan && coaInp) currentReq.plan.coa_name = coaInp.value;
    }
    renderWizardUnitPlanTable();
    refreshEchelonPlanStudio(false);
    battleAudio.playUiPing(930);
  };

  document.querySelectorAll('#plannerCoaTabsRow [data-coaslot]').forEach(btn => {
    btn.addEventListener('click', () => switchPlannerCoaSlot(Number(btn.dataset.coaslot)));
  });

  document.getElementById('btnPlannerCloneCoa')?.addEventListener('click', async () => {
    if (!currentReq) return;
    const nextSlot = plannerActiveCoaSlot < 3 ? plannerActiveCoaSlot + 1 : 1;
    const curTitle = document.getElementById('plannerCoaNameInput')?.value?.trim() || `COA ${plannerActiveCoaSlot}`;
    plannerCoaSlotsMemory[plannerActiveCoaSlot] = {
      draftId: plannerCoaSlotsMemory[plannerActiveCoaSlot]?.draftId || currentDraftPlanId || null,
      coaName: curTitle,
      reqSnapshot: JSON.parse(JSON.stringify(currentReq)),
    };
    const clonedReq = JSON.parse(JSON.stringify(currentReq));
    const clonedName = `COA ${nextSlot} — Variant of ${curTitle.replace(/^COA\s*\d+\s*[—:-]?\s*/i, '')}`;
    if (clonedReq.plan) clonedReq.plan.coa_name = clonedName;
    plannerCoaSlotsMemory[nextSlot] = {
      draftId: null,
      coaName: clonedName,
      reqSnapshot: clonedReq,
    };
    await switchPlannerCoaSlot(nextSlot);
    setBanner(`➕ Cloned active siting & unit orders into COA ${nextSlot} — modify execution and click [💾 Save Plan & COA]!`);
    setTimeout(() => setBanner(''), 4400);
  });
}

// ==================== S2 / GEOINT URBAN INTELLIGENCE OVERLAY & REGIONAL ZOOM-OUT BACKDROP ====================
async function attachRegionalZoomOutBackdropIfNeeded(scenario) {
  const gb = scenario?.geo_bounds;
  const t = scenario?.terrain;
  if (!gb || !t || gb.max_lat_deg <= gb.min_lat_deg) return;
  const spanW = (t.width - 1) * t.cell_size_meters;
  // For tactical/street Singapore-Malaysia AOs (<= 25km), render surrounding Singapore-Johor z=11 theater backdrop
  if (spanW <= 25000 && gb.min_lat_deg >= 1.15 && gb.max_lat_deg <= 1.75 && gb.min_lon_deg >= 103.40 && gb.max_lon_deg <= 104.15) {
    const rMinLat = 1.22, rMaxLat = 1.66, rMinLon = 103.52, rMaxLon = 104.04;
    const bgCv = await renderGeoWindowTileCanvas({
      minLat: rMinLat,
      maxLat: rMaxLat,
      minLon: rMinLon,
      maxLon: rMaxLon,
      mapStyle,
      preferredZoom: 11,
      minZoom: 10,
      canvasWidth: 1024,
    });
    if (bgCv && currentReq?.scenario === scenario) {
      sandModel.setRegionalContextBackdrop(bgCv, rMinLat, rMaxLat, rMinLon, rMaxLon);
    }
  } else {
    sandModel.setRegionalContextBackdrop(null, 0, 0, 0, 0);
  }
}

function refreshS2UrbanBdaCountersUi() {
  const counts = sandModel.getUrbanBdaSummaryCounts();
  const elSt = document.getElementById('s2StatStanding');
  const elSh = document.getElementById('s2StatSheared');
  const elLv = document.getElementById('s2StatLeveled');
  const elCl = document.getElementById('s2StatCleared');
  if (elSt) elSt.textContent = String(counts.standing);
  if (elSh) elSh.textContent = String(counts.sheared);
  if (elLv) elLv.textContent = String(counts.leveled);
  if (elCl) elCl.textContent = String(counts.cleared);
}

function renderS2CustomEntriesListUi() {
  const listEl = document.getElementById('s2CustomEntriesList');
  const cntEl = document.getElementById('s2CustomCountLbl');
  const entries = Array.isArray(s2UrbanOverlayState?.custom_entries) ? s2UrbanOverlayState.custom_entries : [];
  if (cntEl) cntEl.textContent = String(entries.length);
  if (!listEl) return;
  if (!entries.length) {
    listEl.innerHTML = '<div style="color:#64748b; font-style:italic;">No custom S2 zone overrides yet — select <b>🏙️+ Mark Zone</b> or <b>🏚️ Clear Zone</b> and click on the map.</div>';
    return;
  }
  listEl.innerHTML = entries.slice().reverse().map((b) => {
    const isDemo = Number(b.intel_status) === 2 || String(b.building_id || '').startsWith('udemo_');
    const radM = Math.round(Number(b.w_m || 600) * 0.5);
    const badge = isDemo
      ? '<span style="color:#f87171; font-weight:800;">🏚️ CLEARED ZONE</span>'
      : `<span style="color:#fb923c; font-weight:800;">🏙️ ${radM}m · ${Math.round(b.h_m || 48)}m</span>`;
    const lbl = (b.intel_label || b.building_id || 'S2 Urban Zone').slice(0, 26);
    return `<div style="display:flex; justify-content:space-between; align-items:center; background:rgba(15,23,42,0.85); border:1px solid rgba(148,163,184,0.2); border-radius:6px; padding:4px 7px;">
      <span>${badge} · <b>${lbl}</b> <span style="color:#64748b;">(${Number(b.lat).toFixed(4)}, ${Number(b.lon).toFixed(4)})</span></span>
      <button type="button" data-dels2id="${b.building_id}" data-dels2lat="${b.lat}" data-dels2lon="${b.lon}" style="font-size:10px; padding:1px 6px; border-radius:4px;">✕</button>
    </div>`;
  }).join('');

  listEl.querySelectorAll('[data-dels2id]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await mutateS2UrbanOverlayOnServer({
        action: 'delete',
        building: {
          building_id: btn.dataset.dels2id || '',
          lat: Number(btn.dataset.dels2lat || 0),
          lon: Number(btn.dataset.dels2lon || 0),
        },
      });
    });
  });
}

async function refreshS2UrbanOverlayFromServer() {
  try {
    const resp = await fetch('/v1/s2-urban-overlay').then(r => r.json());
    if (resp && Array.isArray(resp.custom_entries)) {
      s2UrbanOverlayState = resp;
      sandModel.setS2CustomBuildings(resp.custom_entries);
      if (currentReq?.scenario) {
        currentReq.scenario.s2_urban_overlay = resp.custom_entries.slice();
        populateS2UrbanZonesDropdownUi();
        syncUrbanBuildingsToNativeOpenXr(currentReq.scenario);
        await refreshDrapedMap();
      }
      renderS2CustomEntriesListUi();
      refreshS2UrbanBdaCountersUi();
    }
  } catch (_) {}
}

async function mutateS2UrbanOverlayOnServer(payload) {
  try {
    const resp = await fetch('/v1/s2-urban-overlay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).then(r => r.json());
    if (resp && Array.isArray(resp.custom_entries)) {
      s2UrbanOverlayState = resp;
      sandModel.setS2CustomBuildings(resp.custom_entries);
      if (currentReq?.scenario) {
        currentReq.scenario.s2_urban_overlay = resp.custom_entries.slice();
        populateS2UrbanZonesDropdownUi();
        syncUrbanBuildingsToNativeOpenXr(currentReq.scenario);
        await refreshDrapedMap();
      }
      renderS2CustomEntriesListUi();
      refreshS2UrbanBdaCountersUi();
      battleAudio.playUiPing(990);
    }
  } catch (_) {}
}

async function handleS2UrbanMapClick(wx, wy) {
  const gb = currentReq?.scenario?.geo_bounds;
  const t = currentReq?.scenario?.terrain;
  if (!gb || !t || gb.max_lat_deg <= gb.min_lat_deg) return;
  const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
  const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);
  const lon = gb.min_lon_deg + (wx / spanW) * (gb.max_lon_deg - gb.min_lon_deg);
  const lat = gb.min_lat_deg + (wy / spanH) * (gb.max_lat_deg - gb.min_lat_deg);

  if (s2ActiveMapTool === 'erect') {
    const hm = Math.max(8, Math.min(280, Number(document.getElementById('inpS2BldgHeight')?.value || 64)));
    const radM = Math.max(150, Math.min(4500, Number(document.getElementById('inpS2BldgWidth')?.value || 850)));
    const cClass = Number(document.getElementById('selS2BldgClass')?.value || 0);
    const tierDefault = cClass === 2 ? 'Industrial BUA' : (cClass === 0 ? 'Urban Canyon' : 'Dense Urban BUA');
    const lbl = (document.getElementById('inpS2BldgLabel')?.value || '').trim() || `S2 ${tierDefault}`;

    if (!sandModel.isBuildingDryOnTerrain(wx, wy, 40, 40)) {
      battleAudio.playUiPing(520);
      setBanner('🌊 Cannot mark Dense Urban Jungle on water/strait — click inland dry terrain!');
      setTimeout(() => setBanner(''), 3400);
      return;
    }

    await mutateS2UrbanOverlayOnServer({
      action: 'upsert',
      building: {
        building_id: `uzone_${Math.round(lat * 10000)}_${Math.round(lon * 10000)}`,
        lat,
        lon,
        w_m: radM * 2,
        d_m: radM * 2,
        h_m: hm,
        construction_class: cClass,
        intel_status: 1,
        intel_label: lbl,
      },
    });
    sandModel.spawnCommandRipple(wx, wy, 0xf97316);
    setBanner(`🏙️ S2 MCOO: Marked Dense Urban Jungle "${lbl}" (${radM}m radius · ${hm}m canopy) — active in 3D Table, Battle Plan & artillery physics!`);
    setTimeout(() => setBanner(''), 4400);
  } else if (s2ActiveMapTool === 'demolish') {
    const nearZone = (sandModel.urbanJungleZones || []).find(z => Math.hypot(z.cx - wx, z.cy - wy) <= Math.max(450, z.radiusM * 1.25));
    const clearRad = nearZone ? Math.round(nearZone.radiusM * 1.25) : 900;
    const clearLat = nearZone ? nearZone.lat : lat;
    const clearLon = nearZone ? nearZone.lon : lon;
    await mutateS2UrbanOverlayOnServer({
      action: 'upsert',
      building: {
        building_id: `udemo_${Math.round(clearLat * 10000)}_${Math.round(clearLon * 10000)}`,
        lat: clearLat,
        lon: clearLon,
        w_m: clearRad * 2,
        d_m: clearRad * 2,
        h_m: 3,
        intel_status: 2,
        intel_label: nearZone ? `Cleared ${nearZone.name}` : 'Cleared Urban Sector',
      },
    });
    sandModel.spawnCommandRipple(wx, wy, 0xf87171);
    setBanner(`🏚️ S2 GEOINT: Cleared / Demolished Urban Jungle sector ${nearZone ? `"${nearZone.name}"` : `at (${lat.toFixed(3)}°N, ${lon.toFixed(3)}°E)`}!`);
    setTimeout(() => setBanner(''), 3800);
  }
}

function formatUtilityGlyph(kind) {
  return ({
    water: '💧',
    power: '⚡',
    fuel: '⛽',
    airbase: '✈️',
    port: '⚓',
    rail_hub: '🚆',
    telecom: '📡',
    hospital: '🏥',
  })[kind] || '⚡';
}

function renderUtilityInspectionCardUi(u) {
  const box = document.getElementById('s2InspectedUtilityBox');
  if (!box || !u) return;
  const roeChip = u.protected
    ? '<span style="color:#22d3ee; font-weight:900;">🛡️ PROTECTED NO-STRIKE HE ROE</span>'
    : '<span style="color:#facc15; font-weight:900;">🎯 STRATEGIC CNI / GRID NODE</span>';
  box.innerHTML =
    `<div style="font-weight:900; color:#f8fafc; margin-bottom:2px;">${formatUtilityGlyph(u.kind)} ${u.name}</div>` +
    `<div style="font-family:var(--mono); font-size:9.2px; color:#bae6fd; margin-bottom:3px;">${u.capacity} · ${roeChip}</div>` +
    `<div style="color:#cbd5e1;">${u.impact}</div>`;
}

function populateS2UtilityDropdownUi() {
  const sel = document.getElementById('selS2InspectUtility');
  const chip = document.getElementById('s2InfraCountChip');
  const gb = currentReq?.scenario?.geo_bounds;
  const t = currentReq?.scenario?.terrain;
  const utils = Array.isArray(infrastructureDataset?.utilities) ? infrastructureDataset.utilities : [];
  const inBounds = (gb && t && gb.max_lat_deg > gb.min_lat_deg)
    ? utils.filter(u => {
        if (u.lat < gb.min_lat_deg || u.lat > gb.max_lat_deg || u.lon < gb.min_lon_deg || u.lon > gb.max_lon_deg) return false;
        const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
        const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);
        const wx = ((u.lon - gb.min_lon_deg) / (gb.max_lon_deg - gb.min_lon_deg)) * spanW;
        const wy = ((u.lat - gb.min_lat_deg) / (gb.max_lat_deg - gb.min_lat_deg)) * spanH;
        return sandModel.isWorldPointInEnemyOrContestedAo(wx, wy, u.lat, u.lon, String(u.id || '').includes('causeway'));
      })
    : utils;
  if (chip) {
    const scopeLbl = infraAoScope === 'all' ? 'ALL' : 'ENEMY AO';
    chip.textContent = `${inBounds.length} CNI (${scopeLbl})`;
  }
  if (!sel) return;
  const scopeTitle = infraAoScope === 'all' ? 'All Zones' : 'Enemy AO';
  sel.innerHTML = `<option value="">🔍 Jump to / Inspect Utility (${inBounds.length} in ${scopeTitle})…</option>` +
    inBounds.map(u => `<option value="${u.id}">${formatUtilityGlyph(u.kind)} ${u.name} (${u.capacity})</option>`).join('');
}

function inspectNearestUtilityAtWorld(wx, wy, forceJumpCamera = false) {
  const gb = currentReq?.scenario?.geo_bounds;
  const t = currentReq?.scenario?.terrain;
  const utils = infrastructureDataset?.utilities;
  if (!gb || !t || !Array.isArray(utils) || gb.max_lat_deg <= gb.min_lat_deg) return null;
  const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
  const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);
  const hitRadM = Math.max(320, Math.min(2800, spanW * 0.024));
  let best = null;
  let bestD = hitRadM;
  let bestWx = 0, bestWy = 0;
  for (let i = 0; i < utils.length; i++) {
    const u = utils[i];
    if (u.lat < gb.min_lat_deg || u.lat > gb.max_lat_deg || u.lon < gb.min_lon_deg || u.lon > gb.max_lon_deg) continue;
    const uwx = ((u.lon - gb.min_lon_deg) / (gb.max_lon_deg - gb.min_lon_deg)) * spanW;
    const uwy = ((u.lat - gb.min_lat_deg) / (gb.max_lat_deg - gb.min_lat_deg)) * spanH;
    const d = Math.hypot(uwx - wx, uwy - wy);
    if (d <= bestD) {
      bestD = d;
      best = u;
      bestWx = uwx;
      bestWy = uwy;
    }
  }
  if (best) {
    renderUtilityInspectionCardUi(best);
    const sel = document.getElementById('selS2InspectUtility');
    if (sel) sel.value = best.id;
    sandModel.spawnCommandRipple(bestWx, bestWy, best.protected ? 0x22d3ee : 0xfacc15);
    if (forceJumpCamera) {
      const pTbl = sandModel.worldToTable(bestWx, bestWy);
      controls.target.set(pTbl.x, pTbl.y, pTbl.z);
      controls.update();
    }
    const roeTxt = best.protected ? '🛡️ PROTECTED NO-STRIKE HE ROE' : '🎯 STRATEGIC CNI NODE';
    setBanner(`${formatUtilityGlyph(best.kind)} ${best.name} [${best.capacity}] — ${roeTxt}: ${best.impact}`);
    setTimeout(() => setBanner(''), 5200);
  }
  return best;
}

function formatUrbanZoneTierMeta(zone) {
  if (zone.tier === 1) {
    return {
      icon: '🏙️',
      title: 'HIGH-RISE CONCRETE CANYON',
      color: '#fb923c',
      effect: `Severe 38° artillery trajectory masking (${zone.canopyHm}m canopy), extreme rooftop ATGM/sniper overwatch (+72% lethality), 0.35× armor ambush trap.`,
    };
  }
  if (zone.tier === 3) {
    return {
      icon: '🏭',
      title: 'HEAVY INDUSTRIAL / WAREHOUSE BUA',
      color: '#facc15',
      effect: `Wide avenues with heavy steel/POL structures (${zone.canopyHm}m canopy), medium artillery masking, secondary hazard if shelled.`,
    };
  }
  return {
    icon: '🏘️',
    title: 'DENSE URBAN / SHOPHOUSE JUNGLE',
    color: '#f59e0b',
    effect: `Canalized vehicle streets (${zone.canopyHm}m canopy), strong dismounted infantry fortification bonus, moderate artillery dead-space.`,
  };
}

function renderUrbanZoneInspectionCardUi(z) {
  const box = document.getElementById('s2InspectedZoneBox');
  if (!box || !z) return;
  selectedS2UrbanZoneId = z.zoneId;
  const meta = formatUrbanZoneTierMeta(z);
  const pct = Math.round(Number(z.integrityPct ?? 100));
  const posture = z.posture || 'MONITOR';
  const bdaCol = pct < 50 ? '#f87171' : (pct < 85 ? '#fb923c' : '#34d399');
  const posLabels = {
    MONITOR: '👁️ S2 MONITOR',
    BYPASS: '🚫 COA BYPASS',
    ISOLATE: '🔒 COA ISOLATE',
    CLEAR: '🪖 COA CLEAR',
    LEVEL: '💥 ARTY LEVEL CORRIDOR',
  };
  box.innerHTML =
    `<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:2px;">` +
      `<span style="font-weight:900; color:#f8fafc;">${meta.icon} ${z.name}</span>` +
      `<span style="font-family:var(--mono); font-size:9px; font-weight:900; color:${bdaCol};">🛡️ ${pct}% INTACT</span>` +
    `</div>` +
    `<div style="font-family:var(--mono); font-size:9.1px; color:${meta.color}; margin-bottom:3px;">${meta.title} · ~${z.buildingCount.toLocaleString()} structures · <b>${posLabels[posture] || posture}</b></div>` +
    `<div style="color:#cbd5e1;">${meta.effect}</div>`;

  document.querySelectorAll('#s2UrbanPostureRow [data-uzposture]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.uzposture === posture);
  });
}

function populateS2UrbanZonesDropdownUi() {
  const sel = document.getElementById('selS2UrbanZone');
  const chip = document.getElementById('s2UrbanZoneCountChip');
  const zones = typeof sandModel.getVisibleUrbanJungleZones === 'function'
    ? sandModel.getVisibleUrbanJungleZones()
    : (Array.isArray(sandModel.urbanJungleZones) ? sandModel.urbanJungleZones : []);
  const totalZones = Array.isArray(sandModel.urbanJungleZones) ? sandModel.urbanJungleZones.length : zones.length;
  if (chip) {
    chip.textContent = infraAoScope === 'all'
      ? `${zones.length} All Zones`
      : `${zones.length}/${totalZones} Enemy AO`;
  }
  if (!sel) return;
  const scopeWord = infraAoScope === 'all' ? 'All Zones' : 'Enemy AO';
  sel.innerHTML = `<option value="">🔍 Select / Jump to Urban Jungle (${zones.length} in ${scopeWord})…</option>` +
    zones.map(z => {
      const icon = z.tier === 1 ? '🏙️' : (z.tier === 3 ? '🏭' : '🏘️');
      const pos = (z.posture && z.posture !== 'MONITOR') ? ` [${z.posture}]` : '';
      return `<option value="${z.zoneId}">${icon} ${z.name} (${z.canopyHm}m mask · ${z.buildingCount} bldgs)${pos}</option>`;
    }).join('');
  if (selectedS2UrbanZoneId && zones.some(z => z.zoneId === selectedS2UrbanZoneId)) {
    sel.value = selectedS2UrbanZoneId;
    renderUrbanZoneInspectionCardUi(zones.find(z => z.zoneId === selectedS2UrbanZoneId));
  } else if (zones.length > 0) {
    selectedS2UrbanZoneId = zones[0].zoneId;
    sel.value = zones[0].zoneId;
    renderUrbanZoneInspectionCardUi(zones[0]);
  }
}

function inspectNearestUrbanZoneAtWorld(wx, wy, forceJumpCamera = false) {
  const zones = typeof sandModel.getVisibleUrbanJungleZones === 'function'
    ? sandModel.getVisibleUrbanJungleZones()
    : (Array.isArray(sandModel.urbanJungleZones) ? sandModel.urbanJungleZones : []);
  if (!zones.length) return null;
  let best = null;
  let bestScore = Infinity;
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    const d = Math.hypot(wx - z.cx, wy - z.cy);
    if (d <= Math.max(420, z.radiusM * 1.18) && d < bestScore) {
      bestScore = d;
      best = z;
    }
  }
  if (best) {
    renderUrbanZoneInspectionCardUi(best);
    const sel = document.getElementById('selS2UrbanZone');
    if (sel) sel.value = best.id || best.zoneId;
    sandModel.spawnCommandRipple(best.cx, best.cy, best.tier === 1 ? 0xf97316 : 0xf59e0b);
    if (forceJumpCamera) {
      const pTbl = sandModel.worldToTable(best.cx, best.cy);
      controls.target.set(pTbl.x, pTbl.y, pTbl.z);
      controls.update();
    }
    const meta = formatUrbanZoneTierMeta(best);
    setBanner(`${meta.icon} ${best.name} [${meta.title} · ${best.canopyHm}m Arty Mask · 🛡️ ${best.integrityPct}%] — Open 🛰️ S2 Intel to assign Bypass / Isolate / Clear / Level posture!`);
    setTimeout(() => setBanner(''), 5000);
  }
  return best;
}

async function applyUrbanZoneBattlePlanPosture(zone, posture) {
  if (!zone || !currentReq?.scenario) return;
  sandModel.setUrbanZonePosture(zone.zoneId, posture);
  syncUrbanJungleZonesToNativeOpenXr(true);

  const plan = currentReq.plan || (currentReq.plan = { sync_matrix: [], control_graphics: [] });
  plan.sync_matrix = Array.isArray(plan.sync_matrix) ? plan.sync_matrix : [];
  plan.control_graphics = Array.isArray(plan.control_graphics) ? plan.control_graphics : [];

  const gfxTagPrefix = `MCOO:${zone.zoneId}`;
  plan.control_graphics = plan.control_graphics.filter(g => !String(g.graphic_id || '').startsWith(gfxTagPrefix));

  const myFaction = typeof getPlayerFaction === 'function' ? getPlayerFaction() : 0;
  const units = currentReq.scenario.units || [];
  const t = currentReq.scenario.terrain;
  const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
  const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);
  let actionSummary = `👁️ S2 Monitoring ${zone.name}.`;

  if (posture === 'BYPASS') {
    // Route friendly ground maneuver tasks around the urban jungle perimeter & plot MCOO Bypass Graphic
    let rerouted = 0;
    const bypassDist = Math.max(450, zone.radiusM * 1.32);
    for (let i = 0; i < plan.sync_matrix.length; i++) {
      const tk = plan.sync_matrix[i];
      const u = units.find(x => x.unit_id === tk.assigned_unit_id && x.faction === myFaction);
      if (!u || (u.operating_alt_or_depth_m || 0) > 20 || (u.salvo_size || 0) > 0) continue;
      const tx = Number(tk.target_x_m || 0), ty = Number(tk.target_y_m || 0);
      if (tx <= 0 && ty <= 0) continue;
      const dx = tx - u.pos_x_m, dy = ty - u.pos_y_m;
      const segLen = Math.hypot(dx, dy);
      if (segLen < 100) continue;
      const tProj = Math.max(0, Math.min(1, ((zone.cx - u.pos_x_m) * dx + (zone.cy - u.pos_y_m) * dy) / (segLen * segLen)));
      const nearX = u.pos_x_m + dx * tProj;
      const nearY = u.pos_y_m + dy * tProj;
      if (Math.hypot(nearX - zone.cx, nearY - zone.cy) <= zone.radiusM * 1.12) {
        const nx = -dy / segLen, ny = dx / segLen;
        let wpX = zone.cx + nx * bypassDist, wpY = zone.cy + ny * bypassDist;
        const sA = sandModel.sampleMultiResDemAtWorld(Math.max(10, Math.min(spanW - 10, wpX)), Math.max(10, Math.min(spanH - 10, wpY)));
        if (sA.elev <= 1.1 || sA.mob <= 0.36) {
          wpX = zone.cx - nx * bypassDist;
          wpY = zone.cy - ny * bypassDist;
        }
        wpX = Math.max(20, Math.min(spanW - 20, wpX));
        wpY = Math.max(20, Math.min(spanH - 20, wpY));
        tk.waypoints_xy_m = [[Math.round(wpX), Math.round(wpY)]];
        rerouted++;
      }
    }
    plan.control_graphics.push({
      graphic_id: `${gfxTagPrefix}_byp`,
      graphic_kind: 'BOUNDARY',
      label: `BYPASS ${zone.name.slice(0, 14).toUpperCase()}`,
      faction: myFaction,
      points_xy_m: (zone.polyWxWy || []).slice(0, 5).map(([x, y]) => [Math.round(x), Math.round(y)]),
    });
    actionSummary = `🚫 Battle Plan updated: Marked "${zone.name}" as BYPASS (${rerouted} armor/maneuver corridor(s) deflected around urban ambush zone)!`;
  } else if (posture === 'ISOLATE') {
    plan.control_graphics.push({
      graphic_id: `${gfxTagPrefix}_iso`,
      graphic_kind: 'ENGAGEMENT_AREA',
      label: `CORDON ${zone.name.slice(0, 13).toUpperCase()}`,
      faction: myFaction,
      points_xy_m: [[Math.round(zone.cx), Math.round(zone.cy)]],
    });
    actionSummary = `🔒 Battle Plan updated: Established perimeter ISOLATE / CORDON control measure around "${zone.name}"!`;
  } else if (posture === 'CLEAR') {
    const infCands = units
      .filter(u => u.faction === myFaction && (u.operating_alt_or_depth_m || 0) <= 10 && (u.salvo_size || 0) === 0)
      .sort((a, b) => Math.hypot(a.pos_x_m - zone.cx, a.pos_y_m - zone.cy) - Math.hypot(b.pos_x_m - zone.cx, b.pos_y_m - zone.cy));
    const lead = infCands[0];
    if (lead) {
      if (liveGameStatus === 1 && typeof submitLiveOrder === 'function') {
        await submitLiveOrder({
          order_kind: 'UNIT_TASK',
          unit_id: lead.unit_id,
          task_kind: 1,
          target_x_m: Math.round(zone.cx),
          target_y_m: Math.round(zone.cy),
        });
      } else {
        const ex = plan.sync_matrix.find(t0 => t0.assigned_unit_id === lead.unit_id);
        if (ex) {
          ex.kind = 1;
          ex.target_x_m = Math.round(zone.cx);
          ex.target_y_m = Math.round(zone.cy);
        } else {
          plan.sync_matrix.push({
            task_id: `uz_clr_${lead.unit_id}`,
            assigned_unit_id: lead.unit_id,
            kind: 1,
            earliest_start_sec: 0,
            expected_duration_sec: 2400,
            c2_delay_sec: 15,
            target_x_m: Math.round(zone.cx),
            target_y_m: Math.round(zone.cy),
            waypoints_xy_m: [],
            depends_on_task_ids: [],
          });
        }
      }
      actionSummary = `🪖 Tasked ${lead.callsign} to CLEAR & SEIZE Dense Urban Jungle "${zone.name}"!`;
    }
  } else if (posture === 'LEVEL') {
    const artyCands = units
      .filter(u => u.faction === myFaction && (u.salvo_size || 0) > 0)
      .sort((a, b) => Math.hypot(a.pos_x_m - zone.cx, a.pos_y_m - zone.cy) - Math.hypot(b.pos_x_m - zone.cx, b.pos_y_m - zone.cy));
    const bty = artyCands[0];
    if (bty) {
      if (liveGameStatus === 1 && typeof submitLiveOrder === 'function') {
        await submitLiveOrder({
          order_kind: 'UNIT_TASK',
          unit_id: bty.unit_id,
          task_kind: 11, // Level Urban Sector (HE Demo)
          target_x_m: Math.round(zone.cx),
          target_y_m: Math.round(zone.cy),
        });
      } else {
        const ex = plan.sync_matrix.find(t0 => t0.assigned_unit_id === bty.unit_id);
        if (ex) {
          ex.kind = 11;
          ex.target_x_m = Math.round(zone.cx);
          ex.target_y_m = Math.round(zone.cy);
        } else {
          plan.sync_matrix.push({
            task_id: `uz_lvl_${bty.unit_id}`,
            assigned_unit_id: bty.unit_id,
            kind: 11,
            earliest_start_sec: 0,
            expected_duration_sec: 1200,
            c2_delay_sec: 20,
            target_x_m: Math.round(zone.cx),
            target_y_m: Math.round(zone.cy),
            waypoints_xy_m: [],
            depends_on_task_ids: [],
          });
        }
      }
      actionSummary = `💥 Tasked ${bty.callsign} to LEVEL high-rise vantage & breach corridor through "${zone.name}"!`;
    } else {
      actionSummary = `💥 Marked "${zone.name}" for Urban Demolition / Corridor Breach!`;
    }
  }

  populateS2UrbanZonesDropdownUi();
  renderUrbanZoneInspectionCardUi(zone);
  sandModel.spawnCommandRipple(zone.cx, zone.cy, 0xf97316);
  battleAudio.playUiPing(1020);
  await refreshDrapedMap();
  setBanner(actionSummary);
  setTimeout(() => setBanner(''), 4800);
}

function initS2UrbanIntelligenceOverlayUi() {
  const btnOpen = document.getElementById('btnCopS2UrbanOverlay');
  const setTool = (tool) => {
    s2ActiveMapTool = tool;
    document.querySelectorAll('#stagePane2 [data-s2tool]').forEach(b => {
      b.classList.toggle('active', b.dataset.s2tool === tool);
    });
    syncNativeOpenXrViewFlagsNow(true);
    if (tool === 'erect') {
      setBanner('🏙️ S2 MARK URBAN JUNGLE: Tap/pinch any inland dry-land area on the 2D/3D map to mark a new Dense Urban Jungle sector!');
    } else if (tool === 'demolish') {
      setBanner('🏚️ S2 CLEAR ZONE: Tap/pinch any Urban Jungle sector on the 2D/3D map to mark it cleared/demolished in S2 intel!');
    } else {
      setBanner('');
    }
  };

  btnOpen?.addEventListener('click', () => {
    setStage(2);
    battleAudio.playUiPing(950);
  });
  document.getElementById('tocS2IntelBar')?.addEventListener('click', () => {
    setStage(2);
    battleAudio.playUiPing(950);
  });

  const btnToggleBldgs = document.getElementById('btnCopToggleBuildings');
  const chkBldgs = document.getElementById('chkS2Show3dBuildings');
  const chkStage2Bldgs = document.getElementById('chkBuildings');
  const applyBuildingsToggle = async (nextVis) => {
    sandModel.setBuildingsVisible(nextVis);
    syncBuildingsVisibleToNativeOpenXr(nextVis);
    if (btnToggleBldgs) btnToggleBldgs.classList.toggle('active', nextVis);
    if (chkBldgs) chkBldgs.checked = nextVis;
    if (chkStage2Bldgs) chkStage2Bldgs.checked = nextVis;
    await refreshDrapedMap();
    battleAudio.playUiPing(nextVis ? 940 : 740);
  };
  // Doctrinal MCOO 3D Dense Urban Jungle Zones start ON by default (zero block building clutter, 100% clear satellite streets!)
  sandModel.setBuildingsVisible(true);
  syncBuildingsVisibleToNativeOpenXr(true);
  if (btnToggleBldgs) btnToggleBldgs.classList.add('active');
  if (chkBldgs) chkBldgs.checked = true;
  if (chkStage2Bldgs) chkStage2Bldgs.checked = true;

  document.getElementById('selS2UrbanZone')?.addEventListener('change', (e) => {
    const zid = e.target.value;
    if (!zid) return;
    const z = (sandModel.urbanJungleZones || []).find(x => x.zoneId === zid);
    if (z) {
      renderUrbanZoneInspectionCardUi(z);
      const pTbl = sandModel.worldToTable(z.cx, z.cy);
      controls.target.set(pTbl.x, pTbl.y, pTbl.z);
      controls.update();
      sandModel.spawnCommandRipple(z.cx, z.cy, z.tier === 1 ? 0xf97316 : 0xf59e0b);
    }
  });

  document.querySelectorAll('#s2UrbanPostureRow [data-uzposture]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const posture = btn.dataset.uzposture || 'MONITOR';
      const zones = sandModel.urbanJungleZones || [];
      const z = zones.find(x => x.zoneId === selectedS2UrbanZoneId) || zones[0];
      if (!z) {
        setBanner('🏙️ No Dense Urban Jungle sector in current AO — use [🏙️+ Mark Zone] to delineate one!');
        setTimeout(() => setBanner(''), 3200);
        return;
      }
      await applyUrbanZoneBattlePlanPosture(z, posture);
    });
  });

  btnToggleBldgs?.addEventListener('click', () => {
    applyBuildingsToggle(!sandModel.showBuildings);
  });
  chkBldgs?.addEventListener('change', (e) => {
    applyBuildingsToggle(!!e.target.checked);
  });
  const btnArtyShadow = document.getElementById('btnCopToggleArtyShadow');
  const chkArtyShadow = document.getElementById('chkS2ShowShadowCones');
  const applyArtyShadowToggle = (nextVis) => {
    sandModel.setS2ShadowConesVisible(nextVis);
    if (btnArtyShadow) btnArtyShadow.classList.toggle('active', nextVis);
    if (chkArtyShadow) chkArtyShadow.checked = nextVis;
    battleAudio.playUiPing(nextVis ? 930 : 735);
  };
  chkArtyShadow?.addEventListener('change', (e) => {
    applyArtyShadowToggle(!!e.target.checked);
  });
  btnArtyShadow?.addEventListener('click', () => {
    applyArtyShadowToggle(!sandModel.showS2ShadowCones);
  });

  // Wire Enemy Area of Operations (`enemy_ao`, default) vs. All Zones (`all`, incl. Friendly Home Base / Green Zone) Scope Selector
  const btnAoScope = document.getElementById('btnCopToggleAoScope');
  const syncAoScopeUi = () => {
    const isAll = infraAoScope === 'all';
    if (btnAoScope) {
      btnAoScope.classList.toggle('active', isAll);
      btnAoScope.textContent = isAll ? '🌐 All Zones' : '🎯 Enemy AO';
      btnAoScope.style.borderColor = isAll ? 'rgba(52,211,153,0.72)' : 'rgba(248,113,113,0.68)';
      btnAoScope.style.color = isAll ? '#a7f3d0' : '#fecaca';
    }
    document.querySelectorAll('#s2AoScopeRow [data-aoscope]').forEach(b => {
      b.classList.toggle('active', b.dataset.aoscope === infraAoScope);
    });
  };
  const applyAoScope = async (nextScope) => {
    infraAoScope = nextScope === 'all' ? 'all' : 'enemy_ao';
    syncAoScopeUi();
    sandModel.setInfraAoScope(infraAoScope, typeof getPlayerFaction === 'function' ? getPlayerFaction() : 0);
    populateS2UrbanZonesDropdownUi();
    populateS2UtilityDropdownUi();
    syncUrbanJungleZonesToNativeOpenXr(true);
    if (currentReq?.scenario) {
      syncInfrastructure3dToNativeOpenXr(currentReq.scenario);
    }
    await refreshDrapedMap();
    battleAudio.playUiPing(infraAoScope === 'all' ? 960 : 840);
    setBanner(
      infraAoScope === 'all'
        ? '🌐 Showing ALL Urban Jungles, 3D Bridges & Utilities (including Friendly Home Base / Green Zone).'
        : '🎯 Showing Urban Jungles, 3D Bridges & Utilities in Enemy / Contested Area of Operations only (Friendly Home Base hidden).'
    );
    setTimeout(() => setBanner(''), 3600);
  };
  syncAoScopeUi();
  sandModel.setInfraAoScope(infraAoScope, typeof getPlayerFaction === 'function' ? getPlayerFaction() : 0);
  btnAoScope?.addEventListener('click', () => {
    applyAoScope(infraAoScope === 'enemy_ao' ? 'all' : 'enemy_ao');
  });
  document.querySelectorAll('#s2AoScopeRow [data-aoscope]').forEach(btn => {
    btn.addEventListener('click', () => applyAoScope(btn.dataset.aoscope || 'enemy_ao'));
  });

  // Wire OSM Roads, Railways, Bridges & Critical National Infrastructure (CNI) Overlay Controls (ON by default!)
  const btnToggleInfra = document.getElementById('btnCopToggleInfra');
  const applyInfraState = async () => {
    sandModel.setInfraVisible(showInfraOverlay, infraLayerFlags);
    if (btnToggleInfra) btnToggleInfra.classList.toggle('active', showInfraOverlay);
    if (currentReq?.scenario) {
      syncInfrastructure3dToNativeOpenXr(currentReq.scenario);
    }
    openXrLastViewportKey = '';
    await refreshDrapedMap();
  };
  if (btnToggleInfra) btnToggleInfra.classList.add('active');
  sandModel.setInfraVisible(true, infraLayerFlags);
  btnToggleInfra?.addEventListener('click', async () => {
    showInfraOverlay = !showInfraOverlay;
    battleAudio.playUiPing(showInfraOverlay ? 960 : 750);
    await applyInfraState();
  });
  const bindInfraChk = (id, flagKey) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.checked = true;
    el.addEventListener('change', async () => {
      infraLayerFlags[flagKey] = !!el.checked;
      if (el.checked && !showInfraOverlay) showInfraOverlay = true;
      await applyInfraState();
    });
  };
  bindInfraChk('chkInfraRoads', 'roads');
  bindInfraChk('chkInfraRail', 'rail');
  bindInfraChk('chkInfraBridges', 'bridges');
  bindInfraChk('chkInfraPowerFuel', 'powerFuel');
  bindInfraChk('chkInfraWaterAirPort', 'waterAirPort');

  document.getElementById('selS2InspectUtility')?.addEventListener('change', (e) => {
    const uid = e.target.value;
    if (!uid || !currentReq?.scenario?.geo_bounds) return;
    const u = (infrastructureDataset?.utilities || []).find(x => x.id === uid);
    if (!u) return;
    const gb = currentReq.scenario.geo_bounds;
    const t = currentReq.scenario.terrain;
    const spanW = Math.max(1, (t.width - 1) * t.cell_size_meters);
    const spanH = Math.max(1, (t.height - 1) * t.cell_size_meters);
    const uwx = ((u.lon - gb.min_lon_deg) / (gb.max_lon_deg - gb.min_lon_deg)) * spanW;
    const uwy = ((u.lat - gb.min_lat_deg) / (gb.max_lat_deg - gb.min_lat_deg)) * spanH;
    inspectNearestUtilityAtWorld(uwx, uwy, true);
  });
  populateS2UtilityDropdownUi();

  document.querySelectorAll('#stagePane2 [data-s2tool]').forEach(btn => {
    btn.addEventListener('click', () => setTool(btn.dataset.s2tool || 'none'));
  });

  document.getElementById('btnResetS2Overlay')?.addEventListener('click', async () => {
    await mutateS2UrbanOverlayOnServer({ action: 'reset_all', building: {} });
    setBanner('🛰️ S2 Urban GEOINT Overlay reset to baseline skyline.');
    setTimeout(() => setBanner(''), 3000);
  });

  renderS2CustomEntriesListUi();
  refreshS2UrbanBdaCountersUi();
  bindProprietaryTheaterPackUi();

  // Periodically stream multi-resolution viewport tiles & DEM sub-grids when zooming on Meta Quest 3 Sand Table
  setInterval(() => {
    pollAndStreamOpenXrContinuousZoomWindow();
  }, 240);
}

function updateProprietaryPackUiStatus() {
  const chip = document.getElementById('s2ActiveTheaterPackChip');
  const clearBtn = document.getElementById('btnClearProprietaryBasemap');
  const attrEl = document.getElementById('gisLegalAttribution');
  const hasCustomImg = !!window.ORDINAL_PROPRIETARY_BASEMAP_IMAGE;
  if (chip) {
    if (activeProprietaryTheaterPack) {
      chip.textContent = `📦 ${String(activeProprietaryTheaterPack.theater_id || 'Custom Pack').slice(0, 18)}`;
      chip.style.color = '#fde047';
    } else if (hasCustomImg) {
      chip.textContent = '🖼️ Custom Orthophoto';
      chip.style.color = '#7dd3fc';
    } else {
      chip.textContent = 'Built-In GIS';
      chip.style.color = '#c4b5fd';
    }
  }
  if (clearBtn) {
    clearBtn.style.display = (activeProprietaryTheaterPack || hasCustomImg) ? 'block' : 'none';
  }
  if (attrEl) {
    attrEl.textContent =
      activeProprietaryTheaterPack?.basemap?.attribution ||
      (hasCustomImg
        ? 'PROPRIETARY GEOREFERENCED RASTER MAP SHEET · Custom S2 Overlay Active'
        : DEFAULT_GIS_ATTRIBUTION);
  }
}

function resetProprietaryTheaterOverridesState() {
  activeProprietaryTheaterPack = null;
  window.ORDINAL_PROPRIETARY_BASEMAP_IMAGE = null;
  window.ORDINAL_PROPRIETARY_BASEMAP_BOUNDS = null;
  window.ORDINAL_SAT_TILE_URL = '';
  window.ORDINAL_TOPO_TILE_URL = '';
  if (baselineInfrastructureDataset && Array.isArray(baselineInfrastructureDataset.utilities)) {
    infrastructureDataset = JSON.parse(JSON.stringify(baselineInfrastructureDataset));
    sandModel.setInfrastructureDataset(infrastructureDataset);
  }
  sandModel.setS2CustomBuildings(s2UrbanOverlayState.custom_entries || []);
  updateProprietaryPackUiStatus();
}

function loadHtmlImageFromUrl(srcUrl) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('Failed to decode map image'));
    im.src = srcUrl;
  });
}

function synthesizeTerrainGridFromPack(packTerrain, gb) {
  const latMidRad = (((gb.min_lat_deg + gb.max_lat_deg) * 0.5) * Math.PI) / 180;
  const spanEwM = (gb.max_lon_deg - gb.min_lon_deg) * 111320 * Math.max(0.15, Math.cos(latMidRad));
  const spanNsM = (gb.max_lat_deg - gb.min_lat_deg) * 110574;
  const w = Math.max(16, Math.min(256, Number(packTerrain?.width || 64)));
  const h = Math.max(16, Math.min(256, Number(packTerrain?.height || 64)));
  const cellSizeM =
    Number(packTerrain?.cell_size_meters) > 1
      ? Number(packTerrain.cell_size_meters)
      : Math.max(10, Math.round((Math.max(spanEwM, spanNsM) / Math.max(1, Math.max(w, h) - 1)) * 100) / 100);

  if (
    Array.isArray(packTerrain?.elevation_m) &&
    packTerrain.elevation_m.length === w * h
  ) {
    const mob =
      Array.isArray(packTerrain.mobility_factor) && packTerrain.mobility_factor.length === w * h
        ? packTerrain.mobility_factor.map(v => Number(v))
        : packTerrain.elevation_m.map(ev => (Number(ev) <= 0.4 ? 0.06 : 0.86));
    return {
      width: w,
      height: h,
      cell_size_meters: cellSizeM,
      elevation_m: packTerrain.elevation_m.map(v => Number(v)),
      mobility_factor: mob,
    };
  }

  // Synthesize metric DEM from declarative `base_elevation_m`, `spot_elevations`, and `water_boxes`
  const baseElev = Number(packTerrain?.base_elevation_m ?? 14.0);
  const spots = Array.isArray(packTerrain?.spot_elevations) ? packTerrain.spot_elevations : [];
  const waters = Array.isArray(packTerrain?.water_boxes) ? packTerrain.water_boxes : [];
  const elevation_m = new Array(w * h);
  const mobility_factor = new Array(w * h);

  for (let gy = 0; gy < h; gy++) {
    const lat = gb.min_lat_deg + (gy / Math.max(1, h - 1)) * (gb.max_lat_deg - gb.min_lat_deg);
    for (let gx = 0; gx < w; gx++) {
      const lon = gb.min_lon_deg + (gx / Math.max(1, w - 1)) * (gb.max_lon_deg - gb.min_lon_deg);
      const idx = gy * w + gx;
      const inWater = waters.some(
        wb => lat >= wb.min_lat && lat <= wb.max_lat && lon >= wb.min_lon && lon <= wb.max_lon
      );
      if (inWater) {
        elevation_m[idx] = 0.0;
        mobility_factor[idx] = 0.06;
        continue;
      }
      let ev = baseElev;
      let mob = 0.88;
      for (let s = 0; s < spots.length; s++) {
        const sp = spots[s];
        const dxM = (lon - sp.lon) * 111320 * Math.cos(latMidRad);
        const dyM = (lat - sp.lat) * 110574;
        const distM = Math.hypot(dxM, dyM);
        const radM = Math.max(50, Number(sp.radius_m || 1000));
        if (distM < radM * 1.65) {
          const wgt = Math.exp(-(distM * distM) / (2 * (radM * 0.55) * (radM * 0.55)));
          ev += (Number(sp.peak_elevation_m || baseElev) - baseElev) * wgt;
          if (typeof sp.mobility === 'number') {
            mob = mob * (1 - wgt) + sp.mobility * wgt;
          }
        }
      }
      elevation_m[idx] = Math.round(Math.max(0.8, ev) * 100) / 100;
      mobility_factor[idx] = Math.round(Math.max(0.18, Math.min(1.0, mob)) * 1000) / 1000;
    }
  }
  return { width: w, height: h, cell_size_meters: cellSizeM, elevation_m, mobility_factor };
}

function snapCoordToNearestDryLand(terrain, wx, wy) {
  const w = terrain.width;
  const h = terrain.height;
  const cs = terrain.cell_size_meters;
  const spanW = Math.max(1, (w - 1) * cs);
  const spanH = Math.max(1, (h - 1) * cs);
  const gx0 = Math.max(1, Math.min(w - 2, Math.round((wx / spanW) * (w - 1))));
  const gy0 = Math.max(1, Math.min(h - 2, Math.round((wy / spanH) * (h - 1))));
  if ((terrain.elevation_m[gy0 * w + gx0] ?? 1) > 0.5) {
    return [Math.max(80, Math.min(spanW - 80, wx)), Math.max(80, Math.min(spanH - 80, wy))];
  }
  for (let r = 1; r < Math.max(w, h); r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const gx = gx0 + dx;
        const gy = gy0 + dy;
        if (gx < 1 || gx >= w - 1 || gy < 1 || gy >= h - 1) continue;
        if ((terrain.elevation_m[gy * w + gx] ?? 0) > 0.5) {
          return [(gx / (w - 1)) * spanW, (gy / (h - 1)) * spanH];
        }
      }
    }
  }
  return [spanW * 0.5, spanH * 0.5];
}

async function applyUploadedTheaterPack(pack) {
  if (!pack || !pack.geo_bounds || !currentReq?.scenario) {
    throw new Error('Invalid .theater.json: missing `geo_bounds`.');
  }
  const gb = {
    min_lat_deg: Number(pack.geo_bounds.min_lat_deg),
    max_lat_deg: Number(pack.geo_bounds.max_lat_deg),
    min_lon_deg: Number(pack.geo_bounds.min_lon_deg),
    max_lon_deg: Number(pack.geo_bounds.max_lon_deg),
    map_tile_zoom: Number(pack.geo_bounds.map_tile_zoom || 14),
  };
  if (
    !Number.isFinite(gb.min_lat_deg) ||
    gb.max_lat_deg <= gb.min_lat_deg ||
    gb.max_lon_deg <= gb.min_lon_deg
  ) {
    throw new Error('Invalid `geo_bounds` in .theater.json (min must be < max).');
  }

  activeProprietaryTheaterPack = pack;
  window.ORDINAL_PROPRIETARY_BASEMAP_IMAGE = null;
  window.ORDINAL_PROPRIETARY_BASEMAP_BOUNDS = gb;
  window.ORDINAL_SAT_TILE_URL = pack.basemap?.sat_tile_url_template || '';
  window.ORDINAL_TOPO_TILE_URL = pack.basemap?.topo_tile_url_template || '';

  if (pack.basemap?.image_data_url) {
    window.ORDINAL_PROPRIETARY_BASEMAP_IMAGE = await loadHtmlImageFromUrl(pack.basemap.image_data_url);
  } else if (pack.basemap?.mode === 'procedural_relief') {
    mapStyle = 'relief';
    document.querySelectorAll('.cop-quick-pill[data-qmap]').forEach(b => {
      b.classList.toggle('active', b.dataset.qmap === 'relief');
    });
  }

  const newTerrain = synthesizeTerrainGridFromPack(pack.terrain || {}, gb);
  const oldT = currentReq.scenario.terrain;
  const oldSpanW = Math.max(1, (oldT.width - 1) * oldT.cell_size_meters);
  const oldSpanH = Math.max(1, (oldT.height - 1) * oldT.cell_size_meters);
  const newSpanW = Math.max(1, (newTerrain.width - 1) * newTerrain.cell_size_meters);
  const newSpanH = Math.max(1, (newTerrain.height - 1) * newTerrain.cell_size_meters);

  // Merge or replace infrastructure (Roads, Railways, 3D Bridges, 8-Category 3D Utilities)
  const inf = pack.infrastructure || {};
  const appendMode = inf.merge_mode === 'append';
  const baseInf = appendMode ? baselineInfrastructureDataset : { roads: [], railways: [], bridges: [], utilities: [] };
  infrastructureDataset = {
    roads: [...(baseInf.roads || []), ...(Array.isArray(inf.roads) ? inf.roads : [])],
    railways: [...(baseInf.railways || []), ...(Array.isArray(inf.railways) ? inf.railways : [])],
    bridges: [...(baseInf.bridges || []), ...(Array.isArray(inf.bridges) ? inf.bridges : [])],
    utilities: [...(baseInf.utilities || []), ...(Array.isArray(inf.utilities) ? inf.utilities : [])],
  };
  sandModel.setInfrastructureDataset(infrastructureDataset);

  // Apply dynamic 3D buildings & explicit S2 Dense Urban Jungle Zones
  const bldgs = Array.isArray(pack.urban_details?.buildings)
    ? pack.urban_details.buildings.map((b, idx) => ({
        building_id: String(b.building_id || `pack_b_${idx}`),
        lat: Number(b.lat),
        lon: Number(b.lon),
        w_m: Math.max(6, Number(b.w_m || 24)),
        d_m: Math.max(6, Number(b.d_m || 24)),
        h_m: Math.max(4, Number(b.h_m || 14)),
        yaw_deg: Number(b.yaw_deg || 0),
        construction_class: Number(b.construction_class ?? 0),
        intel_status: 0,
        intel_label: String(b.intel_label || ''),
        intel_updated_iso: pack.generated_at_iso || '',
      }))
    : [];

  const packZones = Array.isArray(pack.urban_details?.urban_zones) ? pack.urban_details.urban_zones : [];
  const synthZoneEntries = packZones.map((uz, idx) => {
    const zid = String(uz.id || `uzone_pack_${idx}`);
    if (uz.posture && uz.posture !== 'MONITOR') {
      sandModel.setUrbanZonePosture(zid, uz.posture);
    }
    const cClass = uz.category === 'industrial' ? 2 : (uz.category === 'high_rise' ? 0 : 1);
    return {
      building_id: zid,
      lat: Number(uz.lat),
      lon: Number(uz.lon),
      w_m: Math.max(160, Number(uz.radius_m || 500) * 2),
      d_m: Math.max(160, Number(uz.radius_m || 500) * 2),
      h_m: Math.max(8, Number(uz.avg_height_m || 26)),
      yaw_deg: 0,
      construction_class: cClass,
      intel_status: 1,
      intel_label: String(uz.label || `Urban Sector ${idx + 1}`),
      intel_updated_iso: pack.generated_at_iso || '',
    };
  });
  sandModel.setS2CustomBuildings([...(s2UrbanOverlayState.custom_entries || []), ...synthZoneEntries]);

  // Proportionally adapt active scenario units, objectives & control measures onto dry land of the new theater
  const nextReq = JSON.parse(JSON.stringify(currentReq));
  nextReq.scenario.scenario_id = String(pack.theater_id || 'custom_theater_pack');
  nextReq.scenario.title = String(pack.title || nextReq.scenario.title);
  nextReq.scenario.geo_bounds = gb;
  nextReq.scenario.terrain = newTerrain;
  nextReq.scenario.dynamic_buildings = bldgs;

  const [objX, objY] = snapCoordToNearestDryLand(
    newTerrain,
    (nextReq.scenario.objective_x_m / oldSpanW) * newSpanW,
    (nextReq.scenario.objective_y_m / oldSpanH) * newSpanH
  );
  nextReq.scenario.objective_x_m = objX;
  nextReq.scenario.objective_y_m = objY;

  for (const u of nextReq.scenario.units || []) {
    const sx = (u.pos_x_m / oldSpanW) * newSpanW;
    const sy = (u.pos_y_m / oldSpanH) * newSpanH;
    const isNavalOrAir = u.domain === 2 || u.domain === 3;
    if (isNavalOrAir) {
      u.pos_x_m = Math.max(50, Math.min(newSpanW - 50, sx));
      u.pos_y_m = Math.max(50, Math.min(newSpanH - 50, sy));
    } else {
      const [dx, dy] = snapCoordToNearestDryLand(newTerrain, sx, sy);
      u.pos_x_m = dx;
      u.pos_y_m = dy;
    }
  }
  for (const tsk of nextReq.plan?.sync_matrix || []) {
    const [tx, ty] = snapCoordToNearestDryLand(
      newTerrain,
      (tsk.target_x_m / oldSpanW) * newSpanW,
      (tsk.target_y_m / oldSpanH) * newSpanH
    );
    tsk.target_x_m = tx;
    tsk.target_y_m = ty;
  }
  for (const g of nextReq.plan?.control_graphics || []) {
    if (Array.isArray(g.points_m)) {
      g.points_m = g.points_m.map(pt => [
        (pt[0] / oldSpanW) * newSpanW,
        (pt[1] / oldSpanH) * newSpanH,
      ]);
    }
  }

  // Show All Zones automatically if the custom theater has custom utilities/urban zones across both banks
  infraAoScope = 'all';
  syncInfraAoScopeButtonsUi();
  updateProprietaryPackUiStatus();

  nextReq.__keepProprietaryTheaterPack = true;
  await loadNewScenario(nextReq);
  syncInfrastructure3dToNativeOpenXr(nextReq.scenario);
  syncUrbanJungleZonesToNativeOpenXr(true);
}

function exportActiveTheaterPackJson() {
  if (!currentReq?.scenario) return;
  const sc = currentReq.scenario;
  const gb = sc.geo_bounds || {
    min_lat_deg: 1.22,
    max_lat_deg: 2.12,
    min_lon_deg: 103.20,
    max_lon_deg: 104.18,
    map_tile_zoom: 12,
  };
  const inBox = (lat, lon) =>
    lat >= gb.min_lat_deg - 0.02 &&
    lat <= gb.max_lat_deg + 0.02 &&
    lon >= gb.min_lon_deg - 0.02 &&
    lon <= gb.max_lon_deg + 0.02;

  const visZones = typeof sandModel.getVisibleUrbanJungleZones === 'function'
    ? sandModel.getVisibleUrbanJungleZones()
    : [];
  const dryBldgs = sandModel.resolveActiveUrbanBuildings(sc) || [];

  const pack = {
    format_version: 'ordinal.theater.v1',
    theater_id: String(sc.scenario_id || 'exported-theater').replace(/[^a-z0-9_-]/gi, '-').toLowerCase(),
    title: sc.title || 'Exported Ordinal Theater Pack',
    classification_banner: activeProprietaryTheaterPack?.classification_banner || 'UNCLASSIFIED // EXPORTED THEATER PACK',
    generated_at_iso: new Date().toISOString(),
    geo_bounds: gb,
    basemap: {
      mode: window.ORDINAL_PROPRIETARY_BASEMAP_IMAGE
        ? 'image_data_url'
        : (window.ORDINAL_SAT_TILE_URL ? 'tile_url_template' : (mapStyle === 'relief' ? 'procedural_relief' : 'live_default')),
      image_data_url: activeProprietaryTheaterPack?.basemap?.image_data_url || '',
      sat_tile_url_template: window.ORDINAL_SAT_TILE_URL || '',
      topo_tile_url_template: window.ORDINAL_TOPO_TILE_URL || '',
      attribution: document.getElementById('gisLegalAttribution')?.textContent || DEFAULT_GIS_ATTRIBUTION,
    },
    terrain: sc.terrain,
    infrastructure: {
      merge_mode: 'replace',
      roads: (infrastructureDataset.roads || []).filter(r => Array.isArray(r.pts) && r.pts.some(p => inBox(p[0], p[1]))),
      railways: (infrastructureDataset.railways || []).filter(r => Array.isArray(r.pts) && r.pts.some(p => inBox(p[0], p[1]))),
      bridges: (infrastructureDataset.bridges || []).filter(b => inBox(b.lat, b.lon)),
      utilities: (infrastructureDataset.utilities || []).filter(u => inBox(u.lat, u.lon)),
    },
    urban_details: {
      urban_zones: visZones.map(z => ({
        id: z.zoneId,
        label: z.name,
        category: z.tier === 1 ? 'high_rise' : (z.tier === 3 ? 'industrial' : 'urban_jungle'),
        lat: Number(z.lat?.toFixed(6) || 0),
        lon: Number(z.lon?.toFixed(6) || 0),
        radius_m: Math.round(z.radiusM || 450),
        avg_height_m: Math.round(z.canopyHm || 24),
        max_height_m: Math.round(z.maxHm || 42),
        posture: z.posture || 'MONITOR',
      })),
      buildings: dryBldgs.slice(0, 2000),
    },
  };
  downloadBlob(`${pack.theater_id}.theater.json`, 'application/json', JSON.stringify(pack, null, 2));
}

function bindProprietaryTheaterPackUi() {
  const packInput = document.getElementById('inpTheaterPackFile');
  const imgInput = document.getElementById('inpProprietaryMapImgFile');

  document.getElementById('btnUploadTheaterPack')?.addEventListener('click', () => {
    if (packInput) {
      packInput.value = '';
      packInput.click();
    }
  });

  packInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      await applyUploadedTheaterPack(parsed);
      setBanner(`🗺️ Loaded Theater GIS Pack "${parsed.title || parsed.theater_id}" (${(parsed.infrastructure?.bridges || []).length} bridges, ${(parsed.infrastructure?.utilities || []).length} utilities).`);
      setTimeout(() => setBanner(''), 4800);
    } catch (err) {
      setBanner(`⚠️ Theater Pack Import Failed: ${err.message || err}`);
      setTimeout(() => setBanner(''), 5000);
    }
  });

  document.getElementById('btnUploadProprietaryMapImg')?.addEventListener('click', () => {
    if (imgInput) {
      imgInput.value = '';
      imgInput.click();
    }
  });

  imgInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file || !currentReq?.scenario) return;
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result || ''));
        fr.onerror = () => reject(new Error('Failed to read image file'));
        fr.readAsDataURL(file);
      });
      window.ORDINAL_PROPRIETARY_BASEMAP_IMAGE = await loadHtmlImageFromUrl(dataUrl);
      window.ORDINAL_PROPRIETARY_BASEMAP_BOUNDS = currentReq.scenario.geo_bounds || null;
      if (mapStyle === 'relief') {
        mapStyle = 'sat';
        document.querySelectorAll('.cop-quick-pill[data-qmap]').forEach(b => {
          b.classList.toggle('active', b.dataset.qmap === 'sat');
        });
      }
      updateProprietaryPackUiStatus();
      await refreshMapCanvas();
      setBanner(`🖼️ Draped proprietary map sheet "${file.name}" across 2D & 3D Sand Table.`);
      setTimeout(() => setBanner(''), 4200);
    } catch (err) {
      setBanner(`⚠️ Map Image Load Failed: ${err.message || err}`);
      setTimeout(() => setBanner(''), 4500);
    }
  });

  document.getElementById('btnExportTheaterPack')?.addEventListener('click', () => {
    exportActiveTheaterPackJson();
    setBanner('📤 Exported active theater DEM, bridges, utilities & S2 urban zones as `.theater.json`.');
    setTimeout(() => setBanner(''), 3600);
  });

  document.getElementById('btnDownloadTheaterTemplate')?.addEventListener('click', async () => {
    try {
      const resp = await fetch('/schema/proprietary_theater_template.json');
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const txt = await resp.text();
      downloadBlob('proprietary_theater_template.json', 'application/json', txt);
      setBanner('📄 Downloaded `proprietary_theater_template.json` — edit bounds, DEM, bridges, utilities & basemap, then upload via 📥 Upload .theater.json.');
      setTimeout(() => setBanner(''), 4800);
    } catch (err) {
      setBanner(`⚠️ Template download error: ${err.message || err}`);
      setTimeout(() => setBanner(''), 4000);
    }
  });

  document.getElementById('btnClearProprietaryBasemap')?.addEventListener('click', async () => {
    resetProprietaryTheaterOverridesState();
    await refreshMapCanvas();
    if (currentReq?.scenario) {
      syncInfrastructure3dToNativeOpenXr(currentReq.scenario);
      syncUrbanJungleZonesToNativeOpenXr(true);
    }
    setBanner('↺ Reverted custom map/theater overrides back to baseline GIS.');
    setTimeout(() => setBanner(''), 3400);
  });
}

initApp();
