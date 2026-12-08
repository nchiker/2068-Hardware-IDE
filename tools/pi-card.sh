#!/bin/sh
# The card side of tools/pi-kit.mjs (docs/STEP_L_PLAN.md). Not meant to be run by hand. The kit sends this whole text
# to the Pi each time ("sudo -n sh -c TEXT pi-card VERB ..."), so nothing is installed there. NOT tried on a Pi 400.
#
# It writes only to these folders on the card: NAME (live), NAME.new (arriving), NAME.old (previous), NAME.swap (only
# during "back"), NAME.orig (what was there before the first copy; made once, never removed or changed here); and the
# one empty file ts2068-net, which is there while the network is on.
#
# The TS2068_ variables are for trying it on another computer. On the Pi sudo drops them, so the defaults are used.
set -eu

NAME=2068-Hardware-IDE
LOCAL=${TS2068_LOCAL:-}
if [ -n "$LOCAL" ] && [ -z "${TS2068_BASE:-}" ]; then echo "STOP: --local needs a folder of its own" >&2; exit 1; fi
BASE=${TS2068_BASE:-/boot/firmware}
FLAG=${TS2068_FLAG:-/run/ts2068-debug}
DROP=${TS2068_DROP:-/proc/sys/vm/drop_caches}
BOOTID=${TS2068_BOOTID:-/proc/sys/kernel/random/boot_id}
URL=${TS2068_URL:-http://127.0.0.1:8068/index.html}
SYSTEMCTL=${TS2068_SYSTEMCTL:-systemctl}
PROC=${TS2068_PROC:-/proc}
KILL=${TS2068_KILL:-kill}
DEBUG_WAIT=${TS2068_DEBUG_WAIT:-60}
LIVE=$BASE/$NAME
NEW=$BASE/$NAME.new
OLD=$BASE/$NAME.old
SWAP=$BASE/$NAME.swap
ORIG=$BASE/$NAME.orig
NET=$BASE/ts2068-net
MACHINE=$BASE/ts2068-machine.json
SPARE_KB=20480

die() { echo "STOP: $*" >&2; exit 1; }
skipped() { echo "skipped (local): $*"; }
free_kb() { df -Pk "$BASE" | awk 'NR == 2 { print $4 }'; }
size_kb() { if [ -d "$1" ]; then du -sk "$1" | awk '{ print $1 }'; else echo 0; fi; }
version_of() {
  if [ ! -d "$1" ]; then echo none
  elif [ -f "$1/VERSION" ]; then head -n 1 "$1/VERSION"
  else echo "no VERSION"; fi
}
# So that a check after writing reads the card and not the Pi's memory.
drop_caches() {
  sync
  [ -n "$LOCAL" ] && return 0
  { echo 3 > "$DROP"; } 2>/dev/null || echo "note: could not empty the memory cache; the check may read memory, not the card" || true
}
manifest_ok() { ( cd "$1" && sha256sum -c --quiet MANIFEST.sha256 ) > /dev/null 2>&1; }

no_leftover_swap() {
  [ ! -e "$SWAP" ] || die "an earlier 'back' did not finish. Nothing was changed. On the card ($BASE) are the folders
  $NAME        ($(version_of "$LIVE"))
  $NAME.old    ($(version_of "$OLD"))
  $NAME.swap   ($(version_of "$SWAP"))
To repair: if $NAME is missing, rename $NAME.old (or $NAME.swap) to $NAME.
Then rename $NAME.swap to $NAME.old (remove neither unless two good ones remain)."
}
fstype() { findmnt -n -o FSTYPE -T "$BASE" 2>/dev/null || true; }
mount_options() { findmnt -n -o OPTIONS -T "$BASE" 2>/dev/null || true; }
card_writable() {
  [ -d "$BASE" ] || die "$BASE is not there"
  [ -n "$LOCAL" ] && return 0
  [ "$(fstype)" = vfat ] || die "$BASE is not the card's FAT partition (it is '$(fstype)'). Nothing was changed."
  case ",$(mount_options)," in *,rw,*) ;; *) die "$BASE is read-only. Nothing was changed." ;; esac
}

