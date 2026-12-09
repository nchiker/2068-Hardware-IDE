# The automated Pi card build: plan (2026-12-07; step 1 built and reviewed 2026-12-08, never run with root, nothing tried on a Pi 400)

Steps 2-3 of `PI_QUICKSTART_PLAN.md`. Result: one image file. The end user writes it with Raspberry Pi Imager, powers on,
and has a 2068 with a `c:` drive. No hand steps. Reviewed by Opus (`PI_CARD_BUILD_REVIEW.md`; all findings are in here).

## How it is built
`sudo bash tools/pi-image-build.sh`, on this computer, no Pi and no card needed:
1. Fetch Raspberry Pi OS Lite 64-bit: one fixed release, checked against a SHA-256 kept in the repo. Every build starts
   from a fresh copy of it; a developer image is never turned into a public one.
2. Copy it to a larger image file and make the four partitions (step T1: the fourth is `TS2068DATA`). Set a new disk id on purpose and write it into
   `cmdline.txt` and `fstab`. Grow the system file system (`resize2fs`). Remove ` resize` from the boot line (that word
   stretches the system partition and changes the disk id at first start).
3. Mount the boot partition inside the image at `/boot/firmware` **before** any package step (otherwise the new boot
   image is silently written to the wrong place and the card starts writable).
4. Run `tools/pi-kiosk-setup.sh` inside the image (ARM64 chroot through `qemu-user-static`, clean environment `env -i`).
   `MODULES=most` while building, then `update-initramfs -u -k all`.
