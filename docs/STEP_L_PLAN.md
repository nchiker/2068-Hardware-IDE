# Step L: Pi 400 trial kit (plan, 2026-12-07; reviewed and cut down the same day; built the same day, L1-L3, see `STATUS.md`; **not tried on a Pi 400**)

Goal (`RUNBOOK_AY_FN_DEMOS.md` stage 4): the owner's first Pi session with this build is mostly watching and listening.
No new machine hardware, so no FPGA note, demo or speed test is owed. **No change to the app, the OS, the boot logo, the
overlay setting, `config.txt`, `cmdline.txt` or any systemd unit file.** The one kiosk change is two lines in
`pi/labwc/autostart` (section 4).

**The owner is not a Linux operator.** What must not happen: a kiosk left black or unbootable, the working copy on the
card lost, a debug port left open, a session spent on something that only fails on the Pi. So: the smallest kit that
copies, restores, measures and lets him watch; every "off" is a reboot (the path the Pi takes every day); the copy that
works today is kept on the card for good.

## 1. What is known and what is not
Recorded in `STATUS.md` as seen on the Pi on 2026-12-02 (the card may have changed since; `check` looks again):
Pi OS Lite (Debian 13); `ts2068-kiosk.service` runs `labwc` as the user (`PAMName=login` on tty1); the system is
read-only (overlayroot), so only the FAT partition keeps changes; temporary passwordless `sudo` is on the card; Super+T
opens `foot`; sound was clean with the 5-frame margin; a debug port on the kiosk's Chromium through an ssh tunnel worked
once. The card's copy of the lab is from 2026-12-02 or a little later (6.5 MB); it has **not** had the E2 `autostart`
(`--files`, `STATUS.md` E2: "the kiosk's autostart is unchanged"), so the first `copy` brings everything from D2 to K.

**Where the kiosk reads its settings (settled from the files).** `STATUS.md` (Pi section, 2026-12-02) first lists
`~/.config/labwc/rc.xml` and `autostart`, then, after the pointer work, says the kiosk reads them from the card with
`labwc -C /boot/firmware/2068-Hardware-IDE/pi/labwc`; commit `20d13f9` ("kiosk settings moved into pi/") is that move,
and the files in `pi/labwc/` use absolute `/boot/firmware/2068-Hardware-IDE/...` paths for that reason. `PI_HARDWARE.md`
"Files on the Pi" step 3 ("copy the new `autostart` to `~/.config/labwc/autostart`") was written in E2 on 2026-12-04 and
is the stale one. So: copying the folder is enough; `check` still confirms the `-C` path (U2) because the card is not
under version control. L3 corrects `PI_HARDWARE.md` step 3 now, not after the session.

**Unverified** (the builder writes the checks, the first session answers them; nothing below may be written as fact):

| # | Unverified | What the kit does about it |
|---|---|---|
| U1 | `/boot/firmware` is FAT32, mounted read-write, with enough free | `check` reads `findmnt` and `df`; stops if not `vfat`, not `rw` or too little space. Never remounts |
| U2 | The service still uses `-C .../pi/labwc` | `check` reads `systemctl cat ts2068-kiosk`; stops if the `-C` path is not there |
| U3 | `sudo -n` still works | `check`; stops with that message |
| U4 | Stopping and starting `ts2068-kiosk` ends the old labwc, Chromium and bridge and brings the screen back (`PAMName=login` may put them in a login session outside the unit) | used **only** to turn debugging on (section 4); every other restart is a reboot. If the page is not back in 60 s: reboot |
| U5 | `ss`, `sha256sum`, `tar`, `python3`, `vcgencmd` exist on Lite | `check` lists what is missing; only `vcgencmd` may be missing |
| U6 | Folder renames on the card's FAT behave as here | `sha256sum -c` after the swap, not only before |
| U7 | The kiosk's Chromium listens for debugging on loopback only (Chromium may ignore `--remote-debugging-address` outside headless; loopback is its default) | `ss -ltn` after turning it on; anything but `127.0.0.1`/`[::1]`: reboot at once and stop |
| U8 | How long a reboot, a demo's loading and the speed page take there | waits are long (reboot 3 min, loading 120 s); a timeout is reported and the run goes on |

