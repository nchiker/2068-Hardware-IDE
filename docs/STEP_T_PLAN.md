# Step T: set up and update the Pi from the lab; GitHub builds the card (design, 2026-12-08, reviewed by Opus; nothing built)

Owner: "i want the network screen - I want the process to be as automated as possible. any other changes needed to make
this happen should be done. I want an easy way to update the machine once it is built." The user writes one image with
Imager and powers on; no terminal, no `sudo`. **Nothing here is tried on a Pi 400.**
Replaces decision 2 of `PI_CARD_BUILD_PLAN.md` (no network, update by copying a folder).

## Found while reading (each needs a change)
- The kiosk shows only the 2068 (`?appliance` hides the lab) and the pointer is blank: **nothing can be chosen on the Pi**.
- The browser's store is in memory under the overlay: every choice is lost at power-off.
- The kiosk user is in `netdev`; Debian's rules may let it change networks **and read the Wi-Fi password** (not checked).
- The build script wants 16 + 8 GB free and ARM64 emulation; GitHub's runners promise 14 GB and have real ARM64.

## What changes on the card
- **A fourth partition `TS2068DATA`, ext4, 256 MB** (the last one an MBR allows), `nodev,nosuid,noexec`, checked at start:
  | Folder | Owner, mode | Holds |
  |---|---|---|
  | `net/` | root, 700 | network switch, country, Wi-Fi name and key |
  | `app/` | root, 755 | updated copies of the lab, and which one starts |
  | `user/` | `ts2068`, 755 | the saved setup |
- **The boot partition is never written** by the Pi. Its lab is the factory copy. So a pulled plug cannot damage what boots.
- **In the system** (root's, read-only, never run from FAT or from an update): `/usr/lib/ts2068/start` (picks which lab
  copy to run; the kiosk service calls it), `helper` (root), a rule file for NetworkManager, the update public key,
  a system version number. Sources in `pi/system/`.
- `pi/labwc` takes the lab's folder from `$TS2068_APP`, not a fixed path. Super+T goes (`rc.xml`).

## The lab on the Pi, and the starting setup (T0)
- **F9** shows the whole lab over the 2068, F9 or Esc hides it. A 5-second "F9: lab" at power-on. The pointer shows while
  the lab is open (the blank cursor theme is dropped; CSS hides it otherwise: that this works in labwc is **unknown**).
- **Starting setup = the full machine**: `pi/full.ts2068.json`: * commands ROM, 4x, 512K, SCLD 2, Pi hardware, measured
  delays. 4x ran 1.5 times real speed on the Pi 400 (2026-12-02). Pins stay pretend (no `--gpio`).
- **Remembered without a button.** A choice the person makes (Machine tab menus, Stock machine, Open a machine file,
  sound, joystick, media) is saved at once. A demo or the 2nd machine saves nothing. Not kept: tape, cartridge, own ROM files.
- The page sends it to the bridge (`GET`/`POST`/`DELETE /pi/setup`); the bridge writes `user/setup.json` (temporary file,
  sync, rename). No root. A card without the partition (the developer card) uses `lab-setup.json` on the files partition:
  the name is too long for `c:`, so no 2068 program can reach it.
- At power-on: saved setup, else `ts2068-machine.json` on the boot partition, else the full machine.
- **"Starting setup"** button (Pi only): deletes the saved one and applies the full machine.
- **A bad one cannot lock anyone out:** at most 4 KB, checked by `configFromText` on write and read; invalid means the full
  machine and a message. The bridge counts starts of a saved setup that never reported 300 frames run; after two it is set
  aside. The lab itself does not depend on the 2068 running, so F9 always works.
- Updates and going back keep it: unknown fields are ignored, a value a version does not know falls back to the full machine.

