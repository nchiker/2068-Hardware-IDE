#!/bin/bash
# Run once by the owner:  sudo bash tools/root/install.sh [--register /dev/sdX]      (and  --remove  to take it all away)
# Puts the two scripts in /usr/local/sbin as root's (so they cannot be changed without root) and one sudoers rule that lets the
# owner run exactly: ts2068-build-image [--release N], ts2068-write-card and ts2068-write-card --check, with no password.
# --register DEV: tells the writer that the card in DEV (the spare) may be written. Only this script, run by root, can do that.
set -eu
stop() { echo "STOP: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || stop "run it with sudo"
OWNER=${SUDO_USER:-}
[ -n "$OWNER" ] && [ "$OWNER" != root ] || stop "run it with sudo from your own login, not as root"
HERE=$(cd "$(dirname "$0")" && pwd -P)
REPO=$(dirname "$(dirname "$HERE")")
[ -f "$REPO/tools/pi-image-build.sh" ] || stop "$REPO is not the lab's folder"
SUDOERS=/etc/sudoers.d/ts2068-card
ALLOW=/etc/ts2068/cards.allow

if [ "${1:-}" = --remove ]; then
  rm -f "$SUDOERS" /usr/local/sbin/ts2068-write-card /usr/local/sbin/ts2068-build-image
  echo "removed (the list of cards, $ALLOW, is kept)"; exit 0
fi
register=
if [ "${1:-}" = --register ]; then register=${2:-}; [ $# -eq 2 ] || stop "usage: --register /dev/sdX"; fi
[ $# -eq 0 ] || [ -n "$register" ] || stop "usage: install.sh [--register /dev/sdX] | --remove"

for script in ts2068-write-card ts2068-build-image; do
  sed "s|@REPO@|$REPO|g; s|@OWNER@|$OWNER|g" "$HERE/$script" > "/usr/local/sbin/$script.new"
  chown root:root "/usr/local/sbin/$script.new"; chmod 755 "/usr/local/sbin/$script.new"
  bash -n "/usr/local/sbin/$script.new" || stop "$script does not parse"
  mv "/usr/local/sbin/$script.new" "/usr/local/sbin/$script"
done
install -d -m 755 -o root -g root /etc/ts2068
[ -e "$ALLOW" ] || install -m 644 -o root -g root /dev/null "$ALLOW"

if [ -n "$register" ]; then
  [ -b "$register" ] || stop "$register is not a disk"
  name=${register##*/}
  [ "$(cat "/sys/block/$name/removable" 2> /dev/null)" = 1 ] || stop "$register is not removable"
  id=$(blkid -p -o value -s PTUUID "$register") || stop "$register has no disk id"
  echo "$register: $(lsblk -dno SIZE,MODEL "$register" | xargs), disk id $id; partitions: $(lsblk -no LABEL "$register" | grep . | xargs)"
  echo "This card will be overwritten by every image written. It must be the SPARE card, not the original working one."
  read -r -p "Type yes to register it: " answer < /dev/tty
  [ "$answer" = yes ] || stop "not registered"
  grep -qxF "$id" "$ALLOW" || echo "$id" >> "$ALLOW"
  echo "registered $id"
fi

tmp=$(mktemp)
cat > "$tmp" <<RULE
# The lab's image build and the spare card's writer (tools/root/install.sh). The scripts check their own arguments.
Cmnd_Alias TS2068_CARD = /usr/local/sbin/ts2068-write-card "", /usr/local/sbin/ts2068-write-card --check, \\
  /usr/local/sbin/ts2068-build-image "", /usr/local/sbin/ts2068-build-image --release [0-9]*
$OWNER ALL=(root) NOPASSWD: TS2068_CARD
RULE
visudo -cf "$tmp" > /dev/null || { rm -f "$tmp"; stop "the sudoers rule does not parse; nothing was installed"; }
install -m 440 -o root -g root "$tmp" "$SUDOERS"; rm -f "$tmp"
visudo -c > /dev/null || { rm -f "$SUDOERS"; stop "sudoers is broken with the rule; it was removed"; }
echo "installed: sudo ts2068-build-image [--release N]    sudo ts2068-write-card [--check]"
[ -n "$register" ] || echo "Not yet registered: put the spare card in and run  sudo bash $HERE/install.sh --register /dev/sdX  (lsblk shows which)"
