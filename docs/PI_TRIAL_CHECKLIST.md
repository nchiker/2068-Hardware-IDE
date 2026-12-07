# First Pi 400 session (**not tried on a Pi 400**)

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
| 6 | You | Raspberry key + T, then type `exit` and Enter | a terminal, then the 2068 again |
| 7 | You | look at the picture | fills the height, edges all visible, letters sharp |
| 8-9 | | the demos (not built yet) | |
| 10 | You | pull the plug, plug in | line 1 again, with the new build |
| - | If bad | Computer: `node tools/pi-kit.mjs back` | the previous build (`back --orig`: the one found on the card) |

**If the screen stays black and the network does not work:** power off, put the card in this computer. On its boot drive
(named `bootfs`), rename `2068-Hardware-IDE` to `broken`, then rename `2068-Hardware-IDE.old` (or `2068-Hardware-IDE.orig`) to
`2068-Hardware-IDE`. Change nothing else on that drive: it also holds the files the Pi starts from.

For Claude: the Pi's `user@host` goes in `inbox/pi-host` (one line, not committed) or after `--pi`. Run `check` first and read
all of it (the kiosk-settings difference too) before `copy`; one line at a time while the owner watches.

Line 4 was typed in the simulator in Node, from the copyright screen. Line 5 has not been tried in a browser yet.
