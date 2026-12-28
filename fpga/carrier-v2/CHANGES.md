# Proposed changes and open items

## Changes to existing pages and boards (none made yet)
| Where | Change |
|---|---|
| `../CARRIER_V2_PINS.md`, `../CARRIER_PINS.md` | new pin map ([PINS.md](PINS.md)); record the 2068 plug order |
| The H4 keyboard add-on in those pages | uses pin 26: **do not wire it until checked**; tell the friend who made v1 |
| Today's carrier (v1) | no board change possible; keep "carrier switch off before the Tang's USB" |
| v2 board | data-only USB lead or a run/service switch; Pico 2 W replaces RP2040-Zero and ESP-01S |
| Storage | unchanged (F-182). Later: Pico flash drive or card as an extra volume, simulator first |
| Simulator | mouse and the extra volume are new features: lab first |

## To check
| Check | How |
|---|---|
| Pin 26 | wire 26 to 73, read the keys with the monitor on, then unplugged |
| USB hub | Pico 2 W, hub, all devices and Wi-Fi; TinyUSB development code; both plug-in orders; 50 power cycles |
| Data-only lead to the Tang | does loading still work |
| Card slot position on the Tang | look under the module |
| Pico power through VSYS | in the hub test |

## Open decisions (owner)
- Built-in keys: domes or tactile switches, after a prototype.
- Full case exactly 373 mm wide, or close to it.
- Who draws the schematic (with the friend).
- The machine's own name and badge.
- Licence for board and case files.
