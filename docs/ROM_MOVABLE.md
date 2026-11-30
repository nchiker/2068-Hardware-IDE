# Movable stock ROM

The stock HOME ROM and EXROM can be assembled with their code moved. This is a tool and a table of fixes.
No disassembly and no ROM bytes are in git. Source used: David Anderson's disassembly (CC BY-SA 4.0), in
`out/rom-disasm/original/`. Rights to Timex's code are still unsettled (`STATUS.md`).

## Commands (need sjasmplus)
| Command | Does |
|---|---|
| `node tools/rom/movable.mjs` | writes `out/rom-disasm/movable/` (`rom.asm`) and checks both ROMs against stock |
| `node tools/rom/move.mjs --compare` | six moved ROM pairs, static check, comparison suite (about 15 min) |
| `node tools/rom/residual.mjs` | after `move.mjs`: compares every checkpoint, setting aside only `BREG` |
| `node tools/rom/coverage.mjs` | which ROM code the suite runs; report in `out/rom-disasm/coverage.txt` |

Files: `fixes.mjs` (the table: addresses, label names, reasons), `build.mjs`, `calculator.mjs` (finds the
calculator's jumps), `layout.mjs` (what must not move), `reviewed.mjs`, `staticcheck.mjs`, `convert.mjs`.

## Proven
- Unmoved, both ROMs are **byte for byte stock**. They are one assembly with shared labels, both directions.
- Jumps and calls become labels by rule. Any other 16-bit number from `$0020` to `$3FFF` must be in the table
  as an address or a constant, or the build stops. Smaller numbers are counts or fixed restarts.
- Counts: 1,764 addresses, 10 address expressions, 72 listed constants, 122 values above the ROMs.
  Each is in `movable/numbers.tsv`. (8-bit operands are counted as constants; see "Hand-read only".)

Results of the six variants (1,093 cases and the boot screen; unused space filled with `RST 0`):
| Variant | Padding (HOME; EXROM; RAM block / relocation list shift) | Moved HOME / EXROM | Suite |
|---|---|---|---|
| all-max | 36 at `$0074`; 87 at `$0068`; 299 / 257 | 99% / 93% | 36 differ, `BREG` only |
| all-one | 1; 1; 1 / 1 | 99% / 93% | same |
| spread-a | 36 places of 1; 84 of 1; 255 / 129 | 99% / 93% | 10 differ, `BREG` only |
| spread-b | 36 of 1; 29 of 3; 257 / 3 | 94% / 92% | 10 differ, `BREG` only |
| odd-sevens | 5 of 7; 5 of 17; 13 / 255 | 91% / 91% | same |
| middle | 35 at `$226B`; 85 at `$0BD1`; 0 / 0 | 43% / 16% | same |

Percentages leave out fillers and the font. What stays put is the fixed list below.

**`BREG` (`$5C67`): a difference that I think the suite should ignore. `tests/` is unchanged, so it still
exits 1.** The ROM starts a command with `PUSH BC` / `RET`, so B holds the high byte of the command's address.
When the command enters the calculator, B is saved in `BREG`. Example: GO TO's code moves from `$1Exx` to
`$1Fxx` and `BREG` goes `$1E` to `$1F`. It differs only where padding moves a routine across a page.
`residual.mjs` checks every checkpoint and accepts only that exact pair of bytes: all 2,417
checkpoints of all six variants have **no other difference** (`BREG` set aside 48, 12 and 12 times).

Static check, each variant: all 138 one-byte offsets (22 are calculator jumps) reach the same place. Every
unchanged two-byte value in data that reads as a moved address is inside a range in `reviewed.mjs` (text,
tables, font, calculator data). Those ranges were judged by reading; the check only finds what is outside them.

## Faults found and fixed (an exact rebuild showed none of them)
- Calculator jumps are one-byte offsets that cross machine code. Found by the suite (numbers printed as
  `1E-38`). All are now found by walking every calculator program, and each is `label-$`.
- The walk then found calculator "end" plus `SCF` shown as a `JR` at `$1D93`. It also stops the build if
  calculator data is assembled as instructions.
- Hidden code written as bytes (`JP` at `$29B3`, `CALL` at `$3819`); data shown as instructions (`$26FC`,
  `$31B0`, `$380C`, `$381F`); channel defaults (`$11AA`); expression offset table (`$294C`).
- sjasmplus **silently cuts** an out-of-range offset byte to 8 bits. Found by odd-sevens timing out. Every
  one-byte offset now has an `ASSERT`.
- Number-looking addresses: stream defaults base `$13B2` (equals `RDCH` by chance), INK table base `$1C0B`,
  `CHARS`, key table bases. And `$251B`: an 8-bit number tied to the low byte of the syntax table.

## Fixed places
| Place | Why |
|---|---|
| HOME `$0000-$0073` | restarts, IM 1 interrupt `$0038`, NMI `$0066` (Z80) |
| HOME `$3D00-$3FFF` | font; programs and `CHARS` use it |
| EXROM `$0000-$0067` | restarts, interrupt and NMI vectors when paged in, start-up copy code |
| EXROM `$1ED0-$1FFF` | service table, indexed from `$1FFF` by the RAM dispatcher |
| EXROM byte `$174F` (`$80`) | purpose unknown, so left in place |
| EXROM `$1000-$1623` | moves **only as one piece**: HOME and user code call fixed RAM addresses inside it |
| EXROM `$1D00-$1D7B` | relocation list; moves as a piece; its entries are RAM addresses |
| Inside HOME | key tables, beeper loop, channel defaults, INK class bytes, `ON ERR`'s "return +7", tape messages (`layout.mjs`) |

Free room: HOME only 36 bytes (`$3CDC-$3CFF`). EXROM 88 before the RAM block; after it, the fillers let the
block move 299 bytes. That they are unused rests on reading and on the trap fill in tested paths only.

## Unsure classifications
- `$25BF` calls EXROM `$0F09`, and EXROM `$0F47` calls HOME `$255D`: both mid-instruction in stock, probably
  stale. Service table `$1FEE` holds `$0EA3`, also mid-instruction (`CHG_V` is `$0E8E`). All three follow
  their code, keeping stock's behaviour. If outside code relies on the old numbers, this is wrong.
- Bank probe `$08E7`, `$0A4C`: treated as addresses (it compares this ROM's byte with a bank's byte).
- `$0ADE` `$0038`: treated as the fixed vector address in a cartridge bank.
- `$251B`: stock adds `$D4` to a low byte, perhaps itself a bug. The expression keeps stock's result.
- `$0E1B` `$0630` (copy length) stays a number: right only while the RAM block keeps its size. It also
  copies 12 filler bytes after the block.

## Hand-read only, and unexecuted code
- Split high/low bytes and compares with part of an address: no tool can find these in general. Found by
  reading: `$1C0B`, `$251B`, `SLVM`'s `PASAVE+1`. I read both ROMs' instructions once; there may be more.
- The suite runs **88.8%** of HOME instruction bytes (11,544 of 12,993) and **62.2%** of EXROM's (3,418 of
  5,495). Address operands on lines that never ran: **HOME 91 of 1,275; EXROM 107 of 280.**
- Not run by the suite, so a stale address there would be invisible to it: EXROM cartridge/bank detection
  (`BLDSCT`, `EXTINIT`, `INITSYSVAR`), video-mode change (`CHG_V`, `OPDFIL`, `CLDFIL`, the relocation list's
  use), the RAM bank-switch services (dispatcher, `XFER_BYTES`, bank reads and writes), `PASSIN`; HOME
  cartridge BASIC (`AROS`, `AR_NXT`, cartridge parts of `READ`), new devices (`NEWDEV`, `OPCHAN`, `CLCHAN`),
  `RESET *`, and `USR` bank handling. Full list in `coverage.txt`. So **moving the relocation list and much
  of the EXROM is checked statically only.** Running ran does not mean every branch or address use was tried.

## Risks
- Software that calls or `PEEK`s the ROM at stock addresses breaks when code moves (font and restarts stay).
- A new edit can push a short jump or offset out of reach. The assembler then stops; that is intended.
- A new `label-$` table, calculator entry point or position trick must be added to the table by hand.
- Cassette and beeper loops moved without a timing difference in this simulator. Real hardware: not tried.
- Next proof worth adding: cartridge (`.dck`) cases, a video-mode change call, and the service table.