5. Put the committed lab on the boot partition.
   The image takes the lab setup the same way as the card (2026-12-08): `ts2068-machine.json` on the boot partition
   (the kit's `machine` command is gone since step T1: the lab keeps a chosen setup itself).
6. Clean up: stock `resolv.conf`; empty `/var/log`, `/var/cache/apt`, `/tmp`; zero the free space (`zerofree`).
7. Check the image, compress it into `out/`, save the installed package list beside it.

Not chosen: copying the owner's card (carries Wi-Fi, keys and history); `pi-gen` (needs Docker, rebuilds the whole OS).
Needed once: `sudo apt install qemu-user-static zerofree`. The owner runs the build (it needs `sudo`).

**GitHub builds it too (step T3a, 2026-12-09; not run yet).** `.github/workflows/card.yml`, started by hand, runs this script on GitHub's ARM64 runner (no emulation: the qemu check is skipped on an ARM64 computer; `--work`, `--work-free-gb`, `--out-free-gb` set the folder and the free space wanted), checks the image with `tests/pi-image.mjs` and leaves a draft release. Nothing is published until the owner presses "Publish release". Local use of the script is unchanged.

## What is in the image
| Part | Contents |
|---|---|
| Boot, FAT, `bootfs` | Pi firmware, boot settings, `2068-Hardware-IDE/` (same files, `VERSION` and manifest as `pi-kit.mjs copy`, so the kit works on it). Read-only in the public image |
| System, ext4, `rootfs`, measured use plus a margin | Pi OS, the added packages, the kiosk service, the logo; read-only by `overlayroot` |
| Files, FAT32 (type `0c`), `TS2068FILES`, 1 GB | the 2068's `c:` files; checked at start (`fstab` pass 2) |
| Settings, ext4, `TS2068DATA`, 256 MB, about 5 MB reserved for root (`mke2fs -m 2`; the kiosk user's `user/` may use the rest, no quota) (step T1) | `net/` (root, 700: network switch, country, the Wi-Fi key file), `app/` (root: updated labs, T2), `user/` (the kiosk user: the saved setup, the 2068-programs switch). `fstab`: `defaults,nofail,nodev,nosuid,noexec`, pass 2; the helper and the bridge write only while it is a mount point |

The whole image stays under 7.0 GB, for an 8 GB card. Space on a larger card stays unused. Cards written from one image
share a disk id; that matters only with two of them in one Pi.

## Setup script
- Packages: `labwc chromium adwaita-icon-theme foot seatd xdg-user-dirs fonts-dejavu-core plymouth swaybg iw overlayroot`.
- User: rename the stock first user to `ts2068` (id 1000; look in the image's `passwd` first). Groups: the working card's less `adm cdrom games netdev lpadmin` (step T1: `dialout audio video plugdev users gpio i2c spi render input`), password locked.
- Step T1 (`STEP_T_PLAN.md`; **not tried on a Pi 400**; security review fixes in step T part 3a: the card's `rc.xml` has no `<default />` and so no terminal or Exit key, an empty `menu.xml`, no `foot` in the image, the kiosk service `Restart=always`, the settings partition ordered before helper and kiosk, the helper sandboxed by its unit, the polkit rule `00-ts2068.rules`, Chromium `DeveloperToolsAvailability` and `PrintingEnabled=false`): root's files in `/usr/lib/ts2068` (`start` the launcher, `helper`, `ask`, `labwc/` with the card's `rc.xml` (no terminal key; Ctrl+Alt+Shift+F12 asks the helper for the factory lab), `autostart`, `environment`); `ts2068-helper.service` (root, socket `/run/ts2068/helper.sock`, group `ts2068`); a polkit rule denying the kiosk user NetworkManager; a Chromium policy opening only `127.0.0.1:8068`; Bluetooth masked and `dtoverlay=disable-bt`; NetworkManager on, the network off until the lab's System tab turns it on.
- Purge `cloud-init` (left on, it makes a `pi` user with `sudo` at every start). Mask `userconfig`.
- `ts2068-kiosk.service` on, `getty@tty1` masked, `.hushlogin`.
- `plymouth-quit.service.d/retain.conf` (`plymouth quit --retain-splash`), so the logo stays until the kiosk draws.
- Quiet boot lines, the `ts2068` Plymouth theme, `overlayroot=tmpfs`.
- Write a machine id (new each build). Without it every start counts as the first: new SSH keys, resize jobs.
- `/etc/fstab` line and folder for the files partition.
- Off: timed `apt` jobs, `man-db`, boot-time EEPROM update, `rpi-resize`, `systemd-remount-fs` (fails under the overlay).
- Time zone UTC, locale as stock, keyboard US.
- `srvrkeys:none` in `pi/labwc/environment`: Ctrl+Alt+F1-F4 (2068 keys here) must not switch to a login console. This
  also applies to the working card at its next `pi-kit.mjs copy`.

## Two kinds of image, one script
| | Public (default) | Developer (`--dev`) |
|---|---|---|
| Host name | `ts2068` | `ts2068-dev` (so its key does not clash with the working card's) |
| Network | none set up | Wi-Fi from a file the owner keeps outside the repo: root, mode 600, country set, radio unblocked |
| SSH | off, no keys, no key generation | on, the owner's public key, host keys made at build time |
| `sudo` | none | passwordless, for `pi-kit.mjs` |
| Boot partition | read-only | writable, for the kit |

The developer image holds the Wi-Fi password: its name says `PRIVATE`, mode 600, never uploaded.

## Checks
**Automatic, without `sudo`** (`tests/pi-image.mjs`, with `mtools`, `debugfs`, `lsinitramfs`; skips with a message when
no image is built):
- Partitions, labels, types; ext4 as large as its partition; size under 7.0 GB.
- `root=PARTUUID` and `fstab` match the disk id; no ` resize`; machine id set.
- **Both boot images (`initramfs8`, `initramfs_2712`) hold the overlayroot script and the `ts2068` theme**, not only the
  word on the boot line.
- Service on, `User=` is id 1000, `userconfig` masked, no `cloud-init`; lab manifest; says whether ROMs are inside.
- Public image: no Wi-Fi settings (`netplan`, NetworkManager, `wpa_supplicant`, `user-data`, `network-config`), keys,
  host keys, `sudoers` extras or password. The **whole raw image**, free space included, is searched for this computer's
  login name, home path and host name, the owner's public key, the Wi-Fi name and password (read from the owner's file,
  never printed) and the working card's user name.

**On the Pi 400, from the spare card** (the working card is not touched):
- Developer image, over `ssh`: `findmnt /` is `overlayroot`; no failed services; partitions and ids unchanged after the
  first start; same host key after two restarts; a file written to `/` is gone after a power cut.
- Public image, the owner: write, power on, logo then 2068, sound, keys, Ctrl+Alt+F1 stays in the 2068,
  `SAVE "c:hi"`, pull the plug, `LOAD "c:hi"`, Super+T and `findmnt /`.

## Order of work
1. Setup and build scripts, developer image, automatic checks.
2. Trial on the Pi; fix.
3. Public image; trial; `docs/PI_CARD_BUILD.md` and `PI_QUICKSTART.md`; update `PI_HARDWARE.md` "Files on the Pi".
4. Publishing (only on the owner's word): a GitHub release (2 GB a file at most) and "Use custom" in Imager.

Removed in the same work, as the image replaces them: `tools/pi-files-partition.sh`, `pi/card-settings.txt`.
Built by one Sonnet builder. Reviews by Opus only after asking the owner.

## Not known until tried
- Whether the boot image rebuilds correctly in the chroot.
- The stock image's users (the first-user rename is from `pi-gen`'s notes, not seen in the image).
- Image and compressed sizes; whether it fits one GitHub release file.
- Pi 4 and Pi 5: should work, not tried.

## Limits of the image
- The keyboard layout is fixed to US.
- Lab settings are forgotten at power-off; `c:` files are kept.
- Updating (step T2, `STEP_T_PLAN.md`; **not tried on a Pi 400**): the lab's System > Update screen (Check, Install N, Factory version) installs a signed release into the settings partition's `app/`; the boot partition is never written. Copying `2068-Hardware-IDE/` onto the boot partition (the kit) still works and wins over an older update. System changes (Pi OS, Chromium, the helper, the keys) need a new image. The release is built as a draft by the workflow (`--release N`, `update.json`, `ts2068-lab-N.tar.gz`) and signed by hand later (`docs/RELEASING.md`). A one-page start for a person with a card: `docs/PI_QUICKSTART.md`.

## Owner's decisions (2026-12-07)
1. A spare SD card is there for the trials.
2. ~~The public image has no network and no SSH; it is updated by copying the folder.~~ Replaced (2026-12-08, `STEP_T_PLAN.md`): the network is off until the person turns it on in the lab (System tab, step T1); no SSH; updates in step T2 (built, not tried on a Pi 400).
3. **A published image may include the Timex ROMs** (owner, 2026-12-08; terms: `roms/README.md`).
4. A named entry in Imager's list is left for later; "Use custom" with the image file for now.
