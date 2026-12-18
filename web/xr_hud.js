// Meta Quest 3 & WebXR 180° Spatial 3D Sand-Table War-Game Rig (`immersive-ar` Passthrough & `immersive-vr` War Room):
// Full feature & layout parity with the 2D Wide-Screen Command Post:
// 1. LEFT WING SCREEN (-52° Left): Friendly Units [1–9], Task-Force Groups (All / G1–G3), Quick Abilities, Playbooks, New Battle & Back to 2D View.
// 2. CENTER 3D SAND TABLE + UNIFIED FRONT-LIP H-HOUR & MAP BAR (0° Front): Start/Pause, Tempo, Reset, H-Hour + Deadline, Sat/Topo/Relief, Rings, 3D LOS, Labels, Zoom -/+/Fit, Fog, and [🖥️ 2D View].
// 3. NARROW VERTICAL ISSUE ORDERS PANEL (+33° Right-Center, immediately left of Right Screen): Arm/Cancel Order + all 10 Command Verbs (Move, SBF, Dig, Smoke, Recce, Drone, Arty, Supply, Rest, QRF).
// 4. RIGHT WING SCREEN (+56° Right): Live Telemetry, [🖥️ Back to 2D View], Interactive Ground-Intel Executive Decision Feed (countdown timers, laser hover map highlights, clickable options & greyed-out expired outcomes), Order Journal & AAR.

import * as THREE from 'three';

