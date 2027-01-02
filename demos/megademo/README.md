# SECOND SUNRISE

The showcase demo for the FPGA board. The plan: `docs/MEGADEMO_PLAN.md`. Step A is here: the framework, the loader, two
dummy parts, and the proofs written before the parts were sent back for redesign (P1 to P3, P5, and the loader's timing). Not on the board yet, not tried on a Pi 400.

CLASSIC + `*` COMMANDS, `SUNRISE.TAP` and `SUN1.DAT` in `FILES`, then `LOAD "c:sunrise"`. Any key: the next part.
Q or Esc: back to BASIC.

    node demos/megademo/build.mjs [--show sunrise|proofs|loadtime] [--part N]
    node demos/megademo/verify.mjs [--show ...] [--part N]      the lab, by the typed keys, from noisy memory
    node demos/megademo/bench.mjs [--show ...] [--part N]       the HDL bench: budgets and pictures (needs the FPGA tools)

The mock-up film of all 13 scenes (plan step B0; drawn by this PC within the board's limits, not the board; needs ffmpeg):

    node demos/megademo/film/film.mjs [--scene N [--still] [--at frames]]     film/out/sunrise-mockup.mp4, stills, movement figures

`film/screen.mjs` is what it may draw, `film/music.mjs` the rough score and its beats, `film/scenes/` one script a scene.

The `.TAP` files are kept here; the `.DAT` files are made into `gen/<build>/`.

| File | What |
|---|---|
| `layout.mjs` | the one list of banks and builds |
| `parts.mjs`, `parts/<name>/` | the parts: source, length, data |
| `frame/` | `loader.asm` (stock RAM: reads the files, and the way back), `frame.asm` (slot 0: the part table, the clock and music, keys, shared routines), `frame.inc` (what a part may call) |
| `music/` | the placeholder score (step B1 writes the real one) |
| `lib/` | the movement figure, letters, music stream, PNG, colour and noise helpers of art scripts, AY sample volume tables |

A part is 8K at `$2000`: `jp init`, `jp frame`, `jp leave`. It calls `FW_TICK` (or `FW_SLICE`) at least once a frame.
A part may be listed more than once (`layout.mjs`): it reads `F_VARIANT`.
