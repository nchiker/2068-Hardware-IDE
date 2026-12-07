# Step L review, part L1 (2026-12-07, Opus, mid-step; commit `d0dd772`)

Scope: `tools/pi-kit.mjs`, `tools/pi-card.sh`, `tests/pi-trial.mjs`, `docs/PI_TRIAL_CHECKLIST.md`, against
`STEP_L_PLAN.md`. Read only; nothing was run against the Pi. **Not tried on a Pi 400.**

## Verdict
Safe to run this afternoon in the order below. Nothing in L1 touches `config.txt`, `cmdline.txt`, the kernel,
firmware or any other file in the boot partition's root: every `rm -rf`/`mv` names one of the four fixed folders
built from the constant `BASE=/boot/firmware` (sudo drops the `TS2068_*` stand-in variables, and an empty one falls
back to the default). The working copy is saved as `.orig` before the first swap, only when it compares equal,
and never removed. Writes are refused unless `/boot/firmware` is `vfat` and `rw` (`findmnt`), so an overlaid
or read-only FAT stops `check` with nothing changed.

## Findings
1. **Fixed: no time limit on any ssh call.** The reboot poll (`state` every 5 s) could hang for good on a connection
   that the shutting-down Pi accepts but never answers; `ServerAliveInterval` only helps after login. Now the calls
   that only read (`true`, `sudo -n true`, `check`, `state`, `verify`, `labwc`, `reboot`) are killed after 30-120 s and
   the poll goes on; the writing verbs (`receive`, `swap`, `back`, `orig`) stay unlimited (killing the local ssh would
   not stop the Pi, and the card side ignores hang-ups during the renames). Test: a Pi that never answers.
2. **Fixed: a `2068-Hardware-IDE.old` the kit did not make would be deleted by the first `copy`** (`swap_in` removes
   `.old` before the renames). The card has had hand copies made with tar over ssh; a spare `.old` from that is
   possible. Now `check`, `swap` and `orig` refuse when `.old` has no `MANIFEST.sha256` and is not the same as
   `.orig` (every `.old` the kit makes is one or the other). Tests: check, copy, `back --orig`.
3. **Fixed: `back --orig` kept only 1 MB free** on the boot partition; now the same 20 MB margin as `copy`.
4. **Fixed in the test: the stand-in ssh ran the command with `dash -c`.** sshd runs it with the user's login shell
   (bash on the Pi); the stand-in now uses `bash -c`, so the 12 KB single-quoted script goes through the same parse.
5. **Departure, accepted: `sudo -n sh -c SCRIPT pi-card VERB` instead of the plan's `sh -s < script`** (standard input
   carries the tar). 12 KB is far below Linux's 128 KB per-argument limit; sudo will log the whole command to the
   journal in pieces at every poll (RAM only, under the overlay: well under 1 MB per session).
6. **Departure, accepted: "page back" compares `index.html` served on 127.0.0.1:8068 with the card's** (the plan said
   `VERSION`, which the bridge does not serve). It proves the bridge serves the new folder, not that Chromium shows it:
   the kit says "look at the monitor".
7. **Departure, accepted: `.orig` is made in `receive`** (under the `.new` name, renamed only after `diff -r` passes),
   not in `swap`. Same effect, and a half-made original can never carry the name.
8. **Checklist:** added "leave the power alone while a Computer line runs", the drive's name (`bootfs`) and "change
   nothing else on it" in the repair, and the `inbox/pi-host` and check-first notes for Claude.

The three limits the builder stated were not passed to this review; the ones visible in the code and STATUS are
items 1-3 (fixed) and the not-verified list below (cannot be fixed here).

## Still risky on the real Pi (only the session answers these)
- **A power cut while `copy`, `back` or `back --orig` writes** (about 10-30 s): FAT has no journal, and the folders
  sit in the same root directory as `config.txt` and the kernel. `fsck.vfat` runs at boot (fstab pass 2), but a
  damaged root directory could stop the Pi from starting; repair is on another computer. Tell the owner not to touch
  the power during Computer lines (now in the checklist).
- U2: if the kiosk service does not use `-C /boot/firmware/2068-Hardware-IDE/pi/labwc`, `check` stops and the session
  is lines 1 and 4-7 on the old build only. Do not "fix" the unit (plan: stop for the owner).
- U3: if the temporary passwordless sudo is gone, `check` stops ("asks for a password"); nothing can be copied.
- The new build's `autostart` starts the bridge with `--files /mnt/ts2068-files` (missing: the bridge says so and goes on).
  If Chromium or labwc misbehave with the new settings the screen can be black with ssh still working: `back`.
- The reboot wait is 3 min for ssh and 2 min for the page, over Wi-Fi. An address that changes at the restart (DHCP)
  looks like "has not come back"; `ts2068.local` in `inbox/pi-host` avoids that if mDNS works here.
- The first `copy` also saves the 6.5 MB original and compares it; slower than later ones.

## Order this afternoon
1. Write `inbox/pi-host` (one line, `user@host`), the Pi powered on and showing the 2068.
2. `node tools/pi-kit.mjs check`: read all of it. Expect `card: /boot/firmware, vfat, rw`, `kiosk: reads its settings
   from the card`, `on the card now: no VERSION`, `previous copy: none`, `original copy: not saved yet`, `debugging:
   off`, `ready`, then the `pi/labwc` difference (only `autostart`: the `--files` line and its comment from E2, and from L2 the debugging
   comment, `DEBUG=""`, the `[ -e ... ]` line and `chromium $DEBUG`; `rc.xml` and `environment` the same). Anything else: stop and ask.
