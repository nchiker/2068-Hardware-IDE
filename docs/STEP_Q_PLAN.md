# Step Q: keyboard registers, and `@key(n)`

**Plan (2026-12-08). Not reviewed, not built.** Invented. The register range was set aside earlier
(`HARDWARE_CONTROL.md`, "Keyboard"); the owner put this next on 2026-12-08.

## 1. What it gives a program
The keyboard design (`keyboard/layout.mjs`, draft 5) has 31 keys a 2068 does not: arrows, F1-F5, EDIT, DELETE and the
rest. Today each only presses stock keys (the left arrow is CAPS SHIFT + 5), so a program cannot tell them apart, and
several together confuse the stock matrix. With the registers a program reads each new key by itself, any number at once.

## 2. Registers (part bit 3 of `$04`)
| Reg | Read | Write |
|---|---|---|
| `$20-$23` | new keys, 1 while held; key n is bit (n AND 7) of `$20 + INT (n/8)` | ignored |
| `$24` | the control bits | bit 0: the new keys stop pressing stock keys |
| `$25` | version, 1 | ignored |
| `$26-$2F` | 0 | ignored |

| n | Key | n | Key | n | Key |
|---|---|---|---|---|---|
| 0-3 | left, right, up, down | 15 | EXTEND MODE, left | 23-24 | `;` `"` |
| 4-8 | F1-F5 | 16 | EXTEND MODE, right | 25-27 | `,` `.` `/` |
| 9-11 | EDIT, DELETE, CAPS LOCK | 17 | SYMBOL SHIFT, right | 28 | spare, top right |
| 12-14 | TRUE VIDEO, INV VIDEO, GRAPH | 18-22 | `-` `=` `[` `]` `\` | 29-30 | spare, by up arrow; spare, Fn place |

- The registers follow the key's **place**, not the character it types: Shift with `;` still reads key 23.
- **`$24` bit 0 is cleared at reset, `NEW` and every report**, by the means that quiets the second sound chip. Otherwise
  a program that stopped would leave no DELETE or arrows to edit it with.
- The stock matrix, `INKEY$` and `IN 254` are unchanged while bit 0 is clear.

## 3. From BASIC
- `@key(n)`: 1 while new key n (0-30) is held, else 0. B for another n. `IF @key(0) THEN LET x=x-1`.
- `*keys n`: n=1 sets bit 0 of `$24` (the new keys only report), n=0 clears it. Machine code writes `$24` itself.

## 4. Behind it in each form
| Form | |
|---|---|
| Simulator | the page maps the PC key's place (`event.code`): arrows, F1-F4, Tab, Backspace, Caps Lock, Page Up/Down, the Windows key, Alt, right Ctrl, the punctuation places, Delete/Home, End. F5 stays the browser's, except full screen and the kiosk. The Fn place cannot be seen by a browser |
| Pi 400 | the same page. Which of these keys the Pi 400's own keyboard sends is not known; to be tried on it |
| FPGA | the keyboard controller sets 31 flip-flops and, while bit 0 is clear, presses the matrix combination. Guess: under 100 LUTs. A USB keyboard needs its host part first (`FPGA_BOARD_CHECK.md`). Not designed |

## 5. Parts
| Part | Does |
|---|---|
| Q1 | the part (`core/`), the page's key mapping, bit 0, the clearing |
| Q2 | `@key(n)` and `*keys`, typed with real keys |
| Q3 | demo: the keyboard drawn on screen, keys lighting as they are held, and a ship steered by the arrows; speed test (`@key` against `INKEY$`); `COMMANDS.md`, manual, `HARDWARE_CONTROL.md` |

Tests: every key sets its bit and only it; several at once; release on focus loss; bit 0 stops the matrix presses and
comes back after BREAK, an error, `NEW`, reset; typing and the PC-key mapping of today unchanged with bit 0 clear;
`rom-compare` and `programs` as stock; a machine without the part reads 0.
