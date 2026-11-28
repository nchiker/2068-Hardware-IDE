# Device interface (draft 1, from spikes A and C)

A machine is an ordered list of **devices** on an implicit Z80 bus. The CPU drives time; a device catches up only
when something it cares about happens. Working example: `spike/toyvideo.js`.

## Time
All times are **ticks** of the 14.112 MHz master clock. A frame is 262 lines of 896 ticks (234,752). The CPU's
T-state is `clockDiv` ticks: 4 (3.528 MHz), 2 or 1. Video and sound keep their own rate when the CPU changes.

## A device
| Member | Needed | Meaning |
|---|---|---|
| `name` | yes | Shown in the UI |
| `attach(bus)` | no | Keep the bus; find shared signals |
| `reset()` | no | Power-on state. A video device must reset into stock SCLD mode 0 |
| `ports: [{mask, value, read?, write?}]` | no | Decodes the **low address byte**: claims it when `(low & mask) === value` |
| `portRead(port, tick)` / `portWrite(port, value, tick)` | with ports | `port` is the full 16 bits |
| `mapMemory(map)` | no | Put 8K views into `map.read[c]` / `map.write[c]`; set `map.contended[c]`, `map.watch[c]` |
| `beforeWrite(addr, tick)` | if it watches | Called before a write to a watched chunk lands |
| `runTo(tick)` | if timed | Bring internal state up to `tick` |

Video devices add: `isVideo`, `nextFrame()`, `irqEnabled()`, `frame()`.

## Rules
1. **Mapping order is slot order; a later device wins.** Call `bus.remap()` after any paging change.
2. **Port claims are first come.** The ULA decodes only A0 (every even port), so a new device uses an **odd** low
   byte, or is listed before the ULA.
3. **Catch up before changing anything you draw or play** (`runTo(tick)` first, then change).
4. A device owns its own memory. It may replace the video chip by wrapping the SCLD, which keeps the stock ROM
   working.

## What the spikes showed must change in the real core
- **`frame()` returns RGBA** (`{width, height, rgba}`), so a device may have any colour depth. The stock SCLD in
  the spike returns palette indices and Toy256 has to convert; it also switches whole frames between the two
  pictures, so a mid-frame mode change is not drawn. The real core has one RGBA frame that every video mode
  paints into, span by span.
- **Port `$FF` is shared.** The memory device needs bit 7 (EXROM or DOCK). Make that a named bus signal, not a
  reference to the video device.
- **Beam timing is shared.** Both video devices repeated the line and span loop. Give devices one raster helper.

## Not designed yet
Interrupts from more than one source and NMI, an event queue (`nextEvent`), save and load of state, declared
parameters, sound output, and 16-bit port decoding.

## "How it could be built" note
Every new device carries one. For Toy256: **FPGA** is the natural route (48K of dual-port video RAM plus a
256-entry fixed palette is small); with real chips it needs a separate video RAM, counters, a latch and a
resistor DAC; its bus timing and colour output to a TV are **not** worked out.
