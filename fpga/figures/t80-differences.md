# T80 against our Z80: what F2 measured (summary)

For the Opus decision point (reuse list, HDMI encoder are not decided here). Marks: V = measured here, once; R = a reading of the VHDL, not proven by a fix. Data: `t80-vectors.md` (generated), `cores.md` (size, licence, register gap).

**What was run.** T80s (mist-devel/T80 `1a7364c`, Mode 0, T2Write 1, IOWait 1, vendored in `fpga/vendor/t80`) in Verilator, against all 1,604 per-instruction vector files (1,000 vectors each; 1,604,000 in all), T-state by T-state on the bus, with the registers loaded by a bench-only port. Our JS Z80 is the reference the vectors came from. Result (V): **68,838 vectors differ (4.3%), all sorted; 1,522 of the 1,604 files are identical to the vectors in every kind**, including every flag, every undocumented X/Y flag, Q (SCF/CCF), memory writes, port accesses, the instruction length and the interrupt-enable state. Taking the clock enable away at random changed nothing in any file (V): this is the SCLD's way of holding the CPU.

## The differences, by kind
| Kind | Vectors | Instructions | What it is |
|---|---|---|---|
| memptr | 32,849 | LD (nn),HL / LD HL,(nn) and the DD, FD and ED forms (LD (nn),rr, LD rr,(nn)), RET and RET cc (and DD/FD copies), RRD, RLD, CPI, CPD, CPIR (3 vectors), OUT (n),A | WZ (MEMPTR): after the 16-bit loads it holds nn, expected nn+1; after RET the high byte is wrong; CPI/CPD do not advance it. Only visible through BIT n,(HL) X/Y flags and nothing else: **no program that is not a test of MEMPTR sees it** (R) |
| bus_pins | 30,000 | IN A,(n), OUT (n),A (with DD/FD copies), IN r,(C), OUT (C),r, INI/IND/OUTI/OUTD and the repeat forms | the vectors have IORQ with RD/WR only in the wait T-state (T3); T80 asserts it from T2, so two T-states instead of one. Same instruction length, same address and data (V). Matters for the SCLD's port decode timing only |
| regs | 4,000 | DD 13, DD 1B, FD 13, FD 1B | INC DE and DEC DE behind an IX/IY prefix change the low byte of BC instead of DE. A real T80 bug; it existed before the 2026 fixes (V). In the `RegAddrA` mux of `T80.vhd` the case "IncDec_16 = 01 with XY_State not 00" has no term and falls to the stale `RegAddrA_r` (R). Real code does not use it (no one writes DD 13 on purpose) |
| p | 2,000 | LD A,I (ED 57), LD A,R (ED 5F) | the P/V flag copy of the interrupt flip-flop when an interrupt arrives during the instruction (the NMOS bug) is not modelled; in the 13 interrupt scenarios below it shows as F differing by 4 |
| flags, flags_xy, q, ei, iff_im, memory, port, length, bus_addr, bus_data | 0 | | identical |

**Interrupt timing (V).** 13 scenarios (INT in IM 0, 1, 2, NMI, during LDIR, HALT, after EI, after LD A,I, etc.) run on T80 and on our JS Z80: T-states taken, return address, IFF1/IFF2, R and F are identical in 12; the 13th (`ld_a_i_int`) is the p difference above. Not covered: exact acknowledge cycle shapes beyond what the bench models.

## The 2026 fixes (commit 6ccda1d, "T80(d) fixes by Sergey Potapov")
The same bench on T80 one commit earlier (`f7f776b`, V): flags 2,963, flags_xy 5,929, bus_addr 1,999 and memptr 45,839 vectors differ. So the 2026 fixes remove all flag and X/Y flag differences (SCF/CCF, the block repeats, INxR/OTxR) and 13,000 of the MEMPTR ones. No new difference showed up. They have no separate licence grant and are AI-assisted (`cores.md`, "T80 audit"). The DD 13 bug, the IORQ timing and the p difference are older than them.

## WAIT and the SCLD (`Really_Wait`, commit 649d178, 2023)
`Really_Wait <= not Wait_n and (Write_i or not NoRead_i)`: WAIT_n only holds a cycle that does a write or a read; internal cycles ignore it. The real 2068's SCLD does not use WAIT_n: it gates the CPU's clock. With a clock enable (T80s has `CEN`) the CPU simply does not see those T-states, and the vectors pass unchanged with the clock enable dropped at random (V, all 1,604 files). So `Really_Wait` does not matter for the SCLD as designed. If a design wants to use WAIT_n instead, the change is the one to test (not tested).

## Size
Gowin: 2,472 logic cells + 1 block RAM, 632 registers (the VHDL route), or 2,353 cells, no block RAM and 409 registers via Yosys-made Verilog; Fmax about 48.5 to 52 MHz, against our 28.224 MHz. The 632 against 411 registers is explained in `cores.md` ("Register gap").

## ZEXDOC and ZEXALL (V, 2026-12-18; `tests/fpga-t80-zex.mjs`)
Frank Cringle's exerciser (agn453/ZEXALL `319f7f9` binaries, GPL-2.0, fetched into untracked `test-data/zex/`), 67 tests each, every test in its own process, on T80s in Verilator at about 0.4 to 0.9 million simulated T-states a second (about 11.4 billion T-states for the 64 complete tests of one program).
- **ZEXALL: 64 of 64 complete tests print OK**, run in 5,534 s with 6 jobs. **ZEXDOC: 64 of 64 OK**, 5,801 s with 7 jobs. That includes every flag test (the undocumented X/Y flags, `<daa,cpl,scf,ccf>`, `<rrd,rld>`, `bit n,(<ix,iy>+1)`, block moves and compares) and the 16-bit add/adc/sbc.
- **Three tests were run reduced, not whole:** `aluop a,<b,c,d,e,h,l,(hl),a>` (test 5, 20 billion T-states), `aluop a,<ixh,ixl,iyh,iyl>` (6, 10 billion) and `aluop a,(<ix,iy>+1)` (7, 5 billion) would take about 22 hours of one core together. For each, bits of the test's counter mask were cleared (6, 5 and 4 bits: 64, 32 and 16 times fewer iterations, about 0.3 billion T-states each) and the same changed program ran on T80 and on our JS Z80: **the CRCs match in all 3 tests of both programs** (ZEXALL: 38b63578, 59053af7, 7e15e166; ZEXDOC: b052af7f, c7a03ab9, 3f14d7a7) and the T-state counts agree to within 1. That compares T80 with our Z80 on those tests (our Z80 passes the whole ZEXALL: 46.7 billion T-states); it does not say that T80 passes the whole original tests. `--full` runs them whole.
- The vectors' differences above (MEMPTR, IORQ timing, DD 13, the LD A,I interrupt latch) are not seen by ZEX: it compares CRCs of registers, flags and memory after each instruction, with no bus timing, and does not read WZ.
