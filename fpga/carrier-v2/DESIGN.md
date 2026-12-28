# Carrier board v2 and its case: proposal (2026-12-28)

**A proposal. Nothing here is built, drawn as a schematic, or tried.** Parts and part numbers: [PARTS.md](PARTS.md). Today's carrier: `../boards/cdsCarrier.pdf`. Drawings: `diagrams/`.
Revised 2026-12-28 after an Opus review. Claims from the Tang's schematic are the review's reading of a distributor's copy (rev 1.30): not checked against our board.

## 1. Parts

| Job | Part | Notes |
|---|---|---|
| The machine | Tang Nano 20K module in two sockets | Module, not the bare FPGA chip: no flash, clock, regulator or HDMI layout to design |
| Keyboard, Wi-Fi, USB, flash drives | **One Pico 2 W** | One board does all three jobs (owner, 2026-12-22: one helper board). Also the board the network needs (F-220) |
| USB ports | A hub chip, four ports, each with a current-limited power switch | Keyboard, mouse, game pad, flash drive |
| Storage | The Tang's own microSD, run by the Z80 (settled, F-182) | Flash drive or second card on the Pico as an extra volume (section 2a) |
| Built-in keyboard | Matrix straight to the FPGA | Already in the FPGA design; not tried with a real keyboard |
| Joysticks | Two 9-pin plugs, one each side, 10 diodes, no 5 V | Wiring in [PINS.md](PINS.md) |
| Clock | DS3231 with battery | As now. Could be dropped later for network time |
| Power | USB-C 5 V 3 A in (5.1k on each CC pin), fuse, ideal diode, load switch, 3.3 V converter rated from 4.5 V or lower | See below |
| Sound | Speaker on the Tang's plug, with a place and grille in the case | |

The ESP-01S goes away: the Pico 2 W has Wi-Fi.

**Power, not solved by the diode.** The Tang's USB 5 V runs through a fuse straight to its 5V pin, so carrier power still reaches a PC plugged into the Tang (and the PC would power the carrier). Either connect the PC with a data-only lead (try it), or add a RUN/SERVICE switch between the carrier's 5 V and the Tang.
- Four USB ports at 500 mA each, with the Tang and Pico, use the whole 3 A: set a total limit or make two ports low power.
- Do not join the carrier's 3.3 V to the Tang's or Pico's 3.3 V pins.
- Power the Pico through VSYS, so its own diode blocks back-feed (include in the bench test).
- Also: protection parts on USB, joystick and card sockets; a power light; test points for 5 V, 3.3 V and the serial lines.

## 2. Pins
The proposed pin map, and why it differs from `../CARRIER_V2_PINS.md`: [PINS.md](PINS.md).

