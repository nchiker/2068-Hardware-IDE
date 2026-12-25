# Handoff: cartridges from the SD card (2026-12-25, branch cart-wt)

## State
- **Steps 1 to 4 are built** (2026-12-25; commits 8d983c8, 5aaecf2 and the next). The Opus review found the FPGA logic sound; its findings 1, 3, 4, 5 and 7 are fixed in the commit after those (6 left as it is). Nothing is pushed or merged, nothing has run on the board.
- **What there is:** the menu's C page (`fpga/boot/boot.asm`), the pages in SDRAM (`ts_mem`, `ts_romctl`, `ts_top`), the test cartridge `demos/cart-test.dck` (put into `CARTS` by `tools/fpga-card.mjs`), the note `fpga/CARTRIDGES.md`, decisions F-223 and F-224.
- **Tests that passed:** `fpga-rom-carts` (menu and load, JS), `fpga-rom-cart` (HDL against the lab; 1x, 4x, 8x, planted fault, Flight Simulator), `fpga-rom-cartfive` and `fpga-rom-cartboot` (step-end tier: the other four cartridges, and C, 1, 0 typed in the board-form bench), and `fpga-boot`, `rom-classic`, `rom-tapes`, `rom-stock`, `rom-rel`, `rom-map`, `map2`, `map3`, `card`, `store-card`.
- **Toolkit** is compared tick for tick up to the T80 core's known difference K1 at frame 134, then by its screen at frame 145.
- **Added with the fixes:** `fpga-rom-cartctl` (the flags in `ts_romctl`), the 228 limit in `fpga-gw-regs` (`gw-limit`, plant `PLANT_GW_LIMIT`), a byte changed in the load in `rom-carts`; `cart` and `cartfive` exit 77 without their downloads.
- **Release build** (after the fixes): 16,180 logic, 34 block RAM, worst setup slack 1.087 ns, 0 violations.
- **Not run:** the rest of what `node tests/run.mjs --all` selects (about 150 units, hours). The bench build script and the trace writer changed, so it reaches the machine and board units. Those last run at 8d983c8 and not since: `fpga-board-load`, `board-top`, `board-mem`, `stock-mem`, `gw-regs`, `buf-check`, `spd-core-4x`, `store-door`, `store-load`.
- **Left:** the merge of both branches, one `--all` run after it, and the owner's check on the board (copy `CARTS` to the card, C, 1, 0).

## Task (as given to the builder)
Cartridges loaded from the card and picked in the board menu, behaving as the lab does. Screen ROMs are not part of it.
Owner approved (2026-12-25) the command-bank limit dropping from 244 to about 228. Record it in `fpga/DECISIONS.md`, change `tools/fpga-card.mjs` and every check of the limit, add a `docs/LEAPNEXT_CHANGES.md` row marked not sent.
Run only impacted units, once. Release build: setup slack at least 0.3 ns, 0 violations. No push, no merge, no edit of `docs/STATUS.md` or LeapNext.
Heavy runs: `flock /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=2G ...`.
Escalation for the next session, as reported in the coordinator session: Opus reviews anything new; after 2 failures go to Opus; if Opus cannot resolve it, Fable.

Plan text: `fpga/SCLD2_REST_PLAN.md` 9 and `fpga/REMAINING_PLAN.md` part F ("Cartridges, first design").

## Facts found
- The five cartridges of `tests/programs/manifest.mjs` are all **DOCK only, no HOME pages** (cart-flight and cart-budgeter chunks 4-7, cart-chess 0-1, cart-toolkit 4-6, cart-mterm 4; all type 2, ROM).
- The files are in `/home/charlie.day/Projects/2068-Hardware-IDE/out/programs/`; the worktree has no `out/`.
- The repo has no cartridge of our own.
- Lab behaviour (`core/memory.js` insertCartridge, `app/main.js` loadFile and applySlots): types 1 and 3 are writable, 2 is ROM; an absent DOCK page reads $FF; an absent EXROM-bank page shows the stock EXROM. A cartridge stays only with the classic ROM. Inserting a cartridge ejects the tape, and inserting a tape ejects the cartridge. A file that does not parse leaves the previous cartridge in.
- Slow-door tags belong to ROM bytes, so a cartridge page must not be tagged.
- Classic has no command banks, so the gateway, its doors and the DMA are off with a cartridge.

