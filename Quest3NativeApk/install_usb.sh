#!/usr/bin/env bash
set -euo pipefail

APK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APK_PATH="$APK_DIR/Ordinal_Cardinal_v0.1.0-alpha_Quest3.apk"
ADB_BIN="${ADB_BIN:-$(command -v adb || echo /opt/homebrew/bin/adb)}"

if [ ! -f "$APK_PATH" ]; then
  echo "APK not found at $APK_PATH — building first..."
  bash "$APK_DIR/build_and_install_quest3_apk.sh"
  exit 0
fi

"$ADB_BIN" install -r -g "$APK_PATH"
"$ADB_BIN" shell am force-stop com.ordinal.cardinal
sleep 1
"$ADB_BIN" shell am start -n com.ordinal.cardinal/.MainActivity
echo "Launched com.ordinal.cardinal on Meta Quest 3."
