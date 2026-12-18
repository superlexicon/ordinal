# Ordinal (`v0.1.0-alpha`) — Open-Source Spatial Battle Planner, 3D Sand Table & Meta Quest 3 Command UI

**Ordinal** is an open-source (**Apache-2.0**) spatial war-gaming, battle planning, and commander training front-end for **Desktop Browsers** and **Meta Quest 3 (Native OpenXR Mixed Reality + Stereoscopic 3D Sand Table)**, bundled with prebuilt native runtime binaries of the closed-source **Cardinal** stochastic Monte Carlo simulation engine for zero-setup local deployment.

## 5 Operational Modes
1. **Single Player** — Command Blue or Red forces against multi-COA doctrinal AI commanders with live H-Hour execution, MIL-STD-2525D symbology, LACE logistics tracking, and voice/viseme HQ briefings.
2. **Multi Player** — Multi-echelon coalition chain-of-command (`CHOD`, `Division`, `Brigade`, `Company`) with spatial 3D Sand-Table teammate presence, laser callouts, and tactical pings.
3. **Battle Planner** — Terrain-aware MGRS & model-assisted formation siting, Dense Urban Jungle Zone postures (`S2`, `Bypass`, `Isolate`, `Clear`, `Level`), and multi-COA Synchronization Matrix authoring.
4. **Monte Carlo Simulator** — High-throughput GPU/CPU parallel stochastic rollouts (`P10`–`P50`–`P90` attrition/supply envelopes, adversarial Red-Team COA sweeps, and failure attribution).
5. **Command & Tactics Trainer** — Structured commander training modules and MAPEX COA evaluation with graded After-Action Reviews (AAR).

## Repository Structure

```text
ordinal/
├── web/                      # Open-source Web UI (HTML5, MIL-STD-2525D SVG, Three.js 3D Sand Table, WebXR)
├── Quest3NativeApk/          # Open-source Meta Quest 3 Native C++ OpenXR + GLES 3.2 Compositor & APK builder
├── Assets/ & Packages/       # Open-source Unity 6 C# SDK & Mixed Reality Sand-Table client scripts
├── schema/                   # OpenAPI 3.1 contract + `ordinal.theater.v1` JSON Schema & proprietary map template
├── scripts/                  # `fetch_theater_pack.py` worldwide GIS/DEM/OSM downloader & TLS helper
├── website/                  # Product & roadmap landing page
├── bin/                      # Prebuilt Cardinal Community Sandbox binaries (16 generic units, 100-rollout CPU demo)
│   ├── macos-arm64/          # `cardinal-engine` & `libcardinal_lite.dylib`
│   └── android-arm64/        # `libcardinal_quest.so` & `libcardinal_lite.so` (Snapdragon XR2 Gen 2 ARM64)
└── run_local.sh              # 1-command zero-setup local desktop launcher (`--full` uses private Pro binary if present)
```

## Quick Start (Local Desktop Deployment)

No Rust toolchain or engine compilation is required. Simply launch the bundled local engine serving `./web`:

```bash
./run_local.sh
```

Then open **http://localhost:8080** in Chrome, Edge, or Safari:
- Edit any file in `web/` (`index.html`, `app.js`, `sandtable3d.js`, `symbology.js`) and refresh the browser — changes load live from disk immediately.
- Interactive OpenAPI documentation is served at **http://localhost:8080/docs** (matching `schema/openapi.json`).

## Downloading New Maps & Importing Proprietary Map / Terrain Packs

Ordinal uses the standardized **`ordinal.theater.v1`** Theater GIS Pack format ([schema/theater_pack.schema.json](schema/theater_pack.schema.json)) so you can either pull new real-world regions or upload classified/proprietary maps on air-gapped systems **without recompiling the Cardinal engine**:

1. **Download or Update Any Real-World Region (`scripts/fetch_theater_pack.py`):**
   Downloads a `64×64` (or `128×128`) SRTM elevation DEM, OpenStreetMap 3D buildings, bridges, expressways/railways, and all 8 Critical National Infrastructure utility categories into a portable `.theater.json` pack:
   ```bash
   python3 scripts/fetch_theater_pack.py \
     --id kuantan-coastal-ao \
     --title "Kuantan Port & Airbase Coastal Sector" \
     --bbox 3.74,103.22,3.92,103.40 \
     --out data/theaters/kuantan-coastal-ao.theater.json
   ```
   *(User-downloaded & proprietary packs under `data/theaters/` are git-ignored by default.)*

