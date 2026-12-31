# How software controls new hardware (revision 2)

**Status:** the design is agreed: the owner asked for the proposal to be revised with the review's
recommendations (2026-11-28; `HARDWARE_CONTROL_REVIEW.md`). **The two port numbers are provisional** until
`probes/ports.asm` has run on the real machines. **Port check run on both machines (2026-12-01, `ACCURACY.md`):** `$2F` empty on both; `$27` empty on one, and on
the other stores nothing but reads bit 7 low unless the high byte is `$FF` (that machine's own; cause unknown). The
ports stand. For the FPGA machine nothing changes (it decodes its own ports). **Spare port: `$6F`** (clean on both machines; `$37` reads bit 7 low on machine A, as its `$27` does: that machine pulls bit 7 on reads of ports with address bit 3 = 0). A plug-in for a real 2068 would prefer ports with bit 3 = 1. **Built (2026-11-29):** the port pair, `$00-$07`, the empty
memory slots, never-delayed ("Successor") timing, added memory, the first SCLD 2 modes (`SCLD2.md`) and the
Raspberry Pi part (`PI_HARDWARE.md`). **Not built:** keyboard, "Add-on" timing.

New parts (memory, video, sound, keyboard, speed) are found and controlled through one pair of ports and a set
of 8-bit registers. The idea follows the Spectrum Next's (`IDEAS_SPECNEXT.md`); the numbers are our own.

## The two ports
| Port | Read | Write |
|---|---|---|
| `$27` | the chosen register's number | choose a register (0-255) |
| `$2F` | that register | that register |

- Only the **low** address byte is decoded. The high byte is ignored, now and later.
- The FPGA machine also has boot-mode I/O ports `$C1-$CF` (odd), for its ROM loader (F7): they answer in boot mode only and nothing answers them after the hand-over, so no 2068 program can reach them; the register numbers `$C0-$CF` are not affected.
- Why these: all of A0-A2 are 1, so they are odd (the keyboard and border answer even ports in our model) and
  miss DivIDE and the manual's printer decode `1XXXX0XX`. They are not the stock ports or the TS-Pico's
  `$0E $0F`. **Not shown to be free:** the reviewer reports that Interface 1's loose decode also matches, and
  2068 add-ons could not be surveyed.

## Rules
1. **At reset every new part is off:** the machine behaves as a stock TS2068. (Speed is the exception, below: it
   is the machine's own switch.)
2. An unused register, or one whose part is not fitted, reads `0` and ignores writes. **Memory slot registers
   `$10-$17` are the exception: they read `$FF`** ("stock") when no memory is fitted, as `0` would mean bank 0.
3. Software that does not know about this never needs to.
4. A part only adds registers. A register's meaning never changes once software uses it. Each part has its own
   version register.
5. **Interrupts:** a handler that touches these ports must first read `$27` and write that value back to `$27`
   before it returns. A program must not assume a handler it did not write does so.
6. **Block transfers:** large things (palettes, tables) go through an index register and a data register that
   steps the index, so `OTIR` and `INIR` work.

## Finding out whether it is there
On a stock machine nothing is known to answer, and what a read returns is not reliable. So:
1. Write `0` to `$27`. This is the only write before the check.
2. Read `$2F`: it must be `$4C` ("L"). Read `$27`: it must be `0`. Otherwise stop: not present.
3. Choose `$02`, write a value. It must read back, and register `$03` must read the same value **inverted**.
   Do this with two different values. Leftover bus values do not do that.

## Registers
| Registers | For |
|---|---|
| `$00` | signature, `$4C` |
| `$01` | interface version, `1` |
| `$02` / `$03` | scratch / the scratch value inverted (read only) |
| `$04-$07` | parts fitted, 32 bits. `$04`: bit 0 memory, 1 new video, 2 more sound, 3 new keyboard, 4 DMA, 5 Raspberry Pi, 6 `*` commands, 7 storage (settable speed has no bit: `$09` says it). `$05`: bit 0 network |
| `$08` / `$09` | CPU speed in use / the highest allowed (read only) |
| `$0A` | back to the board's menu, as S1 held does: select it, write `$42` then `$BD` to `$2F` with no other write to `$27` or `$2F` between (`DI` around them). Reads `$01`; a machine without it reads 0. The lab has no menu and resets |
| `$0B-$0F` | kept for the machine |
| `$10-$17` | memory slot registers |
| `$18` / `$19` / `$1A` | banks fitted (read only) / write protect, one bit a slot / memory version |
| `$1B` | command ROM (read only): `$E1` = fitted; `0` = none; its banks are `$F0` up (`COMMANDS.md`) |
| `$1C` | kept for memory |
| `$1D` / `$1E` | all new RAM banks fitted, low and high byte (read only). `$18` stops at 224 |
| `$1F` | kept for memory |
| `$20-$23` | new keys, one bit each, 1 while held (31 keys in keyboard draft 5; below, "Keyboard") |
| `$24` / `$25` | keyboard control (bit 0: stop the old-style presses) / keyboard version |
| `$26-$2F` | kept for the keyboard |
| `$38-$3F` | high byte of each slot's bank number, slots 0-7 (below, "Memory") |
| `$30-$37` | the `*` command hardware (`COMMANDS.md`) |
| `$40-$7F` | video **control** only (`SCLD2.md`). Video memory is reached through memory slots (banks `$E0-$E5`) or index and data registers |
| `$80-$8F` | **the second AY (built, step I): register r of the chip is `$80+r`**, read and write (`COMMANDS.md`, "`*sound`") |
| `$90-$9F` | kept for sound (read 0). The stock AY is not mirrored here |
| `$A0-$BF` | Raspberry Pi hardware (`PI_HARDWARE.md`) |
| `$D0-$DF` | the network (`NETWORK.md`): `$D0-$D8` used, the web only so far |
| `$F0-$FF` | the DMA, a block copier (`DMA.md`) |
| other | free |

Also **kept, not assigned:** eight further ports that would set the eight memory slots with one write each, if
bank switching through the register pair proves too slow (it takes two writes; about 36 T-states plus delays,
the reviewer's figure).

## CPU speed
- The speed set in the app (the machine file) is the **ceiling**, read from `$09`.
- Software may write `$08` to go **slower, and back up to the ceiling**, never above it. A higher value is
  treated as the ceiling. Values: 0 = 1x, 1 = 2x, 2 = 4x, 3 = 8x. At reset `$08` equals the ceiling.
- `$08` reads the speed in effect: `0` while a tape plays. A value written then takes effect afterwards. A write acts from the second T-state of the `OUT` to `$2F` (JS: the write's own port cycle; the T-states after it run at the new speed). The part
  that holds `$08` and `$09` is the register part itself (`$00-$0F`), so they exist whenever any new part is fitted (built, step H2); a machine without
  one has the app's speed and the slow door.
- **Sound timed by the CPU would change with speed:** beeper pitch and tape SAVE. **The slow door (built, step H) keeps stock's
  own routines at 1x** (below). A program's own sound loops run at the speed in effect: drop to 1x for them. The sound chip's pitch
  does not change.
- **The slow door.** The CPU runs at 1x for an instruction whose opcode byte is tagged, whatever `$08` says; the tag is kept beside each ROM
  image, per byte, so a range applies only while that ROM is the one showing (a ROM copied to RAM, or a cartridge's pages, is fast):
  | image | range | what |
  |---|---|---|
  | HOME | `$03F3-$0435` | PARP: BEEP and the key click |
  | HOME | `$0354-$0358` | DELETE's repeat delay (`DEC BC` loop of `$4E20`) |
  | HOME | `$09ED-$09F1` | "wait for a key" pause (`$9C40`) |
  | video ROM | `$03F3-$0435`, `$0354-$0358`; each screen bank's copy of the `$09ED` loop | the same bytes (S0 is stubs there) |
  | EXROM | `$0068-$01AA` | W_TAPE, W_BORD, R_TAPE, RD_BIT, R_EDGE: SAVE, LOAD, VERIFY, MERGE |
  | EXROM | `$08B0-$08B4` | the pause before "press any key" |
  Not tagged: the printer's wait (handshaked), `PAUSE`, key repeat and SAVE's second (`HALT` loops: frames), the command banks (no timing loop in them:
  searched). Speed in effect = 1x if a tape plays, else 1x if the opcode is tagged, else the lower of `$08` and `$09`. A tagged instruction runs
  whole at 1x. **Lining up (decided in step H, I):** a change down to 1x waits for the next video T-state edge (`bus.ticks` rounded up to a
  multiple of 8); a change up waits for nothing. An interrupt taken inside a tagged loop has its acknowledge and pushes at the speed of the last
  opcode (1x there). `*speed` (bank F3) writes `$08`.
- **On the FPGA board (F10, built):** the same registers and the slow door, with the board's top at **4x** (F-164): a ceiling of 8x (the lab's panel, `SPEED.TXT` in a set's folder, or the developer frame) gives 4x there, and `$09` reads 2. 4x equals the JS machine in the simulation and the merged build is timing-clean (three stamps, 0 violations); it has **not run on the board yet**, and the 2x build (`TOP = 1`) stays the fallback. 8x is designed on paper, not built; it needs 4x on the board first, then a replan. `SPEED.TXT` (first character 1, 2, 4 or 8) sets a set's ceiling. The sizes and what was and was not measured are in `fpga/figures/f10-speed.md`. Not tried on a Pi 400.
- **Interrupts above 1x:** the video chip holds its request for 32 of its own T-states (our default, from
  Fuse), which at 8x is 256 CPU T-states, long enough to enter a short handler twice. **Above 1x the request
  ends when the CPU accepts it.** At 1x it stays as now.
- This part needs a successor design or a board in the CPU socket: according to the review, the expansion
  connector gives no way to drive the CPU's clock.

## Memory (the first new part, phase 7)
- Slot register `$10+n` says what is in 8K slot `n`. `$FF` (reset) means **as the stock machine has it**, so
  `$F4` and `$FF` work as ever. Any other value shows that bank of the new RAM, **above** stock paging and any
  cartridge. On a real 2068 the manual's `*BE` signal lets outside logic disable internal memory (not tried
  electrically).
- **A bank number is two bytes** (agreed 2026-11-30). Write the high byte to `$38+n`, then the low byte to
  `$10+n`; the slot changes on the low byte. The high byte is **used once** and goes back to 0, so software that
  writes one byte is safe. Reading `$38+n` gives the high byte of what the slot shows: **save both, and write both
  to put a slot back.** An interrupt handler that switches slot n between the two writes would take the high byte.
  Low byte `$FF` is "stock" whatever the high byte. With a high byte other than 0, `$00-$FE` are all new RAM
  (255 banks each). The machine choices still stop at 1,792K.
- With high byte 0: banks `$00-$DF` are new RAM: up to 224 banks, **1,792K**. `$E0-$FE` are kept (for ROM, stock RAM or video RAM
  seen as banks). `$18` says how many are fitted; a bank beyond that reads `$FF` and ignores writes.
- **The picture always comes from stock display RAM**, whatever slots 2 and 3 show to the CPU.
- New RAM is cleared at power-on and keeps its contents through Reset.
- **Changing the slot that holds your code, stack, interrupt handler or system variables will crash.**
- **FPGA (F9, 2026-12-20):** built on the Tang Nano 20K: the slot table in the FPGA, the banks in bank 3 of the board's SDRAM. One difference: the board's new RAM is **not** cleared at power-on (D-F9-2). The DMA (`$F0-$F3`) is built there too. See `fpga/figures/f9-memory-dma.md`. Not tried on a Pi 400.

| ROM | Slots a program can safely change | Why |
|---|---|---|
| Classic TS2068 | 4, 5, 6 | the manual says the ROM and its RAM routines need chunks 2, 3 and 7 in HOME RAM; 0-1 hold the ROM |
| Leap V2 | 5 only | reported by the review (it pages through chunk 6; its interrupt uses 4 and 7). **Check before phase 7** |

Another slot is usable only by a program that takes over interrupts and keeps what it needs elsewhere.

## Timing of new parts: a choice in the machine file
| Mode | New RAM and ports `$27 $2F` | Meant for |
|---|---|---|
| **Successor** (default) | never delayed by the video chip | a new machine. This is invented: there is nothing to measure |
| **Add-on** | delayed by address, as measured for the DOCK and EXROM banks; ports delayed as other ports are | testing a 2068 expansion |

Stock RAM at `$4000-$7FFF` is delayed in both (unless video delays are set to none). **The simulator's bus
decides delay by address only; it needs to decide per mapping and per port.**

## Keyboard (built 2026-12-08, step Q; `core/keyboard.js`, `STEP_Q_PLAN.md`)
New keys keep pressing their old combinations, so old software works, until software sets bit 0 of `$24`. `$20-$23` hold
one bit a new key (1 while held), `$25` reads 1; which key is which: `COMMANDS.md`, "The new keys". The part (bit 3 of
`$04`) is fitted only with the command hardware, whose report path clears bit 0, as do `NEW` and reset.

| Form | Behind it |
|---|---|
| Simulator | the page maps the PC keyboard by key place (`app/pc-keyboard.js`) |
| Pi 400 | the same page. From memory: Page Up/Down are Fn + arrow there, and Fn is invisible. The demo "Keys" shows what each press reads. **Not tried on a Pi 400** |
| FPGA | in the FPGA: 31 flip-flops set by the keyboard controller, read as four registers, and, while bit 0 is clear, a fixed stock combination pressed for each (guess: under 100 LUTs). Outside: the keyboard itself; a USB keyboard needs its host part first. The page's richer rules (Shift changing the press, the two-step `[ ] \`, F1-F4 typing commands) would need a sequencer. **None of this is designed, synthesised or measured** |

## Machine files and save states
The machine file gains the memory fitted and the timing mode. A save state must include the chosen register
number and every register.

## Still open or unverified
That `$27` and `$2F` are free; how the real video chip decodes odd and even ports; whether `*BE` also removes
video delay or blocks writes to internal RAM; interrupts from new parts.