## Proposed design
- **SDRAM:** bank 2 pages 236-251, page = 236 + {exrom, chunk}. Command banks then stop at **228** (pages 8-235).
- **ts_romctl:** 16 "there" and 16 "writable" flops. Boot port `$C5`: `0x40 | writable<<4 | page` sets one page, `0x60` clears all (no clash with A5, C0, C2, B0-B3). Outputs off while `boot_open` (the EXROM check pages chunk 1). Kept through reset and menu visit; cleared on `sel_ev`. `$C7` read bit 2 = a cartridge is in.
- **ts_mem:** `is_cart = paged && on[{exrom,c}] && !is_ov && !is_map`; take it out of `is_ex` and `is_dock`; OR it into `ext_ov`; add writable cartridge to `ext_wr`; output the 4-bit index. `ts_top` puts 236 + index on `ov_addr`.
- **ts_sdram_port:** CPU writes do not reach bank 2 today. Add `ext_ov` to `sdw`, and make `lb` = 2 whenever `ext_ov` (keeps the read buffer coherent). `ext_wr` is never high with `ext_ov` now, except under planted faults.
- **Wiring:** new `ts_machine` ports must be tied in `ts_top`, `fpga/sim/board/board_machine_top.v` and `fpga/sim/machine/machine_top.v`.
- **Timing risk:** the 16:1 flag select feeds `ext_ov`, then the address and the read buffer's compare. Watch it in the release build.
- **Boot program:** `C` lists `CARTS/*.DCK`, reusing the tape page code (9 a page, SPACE more, 0 back, a "none" key). Read the file byte-wise across sectors: a check pass first (keeps the old cartridge on a bad file), then load. Bank 255: `NOT THIS KIND YET`. After a pick: clear the tape, row 0 highlighted, no countdown. Picking a tape or starting any other set writes `0x60`. Check the 8K size (`BOOT_END`).

## Proposed tests
- JS boot bench (`tests/fpga-rom.mjs`, new part; card recipes in `fpga/sim/boot/cards.mjs`): list, none, bad file, HOME file, tape/cartridge exclusion; bank 2 and flags equal `parseDck`.
- HDL against the lab: register a scenario with `insertCartridge` (`fpga/sim/trace/scenarios.mjs`), card-form bench as in the `stock` part, flags as new bench inputs, pages preloaded at `0x1D8000`. The five cartridges to their first screen, and our own.
- One end-to-end run in the BOOT_RUN bench (`--boot-card`; it needs a key sequence, today `--boot-key` holds one key).
- A planted fault where a ROM page takes writes.
- Own test cartridge (LROS or machine-code AROS; header in Technical Manual 5.1, from line 2655 of the text file): a ROM page, both writable kinds, an EXROM-bank page, a read of an absent page, a write to ROM.
- Limit checks to change: `fpga/boot/boot.asm` (about lines 599-622), `fpga/rtl/board/ts_gw.v` (`ov_open`), `ts_romctl.v` (frame 89, `<= 244`), `tools/fpga-load.mjs`, `tools/fpga-card.mjs`, `fpga/sim/boot/cards.mjs` (card C6), `tests/fpga-rom.mjs` (test 11). Leap Next: ask whether it uses banks 228-243 (unknown).

## Next steps
1. Limit 244 to 228, with DECISIONS and LEAPNEXT_CHANGES rows.
2. RTL, then the HDL compare on one cartridge.
3. Boot program and the JS bench.
4. Own cartridge, the five, end-to-end; Opus review; release build; board check by the owner.