# A NAME.old that the kit did not make (no list of files, and not the same as the saved original) is never removed:
# it may be someone's own spare copy. Every NAME.old the kit makes has a list of files or equals NAME.orig.
old_is_foreign() {
  [ -d "$OLD" ] && [ ! -f "$OLD/MANIFEST.sha256" ] || return 1
  if [ -d "$ORIG" ] && diff -r "$ORIG" "$OLD" > /dev/null 2>&1; then return 1; fi
  return 0
}
foreign_old="the card has a folder $NAME.old that the kit did not make, and a copy would remove it. Rename it on the card (for example to $NAME.keep) first."

PROBLEMS=0
problem() { echo "PROBLEM: $*"; PROBLEMS=$((PROBLEMS + 1)); }

# check COPY_KB: reads only.
do_check() {
  copy_kb=$1
  no_leftover_swap
  missing=
  for tool in sha256sum tar python3 df du awk diff cp mv sync; do
    command -v "$tool" > /dev/null 2>&1 || missing="$missing $tool"
  done
  if [ -n "$LOCAL" ]; then
    skipped "the card's FAT and read-write test, the kiosk service, ss, systemctl"
  else
    for tool in ss findmnt "$SYSTEMCTL"; do command -v "$tool" > /dev/null 2>&1 || missing="$missing $tool"; done
    command -v vcgencmd > /dev/null 2>&1 || echo "note: vcgencmd is not there (only the temperature report needs it)"
  fi
  [ -z "$missing" ] || problem "programs missing:$missing"
  [ -d "$BASE" ] || die "$BASE is not there"
  if [ -z "$LOCAL" ]; then
    echo "card: $BASE, $(fstype), $(mount_options | cut -d, -f1)"
    [ "$(fstype)" = vfat ] || problem "$BASE is not the card's FAT partition"
    case ",$(mount_options)," in *,rw,*) ;; *) problem "$BASE is read-only" ;; esac
    if "$SYSTEMCTL" cat ts2068-kiosk 2>/dev/null | grep -v '^[[:space:]]*#' | grep -q -e "-C[ =]*[\"']*$LIVE/pi/labwc"; then
      echo "kiosk: reads its settings from the card"
    else
      problem "the kiosk service (ts2068-kiosk) does not use -C $LIVE/pi/labwc"
      "$SYSTEMCTL" cat ts2068-kiosk 2>&1 | grep -e ExecStart -e 'No files' || true
    fi
  fi
  have=$(free_kb)
  need=$((3 * copy_kb + $(size_kb "$LIVE") + SPARE_KB))
  echo "free on the card: $((have / 1024)) MB (a copy needs $((need / 1024 + 1)) MB)"
  [ "$have" -ge "$need" ] || problem "not enough free space on the card"
  if [ -d "$LIVE" ]; then
    if [ -f "$LIVE/VERSION" ]; then echo "on the card now: $(version_of "$LIVE")"
    else echo "on the card now: no VERSION: the copy found on the card"; fi
  else
    problem "there is no $NAME folder on the card. Run: node tools/pi-kit.mjs back   (or back --orig)"
  fi
  echo "previous copy: $(version_of "$OLD")"
  if old_is_foreign; then problem "$foreign_old"; fi
  if [ -d "$ORIG" ]; then echo "original copy: kept"; else echo "original copy: not saved yet (the first copy saves it)"; fi
  if [ -e "$NET" ]; then echo "network: ON"; else echo "network: off"; fi
  if [ -e "$MACHINE" ]; then echo "powers on as: $(sed -n 's/^ *"name": "\(.*\)",$/\1/p' "$MACHINE" | head -n 1)"; else echo "powers on as: the stock 2068"; fi
  if [ -e "$FLAG" ]; then echo "debugging: ON (the flag $FLAG is there; run: node tools/pi-kit.mjs off)"
  elif [ -z "$LOCAL" ] && listening; then echo "debugging: ON (something listens on port 9222; run: node tools/pi-kit.mjs off)"
  else echo "debugging: off"; fi
  [ "$PROBLEMS" -eq 0 ] || { echo "NOT ready. Nothing was changed."; exit 1; }
  echo "ready"
}
listening() { ss -ltn 2>/dev/null | grep -q ':9222[[:space:]]'; }

# Copy a folder to NEW and compare. The caller has removed NEW and set the cleanup.
copy_to_new() {
  cp -r "$1" "$NEW" || die "could not copy on the card. The 2068's folder was not touched."
  drop_caches
  diff -r "$1" "$NEW" > /dev/null 2>&1 || die "a copy made on the card does not match. The 2068's folder was not touched."
}

