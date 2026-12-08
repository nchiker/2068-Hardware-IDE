#!/bin/bash
# A step of building a Pi card (docs/PI_CARD_BUILD.md): the partition the 2068's c: files are kept on.
# Shrinks the system partition by 1 GiB, makes a FAT32 partition TS2068FILES there, and tells the Pi to mount it.
# Run it on the building computer, with the card in a reader, after the Pi has started from the card once (that first
# start stretches the system partition over the whole card, so there is nowhere to put this before).
#
#   bash tools/pi-files-partition.sh --plan /dev/sdX     shows what it would do; changes nothing
#   sudo bash tools/pi-files-partition.sh /dev/sdX       does it; run again on a finished card it changes nothing
#
# It does not back the card up: copy a card you care about first.
set -euo pipefail

LABEL=TS2068FILES
MOUNT_AT=/mnt/ts2068-files          # pi/labwc/autostart names the same folder
SIZE=2097152                        # sectors: 1 GiB
ALIGN=2048
FSTAB_LINE="LABEL=$LABEL $MOUNT_AT vfat uid=1000,gid=1000,umask=022,flush,nofail 0 0"
PATH=$PATH:/usr/sbin:/sbin

stop() { echo "STOP: $*" >&2; exit 1; }

PLAN=
if [ "${1:-}" = --plan ]; then PLAN=1; shift; fi
[ $# = 1 ] || stop "usage: pi-files-partition.sh [--plan] /dev/sdX"
CARD=$1
[ -r "$CARD" ] || [ -n "$PLAN" ] || stop "cannot read $CARD (run it with sudo)"

# The table as "number start size type", read from the card itself (or, for --plan without sudo, from the kernel).
table() {
  if [ -r "$CARD" ]; then
    sfdisk -d "$CARD" | sed -n 's/^.*[^0-9]\([0-9]\) : start= *\([0-9]*\), size= *\([0-9]*\), type=\([0-9a-f]*\).*$/\1 \2 \3 \4/p'
  else
    lsblk -rnbo PARTN,START,SIZE,PARTTYPE "$CARD" | awk 'NF == 4 { sub(/^0x/, "", $4); print $1, $2, $3 / 512, $4 }'
  fi
}
mapfile -t parts < <(table)

if [ ${#parts[@]} = 3 ]; then
  echo "the card already has a third partition"
  DONE=1
else
  [ ${#parts[@]} = 2 ] || stop "expected a card with two partitions, found ${#parts[@]}"
  read -r n1 _ _ type1 <<< "${parts[0]}"
  read -r n2 start2 size2 type2 <<< "${parts[1]}"
  [ "$n1" = 1 ] && [ "$n2" = 2 ] && [ "$type1" = c ] && [ "$type2" = 83 ] || stop "this is not a Raspberry Pi OS card (a FAT boot partition, then Linux)"
  end2=$((start2 + size2))
  start3=$(((end2 - SIZE) / ALIGN * ALIGN))
  new2=$((start3 - start2))
  size3=$((end2 - start3))
  echo "system partition: $size2 sectors now, $new2 after"
  echo "files partition:  starts at $start3, $size3 sectors, FAT32 $LABEL"
  DONE=
fi
echo "mount line:       $FSTAB_LINE"
[ -z "$PLAN" ] || exit 0

[ "$(id -u)" = 0 ] || stop "run it with sudo"
[ -b "$CARD" ] || stop "$CARD is not a disk"
[ "$(lsblk -dno RM "$CARD" | tr -d ' ')" = 1 ] || stop "$CARD is not a removable disk"
partition() { lsblk -rnpo NAME,PARTN "$CARD" | awk -v n="$1" '$2 == n { print $1 }'; }
unmount_card() {
  local p
  for p in $(lsblk -rnpo NAME "$CARD" | tail -n +2); do
    if findmnt -rn -S "$p" > /dev/null; then umount "$p"; fi
  done
}
unmount_card
[ "$(blkid -p -o value -s LABEL "$(partition 1)")" = bootfs ] || stop "partition 1 is not called bootfs"
[ "$(blkid -p -o value -s LABEL "$(partition 2)")" = rootfs ] || stop "partition 2 is not called rootfs"

if [ -z "$DONE" ]; then
  rc=0; e2fsck -f -p "$(partition 2)" || rc=$?
  [ $rc -le 1 ] || stop "the system partition has errors (e2fsck $rc); nothing was changed"
  resize2fs "$(partition 2)" "${new2}s"
  echo ",$new2" | sfdisk --no-reread -N 2 "$CARD"
  echo "$start3,$size3,c" | sfdisk --no-reread --append "$CARD"
  partprobe "$CARD"; udevadm settle; unmount_card
  mkfs.vfat -F 32 -n $LABEL "$(partition 3)"
  e2fsck -f -n "$(partition 2)"
else
  [ "$(blkid -p -o value -s LABEL "$(partition 3)")" = $LABEL ] || stop "the third partition is not $LABEL"
fi

unmount_card
at=$(mktemp -d)
trap 'umount "$at" 2> /dev/null || true; rmdir "$at" 2> /dev/null || true' EXIT
mount "$(partition 2)" "$at"
mkdir -p "$at$MOUNT_AT"
grep -q "LABEL=$LABEL " "$at/etc/fstab" || printf '%s\n' "$FSTAB_LINE" >> "$at/etc/fstab"
umount "$at"
sync
echo "DONE"