2. **Upload Proprietary Maps & Custom Terrain Details in the UI (`🛰️ S2 Intel` Tab):**
   - **📄 Map Template:** Start from [schema/proprietary_theater_template.json](schema/proprietary_theater_template.json) (also downloadable in one click inside the **🛰️ S2 Intel** panel). Supports full `elevation_m` matrices **or** simple declarative `spot_elevations` + `water_boxes`, custom `bridges`, `utilities`, `urban_zones`, `buildings`, and custom `sat_tile_url_template` / `image_data_url` basemaps.
   - **📥 Upload `.theater.json`:** Loads your downloaded or proprietary pack directly onto the 2D view and 3D Sand Table (including Meta Quest 3 Native OpenXR).
   - **🖼️ Drape Map Image:** Drapes any local georeferenced `.png` / `.jpg` / `.webp` drone orthophoto or scanned military map sheet directly over the active terrain while preserving MGRS grids, roads, urban contours, and FM 1-02.2 tactical graphics.
   - **📤 Export Active Pack:** Saves the active theater (including live S2-delineated Dense Urban Jungle postures) as a shareable `.theater.json` file.

## Building & Installing the Meta Quest 3 Native OpenXR APK

Requires Android SDK (`platforms/android-34`, `build-tools`, `ndk`) with `ANDROID_HOME` set (defaults to `~/Library/Android/sdk` on macOS):

```bash
./Quest3NativeApk/build_and_install_quest3_apk.sh
```

This packages your local `web/` UI (`assets/web_ui.zip`), offline base map tiles (`assets/map_tiles.zip`), the open-source C++ OpenXR + `XR_FB_passthrough` stereoscopic 3D Sand-Table compositor (`jni/ordinal_openxr.cpp`), and the prebuilt ARM64 `bin/android-arm64/libcardinal_quest.so` engine into a self-contained offline APK (`Ordinal_Cardinal_v0.1.0-alpha_Quest3.apk`) and installs it over `adb` if a Quest 3 is connected.

Key 3D Sand-Table spatial features on Meta Quest 3:
- **3-Mode Room Backdrop (`🖥️ TOC Wall` → `🏛️ War Room` → `🏠 Open Room`):** Default `🖥️ TOC Wall` keeps desk passthrough active while placing an opaque JOC Situation Wall behind the 3D table to hide computer monitors/clutter; `🏛️ War Room` switches to a full 360° virtual Joint Operations Center for screencasts; `🏠 Open Room` clears the center FOV for co-located team wargames.
- **AO Scope Filter (`🎯 Enemy AO` ⇄ `🌐 All Zones`):** Defaults to rendering Dense Urban Jungle Zones, 3D Bridges, and 3D Critical Utilities strictly in the enemy/contested area of operations, with 1-tap expansion to friendly green-zone infrastructure.

## License, OSINT Provenance & Non-Affiliation Disclaimer

- **Non-Affiliation & Academic OSINT Provenance:** All built-in scenarios, unit designations, doctrinal concepts, mathematical combat models, and macro-level OpenStreetMap infrastructure pins are hypothetical academic operations-research benchmarks synthesized **100% from publicly published literature and open datasets** — see **[SOURCES_AND_DISCLAIMER.md](SOURCES_AND_DISCLAIMER.md)** for the full bibliography. Ordinal has **no affiliation with or endorsement by** MINDEF, SAF, MAF, US DoD, NATO, or any government agency, and contains **zero classified or non-public data**.
- **Source Code (`web/`, `Quest3NativeApk/`, `Assets/`, `Packages/.../Runtime/`, `website/`, `schema/`):** Licensed under the **Apache License, Version 2.0** ([LICENSE](LICENSE)).
- **Prebuilt Cardinal Simulation Binaries (`bin/`, `Packages/.../Plugins/`):** Proprietary redistributable runtime binaries — see [NOTICE](NOTICE).
- **Geospatial Data:** Road/rail/utility/building vectors © **OpenStreetMap contributors** (**ODbL 1.0**); elevation DEMs from **NASA SRTM / USGS** (Public Domain); live online basemap streaming powered by **Esri / Maxar / Earthstar Geographics** (cached tiles in `data/map_tiles/` are git-ignored and never redistributed; custom tile servers can be configured via `window.ORDINAL_SAT_TILE_URL` / `window.ORDINAL_TOPO_TILE_URL`).