CLEAN_NEW=
cleanup() {
  if [ -n "$CLEAN_NEW" ]; then rm -rf "$BASE/$NAME.new"; fi
  if [ -n "${RECOVER:-}" ]; then recover; fi
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

# receive MANIFEST_SHA256: the new copy (a tar on standard input) into NEW, checked. LIVE is not touched.
do_receive() {
  no_leftover_swap
  card_writable
  [ -d "$LIVE" ] || die "there is no $NAME folder on the card. Run 'back' first."
  CLEAN_NEW=1
  rm -rf "$NEW"
  # The copy found on the card (it has no list of files) is saved once. It is made under the .new name and renamed
  # only when it matches, so a half-made one can never pass for the original.
  if [ ! -f "$LIVE/MANIFEST.sha256" ] && [ ! -e "$ORIG" ]; then
    copy_to_new "$LIVE"
    mv "$NEW" "$ORIG"
    sync
    echo "saved the copy found on the card as $NAME.orig"
  fi
  mkdir "$NEW"
  tar -xf - -C "$NEW" --no-same-owner --no-same-permissions || die "the new copy did not arrive whole. The 2068's folder was not touched."
  drop_caches
  [ -f "$NEW/MANIFEST.sha256" ] && [ -f "$NEW/index.html" ] || die "the new copy is incomplete. The 2068's folder was not touched."
  got=$(sha256sum "$NEW/MANIFEST.sha256" | awk '{ print $1 }')
  [ "$got" = "$1" ] && manifest_ok "$NEW" || die "the new copy is damaged on the card (a file does not match). The 2068's folder was not touched."
  CLEAN_NEW=
  echo "arrived and checked"
}

# What a live folder must match: its own list of files, or (the original, which has none) the saved original.
matches() {
  if [ "$1" = orig ]; then diff -r "$ORIG" "$LIVE" > /dev/null 2>&1
  else [ ! -f "$LIVE/MANIFEST.sha256" ] || manifest_ok "$LIVE"; fi
}
repair="To repair: on the card ($BASE) rename $NAME.old (or a copy of $NAME.orig) to $NAME. 'node tools/pi-kit.mjs back' does the first."

# NEW becomes LIVE; LIVE becomes OLD. Nothing is printed between the renames: a lost connection must not stop it half way.
swap_in() {
  trap '' HUP INT TERM PIPE
  had_live=
  if [ -d "$LIVE" ]; then
    had_live=1
    rm -rf "$OLD"
    mv "$LIVE" "$OLD" || die "could not rename the 2068's folder. Nothing was changed."
  fi
  if ! mv "$NEW" "$LIVE"; then
    if [ -n "$had_live" ]; then
      mv "$OLD" "$LIVE" || die "the swap failed and the previous copy could not be put back. $repair"
      rm -rf "$NEW"
      sync || true
      die "the swap failed. The previous copy is back in place."
    fi
    die "the swap failed. There is no $NAME folder. $repair"
  fi
  drop_caches
  if ! matches "$1"; then
    [ -n "$had_live" ] || die "the folder put in place does not match. $repair"
    mv "$LIVE" "$NEW" && mv "$OLD" "$LIVE" || die "the new copy does not match and the previous one could not be put back. $repair"
    rm -rf "$NEW"
    sync || true
    die "the new copy did not match after the swap. The previous copy is back in place."
  fi
  sync
}

do_swap() {
  no_leftover_swap
  card_writable
  [ -f "$NEW/MANIFEST.sha256" ] && manifest_ok "$NEW" || die "there is no checked new copy to put in place. Nothing was changed."
  if old_is_foreign; then die "$foreign_old Nothing was changed."; fi
  swap_in manifest
  echo "in place: $(version_of "$LIVE")"
}

do_orig() {
  no_leftover_swap
  card_writable
  [ -f "$ORIG/index.html" ] || die "there is no saved original ($NAME.orig). Nothing was changed."
  if [ -d "$LIVE" ] && diff -r "$ORIG" "$LIVE" > /dev/null 2>&1; then echo "the original is already in place"; return 0; fi
  if old_is_foreign; then die "$foreign_old Nothing was changed."; fi
  CLEAN_NEW=1
  rm -rf "$NEW"
  [ "$(free_kb)" -ge $(($(size_kb "$ORIG") + SPARE_KB)) ] || die "not enough free space on the card. Nothing was changed."
  copy_to_new "$ORIG"
  CLEAN_NEW=
  swap_in orig
  echo "in place: the original copy"
}

do_back() {
  no_leftover_swap
  card_writable
  [ -f "$OLD/index.html" ] || die "there is no previous copy to go back to. Nothing was changed. Try: node tools/pi-kit.mjs back --orig"
  if [ -f "$OLD/MANIFEST.sha256" ]; then
    manifest_ok "$OLD" || die "the previous copy is damaged. Nothing was changed. Try: node tools/pi-kit.mjs back --orig"
  fi
  trap '' HUP INT TERM PIPE
  if [ ! -d "$LIVE" ]; then
    mv "$OLD" "$LIVE" || die "could not rename $NAME.old. $repair"
    sync
    echo "in place: $(version_of "$LIVE") (there was no $NAME folder)"
    return 0
  fi
  mv "$LIVE" "$SWAP" || die "could not rename the 2068's folder. Nothing was changed."
  if ! mv "$OLD" "$LIVE"; then
    mv "$SWAP" "$LIVE" || die "'back' failed half way. On the card rename $NAME.swap to $NAME."
    sync || true
    die "'back' failed. Nothing was changed."
  fi
  mv "$SWAP" "$OLD" || die "the previous copy is in place, but $NAME.swap was left. On the card rename it to $NAME.old."
  drop_caches
  if ! matches manifest; then
    mv "$LIVE" "$SWAP" && mv "$OLD" "$LIVE" && mv "$SWAP" "$OLD" || die "'back' did not check out and could not be undone. $repair"
    sync || true
    die "the previous copy did not match after the swap, so nothing was changed. Try: node tools/pi-kit.mjs back --orig"
  fi
  sync
  echo "in place: $(version_of "$LIVE")"
}

# The kiosk's processes that can outlive its service, found by program name first. No "pkill -f": this whole script is
# on the command line of the shell running it, so a search of command lines would find (and end) itself.
leftovers() {
  for dir in "$PROC"/[0-9]*; do
    comm=$(cat "$dir/comm" 2> /dev/null) || continue
    case $comm in
      labwc | swaybg) ;;
      chromium*) tr '\0' ' ' < "$dir/cmdline" 2> /dev/null | grep -q 'chromium-kiosk' || continue ;;
      python3*) tr '\0' ' ' < "$dir/cmdline" 2> /dev/null | grep -q 'pi-bridge\.py' || continue ;;
      *) continue ;;
    esac
    echo "${dir##*/}"
  done
}
end_leftovers() {
  for signal in TERM KILL; do
    for pid in $(leftovers); do "$KILL" "-$signal" "$pid" 2> /dev/null || true; done
    tries=0
    while [ -n "$(leftovers)" ] && [ "$tries" -lt 10 ]; do sleep 1; tries=$((tries + 1)); done
    [ -n "$(leftovers)" ] || return 0
  done
  return 1
}
page_served() {
  [ -f "$LIVE/index.html" ] || return 1
  want=$(sha256sum < "$LIVE/index.html")
  got=$(python3 -c 'import sys, urllib.request; sys.stdout.buffer.write(urllib.request.urlopen(sys.argv[1], timeout=5).read())' "$URL" 2> /dev/null | sha256sum)
  [ "$want" = "$got" ]
}
# What the running bridge itself says of the network: yes, no, or unknown (it did not answer).
net_answers() {
  python3 -c 'import sys, json, urllib.request
try:
    print("yes" if json.load(urllib.request.urlopen(sys.argv[1], timeout=5)).get("net") else "no")
except Exception:
    print("unknown")' "${URL%index.html}pi/info"
}
# Every address listening on the debugging port is this computer's own.
only_loopback() {
  [ -z "$(ss -ltn 2> /dev/null | awk '$4 ~ /:9222$/ && $4 != "127.0.0.1:9222" && $4 != "[::1]:9222" { print $4 }')" ]
}

