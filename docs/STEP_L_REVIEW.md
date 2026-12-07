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
   off`, `ready`, then the `pi/labwc` difference (should be only the `--files` line and its comment, from E2). Anything else: stop and ask.
3. `node tools/pi-kit.mjs copy`; owner watches the restart. Then checklist lines 4-7.
4. If anything is wrong: `node tools/pi-kit.mjs back` (then `check`). `back --orig` only if `.old` is bad too.
5. `node tools/pi-kit.mjs check` once more (`original copy: kept`), then line 10 (power cycle).
