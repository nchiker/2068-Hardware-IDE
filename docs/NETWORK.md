# The network: what is built (step N; INVENTED)

The plan is `NETWORK_PLAN.md`. **Built so far: the part, `w:` (the web, read only) and `n:` (other machines) in the
simulator (N1-N3), and the Pi's bridge routes with `pi-kit.mjs net` (N4).** Every test answers its own requests, and the
machines the tests link are windows of one browser, programs of one test, or two bridges on one computer. The "Network"
demo has run between this computer and the Pi 400 over Wi-Fi (2026-12-08; "Demo and speed").

## What a program does: the web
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
- **J** : network off, a refused address, any answer but 200, 404 and 410, a redirect (in a browser; the bridge follows allowed ones), no answer for 15 s, 60 s in
  all, `PRINT #` and `LIST #` to a web stream, `SAVE`, `LOAD`, `VERIFY`, `MERGE`, `ERASE`, `CAT`, `FORMAT`, `*save`
  and `*load` screen with `w:`, `MOVE` with `w:` as destination.
- **F** : 404 or 410. **4** : over 1 MB. **D** : CAPS SHIFT + SPACE while it waits.
- `SAVE "w:..."` with a name over 10 characters is stock's own **F** (stock refuses it before any of ours), as for `c:`.

## What a program does: other machines
| Line | Does |
|---|---|
| `CAT "n:"` | the machines there now, and this one's number (a second of listening) |
| `OPEN #4,"n:2"` | a line to machine 2, both ways: `PRINT #4` sends a line, `INPUT #4;LINE a$` takes one |
| `LET k$=INKEY$ #4` | one character of what has come, or `""` at once: a program can do other work meanwhile |
| `OPEN #3,"n:2"` | `LPRINT` and `LLIST` go to machine 2 until `CLOSE #3` |
| `OPEN #4,"n:0"` | everyone: `PRINT #4` sends to all, `INPUT #4` takes only what was sent to all |
| `SAVE "n:2"`, `LOAD "n:1"` | send and receive a program (`CODE`, `DATA`, `SCREEN$`, `VERIFY`, `MERGE` as with tape) |
| `MOVE "c:game" TO "n:2"` | send a whole file from `c:` or `m:`, all its parts |
| `FORMAT "n:";5` | choose this machine's number, 1-64; not needed normally |

- A machine takes the lowest free number by itself. The one receiving keeps what arrives until it is read, so neither
  side has to be typed first.
- A line, or a program, is seen only once all of it has arrived. A line goes at ENTER, or at `CLOSE #`. `CLOSE #` after
  sending leaves an end mark: reading it is **8 End of file**, and the next `INPUT #` waits for more. An error or a
  `BREAK` drops what was not yet sent. If `CLOSE #` cannot deliver the last line or the end mark it reports **J**
  (`BREAK`: **D**) and the stream stays; `CLOSE #` again closes it.
- **Mailbox:** 4 senders, each 4 KB of lines and one program of up to 64 KB. A new program replaces the unread one. Full:
  that sender waits. Lines sent to everyone (`n:0`) have a room of their own for each sender (1 KB, 32 lines): the
  oldest are dropped, and nobody waits for them. A fifth sender takes the room of the one heard longest ago that no
  program is waiting for. Kept over `NEW`; emptied by reset, by anything that builds the machine again (another ROM,
  other parts, a demo) and by switching the network off.
- `INPUT #` and `LOAD` wait for as long as it takes. `BREAK` is CAPS SHIFT + SPACE for streams, `CAT` and `MOVE`, and
  SPACE alone for `SAVE` and `LOAD`, as for `c:`. `LOAD`, `VERIFY` and `MERGE` each use up the program they read; one
  with several parts stays "the tape" until its last part (a `MOVE` with `w:` or `n:`, or `*tape`, forgets it).
