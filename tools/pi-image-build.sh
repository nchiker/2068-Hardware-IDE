#!/bin/bash
# Builds the Pi 400 card image (docs/PI_CARD_BUILD_PLAN.md) as a file in out/pi-image/. NOT tried on a Pi 400.
#
#   sudo bash tools/pi-image-build.sh                     the public image
#   sudo bash tools/pi-image-build.sh --dev               the developer image (Wi-Fi, ssh, sudo; PRIVATE)
#        --release N      the release number written into the lab's VERSION (a release of the card; GitHub's build sets it)
#        --machine FILE   the setup the Pi powers on as: a file from the lab's "Save machine"
#        --wifi FILE      the Wi-Fi for --dev (default ~/.config/ts2068/wifi, mode 600; see below)
#        --work DIR       where the work folder goes (default /var/tmp): an existing folder, not a link
#        --work-free-gb N, --out-free-gb N   the free space wanted there and in out/ (default 16 and 8; GitHub's
#                         build, .github/workflows/card.yml, sets lower ones)
#   On an ARM64 computer (GitHub's runner) the image's programs run natively and qemu is not asked for.
#   bash tools/pi-image-build.sh --check [--dev ...]      no sudo: checks what a build needs, changes nothing
#
# The Wi-Fi file, three lines; each value is everything after the "=", with no quotes:
#   country=US
#   ssid=My network
#   password=the password
#
# What it touches: files under out/pi-image/, and temporary folders in /var/tmp (the work, root only) and /tmp. It writes to no disk or card. The mounts it makes
# (of its own image files, through "mount -o loop") are in a mount namespace of its own and end with it.
set -euo pipefail

BASE_NAME=2026-12-05-raspios-trixie-arm64-lite.img.xz
BASE_URL=https://downloads.raspberrypi.com/raspios_lite_arm64/images/raspios_lite_arm64-2026-12-05/$BASE_NAME
# From the official $BASE_URL.sha256
BASE_SHA256=995fcc1c74bc91003f861cc381847328ac2f9718bf9b3bcf972dbb11862f1a2b

SECTOR=512
BOOT_START=16384                    # the stock partition table, checked below
BOOT_SECTORS=1048576
ROOT_START=1064960
WORK_ROOT_SIZE=7G                   # while installing; shrunk afterwards to what is used plus the margin
ROOT_MARGIN_MB=512
FILES_SECTORS=2097152               # 1 GiB
FILES_LABEL=TS2068FILES
DATA_SECTORS=524288                 # 256 MiB: the settings partition, the last of the four an MBR allows (docs/STEP_T_PLAN.md)
DATA_LABEL=TS2068DATA
MOST_BYTES=7000000000               # an "8 GB" card
WORK_PARENT=/var/tmp
WORK_FREE_GB=16                      # for the work folder (--work-free-gb)
OUT_FREE_GB=8                        # for the results (--out-free-gb)
BINFMT=/proc/sys/fs/binfmt_misc/qemu-aarch64

PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export PATH LC_ALL=C

stop() { echo "STOP: $*" >&2; exit 1; }
say() { echo "== $*"; }

SELF=$(readlink -f -- "${BASH_SOURCE[0]}")
REPO=$(dirname -- "$(dirname -- "$SELF")")
[ -f "$REPO/tools/pi-stage.mjs" ] && [ -f "$REPO/tools/pi-kiosk-setup.sh" ] || stop "$REPO is not the lab's folder"
OUT=$REPO/out/pi-image

# ---- arguments ----
ARGS=("$@")
KIND=public CHECK='' MACHINE='' WIFI='' RELEASE=''
while [ $# -gt 0 ]; do
  case $1 in
    --dev) KIND=dev ;;
    --check) CHECK=1 ;;
    --machine) [ $# -ge 2 ] || stop "--machine needs a file"; MACHINE=$2; shift ;;
    --release) [[ ${2:-} =~ ^[1-9][0-9]{0,5}$ ]] || stop "--release needs a whole number from 1 to 999999"; RELEASE=$2; shift ;;
    --wifi) [ $# -ge 2 ] || stop "--wifi needs a file"; WIFI=$2; shift ;;
    --work) [ $# -ge 2 ] || stop "--work needs a folder"; WORK_PARENT=$2; shift ;;
    --work-free-gb) [[ ${2:-} =~ ^[1-9][0-9]{0,2}$ ]] || stop "--work-free-gb needs a whole number"; WORK_FREE_GB=$2; shift ;;
    --out-free-gb) [[ ${2:-} =~ ^[1-9][0-9]{0,2}$ ]] || stop "--out-free-gb needs a whole number"; OUT_FREE_GB=$2; shift ;;
    *) stop "I do not know \"$1\". Nothing was done." ;;
  esac
  shift
