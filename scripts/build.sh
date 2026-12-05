#!/usr/bin/env bash
# Build Megacars native targets and print one summary. The web build writes
# dist/ for Vite; final desktop installers and APKs live in release/, the
# project's established artifact directory.
#
# Usage: scripts/build.sh [--check] [--install] [web] [desktop] [android] [all]
# Default: every target this host can build. Naming a target makes it required.
# --install builds the host desktop app and, on macOS, replaces
# /Applications/Megacars.app, reopening it only when it was already running.
set -uo pipefail

SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/$(basename "${BASH_SOURCE[0]}")"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT" || exit 1

usage() { awk 'NR==1 && /^#!/ {next} /^#/ {sub(/^# ?/,""); print; next} {exit}' "$SELF"; exit "${1:-0}"; }

CHECK=false INSTALL=false EXPLICIT=0 TARGETS=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    -h|--help) usage 0 ;;
    --check) CHECK=true; shift ;;
    --install) INSTALL=true; shift ;;
    web|desktop|android) TARGETS+=("$1"); EXPLICIT=1; shift ;;
    all) TARGETS=(web desktop android); EXPLICIT=1; shift ;;
    *) echo "error: unknown argument: $1" >&2; usage 1 ;;
  esac
done
if $INSTALL && [[ ${#TARGETS[@]} -eq 0 ]]; then TARGETS=(desktop); EXPLICIT=1; fi
if [[ ${#TARGETS[@]} -eq 0 ]]; then TARGETS=(web desktop android); fi

if $CHECK; then
  echo "Megacars build"
  echo "  targets: ${TARGETS[*]}"
  echo "  install: $INSTALL"
  echo "  outputs: dist/ (web), release/ (desktop installers and Android APK)"
  exit 0
fi

have() { command -v "$1" >/dev/null 2>&1; }
have_target() { local wanted="$1" t; for t in "${TARGETS[@]}"; do [[ "$t" == "$wanted" ]] && return 0; done; return 1; }
was_explicit() { [[ $EXPLICIT -eq 1 ]] && have_target "$1"; }
RESULTS=()
record() { RESULTS+=("$1"); }
skip_or_fail() {
  local target="$1" reason="$2"
  if was_explicit "$target"; then record "$target: FAILED ($reason)"; echo "!! $target: $reason" >&2; return 1; fi
  record "$target: skipped ($reason)"; echo ".. $target: skipped ($reason)"; return 0
}
DEPS_READY=false
ensure_deps() {
  $DEPS_READY && return 0
  have npm || return 1
  if [[ ! -d node_modules ]]; then npm ci || return 1; fi
  DEPS_READY=true
}

build_web() {
  echo "== web =="
  if ! ensure_deps; then skip_or_fail web "npm or dependency installation unavailable"; return; fi
  if npm run build; then record "web: built -> dist/"; else record "web: FAILED (vite build)"; fi
}

build_desktop() {
  echo "== desktop =="
  if ! ensure_deps; then skip_or_fail desktop "npm or dependency installation unavailable"; return; fi
  if npm run desktop:dist; then record "desktop: built -> release/"; else record "desktop: FAILED (electron-builder)"; fi
}

android_feasible() {
  [[ -n "${ANDROID_HOME:-}" || -n "${ANDROID_SDK_ROOT:-}" || -f android/local.properties ]]
}

build_android() {
  echo "== android =="
  if ! android_feasible; then skip_or_fail android "Android SDK not configured"; return; fi
  if ! ensure_deps; then skip_or_fail android "npm or dependency installation unavailable"; return; fi
  if npm run android:sync && (cd android && ./gradlew assembleDebug); then
    local version apk out
    version=$(node -p "require('./package.json').version" 2>/dev/null || echo unknown)
    apk="android/app/build/outputs/apk/debug/app-debug.apk"
    mkdir -p release
    out="release/Megacars-$version-android-universal-debug.apk"
    if cp "$apk" "$out"; then record "android: built -> $out"; else record "android: FAILED (stage APK)"; fi
  else
    record "android: FAILED (gradle assembleDebug)"
  fi
}

install_desktop() {
  echo "== install =="
  if [[ "$(uname -s)" != Darwin ]]; then record "install: skipped (only macOS is supported)"; return; fi
  local app=""
  local candidate
  for candidate in release/mac*/Megacars.app; do [[ -d "$candidate" ]] && app="$candidate" && break; done
  if [[ -z "$app" ]]; then record "install: FAILED (no release/mac*/Megacars.app)"; return; fi
  local was_running=false
  if pgrep -f 'Megacars.app/Contents/MacOS' >/dev/null 2>&1; then
    was_running=true
    osascript -e 'tell application id "ch.lkmc.megacars" to quit' >/dev/null 2>&1 || true
    sleep 1
  fi
  rm -rf "/Applications/Megacars.app"
  if ditto "$app" "/Applications/Megacars.app"; then
    $was_running && open "/Applications/Megacars.app"
    record "install: installed -> /Applications/Megacars.app"
  else
    record "install: FAILED (copy to /Applications)"
  fi
}

have_target web && build_web
have_target desktop && build_desktop
have_target android && build_android
$INSTALL && install_desktop

echo
echo "Summary"
failed=0
for result in ${RESULTS[@]+"${RESULTS[@]}"}; do
  echo "  $result"
  [[ "$result" == *FAILED* ]] && failed=1
done
exit "$failed"
