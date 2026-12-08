# The network: what is built (step N; INVENTED)

The plan is `NETWORK_PLAN.md`. **Built so far: N1 (the part) and N2 (`w:`, the web, read only), in the simulator.**
`n:` (linking machines) and the Pi's bridge routes are not built. **Not tried on a Pi 400.** Nothing here has been
tried against a real web site: every test answers its own requests.

## What a program does
| Line | Does |
|---|---|
| `OPEN #4,"w:host/path"` | fetch `https://host/path`; waits until the whole file is here |
| `INPUT #4;LINE a$` | a line at a time: LF and CR LF are ENTER, TAB a space, any other byte under 32 or over 127 `?`; the end is **8 End of file** |
| `MOVE "w:host/path" TO "c:name"` | the file byte for byte; also `TO "m:name"` and `TO #n` |
| `CLOSE #4` | done |

- Use `LINE`: `INPUT #4;a$` wants a string as typed, so a quote mark in the file is an error. `INPUT #4;n` works out the
  line as stock `INPUT` does, so a received line may name the program's variables.
- A `MOVE` that fails or is stopped leaves the destination file as it was (storage command DISCARD).
- The address is any string up to 255 characters, `w:` included, so a long one goes in a variable.
- Three web streams at once (`MOVE` has a handle of its own).
- **J** : network off, a refused address, any answer but 200, 404 and 410, a redirect, no answer for 15 s, 60 s in
  all, `PRINT #` and `LIST #` to a web stream, `SAVE`, `LOAD`, `VERIFY`, `MERGE`, `ERASE`, `CAT`, `FORMAT`, `*save`
  and `*load` screen with `w:`, `MOVE` with `w:` as destination.
- **F** : 404 or 410. **4** : over 1 MB. **D** : CAPS SHIFT + SPACE while it waits.
- `SAVE "w:..."` with a name over 10 characters is stock's own **F** (stock refuses it before any of ours), as for `c:`.

## The switch
A "Network" tick on the lab panel (Machine tab). Off at first, kept by the browser. No machine file, tape, demo or
2068 program can set it; "Stock machine" leaves it. Switching off stops what is being fetched, and a stream that was
open gives **J** until it is closed, also if the switch is on again by then. A machine built without the page (tests, boot checks, benchmarks) is always off.
**Served by `tools/pi-bridge.py` the tick is disabled and `w:` is J:** the bridge's web route (N4) is not built, and the
page's own fetch is not used there, since the Pi's switch is to be the bridge's.

## What it may reach (`app/web-host.js`)
- `https`, `GET`, port 443; `credentials:'omit'`, no referrer, `redirect:'error'`, `cache:'no-store'`.
- Refused, as typed: a port, `user@`, an IPv6 literal, `%` in the host, a dot at the end of the host, an empty host,
  a backslash, spaces, control bytes and anything outside ASCII (the 2068's `£`, code 96, and `©`, code 127, too).
- Refused, after parsing (`127.1` is `127.0.0.1`): `localhost`, names ending `.localhost`, `.local`, `.lan`,
  `.home.arpa`, `.localdomain`, `.internal`, `.home`, `.intranet`, `.corp`, `.private`, `fritz.box` and below it; names with no dot; any IPv4 address that is private, loopback, link-local, shared (100.64/10),
  reserved or multicast.
- **A page cannot see what a name resolves to.** A public-looking name that points at a home device is still sent the
  request, though the answer may be hidden. A browser also adds its own headers: `Origin` (the lab's address),
  `User-Agent`.
- **Only sites that allow other pages (CORS) answer;** the rest are J.
- **Not stopped:** with the network on, a downloaded program can send what it holds to any public site, in the address.

## Registers (`core/net-part.js`, part bit 8)
| Register | Read / write |
|---|---|
| `$D0` | version (1) |
| `$D1` | status: bit 0 BUSY, 1 ERROR, 2 END, 3 ON (the switch), 4 WAITING (N3, 0 now), 5 OPEN |
| `$D2` | last command / command: 1 OPEN_WEB, 2 OPEN_WEB_TEXT, 6 CLOSE, 7 ABORT; 3 OPEN_LINK, 4 SEND, 5 RECEIVE, 8 LIST are N3's (error 10) |
| `$D3` | the chosen handle's error: 1 off, 2 not found, 3 refused, 4 too big, 5 failed, 6 no such handle, 7 underrun, 8 not allowed now, 10 not built |
| `$D4` | chosen handle 0-3 |
| `$D5-$D6` | bytes that may be read now, 0-256 |
| `$D7` | data: the address (a zero ends it) to a closed handle, then the file |
| `$D8` | this machine's number (N3: reads 0) |

Choices made while building, beyond the plan's table: bit 5 OPEN (to find a free handle, as storage has); an error
stays with its handle until that handle's next command; ABORT never errors and also forgets a half-written address;
a zero inside an address refuses it; in text mode a last line with no end of line gets one, so `INPUT #` can read it.

**Host** (page code now; the bridge and the FPGA's helper later): `status() -> {on}`, `web(address) -> request`,
`opened(request)`, `read(request, n)`, `close(request)`; each answers at once, with `PENDING` where it has to. The
address rules and the time and size limits are the host's, in real time. The page's host fetches the whole file before
`opened` answers, so a fetch that fails half way gives a program nothing rather than part of a file.

## The Z80 side
- Bank F4 (`rom-ext/commands/bank-f4.asm`) holds the driver; the words are read in bank F3 (storage), which learnt the
  letter `w`. Channel letter `N`. Command hardware bytes 23-24.
- The tape door's arming check learnt `w` (and its "Start tape" skip), so `SAVE "w:x"` is J without the question. A
  change to an existing door; no new door, no stock ROM byte changed.

## How it could be built in an FPGA (not designed, nothing measured)
- *In the FPGA:* the register block (a command and status byte, an error code and count per handle), four handles with
  a 256-byte buffer each (a second one each for sending, with N3), the text conversion (two comparisons and one bit a
  handle), two more letter comparisons in the tape door's arming check, and a serial link to a helper (shared with
  storage's helper, `STORAGE.md` option b).
- *Outside:* a Wi-Fi module (ESP32 class) doing TLS and HTTP, keeping the address rules and the limits, and holding or
  passing through the file; the switch (a jumper or a setting the 2068 cannot reach, not chosen). With 1 MB files and
  `m:` it needs PSRAM.
- *Unknown:* TLS memory on the helper, fetch times, certificate upkeep, how the switch is made.

## Behind it in each form
| Form | Web |
|---|---|
| Simulator (`node tools/serve.mjs`, or any plain web server) | the page's `fetch`, built |
| Pi 400, or a computer running the bridge | not built (N4): J |
| FPGA | not designed |

## Tests
`tests/net-part.mjs` (the registers), `tests/web.mjs` (the words with real keys, every refused address, the limits),
`tests/web-lab.mjs` (the tick and the browser's fetch; Chrome's requests are answered by the test). The demo and the
speed test are step N5.
