# `*store` and `*fetch`: strings and array rows in added memory

**Built** 2026-12-07 on branch `dma` (owner, 2026-12-07: "i want it build"; as built: `COMMANDS.md`). Plan reviewed by Opus 2026-12-07; its findings are below. Invented. 379 bytes of bank F2. Not tried on a Pi 400.

## Aim
Keep large tables in added memory and bring one string or row at a time into a BASIC variable. This is not banked
arrays (`ROM_PLAN_FEATURES.md` 5c): BASIC never sees an element that is still in a bank. `SAVE`/`LOAD "m:..." DATA`
already moves whole arrays; the new part is reaching one piece of a table.

## Words
`*store bank,address,v` copies v to added memory. `*fetch bank,address,v` copies it back.

| `v` | Bytes moved |
|---|---|
| `a$`, `a$()`, `b()` | all the data: a string's current length, or a whole array of any dimensions |
| `a$(i)`, `b(i)` | part i of the array's first dimension (data length / first dimension), at any number of dimensions: a row, or one character or number if there is one dimension. On a simple string: report 3 |

Example, 1,000 names of 32 characters: `DIM n$(32)`, then `*fetch 0,(i-1)*32,n$`.

- Raw bytes, no header: the program works out the address. `bank` and `address` count as in `*dma`.
- A variable never changes size, so BASIC memory never moves. `DIM` it first.
- Reports: **2** variable not found, **3** subscript wrong, **B** and **J** as `*dma`. A refused statement moves nothing.
- Not in the first version: slices, a second subscript, simple numbers, long names (**C** when typed).
- A bad subscript gives the report stock gives for the same one (check `b(0)`, `b(-1)`, `b(70000)` on the emulator).
- A zero length moves nothing, but bank and address are still checked. `*fetch 254,n,v` fills v with byte n; `*store 254` is B.
- **Limit, as `*dma`:** the copy uses the 2068's own RAM, so a program that pages another bank over its variables gets wrong results.

## The name `*fetch` is shared (owner, 2026-12-07)
`*fetch "url"` (the planned network word, `MACHINE_PLAN.md`) and `*fetch bank,address,v` are one word: a string first
means the network, a number means memory. The network form is not built, so a string first is refused today. Whoever
builds it must also take a string expression such as `u$` there.

## How (from the review)
- Order: number, comma, number, comma, one letter (either case), then `$` and/or `(`, an optional number, `)`; then
  `ends`. Nothing of the word's may be on the machine stack at `ends`. No number is read at `)`.
- Variables are searched only when running, after `ends`: a typed line naming an undefined variable is accepted.
- The search is the word's own, stepping with stock's `RECLEN` `$1720` (add to `names-stock.inc`). `FIND_N` is hidden
  behind the bank. `b()` matches the array record only, not the number or `FOR` variable `b`.
- Copy by DMA only (no window: it borrows a slot that can hold the variables). The start and error code at the end of
  `dmacmd` become one routine shared by the three words. Every check comes before the copy.
- Reports 2 and 3 are raised as bank F3 raises its own.
- No new hardware, so the Pi 400 and FPGA needs are `*dma`'s. Not tried on a Pi 400.
- Room: bank F2, 672 bytes free before the gate; estimate 200-300.

## Tests, demo, speed test
Typed test with real keys; each form and report; both letter cases; number, array and `FOR` `b` all present; `DIM a$`
after `LET a$`; a 3-D array; `b( )`; a variable in the subscript; `n`, `ab$` and `a$(1 TO 2)` refused when typed.
Demo: look up records in a table larger than BASIC's memory
(256 records of 32 bytes to a bank: `*fetch INT (r/256),32*(r-256*INT (r/256)),n$`). It explains itself on screen and
looks good. Speed: against `LOAD "m:..." DATA`.

## Dropped
`@at(n$)` with `*dma`: it needs the same name reading, and loses the safety that a copy only writes inside the variable.
