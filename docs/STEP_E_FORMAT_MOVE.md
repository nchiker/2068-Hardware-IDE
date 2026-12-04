# Plan: plain FORMAT and MOVE (draft for the owner, 2026-12-04)

Asked by the owner after "plain CAT and ERASE, drop the star versions". Nothing here is built or agreed.
V = read in the ROM disassembly or the Technical Manual; I = inferred.

## What the stock ROM does (V)
- `FORMAT` and `MOVE` are keywords (tokens `$D0`, `$D1`). Their handlers are at `$25CC` and `$25D0` (`out/rom-disasm/movable/home.inc:7091-7100`),
  shared with `CAT` and `ERASE`: when a line is checked, the rest of the statement is skipped (`SKIPIT`, `home.inc:7005`), so anything
  after the keyword is accepted; when run they give **J Invalid I/O device** (`$2567`).
- The Technical Manual lists them "Not Applicable" (lines 1958-1961) and suggests intercepting them for new devices (lines 2237-2239).
- So each can get its own door at its handler address, as plain `CAT`/`ERASE` will (decision 17): FPGA cost two more fetch comparators.
  Without our hardware they stay J. Syntax checking stays stock: the bank reads the line itself when it runs.

## Proposed use (Interface 1 in spirit, our names)
| Typed | Does | Interface 1 had |
|---|---|---|
| `FORMAT "m:";n` | make the RAM disk n banks of added memory (8K each); replaces `*ramdisk n` (removed) | `FORMAT "m";1;"name"` (prepare a cartridge) |
| `FORMAT "m:";0` | remove the RAM disk, give the banks back | - |
| `FORMAT "c:"` | **not offered** (J): emptying the card is done in the Files panel or on a PC (recommended; see decision F2) | - |
| `MOVE "c:a" TO "m:b"` | copy a file between devices, or within one (`c:` to `c:`, `m:` to `c:` ...) | `MOVE "m";1;"a" TO "m";2;"b"` |
| `MOVE "c:log" TO #2` | type a file on a stream (the screen) | `MOVE "m";1;"x" TO #2` |
| `MOVE #4 TO #3` | copy one open stream to another until end of file | `MOVE #4 TO #3` |
- A name with no dot gets `.TAP` as everywhere in E. `MOVE` to a file that exists: replaces it (Interface 1 refused; see decision F3).
- Tape is not a `MOVE` source or target (`t:`: J): a tape block has to land in memory first; `LOAD` then `SAVE` does it.

## How (I)
- **Doors:** `$25CC` and `$25D0` in `core/command-hw.js`, run time only, through `enter()` (keeps the chosen register), as CAT/ERASE.
- **Code:** bank F3 (above the gate, `$3046-$3C88`, 3,139 bytes free before E3 grows it); about 250 bytes for MOVE, 80 for FORMAT (I).
- **MOVE between files:** two handles of the storage part (or the RAM-disk driver), 256 bytes at a time through a buffer in system-RAM bank
  `$FF00` (offsets above C3's 3,105): select A, `INIR`; select B, `OTIR`; BREAK checked between pieces. No new storage command.
  A copy inside the helper firmware (one command, no Z80 bytes) is a later speed-up, not needed.
- **MOVE with streams:** the channel input and output routines, one byte at a time, until end of file (report 8 ends it quietly).
- **FORMAT "m:";n:** what `*ramdisk n` was to do in E6, under this name: needs added memory (else J), n too big (4 Out of memory), the
  reserved-banks register of decision 9.

## Where in E
- `MOVE` between `c:` files and to streams: with E5 (it needs `OPEN #` streams). `m:` forms and `FORMAT "m:"`: E6, which then builds no
  `*ramdisk`. Typed tests first, as every part: `MOVE "c:hi" TO "c:hi2"`, `CAT`; `MOVE "c:log" TO #2` shows the lines; `FORMAT "m:";4`,
  `SAVE "m:x"`, `MOVE "m:x" TO "c:x"`, `FORMAT "m:";0`.
- Speed test: MOVE of a 48K file `c:` to `c:` and `c:` to `m:`, in frames. Not tried on a Pi 400.

## Decisions for the owner (recommendation first)
- **F1.** `FORMAT "m:";n` replaces `*ramdisk n` (star word dropped). Alternative: keep `*ramdisk`.
- **F2.** `FORMAT "c:"` not offered (J). Alternative: `FORMAT "c:"` empties the card after a `y`/`n` question.
- **F3.** `MOVE` onto an existing file replaces it. Alternative: refuse it (F, as Interface 1 did), `ERASE` first.
- **F4.** `MOVE` covers files and streams (`TO #n`, `#n TO #m`), not tape. Alternative: files only.
