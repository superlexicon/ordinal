#!/usr/bin/env bash
set -euo pipefail

# Builds, aligns, signs, and optionally installs the standalone Meta Quest 3 Native OpenXR Hybrid Spatial APK
# (`com.ordinal.cardinal` — Ordinal v0.1.0-alpha) directly from the open-source `ordinal` repository using:
# - `web/` (Open-Source Ordinal Web UI, packaged into `assets/web_ui.zip`)
# - `data/map_tiles/` (Offline satellite & military topo base tiles, packaged into `assets/map_tiles.zip`)
# - `bin/android-arm64/libcardinal_quest.so` & `libcardinal_lite.so` (Prebuilt hardened Cardinal engine binaries)
# - `jni/ordinal_openxr.cpp` (Open-Source Native C++ OpenXR + XR_FB_passthrough + GLES 3.2 Stereoscopic Sand Table)

APK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ORDINAL_ROOT="$(cd "$APK_DIR/.." && pwd)"

ANDROID_BIN_DIR="$ORDINAL_ROOT/bin/android-arm64"
if [ "${1:-}" = "--full" ]; then
  ANDROID_BIN_DIR="$ORDINAL_ROOT/../cardinal/dist/full-binaries/android-arm64"
  echo "Using PRIVATE FULL DEFENSE ARM64 engine binaries from $ANDROID_BIN_DIR"
else
  echo "Using PUBLIC COMMUNITY SANDBOX ARM64 engine binaries from $ANDROID_BIN_DIR"
fi

ANDROID_SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
BUILD_TOOLS="$(ls -d "$ANDROID_SDK/build-tools/"* | sort -V | tail -n 1)"
PLATFORM_JAR="$(ls -d "$ANDROID_SDK/platforms/android-"* | sort -V | tail -n 1)/android.jar"
NDK_DIR="$(ls -d "$ANDROID_SDK/ndk/"* | sort -V | tail -n 1)"
PREBUILT_DIR="$(ls -d "$NDK_DIR/toolchains/llvm/prebuilt/"* | head -n 1)"
ADB_BIN="${ADB_BIN:-$(command -v adb || echo /opt/homebrew/bin/adb)}"

OUT_DIR="$APK_DIR/build"
rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR/classes" "$OUT_DIR/dex" "$OUT_DIR/stage/lib/arm64-v8a" "$OUT_DIR/stage/assets"

echo "1. Packaging open-source Ordinal Web UI into assets/web_ui.zip..."
(
  cd "$ORDINAL_ROOT/web"
  zip -qr "$OUT_DIR/stage/assets/web_ui.zip" . -x ".*" "*/.*"
)

if [ -d "$ORDINAL_ROOT/data/map_tiles" ]; then
  echo "2. Packaging offline Satellite & Topo map tiles into assets/map_tiles.zip..."
  (
    cd "$ORDINAL_ROOT/data/map_tiles"
    zip -qr "$OUT_DIR/stage/assets/map_tiles.zip" sat topo
  )
fi

echo "3. Compiling Native C++ OpenXR + XR_FB_passthrough + GLES 3.2 Compositor (libordinal_openxr.so)..."
"$PREBUILT_DIR/bin/aarch64-linux-android31-clang++" \
  -shared -fPIC -O2 -std=c++17 -static-libstdc++ \
  -I"$APK_DIR/third_party/openxr/prefab/modules/headers/include" \
  "$APK_DIR/jni/ordinal_openxr.cpp" \
  -L"$APK_DIR/third_party/openxr/prefab/modules/openxr_loader/libs/android.arm64-v8a" \
  -lopenxr_loader -lEGL -lGLESv3 -landroid -ljnigraphics -llog \
  -o "$OUT_DIR/stage/lib/arm64-v8a/libordinal_openxr.so"

cp "$APK_DIR/third_party/openxr/prefab/modules/openxr_loader/libs/android.arm64-v8a/libopenxr_loader.so" \
   "$OUT_DIR/stage/lib/arm64-v8a/libopenxr_loader.so"