## 2a. Storage on the Pico: an extra volume, not a replacement
The owner asked whether the Pico can take storage work off the Tang. Replacing F-182 saves little (storage was recorded at about 526 cells and no block RAM; the start-up loader still needs the Tang's card, and the network still needs visits) and means rewriting storage that works.
**Recommended:** keep `c:` as it is. Add the Pico's flash drive or second card as another volume (say `u:`), in the simulator first. It needs new link commands. F-182 then stands.
**Second card slot:** put its footprint on the board now, at the case edge: SPI to the Pico, 10k pull-ups, card detect, carrier 3.3 V.

## 3. What is not done yet, outside the board

| Feature | Needed |
|---|---|
| USB game pad | Pico firmware and a new message; the FPGA already has both joysticks' bits to drive |
| Mouse | A machine feature that does not exist: ports, simulator first, demo, then FPGA |
| Flash drive | Pico firmware, a link protocol, storage-program work |
| Wi-Fi | Network steps E4/E5 |

**Test first, before any schematic:** a Pico 2 W with a hub: keyboard, mouse and pad, then a flash drive, then Wi-Fi. Both plug-in orders, 50 or more power cycles.
- TinyUSB has had faults with slow devices behind a hub, also on the RP2350 (github.com/hathach/tinyusb issue 4414; a fix, PR 4458, merged 2026-11-16, newer than the last release found). Build from the development code, fixed at one commit. Issues 2517 and 2556 are still open.
- The hub chip that passes is the one to use. A PIO-USB second port is not a safe fallback until tested.
- **Wiring:** a short micro-USB lead from the Pico to the hub; unplug it to flash the Pico.

## 4. The case
**The 2068's look** (from a photo of a real one): silver body about 373 x 190 x 39 mm, a ribbed band across the back, a name badge top left, a silver key panel with a row of colour names, long space bar, three colour stripes bottom left, and a lifting "cartridge" door on the right.

| Place | What |
|---|---|
| Right-hand door | Service bay: Tang (buttons, USB-C, card), Pico 2 W (BOOTSEL), second card |
| Left side | Power switch (works the load switch; the current does not cross the case), joystick 1 |
| Right side | Joystick 2 |
| Back, right-hand part | HDMI, power USB-C, four USB sockets (two stacked pairs) |
| Inside | Expansion header |

- **Tang:** HDMI end at the back edge, straight out of the panel, with a bracket so the cable cannot pull it from its sockets. USB-C then faces the bay. The card slot is thought to be just below USB-C (not checked): notch the board there and leave about 40 mm clear. No HDMI extension.
- **The door starts near the back:** the module is about 54 mm long.
- **Wi-Fi:** antenna at a board edge, with the cutout the Pico's datasheet asks for, away from the HDMI and USB shells. No metal paint or foil over it.
- **Size:** 373 mm does not fit common printers; a split at the door line leaves 258 mm, still too big for a 256 mm bed. Split elsewhere or order the print. Heat is not measured: vents in the ribbed band.
- **Screws into metal inserts, no glue.** Modules in sockets. Every plug labelled.

## 5. Keyboard
Spare 2068 keyboards are rare, so the keys and what is under them must be sourced or made. The 2068 has plastic keys on a rubber bubble sheet that presses a circuit board (timexsinclair.com, "Reviving the 2068 Keyboard").

| Route | Source | For | Against |
|---|---|---|---|
| Our board, metal snap domes, 3D-printed keys, printed overlay (recommended to try first) | domes are a stock part; the rest we make | true 42-key layout, no mould | keys and legends need trial prints |
| Our board, ordinary tactile switches (prototype with these; footprint takes domes too) | stock parts | quick to try | stiffer feel |
| Our board, mechanical switches, printed caps | stock parts | best typing | taller, less like a 2068 |
| Spectrum membrane and rubber mat | replacement parts are sold | cheap, ready | 40 keys, Spectrum layout and legends |
| Silicone mat made to the 2068 layout | a custom keypad maker | closest feel | mould cost: vendor pages suggest very roughly $800 to $5,000 |

The space bar needs two switches or a stabiliser. All use the same 8 x 5 matrix, so the FPGA does not change. A USB keyboard stays the normal way for other people (owner, 2026-12-19).

## 5a. Two cases, one board (owner asked, 2026-12-28)
The main board is the same in both. The built-in keyboard is its own small board on a ribbon cable.

| | Compact case (USB keyboard) | Full case (2068 style) |
|---|---|---|
| Inside | main board | main board, keyboard board, ribbon |
| Look | a small 2068: ribbed band, badge, stripes, lifting door over the whole service area | as section 4 |
| Keyboard plug on the board | empty | used |

For this the main board must: fit the right-hand bay of the full case (and so set the compact case's size); put HDMI, power and USB on one back edge with the same hole pattern in both; take the joystick plugs, power switch, reset and lights on headers with short leads, since they sit in different places; and have the same screw positions in both. Board size is not worked out: **fix the board outline before drawing either case.** The same removable back panel serves both. Build the compact case first; it proves the board without a keyboard.

## 6. Other things to settle
- **Name:** do not put the Timex or Sinclair names or logos on a case or board that others get. Use our own badge in that style.
- **Old cartridges and expansion units will not plug in:** 5 V, a full Z80 bus, and no pins for it. Cartridges stay files on the card.
- **Radio rules:** a Pico 2 W is a certified module; keep its antenna clear as its datasheet asks. Selling a finished machine brings its own testing rules.
- **Static:** protection parts on every outside socket.
- **Licences:** say which licence the board and case files have before sharing them.

## 7. Order of work
1. The pin 26 check (section 2).
2. The Pico 2 W and hub test (section 3).
3. Try the friend's boards (about mid January 2027).
4. Agree the pin map, power drawing and board outline.
5. Tactile-switch keyboard prototype; cardboard mock-ups of both cases.
6. Schematic, a review of it, then layout.
7. Compact case, then full case.
