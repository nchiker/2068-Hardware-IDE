# Note from LeapNext: ideas for the SCLD-2 (hardware `FILL` and ray-engine help)

**Studied 2026-12-17 in `STUDY_RAY_AND_FILL.md`** (fit in the FPGA budget, suggested order; still no step).

**Left by the LeapNext project on 2026-12-15 with the owner's approval (a note only; no code, test or plan change was
made here).** The owner may want this studied after a test run of the first FPGA build. Nothing below is designed, built or
tried on a Pi 400 or an FPGA. The same text lives in `~/Projects/LeapNext/docs/HW_STUDY_RAY_AND_FILL.md`; if the two
differ, LeapNext's copy is newer. It is not in `STATUS.md` or `PROJECT_PLAN.md`; the owner decides whether it becomes a
step. Not committed.

# Hardware study: SCLD-2 help for a ray engine, and a hardware `FILL` (captured 2026-12-15)

**Status: ideas only, for the owner's later study in Hardware-IDE. Nothing here is designed, built, measured, or tried on a
Pi 400 or an FPGA.** Owner's note: this may need to wait until after a test run of creating the first FPGA build; the point
now is to capture the items. Hardware-IDE was read, not edited (LeapNext rule: only part H1 is approved there; anything
below is a new H part and needs the owner's approval, FPGA feasibility and a Pi 400 path, per HW's own rules).

## Basis (read, not re-measured)
Sources: `~/Projects/Leap-IDE/docs/ARCADE_RAYCASTER_CONTRACT.md`, `~/Projects/Doom/docs/LEAP_ARCADE_LESSONS.md`,
`~/Projects/2068-Hardware-IDE/docs/SCLD2_REGISTERS.md`, `DMA.md`. All ray figures are TSRun, **no memory contention
modelled, nothing run on real hardware.**

| Item | Figure | Source |
|---|---|---|
| Leap Arcade ray render, 128x96, 4 px columns | about 129k T (16x16 map), 154k T (32x32); 2 px: 221k / 267k | contract, lessons 1b |
| Doom spikes: cast per ray | 1,255 (16x16) to 1,436 (32x32) T | lessons 1b |
| Doom spikes: wall draw | about 60k T at 32 rays, 72k T at 64 | lessons 3.3 |
| Back-buffer copy (fine colour, two planes) | about 39k T, interrupts off | lessons 3.4 |
| One 16x16 billboard / worst billboard picture | about 15k T / about 97k T | lessons 1b |
| One refresh | 58,688 T | lessons |

What SCLD-2 has today (SCLD2_REGISTERS.md, DMA.md): two pictures flipped at the next frame (`$46`), mode 2 = 256x192 in 256
colours at 256 bytes a line, 512K video memory apart from CPU RAM, box fill, box copy (with a see-through colour), line,
point, 64 sprites with touch tests, view offset, a DMA copier and fill (the CPU stops while it runs), speeds 1x-8x, and
free registers `$70-$7F` (tile maps, copper, line interrupt and layers are named as candidates).

## Items, by what they could save

### 0. Hardware `FILL` (flood fill), owner's request
LeapNext's `FILL` statement is done in software: it claims four scratch banks from the memory manager (released on error
and `BREAK`) and keeps a 384 B touched-cell table (`F5_TCH`) [read in PLAN 1.4, OD19]. A chip command that does the fill
(seed point, fill colour, boundary or replace rule, mode-aware) would remove those claims and the run time, and `BREAK`
would just stop the engine. Open: the chip's pixel reads for the test, a work area in video memory (banks 56-63 are
reserved, "fonts and replacement shapes"), a bound on the work so the engine cannot run away, and a wait that
`BREAK` can interrupt. Not designed.

### 1. Textured column command (largest draw saving)
Inputs: texture column address (video memory banks 48-55 hold sprite shapes; textures need a place), step per screen
row (fixed point), screen x, top, height, optional shade index. The chip draws the column. Saves the 60-72k T wall draw.
Needs a **command queue** (a FIFO) so the CPU can post a command per ray and carry on casting; today a command is one
at a time and the CPU waits for the engine. A shade index per column would give distance fog in 256 colours without dither.

### 2. Page flip with a wait, plus a frame/line interrupt
Drawing to one picture while another is shown already exists. Missing: "flip now at the next frame and tell me when it
happened" (status bit or interrupt). Removes the back-buffer copy (about 39k T) and the open tearing question.

### 3. Scaled sprite with a column clip array
Sprite records gain a size (width and height) and the chip stretches the shape. A 128- or 256-entry clip array (wall
height per screen column, written by the CPU) clips each column. Replaces billboard cost (about 15k T each, 97k T worst).

### 4. Per-line palette table (a copper)
A table that changes a palette entry or a colour per scanline. Floor and ceiling gradients and fog for no CPU time.
Uses the free registers `$70-$7F` as the doc suggests.

### 5. Ray-step unit (largest build, largest cast saving)
Given pose and ray angle, the chip walks a map (32x32, one byte a cell, in video memory) and returns distance, wall type
and texture offset, for one ray or a batch. Replaces about 40-90k T of cast. A small DDA unit; FPGA feasibility
and exactness against the existing JS reference model must be shown first (the Doom work is bit-exact against one).

### 6. Multiply and divide
A 16x16 multiply and a divide (or the Next's extra Z80 instructions as a CPU option) would shrink the reciprocal and
height tables. Lowest priority.

## Notes for whoever studies this
- Items 1 and 2 give the most for the least hardware; 3 and 4 follow; 5 is the ambitious one.
- Cheap check first, no new hardware: run Leap Arcade's ray render at 4x in the simulator (the Pi held 4x at about 100%
  in the P4 measurements; 8x only 57.6%).
- A command queue (item 1) also helps `FILL`, long box fills and any drawing the CPU should not wait for.
- Rules to meet: FPGA-neutral and buildable, every feature works on a Pi 400 (say "not tried on a Pi 400" until it has
  been), hardware facts marked documented, consensus or unknown.
- Next step if the owner wants it: a design note per item (registers, parameter bytes, timing model, FPGA estimate, a test
  list), costed against the figures above.