export class QuestMixedRealityRig {
  constructor(sandModel, callbacks) {
    this.sandModel = sandModel;
    this.cb = callbacks;
    this.currentSession = null;
    this.pendingAfterExitCb = null;
    this.tableScale = 1.0;
    this.xrOrderArmed = false;
    this.grabbingController = null;
    this.grabOffset = new THREE.Vector3();
    this.squeezingControllers = new Set();
    this.twoHandStartDist = 0;
    this.twoHandStartScale = 1.0;
    this.twoHandStartMid = new THREE.Vector3();
    this.twoHandStartPos = new THREE.Vector3();
    this.lastRedrawMs = 0;
    this.lastHoverCheckMs = 0;
    this.activeHoverKey = '';
    this.displayedUnitIndices = [];
    this.rightDynamicHitboxes = [];

    this.hudGroup = new THREE.Group();
    this.hudGroup.visible = false;
    this.sandModel.tableGroup.add(this.hudGroup);

    // 1. LEFT WING SPATIAL MONITOR (-52° Left Wall: Units [1-9], G1-G3, Abilities, Playbooks & Session Controls)
    this.leftCanvas = document.createElement('canvas');
    this.leftCanvas.width = 1080;
    this.leftCanvas.height = 760;
    this.leftCtx = this.leftCanvas.getContext('2d');
    this.leftTex = new THREE.CanvasTexture(this.leftCanvas);
    this.leftTex.colorSpace = THREE.SRGBColorSpace;

    this.leftWingMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.06, 0.76),
      new THREE.MeshBasicMaterial({ map: this.leftTex, transparent: true, side: THREE.DoubleSide })
    );
    this.leftWingMesh.position.set(-1.12, 0.50, -0.28);
    this.leftWingMesh.rotation.set(-0.04, 0.88, 0);
    this.hudGroup.add(this.leftWingMesh);

    // 2. NARROW VERTICAL ISSUE ORDERS PANEL (+33° Right-Center, docked immediately to the left of the Right Wing Screen!)
    this.orderRailCanvas = document.createElement('canvas');
    this.orderRailCanvas.width = 300;
    this.orderRailCanvas.height = 760;
    this.orderRailCtx = this.orderRailCanvas.getContext('2d');
    this.orderRailTex = new THREE.CanvasTexture(this.orderRailCanvas);
    this.orderRailTex.colorSpace = THREE.SRGBColorSpace;

    this.orderRailMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 0.76),
      new THREE.MeshBasicMaterial({ map: this.orderRailTex, transparent: true, side: THREE.DoubleSide })
    );
    this.orderRailMesh.position.set(0.72, 0.50, -0.58);
    this.orderRailMesh.rotation.set(-0.04, -0.56, 0);
    this.hudGroup.add(this.orderRailMesh);

    // 3. RIGHT WING SPATIAL MONITOR (+56° Right Wall: Telemetry, Executive Decision Feed, Order Journal & AAR)
    this.rightCanvas = document.createElement('canvas');
    this.rightCanvas.width = 1080;
    this.rightCanvas.height = 760;
    this.rightCtx = this.rightCanvas.getContext('2d');
    this.rightTex = new THREE.CanvasTexture(this.rightCanvas);
    this.rightTex.colorSpace = THREE.SRGBColorSpace;

    this.rightWingMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.06, 0.76),
      new THREE.MeshBasicMaterial({ map: this.rightTex, transparent: true, side: THREE.DoubleSide })
    );
    this.rightWingMesh.position.set(1.24, 0.50, -0.10);
    this.rightWingMesh.rotation.set(-0.04, -0.96, 0);
    this.hudGroup.add(this.rightWingMesh);

    // 4. UNIFIED FRONT-LIP H-HOUR & MAP CONTROLS BAR (0° Front Edge of 3D Sand Table)
    this.dockCanvas = document.createElement('canvas');
    this.dockCanvas.width = 1360;
    this.dockCanvas.height = 148;
    this.dockCtx = this.dockCanvas.getContext('2d');
    this.dockTex = new THREE.CanvasTexture(this.dockCanvas);
    this.dockTex.colorSpace = THREE.SRGBColorSpace;

    this.frontDockMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.24, 0.135),
      new THREE.MeshBasicMaterial({ map: this.dockTex, transparent: true, side: THREE.DoubleSide })
    );
    this.frontDockMesh.position.set(0, 0.055, 0.85);
    this.frontDockMesh.rotation.x = -0.68;
    this.hudGroup.add(this.frontDockMesh);

    // Unified Front-Lip Bottom Bar Hitboxes (H-Hour + Tempo + All Map Controls + Back to 2D View)
    this.dockButtons = [
      { id: 'play', label: '🚀 START', x: 12, y: 22, w: 156, h: 104 },
      { id: 'speed', label: '🎮 MATCH', x: 174, y: 22, w: 124, h: 104 },
      { id: 'reset', label: '⏮', x: 304, y: 22, w: 62, h: 104 },
      // [x: 374..540 reserved for prominent H+00:00 & Deadline live clock readout!]
      { id: 'map', label: '🛰️ SAT', x: 548, y: 22, w: 108, h: 104 },
      { id: 'rings', label: '⭕ RINGS', x: 662, y: 22, w: 98, h: 104 },
      { id: 'los', label: '🎯 LOS', x: 766, y: 22, w: 92, h: 104 },
      { id: 'labels', label: '🏷️ LBL', x: 864, y: 22, w: 92, h: 104 },
      { id: 'zoom_out', label: '🔍－', x: 962, y: 22, w: 60, h: 104 },
      { id: 'zoom_in', label: '🔍＋', x: 1028, y: 22, w: 60, h: 104 },
      { id: 'fit', label: '🧭 FIT', x: 1094, y: 22, w: 76, h: 104 },
      { id: 'fow', label: '🌫️ FOG', x: 1176, y: 22, w: 84, h: 104 },
      { id: 'exit_2d', label: '🖥️ 2D VIEW', x: 1266, y: 22, w: 84, h: 104 },
    ];

    // Narrow Vertical Issue Orders Rail Hitboxes (300 x 760)
    this.orderRailButtons = [
      { id: 'arm_toggle', verb: null, label: '🎯 ISSUE ORDER', key: 'O', y: 92, h: 56 },
      { id: 'verb_attack', verb: 'attack', label: '⚔️ Move / Attack', key: 'Q', y: 162, h: 50 },
      { id: 'verb_cover', verb: 'cover', label: '🎯 Overwatch SBF', key: 'W', y: 218, h: 50 },
      { id: 'verb_defend', verb: 'defend', label: '🛡️ Dig In (+30%)', key: 'E', y: 274, h: 50 },
      { id: 'verb_smoke', verb: 'smoke', label: '💨 Smoke (-72%)', key: 'R', y: 330, h: 50 },
      { id: 'verb_recce', verb: 'recce', label: '🔭 Stealth Recce', key: 'C', y: 386, h: 50 },
      { id: 'verb_drone', verb: 'drone', label: '🛸 Drone Swarm', key: 'T', y: 442, h: 50 },
      { id: 'verb_arty', verb: 'arty', label: '💥 Arty Salvo', key: 'F', y: 498, h: 50 },
      { id: 'verb_resupply', verb: 'resupply', label: '🚚 CSS Supply', key: 'S', y: 554, h: 50 },
      { id: 'act_rest', verb: 'rest', label: '🛑 Rest Stamina', key: 'G', y: 610, h: 50 },
      { id: 'verb_reinforce', verb: 'reinforce', label: '🚁 Call HQ QRF', key: 'H', y: 666, h: 50 },
    ].map(b => ({ ...b, x: 16, w: 268 }));

    // Left Wing Screen Hitboxes (1080 x 760)
    this.leftHeaderButtons = [
      { id: 'new_battle', label: '⚔️ NEW BATTLE', x: 706, y: 12, w: 172, h: 46 },
      { id: 'exit_2d', label: '🖥️ 2D VIEW', x: 886, y: 12, w: 174, h: 46 },
    ];
    this.leftGroupButtons = [
      { id: 'all', label: '🪖 ALL [A]', x: 26, y: 454, w: 160, h: 44 },
      { id: 'tf_1', slot: 1, label: 'G1 TASK FORCE', x: 196, y: 454, w: 170, h: 44 },
      { id: 'tf_2', slot: 2, label: 'G2 TASK FORCE', x: 376, y: 454, w: 170, h: 44 },
      { id: 'tf_3', slot: 3, label: 'G3 TASK FORCE', x: 556, y: 454, w: 170, h: 44 },
      { id: 'ai_toggle', label: '🤖 AI CO-PILOT', x: 736, y: 454, w: 318, h: 44 },
    ];
    this.leftAbilityButtons = [
      { id: 'push', label: '🔥 ALL PUSH', x: 26, y: 512, w: 164, h: 54, col: '#34d399' },
      { id: 'digin', label: '🛡️ DIG IN', x: 200, y: 512, w: 164, h: 54, col: '#38bdf8' },
      { id: 'recce', label: '🔭 RECCE', x: 374, y: 512, w: 164, h: 54, col: '#6ee7b7' },
      { id: 'rest', label: '🛑 REST', x: 548, y: 512, w: 164, h: 54, col: '#93c5fd' },
      { id: 'supply', label: '🚚 SUPPLY', x: 722, y: 512, w: 160, h: 54, col: '#facc15' },
      { id: 'qrf', label: '🚁 HQ QRF', x: 892, y: 512, w: 162, h: 54, col: '#c084fc' },
    ];
    this.leftPlaybookButtons = [
      { id: 'smoke_dash', label: '💨 SMOKE DASH', sub: '-72% enemy fire + breach', x: 26, y: 604, w: 248, h: 74 },
      { id: 'hammer_anvil', label: '🔨 FLANK HOOK', sub: 'Fix front + 1.65× flank', x: 286, y: 604, w: 248, h: 74 },
      { id: 'sky_hook', label: '🚁 SKY DRONES', sub: 'UAV recon + FPV strike', x: 546, y: 604, w: 248, h: 74 },
      { id: 'midnight_ghost', label: '🌙 NIGHT STEALTH', sub: 'NVG + EMCON + C-UAS', x: 806, y: 604, w: 248, h: 74 },
    ];
    this.leftFooterButtons = [
      { id: 'switch_mode', label: '🎮 SWITCH OPERATION MODE', x: 26, y: 692, w: 505, h: 50 },
      { id: 'new_plan', label: '➕ NEW BATTLE PLAN (PLANNER)', x: 549, y: 692, w: 505, h: 50 },
    ];

    this.raycaster = new THREE.Raycaster();
    this.tempMatrix = new THREE.Matrix4();
    this.controllers = [];
    this.setupControllers();
    this.checkAutoXrPrompt();
  }

  checkAutoXrPrompt() {
    const params = new URLSearchParams(window.location.search);
    const autoMode = (params.get('autoxr') || '').toLowerCase();
    if (autoMode !== 'ar' && autoMode !== 'vr') return;
    const modal = document.getElementById('questAutoXrModal');
    const confirmBtn = document.getElementById('btnQuestConfirmXr');
    const cancelBtn = document.getElementById('btnQuestCancelXr');
    if (!modal || !confirmBtn) return;
    modal.style.display = 'block';
    confirmBtn.textContent = autoMode === 'ar'
      ? '🥽 ENTER 180° 3-SCREEN MIXED-REALITY 3D TABLE NOW'
      : '🌌 ENTER 180° 3-SCREEN VR 3D TABLE NOW';
    confirmBtn.onclick = async () => {
      modal.style.display = 'none';
      await this.enterXr(autoMode === 'ar');
    };
    if (cancelBtn) {
      cancelBtn.onclick = () => {
        modal.style.display = 'none';
        this.stripAutoXrUrlParam();
      };
    }
  }

  stripAutoXrUrlParam() {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('autoxr')) {
        url.searchParams.delete('autoxr');
        window.history.replaceState({}, '', url.pathname + (url.search ? url.search : '') + url.hash);
      }
    } catch (_) {}
  }

  async exitXr(afterExitCallback = null) {
    this.stripAutoXrUrlParam();
    const modal = document.getElementById('questAutoXrModal');
    if (modal) modal.style.display = 'none';
    this.pendingAfterExitCb = afterExitCallback || null;
    if (this.currentSession) {
      try {
        await this.currentSession.end();
      } catch (_) {
        this.currentSession = null;
        this.hudGroup.visible = false;
        this.cb.onExitTo2dView?.();
        if (this.pendingAfterExitCb) {
          const fn = this.pendingAfterExitCb;
          this.pendingAfterExitCb = null;
          fn();
        }
      }
    } else {
      this.hudGroup.visible = false;
      this.cb.onExitTo2dView?.();
      if (this.pendingAfterExitCb) {
        const fn = this.pendingAfterExitCb;
        this.pendingAfterExitCb = null;
        fn();
      }
    }
  }

  setupControllers() {
    const renderer = this.sandModel.renderer;
    for (let i = 0; i < 2; i++) {
      const ctrl = renderer.xr.getController(i);
      const beamGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, -2.8),
      ]);
      const beam = new THREE.Line(
        beamGeo,
        new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.88 })
      );
      ctrl.add(beam);

      ctrl.addEventListener('selectstart', () => this.handleControllerSelect(ctrl));
      ctrl.addEventListener('squeezestart', () => {
        this.squeezingControllers.add(ctrl);
        if (this.squeezingControllers.size === 2) {
          const [c0, c1] = Array.from(this.squeezingControllers);
          this.twoHandStartDist = Math.max(0.06, c0.position.distanceTo(c1.position));
          this.twoHandStartScale = this.tableScale;
          this.twoHandStartMid.copy(c0.position).add(c1.position).multiplyScalar(0.5);
          this.twoHandStartPos.copy(this.sandModel.tableGroup.position);
          this.grabbingController = null;
        } else {
          this.grabbingController = ctrl;
          this.grabOffset.copy(this.sandModel.tableGroup.position).sub(ctrl.position);
        }
      });
      ctrl.addEventListener('squeezeend', () => {
        this.squeezingControllers.delete(ctrl);
        if (this.squeezingControllers.size === 1) {
          const remaining = Array.from(this.squeezingControllers)[0];
          this.grabbingController = remaining;
          this.grabOffset.copy(this.sandModel.tableGroup.position).sub(remaining.position);
        } else if (this.squeezingControllers.size === 0) {
          this.grabbingController = null;
        }
      });

      this.sandModel.scene.add(ctrl);
      this.controllers.push(ctrl);
    }
  }

  async enterXr(preferPassthroughAr = true) {
    if (!navigator.xr) {
      if (window.OrdinalQuestBridge && typeof window.OrdinalQuestBridge.openInQuestBrowser === 'function') {
        window.OrdinalQuestBridge.openInQuestBrowser(preferPassthroughAr ? 'ar' : 'vr');
        return;
      }
      alert('WebXR 3D Table Mode requires a WebXR-capable headset browser (such as Meta Quest Browser) over HTTPS or localhost.');
      return;
    }
    if (this.currentSession) {
      await this.exitXr();
      return;
    }

    let mode = preferPassthroughAr ? 'immersive-ar' : 'immersive-vr';
    const arSupported = await navigator.xr.isSessionSupported('immersive-ar').catch(() => false);
    if (mode === 'immersive-ar' && !arSupported) {
      const vrSupported = await navigator.xr.isSessionSupported('immersive-vr').catch(() => false);
      if (!vrSupported) {
        alert('Neither immersive-ar nor immersive-vr is supported on this browser/device.');
        return;
      }
      mode = 'immersive-vr';
    }

    const session = await navigator.xr.requestSession(mode, {
      optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
    });
    this.currentSession = session;

    if (mode === 'immersive-ar') {
      this.sandModel.scene.background = null;
    }
    this.sandModel.tableGroup.position.set(0, 0.76, -0.94);
    this.hudGroup.visible = true;
    this.lastRedrawMs = 0;

    session.addEventListener('end', () => {
      this.currentSession = null;
      this.stripAutoXrUrlParam();
      this.sandModel.setNightVisionMode(this.sandModel.isNightMode);
      this.sandModel.tableGroup.position.set(0, 0, 0);
      this.sandModel.tableGroup.scale.setScalar(1.0);
      this.tableScale = 1.0;
      this.hudGroup.visible = false;
      this.cb.onHoverDecisionHighlight?.(null);
      this.cb.onExitTo2dView?.();
      if (this.pendingAfterExitCb) {
        const fn = this.pendingAfterExitCb;
        this.pendingAfterExitCb = null;
        setTimeout(() => fn(), 60);
      }
    });

    await this.sandModel.renderer.xr.setSession(session);
  }

  uvToCanvasXY(uv, width, height) {
    return {
      cx: uv.x * width,
      cy: (1.0 - uv.y) * height,
    };
  }

  hitBox(cx, cy, boxes) {
    return boxes.find(b => cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h);
  }

  adjustTableScale(factor) {
    this.tableScale = Math.max(0.42, Math.min(2.85, this.tableScale * factor));
    this.sandModel.tableGroup.scale.setScalar(this.tableScale);
  }

  resetTablePose() {
    this.tableScale = 1.0;
    this.sandModel.tableGroup.scale.setScalar(1.0);
    this.sandModel.tableGroup.position.set(0, 0.76, -0.94);
  }

  handleControllerSelect(ctrl) {
    this.tempMatrix.identity().extractRotation(ctrl.matrixWorld);
    this.raycaster.ray.origin.setFromMatrixPosition(ctrl.matrixWorld);
    this.raycaster.ray.direction.set(0, 0, -1).applyMatrix4(this.tempMatrix);

    if (this.hudGroup.visible) {
      // 1. Unified Front-Lip Bottom Bar (H-Hour + Map Controls + Back to 2D View)
      const dockHits = this.raycaster.intersectObject(this.frontDockMesh, false);
      if (dockHits.length && dockHits[0].uv) {
        const { cx, cy } = this.uvToCanvasXY(dockHits[0].uv, 1360, 148);
        const btn = this.hitBox(cx, cy, this.dockButtons);
        if (btn) {
          if (btn.id === 'play') this.cb.onTogglePlay?.();
          else if (btn.id === 'speed') this.cb.onCycleSpeed?.();
          else if (btn.id === 'reset') this.cb.onResetTime?.();
          else if (btn.id === 'map') this.cb.onCycleMapStyle?.();
          else if (btn.id === 'rings') this.cb.onToggleRings?.();
          else if (btn.id === 'los') this.cb.onToggleLos?.();
          else if (btn.id === 'labels') this.cb.onToggleLabels?.();
          else if (btn.id === 'zoom_out') this.adjustTableScale(0.84);
          else if (btn.id === 'zoom_in') this.adjustTableScale(1.19);
          else if (btn.id === 'fit') this.resetTablePose();
          else if (btn.id === 'fow') this.cb.onCycleFow?.();
          else if (btn.id === 'exit_2d') this.exitXr();
          this.lastRedrawMs = 0;
        }
        return;
      }

      // 2. Narrow Vertical Issue Orders Panel (left of Right Wing Screen)
      const railHits = this.raycaster.intersectObject(this.orderRailMesh, false);
      if (railHits.length && railHits[0].uv) {
        const { cx, cy } = this.uvToCanvasXY(railHits[0].uv, 300, 760);
        const ob = this.hitBox(cx, cy, this.orderRailButtons);
        if (ob) {
          if (ob.id === 'arm_toggle') {
            this.xrOrderArmed = !this.xrOrderArmed;
            this.cb.onToggleXrOrderArmed?.(this.xrOrderArmed);
          } else if (ob.id === 'act_rest') {
            this.cb.onRestUnit?.();
          } else if (ob.verb === 'reinforce') {
            this.cb.onCallQrf?.();
          } else if (ob.verb) {
            this.xrOrderArmed = true;
            this.cb.onSelectCommandVerb?.(ob.verb);
          }
          this.lastRedrawMs = 0;
        }
        return;
      }

      // 3. Left Wing Screen (-52° Squads, G1-G3, Abilities, Playbooks & Session Actions)
      const leftHits = this.raycaster.intersectObject(this.leftWingMesh, false);
      if (leftHits.length && leftHits[0].uv) {
        const { cx, cy } = this.uvToCanvasXY(leftHits[0].uv, 1080, 760);
        const hb = this.hitBox(cx, cy, this.leftHeaderButtons);
        if (hb) {
          if (hb.id === 'exit_2d') this.exitXr();
          else if (hb.id === 'new_battle') this.exitXr(() => this.cb.onOpenNewBattle?.());
          return;
        }
        const gb = this.hitBox(cx, cy, this.leftGroupButtons);
        if (gb) {
          if (gb.id === 'all') this.cb.onToggleSelectAllUnits?.();
          else if (gb.slot) this.cb.onClickTaskForceGroup?.(gb.slot);
          else if (gb.id === 'ai_toggle') this.cb.onToggleGamerAssist?.();
          this.lastRedrawMs = 0;
          return;
        }
        const ab = this.hitBox(cx, cy, this.leftAbilityButtons);
        if (ab) {
          if (ab.id === 'push') this.cb.onAllOutPush?.();
          else if (ab.id === 'digin') this.cb.onDigInAll?.();
          else if (ab.id === 'recce') this.cb.onQuickRecce?.();
          else if (ab.id === 'rest') this.cb.onRestUnit?.();
          else if (ab.id === 'supply') this.cb.onQuickSupply?.();
          else if (ab.id === 'qrf') this.cb.onCallQrf?.();
          this.lastRedrawMs = 0;
          return;
        }
        const pb = this.hitBox(cx, cy, this.leftPlaybookButtons);
        if (pb) {
          this.cb.onApplyPlaybook?.(pb.id);
          this.lastRedrawMs = 0;
          return;
        }
        const fb = this.hitBox(cx, cy, this.leftFooterButtons);
        if (fb) {
          if (fb.id === 'switch_mode') this.exitXr(() => this.cb.onOpenModeMenu?.());
          else if (fb.id === 'new_plan') this.exitXr(() => this.cb.onRequestNewBattlePlan?.());
          return;
        }
        // Clickable Friendly ORBAT unit rows (y: 196..442, up to 6 rows x 40px)
        if (cy >= 196 && cy <= 442) {
          const row = Math.floor((cy - 196) / 40);
          const uIdx = this.displayedUnitIndices[row];
          if (typeof uIdx === 'number' && uIdx >= 0) {
            this.cb.onSelectUnitIdx?.(uIdx);
            this.lastRedrawMs = 0;
          }
        }
        return;
      }

      // 4. Right Wing Screen (+56° Executive Decision Feed Options, Back to 2D View & AAR)
      const rightHits = this.raycaster.intersectObject(this.rightWingMesh, false);
      if (rightHits.length && rightHits[0].uv) {
        const { cx, cy } = this.uvToCanvasXY(rightHits[0].uv, 1080, 760);
        const hit = this.hitBox(cx, cy, this.rightDynamicHitboxes);
        if (hit) {
          if (hit.kind === 'exit_2d') {
            this.exitXr();
          } else if (hit.kind === 'new_battle') {
            this.exitXr(() => this.cb.onOpenNewBattle?.());
          } else if (hit.kind === 'replay_3d') {
            this.cb.onOpen3dReplay?.();
          } else if (hit.kind === 'dp_option') {
            this.cb.onResolveDecisionOption?.(hit.dpId, hit.optionId, hit.fragoCmd);
          }
          this.lastRedrawMs = 0;
        }
        return;
      }
    }

    // 5. Center 3D Sand-Table Terrain Raycast (Issues order ONLY when 🎯 ORDER is armed, preventing accidental popups while grabbing/scaling!)
    if (this.sandModel.terrainMesh && this.xrOrderArmed) {
      const hits = this.raycaster.intersectObject(this.sandModel.terrainMesh, false);
      if (hits.length) {
        const localPt = this.sandModel.tableGroup.worldToLocal(hits[0].point.clone());
        const { wx, wy } = this.sandModel.tableToWorld(localPt);
        this.xrOrderArmed = false;
        this.lastRedrawMs = 0;
        this.cb.onSelectOrMoveAtWorld?.(wx, wy);
      }
    }
  }

  updateLaserDecisionHover() {
    if (!this.hudGroup.visible || !this.rightDynamicHitboxes.length) return;
    let matchedSpec = null;
    let matchedKey = '';
    for (const ctrl of this.controllers) {
      this.tempMatrix.identity().extractRotation(ctrl.matrixWorld);
      this.raycaster.ray.origin.setFromMatrixPosition(ctrl.matrixWorld);
      this.raycaster.ray.direction.set(0, 0, -1).applyMatrix4(this.tempMatrix);
      const hits = this.raycaster.intersectObject(this.rightWingMesh, false);
      if (hits.length && hits[0].uv) {
        const { cx, cy } = this.uvToCanvasXY(hits[0].uv, 1080, 760);
        const box = this.hitBox(cx, cy, this.rightDynamicHitboxes);
        if (box && box.hoverSpec) {
          matchedSpec = box.hoverSpec;
          matchedKey = `${box.kind}:${box.dpId || ''}:${box.optionId || ''}`;
          break;
        }
      }
    }
    if (matchedKey !== this.activeHoverKey) {
      this.activeHoverKey = matchedKey;
      this.cb.onHoverDecisionHighlight?.(matchedSpec);
    }
  }

  updateFrame(state) {
    // Sync armed state with 2D UI state so both stay 100% locked together
    if (typeof state?.isOrderCommandArmed === 'boolean') {
      this.xrOrderArmed = state.isOrderCommandArmed;
    }

    if (this.squeezingControllers.size === 2) {
      const [c0, c1] = Array.from(this.squeezingControllers);
      const curDist = Math.max(0.06, c0.position.distanceTo(c1.position));
      const ratio = curDist / Math.max(0.06, this.twoHandStartDist);
      this.tableScale = Math.max(0.42, Math.min(2.85, this.twoHandStartScale * ratio));
      this.sandModel.tableGroup.scale.setScalar(this.tableScale);
      const curMid = c0.position.clone().add(c1.position).multiplyScalar(0.5);
      const deltaMid = curMid.sub(this.twoHandStartMid);
      this.sandModel.tableGroup.position.copy(this.twoHandStartPos).add(deltaMid);
    } else if (this.grabbingController) {
      this.sandModel.tableGroup.position.copy(this.grabbingController.position).add(this.grabOffset);
    }

    // Quest 3 Thumbstick Pan (Left Stick) & Smooth Zoom (Right Stick Y)
    if (this.currentSession?.inputSources) {
      for (const src of this.currentSession.inputSources) {
        const axes = src.gamepad?.axes;
        if (!axes || axes.length < 4) continue;
        const ax = Math.abs(axes[2]) > 0.16 ? axes[2] : 0;
        const ay = Math.abs(axes[3]) > 0.16 ? axes[3] : 0;
        if (src.handedness === 'right') {
          if (ay !== 0) {
            this.tableScale = Math.max(0.42, Math.min(2.85, this.tableScale * (1 - ay * 0.022)));
            this.sandModel.tableGroup.scale.setScalar(this.tableScale);
          }
          if (ax !== 0) {
            this.sandModel.tableGroup.position.x -= ax * 0.018;
          }
        } else {
          this.sandModel.tableGroup.position.x -= ax * 0.018;
          this.sandModel.tableGroup.position.z -= ay * 0.018;
        }
      }
    }
    if (!this.hudGroup.visible || !state?.req) return;

    const nowMs = performance.now();
    if (nowMs - this.lastHoverCheckMs >= 75) {
      this.lastHoverCheckMs = nowMs;
      this.updateLaserDecisionHover();
    }
    if (nowMs - this.lastRedrawMs < 110) return;
    this.lastRedrawMs = nowMs;

    this.drawFrontDock(state);
    this.drawOrderRail(state);
    this.drawLeftWingScreen(state);
    this.drawRightWingScreen(state);
  }

  drawFrontDock({
    clockStr = 'H+00:00',
    deadlineStr = '',
    isPlaying = false,
    playbackSpeed = 1,
    speedModeMatch = false,
    mapStyle = 'sat',
    showEnemyRings = false,
    losActive = false,
    labelsMode = 'auto',
    fowRole = 'blue',
    liveGameStatus = 0,
    liveAar = null,
  }) {
    const ctx = this.dockCtx;
    const W = 1360, H = 148;
    ctx.clearRect(0, 0, W, H);

    ctx.fillStyle = 'rgba(9, 15, 26, 0.94)';
    ctx.strokeStyle = liveGameStatus === 3 ? (liveAar?.verdict === 'VICTORY' ? '#34d399' : '#ef4444') : '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(4, 4, W - 8, H - 8, 16);
    ctx.fill();
    ctx.stroke();

    // Central Unified H-Hour & Consolidation Deadline Readout Box (x: 374..540)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.96)';
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(374, 22, 166, 104, 12);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e0f2fe';
    ctx.font = '900 22px monospace';
    ctx.fillText(clockStr, 457, 62);
    ctx.fillStyle = '#fde047';
    ctx.font = '800 13px monospace';
    ctx.fillText((deadlineStr || '⏳ LIVE CLOCK').slice(0, 18), 457, 98);

    this.dockButtons.forEach(b => {
      let lbl = b.label;
      let active = false;
      if (b.id === 'play') {
        if (liveGameStatus === 3) lbl = liveAar?.verdict === 'VICTORY' ? '🏆 WON' : '💀 LOST';
        else lbl = isPlaying ? '⏸ PAUSE' : ((clockStr === 'H+00:00' || clockStr === 'H+00:00:00') ? '🚀 START' : '▶ RESUME');
        active = isPlaying;
      } else if (b.id === 'speed') {
        lbl = speedModeMatch ? '🎮 MATCH' : (playbackSpeed === 1 ? '⏱️ 1×' : `⏩ ${playbackSpeed}×`);
        active = playbackSpeed > 1 || speedModeMatch;
      } else if (b.id === 'map') {
        const m = (mapStyle || 'sat').toLowerCase();
        lbl = m === 'topo' ? '🗺️ TOPO' : (m === 'relief' ? '⛰️ RELIEF' : '🛰️ SAT');
      } else if (b.id === 'rings') {
        active = !!showEnemyRings;
      } else if (b.id === 'los') {
        active = !!losActive;
      } else if (b.id === 'labels') {
        active = labelsMode !== 'off';
      } else if (b.id === 'fow') {
        lbl = fowRole === 'god' ? '👁️ GOD' : (fowRole === 'red' ? '🟥 RED' : '🌫️ FOG');
      }

      const isExit = b.id === 'exit_2d';
      ctx.fillStyle = isExit
        ? 'rgba(180, 83, 9, 0.62)'
        : (b.id === 'play'
          ? 'rgba(5, 150, 105, 0.55)'
          : (active ? 'rgba(2, 132, 199, 0.45)' : 'rgba(20, 32, 54, 0.95)'));
      ctx.strokeStyle = isExit ? '#facc15' : (b.id === 'play' ? '#34d399' : (active ? '#facc15' : '#38bdf8'));
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 11);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isExit ? '#fef08a' : '#f8fafc';
      ctx.font = '800 14.5px Inter, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(lbl, b.x + b.w * 0.5, b.y + b.h * 0.5);
    });
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    this.dockTex.needsUpdate = true;
  }

  drawOrderRail({ activeCommandVerb = 'attack', selectedUnitBadge = '🟦 Unit [1–9]' }) {
    const ctx = this.orderRailCtx;
    const W = 300, H = 760;
    ctx.clearRect(0, 0, W, H);

    ctx.fillStyle = 'rgba(9, 15, 26, 0.95)';
    ctx.strokeStyle = this.xrOrderArmed ? '#facc15' : '#38bdf8';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.roundRect(4, 4, W - 8, H - 8, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fde047';
    ctx.font = '900 16px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🎯 ISSUE ORDERS', W * 0.5, 34);

    ctx.fillStyle = 'rgba(2, 132, 199, 0.25)';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(16, 48, W - 32, 32, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    ctx.font = '800 13.5px Inter, sans-serif';
    ctx.fillText(String(selectedUnitBadge || '🟦 Unit [1–9]').slice(0, 26), W * 0.5, 69);

    this.orderRailButtons.forEach(b => {
      const isArmBtn = b.id === 'arm_toggle';
      const isVerbActive = this.xrOrderArmed && b.verb && b.verb === activeCommandVerb;
      ctx.fillStyle = isArmBtn
        ? (this.xrOrderArmed ? 'rgba(202, 138, 4, 0.65)' : 'rgba(15, 23, 42, 0.96)')
        : (isVerbActive ? 'rgba(5, 150, 105, 0.55)' : 'rgba(15, 23, 42, 0.94)');
      ctx.strokeStyle = (isArmBtn && this.xrOrderArmed) || isVerbActive
        ? '#facc15'
        : (isArmBtn ? '#facc15' : 'rgba(148, 163, 184, 0.38)');
      ctx.lineWidth = (isArmBtn || isVerbActive) ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 9);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = isArmBtn ? '#fef08a' : '#f8fafc';
      ctx.font = isArmBtn ? '900 15.5px Inter, sans-serif' : '800 14.5px Inter, sans-serif';
      const lbl = isArmBtn ? (this.xrOrderArmed ? '🖐️ CANCEL ORDER' : '🎯 ISSUE ORDER') : b.label;
      ctx.fillText(lbl, b.x + 12, b.y + b.h * 0.5 + 5);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#93c5fd';
      ctx.font = '800 12px monospace';
      ctx.fillText(`[${b.key}]`, b.x + b.w - 10, b.y + b.h * 0.5 + 4);
    });

    ctx.textAlign = 'center';
    ctx.fillStyle = this.xrOrderArmed ? '#fde047' : '#93c5fd';
    ctx.font = '700 12.5px Inter, sans-serif';
    ctx.fillText(
      this.xrOrderArmed ? '🎯 Point at 3D Map & Pull Trigger' : '🖐️ Squeeze to Move/Scale Table',
      W * 0.5,
      740
    );
    ctx.textAlign = 'left';
    this.orderRailTex.needsUpdate = true;
  }

  drawLeftWingScreen({
    req,
    visUnits = [],
    selectedUnitIdx = -1,
    allMyUnitsSelected = false,
    activeTaskForceSlot = 0,
    aiStaffCount = 0,
    deadlineStr = '',
  }) {
    const ctx = this.leftCtx;
    const W = 1080, H = 760;
    ctx.clearRect(0, 0, W, H);

    ctx.fillStyle = 'rgba(10, 17, 30, 0.94)';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(4, 4, W - 8, H - 8, 20);
    ctx.fill();
    ctx.stroke();

    // Header Bar + [⚔️ NEW BATTLE] + [🖥️ 2D VIEW]
    ctx.fillStyle = 'rgba(2, 132, 199, 0.28)';
    ctx.fillRect(8, 8, W - 16, 58);
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '900 19px Inter, sans-serif';
    ctx.fillText('🟦 LEFT SCREEN · SQUADS, MISSION OBJECTIVE & TACTICS', 24, 44);

    this.leftHeaderButtons.forEach(b => {
      const isExit = b.id === 'exit_2d';
      ctx.fillStyle = isExit ? 'rgba(180, 83, 9, 0.62)' : 'rgba(15, 23, 42, 0.94)';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.font = '900 14.5px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.label, b.x + b.w * 0.5, b.y + 29);
    });
    ctx.textAlign = 'left';

    // 1. Mission Objective & Consolidation Deadline Card (y: 76..158)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(24, 76, W - 48, 82, 10);
    ctx.fill();
    ctx.stroke();

    const codename = req.scenario?.storyline?.operation_codename || req.plan?.coa_name || req.scenario?.title || 'MISSION';
    ctx.fillStyle = '#fde047';
    ctx.font = '900 15.5px Inter, sans-serif';
    ctx.fillText(`🎯 ${String(codename).slice(0, 62)}`, 38, 101);
    if (deadlineStr) {
      ctx.fillStyle = '#6ee7b7';
      ctx.font = '800 14.5px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(deadlineStr, W - 40, 101);
      ctx.textAlign = 'left';
    }
    const objTxt = req.scenario?.storyline?.primary_objective || req.scenario?.opord?.mission_statement || req.scenario?.description || '';
    wrapCanvasText(ctx, objTxt, 38, 125, W - 76, 20, '#e2e8f0', 2, '600 14.5px Inter, sans-serif');

    // 2. Friendly Squads [1-9] Roster (y: 196..440)
    const units = req.scenario?.units || [];
    const friendlyIndices = [];
    units.forEach((u, idx) => { if (u.faction === 0) friendlyIndices.push(idx); });
    const rosterIndices = friendlyIndices.length ? friendlyIndices.slice(0, 6) : units.map((_, i) => i).slice(0, 6);

    ctx.fillStyle = '#93c5fd';
    ctx.font = '800 15px Inter, sans-serif';
    ctx.fillText(`🪖 YOUR UNITS [1–${friendlyIndices.length}] — POINT & PULL TRIGGER TO SELECT`, 26, 184);

    this.displayedUnitIndices = [];
    rosterIndices.forEach((uIdx, r) => {
      this.displayedUnitIndices.push(uIdx);
      const u = units[uIdx];
      const info = visUnits[uIdx];
      const hp = info ? info.ratio : 1.0;
      const ry = 196 + r * 40;
      const isSel = allMyUnitsSelected || uIdx === selectedUnitIdx;

      ctx.fillStyle = isSel ? 'rgba(6, 95, 70, 0.45)' : 'rgba(15, 23, 42, 0.92)';
      ctx.strokeStyle = isSel ? '#34d399' : 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = isSel ? 2.2 : 1.5;
      ctx.beginPath();
      ctx.roundRect(26, ry, W - 52, 34, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#e0f2fe';
      ctx.font = '800 15px Inter, sans-serif';
      ctx.fillText(`[${r + 1}] 🟦 ${(u.callsign || u.unit_id).slice(0, 44)}`, 38, ry + 23);

      const fatPct = info?.pose?.fatigue_pct ?? u.initial_fatigue_pct ?? 0;
      const stamRatio = Math.max(0, Math.min(1, 1 - fatPct / 100));
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(670, ry + 8, 210, 10);
      ctx.fillStyle = '#34d399';
      ctx.fillRect(670, ry + 8, 210 * Math.max(0, Math.min(1, hp)), 10);

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(670, ry + 21, 210, 5);
      ctx.fillStyle = stamRatio >= 0.65 ? '#38bdf8' : '#facc15';
      ctx.fillRect(670, ry + 21, 210 * stamRatio, 5);

      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 13px monospace';
      ctx.fillText(`${Math.round(hp * 100)}% ⚡${Math.round(stamRatio * 100)}%`, 892, ry + 22);
    });

    // 3. Task-Force Group Row (All / G1 / G2 / G3 / AI Co-Pilot)
    this.leftGroupButtons.forEach(b => {
      const isOn = (b.id === 'all' && allMyUnitsSelected) ||
        (b.slot && activeTaskForceSlot === b.slot) ||
        (b.id === 'ai_toggle' && aiStaffCount >= 3);
      ctx.fillStyle = isOn ? 'rgba(5, 150, 105, 0.45)' : 'rgba(15, 23, 42, 0.94)';
      ctx.strokeStyle = isOn ? '#34d399' : 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 13.5px Inter, sans-serif';
      ctx.textAlign = 'center';
      const lbl = b.id === 'ai_toggle' ? `🤖 AI STAFF CO-PILOT (${aiStaffCount}/5)` : b.label;
      ctx.fillText(lbl, b.x + b.w * 0.5, b.y + 27);
    });
    ctx.textAlign = 'left';

    // 4. Army-Wide Quick Abilities Row
    this.leftAbilityButtons.forEach(b => {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
      ctx.strokeStyle = b.col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 14.5px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.label, b.x + b.w * 0.5, b.y + 33);
    });
    ctx.textAlign = 'left';

    // 5. Playbooks Row
    ctx.fillStyle = '#fde047';
    ctx.font = '800 14.5px Inter, sans-serif';
    ctx.fillText('🎴 TACTICAL PLAYBOOKS', 26, 592);
    this.leftPlaybookButtons.forEach(b => {
      ctx.fillStyle = 'rgba(20, 32, 54, 0.95)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 15.5px Inter, sans-serif';
      ctx.fillText(b.label, b.x + 12, b.y + 30);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 13px Inter, sans-serif';
      ctx.fillText(b.sub, b.x + 12, b.y + 54);
    });

    // 6. Bottom Mode Switch & Confirmed New Battle Plan Row
    this.leftFooterButtons.forEach(b => {
      ctx.fillStyle = 'rgba(13, 30, 48, 0.95)';
      ctx.strokeStyle = b.id === 'new_plan' ? '#2dd4bf' : '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = b.id === 'new_plan' ? '#99f6e4' : '#e0f2fe';
      ctx.font = '900 14.5px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.label, b.x + b.w * 0.5, b.y + 30);
    });
    ctx.textAlign = 'left';

    this.leftTex.needsUpdate = true;
  }

  drawRightWingScreen({
    req,
    visUnits = [],
    clockStr = 'H+00:00',
    isPlaying = false,
    liveGameStatus = 0,
    liveAar = null,
    decisionFeed = [],
    supplyPct = 100,
    tocLogLines = [],
    orderJournalLines = [],
  }) {
    const ctx = this.rightCtx;
    const W = 1080, H = 760;
    ctx.clearRect(0, 0, W, H);
    this.rightDynamicHitboxes = [];

    const isDone = liveGameStatus === 3 && liveAar;
    const isWin = isDone && liveAar.verdict === 'VICTORY';

    ctx.fillStyle = 'rgba(10, 17, 30, 0.95)';
    ctx.strokeStyle = isDone ? (isWin ? '#34d399' : '#ef4444') : '#facc15';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(4, 4, W - 8, H - 8, 20);
    ctx.fill();
    ctx.stroke();

    // Header Bar + Prominent [🖥️ BACK TO 2D VIEW] Button
    ctx.fillStyle = isDone
      ? (isWin ? 'rgba(16, 185, 129, 0.28)' : 'rgba(220, 38, 38, 0.28)')
      : 'rgba(234, 179, 8, 0.22)';
    ctx.fillRect(8, 8, W - 16, 58);
    ctx.fillStyle = isDone ? (isWin ? '#6ee7b7' : '#fca5a5') : '#fde047';
    ctx.font = '900 19px Inter, sans-serif';
    ctx.fillText(
      isDone
        ? `📋 AFTER-ACTION REVIEW — ${isWin ? '🏆 VICTORY' : '💀 DEFEAT'} · ${Math.round(liveAar.overall_score)}/100 (${liveAar.letter_grade})`
        : '🟧 RIGHT SCREEN · EXECUTIVE DECISIONS & LIVE C2',
      24,
      44
    );

    // Top-right [🖥️ BACK TO 2D VIEW] button
    const exitBox = { kind: 'exit_2d', x: 866, y: 12, w: 194, h: 46 };
    this.rightDynamicHitboxes.push(exitBox);
    ctx.fillStyle = 'rgba(180, 83, 9, 0.66)';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(exitBox.x, exitBox.y, exitBox.w, exitBox.h, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.font = '900 14.5px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🖥️ BACK TO 2D VIEW', exitBox.x + exitBox.w * 0.5, exitBox.y + 29);
    ctx.textAlign = 'left';

    if (isDone) {
      ctx.fillStyle = isWin ? 'rgba(6, 78, 59, 0.35)' : 'rgba(127, 29, 29, 0.35)';
      ctx.strokeStyle = isWin ? '#34d399' : '#f87171';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(26, 78, W - 52, 106, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isWin ? '#fef08a' : '#fecaca';
      ctx.font = '900 23px Inter, sans-serif';
      ctx.fillText(`${isWin ? '🏆 VICTORY' : '💀 DEFEAT'} — ${liveAar.headline || ''}`, 42, 112);
      wrapCanvasText(ctx, liveAar.outcome_summary || '', 42, 140, W - 86, 22, '#f1f5f9', 2, '600 15.5px Inter, sans-serif');

      const aarTiles = [
        ['🟦 FRIENDLY INTACT', `${Math.round(liveAar.friendly_survival_pct)}%`, '#38bdf8'],
        ['💥 ENEMY NEUTRALIZED', `${Math.round(liveAar.enemy_neutralized_pct)}%`, '#f87171'],
        ['⚖️ EXCHANGE RATIO', `${Number(liveAar.force_exchange_ratio || 0).toFixed(1)}:1`, '#facc15'],
        ['⭐ GRADE', `${liveAar.letter_grade} (${Math.round(liveAar.overall_score)})`, isWin ? '#34d399' : '#fb923c'],
      ];
      aarTiles.forEach(([lbl, val, col], idx) => {
        const bx = 26 + idx * 259;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(bx, 198, 245, 76, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.font = '700 13px Inter, sans-serif';
        ctx.fillText(lbl, bx + 14, 222);
        ctx.fillStyle = col;
        ctx.font = '800 24px monospace';
        ctx.fillText(String(val).slice(0, 15), bx + 14, 256);
      });

      ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.beginPath();
      ctx.roundRect(26, 288, W - 52, 200, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '800 16px Inter, sans-serif';
      ctx.fillText('📊 DOCTRINAL PILLAR SCORES', 42, 316);
      (liveAar.principle_scores || []).slice(0, 4).forEach((p, idx) => {
        const py = 348 + idx * 34;
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '700 14.5px Inter, sans-serif';
        ctx.fillText(`${p.principle}`, 42, py);
        ctx.fillStyle = 'rgba(30, 41, 59, 0.95)';
        ctx.fillRect(460, py - 13, 440, 14);
        ctx.fillStyle = p.score >= 75 ? '#34d399' : (p.score >= 50 ? '#facc15' : '#ef4444');
        ctx.fillRect(460, py - 13, Math.max(8, 4.4 * Math.min(100, p.score)), 14);
        ctx.font = '800 14px monospace';
        ctx.fillText(`${Math.round(p.score)} (${p.status})`, 914, py);
      });

      ctx.fillStyle = 'rgba(6, 78, 59, 0.28)';
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
      ctx.beginPath();
      ctx.roundRect(26, 502, W - 52, 130, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#6ee7b7';
      ctx.font = '800 15.5px Inter, sans-serif';
      ctx.fillText('🎓 DIRECTING-STAFF LESSON LEARNED:', 42, 530);
      wrapCanvasText(ctx, liveAar.primary_lesson_learned || '', 42, 558, W - 84, 22, '#ecfdf5', 3, '600 15px Inter, sans-serif');

      const aarBtns = [
        { kind: 'replay_3d', label: '🎬 SCRUB 3D BATTLE REPLAY', x: 26, y: 656, w: 334, h: 72, col: '#facc15' },
        { kind: 'new_battle', label: '⚔️ NEW BATTLE', x: 373, y: 656, w: 334, h: 72, col: '#34d399' },
        { kind: 'exit_2d', label: '🖥️ BACK TO 2D WIDE VIEW', x: 720, y: 656, w: 334, h: 72, col: '#38bdf8' },
      ];
      aarBtns.forEach(b => {
        this.rightDynamicHitboxes.push(b);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.96)';
        ctx.strokeStyle = b.col;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.w, b.h, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 16px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(b.label, b.x + b.w * 0.5, b.y + 42);
      });
      ctx.textAlign = 'left';
      this.rightTex.needsUpdate = true;
      return;
    }

    // 1. Compact 1-Row Live Telemetry Strip (y: 74..144) — Matches .right-hud top KPI card!
    const units = req?.scenario?.units || [];
    let blueCur = 0, blueInit = 0, redCur = 0, redInit = 0, blueStamSum = 0, blueAlive = 0;
    units.forEach((u, idx) => {
      const initS = Math.max(1, u.initial_strength || 100);
      const info = visUnits[idx];
      const curRatio = info ? Math.max(0, Math.min(1, info.ratio)) : 1.0;
      const curS = initS * curRatio;
      if (u.faction === 0) {
        blueInit += initS;
        blueCur += curS;
        if (curS > 1.0) {
          blueAlive++;
          const fat = info?.pose?.fatigue_pct ?? u.initial_fatigue_pct ?? 0;
          blueStamSum += Math.max(0, Math.min(100, 100 - fat));
        }
      } else {
        redInit += initS;
        redCur += curS;
      }
    });
    const bluePct = Math.round((blueCur / Math.max(1, blueInit)) * 100);
    const enemyHitPct = Math.max(0, Math.min(100, Math.round((1 - redCur / Math.max(1, redInit)) * 100)));
    const stamPct = blueAlive > 0 ? Math.round(blueStamSum / blueAlive) : 100;

    const kpis = [
      ['🟦 FORCE', `${bluePct}%`, '#38bdf8'],
      ['💥 ENEMY HIT', `${enemyHitPct}%`, '#f87171'],
      ['🚚 SUPPLY', `${Math.round(supplyPct)}%`, '#34d399'],
      ['⚡ STAMINA', `${stamPct}%`, stamPct >= 65 ? '#38bdf8' : '#facc15'],
    ];
    kpis.forEach(([lbl, val, col], idx) => {
      const bx = 26 + idx * 259;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(bx, 76, 245, 66, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.font = '800 12.5px Inter, sans-serif';
      ctx.fillText(lbl, bx + 14, 98);
      ctx.fillStyle = col;
      ctx.font = '900 22px monospace';
      ctx.fillText(String(val).slice(0, 14), bx + 14, 129);
    });

    // 2. Prominent Ground-Intel EXECUTIVE DECISION FEED (Recent Events & Trigger Actions, y: 154..582)
    ctx.fillStyle = 'rgba(12, 20, 36, 0.95)';
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.52)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(24, 154, W - 48, 430, 12);
    ctx.fill();
    ctx.stroke();

    const feed = Array.isArray(decisionFeed) ? decisionFeed : [];
    const pending = feed.filter(d => d.resolution_state === 'PENDING');
    const history = feed.filter(d => d.resolution_state !== 'PENDING');
    const ordered = [...pending, ...history];

    ctx.fillStyle = '#fef08a';
    ctx.font = '900 16px Inter, sans-serif';
    ctx.fillText('⚡ EXECUTIVE DECISION FEED (RECENT GROUND-INTEL EVENTS & ACTIONS)', 40, 182);

    ctx.textAlign = 'right';
    ctx.fillStyle = pending.length > 0 ? '#fde047' : '#94a3b8';
    ctx.font = '900 13.5px monospace';
    ctx.fillText(
      pending.length > 0 ? `⚡ ${pending.length} ACTION REQUIRED` : (ordered.length ? `${ordered.length} LOGGED` : 'MONITORING NET'),
      W - 40,
      182
    );
    ctx.textAlign = 'left';

    if (!ordered.length) {
      ctx.fillStyle = 'rgba(9, 15, 26, 0.65)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(42, 202, W - 84, 126, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '800 15.5px Inter, sans-serif';
      ctx.fillText('📡 Ground-Intel Net Monitoring (Non-Pausing)', 62, 238);
      wrapCanvasText(
        ctx,
        'When forward recce or frontline units report tactical dilemmas, clickable executive action options appear right here in 3D without pausing battle. Aim laser to highlight on the 3D map, pull trigger to issue order!',
        62,
        268,
        W - 124,
        22,
        '#94a3b8',
        3,
        '600 14px Inter, sans-serif'
      );
    } else {
      let curY = 196;
      for (let i = 0; i < ordered.length && curY < 556; i++) {
        const d = ordered[i];
        const isPend = d.resolution_state === 'PENDING';
        const isRes = d.resolution_state === 'RESOLVED_BY_COMMANDER';
        const opts = Array.isArray(d.options) ? d.options.slice(0, 3) : [];
        const cardH = isPend ? Math.min(205, 102 + opts.length * 42) : 84;
        if (curY + cardH > 576 && i > 0) break;

        const repIdx = units.findIndex(u => u.unit_id === d.reporting_unit_id);
        const cardHoverSpec = {
          unitIndices: repIdx >= 0 ? [repIdx] : [],
          targetWorldXY: (d.target_x_m > 1 || d.target_y_m > 1) ? [d.target_x_m, d.target_y_m] : null,
          label: `⚡ ${d.dp_id}: ${(d.title || '').slice(0, 36)}`,
        };

        ctx.fillStyle = isPend ? 'rgba(24, 34, 58, 0.96)' : 'rgba(15, 23, 42, 0.72)';
        ctx.strokeStyle = isPend ? '#facc15' : (isRes ? '#34d399' : 'rgba(100, 116, 139, 0.45)');
        ctx.lineWidth = isPend ? 2.2 : 1.4;
        ctx.beginPath();
        ctx.roundRect(38, curY, W - 76, cardH, 9);
        ctx.fill();
        ctx.stroke();

        // Card header + countdown timer / resolution status
        ctx.fillStyle = isPend ? '#fde047' : '#94a3b8';
        ctx.font = '800 13.5px Inter, sans-serif';
        ctx.fillText(`📻 ${d.reporting_callsign || 'Forward Element'} · ${(d.title || '').slice(0, 52)}`, 52, curY + 23);

        ctx.textAlign = 'right';
        if (isPend && d.has_expiry) {
          const secs = Math.max(1, Math.ceil(d.remaining_real_sec || 0));
          ctx.fillStyle = secs <= 6 ? '#f87171' : '#fde047';
          ctx.font = '900 14px monospace';
          ctx.fillText(`⏱️ ${secs}s`, W - 52, curY + 23);
          const pct = Math.max(0.03, Math.min(1, (d.progress_pct || 0) / 100));
          ctx.fillStyle = 'rgba(30, 41, 59, 0.95)';
          ctx.fillRect(52, curY + 30, W - 104, 5);
          ctx.fillStyle = secs <= 6 ? '#ef4444' : '#facc15';
          ctx.fillRect(52, curY + 30, (W - 104) * pct, 5);
        } else {
          ctx.fillStyle = isPend ? '#7dd3fc' : (isRes ? '#6ee7b7' : '#94a3b8');
          ctx.font = '800 12.5px monospace';
          const stTxt = isPend
            ? '📌 STANDING'
            : (isRes ? '✅ ORDERED' : (d.resolution_state === 'EXPIRED_SUBORDINATE_INITIATIVE' ? '⏱️ GROUND CO ACTED' : '⏱️ EXPIRED · INACTION'));
          ctx.fillText(stTxt, W - 52, curY + 23);
        }
        ctx.textAlign = 'left';

        wrapCanvasText(
          ctx,
          isPend ? (d.tactical_dilemma || '') : (d.resolution_summary || d.tactical_dilemma || ''),
          52,
          curY + 52,
          W - 104,
          18,
          isPend ? '#e2e8f0' : '#94a3b8',
          2,
          '600 13.5px Inter, sans-serif'
        );

        if (isPend) {
          opts.forEach((opt, oi) => {
            const oy = curY + 78 + oi * 40;
            const optBox = {
              kind: 'dp_option',
              dpId: d.dp_id,
              optionId: opt.option_id,
              fragoCmd: opt.frago_command || '',
              x: 52,
              y: oy,
              w: W - 104,
              h: 35,
              hoverSpec: cardHoverSpec,
            };
            this.rightDynamicHitboxes.push(optBox);

            ctx.fillStyle = 'rgba(2, 132, 199, 0.26)';
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.roundRect(optBox.x, optBox.y, optBox.w, optBox.h, 7);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = '#fef08a';
            ctx.font = '800 13.8px Inter, sans-serif';
            ctx.fillText(`▸ ${String(opt.label || '').slice(0, 78)}`, optBox.x + 12, optBox.y + 22);
          });
        } else {
          this.rightDynamicHitboxes.push({
            kind: 'dp_history_hover',
            dpId: d.dp_id,
            x: 38,
            y: curY,
            w: W - 76,
            h: cardH,
            hoverSpec: cardHoverSpec,
          });
        }

        curY += cardH + 8;
      }
    }

    // 3. Bottom Compact Sequenced Order Journal & Combat Radio Strip (y: 594..744)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.93)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.34)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(24, 594, W - 48, 150, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#7dd3fc';
    ctx.font = '800 14px Inter, sans-serif';
    ctx.fillText(`📻 ORDER JOURNAL & COMBAT RADIO (${clockStr} · ${isPlaying ? '⚔️ LIVE' : '⏸ STAGED'})`, 40, 618);

    ctx.fillStyle = '#fef08a';
    ctx.font = '600 13px monospace';
    const ordLines = orderJournalLines.length
      ? orderJournalLines.slice(0, 2)
      : ['#0 [H+00:00] Select verb on Vertical Issue Orders panel → trigger 3D terrain!'];
    ordLines.forEach((ln, li) => {
      ctx.fillText(`• ${String(ln).slice(0, 88)}`, 40, 644 + li * 22);
    });

    ctx.fillStyle = '#a7f3d0';
    const rLines = tocLogLines.length ? tocLogLines.slice(0, 2) : ['H+00:00 — 3D Sand Table synchronized with 2D Command Post.'];
    rLines.forEach((ln, li) => {
      ctx.fillText(`• ${String(ln).slice(0, 88)}`, 40, 694 + li * 22);
    });

    this.rightTex.needsUpdate = true;
  }
}

function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight, color = '#e2e8f0', maxLines = 3, font = null) {
  if (font) ctx.font = font;
  ctx.fillStyle = color;
  const words = (text || '').split(' ');
  let line = '';
  let cy = y;
  let count = 0;
  for (let n = 0; n < words.length; n++) {
    const test = line + words[n] + ' ';
    if (ctx.measureText(test).width > maxWidth && n > 0) {
      ctx.fillText(line, x, cy);
      count++;
      if (count >= maxLines) return;
      line = words[n] + ' ';
      cy += lineHeight;
    } else {
      line = test;
    }
  }
  if (count < maxLines && line) {
    ctx.fillText(line, x, cy);
  }
}
