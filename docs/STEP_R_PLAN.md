# Step R: the showcase demo

**Plan, reviewed by Opus by experiment 2026-12-08 (section "As reviewed" wins where it differs). Built 2026-12-08 ("As built" at the end).** The owner: "demo of features - impress me". Earlier: demos were boring and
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

## As reviewed
**The player (tried: ticks matched `FRAMES` through every `*` word at 1x and 4x).**
- Code `$FB00`, 257-byte table `$FD00` (I = `$FD`), `JP` at `$FEFE`, `CLEAR 64255`. The handler does only OUTs and RAM
  work, saves `$27` (without it the program read a wrong register 13 times in 102 passes), ends with `JP $0038`.
- It always leaves `$F5` on register 7, so stock's report write to the first chip cannot be diverted. It writes no mixer
  after starting; when chip 2's register 7 reads `$FF` (a report: BREAK, error, STOP, `0 OK`) it sets `IM 1`, volumes 0.
- No `LOAD`, `ON ERR` or `SOUND` while it plays. A scene restarts it if it has stopped (`CONTINUE`). Loading its code is
  guarded so `RUN` again is safe. Source in the repo, with a test.

**Scenes** (passes a second at 4x, measured):
| Scene | Change |
|---|---|
| Title | one palette entry a pass (a wave flows); 16 a pass manages only 5 |
| Swarm | in mode 6 (the chip shows 16 sprites a line; mode 2 loses some in 19% of frames). Shown at `*speed 1`, then 4, with moves a second on screen (12, then 46) |
| Flight | stars drawn in the picture (`*sprites` bounces, it does not wrap); a slow moon sprite; hills that join at the wrap; the ship steered by the arrows (`@key`), flying by itself if none is held |
| Fireworks | bursts of 15 sparks and a rocket at different heights; every 4 passes `*fetch` the next table of speeds from added memory (gravity in BASIC manages 1 to 15); the sky flashes by one `*palette` |
| Close | mode 6 credits; volume bars read from the second chip, drawn with `*box` |

**Running for ever:** every counter wraps (`*palette` stops past 255, `*camera` past 32767); each scene is timed by
`@frames` and each pass held to a frame, so motion is the same at any speed above it.
**The lab:** the demo's `needs` asks 4x (and keeps a higher one). The Demos panel is full (one pixel spare at 1024 x 600):
rows are set a little closer so a fifteenth fits, nothing retired.

## As built (2026-12-08)
- Player at `$F800` (code and tune need 1,064 bytes), not `$FB00`.
- The second tape block holds the fireworks and swarm tables, worked out when the tape is made (`demos/showcase-data.mjs`),
  and the player after them: made in BASIC they took 25 s of the title. The program loads it under `CLEAR 53247`, copies
  the tables to added memory with `*DMA`, then `CLEAR 63487`. `RUN` again does not load again.
- The busy loops are at the lowest line numbers (`NEXT` and `GO TO` search the program from its start).
- A chapter card shows while a scene is painted out of sight; a curtain closes between scenes.
- The swarm's count under the picture is moves made. At 4x the swarm waits a frame after each `*sprites` (`PAUSE 1`), so
  the picture shows nearly all of them (27 counted, 26 shown, simulator) with less work.
- After BREAK: the ROM turns the sprites off and the player, seeing the report, puts the camera to 0 and the speed back to
  the app's (the swarm runs at 1x for a while). After `CONTINUE` each loop restarts the music (and `*keys`) within about a
  second; a swarm continued in its 1x part stays at the app's speed. ENTER still held when the program goes on counts as
  "a key": next scene.
- The title lasts longer than 8 s on a machine held at 1x (the shapes are drawn during it).
- No new hardware, so no new FPGA note.
- **Pi 400 (2026-12-08, `f44167c`):** 90 s at 100% (lowest second 98%), sound cut 5 ms, gap 0 ms. Before the sprite fixes: 175 and 293.