- **J** : network off, nobody has that number (about 3 s), a number taken (`FORMAT`), `SAVE`, `LOAD` or `MOVE` with
  `n:0`, `ERASE "n:"`, `MOVE` from `n:` or from anything but a file to it, `*save`/`*load` screen. **4** : a program over
  64 KB or a line over 4 KB. **B** : `FORMAT` outside 1-64.
- **Not protected.** Nothing is authenticated: anyone who can reach the machine can send to it and can claim any number,
  so `LOAD "n:1"` may run a stranger's program, and a received line read by `INPUT #4;n` is worked out like typed text.

## The switch
A "Network" tick on the lab panel (Machine tab). Off at first, kept by the browser. No machine file, tape, demo or
2068 program can set it; "Stock machine" leaves it. Switching off stops what is being fetched, and a stream that was
open gives **J** until it is closed, also if the switch is on again by then. A machine built without the page (tests, boot checks, benchmarks) is always off.

**Served by `tools/pi-bridge.py`, the switch is the bridge's `--net`;** the tick shows it and cannot set it. On the Pi:
the lab's **System tab** (step T1, the card image only; `STEP_T_PLAN.md`): the network On/Off, Wi-Fi, and the tick "2068 programs may use it", which makes the bridge turn `w:` and `n:` on and off (`pi-kit.mjs net` and the `ts2068-net` file are gone). Not tried on a Pi 400. On this computer:
`python3 tools/pi-bridge.py --net --open`.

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

## The link block (`app/link-host.js`; the bridge and an FPGA must agree)
| Bytes | Content |
|---|---|
| 0-2 | `T`, `N`, version 1 |
| 3 | type: 1 text, 2 program, 3 end mark, 4 drop, 5 who, 6 here, 7 taken, 8 full, 9 no |
| 4 | flags: bit 0 the last block of its message |
| 5, 6, 7 | to (a number, 0 all), from, 0 |
| 8-11 | the sender's id (random, 32 bits, made at start) |
| 12-15 | the id it is meant for, or 0 for whoever holds the number |
| 16-17, 18-19 | message number, block number |
| 20-21 | length of the data, 0-1024 |
| 22- | the data |

Numbers are low byte first. One block at a time: the receiver answers taken, full or no, with the message and block, to
the sender's id; no answer to a block for all. The sender repeats after 0.6 s, 5 times, then J; "full" is asked again
after 0.2 s and starts the count again. A repeat is answered again and not stored twice. After the first answer the
stream follows that id, whatever its number becomes. "who" is answered by "here" from every machine with a number; a
machine claims the lowest number nobody answered for. Flag bit 1 of "here" says the number has been held longer than the
claim time (0.3 s between windows, 1 s through the bridge). When two have one number, that one keeps it; between two
fresh claims (or two long-held ones, when two networks meet) the lower id does.

## Through the bridge (`tools/pi_net.py`, `app/net-bridge.js`)
The page asks the bridge, not the web: `GET /pi/web?url=`, and `GET`/`POST /pi/link` for blocks. Only the app's own page
may use them (the rules of `/pi/files`). The mailbox and the link protocol stay in the page; the bridge passes blocks on.

**Web.** The address rules above, then: the name is looked up and refused if **any** of its addresses is not public;
the connection goes to an address so checked, and the certificate is checked against the name; each redirect (at most
5) is checked the same way (so one that writes `:443` is refused); no proxy, no cookies, no compression; 1 MB, 15 s of silence, 60 s in all.

**Link.** UDP port 20680, opened only with `--net`. A block is taken only from a private or link-local address on a
network the computer is directly on (interfaces named `tun*`, `wg*`, `docker*`, `br-*`, `veth*`, `virbr*` are left
out), from port 20680, well formed, for a number or id here or for all; one address may send 500 a second, all together
2,000. A public Wi-Fi that gives out private addresses counts as a home network. A block goes to the address its target was last heard from, otherwise to each home network's
broadcast address. Two windows on one bridge reach each other too. A plain browser window (no bridge) reaches only its
own browser's windows. **Not known:** whether a home network passes the broadcast between Wi-Fi and cable. A firewall
on either computer may block UDP 20680.