## 2. One tool: `tools/pi-kit.mjs` (Node, no packages), and one card script
```
node tools/pi-kit.mjs check            reads only: Pi, sudo, card, kiosk, debugging, what copy would change in pi/labwc
node tools/pi-kit.mjs copy             the committed lab onto the card, verified, then the Pi reboots
node tools/pi-kit.mjs back [--orig]    the previous copy (--orig: the one found before the first copy), then the Pi reboots
node tools/pi-kit.mjs demos [id...]    speed page, 60 s idle, each demo measured; report; the Pi reboots (debugging off)
node tools/pi-kit.mjs show ID          start one demo on the Pi's screen and leave it there (debugging stays on)
node tools/pi-kit.mjs off              the Pi reboots: debugging off, checked
   --pi user@host   --key FILE   --seconds N (per demo, default 60)   --local (section 6)
```
- Where the Pi is: `--pi`, else the one line in `inbox/pi-host` (ignored by git; the main session writes it once, by
  hand), else stop with "say where the Pi is: --pi user@host". Key default `~/.ssh/ts2068_pi_ed25519`. **No user name or
  address goes into a committed file.** (Cut: `$TS2068_PI`, the guessed `ts2068.local`, writing `inbox/pi-host`
  automatically: three ways to find the Pi where one will do.)
- ssh always with `-o BatchMode=yes -o ConnectTimeout=8 -o StrictHostKeyChecking=accept-new` (the name may be new to
  this computer; a **changed** key still stops). On failure: "Pi not reachable: is it on, and on the same network?",
  exit 1. Never asks for a password.
- Card work is a POSIX script, `tools/pi-card.sh`, sent each time: `ssh PI sudo -n sh -s -- VERB ARGS < tools/pi-card.sh`
  (`/bin/sh` is `dash` on the Pi and here: test with `dash`). Verbs: `check`, `receive`, `swap`, `back`, `orig`,
  `debug-on`, `reboot`. Paths come from variables (`BASE=/boot/firmware`, `FLAG=/run/ts2068-debug`) that `--local`
  points at temporary folders. `set -eu`; every `rm -rf` names one of the fixed folders of section 3 under `$BASE`,
  nothing built from input.
- **Reboot** (copy, back, off, the end of `demos`, a failed debugging start): `sync`; `systemctl reboot`; the kit waits
  for ssh (up to 3 minutes), then for `http://127.0.0.1:8068/VERSION` on the Pi (fetched there with `python3`) and
  compares it with what it copied. The read-only system makes a reboot safe; it is also what the owner sees every day.
- `check` also prints: the card's `VERSION` (or "no VERSION: the copy found on the card"), whether `$FLAG` exists and
  whether anything listens on 9222, and the difference between the card's `pi/labwc/*` and HEAD's (a hand edit there
  would be replaced). It changes nothing.

## 3. Copy and restore
**What is copied** (an include list, from `git archive HEAD`, so a builder's half-done files cannot go; a dirty tree
prints a warning naming that only HEAD is copied, and the commit):
`index.html app core roms demos manual pi tools/pi-bridge.py LICENSE CREDITS.md`.
About 0.9 MB (all tracked files would be 10.8 MB; the list is kept because tests, spike and docs have no place on the
machine). Nothing the app fetches lies outside it (checked by grep at review: `app/speed.html` uses `core/` and
`roms/`, the manual links `../index.html`); the `--local` run serves exactly this set, so a missing file shows there.
Added by the kit: `VERSION` (commit, date) and `MANIFEST.sha256` (every file).

**FAT limits:** no links, owners or permissions (unpack with `tar --no-same-owner --no-same-permissions`); names ignore
case; `< > : " \ | ? *` not allowed. `copy` refuses a set with a link, two names differing only in case, or such a
character (none in the list today). `autostart` needs no execute bit (labwc runs it with `sh`; it works today).

**Folders under `/boot/firmware`:** `2068-Hardware-IDE` (live), `2068-Hardware-IDE.new` (arriving), `.old` (previous),
`.orig` (the folder found before the first kit copy, recognised by having no `MANIFEST.sha256`; **made once, never
deleted by the kit**: it is the copy that works today).

**Steps of `copy`:**
1. `check` (U1-U3, U5). Free space must be at least `3 x copy + current folder + 20 MB`; else stop, changing nothing.
2. `receive`: remove a leftover `.new`; pipe the tar into it; `sync`; `echo 3 > /proc/sys/vm/drop_caches` (so the check
   reads the card, not memory); `sha256sum -c --quiet MANIFEST.sha256`. Failure: delete `.new`, stop, live untouched.