done
[[ $WORK_PARENT == /* ]] && [ -d "$WORK_PARENT" ] && [ ! -L "$WORK_PARENT" ] || stop "--work $WORK_PARENT is not an existing folder (a full path, not a link)"
WORK_PARENT=${WORK_PARENT%/}
WORK_FREE_KB=$((WORK_FREE_GB * 1024 * 1024))
OUT_FREE_KB=$((OUT_FREE_GB * 1024 * 1024))
[ -z "$WIFI" ] || [ "$KIND" = dev ] || stop "--wifi goes with --dev only: the public image has no network"

# ---- who is asking ----
if [ -z "$CHECK" ]; then
  [ "$(id -u)" = 0 ] || stop "run it with sudo (or with --check)"
  [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != root ] || stop "run it with sudo from your own login, not as root"
  [[ ${SUDO_UID:-} =~ ^[1-9][0-9]*$ ]] && [[ ${SUDO_GID:-} =~ ^[0-9]+$ ]] || stop "sudo did not say who you are"
  USER_NAME=$SUDO_USER
else
  USER_NAME=${SUDO_USER:-$(id -un)}
fi
USER_HOME=$(getent passwd "$USER_NAME" | cut -d: -f6)
[ -n "$USER_HOME" ] && [ -d "$USER_HOME" ] || stop "no home folder for $USER_NAME"

as_user() {
  if [ "$(id -u)" = 0 ]; then runuser -u "$USER_NAME" -- env HOME="$USER_HOME" "$@"; else "$@"; fi
}

# Asked before the namespaces below: their own /proc does not show binfmt_misc.
need_arm64() {
  case $(uname -m) in aarch64 | arm64) return 0 ;; esac          # an ARM64 computer runs the image's programs itself
  [ -r "$BINFMT" ] && grep -qx enabled "$BINFMT" && grep -q '^flags:.*F' "$BINFMT" ||
    stop "this computer cannot run ARM64 programs in an image (apt install qemu-user-static)"
}

# A build runs in mount, process and host-name namespaces of its own: its mounts are seen by nothing else and end with
# it, as does anything a package starts; and this computer's name does not reach the image.
if [ -n "$CHECK" ]; then
  need_arm64
else
  if [ -z "${TS2068_PARENT_NS:-}" ]; then
    need_arm64
    # SIGHUP, not the default SIGKILL: if the outer process goes (a closed terminal), this script still tidies up.
    exec env TS2068_PARENT_NS="$(readlink /proc/self/ns/mnt)" \
      unshare --mount --uts --pid --fork --kill-child=SIGHUP --mount-proc --propagation private -- bash "$SELF" ${ARGS[@]+"${ARGS[@]}"}
  fi
  # The variable alone proves nothing (it could come in from outside): this must be the new namespace's first process.
  [ "$$" = 1 ] && [ "$(readlink /proc/self/ns/mnt)" != "$TS2068_PARENT_NS" ] || stop "not in namespaces of its own"
  hostname ts2068
fi

# ---- what a build needs ----
# The lab's core needs a Node of 22 or newer. sudo's PATH does not have one installed by nvm, and the system's own
# may be too old, so nvm's newest is taken first. It is only ever run as you, not as root.
NODE=${TS2068_NODE:-}
if [ -z "$NODE" ]; then
  for candidate in $(printf '%s\n' "$USER_HOME"/.nvm/versions/node/*/bin/node | sort -V); do
    [ -x "$candidate" ] && NODE=$candidate
  done
fi
NODE=${NODE:-$(command -v node || true)}
[ -n "$NODE" ] && [ -x "$NODE" ] || stop "node is not found (TS2068_NODE=/path/to/node)"
node_major=$(as_user "$NODE" -p 'process.versions.node.split(".")[0]')
[ "$node_major" -ge 22 ] || stop "$NODE is too old (version $node_major; 22 or newer: TS2068_NODE=/path/to/node)"
for tool in sfdisk resize2fs e2fsck dumpe2fs zerofree mkfs.vfat xz unshare chroot runuser curl lsinitramfs sha256sum findmnt mountpoint git mke2fs; do
  command -v "$tool" > /dev/null || stop "$tool is not installed"
done

# The developer image's Wi-Fi and key. Nothing from these is ever printed.
WIFI_COUNTRY='' WIFI_SSID='' WIFI_PASSWORD='' PUBKEY=''
if [ "$KIND" = dev ]; then
  WIFI=${WIFI:-$USER_HOME/.config/ts2068/wifi}
  [ -f "$WIFI" ] || stop "there is no Wi-Fi file $WIFI (three lines: country=, ssid=, password=; chmod 600)"
  case $(stat -L -c %a -- "$WIFI") in 600 | 400) ;; *) stop "$WIFI can be read by others: chmod 600 it" ;; esac
  case $(readlink -f -- "$WIFI") in "$REPO"/*) stop "keep the Wi-Fi file outside the repository" ;; esac
  while IFS= read -r line || [ -n "$line" ]; do
    line=${line%$'\r'}
    case $line in
      '' | '#'*) ;;
      country=*) WIFI_COUNTRY=${line#country=} ;;
      ssid=*) WIFI_SSID=${line#ssid=} ;;
      password=*) WIFI_PASSWORD=${line#password=} ;;
      *) stop "$WIFI has a line that is not country=, ssid= or password=" ;;
    esac
  done < "$WIFI"
  [[ $WIFI_COUNTRY =~ ^[A-Z]{2}$ ]] || stop "$WIFI: country= must be two capital letters"
  [ -n "$WIFI_SSID" ] && [ ${#WIFI_SSID} -le 32 ] || stop "$WIFI: ssid= must be 1 to 32 characters"
  case $WIFI_SSID in *';'* | *\\* | ' '* | *' ' | *[[:cntrl:]]*) stop "$WIFI: this ssid has a character this script cannot write (; \\ or a space at an end)" ;; esac
  [ ${#WIFI_PASSWORD} -ge 8 ] && [ ${#WIFI_PASSWORD} -le 64 ] || stop "$WIFI: password= must be 8 to 64 characters"
  case $WIFI_PASSWORD in ' '* | *' ' | *[[:cntrl:]]*) stop "$WIFI: this password has a space at an end or a control character" ;; esac
  PUBKEY=$USER_HOME/.ssh/ts2068_pi_ed25519.pub
  [ -f "$PUBKEY" ] || stop "there is no public key $PUBKEY"
  [ "$(wc -l < "$PUBKEY")" -le 1 ] && grep -q '^ssh-ed25519 ' "$PUBKEY" || stop "$PUBKEY does not look like a public key"
fi
if [ -n "$MACHINE" ]; then
  [ -f "$MACHINE" ] || stop "there is no machine file $MACHINE"
  MACHINE=$(readlink -f -- "$MACHINE")
fi

# ---- folders, and tidying up ----
[ ! -L "$REPO/out" ] && [ ! -L "$OUT" ] && [ ! -L "$OUT/base" ] || stop "out/ or a folder in it is a link"
WORK='' STAGE='' PARTIAL=()
MOUNTS=()
cleanup() {
  local status=$? i mounted
  trap - EXIT
  trap '' INT TERM HUP PIPE
  set +e                              # to the end, even if the terminal has gone and printing fails
  for ((i = ${#MOUNTS[@]} - 1; i >= 0; i--)); do
    mountpoint -q "${MOUNTS[i]}" && { umount "${MOUNTS[i]}" || umount -l "${MOUNTS[i]}" || true; }
  done
  if [ -n "$WORK" ] && [[ $WORK == "$WORK_PARENT"/ts2068.?????? ]] && [ -d "$WORK" ]; then
    mounted=$(findmnt -rn -o TARGET || true)
    if [[ -z $mounted || $mounted == *"$WORK/"* ]]; then
      echo "note: something is still mounted under $WORK; it was left" >&2
    else
      rm -rf --one-file-system -- "$WORK"
    fi
  fi
  if [ -n "$STAGE" ] && [[ $STAGE == /tmp/ts2068-stage.?????? ]] && [ -d "$STAGE" ]; then
    as_user rm -rf --one-file-system -- "$STAGE"
  fi
  if [ "$status" != 0 ]; then
    for i in ${PARTIAL[@]+"${PARTIAL[@]}"}; do rm -f -- "$i"; done
    echo "The build did not finish." >&2
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

STAGE=$(as_user mktemp -d /tmp/ts2068-stage.XXXXXX)
say "the lab, from the committed files"
STAGE_ARGS=()
[ -z "$MACHINE" ] || STAGE_ARGS+=(--machine "$MACHINE")
[ -z "$RELEASE" ] || STAGE_ARGS+=(--release "$RELEASE")
VERSION=$(as_user "$NODE" "$REPO/tools/pi-stage.mjs" "$STAGE" ${STAGE_ARGS[@]+"${STAGE_ARGS[@]}"})
COMMIT=${VERSION%% *}
[[ $COMMIT =~ ^[0-9a-f]{7,40}$ ]] || stop "could not tell which commit this is"
NAME=ts2068-$COMMIT
[ "$KIND" = dev ] && NAME=ts2068-dev-PRIVATE-$COMMIT

BASE=$OUT/base/$BASE_NAME
need_free() {                         # need_free FOLDER KB
  local have
  have=$(df -Pk "$1" | awk 'NR == 2 { print $4 }')
  [ "$have" -ge "$2" ] || stop "not enough free disk space at $1: a build wants $(($2 / 1024 / 1024)) GB there"
}
need_free "$WORK_PARENT" "$WORK_FREE_KB"
need_free "$REPO" "$OUT_FREE_KB"
if [ -n "$CHECK" ]; then
  if [ -f "$BASE" ]; then
    echo "$BASE_SHA256  $BASE" | sha256sum -c --quiet - || stop "$BASE is not the expected release (delete it)"
    echo "base image: here and checked"
  else
    echo "base image: not downloaded yet (the build fetches it)"
  fi
  echo "node: $NODE"
  echo "would build: $OUT/$NAME.img and .img.xz ($KIND, lab $VERSION)"
  echo "ready"
  exit 0
fi

as_user mkdir -p "$OUT/base"
if [ ! -f "$BASE" ]; then
  say "fetching Raspberry Pi OS (about 540 MB)"
  as_user curl -fL --proto '=https' -o "$BASE.part" "$BASE_URL"
  as_user mv "$BASE.part" "$BASE"
fi
echo "$BASE_SHA256  $BASE" | sha256sum -c --quiet - || stop "$BASE is not the expected release (delete it and run again)"

WORK=$(mktemp -d "$WORK_PARENT/ts2068.XXXXXX")        # mode 700, root's
BOOT_IMG=$WORK/boot.fat
ROOT_IMG=$WORK/root.ext4
FILES_IMG=$WORK/files.fat
DATA_IMG=$WORK/data.ext4
R=$WORK/root

say "unpacking"
xz -dc -- "$BASE" > "$WORK/stock.img"
table=$(sfdisk -d "$WORK/stock.img")
OLD_ID=$(sed -n 's/^label-id: 0x//p' <<< "$table")
[[ $OLD_ID =~ ^[0-9a-f]{8}$ ]] || stop "the stock image has no disk id"
parts=$(sed -n 's/^.*: start= *\([0-9]*\), size= *\([0-9]*\), type=\([0-9a-f]*\).*$/\1 \2 \3/p' <<< "$table")
[ "$(wc -l <<< "$parts")" = 2 ] || stop "the stock image does not have two partitions"
{ read -r s1 z1 t1; read -r s2 z2 t2; } <<< "$parts"
[ "$s1 $z1 $t1" = "$BOOT_START $BOOT_SECTORS c" ] && [ "$s2 $t2" = "$ROOT_START 83" ] || stop "the stock image is not laid out as expected"
dd if="$WORK/stock.img" of="$BOOT_IMG" bs=$SECTOR skip="$s1" count="$z1" conv=sparse status=none
dd if="$WORK/stock.img" of="$ROOT_IMG" bs=$SECTOR skip="$s2" count="$z2" conv=sparse status=none
rm -f -- "$WORK/stock.img"

say "growing the system"
truncate -s "$WORK_ROOT_SIZE" "$ROOT_IMG"
rc=0; e2fsck -f -p "$ROOT_IMG" || rc=$?
[ "$rc" -le 1 ] || stop "the stock system has errors (e2fsck $rc)"
resize2fs "$ROOT_IMG"

mount_at() {                          # mount_at WHERE mount-arguments...: only inside the work folder
  local at=$1
  shift
  [[ $at == "$R" || $at == "$R"/* ]] && [ -d "$at" ] && [ ! -L "$at" ] || stop "will not mount at $at"
  mount "$@" "$at"
  MOUNTS+=("$at")
}
mkdir "$R"
mount_at "$R" -o loop "$ROOT_IMG"
[ -f "$R/etc/rpi-issue" ] && [ -d "$R/boot/firmware" ] || stop "this is not a Raspberry Pi OS system"
# The boot partition goes where the system expects it BEFORE any package step, or the new boot images are written to
# the wrong place without any error.
mount_at "$R/boot/firmware" -o loop "$BOOT_IMG"
mount_at "$R/proc" -t proc proc
mount_at "$R/proc/sys" --bind "$R/proc/sys"            # the kernel's settings are this computer's: read only
mount -o remount,bind,ro "$R/proc/sys"
mount_at "$R/sys" -t sysfs -o ro sysfs
# A /dev with only what programs need, so a package script cannot hit this computer's disks by accident. This is not a
# sealed box: root in here can still reach this computer's files (through /proc/1/root).
mount_at "$R/dev" -t tmpfs -o mode=755,nosuid tmpfs
mknod -m 666 "$R/dev/null" c 1 3
mknod -m 666 "$R/dev/zero" c 1 5
mknod -m 666 "$R/dev/full" c 1 7
mknod -m 666 "$R/dev/random" c 1 8
mknod -m 666 "$R/dev/urandom" c 1 9
mknod -m 666 "$R/dev/tty" c 5 0
ln -s /proc/self/fd "$R/dev/fd"
ln -s /proc/self/fd/0 "$R/dev/stdin"
ln -s /proc/self/fd/1 "$R/dev/stdout"
ln -s /proc/self/fd/2 "$R/dev/stderr"
mkdir "$R/dev/pts" "$R/dev/shm"
mount_at "$R/dev/pts" -t devpts -o newinstance,ptmxmode=0666,mode=620,gid=5 devpts
ln -s pts/ptmx "$R/dev/ptmx"
mount_at "$R/dev/shm" -t tmpfs tmpfs
mount_at "$R/run" -t tmpfs tmpfs
mount_at "$R/tmp" -t tmpfs -o mode=1777 tmpfs

say "the lab onto the boot partition"
FW=$R/boot/firmware
# The staging folder is yours, not root's: a link in it is copied as a link (which FAT refuses), never followed.
cp -r --no-dereference -- "$STAGE/2068-Hardware-IDE" "$FW/"
if [ -n "$MACHINE" ]; then cp --no-dereference -- "$STAGE/ts2068-machine.json" "$FW/ts2068-machine.json"; fi
rm -f -- "$FW/user-data" "$FW/network-config" "$FW/meta-data"       # cloud-init's, which is removed

say "setting up the system (ARM64 on this computer: slow, many minutes)"
cp -- "$REPO/tools/pi-kiosk-setup.sh" "$R/tmp/pi-kiosk-setup.sh"
if [ "$KIND" = dev ]; then cp -- "$PUBKEY" "$R/tmp/ts2068-dev.pub"; fi
env -i PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin HOME=/root LANG=C.UTF-8 TERM=dumb TS2068_IMAGE_BUILD=1 \
  chroot "$R" /bin/bash /tmp/pi-kiosk-setup.sh "$KIND" < /dev/null

new_id=$(od -An -N4 -tx4 /dev/urandom | tr -d ' \n')
[[ $new_id =~ ^[0-9a-f]{8}$ ]] && [ "$new_id" != "$OLD_ID" ] || stop "could not make a disk id"
sed -i "s/PARTUUID=$OLD_ID-/PARTUUID=$new_id-/g" "$FW/cmdline.txt" "$R/etc/fstab"
grep -q "root=PARTUUID=$new_id-02 " "$FW/cmdline.txt" || stop "the boot line does not name the new disk id"

if [ "$KIND" = dev ]; then
  say "Wi-Fi"
  connection=$R/etc/NetworkManager/system-connections/ts2068-wifi.nmconnection
  [ -d "${connection%/*}" ] || stop "the image has no NetworkManager"
  (
    umask 077
    # printf is part of the shell: the password is on no command line.
    printf '[connection]\nid=ts2068-wifi\nuuid=%s\ntype=wifi\n\n[wifi]\nmode=infrastructure\nssid=%s\n\n[wifi-security]\nkey-mgmt=wpa-psk\npsk=%s\n\n[ipv4]\nmethod=auto\n\n[ipv6]\nmethod=auto\n' \
      "$(cat /proc/sys/kernel/random/uuid)" "$WIFI_SSID" "${WIFI_PASSWORD//\\/\\\\}" > "$connection"
  )
  chown 0:0 "$connection"
  chmod 600 "$connection"
  sed -i "1 s/\$/ cfg80211.ieee80211_regdom=$WIFI_COUNTRY/" "$FW/cmdline.txt"
  # The stock image starts with the radio blocked.
  mkdir -p "$R/var/lib/NetworkManager" "$R/var/lib/systemd/rfkill"
  printf '[main]\nWirelessEnabled=true\n' > "$R/var/lib/NetworkManager/NetworkManager.state"
  for radio in platform-fe300000.mmcnr:wlan platform-1001100000.mmc:wlan; do       # Pi 4 and 400; Pi 5
    echo 0 > "$R/var/lib/systemd/rfkill/$radio"
  done
fi

say "checking the boot images"
for image in initramfs8 initramfs_2712; do
  list=$(lsinitramfs "$FW/$image")
  grep -q 'scripts/init-bottom/overlayroot' <<< "$list" || stop "$image has no overlayroot: the card would start writable"
  grep -q 'usr/share/plymouth/themes/ts2068/' <<< "$list" || stop "$image has no ts2068 logo"
done

say "cleaning"
chroot "$R" /usr/bin/dpkg-query -W -f '${Package} ${Version}\n' > "$WORK/packages.txt"
find "$R/var/log" "$R/var/cache/apt" "$R/var/lib/apt/lists" "$R/var/tmp" -xdev -type f -delete
find "$R/root" -xdev -maxdepth 1 -name '.bash_history' -delete
# Zeros over the boot partition's free space (deleted files stay readable otherwise); the disk filling up ends it.
dd if=/dev/zero of="$FW/zero.fill" bs=1M status=none 2> /dev/null || true
sync
rm -f -- "$FW/zero.fill"

for ((i = ${#MOUNTS[@]} - 1; i >= 0; i--)); do
  umount "${MOUNTS[i]}" || stop "could not unmount ${MOUNTS[i]}"
done
MOUNTS=()

say "shrinking the system to what it uses, and zeroing the free space"
rc=0; e2fsck -f -p "$ROOT_IMG" || rc=$?
[ "$rc" -le 1 ] || stop "the new system has errors (e2fsck $rc)"
# Not "what the files add up to": resize2fs will not go below its own minimum, which is larger.
smallest=$(resize2fs -P "$ROOT_IMG" 2> /dev/null | sed -n 's/^Estimated minimum size of the filesystem: *\([0-9]*\)$/\1/p')
block=$(dumpe2fs -h "$ROOT_IMG" 2> /dev/null | sed -n 's/^Block size: *\([0-9]*\)$/\1/p')
[ -n "$smallest" ] && [ -n "$block" ] || stop "could not measure the system"
root_mb=$(((smallest * block / 1048576 + ROOT_MARGIN_MB + 3) / 4 * 4))
resize2fs "$ROOT_IMG" "${root_mb}M"
truncate -s "${root_mb}M" "$ROOT_IMG"
rc=0; e2fsck -f -p "$ROOT_IMG" || rc=$?
[ "$rc" -le 1 ] || stop "the shrunk system has errors (e2fsck $rc)"
zerofree "$ROOT_IMG"

say "putting the image together"
root_sectors=$((root_mb * 2048))
files_start=$((ROOT_START + root_sectors))
bytes=$(((files_start + FILES_SECTORS + DATA_SECTORS) * SECTOR))
[ "$bytes" -lt "$MOST_BYTES" ] || stop "the image would be $bytes bytes, too big for an 8 GB card"
truncate -s $((FILES_SECTORS * SECTOR)) "$FILES_IMG"
mkfs.vfat -F 32 -n "$FILES_LABEL" -h "$files_start" "$FILES_IMG" > /dev/null
# The settings partition: net/ (root, 700: network switch, country, Wi-Fi), app/ (root: updated labs), user/ (the kiosk user:
# the saved setup). Made from a folder, so owners and modes are set here and stay.
DATA_TREE=$WORK/data-tree
mkdir -p "$DATA_TREE/net" "$DATA_TREE/app" "$DATA_TREE/user"
chmod 700 "$DATA_TREE/net"
chmod 755 "$DATA_TREE" "$DATA_TREE/app" "$DATA_TREE/user"
chown 0:0 "$DATA_TREE" "$DATA_TREE/net" "$DATA_TREE/app"
chown 1000:1000 "$DATA_TREE/user"
if [ "$KIND" = dev ]; then
  # The developer image starts with its network on (its Wi-Fi is in the system's connections), or the helper would turn it off.
  (umask 077; printf '{"on": true, "country": "%s"}\n' "$WIFI_COUNTRY" > "$DATA_TREE/net/state.json")
fi
data_start=$((files_start + FILES_SECTORS))
truncate -s $((DATA_SECTORS * SECTOR)) "$DATA_IMG"
# -m 2: about 5 MB of the 256 MB are kept for root (the helper's state files, an update's unpack, the network key) whatever the
# kiosk's user (user/, the saved setup) writes; the user may fill the rest (about 250 MB) and no more. No quota: not designed.
mke2fs -q -t ext4 -L "$DATA_LABEL" -m 2 -d "$DATA_TREE" "$DATA_IMG"
rm -rf -- "$DATA_TREE"
IMG=$WORK/image.img
truncate -s "$bytes" "$IMG"
printf 'label: dos\nlabel-id: 0x%s\nunit: sectors\n\nstart=%s, size=%s, type=c\nstart=%s, size=%s, type=83\nstart=%s, size=%s, type=c\nstart=%s, size=%s, type=83\n' \
  "$new_id" "$BOOT_START" "$BOOT_SECTORS" "$ROOT_START" "$root_sectors" "$files_start" "$FILES_SECTORS" "$data_start" "$DATA_SECTORS" | sfdisk -q "$IMG"
dd if="$BOOT_IMG" of="$IMG" bs=1M seek=$((BOOT_START / 2048)) conv=sparse,notrunc status=none
dd if="$ROOT_IMG" of="$IMG" bs=1M seek=$((ROOT_START / 2048)) conv=sparse,notrunc status=none
dd if="$FILES_IMG" of="$IMG" bs=1M seek=$((files_start / 2048)) conv=sparse,notrunc status=none
dd if="$DATA_IMG" of="$IMG" bs=1M seek=$((data_start / 2048)) conv=sparse,notrunc status=none
rm -f -- "$BOOT_IMG" "$ROOT_IMG" "$FILES_IMG" "$DATA_IMG"

say "compressing (several minutes)"
mode=644
[ "$KIND" = dev ] && mode=600
FINAL=$OUT/$NAME
chmod 600 "$IMG"
(umask 077; xz -T0 -c -- "$IMG" > "$WORK/image.img.xz")
(umask 077; printf '{ "kind": "%s", "lab": "%s", "base": "%s", "diskId": "%s", "bytes": %s }\n' "$KIND" "$VERSION" "$BASE_NAME" "$new_id" "$bytes" > "$WORK/build.json")
# Owner and mode are set inside the work folder, which only root can enter. Everything is first brought over under a
# ".part" name (this can fail: a full disk), then renamed; a failure removes ".part" files only, never an earlier build.
SUFFIXES=(.img .img.xz .packages.txt .json)
FROM=(image.img image.img.xz packages.txt build.json)
for i in "${!SUFFIXES[@]}"; do
  chown "$SUDO_UID:$SUDO_GID" "$WORK/${FROM[i]}"
  chmod "$mode" "$WORK/${FROM[i]}"
  PARTIAL+=("$FINAL${SUFFIXES[i]}.part")
  mv -fT -- "$WORK/${FROM[i]}" "$FINAL${SUFFIXES[i]}.part"
done
for suffix in "${SUFFIXES[@]}"; do
  mv -fT -- "$FINAL$suffix.part" "$FINAL$suffix"
done

say "done"
ls -l -- "$FINAL.img" "$FINAL.img.xz"
echo "Check it (no sudo):  node tests/pi-image.mjs $FINAL.img"
if [ "$KIND" = dev ]; then echo "PRIVATE: this image holds your Wi-Fi password. Never upload it."; fi
