# Review of `PI_CARD_BUILD_PLAN.md` (2026-12-07; nothing built)

Sources: the plan and the files it names; the working Pi 400 card, read over `ssh` (configuration only); Raspberry Pi's
`pi-gen` repository and the Imager documentation. **Verified** = seen in a file, on the card or in a primary source.
**Inferred** = follows from what was seen; not tried. The owner's decisions are not reopened.

## 1. Read-only can fail silently, and the checks would still pass (serious)
**What goes wrong.** `overlayroot=tmpfs` on the boot line does nothing unless the initramfs on the boot partition holds
the overlayroot script. If the rebuilt initramfs does not reach the boot partition, the card boots read-write. Pulling
the plug is then unsafe, and the planned check ("overlay word") still passes.
**Evidence.** Verified: the hook that copies the initramfs to the boot partition
(`/etc/initramfs/post-update.d/z50-raspi-firmware`) skips its "is `/boot/firmware` mounted?" test when `ischroot` is
true. It then writes `initramfs8` and `initramfs_2712` into whatever folder is at `/boot/firmware`, with no error. On
the working card, `/etc/initramfs-tools/initramfs.conf` has `MODULES=dep`. Inferred: in a chroot, `mkinitramfs` with
`MODULES=dep` usually cannot work out the root device and stops ("workaround is MODULES=most"). Verified: the working
card's `initramfs8` contains `scripts/init-bottom/overlayroot` and `usr/share/plymouth/themes/ts2068/*`.
**Change.**
- Mount the image's boot partition at `<root>/boot/firmware` before any `apt` or `update-initramfs` step.
- During the build, set `MODULES=most` in a `conf.d` file, and remove that file afterwards.
- Run `update-initramfs -u -k all`.
- Image check: take `initramfs8` and `initramfs_2712` off the boot partition (`mcopy`), list them with `lsinitramfs`
  (both tools are on this computer), and require the overlayroot script and the `ts2068` theme in each.
- Pi check: `findmnt /` shows `overlayroot`, and a file written to `/` is gone after a power cycle.

## 2. Every boot of the image counts as a "first boot"
**What goes wrong.** The overlay never saves `/etc/machine-id`, so systemd runs its first-boot units at every start.
In the developer image, `regenerate_ssh_host_keys.service` deletes the build-time host keys and makes new ones on every
boot. After the first `pi-kit.mjs copy` (which restarts the Pi), the kit stops with "identity key has changed". That
blocks the trial in step 2. `rpi-resize.service` (grow the file system, `fstrim`) and `systemd-firstboot.service` also
run on every boot.
**Evidence.** Verified:
- `pi-gen`'s `export-image/05-finalise/01-run.sh` writes `uninitialized` to `/etc/machine-id`.
- On the card, `regenerate_ssh_host_keys`, `sshd-keygen`, `rpi-resize` and `systemd-firstboot` all have
  `ConditionFirstBoot=yes`. `regenerate_ssh_host_keys` runs `rm -f /etc/ssh/ssh_host_*_key*` then `ssh-keygen -A`.
  `/etc` is writable under the overlay.
- `pi-kit.mjs` uses `StrictHostKeyChecking=accept-new` and stops on a changed key.
- The working card does not have this problem: its machine-id was saved before the overlay was turned on.

Inferred: the effect on a booted image (not tried).
**Change.** Write a machine-id at build time (a new one for each build; it holds nothing personal). Also disable
`rpi-resize` and, in the public image, `regenerate_ssh_host_keys`.
- Image check: the machine-id is set.
- Pi check: the host key fingerprint is the same after two restarts.

## 3. Partition stretching, the partition id and the file system size
**What goes wrong.** In this release, the stretch at first start is triggered by the word ` resize` on the boot line.
The same word also triggers the new random disk id. Removing the word, as planned, means no stretch, but also no new
disk id. A different risk: if the build writes a new partition table, the disk id changes, and the
`root=PARTUUID=...` on the boot line and the `/etc/fstab` lines stop matching. The card then does not boot, or boots
without `/boot/firmware`, which leaves a black screen because labwc reads its settings from there. Separately, the
stock ext4 file system is small and only grows at first start, so the build has to grow it itself.
**Evidence.** Verified:
- `pi-gen`'s `stage1/00-boot-files/files/cmdline.txt` ends with `resize`.
- On the card, the initramfs scripts `local-premount/resize_early` (parted `resizepart 2` to the end of the disk) and
  `local-bottom/set_partuuid` (new disk id, rewrites `fstab` and `cmdline.txt`) both do nothing unless ` resize` is on
  the boot line. `set_partuuid` also removes the word afterwards.
- The card's `cmdline.txt` and `fstab` name the partitions by `PARTUUID`.
- `rpi-resize.service` grows the file system through `systemd-growfs-root` on the first boot.