echo "4. Linking AndroidManifest.xml with aapt2..."
"$BUILD_TOOLS/aapt2" link \
  -o "$OUT_DIR/unaligned.apk" \
  -I "$PLATFORM_JAR" \
  --manifest "$APK_DIR/AndroidManifest.xml" \
  --java "$OUT_DIR/gen"

echo "5. Compiling Quest 3 Native OpenXR Java Activity, VirtualDisplay Presentation, Engine Service & JNI Bridge..."
javac -source 1.8 -target 1.8 \
  -bootclasspath "$PLATFORM_JAR" \
  -classpath "$PLATFORM_JAR" \
  -d "$OUT_DIR/classes" \
  "$APK_DIR/src/com/ordinal/cardinal/CardinalNative.java" \
  "$APK_DIR/src/com/ordinal/cardinal/CardinalEngineService.java" \
  "$APK_DIR/src/com/ordinal/cardinal/OrdinalOpenXrNative.java" \
  "$APK_DIR/src/com/ordinal/cardinal/MainActivity.java"

echo "6. Converting bytecode to classes.dex with d8..."
CLASS_FILES=()
while IFS= read -r -d '' f; do CLASS_FILES+=("$f"); done < <(find "$OUT_DIR/classes" -name "*.class" -print0)
"$BUILD_TOOLS/d8" --lib "$PLATFORM_JAR" --min-api 31 --output "$OUT_DIR/dex" "${CLASS_FILES[@]}"
cp "$OUT_DIR/dex/classes.dex" "$OUT_DIR/stage/classes.dex"

echo "7. Bundling prebuilt ARM64 Cardinal engine binaries ($ANDROID_BIN_DIR)..."
cp "$ANDROID_BIN_DIR/libcardinal_quest.so" "$OUT_DIR/stage/lib/arm64-v8a/libcardinal_quest.so"
cp "$ANDROID_BIN_DIR/libcardinal_lite.so" "$OUT_DIR/stage/lib/arm64-v8a/libcardinal_lite.so"

"$PREBUILT_DIR/bin/llvm-strip" --strip-unneeded "$OUT_DIR/stage/lib/arm64-v8a/libordinal_openxr.so" || true

cp "$OUT_DIR/unaligned.apk" "$OUT_DIR/packaged.apk"
(
  cd "$OUT_DIR/stage"
  zip -qr "$OUT_DIR/packaged.apk" classes.dex assets
  # Store native .so uncompressed (-0) for Android 14 / Horizon OS page-aligned mmap loading
  zip -q0r "$OUT_DIR/packaged.apk" lib
)

echo "8. Aligning & signing Ordinal_Cardinal_v0.1.0-alpha_Quest3.apk..."
"$BUILD_TOOLS/zipalign" -f -p 4 "$OUT_DIR/packaged.apk" "$OUT_DIR/aligned.apk"

KEYSTORE="$APK_DIR/quest3_debug.keystore"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair \
    -keystore "$KEYSTORE" \
    -storepass android \
    -keypass android \
    -alias androiddebugkey \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -dname "CN=Ordinal Quest 3,O=Ordinal,C=SG" >/dev/null 2>&1
fi

FINAL_APK="$APK_DIR/Ordinal_Cardinal_v0.1.0-alpha_Quest3.apk"
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-pass pass:android \
  --key-pass pass:android \
  --out "$FINAL_APK" \
  "$OUT_DIR/aligned.apk"

rm -rf "$OUT_DIR"
ls -lh "$FINAL_APK"

if [ -x "$ADB_BIN" ] && "$ADB_BIN" get-state >/dev/null 2>&1; then
  echo "9. Installing Native OpenXR APK onto USB-connected Meta Quest 3..."
  "$ADB_BIN" install -r -g "$FINAL_APK"
  echo "APK successfully installed on Meta Quest 3!"
else
  echo "9. Signed Ordinal_Cardinal_v0.1.0-alpha_Quest3.apk staged & ready (plug in Quest 3 USB and run ./install_usb.sh)."
fi
