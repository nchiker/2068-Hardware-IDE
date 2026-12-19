# Handoff: FPGA build (written 2026-12-18, updated after F2)

Start with `fpga/PLAN.md` (the plan, roles, ladder), `fpga/DECISIONS.md` (F-0 to F-40), then `fpga/figures/nextnano.md`, `cores.md` and `docs/FPGA_ARCHITECTURE.md` 4.1 (measured figures, marked V). Everything is on `main` and pushed (the `dma` branch was merged and deleted 2026-12-18; F1b is done too, see STATUS and `fpga/QUESTIONS.md`). You are the Sonnet orchestrator: run the plan, start builders (Sonnet) and reviewers (Opus, a fresh agent each time), never decide design yourself. Agent calls in auto mode must be sent from a script of literal values only; default mode is simpler.

## Done
- **2026-12-19 (after F3):** F2 and F3 done and reviewed; the SDRAM tester finished and run on the board (B3: PASS, wide clock-phase window; chip minimums not yet measured); B2 run on the board earlier (modes 2, 3, 0, 1 show; mode 4 waves). The night's log and the morning summary are at the end of `docs/RUNBOOK_FPGA_NIGHT.md`. **The next session starts from `docs/RUNBOOK_FPGA_AFTERNOON.md`.**
- **Plan reviewed by Opus** (12 findings fixed): F1b added, F2 register-load port, tests that cannot run exit 77, ladder gaps closed, licence rules (no encrypted Gowin IP).
- **F0:** OSS CAD Suite 2026-12-17 in `~/Applications/oss-cad-suite` (not on PATH: use its `bin/`). Place and route is `nextpnr-himbaechel --device GW2AR-LV18QN88C8/I7 --vopt family=GW2A-18C` then `gowin_pack -d GW2A-18C`; there is no nextpnr-gowin. Versions in `fpga/tools.lock`. Counter checked in Yosys, nextpnr, Verilator; `gw_sh` itself not rerun after the install; `tests/fpga-tools.mjs` not written yet.
- **F1:** NextNano builds on Gowin 1.9.11.03 (about 7 min; no need for 1.9.12.03). Whole design 11,643 LUT4, 5,778 registers, 36 of 46 block RAM, 85% of slices. Cores measured alone in Gowin and the open flow (T80, JT49 x1 and x2, SDRAM controller, HDMI). GW2AR-18 has 48 hard 18x18 multipliers. SDRAM controller alone places in Gowin at 118.6 MHz against 112.5 (about 5% margin; the stuck page F1-1 is resolved: Gowin needs NextNano's exact SDRAM port names).
- **Owner decisions this session:** wired Spectrum matrix keyboard primary, PS/2 fallback, USB later (F-5; the owner has a working PS/2 keyboard and will need a physical 2068 or Spectrum keyboard/membrane for the matrix); do not use NextNano's HDMI encoder (non-commercial licence); SDRAM controller is used under the repo's GPL-3; T80 audited (F-6).
- **Opus review of F1 fixed:** the 0.73 ns slack at 28 MHz is a NextNano half-cycle path, not a CPU limit (design rule: no half-cycle paths at 28 MHz); RAM16 counts as 6 logic cells (NextNano's sprites are about 2,200, not 942); budget with Gowin's figures; headroom is 15% of slices.

## What the numbers say
Stock base about 5,000 to 5,500 logic cells of about 14,400 usable; the study's invented blocks need about 6,000 to 8,800, so the spare is 0 to 3,000. The ray and FILL ideas (guessed 1,800 to 3,200) do not fit at the high end. Block RAM: about 38 of 46 with the study's blocks. The risk is the 112.5 to 141 MHz SDRAM and DVI clocks, not the 28 MHz clock.

## Open items (owner not needed unless noted)
1. **Not done from the plan's flow:** F1 had one Opus review (the end one); no mid-step review. Fine to move on.
2. **Reuse list (F-19, Opus recommendation, confirmed by the owner 2026-12-19; `docs/OWNER_QUESTIONS.md`):** T80 as it is; our own SDRAM controller grown from the tester's engine (NextNano's is the fallback); JT49; keep our own DVI encoder (ran on the board in B2); no sound over HDMI yet. hdl-util/hdmi stays a candidate only if sound over HDMI is wanted.
3. **T80 (F2 done 2026-12-18, review fixed):** vendored in `fpga/vendor/t80`; measured against our Z80 in `fpga/figures/t80-differences.md` (summary) and `t80-vectors.md` (data). Differences: MEMPTR, IORQ in two T-states where the vectors have one (real chip unknown), DD/FD 13/1B bug (acts on the whole BC pair), LD A,I latch; ZEXDOC/ZEXALL: 64 of 67 tests whole and OK, 3 reduced and compared only with our Z80. `Really_Wait` checked: the SCLD gates the clock, the clock-enable stall test passes. The 632 against 411 registers is explained (`cores.md`, "Register gap"). The 2026 fixes remain AI-assisted without their own licence grant (F-6 audit). **Next: Opus's decision point (reuse list, HDMI encoder), then F3.**
4. Open-flow SDRAM figures come from the old wrapper and were not rerun. Wrapper cost is not subtracted from any figure. All placements are one seed.
5. T80 and JT49 are vendored in `fpga/vendor/` with CREDITS.md rows; JT49 has one patch. Nothing else is vendored.
6. The matrix pins (from NextNano's README) must be checked against our own pinout in F5.

## Next
1. F1, F1b, F2 and F3 are done (see STATUS; F3: `fpga/figures/trace.md`, `fpga/F3_BRIEF.md`, decisions F-20 to F-24). B2 partly done on the board (see `fpga/figures/test-pattern.md`). B3 (SDRAM tester) is ready to load. Slow units run by name: `node tests/run.mjs fpga-t80-vectors` (about 5 min), `fpga-t80-zex` (about 3 hours), `fpga-trace-boot` (24 s).
2. The owner answers `docs/OWNER_QUESTIONS.md`. Opus decides what the SDRAM tester measures next (datasheet figures, a test that bites for tRCD/tRP, waits for 4x and 8x); Fable decides the machine clock scheme (F-9) with B2 and B3 as inputs. See `docs/RUNBOOK_FPGA_AFTERNOON.md`.
3. F4 is done and reviewed (2026-12-19): the stock machine in HDL, simulation only, equal to the JS machine row by row for 300 boot frames and three programs; results `fpga/figures/stock.md`, decisions F-25 to F-40, brief `fpga/F4_BRIEF.md`. JT49 carries one patch (F-40, 16-level envelope), applied to a copy in `out/fpga/jt49/` by `fpga/sim/jt49.mjs`; to rebuild the Gowin or Yosys figures run `node fpga/figures/src/scripts/stock_prep.mjs` first. The unit limit of 30 s holds for a warm run alone, not with 4 jobs. Next: F5 board design (needs the owner's parts-list answer and B3b, F-37 gives the clock scheme), B4 stock 2068 at 1x. Later: the DD/FD INC DE patch for T80 as its own part.
Run flow per step: one builder runs the parts straight through, commits and pushes each part (own paths only), two Opus reviews, docs at the end; two strikes then the ladder (`fpga/stuck/`).

## Environment notes
- Gowin wrappers `~/.local/bin/gw_sh` and `gw_ide`; `gw_sh` prints a harmless Qt wayland notice.
- Source clones outside the repo in `~/fpga-src/` (NextNano, T80, hdmi-candidates): untrusted, never run their scripts.
- Another Claude session (LeapNext tests) shares the machine's 8 cores: build times are inflated, figures are not.
- Nothing has been run on a board or a Pi 400.
