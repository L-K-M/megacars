#!/usr/bin/env bash
# Cuts a megacars release: bumps package.json and package-lock.json, updates
# the README version marker, commits, tags "v<version>", and with --push pushes
# branch + tag. The tag triggers .github/workflows/native.yml, which builds and
# publishes the desktop installers and Android APK.
#
# Usage: scripts/release.sh [X.Y.Z] [--push]
# Shared engine: https://github.com/L-K-M/release-tool (this stub only sets config).
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

export RELEASE_APP_NAME="Megacars"
export RELEASE_KIND="npm"
export RELEASE_CI_NOTE="CI will now build the desktop installers and Android APK and publish them on the GitHub Release."
export RELEASE_INVOKED_AS="scripts/release.sh"

BIN="${LKM_RELEASE_BIN:-lkm-release}"
command -v "$BIN" >/dev/null 2>&1 || {
  echo "error: lkm-release not found — clone https://github.com/L-K-M/release-tool and run ./install.sh" >&2
  exit 1
}
exec "$BIN" "$@"