# Turning debugging on restarts the kiosk (the one restart without a reboot). If anything goes wrong after the first
# step, the Pi is restarted from here, so it recovers even if the connection is lost. Exit 2: refused, nothing done.
RECOVER=
recover() { rm -f "$FLAG"; "$SYSTEMCTL" reboot; }
do_debug_on() {
  [ -z "$LOCAL" ] || die "there is no kiosk here"
  [ "$BASE" = /boot/firmware ] || { [ -n "${TS2068_SYSTEMCTL:-}" ] && [ -n "${TS2068_PROC:-}" ] && [ -n "${TS2068_KILL:-}" ]; } || die "not touching processes: this is not the card"
  grep -q ts2068-debug "$LIVE/pi/labwc/autostart" 2> /dev/null || { echo "STOP: the copy on the card is too old for this. Run: node tools/pi-kit.mjs copy" >&2; exit 2; }
  if [ -e "$FLAG" ] && listening && only_loopback && page_served; then echo "debugging is already on"; return 0; fi
  trap '' HUP INT TERM PIPE
  RECOVER=1
  : > "$FLAG"
  "$SYSTEMCTL" stop ts2068-kiosk
  end_leftovers || die "the old kiosk programs would not end"
  "$SYSTEMCTL" start ts2068-kiosk
  end=$(($(date +%s) + DEBUG_WAIT))
  until listening && page_served; do
    # Checked while waiting too: a port open to the network is closed (by the restart) as soon as it is seen.
    only_loopback || die "the debugging port is open to the network"
    [ "$(date +%s)" -lt "$end" ] || die "the kiosk did not come back with debugging in $DEBUG_WAIT s"
    sleep 1
  done
  only_loopback || die "the debugging port is open to the network"
  RECOVER=
  echo "debugging is on"
}

