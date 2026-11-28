# How software controls new hardware — PROPOSAL, not agreed, not built

Every new part (more memory, new video, more sound, the new keyboard, CPU speed) needs a way for software to find
and control it. Choosing this once, before the first new part, means software written later keeps working. The
idea follows the Spectrum Next's single register port pair (`IDEAS_SPECNEXT.md`); the numbers are our own.

## The proposal: one pair of ports, 256 registers
| Port | Use |
|---|---|
| `$A3` write | choose a register (0-255) |
| `$A7` read / write | that register |

**Why these:** both are **odd**, so they never touch the keyboard and border (any even port, in our model). They
avoid the stock ports (`$F4 $F5 $F6 $FF`), the printer (`$FB`), the two the manual reserves for bank switching
(`$FC $FD`) and the TS-Pico's (`$0E $0F`). **Not checked** against other add-ons ever sold for the 2068. They
are one constant in the code until software depends on them.

## Rules
1. **At reset the machine is a stock TS2068.** Every new feature is off until software turns it on.
2. An unused register, or one whose part is not fitted, reads `0`; writing it does nothing.
3. Old software never needs to know any of this exists.
4. A new part only ever adds registers. A register's meaning never changes once software uses it.

## Finding out whether it is there
On a stock machine nothing answers `$A7`, and what such a read returns is not reliable: on our two real 2068s,
reads of an empty memory bank gave different values, and changing ones (port reads were not tested). So software
must not trust one read. It writes two different values to the **scratch** register and must get both back.

| Register | Name | |
|---|---|---|
| `$00` | signature | reads `$4C` ("L") |
| `$01` | interface version | `1` |
| `$02` | scratch | reads back what was written |
| `$03` | parts fitted | bit 0 more memory, 1 new video, 2 more sound, 3 new keyboard, 4 settable speed |
| `$04` | CPU speed | 0 = 1x, 1 = 2x, 2 = 4x, 3 = 8x. Reset: the machine file's speed |

## Space set aside
| Registers | For |
|---|---|
| `$00-$0F` | identity and the machine |
| `$10-$17` | memory: one bank register for each 8K slot (first new part, phase 7) |
| `$20-$23` | new keyboard: one bit for each new key, set while held |
| `$40-$7F` | video |
| `$80-$9F` | sound |
| the rest | free |

### Memory (phase 7), in outline
Slot register `$10+n` says what appears in 8K slot `n`. `$FF` (the reset value) means "as the stock machine has
it", so ports `$F4` and `$FF` work as ever. Any other value shows that 8K bank of the new RAM there, **whatever
`$F4` says**. 255 banks: up to 2,040K.

### Keyboard
The new keys also keep pressing their old combinations, so old software works. One bit in a keyboard register
(to be numbered with the part) turns the old presses off for software that reads `$20-$23`.

## Open questions, with the recommended answer
| # | Question | Recommendation |
|---|---|---|
| 1 | One register pair, or separate ports for each part? | **One pair:** one thing to detect, and no hunt for free ports each time |
| 2 | May software change the CPU speed itself? | **Yes**, so a program can slow down for timing-sensitive work. The page shows the speed in use |
| 3 | Memory as eight 8K slots, or the 128K Spectrum's single switched window? | **8K slots:** the 2068 already pages in 8K, and any slot can be changed |
| 4 | Should new memory sit above or below stock paging? | **Above:** a slot that is set wins; `$FF` gives the stock behaviour |

## Not settled by this
Video delays on the new ports (our measured model delays port access by the address's high byte, whatever the low
byte, so these would be delayed like others); interrupts from new parts; DMA; how real hardware would decode the
ports.
