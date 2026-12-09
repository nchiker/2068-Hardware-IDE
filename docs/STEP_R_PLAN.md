# Step R: the showcase demo

**Plan (2026-12-08). Not reviewed, not built.** The owner: "demo of features - impress me". Earlier: demos were boring and
did not explain themselves.

## What it is
One BASIC program, `demos/showcase.bas`, first in the Demos list, name "Showcase". About 70 seconds, then round again.
A key goes to the next scene; BREAK stops. It fits what it needs: `*` commands, SCLD 2, both sound chips, processor 4x
(`*speed @max`; works, slower, on a machine held at 1x). No new hardware, no new words.

Rules for every scene: something moves all the time, a one-line caption says what is seen and names the word that does
it, and **music never stops or stutters**.

| Scene | Seconds | Seen | Shows |
|---|---|---|---|
| 1 Title | 8 | big letters built from `*box` over bands of colour that flow (palette cycling) | 256 colours, `*palette` |
| 2 Swarm | 15 | 8, 16, 32, then 64 shaded balls bouncing, a count on screen | `*sprites`; the count of frames a move took, from `@frames` |
| 3 Flight | 20 | night sky, moon, hills sliding smoothly; a ship and stars in front moving at other speeds (depth) | `*camera`, two pictures, `*flip`, sprites over scenery |
| 4 Fireworks | 12 | rockets burst into 60 sparks that fall under gravity (the rows' dy changed in BASIC a few at a time), a noise bang | sprites with sound |
| 5 Close | 12 | 64 x 48 text in colours: what was seen, the word for each, "the same program runs on a Pi 400" only if tried there | `*mode 6` |

## Music
A short loop of six voices (chip 2: melody, harmony, drum; chip 1: bass and chords). Played by a small machine code
player on the frame interrupt, poked from `DATA`, so the BASIC loop's speed does not touch the tempo. IM 2 with its table
high in RAM (`CLEAR` below it), then stock's `$0038` so keys and `FRAMES` work as ever. It saves and restores `$27`; the
BASIC uses no `SOUND` while it plays (the stock AY's register select cannot be read back). Scene effects are asked of the
player by a `POKE`. At the end, and on BREAK, both chips are quiet and the interrupt mode is stock's (a report quiets the
chips; the player must not unquiet them).

Open, for the review to settle against the code: that an IM 2 player is safe with the command banks paged over
`$2000-$3FFF` (`COMMANDS.md` states a limit for handlers that call stock code there); what BREAK leaves running. If it is
not safe, the fallback is music stepped from BASIC every pass, with less in each scene.

## Rules it must meet
- Line numbers in tens, 64 letters a line (`tests/demo-listings.mjs`); the Demos panel must not scroll at 1024 x 600.
- Each scene holds at least 20 changes a second at 4x in the simulator, measured; the flight scene's `*flip` loop likewise.
- Screens looked at; the owner watches it in the browser before it is called done.
- Pi 400: copied with `tools/pi-kit.mjs`; whether it paints every frame there is to be measured. Until then "not tried on a
  Pi 400".

## FPGA and speed
No new hardware: it uses what steps F, I, M and P built, whose FPGA notes stand. Speed test: the demo's own test records
changes a second for each scene at 1x and 4x.