## Who may do what (security)
- **The helper** is a root service on a socket `/run/ts2068/helper.sock` (group `ts2068`, caller's id checked). No `sudo`
  anywhere. Fixed verbs only: `hello`, `status`, `scan`, `join`, `net on|off`, `forget`, `check`, `install`, `back`,
  `factory`, `healthy`, `restart`. No verb takes a path, an address, a command or a file.
- The page reaches it through the bridge, `/pi/admin`: the rules `/pi/files` has (this computer's name, `X-TS2068`, own
  origin for changes; bridge on 127.0.0.1 only). SSIDs and release notes are shown as text only, never as HTML.
- **2068 programs and fetched text:** no register leads there. `w:` is https to public addresses only, the connection
  pinned to the checked address (`pi_net.py`), so it cannot reach 127.0.0.1. `n:` only passes blocks. `c:` is one folder.
- **Other machines:** with network on, the only service of ours is UDP 20680 (while programs may use it). No SSH; mask
  `avahi-daemon`; check on the Pi what else listens. **Other web sites:** none are open in the kiosk, and the rules above.
- **Whoever sits at the keyboard may change anything on the screen.** No password for it.
- If the `ts2068` account were taken over (through the browser), it could change network settings, switch lab versions
  among genuine ones and change the setup. It could not read the password, write root's files or install unsigned code.
- Kiosk user loses `netdev`; a rule denies it all of NetworkManager. The helper never logs a password or puts it on a
  command line (the journal is readable by `adm`).
- **The password** goes page, bridge, helper, once. Stored in `net/` as the derived WPA2 key where possible (WPA3 needs
  the words themselves); NetworkManager's copy is made in memory at each start. Readable by root, and by **anyone who takes
  the card out** and reads it on a Linux computer (not encrypted). Never on a FAT partition.

## T1: the Network screen
Lab tab **System**, shown only when the helper answers: Network, Update, About (versions, "system is read-only: yes").
- **Network: Off/On.** Off by default: radio blocked and wired off too. A cable then just works (DHCP).
- Wi-Fi: a list (name, strength, lock), Rescan; choose, type the password once, show/hide, Join. Typed keys stay in the
  lab (`aside` already keeps them from the 2068). One saved network; "Forget". Hidden and company (802.1X) networks: no.
- **Country** is asked before the first scan (the list is offered from the system's own table).
- Status line: off, joining, connected (name, Wi-Fi or cable, address), wrong password, no internet, clock not yet set.
  The Pi has no battery clock, so the time comes from the network; https fails until it does.
- Tick **"2068 programs may use it"**. The bridge turns `w:` and `n:` on and off while running; the page's switch follows.
- Input checks in the helper: SSID 1-32 bytes (written to the key file as byte numbers, so no name can add a line),
  password 8-63 printable characters or 64 hex, country two letters from the table.
- Removed in the same part: `pi-kit.mjs net`, the `ts2068-net` file, and `pi-kit.mjs machine` (the lab does both).

## T2: Update
- **From:** the latest published release of `nchiker/2068-Hardware-IDE` (drafts and pre-releases are not "latest").
  Assets: `update.json` (release number, size, SHA-256, system version needed, a line of notes), its signature, and
  `ts2068-lab-N.tar.gz`. Fixed https address inside the helper; no API key, no account.
- **Only on a press:** "Check", then "Install N". Network must be on.
- **Integrity:** Ed25519 signature over `update.json` (`ssh-keygen -Y verify`), key baked into the system; then size and
  SHA-256; only a higher number; unpack ordinary files and folders only, size limit, then `MANIFEST.sha256`.
- **Pulled plug:** unpack into a new folder in `app/`, sync everything, rename, then replace the one small state file
  (sync, rename). Before that last step the old copy starts; after it the new one. The running copy is never touched.
- **Kept:** current, previous, and the factory copy on the boot partition. Older ones are removed.
- **Does not start:** a new copy is "on trial". The page reports `healthy` after the 2068 has run and the System tab has
  heard the helper. No report in 90 s: back to the previous and the kiosk restarts. Two starts without one (power cuts):
  the same. "Go back" and "Factory version" buttons for a copy that starts but is wrong.
- A copy in `app/` is used only while the boot copy's version is the one it was installed over, so a kit copy wins.
- Setup, network and `c:` files are not touched.
- **Cannot be updated this way:** Pi OS, Chromium, kernel, helper, launcher, kiosk service, boot logo, the key. If
  `update.json` needs a newer system, the screen says "Needs a new card: write the new image". Writing a card **erases it**,
  `c:` files included: copy them off first (export to a USB stick is not designed). Pi OS and Chromium get no security
  patches until then; a release should be rebuilt on a newer base now and then.
- **A lost signing key** means every card needs a new image. Keep a copy off GitHub.

## T3: GitHub Actions builds the card
- **Runner:** `ubuntu-24.04-arm`: free for public repositories, 4 cores, 16 GB, 14 GB disk, `sudo` without password
  (GitHub's page, read 2026-12-08). Native, so no emulation. Time guessed at 15-30 minutes, **not measured**.
- **Build script:** skip the qemu check on an ARM64 host; `--work DIR` and lower space limits (set from a measured run; peak
  guessed about 9 GB as the images are sparse; real free space on that runner **unknown**); release number into the lab;
  the data partition and `pi/system`; NetworkManager off; Node passed through `sudo`. Local use stays as it is.
- **`tests/pi-image.mjs`** searches the image for this computer's login name; on a runner that is "runner", an ordinary
  word. In CI search `/home/runner` and the host name. New checks: partition 4, helper owner and mode, groups, rule file,
  no `sudo`, SSH masked, public key present, `full.ts2068.json` boots in the core.
- **Trigger:** by hand (`workflow_dispatch`) with a release number. Never on a pull request or an ordinary push.
- Steps: tests (core, bridge, helper, the staged lab in Chrome) - build - image checks - package - sign - **draft release**.
- **Nothing public before the owner's word.** A draft is seen only by people who can push. No workflow artifacts and no
  cache of the image (in a public repository, treat both as readable by others). Logs are public: print no secrets.
- **Publishing is the owner pressing "Publish release"**, after writing the draft's image to a spare card and running the
  checklist on a Pi; not before the owner says so. The image may include the Timex ROMs (owner, 2026-12-08,
  `PI_CARD_BUILD_PLAN.md`); the release text carries the Amstrad note (`roms/README.md`).
- Release files must each be under 2 GiB (the image is guessed about 1 GB compressed, **unknown**).
- `contents: write` only in the job that makes the draft; other actions pinned by commit.
- **Not tested by this:** booting. No emulator here stands in for a Pi 400.

## The developer card (user `biscuit`)
Gets **T0 only**, by `pi-kit.mjs copy`. Nothing is put into its system: T1 and T2 are tried on the spare card, from an
image GitHub builds, so the working card cannot be cut off.

## Tests
- **Here:** the helper with pretend `nmcli` and folders (every verb, bad input, no password in output or logs); update:
  bad signature, downgrade, path tricks, links, too big, **stop after every write step and start again**, fall-back; bridge
  routes refused without header or origin; saved setup, bad and half-written; browser test with real keys (F9, password
  keys never reach the 2068, a chosen setup comes back after a reload with an empty store);
- **On the Pi:** scan, join, wrong password, country, WPA2 and WPA3, cable, clock; password survives a pulled plug;
  `nmcli -s` as `ts2068` refused; listening ports; plug pulled during install; a deliberately broken release falls back;
  F9, pointer and keys; the owner's typed test with real keys and screens looked at.

## Build order (sizes are guesses, lines with tests)
1. **T0** F9, full machine, saved setup on the Pi. ~400. Tried at once on the owner's card.
2. **T3a** Actions builds today's image to a draft. ~200. Ends the hand-run `sudo` build. (Spare-card trial of it.)
3. **T1** data partition, launcher, helper, Network screen. ~900. Mid-step Opus review.
4. **T2** update, signing, T3b release files. ~700. End Opus review.
Docs to follow: `PI_CARD_BUILD_PLAN.md`, `NETWORK.md`, `PI_HARDWARE.md`, a one-page user quick start.

## Risks and unknowns
- Country set at run time (`iw reg set`) may not be enough for the Pi 400's Wi-Fi: **unknown**.
- Which NetworkManager rules Pi OS ships, and whether netplan overwrites our connection (look early in T1): **unknown**.
- The build in Actions: disk space, time, Ubuntu's tools on a Trixie file system: **unknown** until run.
- The first public image's system code can never be updated: get the helper and launcher right on a spare card first.

## Settled (review's advice, taken while the owner slept; reversible until an image is published)
1. **The signing key stays on the owner's computer**, never on GitHub. Claude runs the signing when the owner says
   "publish"; the owner types nothing. Two public keys go in the system (main and spare).
2. Updates are looked for only when "Check" is pressed.
3. With the network turned on, 2068 programs may use it; a tick turns that off.

## As reviewed (this section wins over the text above)
**A bad update can always be undone**
- `rc.xml` and `autostart` live in `/usr/lib/ts2068`, out of an update's reach. A fixed key, **Ctrl+Alt+Shift+F12**, asks
  the helper for the factory copy. A root step before the kiosk counts starts (the kiosk user cannot write `app/`).
- Only two copies: current and factory. One "Factory version" button. No "previous".
**Updates**
- GitHub holds no secret. The helper follows https redirects to any host (the signature does the checking).
- Unpack with `tarfile` `filter='data'`, plain files and folders only, limits on count and bytes; the helper picks the
  folder names. No `MANIFEST.sha256` (the signed SHA-256 covers it).
**Wi-Fi**
- Networks are read and joined by their bytes (`SSID-HEX`). Password: ASCII 32-126, 8-63, or 64 hex; backslash and end
  spaces escaped in the key file, and tested. One stored form: a root, mode 600 NetworkManager key file in `net/`,
  copied to `/run/NetworkManager/system-connections` at each start. No derived key.
- The deny rule for `nmcli` stays even with `netdev` gone. The kiosk user also loses `adm`, `lpadmin`, `cdrom`, `games`.
**Kiosk**
- A Chromium policy allows only `127.0.0.1:8068` (the manual and 2nd machine must not open windows that cannot be
  closed); `--disable-features=MediaRouter`; Bluetooth off; Chromium and the bridge restart in a loop.
**Data partition**
- The helper never opens anything in `user/` or on `c:`. Every `/pi/admin` request is a POST with the page's origin. It
  checks `mountpoint` before writing; a missing partition means "settings not kept". The quick start says: if a PC
  offers to format the card, say no.
**Saved setup:** no frame counter; F9 and "Starting setup" are enough.
**Actions:** builds, runs `tests/pi-image.mjs`, packages, drafts. No other tests there (no ARM64 test browser, and tests
run once, here). One job with `contents: write`.
