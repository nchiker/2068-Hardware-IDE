# Channels and streams: QL SuperBASIC, Spectrum, TS2068 (study, 2026-11-29; nothing built or run)

**[D]** documented in the source given. **[U]** unverified, from memory. **[I]** our reading or guess. "TM n" is a
line of the local Technical Manual text. Most web pages were read through a summarising fetch tool or search
summaries; the QL Concepts and Technical Guide PDFs and the TM were read as text (the PDFs are OCR).

## The owner's claim
*"SuperBASIC adopted the complete channel system used in the Spectrum and meant for the TS2068."*

**Not confirmed. No source found says it, and none denies it. "Complete" does not fit what the manuals show.**
- **Same idea [D]:** `OPEN`, `CLOSE`, a `#n` number, `PRINT #n`, and 0-2 or 0-3 open from the start.
- **Different [D], details below:** device names, who can add devices, what a channel stores, how far `#n`
  reaches (windows and graphics), numbering of the standard channels, separate "stream" and "channel".
- **History [D]:** SuperBASIC was first meant for a cancelled home computer, "SuperSpectrum"
  ([Wikipedia](https://en.wikipedia.org/wiki/SuperBASIC)). That page, as fetched, does not discuss channels.
- **TS2068 link:** **silent.** Nothing seen links the QL to Timex. A planned Timex channel design is documented
  (below), but its spec as fetched does not mention the QL.
- Not read: Jan Jones, *QL SuperBASIC: The Definitive Handbook*; the "Timex Microdrive Operating System
  Functional Specification" (named by the 2060 spec; not found in one search). Either could change this.

## 1. QL SuperBASIC
Sources: [Concepts](https://www.sinclairql.net/djw/docs/ebooks/qluga5/QL%20Manual-Concepts%20A5.pdf),
[Technical Guide (TG)](https://ia601404.us.archive.org/0/items/SinclairQLHomepage/docs/manuals/qltm.pdf).
- **[D, Concepts]** `OPEN #5,ser1` links a device to a number; `CLOSE #5` frees it. Extra settings are part of the
  name, with defaults where possible. The name may be built as a string.
- **[D]** `OPEN_IN` opens for input only; "Not Found" if the file is missing
  ([manual](https://superbasic-manual.readthedocs.io/en/latest/O/open-in.html)). `OPEN_NEW` creates a file for
  output; if it exists the ROM reports an error, Toolkit II asks to overwrite
  ([manual](https://superbasic-manual.readthedocs.io/en/latest/O/open-new.html)).
- **[D, Concepts]** Defaults: `#0` commands and errors, `#1` output and graphics, `#2` listings. TG: all three are
  console channels. `PRINT` with no number uses `#1`.
- **[D, Concepts]** A window has its own channel, scrolls and clears like a screen. Graphics go to the channel's
  window, in that channel's INK, clipped, with their own scale. `WINDOW [#ch,] width,height,x,y`
  ([manual](https://superbasic-manual.readthedocs.io/en/latest/W/window.html)); `INK [#ch,] colour`
  ([manual](https://superbasic-manual.readthedocs.io/en/latest/I/ink.html)). Same form for PAPER, CLS, LINE **[U]**.
- **[D, TG 9.11]** The BASIC channel table holds, per `#n`: the system channel ID, graphics cursor, turtle angle,
  pen state, print position and line width. A QDOS channel ID is not the same thing as `#n`.

| Device (Concepts) | Form | Default |
|---|---|---|
| Window with keyboard | `con_WxHaXxY_k` (k = type-ahead bytes) | `con_448x180a32x16_128` |
| Window, output only | `scr_WxHaXxY` | `scr_448x180a32x16` |
| Serial | `serNPHZ` port, parity e/o/m/s, handshake i/h, r/z/c | `ser1rh` |
| Network | `neti_S`, `neto_S` (input/output, station; 0 = broadcast) | none |
| Microdrive file | `mdvN_name` | none |

- **Sources differ:** the [later manual](https://superbasic-manual.readthedocs.io/en/latest/Appendices/Appendix12.html)
  gives window defaults 200 high, not 180. It says `nul` drivers come with **add-on** hardware and software (listed
  for emulators and SMS), so `nul` is not shown to be in the QL ROM. The Concepts device list, as read, has no `nul`.
- **Drivers [D, TG 5-7]:** a driver supplies open, close and input/output routines, and optional background tasks.
  `MT.LIOD` links in a simple driver, `MT.LDD` a file-system one. On open, **each simple driver is offered the name
  until one recognises it**; user drivers are linked ahead of built-in ones and can replace them. For file drivers
  the system matches the prefix, drive 1-8 and `_` itself. A faulty open routine can crash every open.
- **BASIC extensions [D, TG 2.4, 9.7]:** `BP.INIT` adds machine-code **procedures and functions** by name (not new
  built-in keywords). An expansion ROM with the right signature has this done at start-up and its start-up code
  called. So one ROM can bring both a device and the commands for it (drivers: TG 2.4, 8.0).

## 2. Spectrum 48K and Interface 1
- **[D]** ([FAQ](https://worldofspectrum.org/faq/reference/48kreference.htm),
  [wiki](https://sinclair.wiki.zxnet.co.uk/wiki/Channels_and_streams)) Channels K, S, P, R. `CHANS` records: output
  address, input address, letter. `STRMS`: 38 bytes of offsets into `CHANS`; zero = closed. At start streams 0, 1
  are K, 2 is S, 3 is P. BASIC cannot make new channel types without more code; the wiki shows machine code that
  makes a custom one.
- **[D]** ([Interface 1 manual](https://ia800103.us.archive.org/view_archive.php?archive=/27/items/World_of_Spectrum_June_2017_Mirror/World%20of%20Spectrum%20June%202017%20Mirror.zip&file=World%20of%20Spectrum%20June%202017%20Mirror/sinclair/books/m/MicrodriveAndInterface1Manual.html))
  Adds `m` (Microdrive), `n` (network), `t` and `b` (RS232 text, binary). Forms: `OPEN #4;"m";1;"name"`,
  `OPEN #4;"n";x`, `OPEN #3;"t"`. A stream must be closed or on k, s, p. `FORMAT "m";1;"name"`, `FORMAT "n";x`
  (own station), `FORMAT "t";x` (baud); `CAT 1`, `CAT #z;1`; `MOVE source TO destination`; `LOAD *` etc. for b, n, m.
- **[D]** Its `CHANS` records are longer, with shadow-ROM routine addresses; the two usual address words hold 8 (FAQ).
  Its 8K ROM extends BASIC's error handler for new syntax ([Wikipedia](https://en.wikipedia.org/wiki/ZX_Interface_1)).
  Machine code calls it with `RST 8` and a "hook code" byte
  ([list](https://mdfs.net/Docs/Comp/Spectrum/Interface1/Hooks)).
- **[U]** It pages its ROM in when the processor reaches `$0008` or `$1708`.

## 3. TS2068
**What is in the machine (Technical Manual)**
- **[D]** 19 streams, -3 to 15; 0-15 for `OPEN #` (TM 2218-2224). Only K, S, P; other names are an error. The manual
  suggests catching the error with `ON ERR` and reading the line in machine code (TM 2234-2239).
- **[D]** `STRMS` at `$5C10`, 38 bytes (TM 2260-2285). `CHANS`: 5-byte records, output, input, letter; 21 bytes for
  K, S, R, P (TM 2287-2297, data 6928-6953). Machine-code AROS programs assume that size (TM 2875, 3310-3314).
- **[D]** Dispatcher services include INCH, SELECT, OPEN, OPCHAN, CLOSE, CLCHAN; CAT, ERASE, FORMAT are "Not
  Applicable" (TM 1942-1966).
- **[D, listing]** **Hooks for devices in expansion banks.** A `STRMS` value with a high byte of `$80` or more points
  into SYSCON (TM 7104-7135); output (7048-7075) and close (7578-7605) then use `CALL_BANK`. An open routine that
  searches SYSCON is at 7733-7777. The text calls the SYSCON bank entries "proposed" (TM 1690-1701).
- **[I]** In the listing, an unknown name jumps to the error (TM 7724, 7731) just before that bank open code, and no
  reference to its label `M1488` was found. So it looks cut off. Computed jumps were not ruled out.

**[I] A custom channel with no ROM change may work** (by listing only, not run): output goes to the address in the
record (TM 7020-7045), and SELECT just returns for a letter it does not know (TM 7117-7127; that table ends in 0, 7167-7174). So machine code that
adds a record and sets `STRMS` should get `PRINT #n`. Traps seen in the listing:
- `CLOSE #n`: the close-table search result is not checked (TM 7569-7576, table 7608-7625). Unlike the select table, this one shows no
  ending 0, so an unknown letter could jump anywhere. (Spectrum has a known fault of this kind **[U]**.)
- `OPEN #n` on a stream already on a letter other than K, S, P: "invalid stream" (TM 7675-7696).
- Adding a record moves the BASIC program, so use the ROM's insert routine; `NEW` resets both tables (TM 2224-2228).

**What was planned**
- **[D]** [TS2060 preliminary spec](https://www.timexsinclair.com/document/ts2060-interface-product-specification-preliminary/index.html):
  firmware adds "a channel/data stream mechanism", up to 16 streams, four linked at start, "the remaining 12" for
  future peripherals. Channels `C`, `G` (printer: text, 8-bit), `T`, `B` (RS-232), `N` (network). The page as fetched
  gives **no `OPEN` syntax** and is unclear on which printer the first streams use (TS2040 and TS2080 both appear).
- **[D]** Never released ([Planet Sinclair](http://rk.nvg.ntnu.no/sinclair/computers/timex/ts_perip.htm)). The
  [product page](https://www.timexsinclair.com/product/bus-expansion-unit/) quotes Bill Skyrme that it was ready for
  production, and shows no public sale. The TS2065 Microdrive needed the 2060
  ([article](https://www.timexsinclair.com/article/the-rise-and-fall-of-the-timex-computer-corporation-part-2-on-the-drawing-board/));
  never released (Planet Sinclair).
- **[D]** TS2040 printer: reached as channel P, stream 3 (TM 2243-2255, 2457). TS2050 modem: never shipped by Timex
  (Planet Sinclair). No source seen says how, or whether, it would use a channel.

## 4. Ideas for our case (not agreed; every difficulty is a guess)
| Idea | Guess |
|---|---|
| **`OPEN #n,"name"` is the way to new storage and network devices.** Keep `MOVE`, `CAT`, `ERASE`, `FORMAT` for acting on them | (the direction; see rows below) |
| First test: a custom `"nul"`-like channel made by machine code; `PRINT #4`, then our own safe close | easy |
| Hook the stock `OPEN` so unknown names reach the extension ROM; hook `CLOSE` too. This path is **not** the studied `$25E1` jump | medium to hard: spare ROM bytes are scarce |
| QL naming, one string with settings: `"ram_name"`, `"sd1_name"`, `"net_5"`. Avoids new syntax. But single letters K, S, P must keep working, and the 2068 now rejects longer strings (TM 7703-7712) | easy once `OPEN` is hooked |
| QL driver chain: a small table of drivers (open, close, in, out), each offered the name in turn. New hardware adds an entry | medium |
| Longer per-channel records, or a handle into our bank, for buffers and file position (as Interface 1 did, bigger records) | medium; check code that assumes 5 bytes or 21 total |
| Modes for read and new file: a suffix in the name is simpler than `OPEN_IN`/`OPEN_NEW` keywords | easy |
| Files by `INPUT #n` (the input routine, with end-of-file) | medium to hard; `INKEY$ #` support on the 2068 not checked |

**Drawing to a second video mode**
- **Text channel** (say `"v"`): `PRINT #4;"hello"` draws on the SCLD 2 picture. The channel keeps its own cursor,
  window, INK and PAPER (the QL idea). Guess: **medium** (own font drawing and bank switching; `AT`, `INK` arrive
  as control codes and must be decoded, 256 colours need their own codes).
- **Drawing commands as text**, `PRINT #4;"line 0,0,100,50"`, or numbers sent with `CHR$`. No new BASIC syntax.
  Guess: medium; slow to parse, and text with numbers needs `;` joins.
- **QL form** `INK #4,200`, `LINE #4,...`, `CLS #4`: reads best, but needs changes to how the ROM reads each
  command. The manual says ROM graphics work only in the primary display file (TM 2354, 2436-2438, 3029-3050).
  Guess: **hard**.
- Windows (`"v_128x96a0x0"`): several channels, one driver, each clipped. Easy for text after the text channel.

**Before choosing:** run the custom-channel test (including `CLOSE`, `NEW`, `CLEAR`, errors, 5-byte assumption), and
study how `OPEN #` reaches its error. Check Leap separately. See `ROM_EXPANSION.md`, `EXTENSION_ROM.md`.
