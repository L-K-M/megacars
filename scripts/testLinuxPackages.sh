#!/usr/bin/env bash
set -euo pipefail
# Installs the Linux packages in release/ and starts the game from each: the
# .rpm in clean Fedora and openSUSE containers, the .deb and the Flatpak on
# this machine. A start counts when the game's page has loaded. Usage:
#   scripts/testLinuxPackages.sh [rpm] [deb] [flatpak]
#
# Needs Docker for the .rpm, sudo for the .deb, and flatpak, xvfb-run and
# curl. RPM_TEST_IMAGES replaces the container images.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
IMAGES="${RPM_TEST_IMAGES:-quay.io/fedora/fedora:45 registry.opensuse.org/opensuse/tumbleweed}"

# Starts the command under a virtual display and asks its debugging port for
# the page it shows.
start_game() {
  local port=$((20000 + RANDOM % 20000)) log pages='' loaded='' pid
  log=$(mktemp)
  setsid xvfb-run -a "$@" "--remote-debugging-port=$port" >"$log" 2>&1 &
  pid=$!
  for _ in {1..60}; do
    pages=$(curl -s "http://127.0.0.1:$port/json/list" || true)
    if [[ "$pages" == *'"title": "MEGACARS"'*'"url": "app://megacars/'* ]]; then loaded=1; break; fi
    kill -0 "$pid" 2>/dev/null || break
    sleep 1
  done
  kill -- "-$pid" 2>/dev/null || true
  if [[ -n "$loaded" ]]; then echo "started: $*"; return 0; fi
  echo "the game's page did not load: $*" >&2
  echo "$pages" >&2
  tail -n 40 "$log" >&2
  return 1
}

# Runs in the containers, whose images have little more than bash and rpm.
# The .rpm goes in first and alone, so nothing else can fill a gap in its
# dependencies. Chromium's sandbox cannot start as root.
# shellcheck disable=SC2016
IN_CONTAINER='
xvfb=xvfb-run
if command -v dnf >/dev/null; then xvfb=xorg-x11-server-Xvfb; fi
# Package mirrors fail now and then: try three times. openSUSE hands out one
# mirror per region, so after a failure its own server has to do.
install() {
  local attempt
  for attempt in 1 2 3; do
    if command -v dnf >/dev/null; then dnf -y -q --setopt=install_weak_deps=False install "$@"
    else zypper --non-interactive --quiet install --no-recommends --allow-unsigned-rpm "$@"
    fi >/tmp/install.log 2>&1 && return
    tail -n 40 /tmp/install.log >&2
    ((attempt < 3)) || exit 1
    sleep $((attempt * 15))
    if [[ -d /etc/zypp/repos.d ]]; then
      sed -i "s#//download\.opensuse\.org/#//downloadcontent.opensuse.org/#" /etc/zypp/repos.d/*.repo
    fi
  done
}
cat > /tmp/megacars.rpm
install /tmp/megacars.rpm
if ldd /opt/Megacars/megacars | grep "not found"; then exit 1; fi
install "$xvfb" curl
start_game megacars --no-sandbox
'

test_rpm() {
  local image
  for image in $IMAGES; do
    echo "== $image"
    docker run --rm -i "$image" bash -euo pipefail -c "$(declare -f start_game)$IN_CONTAINER" \
      < "$(ls release/*.rpm)"
  done
}

test_deb() {
  echo '== deb'
  sudo apt-get install -y -qq "./$(ls release/*.deb)" >/dev/null
  start_game megacars
}

# The game itself has no network access; the debugging port needs it.
test_flatpak() {
  echo '== flatpak'
  flatpak install --user -y --noninteractive "$(ls release/*.flatpak)"
  start_game dbus-run-session flatpak run --share=network ch.lkmc.megacars
}

if (($# == 0)); then set -- rpm deb flatpak; fi
for kind in "$@"; do "test_$kind"; done
