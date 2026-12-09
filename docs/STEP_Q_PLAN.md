# Step Q: keyboard registers, and `@key(n)`

**Plan, reviewed by Opus 2026-12-08 (its findings are all in here). Built 2026-12-08 (Q1-Q3).** Invented. The register range was set aside earlier
(`HARDWARE_CONTROL.md`, "Keyboard"); the owner put this next on 2026-12-08.

## 1. What it gives a program
The keyboard design (`keyboard/layout.mjs`, draft 5) has 31 keys a 2068 does not: arrows, F1-F5, EDIT, DELETE and the
rest. Today each only presses stock keys (the left arrow is CAPS SHIFT + 5), so a program cannot tell them apart, and
several together confuse the stock matrix. With the registers a program reads each new key by itself, any number at once.

The reason for bit 0: on the stock matrix an arrow (CAPS SHIFT + 5) held with SPACE is BREAK. Esc stays stock's BREAK,
so a program with bit 0 set can always be stopped.

## 2. The part
**Fitted only with the command hardware** (as the second AY and the DMA are), whose report door clears bit 0; with Leap
or a person's own ROMs there is no part. Part bit 3 of `$04`.

| Reg | Read | Write |
|---|---|---|
| `$20-$23` | new keys, 1 while held; key n is bit (n AND 7) of `$20 + INT (n/8)` | ignored |
| `$24` | bit 0; bits 1-7 read 0 | bit 0: the new keys stop pressing stock keys |
| `$25` | version, 1 | ignored |
| `$26-$2F` | 0 | ignored |

| n | Key | n | Key | n | Key |
|---|---|---|---|---|---|
| 0-3 | left, right, up, down | 15 | EXTEND MODE, left | 23-24 | `;` `"` |
| 4-8 | F1-F5 | 16 | EXTEND MODE, right | 25-27 | `,` `.` `/` |
| 9-11 | EDIT, DELETE, CAPS LOCK | 17 | SYMBOL SHIFT, right | 28-30 | spares: kept, not mapped yet |
| 12-14 | TRUE VIDEO, INV VIDEO, GRAPH | 18-22 | `-` `=` `[` `]` `\` | | |

- **The core keyboard keeps the new keys' presses in a second array, added to the matrix at the port read only while
  bit 0 is clear.** So a write to `$24`, or a report, takes effect while keys are held. The page writes raw key state;
  before it types a sequence (F1-F4, `[ ] \`) it looks at bit 0.
- **Cleared at reset, `NEW` and every report** (the second sound chip's door, `$0EC8`; works in every screen mode).
  So `*keys 1` typed as a direct command is undone by its own `0 OK`: it is for programs.
- While bit 0 is clear, typing is exactly as today (the character typed decides the stock keys, Shift included).

## 3. From BASIC
- `@key(n)`: 1 while new key n (0-30) is held, else 0. B for another n. `IF @key(0) THEN LET x=x-1`.
- `*keys n`: 1 sets bit 0, 0 clears it. Machine code writes `$24` itself.
- Both in bank F0 (or F4 if F0 is short after step P); "key" early in the name table.

## 4. The page's mapping (`event.code` only, before the character mapping)
- Arrows, F1-F4, Tab, Backspace, Caps Lock, Page Up/Down, both Windows keys (GRAPH), AltLeft (15), AltRight and AltGraph
  (16), ControlRight (17), the punctuation places. Each bit is the OR of the keys held for it.
- With bit 0 set, these keys are left out of the stock presses, Alt and right Ctrl included.
- F5 stays the browser's, except full screen and the kiosk.
- Releasing the Windows (Meta) key releases the others (a lost key-up on some systems). macOS reports Caps Lock as the
  lock, not the key: stated limit.
- Joystick mode keeps the arrows for the joystick; keys 0-3 then read 0: stated limit.
- Number-pad arrows press stock keys only; no register.

## 5. Behind it in each form
| Form | |
|---|---|
| Simulator | the page, section 4 |
| Pi 400 | the same page. From memory: Page Up/Down exist there only as Fn + arrow, and Fn is invisible. The demo shows what each key press reads, to try on it |
| FPGA | the keyboard controller sets the flip-flops and, while bit 0 is clear, presses stock keys. A fixed combination per key is easy (guess: under 100 LUTs); the page's richer rules (Shift changing the press, the two-step `[ ] \`, F1-F4 typing commands) would need a sequencer, **not designed**. A USB keyboard needs its host part first |

## 6. Parts
| Part | Does |
|---|---|
| Q1 | the part, the core's second array, the page's mapping, the clearing |
| Q2 | `@key(n)` and `*keys`, typed with real keys |
| Q3 | demo "Keys": the keyboard drawn on screen, keys lighting as held, a ship steered by the arrows; speed test (`@key` against `INKEY$`); `COMMANDS.md`, manual, `HARDWARE_CONTROL.md` |

Tests: every key sets its bit and only it; several at once; Delete and Page keys together; release on focus loss and
Meta; bit 0 changed while a key is held; a report while an arrow is held (the stock press returns), in modes 1, 3 and 5
and from an error inside a command bank; `NEW`, reset; F1 and `[` with bit 0 set; AltGraph; joystick mode; `*keys` typed
directly; typing unchanged with bit 0 clear; no part without the command hardware; `rom-compare` and `programs` as stock.