**Change.**
- Remove ` resize`.
- Set the disk id on purpose (`sfdisk --disk-id`, new for each build), then rewrite `cmdline.txt` and `fstab` to match.
- Run `resize2fs` on partition 2 in the build, before installing packages.
- Image checks: ` resize` is absent; `root=PARTUUID` and every `PARTUUID` in `fstab` equal the image's disk id;
  partition 3 is type `0c`; the ext4 size equals partition 2.
- Pi check: `lsblk` sizes and `PARTUUID`s are the same after the first start.
- Say in the docs that every card written from one image has the same disk id. That matters only if two such cards
  are in one Pi.

## 4. Personal data can stay in the public image's free space
**What goes wrong.** The planned checks read files. Deleted files (apt downloads, a host `resolv.conf` copied in for
DNS, temporary files, anything left from a developer build) stay in the free blocks of the ext4 and FAT file systems.
They survive compression and are readable from the published image.
**Evidence.** Verified: `pi-gen` empties `/var/log/*` and runs `fstrim`, or `zerofree` as a fallback, before export.
The plan has no such step. Verified: the working card keeps its Wi-Fi in `/etc/netplan/90-NM-*.yaml` (NetworkManager
through netplan), not only in NetworkManager's own folder. Verified on the card: apt's history records
`Requested-By: <user> (<uid>)` when it is run through `sudo`.
**Change.**
- Build each public image from a fresh copy of the stock image. Never turn a developer image into a public one.
- Run the chroot with a clean environment (`env -i`).
- Restore the stock `resolv.conf`, and empty `/var/log`, `/var/cache/apt` and `/tmp`.
- Zero the free space (`zerofree`, which needs `apt install zerofree`, or `fstrim` on the loop device).
- Image check, on the whole decompressed image as raw bytes: none of
  - this computer's login name, home path or host name;
  - the owner's public key text;
  - the Wi-Fi name and password, read from the owner's file when the check runs and never printed;
  - the working card's user name.
- Look for Wi-Fi in `/etc/netplan`, `/etc/NetworkManager/system-connections`, `wpa_supplicant.conf` and the boot
  partition's `user-data` and `network-config`.

## 5. The user: the stock image already has user 1000, and groups are missing
**What goes wrong.** "User `ts2068`, id 1000" made with `useradd -u 1000` fails if the stock image already has a
first user. Also, a new user is not in the groups the working card's user has. `seatd` runs on the card and its socket
is open only to the `video` group, so labwc, sound, the game pad and GPIO may behave differently from the working card.
**Evidence.** Verified:
- `pi-gen`'s README: the first user "only exists during the image creation process" and is renamed at first boot.
  Not seen in the actual image.
