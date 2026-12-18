#!/usr/bin/env bash
set -euo pipefail

# Launches Ordinal locally on http://localhost:8080 (and HTTPS WebXR on :8443).
# - Default (`./run_local.sh`): Runs the public bundled Community Sandbox binary (`./bin/macos-arm64/cardinal-engine`).
# - Private Full Engine (`./run_local.sh --full`): Runs the private Full Defense GPU engine from
#   `../cardinal/dist/full-binaries/` (if present on developer workstation) without modifying `./bin/`.

ORDINAL_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OS_NAME="$(uname -s)"
ARCH_NAME="$(uname -m)"

USE_FULL=0
EXTRA_ARGS=()
for arg in "$@"; do
  if [ "$arg" = "--full" ]; then
    USE_FULL=1
  else
    EXTRA_ARGS+=("$arg")
  fi
done

if [ "$OS_NAME" = "Darwin" ] && [ "$ARCH_NAME" = "arm64" ]; then
  PLAT="macos-arm64"
elif [ "$OS_NAME" = "Linux" ] && [ "$ARCH_NAME" = "x86_64" ]; then
  PLAT="linux-x64"
else
  PLAT="macos-arm64"
fi

if [ -n "${ORDINAL_ENGINE_BIN:-}" ]; then
  ENGINE_BIN="$ORDINAL_ENGINE_BIN"
elif [ "$USE_FULL" -eq 1 ]; then
  ENGINE_BIN="$ORDINAL_ROOT/../cardinal/dist/full-binaries/$PLAT/cardinal-engine"
else
  ENGINE_BIN="$ORDINAL_ROOT/bin/$PLAT/cardinal-engine"
fi

if [ ! -x "$ENGINE_BIN" ]; then
  echo "Error: Cardinal engine binary not found at $ENGINE_BIN" >&2
  exit 1
fi

mkdir -p "$ORDINAL_ROOT/data"

cd "$ORDINAL_ROOT"
exec "$ENGINE_BIN" \
  --web-dir "$ORDINAL_ROOT/web" \
  --tiles-dir "$ORDINAL_ROOT/data/map_tiles" \
  --db-path "$ORDINAL_ROOT/data/cardinal_campaigns.db" \
  --bind "${ORDINAL_BIND:-0.0.0.0:8080}" \
  --tls-port "${ORDINAL_TLS_PORT:-8443}" \
  "${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}"