## Registers (`core/net-part.js`, part bit 8)
| Register | Read / write |
|---|---|
| `$D0` | version (1) |
| `$D1` | status: bit 0 BUSY, 1 ERROR, 2 END, 3 ON (the switch), 4 WAITING (the other end is full), 5 OPEN |
| `$D2` | last command / command: 1 OPEN_WEB, 2 OPEN_WEB_TEXT, 3 OPEN_LINK, 4 SEND, 5 RECEIVE, 6 CLOSE, 7 ABORT, 8 LIST, 9 DROP, 10 OPEN_FILE_LINK |
| `$D3` | the chosen handle's error: 1 off, 2 not found, 3 refused, 4 too big, 5 failed, 6 no such handle, 7 underrun, 8 not allowed now, 9 nobody, 10 this host does not link, 11 number taken |
| `$D4` | chosen handle 0-3 |
| `$D5-$D6` | bytes that may be read now, 0-256 |
| `$D7` | data: to a closed handle the address (a zero ends it); then the file, or the message each way |
| `$D8` | this machine's number (0: none) / written on a closed handle: take this number |
| `$D9` | XOR of every byte through `$D7` of the handle / any write clears it |

Choices made while building, beyond the plan's table: bit 5 OPEN (to find a free handle, as storage has); an error
stays with its handle until that handle's next command; ABORT never errors and also forgets a half-written address;
a zero inside an address refuses it; in text mode a last line with no end of line gets one, so `INPUT #` can read it.

A link is used so: write the number's digits, then OPEN_LINK; bytes written are the message, and ENTER sends a text
one (SEND sends a program); RECEIVE brings what has come, and only while the program is looking (so a `BREAK` takes
nothing out of the mailbox). A byte written to the link, a SEND or a CLOSE ends a RECEIVE that is still waiting (BUSY
ends with it; step S1: so `PRINT #` after an empty `INKEY$ #` does not wait). Decision (step S review): `INKEY$ #` leaves its RECEIVE pending and relies on a write or SEND to end it (`core/net-part.js`), not on waiting for BUSY as the plan said; an end mark is used up by `INKEY$ #`. Link text is converted as web text is, but bytes over 127 are the other 2068's own
characters and stay, and the comma of `PRINT` is a space. DROP gives up what was not sent and keeps the link.