- On the card: `seatd` is enabled and active; `/run/seatd.sock` is `root:video 0770`.
- The working card's user is in `adm dialout cdrom sudo audio video plugdev games users netdev gpio i2c spi render input
  lpadmin`, which is cloud-init's `default_user` group list in `/etc/cloud/cloud.cfg`.

**Change.**
- Look in the stock image's `passwd`. If user 1000 exists, rename it (`/usr/bin/rename-user` is there, or `usermod -l`,
  `groupmod -n`, move the home folder).
- Give it the same groups as the working card's user, without `sudo` in the public image.
- Lock the password (`!`), rather than leaving it empty.
- Check that the service's `User=` exists with id 1000 (`fstab` uses `uid=1000`).

## 6. Missing from the setup list (the working card has these)
- **`/etc/systemd/system/plymouth-quit.service.d/retain.conf`**
  (`ExecStart=-/usr/bin/plymouth quit --retain-splash`). Verified on the card. It is not in `card-settings.txt` or the
  plan. Without it, the logo is likely to give way to black or console text before labwc paints (inferred).
- **Host name.** The working card is `ts2068`, set by Imager. The image keeps the stock name, so the developer image
  will not answer at `ts2068.local`. If it is given the same name, its new host key clashes with the working card's
  entry in `known_hosts`, and `pi-kit` stops. Give the developer image its own name, or use a separate `known_hosts`.
- **Cloud-init and the first-user wizard.** Verified: cloud-init is enabled on the working card, and
  `userconfig.service` is masked. If cloud-init is left on in the image, it treats every boot as a new instance (its
  state is lost with the overlay) and creates `pi` with passwordless `sudo` (verified in `cloud.cfg`). Purge it, or
  create `/etc/cloud/cloud-init.disabled`, and mask `userconfig`. Check both in the image.
- **Mask, rather than disable, `getty@tty1`.** Do not copy the card's leftover
  `getty@tty1.service.d/autologin.conf`, which logs in the old user automatically.
- **Time zone, keyboard, locale.** Imager set US keyboard and New York time on the working card. The image keeps the
  stock values. The kiosk's keyboard comes from `pi/labwc/environment`, so only the console and file times change.
  Decide the values and write them down.
- **Developer Wi-Fi** (inferred): the connection file must be owned by root with mode 600, or NetworkManager ignores
  it. The Wi-Fi country must be set and the radio unblocked: the card keeps `rfkill` state for `wlan`, and Imager put
  `cfg80211.ieee80211_regdom` on its boot line.

## 7. Image size against real "8 GB" cards
**What goes wrong.** 0.5 + 6 + 1 GB is about 7.5 GB. Many "8 GB" cards hold less than that. Imager also writes every
byte of the image, zeros included, so a large image is slow to write and to verify.
**Evidence.** Verified: the Imager documentation gives no size check except in its counterfeit-card mode. The working
card uses 5.0 GB, including its apt downloads and history. Inferred: a clean system needs less.
**Change.** Size partition 2 to the measured use plus a margin; nothing grows on a read-only system. Add a check that
the whole image is under, for example, 7.0 GB, or say "16 GB card".

## 8. Power cuts and the two FAT partitions
**What goes wrong** (inferred).
- Linux marks a FAT partition dirty while it is mounted for writing. `TS2068FILES` has check number `0` in `fstab`,
  so after a cut during a save it is never repaired.
- In the public image the Pi never needs to write to `/boot/firmware`, but it is mounted for writing.

**Change.** Use `fstab` pass `2` for `TS2068FILES`; `dosfstools` is on the card. Mount `/boot/firmware` `ro` in the
public image only: updates are copied from another computer (owner's decision 2), and the kit needs it writable only
in the developer image.

## 9. Ctrl+Alt+F1-F4 can leave the kiosk
**What goes wrong** (inferred; not tried). The lab maps Ctrl to SYMBOL SHIFT, Alt to EXTEND and F1-F4 to LOAD, RUN,
LIST and SAVE (`app/pc-keyboard.js`, verified). wlroots compositors switch the console on Ctrl+Alt+Fn, so the 2068
disappears behind a login prompt. The working card has the same problem.
**Change.** Add `srvrkeys:none` to `XKB_DEFAULT_OPTIONS` in `pi/labwc/environment`, and/or set `NAutoVTs=0`. Add the
keys to the owner's trial.

## 10. Smaller gaps
- **Package versions float.** Only the base image is fixed; `apt` installs whatever is current. Save the
  `dpkg -l` list next to each image, so the trial image and the published image are known to be the same.
- **Imager** (verified in the Imager documentation): "Use custom" takes `.img`, `.wic`, `.zip`, `.gz`, `.xz` and
  `.zst`. The customisation tab appears only for images that declare support, so "Use custom" probably offers none.
  For the later catalogue, leave out `init_format`, so users are not offered Wi-Fi or user settings that the image
  ignores.
- **The developer image file holds the Wi-Fi password.** It is written by root into `out/`, next to the public image.
  Give it mode 600 and an unmistakable name. Publishing takes only the checked public file.
- **The ROMs.** The image's lab folder is the `pi-kit` folder, so it includes `roms/`. Add a check line that says
  whether ROMs are inside, so the publishing step meets decision 3 rather than skipping it.
- **`tests/pi-image.mjs`** must skip, with a message, when no image has been built, so `--all` still passes. It reads
  partitions without `sudo` through `mtools` and `debugfs` (`img?offset=`); both are installed here.
- **Host needs** (verified on this computer): `qemu-user-static` is not installed (candidate 8.2.2), and `zerofree`
  is not installed. `mtools`, `debugfs`, `lsinitramfs`, `parted`, `sfdisk`, `xz` and `zstd` are.
- **Pi trial list to add:**
  - developer image, over `ssh`: `findmnt /`, `systemctl --failed`, the same host key after two restarts, `lsblk`
    and `PARTUUID` unchanged after the first start, a file in `/` gone after a cut;
  - public image, the owner through Super+T: `findmnt /` shows `overlayroot`.

## What was verified and what was not
- **Verified:** `pi-gen` (machine-id, `resize` on the boot line, first-user rename, cleanup); the Imager
  documentation; and on the card, the initramfs scripts, the units, the firmware hook, the `seatd` socket, the user's
  groups, the drop-ins, the netplan files, the initramfs contents and the apt history field.
- **Inferred, not tried:**
  - how a booted image behaves with an `uninitialized` machine-id under the overlay;
  - `MODULES=dep` failing in a chroot;
  - the console switch on Ctrl+Alt+Fn;
  - the FAT dirty flag;
  - sizes of real 8 GB cards.
- **Not looked at:** the card's Wi-Fi files, passwords, keys and the backup image, as the brief required.
