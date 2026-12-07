# Step I plan: the second AY

Written by the main session, 2026-12-06, from `docs/HANDOFF_AY.md` and a reading of the code and the HOME listing.
Nothing built yet. Marks: **V** = read in a file, **C** = emulator consensus, **I** = inferred or invented. Not tried on
a Pi 400.

## 0. Agreed and found (V)
- `MACHINE_PLAN.md` 4.10: a second AY at `$80-$9F`, each register a hardware register; stock AY and joystick port
  unchanged; `*sound chip,register,value`; `NEW` silences both.
- Stock writes the AY in three places only (HOME listing): `SOUND`, `STICK` (register 14), and the report path `$0EC8`
  (register 7 = `$FF`). **Every report silences chip one, "0 OK" included**, so a direct `SOUND` command is heard only
  while its line runs. **Correction (builder, 2026-12-06):** stock also writes the AY at start-up and `NEW`, from a
  routine run in RAM (seen at `$637E`), which the listing search missed; a playing tone survives stock's `NEW`.
- Free bytes before the gate: F0 1329, F1 389, F2 1006, F3 160 (`rom-ext/commands-build.mjs`).

## 1. Owner's questions (recommended answer first)
**Answered (owner, 2026-12-06): all four as recommended** (quiet at reports; pairs; same places; Opus reviews).

1. **Reports:** chip two goes quiet at every report, as chip one does (a door at `$0EC8`, no ROM change); or it keeps
   playing after the program ends.
2. **`*sound` form:** chip 1 (stock) or 2, then pairs as `SOUND` takes them: `*sound 2,0,254;1,0;7,62;8,15`. Or one
   register per command.
3. **Stereo setting on:** both chips use the same A, B, C places; or chip one left, chip two right.
4. **Reviews:** CLAUDE.md asks for two Opus reviews; the global rule asks first. Opus, or the main session (Sonnet).

## 2. Decided here (I), say if wrong
- Chip two is an AY-3-8912 like stock (`core/tsrun/ay.js` again, same clock). Registers 0-15 are hardware registers
  `$80-$8F`, read and write; `$90-$9F` stay kept (chip one is not mirrored there). 14-15: nothing is connected, so as
  an input it reads `$FF`.
- **"No shared select" is half true:** `$2F` still goes through the select `$27`. The gain: `$27` reads back, so an
  interrupt player can save and restore it; `$F5` cannot be read.
- Fitted with the command hardware, as storage is; `$04` bit 2 set. No new setting. `sound` slot stays as it is.
- Level: chip one exactly as today, chip two the same; the output is limited to full scale, so it can only clip when
  both chips are loud at once. The core keeps chip two's channels apart (`a2 b2 c2`); the app mixes them.
- `NEW` (start-up door), not as a port write: chip two's register 7 = `$FF` and registers 8-10 = 0. **Chip one only if it
  is sounding** (a volume on the envelope, or a fixed volume with tone or noise on), and then only the tone and noise
  bits (register 7 OR `$3F`: port A stays an input) plus volume 0 for a channel on the envelope, which register 7 cannot
  stop. Owner, 2026-12-06, after the first build: silencing it always made 7 programs and 3 `NEW` cases differ. Reports
  write register 7 only, as stock does, so an envelope wave goes on after a report on both chips.
- `*sound` register 0-15, value 0-255, chip 1 or 2, otherwise B Integer out of range. Word in bank F2, after the hot
  words. `SOUND` is unchanged.

## 3. Parts (one Sonnet builder, a commit each)
| Part | What | Tests |
|---|---|---|
| I1 | Chip two in the core, registers `$80-$8F`, `$04` bit 2, `NEW` and report doors | `tests/sound2.mjs`: each register written and read; `NEW` and reports silence; tone on chip two only in `a2 b2 c2`; chip one's write log unchanged |
| I2 | Samples to the app: mix, stereo, limit | both chips loud stays in range; one chip sounds as before; bench with one and two chips |
| I3 | `*sound` | real keys: forms, errors, stored and listed, the typed test |
| I4 | Demo "Two chips" (says on screen which chip plays what), speed test, docs, FPGA and Pi notes | demo checks on the samples; screen looked at; Demos tab still fits 800x600 |

Every part: `programs` 26 SAME, `rom-compare` and `rom-compare-video` match. Stop if not. Mid review after I2, end
review after I4. Full suite by a Haiku agent (`node tests/run.mjs --all --jobs 6`). Ask before pushing.

## 4. The owner's typed test (8x or 1x, "Classic + * commands")
`SOUND 0,170;1,0;7,62;8,15: *sound 2,0,254;1,0;7,62;8,15: PAUSE 180`
Two notes together (about 650 Hz and 434 Hz) for three seconds, then `0 OK` and quiet.

## 5. How it could be built in an FPGA (not designed or measured)
A second AY/YM2149-class core in AY mode, the same clock enable (every 16 ticks), its register file addressed from
`$80-$8F`, an adder with a limit before the sigma-delta output; one more address comparator for the `$0EC8` door. The
core to use and its licence: to be checked in I4. Outside parts: none new. Pi 400: more host work per sample; sound
over HDMI untested.
