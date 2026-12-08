# Step O: DMA to and from devices

**Plan only (2026-12-08). Not reviewed, not built.** Invented hardware, as the DMA is (`DMA.md`). Owner, 2026-12-08:
files first (`MOVE`, `SAVE`, `LOAD`), then network copies.

## 1. Today (simulator, 1x, `*` commands; measured 2026-12-08)
Frames of the machine's time, 60 a second: total, and of that the Z80's `INIR`/`OTIR`.

| Operation | 6,912 bytes | 32K | 100K |
|---|---|---|---|
| `MOVE` between `c:` and `m:` | 8.3, of it 5.8 | 33.6, of it 27.3 | 101.6, of it 85.1 |
| `MOVE "w:..." TO "c:"` | 15, of it 5.8 | 38, of it 27.3 | 109, of it 85.3 |
| `SAVE "c:" CODE` / `LOAD` | 7.1 / 6.7, of it 2.7 | 18.2 / 17.1, of it 12.5 / 12.0 | - |
| `SAVE "n:" CODE` / `LOAD` | 9 / 8, of it 2.7 | 19 / 18, of it 12.5 / 12.0 | - |

`MOVE` passes every byte through the Z80 twice (into 256 bytes on the stack, then out).

## 2. What it can and cannot give
- **In the simulator**, `SAVE` and `LOAD` of 32K would take about half the time and a 100K `MOVE` a third to a quarter
  (estimates, section 7). A screen gains 2 to 3 frames: not visible.
- **The limit moves to the device.** A handle's buffer is 256 bytes and the simulated card refills it in 1,500 T
  (invented, about 600 KB/s).
- **On a real board this may give little for `c:`.** An SD card read over SPI is about 100-250 KB/s (`STORAGE.md`, from
  memory, not checked), about what `INIR` already moves (167 KB/s). The gain there needs a faster card connection, or
  applies to `m:` and to data the network helper already holds. Nothing has been synthesised or measured.
- The Pi 400 runs the same simulator, so it shows the simulator's figures. Not tried on a Pi 400.

## 3. The hardware: place 3 becomes "a device's stream"
No new registers. DMA version (`$F0`) becomes 2, so a program can ask.

| Descriptor address bytes, when the place is 3 | |
|---|---|
| low byte | device: 0 storage, 1 network |
| middle byte | handle 0-3 |
| high byte | must be 0 |

- Place 3 may be the source, the target or both (device to device, through the DMA's own buffer; no memory used).
- The handle is named in the descriptor. The part's chosen handle (`$C4`, `$D4`) is not touched.
- Bytes pass through the stream exactly as through `$C7`/`$D7`: position, `AVAIL`, XOR, refill and flush as today.
- **A go moves the least of:** bytes left, 4,096, what the source holds now, what the target has room for. It can be 0
  while a device is busy; MORE stays set. Programs already loop on MORE and never count goes (`DMA.md`).
- **Source at its end:** MORE clears, no error, bytes 13-15 say what was not moved.
- **Errors:** 1 for an unknown device, a handle over 3, a part not fitted, or the same handle at both ends. **3 (new)**
  for a handle not open the right way, or a device failure; the part's own error register says which.
- Filling a device from place 4 is allowed (it costs nothing extra).
- A go lets the part do its waiting host work first, as a register access does (Pi and browser hosts answer later).
- Time: 4 ticks a byte, as now. The device's busy times are unchanged.
- The network still needs its `RECEIVE` and `SEND` commands; the DMA only moves what is in the buffer.

## 4. The ROM drivers
**No new words and no changed ones.** `SAVE`, `LOAD`, `MERGE` and `MOVE` use the DMA by themselves.
- **Safe memory only.** The DMA writes the 2068's own RAM; `INIR` writes whatever is paged in. So the DMA is used only
  when the whole range is in `$4000-$FFFF` and every 8K slot it touches shows stock memory (mapper registers `$12-$17`
  read `$FF`, and the slot's bit in port `$F4` is 0). Otherwise the loop of today runs, unchanged. The command banks are
  below `$4000`, so they never overlap.
- No DMA fitted, or version 1: the loop of today.
- `BREAK` is looked for between goes, as between pieces today. Reports are those of today.
- `VERIFY` keeps its loop (it compares; the DMA does not).
- `MOVE` goes device to device and stops using 256 bytes of stack. `MOVE` to or from a BASIC stream (`#n`) keeps its
  loop: the bytes go through stock's channel code.
- The tape-file blocks keep their XOR byte; the part computes it as today.
- Interrupt code must not use the DMA (already the rule).

## 5. Parts and order
| Part | Does | Test |
|---|---|---|
| O1 | place 3 in `core/dma.js`; the parts give the DMA their stream; version 2 | each rule of section 3, a slow host, a failing host, BREAK |
| O2 | `SAVE`, `LOAD`, `MERGE` with `c:` and `m:` | typed with real keys; every paged case takes the old loop and gives the same bytes |
| O3 | `MOVE` between files | same files byte for byte; full, no card, `BREAK` leaves the old file |
| mid review | | |
| O4 | network: `SAVE`/`LOAD "n:"`, `MOVE "w:"` to `c:`, `MOVE` to `n:` | `link`, `web`, lost blocks |
| O5 | demo, speed test, `DMA.md`, FPGA note, manual | |
| end review | | `--everything`, `rom-compare` and `programs` as stock |

**Demo:** a timed part added to the "Files" demo: 32K read by a small processor loop and then by the DMA, both frame
counts on screen, with why they differ. **Speed test:** the table of section 1, before and after.

## 6. How it could be built in an FPGA (not designed, synthesised or measured)
- **In the FPGA:** the DMA gets a second path to each part's handle buffers (block RAM), a handle select of its own, and
  "bytes ready" and "room" counts from the part; the XOR and position logic is shared with the register path. Guess:
  50-150 more LUTs on the DMA's 400-800.
- **Outside:** nothing new.
- **Memory:** device to device touches no outside RAM.
- **Unknown:** the helper's real speed (section 2), and the handshake between buffer and helper (`STORAGE.md`, not
  designed).

## 7. Expected gain (estimates from section 1 and the invented card times; not measured)
| Operation | Now | Expected |
|---|---|---|
| `SAVE` / `LOAD "c:" CODE`, 32K | 18 / 17 frames | 7-9 |
| `MOVE`, 100K on `c:` | 102 | 25-35 |
| `MOVE`, 100K on `m:` | 102 | 10-20 |
| `SAVE "c:" SCREEN$` | 4.7 | 2-3 |

## 8. For the owner
Build it, knowing section 2? The alternatives: files on `m:` only (smaller, same hardware), or leave it and take the
next item.