3. `swap`, in one script run: if live has no manifest and `.orig` is absent, `cp -r` live to `.orig`; remove `.old`;
   `mv` live to `.old`; `mv .new` to live; `sync`; `sha256sum -c` again in live. Failure: swap back and say so.
4. Reboot (section 2). Print: version on the card, version kept as `.old`, free space.

**`back`:** verify `.old` exists and has `index.html`; live -> `.swap`, `.old` -> live, `.swap` -> `.old`, `sync`,
reboot. `back --orig` copies `.orig` to `.new` and runs `swap`. A leftover `.swap` stops every verb with the three
folder names printed.

**If it goes wrong:** the kiosk's settings and the Super+T binding are inside the folder being swapped. A broken or
missing folder can mean a black screen with no Super+T; ssh still works, so `back` repairs it. Without a network: put the
card in this computer and rename `2068-Hardware-IDE.old` (or `.orig`) to `2068-Hardware-IDE`. A power cut between the two
renames leaves no live folder (the window is very short; the same repair). Both go in the checklist.

## 4. Remote debugging: on only for the run, off by a reboot
Chromium does not offer it by default and the kit does not leave it on past a power-off. The one kiosk change, in
`pi/labwc/autostart`:
```sh
# Debugging for the trial kit (tools/pi-kit.mjs): on only while this file, kept in memory, exists. A power cycle ends it.
DEBUG=""
[ -e "${TS2068_DEBUG_FLAG:-/run/ts2068-debug}" ] && DEBUG="--remote-debugging-port=9222 --remote-debugging-address=127.0.0.1"
chromium $DEBUG --kiosk ...(as now)
```
- **On** (`debug-on`): create the flag; `systemctl stop ts2068-kiosk`; end leftovers with `pkill -x labwc`,
  `pkill -x swaybg`, `pkill -f '[c]hromium-kiosk'`, `pkill -f '[p]i-bridge.py'` (never `pkill -u`: the ssh session is
  the same user); wait until they are gone; `systemctl start ts2068-kiosk`; wait for 9222 and the page. Then `ss -ltn`
  (U7). If anything fails or takes over 60 s: reboot (the flag goes with it) and stop with "debugging could not be
  turned on; the 2068 has been restarted". This is the only place the kiosk is restarted without a reboot (U4).
- **Reach it:** `ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:19222:127.0.0.1:9222 PI`; the websocket address from
  `/json` is rewritten to port 19222. Nothing is opened on the network, on either computer. While on, any program on the
  Pi or on this computer could drive the page.
- **Off** = reboot: `/run` is memory, so the flag cannot survive it; afterwards the kit checks nothing listens on 9222.
  `demos` does it at its end, on an error and on Ctrl+C, and says "debugging is off". If the connection is lost it says
  "unplug the Pi and plug it in again, or run `off`".
- `show ID` leaves debugging on (the demo must stay on screen, and turning debugging off restarts Chromium). It ends with
  "debugging stays on until `off` or a power cycle"; `check` shows it; the checklist ends with a power cycle.
- If the card's `autostart` has no `ts2068-debug` line (an older copy, after `back`), `demos` and `show` stop: "run copy
  first".

## 5. The demo run
**Driver: no new shared modules.** The kit runs on this computer, so it imports `tests/browser-lib.mjs` directly.
Split `startBrowser` there into launching Chrome and a new exported `attach({ httpBase, outDir })` (the existing client
code: `send`, `evaluate`, `waitFor`, `pageErrors`, `shot`, `key`, `click`), which `startBrowser` then calls: one copy, no
move. Add a time limit to `send` and make a closed socket an error. `browser-lib.mjs` is already a dependency of every
page test in `tests/run.mjs`. (Cut from the first draft: `tools/cdp.mjs` and `tools/demo-runs.mjs`. Moving the demo
checks out of `tests/demos-page.mjs` would refactor a test that step K is editing right now, for a kit that does not
need per-demo end conditions.)

