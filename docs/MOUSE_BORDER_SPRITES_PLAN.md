# Plan: mouse, border colour, sprites in the lower screen

Written 2026-12-29, corrected the same day after an Opus review against the source. **Nothing here is built, run or measured.** Asked for by LeapG-Next
(`~/Projects/LeapG-Next/docs/HARDWARE_REQUEST.md`, read at Hardware-IDE `a467b55`).

## 0. Settled
- All three are built. Nothing more is needed from LeapG-Next to start.
- **As much as possible goes in the Pico** (owner, 2026-12-29).
- **No control bit for the border** (owner, 2026-12-29: no SCLD 2 software exists but our own). In picture modes the border
  always goes through the palette. Effect on our own software: anything that redefines entries 0-7 sees its border follow
  (LeapNext has `PALETTE`; some demos write `$43`). At reset entries 0-7 are the stock colours.

## 1. What goes where

| Feature | Pico | FPGA | Lab (`core/`, `app/`) |
|---|---|---|---|
| Mouse | USB, two devices, counters, scaling, button bits, "no mouse" | one frame type, 3 bytes held, 3 port reads | the same ports, fed by the PC's mouse |
| Border | nothing (the picture is made in the FPGA) | border pixels tagged as palette indexes | border drawn from the palette |
| Sprites, lower screen | nothing | one line limit made switchable | the same limit, and touches |

## 2. Mouse

### 2.1 What a program sees (both forms)
| Port | Value |
|---|---|
| `$FBDF` | x, 8 bits, wraps |
| `$FFDF` | y, 8 bits, grows as the mouse moves up |
| `$FADF` | buttons, active low: bit 1 left, bit 0 right, bits 2-7 read 1 |

- No mouse: all three read `$FF`. No `NEEDS.TXT` word. With a mouse, x = y = `$FF` with no button is never given, so a
  program can tell the two apart.
- Present with the added parts only (`gw_on`; in the lab, fitted with them). Stock ROM sets answer `$DF` as now.
- The port is delayed like any stock port (only `$27` and `$2F` are exempt).
- Decode: low byte `$DF`; A8 = 0 is buttons; A8 = 1 is x with A10 = 0, y with A10 = 1. Reads only.
- No clash found: `$xxDF` reads `$FF` today (`fpga/rtl/stock/ts_ports.v:50`). The storage program's port `$DF` is a write, in
  its own visits.
- Invented for this machine (the Kempston layout is others'): mark it so in `docs/ACCURACY.md`.

### 2.2 The wire
`57 AB 03 buttons x y`, 6 bytes, the keyboard's line and rules (115,200 baud, 2 ms gap drops the frame). The three bytes
are what the ports give, unchanged.
- Type `03`, not `02`: `02` is the CH9350's own mouse frame (relative, another length; from memory, **check the datasheet**
  first).
- Totals, not movements. The Pico repeats the last frame every 200 ms, so a lost button release or unplug is put right
  even when the mouse is still.

### 2.3 Pico (`fpga/pico/pico_bridge`)
- Track several HID interfaces, each with its own receive flag (today: one keyboard only). Many mice also show a keyboard
  interface, which must not take the real keyboard's place: merge the keyboards. A mouse with no boot interface is not
  recognised.
- Boot-protocol mouse report: x += dx, y -= dy, buttons to the port's bit order. Wheel and middle button ignored.
- **Scaling from the start:** divide with a carried remainder, and let at most about 100 counts through a 2068 frame time.
  A program reads the change as a signed byte once a frame, so more than 127 reads as movement the other way.
- Send when something changed (buttons at once, movement at most every 8 ms), and the repeat of 2.2.
- On plug-in send `FF FE FE`; send `FF FF FF` at start and on removal. Never `FF FF FF` while a mouse is there.
- Counting and encoding in a header with no Arduino calls, so a unit compiles it on the PC.
- Both boards: Pico and Zero (carrier: `FRAME_TX_PIN=12`).

### 2.4 FPGA (smallest form; size not measured)
- 18 bits held: two buttons, x, y; all 1 at power-up, kept over a machine reset. Each byte is written as it arrives, with
  no second copy (one clock domain). A cut frame leaves the bytes already received; the repeat heals it.
- Parser: one flag beside the existing byte state, in `ts_kbframe.v` (release) and `ts_keyframe.v` (debug; both pins
  write one set in `ts_keys`).
- **A mouse frame must not touch `kb_frame` or `busy`**: `ts_hidkeys.v:59` looks the held key frame up again when `$24`
  changes, so it would press phantom keys.
- Read: joined to the outside-port path (`ts_top.v:127`), high address from `a_o`, gated with `gw_on` and `!vis`.
- Timing: `xio_q` feeds the CPU's data input directly (`ts_machine.v:151`). If that path misses, register the byte.
- `fpga/sim/board/board_machine_top.v` copies the top's wiring and gets the new ports too.
- Outside parts: the Pico already there, plus a receiver or hub (2.6). No memory, no block RAM, no new pin.

### 2.5 Lab
- `core/mouse.js`: the three ports, `move(dx, dy)` and `buttons(left, right)`, with the Pico's cap and never-all-`$FF`
  rule. Runs in Node.
