> This checklist is for the developer's card and Claude's `pi-kit` commands. A first-time owner follows `docs/PI_QUICKSTART.md`.

# First Pi 400 session (done on a Pi 400, 2026-12-07: `measurements/pi400-demos-2026-12-07.md`)

Before: the Pi on the monitor (with speakers: the Pi 400 has no headphone socket) and on the network.
"Computer" lines are run by Claude. You type only the "You" lines. **While a Computer line runs, leave the power alone**
(it may be writing to the card); the Pi restarts by itself when it is done.

| # | Who | Do | Expect |
|---|---|---|---|
| 1 | You | power on | logo, then the 2068 copyright screen; no text, no pointer |
| 2 | Computer | `node tools/pi-kit.mjs check` | ends with `ready` (then what would change in the kiosk's settings); nothing changed |
| 3 | Computer | `node tools/pi-kit.mjs copy` | the Pi restarts by itself: logo, then the 2068 (a minute or so; not timed) |
| 4 | You | `10`, `P`, `"hi"`, Enter, `R`, Enter | `10 PRINT "hi"`, then `hi` and `0 OK, 10:1` |
| 5 | You | press the Raspberry key, then again | cursor shows G, then goes back |
| 6 | You | Raspberry key + T, then type `exit` and Enter | **developer card only** (the public image has no terminal key): a terminal, then the 2068 again (if its cursor shows G, press the Raspberry key once) |
| 7 | You | look at the picture | fills the height, edges all visible, letters sharp |
| 8 | Computer | `node tools/pi-kit.mjs demos` | the 2068 restarts first (black for up to a minute), then a speed page, a quiet minute, then each demo plays for a minute: hands off the keys, watch and listen, tell Claude what looks or sounds wrong. Ends with a restart (about half an hour; not timed) |
| 9 | Computer, then you | `node tools/pi-kit.mjs show motion` (or any demo you want again) | the 2068 restarts first (black for up to a minute), then Motion: Q up, A down. No pops or gaps. It stays until line 10 |
| 10 | You | pull the plug, plug in | line 1 again, with the new build; debugging off |
| - | If bad | Computer: `node tools/pi-kit.mjs back` | the previous build (`back --orig`: the one found on the card) |

**If the screen stays black and the network does not work:** power off, put the card in this computer. On its boot drive
(named `bootfs`), rename `2068-Hardware-IDE` to `broken`, then rename `2068-Hardware-IDE.old` (or `2068-Hardware-IDE.orig`) to
`2068-Hardware-IDE`. Change nothing else on that drive: it also holds the files the Pi starts from.

For Claude: the Pi's `user@host` goes in `inbox/pi-host` (one line, not committed) or after `--pi`. Run `check` first and read
all of it (the kiosk-settings difference too: before the first copy expect the `--files` line and the debugging lines of
`autostart`, with their comments) before `copy`; one line at a time while the owner watches. Run `demos` in the background
(about half an hour; a foreground command stopped by the tool's time limit can leave debugging on until `off`); give `copy`,
`back` and `off` a 10-minute limit (a restart is waited for up to 5 minutes).

Power-on setup (added 2026-12-08): lab "Save machine" (since step T1 the lab keeps a chosen setup itself and `pi-kit.mjs machine` is gone; a file for the old way: newest
`~/Downloads/*.ts2068.json`, or a named file; `machine off` = stock 2068). Kept as `/boot/firmware/ts2068-machine.json`
through later copies; own-ROM setups are refused.

If line 8 or 9 fails, lines 1-7 and "If bad" still work: `node tools/pi-kit.mjs off` (or the plug) ends debugging.

Lines 4 and 5 were typed with real key events in headless Chrome on this computer (`tests/page.mjs`), not on a Pi's keyboard.
