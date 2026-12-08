# `*store` and `*fetch`: strings and array rows in added memory

**Planned, not built, not reviewed, not scheduled** (added at the owner's request, 2026-12-07). Invented. Names may change.

## Aim
Keep large tables in added memory and bring one string or row at a time into a BASIC variable. This is not banked
arrays (`ROM_PLAN_FEATURES.md` 5c): BASIC never sees an element that is still in a bank. `SAVE`/`LOAD "m:..." DATA`
already moves whole arrays; the new part is reaching one piece of a table.

## Words
`*store bank,address,v` copies v to added memory. `*fetch bank,address,v` copies it back.

| `v` | Bytes moved |
|---|---|
| `a$` | the string's current length, or the whole of a one-dimension character array |
| `a$(i)` | one row of a two-dimension character array |
| `b()` | the whole number array |
| `b(i)` | one row of a two-dimension array; one element (5 bytes) of a one-dimension array |

Example, 1,000 names of 32 characters: `DIM n$(32)`, then `*fetch 0,(i-1)*32,n$`.

- Raw bytes, no header: the program works out the address. `bank` and `address` count as in `*dma`.
- A variable never changes size, so BASIC memory never moves. `DIM` it first.
- Reports: **2** variable not found, **3** subscript wrong, **B** and **J** as `*dma`. A refused statement moves nothing.
- Not in the first version: slices, more than two dimensions, simple numbers.

## How
- The word reads the variables area from `VARS` itself and works out the data's address and length. No stock routine
  changes. The subscript is read as any BASIC number.
- The copy and the bank and address checks are `*dma`'s. No new hardware, so the Pi 400 and FPGA needs are `*dma`'s.
  Not tried on a Pi 400.
- Room: the words belong beside `*dma` in bank F2 (672 bytes free before the gate, 3,139 above it; build of
  2026-12-07). The size of the code is not estimated.

## Tests, demo, speed test
Typed test with real keys; each form and report; the variable still right after `FOR`, long names and strings sit
before it in memory. Demo: look up records in a table larger than BASIC's memory. Speed: against `LOAD "m:..." DATA`.

## Open
- **A smaller way to compare first:** a function giving a variable's data address (say `@at(n$)`), used with `*dma`.
  Less code and more general, but the program must give the length and a wrong one overwrites other variables.
- When to build it. The plan gets its Opus review before any building.