- Browser: a click already means "keys to the 2068" (`app/main.js:912`), so it captures the pointer **only if the program
  has read the mouse ports lately**. Esc is BREAK (`app/pc-keyboard.js:51`): check what the browser does with it during
  capture. F9 on the kiosk releases the pointer too.
- Pi 400: the same browser lab. Not tried on a Pi 400.
- `$E0-$EF` is reserved for a mouse (`core/hwregs.js:26`, `MACHINE_PLAN.md`, `PI_HARDWARE.md`): these ports replace that;
  update the three.

### 2.6 USB (owner)
- First try: **one wireless receiver serving a keyboard and a mouse**. Second: a USB 2.0 hub with what you own.
- Hub support is on in our TinyUSB build. Our notes record a hub lockup caveat on this chip (F-42).
- Unknown until tried: your devices, and whether the Tang's 5 V pin powers both.
- Flash the Pico **unwired from the Tang**.

## 3. Border through the palette
- While the SCLD 2 mode is 1-6, a border pixel is palette entry 0-7: the colour number the stock border would have (with
  port `$FF` bit 2 set that is the ink's complement, not the port value).
- FPGA: `scld2_disp.v`, the `o_stock` line: tag every pixel **outside the picture** while the live `mode` is a picture mode
  (`hm` is stale in the top border; "not `pic3`" would also catch stock picture pixels after a mode change). The index is
  already there (`{4'd0, sc3}`). `ts_doubler.v` unchanged.
- Lab: `core/scld.js` `paintSpan` asks the SCLD 2 for the edge colour. The raster already runs before a `$43` write.
- **Recorded difference:** the board looks colours up one machine line later (`ts_doubler.v`), so a palette change in
  mid-frame shows about a line higher than in the lab. Compare whole frames with a steady palette only.
- **Our software changes visibly:** `demos/scld2-colours.asm` and `scld2-modes.asm` load entry 7 as blue and never set the
  border (BASIC's is white). They set border 0. Look at every demo that writes `$43` (also `scld2-draw`, `scld2-connect`,
  `wow`). Update `tests/added.mjs:202` and `expectedFrame` in `tests/fpga-scld2c.mjs`, whose bench also feeds border 0-15.
- Mode 0: exactly the stock machine, as now.

## 4. Sprites over the whole picture
- `$64` bit 3 (free; reads back; reset 0): sprites show on all 192 or 384 lines. Latched at line 39 with bit 0. A mode
  write clears `$64`, so a program sets the bit after the mode.
- FPGA, **two limits**: `scld2_spr.v:101` (`trig` stops at line 222; allow 230) and `:287` (compare with 191 when set). A
  new wire from `scld2_motion` (keeps 4 bits) through `scld2_conn`.
- Lab: `core/scld2.js` masks at `:267` (`& 13`) and `:1496` (`& 15`), or "go" erases the bit; line limits (`spritesOn`,
  the 368-line tables grown to 384); the touch pass, which in the strip reads the background with no view offset.
- **The ROM commands clear bit 3 today**, in seven places: `bank-f0.asm` at 530, 787, 808, 841, 858 and `sprites.inc` at
  152, 217. Add 8 to each mask (no size change), rebuild the command banks, and the owner's card gets the new set.
  `*flip` is safe.

## 5. Parts, in order
One Sonnet builder runs them straight through; each is committed and pushed when its tests pass.

| Part | Content | Passes when |
|---|---|---|
| P1 | Lab mouse and UI | a Node unit: every port, wrap, y direction, cap, no mouse, stock sets unchanged |
| P2 | Pico firmware, frame checker (`tools/ch9350-check.mjs`), `PICO_BRIDGE.md` | the header's unit; both firmwares build |
| P3 | FPGA mouse, and a frame sender beside `tools/fpga-keys.mjs` | bench: frames in, port reads out, cut and bad frames, keys unchanged after a mouse frame and a `$24` toggle, release and debug |
| P4 | Border and sprite bit: lab, ROM masks, demos, then FPGA | lab units; bench picture matches the lab's |
| P5 | Demo, docs, release build, board check | section 6 |

Reviews: after P3 and after P5. The project rule makes them Opus; the builder's session asks first.
Only the impacted tests, run once.

## 6. To finish
- **Demo** (`demos/mouse.asm`): a sprite pointer follows the mouse over the whole picture, buttons change the border
  through the palette, and the screen says what to do. With no mouse it says so.
- **Speed test:** the cost of reading the three ports once a frame.
- **Release build:** the only judge of size and timing. A timing miss gets its path fixed.
- **Board check (owner):** keyboard and mouse together; the pointer's speed; both buttons; unplug the mouse; border
  colour; pointer in the bottom strip. PC-sent frames work only on a `--lean` build (release does not read pin 70), which
  is not the bitstream being accepted.
- **Loading order:** the new bitstream before, or with, the new Pico file: an old build counts type `03` as an error.
- **Records, in the same commits:** `SCLD2_REGISTERS.md`, `DEVELOPER_GUIDE.md`, `ACCURACY.md`, `LEAPNEXT_CHANGES.md`;
  message the LeapNext session. Tell LeapG-Next the lab commit, the bitstream and the new Pico file, and that their driver
  must resync on `FF FF FF` (LeapG's has no "no mouse" check, so its pointer would jump).

## 7. Not decided or not known
- The pointer's scale (tune at the board check).
- Whether the owner's USB devices work with the Pico.
- Size and timing of all the FPGA parts.
