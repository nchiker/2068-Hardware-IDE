# T80 (Z80 core), vendored for F2

| | |
|---|---|
| Upstream | https://github.com/mist-devel/T80 |
| Commit (pinned) | `1a7364c05f41f87d90633461d3734a8e99f7b43d` (2026-12-11, merge of PR #5, "timing-fixes-v2") |
| Files | `T80_Pack.vhd`, `T80_Reg.vhd`, `T80_MCode.vhd`, `T80_ALU.vhd`, `T80.vhd`, `T80s.vhd` (a plain Z80, 137,724 bytes). Not vendored: `T80se`, `T80a`, `T80as`, `T80pa`, `T80sed`, `GBse`, `T8080se`, the Z80N files (`t80n*`) |
| Licence | BSD-style (Daniel Wallner 2001-2002), kept in each file header and in `LICENSE` here. Reproduce it with any bitstream (`CREDITS.md`). Clock-enable basis: Technical Manual line 673 ("the CPU clock is stopped") |
| Copied | verbatim from `git show <commit>:<file>`; checked against the clone byte for byte (SHA-256 in `SHA256SUMS`). Never edited in place |
| Our changes | patch files in `patches/`, applied to a copy in `out/` by the bench build, never to these files |
| Note | the 2026 header block ("T80(d) fixes by Sergey Potapov") has no separate grant and its commit trailer says AI-assisted; see `fpga/figures/cores.md`, "T80 audit". The 2023 change `649d178` ("Improve internal WAIT_n", `Really_Wait`) is examined in `fpga/figures/t80-differences.md` and `fpga/figures/cores.md` |

## Patches

- `patches/0001-bench-register-load-wz-q.patch`: **bench only, never part of a build.** The upstream core already has a register
  load and readout (`DIRSet`, `DIR` and `REG` on `T80`: A, F, A', F', I, R, SP, PC, the register file, IM, IFF1, IFF2). The
  patch adds what the 1,604 vector files also set and compare: MEMPTR (`WZ`) and Q load (`DIRWZ`, `DIRQ`) and read out
  (`BWZ`, `BQ`), the "EI just ran" signal (`BSetEI`), and on `T80s` the whole set of those ports plus the machine and
  T-state counters (`BMC`, `BTS`). Every new port has a default or is an output, so unpatched code is unchanged.
  A build that uses `T80s` takes the files from here without the patch.

## Using it

`node tests/fpga-t80.mjs` copies these files to `out/fpga/t80/`, applies the patch there, converts the VHDL to one Verilog
file with Yosys and the GHDL plugin (decision F-1), and builds the Verilator bench in `fpga/sim/t80/`.