# Facts for the kit, one "name=value" a line. Reads only.
do_state() {
  echo "boot=$(cat "$BOOTID" 2>/dev/null || echo unknown)"
  echo "version=$(version_of "$LIVE")"
  echo "old=$(version_of "$OLD")"
  echo "free=$(free_kb)"
  if [ -e "$FLAG" ]; then echo "flag=yes"; else echo "flag=no"; fi
  if [ -e "$NET" ]; then echo "net=yes"; else echo "net=no"; fi
  if [ -n "$LOCAL" ]; then
    echo "port=skipped"
    echo "served=skipped"
    echo "answers=skipped"
    return 0
  fi
  if listening; then echo "port=yes"; else echo "port=no"; fi
  if page_served; then echo "served=yes"; else echo "served=no"; fi
  echo "answers=$(net_answers)"
}

do_net() {
  card_writable
  if [ "$1" = on ]; then
    grep -q ts2068-net "$LIVE/pi/labwc/autostart" 2> /dev/null && [ -f "$LIVE/tools/pi_net.py" ] || die "the copy on the card is too old for this. Run: node tools/pi-kit.mjs copy"
    : > "$NET" || die "could not write on the card"
  else
    rm -f "$NET" || die "could not write on the card"
  fi
  sync
}

# The machine file, from standard input ("off": taken away).
do_machine() {
  card_writable
  if [ "$1" = set ]; then
    grep -q ts2068-machine "$LIVE/pi/labwc/autostart" 2> /dev/null || die "the copy on the card is too old for this. Run: node tools/pi-kit.mjs copy"
    cat > "$MACHINE.new" && [ -s "$MACHINE.new" ] && mv "$MACHINE.new" "$MACHINE" || die "could not write on the card"
  else
    rm -f "$MACHINE" || die "could not write on the card"
  fi
  sync
}

do_reboot() {
  if [ -n "$LOCAL" ]; then skipped "restarting"; return 0; fi
  # A try-out folder with no stand-in for systemctl must never restart the computer it is tried on.
  [ "$BASE" = /boot/firmware ] || [ -n "${TS2068_SYSTEMCTL:-}" ] || die "not restarting: this is not the card"
  sync
  "$SYSTEMCTL" reboot
}

verb=${1:-}
case $verb in
  check) do_check "${2:?}" ;;
  receive) do_receive "${2:?}" ;;
  swap) do_swap ;;
  back) do_back ;;
  orig) do_orig ;;
  verify) [ -f "$LIVE/MANIFEST.sha256" ] && manifest_ok "$LIVE" ;;
  labwc) tar -cf - -C "$LIVE" pi/labwc ;;
  state) do_state ;;
  reboot) do_reboot ;;
  net-on) do_net on ;;
  net-off) do_net off ;;
  machine-set) do_machine set ;;
  machine-off) do_machine off ;;
  debug-on) do_debug_on ;;
  *) die "unknown verb '$verb'" ;;
esac
