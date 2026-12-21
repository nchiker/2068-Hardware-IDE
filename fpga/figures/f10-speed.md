# F10: CPU speed (FPGA note, started with part 5b; the rest is written in part 8)

## Tag sources the board does not have (not designed)

The JS machine tags more bytes for the slow door than the board's `ts_mem.v` does. These are listed here because the tag-range unit (`fpga-spd-tags`) checks that each one is named in this note:

- `VIDEO_RANGES` (core/slow-door.js): the video ROM's copy of the HOME ranges. The board has no video ROM (SCLD 2 draws the screen), so there is nothing to tag. Not designed.
- `bankTags` (core/slow-door.js): the screen banks' pause loop (the five bytes of LD BC,$9C40 / DEC BC / LD A,C / OR B / JR NZ). The board's command banks are not tagged: a screen bank's pause runs at the speed in effect. Not designed.
- A custom HOME image with an `IN A,($2F)` inside a tag range is not covered (no stock image has one; see the unit's scan). Not run.

## Known stops

- `f9-door:tapec` at 2x ends at known stop K1 (a BIT n,(HL) after a carried WZ difference; row 9,394,456). The same scenario at 1x and 4x runs to the end, so the Classic+* tape door's name copy is covered at 4x only.
