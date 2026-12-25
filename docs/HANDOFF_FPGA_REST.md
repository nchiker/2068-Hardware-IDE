# Handoff: modes 5 and 6, stock-screen link, network (written 2026-12-25)

For a later session. The owner asked (2026-12-25) for these three to be handed off, not started.
Read first: `CLAUDE.md` ("Settled for the FPGA"), `docs/STATUS.md`, `docs/HANDOFF_FPGA_RUN.md`.
Running when this was written: the faster scroll (worktree `2068-Hardware-IDE-scroll`) and cartridges (`-cart`).
Merge those first, then start from that main.

## Order
1. **Modes 5 and 6, then DMA to video** (R3b): `fpga/SCLD2_REST_PLAN.md` section 11.
   - LeapNext waits for this before its card-menu entry can require the SCLD 2. Then put `SCLD2` back in
     `LEAPNEXT_NEEDS` (`tools/fpga-card.mjs`; `fpga/STORAGE_D_REVIEW.md` finding 3).
   - Plan written before storage, sprites and drawing merged: check block RAM, cells and engine program room first.
2. **Stock-screen link and screen ROMs** (R4): same file, section 12.1. The plan calls its size estimate the least
   certain. It adds the video ROM overlay, so the ROM-from-card work is what it builds on.
3. **Network** (last, the owner's order): `fpga/REMAINING_PLAN.md` part E. No Pico W or Pico 2 W is here yet.
   E1 and E2 need no board; E3 runs on the present Pico with pretend answers and needs two more wires; E4 and E5
   wait for a Pico 2 W (check its memory size when buying).

## Size at the last release build of main (2026-12-25, drawing merged)
16,329 of 20,736 cells, 34 of 46 block RAM, 0.786 ns slack. The two running jobs add to this.

## After the three
The finished machine (section 12.3 of the rest plan): final builds, all tests once. The carrier board
(`REMAINING_PLAN.md` part D) goes when the board arrives, whatever else is running.

## How the owner wants it run
Sonnet builders, each in its own worktree; impacted tests once; release build with slack of at least 0.3 ns and no
violations. A thing that fails twice goes to an Opus review, then Fable if Opus cannot solve it (owner, 2026-12-24).
Every SCLD 2 or machine change goes into `docs/LEAPNEXT_CHANGES.md` and to the LeapNext session.
