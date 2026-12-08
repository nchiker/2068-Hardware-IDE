# The automated Pi card build: plan for the owner's review (2026-12-07; nothing built)

Steps 2-3 of `PI_QUICKSTART_PLAN.md`. Result: one image file. The end user writes it with Raspberry Pi Imager, powers on,
and has a 2068 with a `c:` drive. No hand steps.

## How it is built
`sudo bash tools/pi-image-build.sh`, on this computer, no Pi and no card needed:
1. Fetch Raspberry Pi OS Lite 64-bit: one fixed release, checked against a SHA-256 kept in the repo.
2. Copy it to a larger image file and lay out three partitions.
3. Run `tools/pi-kiosk-setup.sh` inside the image (an ARM64 chroot through `qemu-user-static`).
4. Put the committed lab on the boot partition, check the image, compress it into `out/`.

Not chosen: copying the owner's card (carries Wi-Fi, keys and history); `pi-gen` (needs Docker, rebuilds the whole OS).
Needed once: `sudo apt install qemu-user-static`. I cannot type `sudo` passwords, so the owner runs the build.

## What is in the image
| Part | Contents |
|---|---|
| Boot, FAT, `bootfs` | Pi firmware, boot settings, `2068-Hardware-IDE/` (same files, `VERSION` and manifest as `pi-kit.mjs copy`, so the kit works on it) |
| System, ext4, `rootfs`, about 6 GB (size to be measured) | Pi OS, the added packages, the kiosk service, the logo; read-only by `overlayroot` |
| Files, FAT32, `TS2068FILES`, 1 GB | the 2068's `c:` files |

The partitions are in the image from the start, so nothing is shrunk later. The first-start stretching of the system
partition is turned off. Space on a larger card stays unused. A card of 8 GB or more (to be confirmed by the size).

**Setup script**, from `pi/card-settings.txt` and `STATUS.md` (2026-12-02):
- Packages: `labwc chromium foot seatd xdg-user-dirs fonts-dejavu-core plymouth swaybg overlayroot`.
- User `ts2068`, id 1000, no password. No first-start wizard, `cloud-init` off.
- `ts2068-kiosk.service` on, `getty@tty1` off, `.hushlogin`.
- Quiet boot lines, the `ts2068` Plymouth theme, boot image rebuilt, `overlayroot=tmpfs`.
- `/etc/fstab` line and folder for the files partition.
- Off: timed `apt` jobs, `man-db`, boot-time EEPROM update; `systemd-remount-fs` (it fails under the overlay).

## Two kinds of image, one script
| | Public (default) | Developer (`--dev`) |
|---|---|---|
| Network | none set up | Wi-Fi from a file the owner keeps outside the repo |
| SSH | off, no keys | on, the owner's public key, host keys made at build time |
| `sudo` | none | passwordless, for `pi-kit.mjs` |

A developer image is private and never uploaded.

## Checks
- **Automatic, without `sudo`** (`tests/pi-image.mjs`, reads the image file): partitions and labels, mount line, service
  on, overlay word, lab manifest; in the public image no Wi-Fi settings, keys, host keys, `sudoers` extras, password,
  or this computer's user name.
- **On the Pi 400, from a spare card** (the working card is not touched): developer image first, so I can check over
  `ssh`; then the public image. Owner: write, power on, logo then 2068, sound, keys, `SAVE "c:hi"`, pull the plug,
  `LOAD "c:hi"`, Super+T.

## Order of work
1. Setup and build scripts, developer image, automatic checks.
2. Trial on the Pi; fix.
3. Public image; trial; `docs/PI_CARD_BUILD.md` and `PI_QUICKSTART.md`; update `PI_HARDWARE.md` "Files on the Pi".
4. Publishing (only on the owner's word): a GitHub release (2 GB a file at most) and "Use custom" in Imager.

Removed in the same work, as the image replaces them: `tools/pi-files-partition.sh`, `pi/card-settings.txt`.
Built by one Sonnet builder. Reviews by Opus only after asking the owner.

## Not known until tried
- How this Pi OS release stretches the system partition and sets the partition id on first start.
- Whether the boot image rebuilds correctly in the chroot (kernel version is not the building computer's).
- Compressed size; whether it fits one GitHub release file.
- Whether Imager can list "TS2068 Lab" by name from our own catalogue, and what the user must set for that.
- Pi 4 and Pi 5: should work, not tried.

## Limits of the image
- The keyboard layout is fixed to US (`pi/labwc/environment`).
- Lab settings are forgotten at power-off; `c:` files are kept.
- Updating: replace `2068-Hardware-IDE/` on the boot partition. System changes need a new image.

## For the owner to decide
1. **Spare card:** is there a second card (8 GB or more) for the trials?
2. **Public image without network or SSH:** recommended. An end user then updates by copying the folder.
3. **Publishing the Timex ROMs inside an image:** they are already in the public repo, but the terms are unsettled
   (`roms/README.md`). Steps 1-3 do not depend on it.
4. **Name list in Imager:** recommended to leave for later; "Use custom" works with the file alone.
