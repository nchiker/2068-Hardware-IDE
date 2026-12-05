# Device interface (as built in phase 2; draft for new devices)

A machine is an ordered list of **devices** on an implicit Z80 bus (`core/bus.js`; `core/machine.js` builds the
stock one). The CPU drives time; a device catches up only when something it cares about happens.

## Time
All times are **ticks** of 28.224 MHz, twice the machine's crystal (`core/clock.js`). A frame is 262 lines of
1,792 ticks (469,504). The CPU's T-state is `bus.clockDiv` ticks: 8 at stock speed, 4, 2 or 1 at 2x, 4x, 8x. Set
the speed as a multiple (`machine.setSpeed`), never as ticks. Video keeps its own rate when the CPU changes.
`bus.frameStart` is the tick the current frame began. Use the constants, not numbers.

## A device
| Member | Needed | Meaning |
|---|---|---|
| `name` | yes | Shown in the UI |
| `attach(bus)` | no | Keep the bus |
| `reset()` | no | Power-on state. A video device must reset into stock SCLD mode 0 |
| `ports: [{mask, value, read?, write?}]` | no | Decodes the **low address byte**: claims it when `(low & mask) === value` |
| `portRead(port, tick)` / `portWrite(port, value, tick)` | with ports | `port` is the full 16 bits |
| `mapMemory(map, bus)` | no | Put 8K views into `map.read[c]` / `map.write[c]`, a watcher into `map.watch[c]` |
| `beforeWrite(addr, tick)` | if it watches | Called before a write to a watched chunk lands |

Video devices add: `isVideo`, `runTo(tick)`, `nextFrame(tick)`, `irqEnabled()`, `frame()` returning
`{width, height, rgba}`, and a `videoOn` setter (false skips painting).

## Shared things
- **`bus.signals.exrom`** (port `$FF` bit 7). The video chip sets it and calls `bus.remap()`; memory reads it.
- **`createRaster(paintSpan)`** (`core/raster.js`): one RGBA frame, painted span by span up to the beam.
- **Contention is not a device property.** It is a bus model chosen for the machine (`core/contention.js`), by
  address, because the real machine delays `$4000-$7FFF` whatever is mapped there. A port claim marked
  `undelayed` (invented hardware) is never delayed. A device cannot yet say that
  its own memory is not delayed (a new video chip with its own RAM will want to).

- **`bus.signals.speaker(value, tick)`.** Set by the sound device; the video chip calls it on every ULA port
  write, since one port carries border, speaker and tape output. A replacement video chip that does not wrap the
  SCLD must call it too.
- **Sound** (`core/sound.js`) keeps time in video T-states. It has one AY; mixing a second one is not designed.
- **The tape player** runs the CPU at stock speed while a tape plays; `bus.speed` keeps the chosen multiple.
- **Machine files** (`core/config.js`): `slots` name what is fitted. A new device adds a choice to a slot (or a
  slot, with a new file version).

- **Invented memory:** a device sets `map.fast[c] = 1` where it maps memory the video chip must not delay. Change
  the delay model with `bus.setContention`, never by assigning it. Measure speed after touching the bus: a
  computed property there once halved it with every test passing.
- **A new picture:** set the stock chip's `picture` to `paint(pixels, y, sy, from, to)`; it keeps the beam, border
  and interrupt. Call its `runTo(tick)` before changing what is drawn (`core/scld2.js`).

## Rules
1. **Mapping order is slot order; a later device wins.** Call `bus.remap()` after any paging change.
2. **Port claims are first come, so order matters.** The border takes **any even port**. A device that decodes a
   whole low byte (memory `$F4`, sound `$F5` `$F6`) must come **before** the video chip; `$F6` after it once
   made sound writes change the border. A device added as `extra` comes after the video chip and keyboard, so it
   must use an **odd** low byte.
3. **Catch up before changing anything you draw or play** (`runTo(tick)` first, then change).
4. A device owns its own memory. It may replace the video chip by wrapping the SCLD, which keeps the stock ROM
   working.

## Not designed yet
Per-device contention, interrupts from more than one source and NMI, an event queue, save and load of state,
declared parameters, how an added device makes sound, 16-bit port decoding, and placing an added device before
the video chip.
`spike/toyvideo.js` (Toy256) is written for the spike bus and has not been ported.

## "How it could be built" note
Every new device carries one. For Toy256: **FPGA** is the natural route (48K of dual-port video RAM plus a
256-entry fixed palette is small); with real chips it needs a separate video RAM, counters, a latch and a
resistor DAC; its bus timing and colour output to a monitor are **not** worked out.
