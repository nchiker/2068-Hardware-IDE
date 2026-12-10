# The Christmas demo: a plan

Owner's request, 2026-12-09: "one more Demo, in the vein of the Showcase Demo: a Christmas theme. This will also give us a chance to
test the updater." Written 2026-12-09. A plan only. Not tried on a Pi 400 (the demo is not built).

## 1. What it is
A demo named **Christmas**, second in the Demos list (after Showcase), about 70 seconds and then round again, made the way the
Showcase is made (`STEP_R_PLAN.md`): one BASIC program with `*` words, a music player run by the frame interrupt (so the tune keeps
its tempo at any processor speed), and tables worked out when the tape is built. SPACE moves to the next scene, BREAK stops.
It asks for what the Showcase asks for (the `*` commands ROM, the SCLD 2, added memory, 4x, keeps a faster speed) and for nothing
new: **no new hardware and no new `*` word, so no new FPGA note.** It must say on the screen what it is showing (owner: "demos must
show and explain"), and it must look good.

## 2. The scenes
1. **Snow over a village at night.** The Showcase's town drawn again as a snowy village: lit windows, snow on the roofs, a moon. Snow
   falls from a swarm of sprites, moved with one `*SPRITES` statement (the Showcase's swarm method), drifting with a slow wind.
2. **The tree.** A large tree in 256 colours. Its lights twinkle by **cycling palette entries** (`*PALETTE`), so the lights change
   colour with no redrawing: the point to explain is that one palette write recolours every light. A star on top; presents appear
   under it one at a time.
3. **The sleigh.** Sleigh and reindeer as sprites cross the moon, bobbing; sleigh bells on the noise channel.
4. **Greeting.** "MERRY CHRISTMAS" in large letters, colour-waved; fireworks (tables, as the Showcase's) behind it.

## 3. The music
Traditional tunes in the public domain: **Jingle Bells** (1857), then **We Wish You a Merry Christmas** (traditional). Six voices as in
the Showcase player: chip 2 (the invented one) A the tune, B the harmony, C the drums (sleigh-bell and hat noise); chip 1 (stock) A the
bass, B and C chords. New data only (`christmas-data.mjs`); the player code is shared with the Showcase, not copied (a copy would have
to be kept in step), and the Showcase's tape and `tests/showcase-player.mjs` must not change.

## 4. Parts (one builder, straight through; each part committed and pushed to `dma` when its tests pass)
- **C1, the music:** tune and harmony tables, the shared player, `tests/christmas-player.mjs` (the notes heard, the tempo, quiet after BREAK
  as for the Showcase).
- **C2, scenes 1 and 2:** village, snow, tree, palette twinkle, presents; captions on the screen.
- **C3, scenes 3 and 4 and the loop:** sleigh, greeting, fireworks, SPACE and BREAK, round again.
- **C4, wiring:** the entry in `app/lab.js`, the tape in `demos/basic-tape.mjs`, `tests/demos.mjs` and the owner's typed test
  `tests/demos-page.mjs` (started by a click on the Demos panel, left alone to its end, screens looked at), `tests/lab.mjs` (the count and
  the order), the front page's card and picture (`tools/site-capture.mjs`, `site/index.html`, "fifteen" demos becomes sixteen there and in
  the README), and one STATUS line per part.

## 5. Limits, checks, stops
- Every `*` word it uses exists today (`docs/COMMANDS.md`); it must run 2 rounds at 4x on the PC with no BASIC error.
- The builder looks at the screens (not only the checks) and says what each scene shows.
- `programs` and `rom-compare` must still match stock (the demo changes no ROM).
- Impacted tests only, run once (`node tests/run.mjs --all --jobs N`).
- The builder stops for an owner decision, a test failing twice, or `programs`/`rom-compare` no longer matching stock.
- Not measured: how it runs on a Pi 400. The Showcase at 8x does not hold on a Pi 400 and 4x does; this demo is held to the Showcase's cost
  at 4x on the PC (frame time no higher), and is then tried on a Pi.

## 6. After the build: release 2, and the updater
Not part of the builder's work. The demo goes out as **release 2** (`docs/RELEASING.md`), with two fixes made on 2026-12-09: starting a demo
from the kiosk's lab now hands the keys to the 2068, and the Update screen shows a whole release note (it was cut after two lines).
The card with release 1 on it is the test: **Update > Check** offers 2, **Install 2** restarts the lab on trial, the demo is in the list.