**Host** (page code now; the bridge and the FPGA's helper later): listed at the top of `core/net-part.js`; each call
answers at once, with `PENDING` where it has to. The mailbox, the
address rules and the time and size limits are the host's, in real time. The page's host fetches the whole file before
`opened` answers, so a fetch that fails half way gives a program nothing rather than part of a file.

## The Z80 side
- Bank F4 (`rom-ext/commands/bank-f4.asm`) holds the driver; the words are read in bank F3 (storage), which learnt the
  letters `w` and `n`. Channel letter `N`. Command hardware bytes 23-26 and 64-127.
- The tape door's arming check learnt `w` and `n` (and its "Start tape" skips). A program from or to `n:` travels as a
  tape file does, by the same Z80 routines as a file on `c:` (`tapefile.inc`), and a header is renamed to the name asked
  for. A change to an existing door; no new door, no stock ROM byte changed.
- Stock's error entry (`$0055`, watched already) tells the part of a failed statement, which then drops half a line.

## How it could be built in an FPGA (not designed, nothing measured)
- *In the FPGA:* the register block (a command and status byte, an error code and count per handle), four handles with
  a 256-byte buffer each way, the text conversion (a few comparisons and one bit a handle), an 8-bit XOR a handle, two
  more letter comparisons in the tape door's arming check, the error entry's code to the part (already compared there),
  and a serial link to a helper (shared with storage's helper, `STORAGE.md` option b).
- *Outside:* a Wi-Fi module (ESP32 class) doing TLS and HTTP, keeping the address rules and the limits, and holding or
  passing through the file; the same module doing the link blocks over UDP and holding the mailbox (about 272 KB); the
  switch (a jumper or a setting the 2068 cannot reach, not chosen). With 1 MB files, the mailbox and `m:` it needs PSRAM.
- *Unknown:* TLS memory on the helper, fetch and send times, certificate upkeep, how the switch is made, whether a home
  network passes the broadcast.

## Behind it in each form
| Form | Web | Other machines |
|---|---|---|
| Simulator (`node tools/serve.mjs`, or any plain web server) | the page's `fetch`, built | other windows of the same browser (`BroadcastChannel`, numbers by the Web Locks API), built |
| Pi 400, or a computer running the bridge with `--net` | the bridge's `/pi/web`, built | UDP on the home network through the bridge, built; the "Network" demo ran between a computer and the Pi 400 over Wi-Fi (2026-12-08) |
| FPGA | not designed | not designed |

"2nd machine" on the Machine tab opens a second window, past the start screen. If the network is off or the ROM is not
"Classic + * commands" it asks once and sets both. The window keeps nothing: it has a copy of `c:` and of the choices, and
they go when it closes, so the two cannot overwrite each other's. A second tab opened by hand also links, and shares
`c:` as two tabs always have (`STORAGE.md`). A browser may freeze a window hidden for a long time: it then receives
nothing.

## Tests
`tests/net-part.mjs` (the registers), `tests/web.mjs` (the web words with real keys, every refused address, the limits),
`tests/web-lab.mjs` (the tick and the browser's fetch; Chrome's requests are answered by the test), `tests/link.mjs`
(two and three machines typed with real keys over a pretend network that loses blocks), `tests/link-lab.mjs` (two
windows), `tests/bridge-net.mjs` (a pretend https site and two bridges on this computer, each rule; `tests/pi-net-rules.py`),
`tests/pi-trial.mjs` (`net on|off`, the kiosk's start), `tests/network-demo.mjs` (the demo on two machines).

## Demo and speed (step N5)
**Demo "Network"** (Demos tab; `demos/network.bas`): both machines run the same program and read a short text with `w:`.
Each finds the other by lines to `n:0` carrying a random token, so either can start first. The lower number sends a line
and a picture, the other answers. Each side reads the other's end mark, so a rerun without a reset works. The demo asks
before the network is turned on. `c:netdemo` holds only the web address.
The text is `demos/network.txt`: the lab's own copy when the lab is on a public https address, else the project's
public one (`https://nchiker.github.io/2068-Hardware-IDE/demos/network.txt`), since a program may not reach this computer.
No test reaches the internet.

**A computer and the Pi 400** (network on at both):
- On the computer: `python3 tools/pi-bridge.py --net --open`, Demos tab, Network. A plain browser page or the public site
  cannot reach the Pi.
- On the Pi, with a `*` commands setup chosen in the lab (kept by the card): `LOAD "c:network"`. `c:network` gets onto the Pi
  once the demo has been started there (`pi-kit.mjs show network`); the card has it now.

Run over Wi-Fi 2026-12-08, both start orders: worked (the first successful link between two computers). The computer
side was headless Chrome through the bridge; the Pi side was a demo start, or `LOAD "c:network"` typed by key matrix
through the debug port, not its physical keyboard.

**Speed** (`node tests/net-speed.mjs`; the 2068's own time at 1x, with a network and web that answer at once, so a real
one adds to it; not tried on a Pi 400):

| What | Frames (60 a second) |
|---|---|
| `SAVE` / `LOAD "n:" SCREEN$` (6,912 bytes), from ENTER to the report | 10 / 11 |
| `SAVE` / `LOAD "n:" CODE`, 24K | 16 / 16 |
| 100 lines of 20 letters, `PRINT #` / `INPUT #` | 204 / 390 |
| `MOVE` a 100,000-byte web file to `c:` | 107 |
