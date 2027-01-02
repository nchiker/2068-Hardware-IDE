# 2068 Leap

The showcase demo for the FPGA board. The plan: `docs/MEGADEMO_PLAN.md`. The whole show is joined: eleven scenes,
MEGAMIX (eight of them again, a bar each) and FINALE, about 3 min 44 s, then it loops. Lab and HDL bench only: not on the
board yet, not tried on a Pi 400.

CLASSIC + `*` COMMANDS, `LEAP.TAP` and `LEAP1.DAT` to `LEAP4.DAT` in `FILES`, then `LOAD "c:leap"`. Any key: the next part.
Q or Esc: back to BASIC.

**The board needs `SPEED.TXT` holding `8` in `ROMS/CLASSICX`** (without it a set stays at 1x, and the loader says so and
stops).

    node demos/megademo/build.mjs [--show leap|proofs|loadtime|NAME] [--part N]
    node demos/megademo/verify.mjs [--show ...] [--part N]      the lab, by the typed keys, from noisy memory
    node demos/megademo/bench.mjs [--show ...] [--part N]       the HDL bench: budgets and pictures (needs the FPGA tools)
    node demos/megademo/test-storage.mjs                        the loader against the real storage program (needs mtools)

One builder, one part: a new scene is `parts/<name>/` with its own `spec.mjs` (what it declares: `parts.mjs`).
`--show <name>` builds, checks (`verify.mjs`) and benches it alone, in `gen/<name>/`, without touching another part.
Shared tables for banks 42-43: `shared/tables.mjs`, exporting `tables()`. `verify.mjs` and `bench.mjs` fail on a part's
declared figures. The rules a part keeps, the way out included: `frame/frame.inc`.

The mock-up film of all 13 scenes (plan step B0; drawn by this PC within the board's limits, not the board; needs ffmpeg):

    node demos/megademo/film/film.mjs [--scene N [--still] [--at frames]]     film/out/leap-mockup.mp4, stills, movement figures

`film/screen.mjs` is what it may draw, `film/music.mjs` the rough score and its beats, `film/scenes/` one script a scene.

A video of the show from the lab: `node demos/megademo/video.mjs` (needs ffmpeg).

The `.TAP` files are kept here; the `.DAT` files are made into `gen/<build>/`.

| File | What |
|---|---|
| `layout.mjs` | the one list of banks and builds |
| `parts.mjs`, `parts/<name>/` | the parts: source, length, mode, data, the figures they are held to (`checks.mjs`) |
| `frame/` | `loader.asm` (stock RAM: reads the files, and the way back), `frame.asm` (slot 0: the part table, the clock and music, keys, shared routines), `frame.inc` (what a part may call) |
| `music/` | the score (`score.mjs`), TWIST's samples, the cues |
| `lib/` | the movement figure, letters, music stream, PNG, colour and noise helpers of art scripts, AY sample volume tables |

A part is 8K at `$2000`: `jp init`, `jp frame`, `jp leave`. It calls `FW_TICK` (or `FW_SLICE`) at least once a frame.
A part may be listed more than once (`layout.mjs`): it reads `F_VARIANT`, its clock starts `skip` frames in (`F_BEGIN`
is that much earlier), and `FW_PALETTE` turns its colours round. MEGAMIX is made this way; TWIST has one bar more of
records for it, on that bar's own samples.

The build keeps each different block of data once and fills the banks the music and tables leave free. The show uses
all four files (207 of 208 banks, 181 of them scene data).
