# Review of HARDWARE_CONTROL.md (2026-11-28, a Fable agent, at the owner's request)

**Verdict: build with changes.** One register pair, 8K slots and "new memory above stock paging" hold. The ports
must change and several rules must be written first. **Applied** in revision 2 of `HARDWARE_CONTROL.md`
(this review is of revision 1). The speed rule and the two timing modes there follow the main session's
recommendations to the owner.

"Checked" = re-read in the source by the main session. Everything else is the reviewer's, not re-checked.

| # | Finding | Proposed change |
|---|---|---|
| 1 | **`$A3` and `$A7` clash.** DivIDE decodes both (Fuse `divide.c`, mask `$E3` value `$A3`). `$A3` also matches the manual's printer port `1XXXX0XX`, whose write bit 2 = 0 turns the motor on. **Checked** | A pair with A0-A2 all 1, outside `$A3-$BF` and `$E3-$EB`, e.g. `$27`/`$2F` (matches neither DivIDE nor that printer decode, **checked**; reported to match Interface 1's decode; **not shown to be free**). Test on both real 2068s before freezing. Say the high address byte is ignored |
| 2 | A write-only select is not interrupt-safe | Make select readable; handlers restore it. Reserve direct one-write ports for the eight slot registers. Auto-stepping registers for block transfers |
| 3 | Memory rules are incomplete. The stock ROM needs chunks 2, 3 and 7 in HOME RAM (manual, **checked**). Reported: Leap uses chunks 4, 6, 7 | Publish safe slots (4-6 stock; 5 under Leap); the picture always comes from stock display RAM; define reset contents, banks beyond fitted RAM, a "banks fitted" register; keep banks `$E0-$FE` and registers `$18-$1F`; an unfitted slot register reads `$FF` (my "reads 0" meant bank 0) |
| 4 | The speed register breaks "stock at reset"; beeper pitch and tape SAVE change with CPU speed. At 8x a 32-video-T interrupt request is 256 CPU T, so a short handler can be re-entered | Software may only lower and restore the speed set on the panel; define what it reads during a tape load; above 1x, clear the request when acknowledged |
| 5 | Our model delays all ports and `$4000-$7FFF` whatever is mapped, so new memory and new ports are delayed; at 8x one wait can cost up to 48 CPU T | A machine option: as a 2068 add-on, delayed by address (as measured for DOCK/EXROM); as a successor, new RAM and ports undelayed. The bus needs delay per mapping |
| 6 | The manual's `*BE` signal lets outside logic disable internal memory (**checked**), so "above" is buildable as an add-on. Reported: the connector offers no way to drive the CPU clock | The speed register needs a successor or a CPU-socket board |
| 7 | Detection writes to unknown hardware first; a one-byte signature is thin | Read the signature before writing more than the select; add a register that reads the scratch value inverted |
| 8 | Little room to grow | Reserve `$05-$07` for more feature bits; a version register per part; video registers for control only, video memory through slots |

## The four questions
1 One pair: agree, with readable select. 2 Software speed: only down from the panel setting and back. 3 8K slots:
agree. 4 Above stock paging: agree.

## Not verified by anyone
2068-specific add-ons (none found); a search snippet saying Timex reserved ports `$78-$FF` (page not fetched);
how the real SCLD decodes odd and even ports; whether `*BE` also removes video delay or blocks writes; Spectrum
Next behaviour (reviewer's memory); that `$27`/`$2F` is free.