3. `node tools/pi-kit.mjs copy`; owner watches the restart. Then checklist lines 4-7.
4. If anything is wrong: `node tools/pi-kit.mjs back` (then `check`). `back --orig` only if `.old` is bad too.
5. `node tools/pi-kit.mjs check` once more (`original copy: kept`), then line 10 (power cycle).

# Step L end review, parts L2 and L3 (2026-12-07, Opus; commits `fa0e079`, `5ba7e78`)

Scope: `tools/pi-demos.mjs`, `debug-on` in `tools/pi-card.sh`, `pi/labwc/autostart`, `tests/browser-lib.mjs`,
`tests/pi-trial.mjs`, the checklist and `PI_HARDWARE.md`. Read and tried on this computer only; nothing was sent to the
Pi. **Not tried on a Pi 400.**

## Verdict
Safe to use this afternoon. The `autostart` change, which `copy` puts on the card and which runs at every boot, is three
plain lines for `dash` (labwc runs the file with `sh`): with no `/run/ts2068-debug` the test fails quietly (no `set -e`
there, and a failing `[ ]` before `&&` would not stop it anyway), `$DEBUG` is empty and unquoted, so Chromium gets
exactly the words it gets today. `rc.xml` and `environment` are unchanged since `20d13f9`; the bridge still has pretend
pins (no `--gpio`). Ending processes as root: by `/proc/PID/comm` (`labwc`, `swaybg`; `chromium*` and `python3*` only
with `chromium-kiosk` or `pi-bridge.py` in their command line), never `pkill -f`, never by user; the script's own `sh`,
`sudo`, `grep` and `tr` cannot match. Every failure after the flag is made ends in a restart from the Pi's own side (HUP
and PIPE ignored), so a lost connection cannot leave debugging on; the kit restarts the Pi as well. The tunnel listens on
127.0.0.1 here and reaches 127.0.0.1:9222 there.

## Findings
1. **Fixed: a debugging port open to the network was seen only after the page came back** (up to 60 s exposed).
   `only_loopback` is now checked on every pass of the wait too.
2. **Fixed: the report's log tails could carry the Pi user's name** (`/home/NAME/...` in `chromium.log`), and the
   report is meant to be copied to `measurements/`. The home path is shown as `~`.
3. **Fixed: one slow answer from the speed page ended the whole run** (its status and text were read without a
   catch); now it is a line under Errors and the demos still run.
4. **Fixed: the report did not say what "silent", cut and gap mean**; a quiet demo read like a sound fault. One line
   under the table.
5. **Fixed: `attach()` took the first page target**; an installed Chromium may list a page of its own. Now a web page
   is preferred (`chrome:`, `chrome-extension:`, `devtools:` skipped), the first page otherwise.
6. **Checklist:** lines 8 and 9 now say the 2068 restarts first (black up to a minute: debugging on restarts the kiosk;
   the owner would otherwise see a black screen with no warning); line 8 is about half an hour (speed page, idle and
   11 demos at about 70-100 s each, two restarts), not a quarter; line 6 notes the G cursor (labwc may pass the
   Raspberry key's press to the page before it takes Super+T, and the key is GRAPH); "For Claude": run `demos` in the
   background (the tool's 10-minute limit would stop it), 10 minutes for `copy`, `back`, `off`.
7. **The expected first `check`** (L1 "Order" step 2) said the `pi/labwc` difference is only the `--files` line; after L2
   it is also the four debugging lines of `autostart`. Corrected there. The other lines are as built (`card:`,
   `kiosk:`, `free on the card: ... (a copy needs ... MB)`, `on the card now: no VERSION: ...`, `previous copy: none`,
   `original copy: not saved yet ...`, `debugging: off`, `ready`; a `note:` if `vcgencmd` is missing).
8. **Accepted:** the kit gives `debug-on` 180 s; on the Pi `systemctl stop` may take up to its 90 s stop limit, then up to
   20 s for leftovers and 60 s for the page. Over the limit both sides restart the Pi: slower, not unsafe.
9. **Accepted:** a zombie `labwc` (comm readable, already dead) would count as a leftover for 20 s and end in a restart;
   unlikely (PID 1 reaps), and the failure is the safe one.

`pi-trial` 92 and `page` 114 checks pass after the fixes (this computer; not the full suite).

## Still risky on the real Pi (only the session answers these)
- U4: stopping and starting `ts2068-kiosk` without a reboot has never been done. If labwc cannot take the screen back
  (seat, tty1), the kit restarts the Pi after 60 s: a minute of black screen, then the 2068 as at boot.
- Chromium killed or cut off from labwc may show a "restore pages?" bubble on the restarted kiosk (its profile lives in
  memory until the restart). It would sit over the 2068 in the pictures and on the monitor during `demos`/`show`; the
  restart at the end clears it. Not seen here (headless).
- Whether Debian's Chromium accepts the debugging port at all (it needs a profile folder of its own: it has one) and
  listens only on loopback (U7): `debug-on` stops and restarts if not.
- The sshd setting for forwarding (default on): if off, "could not reach the Pi's browser" and a restart.
- Speeds, load times and sound on the Pi 400 are what the run is for; the 120 s load limit and 10-minute speed page
  limit are guesses (U8).
- `show` leaves debugging on: anything on the Pi, or this computer through a new tunnel, can drive the page until
  `off` or a power cycle (checklist line 10).