**The demos come from `DEMOS` in `app/lab.js`, nothing kept by hand.** Each runs the same way: in `?appliance` the panel
is hidden, so `document.getElementById('demo-ID').click()`, then `#ask-yes` if the question shows; wait for loading to end
(`!lab.typing` and the tape stopped: the builder finds the tape's state on `lab.machine`; limit 120 s); then measure for
`--seconds` (default 60); when the entry's `after` says "Press SPACE for the next ...", send a real SPACE every 10 s so
each screen is seen (not `pi`, where SPACE stops it); picture at the end. Whether each demo reaches its end caption is
judged on this computer by `demos-page`, not on the Pi. A new demo from step K is in the run with no change to the kit.
Step K is changing demos while this is written: take nothing about the demos from this plan; the list is read from the
committed `app/lab.js` at run time.

**Order of `demos`:** `check`; debugging on; tunnel; `/?appliance`, wait for `lab.stats.frames > 10`; then
1. The speed page: `/app/speed.html`, click `#run`, wait for `#status` = "Done." (limit 10 minutes), keep `#text`.
   Back to `/?appliance`. (`PI_HARDWARE.md` asks for this measurement on a Pi 400; the 2026-12-02 one is the comparison.)
2. 60 seconds idle at the BASIC prompt (the baseline for sound and speed).
3. Each demo.
4. Reboot (debugging off).

**Recorded per demo**, sampled once a second while measuring (loading left out):
- load time;
- speed: `stats.frames` per second against `FRAME_HZ` (`core/clock.js`), as a percentage;
- headroom: `lab.spare` (the page's own "x to spare": emulation and drawing against one frame), lowest and median;
- sound: running or not; growth of `lab.sound.cut` and `.gap` in ms; whether `stats.audible` grew;
- errors: page exceptions, console errors and warnings, `#message.error` text, timeouts;
- `ID.png`: what the page drew. **Not what the monitor shows.**
(Cut: wrapping `lab.machine.runFrame` and timing `requestAnimationFrame`. `lab.spare` already says how near the Pi is
to its limit; an error report on the 2068's screen shows in the picture, and `demos-page` checks for it here.)

**Once per run:** `VERSION`, Chromium and kernel versions, page size and `devicePixelRatio`, free memory, temperature and
`vcgencmd get_throttled` before and after, whether `c:` is the Pi's folder or the browser's memory (`/pi/info`; it will
say memory: `/mnt/ts2068-files` is not made), the ends of `~/chromium.log` and `~/lab-server.log` (read as the ssh user,
not through `sudo`).

**Report:** `out/pi-trial/DATE-TIME/report.md` (header, the speed page's text, one table row per demo, errors in full,
"not judged by this run: picture on the monitor, sound as heard, keys") and the pictures. A row is marked **look** (not
"failed") for speed under 98%, any sound cut or gap, any error or timeout. The owner's words from the session are added
by the main session under "Owner" in the same file. The main session copies the `report.md` of a real Pi run to
`measurements/` after the owner has seen it. A `--local` report says in its first line "this computer, not a Pi 400".

**`show ID`:** debugging on if it is not; start that demo as above; leave it; no measuring. For the owner to watch, play
(Motion: Q up, A down; the Pi's own keys reach Chromium directly) and listen again. (Cut: the "Enter = fine" loop and
`owner.md`. The main session cannot answer a prompt in a running command, and the owner is at the Pi, not at this
computer: his words come in chat.)

## 6. What can be tried on this computer, and what cannot
`--local`:
- **card:** `BASE` is a temporary folder holding a made-up old copy; `pi-card.sh` runs with `dash`, no ssh or sudo; the
  vfat test, `drop_caches`, `systemctl`, reboot and `ss` steps are skipped and **printed as skipped**.
- **kiosk:** `python3 -B <staged copy>/tools/pi-bridge.py --port <free> --files <temp>` and this computer's headless
  Chrome (1920x1080, found as `browser-lib.mjs` does, with its own debug port) on `/?appliance`; the kit attaches with
  `attach()`. Same driver, same report. No tunnel (this computer runs no ssh server), so the port rewrite is only an
  identity here.

**Verified here:** the card script's logic (copy, manifest, `.orig` once, swap, failure paths, `back`, `.swap` guard) on
this computer's file system under `dash`; the `autostart` flag lines with stand-in commands; that the staged set runs the
app through the bridge; the driver, the measurements and the report; the owner's typed lines with real key events.
**Not verified here, and said so in STATUS:** FAT renames and space (U1, U6), `sudo -n` (U3), the service and its
leftovers (U2, U4), reboot time, the ssh tunnel, Debian's Chromium and its debug flags (U7), labwc and the Pi's keyboard
(the Raspberry key, Super+T), HDMI sound, speed (U8).

New test `tests/pi-trial.mjs` (add to `tests/run.mjs`, group browser; dependencies `tools/pi-kit.mjs`,
`tools/pi-card.sh`, `tools/pi-bridge.py`, `pi/labwc`, the page set):
1. card: files arrive, manifest passes, `.orig` made once, `.old` is the previous one; copy twice keeps `.orig`; a
   corrupted file in `.new` stops before the swap; too little space (an override variable) changes nothing; a failure
   forced after the first rename leaves a working live folder or a message naming the repair; `back` twice returns to
   where it began; `back --orig`; a leftover `.swap` stops every verb;
2. `autostart` run by `dash` with stand-in `chromium`, `swaybg`, `python3`, `sleep` on `PATH` and `HOME` a temporary
   folder: no flag, no debugging word; flag, both words;
3. `demos --local memory colours --seconds 5`: report, pictures and numbers present; a page error made by the test shows
   as **look**.

In `tests/page.mjs`, beside its `?appliance` check: the owner's typed lines of section 7 with real key events: `hi` and
`0 OK` appear; the left Meta key changes the cursor as the checklist says (if it does not, fix the checklist's wording,
not the keyboard).

Also: `demos --local` in full once, every picture looked at; `check`, `copy`, `back` and `off` once each with `--local`.

## 7. The owner's checklist (builder writes it as `docs/PI_TRIAL_CHECKLIST.md`, one page)
Before: Pi on the monitor (with speakers: the Pi 400 has no headphone socket) and on the network. "Computer" lines are
run by Claude; the owner types only the "You" lines. **Not tried on a Pi 400.**

| # | Who | Do | Expect |
|---|---|---|---|
| 1 | You | power on | logo, then the 2068 copyright screen; no text, no pointer |
| 2 | Computer | `node tools/pi-kit.mjs check` | "ready", nothing changed |
| 3 | Computer | `node tools/pi-kit.mjs copy` | the Pi restarts by itself: logo, then the 2068 (about a minute) |
| 4 | You | `10`, `P`, `"hi"`, Enter, `R`, Enter | `10 PRINT "hi"`, then `hi` and `0 OK` |
| 5 | You | press the Raspberry key, then again | cursor shows G, then goes back |
| 6 | You | Super+T, then type `exit` | a terminal, then the 2068 again |
| 7 | You | look at the picture | fills the height, edges all visible, letters sharp |
| 8 | Computer | `node tools/pi-kit.mjs demos` | each demo plays for a minute: hands off the keys, watch and listen, tell Claude what looks or sounds wrong. Ends with a restart |
| 9 | Computer, then you | `node tools/pi-kit.mjs show motion` (or any demo you want again) | Motion: Q up, A down. No pops or gaps |
| 10 | You | pull the plug, plug in | line 1 again, the new build; debugging off |
| - | If bad | `node tools/pi-kit.mjs back` | the previous build |

(Builder: line 4 shows the words as the stock ROM prints them; correct the "Expect" column to what the `page.mjs` lines
show. The demo id in line 9 is read from `DEMOS` at build time.)
Under the table: the card repair from section 3, in two lines.

## 8. Parts for the builder (commit each when its tests pass; never push)
Built after step K's last commit. **L1 alone makes a usable session** (new build on the card, lines 1-7 and 10, a way
back); if L2 is not ready by the session, the session uses L1 only.
- **L1** `tools/pi-card.sh`, `tools/pi-kit.mjs` (`check`, `copy`, `back`, `off`, `--local` for these), test 1; the
  checklist's lines 1-7, 10 and the repair. **Mid-step review here** (project rule: two per step; ask the owner before
  an Opus agent, as the owner's subagent rule says): this is the part that writes to the card.
- **L2** the `autostart` lines, `attach()` in `browser-lib.mjs`, `demos`, `show`, the `--local` kiosk, tests 2-3, the
  `page.mjs` typed lines; checklist lines 8-9.
- **L3** `PI_HARDWARE.md`: the kit, and step 3 of "Files on the Pi" corrected now (the kiosk reads `pi/labwc` on the
  card through `-C`; copying the folder is enough); one STATUS line per part, saying what is not verified (section 6).
  End review, full suite, ask before pushing.

Stop for the owner if: anything would need the overlay off or a file outside the four folders and `/run`.
**During the first real session** run `check` first and read its output (especially the `pi/labwc` difference) before
`copy`; one step at a time while the owner watches.
