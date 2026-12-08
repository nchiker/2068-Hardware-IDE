# Network by channels: plan (step N; 2026-12-08; reviewed by Opus, nothing built)

Owner: networking is done with channels, and machines link as Sinclair did (2026-12-07). Owner, 2026-12-08, agreed
("proceed with your plan"): `n:` is another machine and `w:` the web; network is off until switched on outside BASIC;
the web is read-only, `https` only, size-limited, no home-network addresses; linking first covers two browser windows
on one computer and Pi 400s on one home network; FPGA is noted, not designed. **Owner, 2026-12-08: where there is a
better way than Sinclair's, do that.** Everything here is invented except where marked [IF1] (the Interface 1 manual,
chapter 7, read 2026-12-08 through a summarising fetch tool). Rules marked **(R)** came from the review and are
Claude's choice, not yet seen by the owner.

## 1. What a person types
| Line | Does |
|---|---|
| `OPEN #4,"w:host/path"` then `INPUT #4;LINE a$` | read a web file a line at a time; the end is **8 End of file** |
| `MOVE "w:host/path" TO "c:name"` | keep a web file, byte for byte (`m:` and `#n` too) |
| `CAT "n:"` | list the machines there now, and this one's number |
| `OPEN #4,"n:2"` | a line to machine 2, **both ways**: `PRINT #4` sends, `INPUT #4` receives |
| `OPEN #4,"n:0"` | everyone: `PRINT #4` sends to all, `INPUT #4` takes what was sent to all |
| `SAVE "n:2"` / `LOAD "n:1"` | send and receive a program (`CODE`, `DATA`, `SCREEN$`, `VERIFY`, `MERGE` as with tape) |
| `MOVE "c:game" TO "n:2"` | send a whole program file, all its parts **(R)** |
| `FORMAT "n:";5` | choose this machine's number (1-64); not needed normally |

- `w:` always means `https://` followed by the rest. The address is any string expression up to 255 characters, so a
  long one goes in a variable (N0: a variable reaches our code).
- A direct line is not a program: the owner's test says which lines are typed one at a time.

## 2. Rules for `n:`
| Sinclair [IF1] | Here |
|---|---|
| every machine starts as 1; you number them by hand | a machine takes the lowest free number itself |
| no way to see who is there | `CAT "n:"` |
| the sender waits until the other program is asking | the receiving machine **keeps what arrives** (a mailbox), so neither side has to be typed first |
| one direction per `OPEN` | both ways on one stream |
| data goes when 255 bytes have gathered, or at `CLOSE` | also at the end of each line |
| no time limit | a number nobody has: **J** after 3 s |

**Messages are whole (R).** A line of text, or a program (a tape file with all its blocks), is seen by the reader only
once all of it has arrived. A sender's `BREAK`, `NEW`, error or J drops the unfinished message at both ends.

**Mailbox (R).** Room for 4 senders, each with 4 KB of text and one program of up to 64 KB.
- A new program from the same sender replaces its unread one: `SAVE` never waits for room.
- Text room full: that sender waits (`BREAK` ends it). It cannot block anyone else.
- A fifth sender takes the room of the one heard longest ago that no program is waiting for.
- Kept over `NEW`, as `m:` is. Emptied by reset and by network off.

**Reading and ending**
- `INPUT #` and `LOAD` wait without a time limit; `BREAK` ends them. Streams use CAPS SHIFT + SPACE; `SAVE`/`LOAD` go
  through the tape door, which stops on SPACE alone, as for `c:`.
- `LOAD`, `VERIFY` and `MERGE` each use up the program they read.
- `CLOSE #` after sending something leaves an end mark; reading it is **8 End of file** and uses it up.
- `OPEN` does not check that the other machine is there. The 3 s is for each block sent to a number; an answer "here,
  but full" starts it again. `CAT "n:"` listens for 1 s.
- `n:0`: sends never wait and a full mailbox drops them [IF1]; no end mark; `SAVE "n:0"` and `MOVE ... TO "n:0"` are
  **J** **(R)**. `INPUT #` on `n:0` reads only what was sent to all.
- `INPUT #4;"x";a$` sends the prompt to the other machine (both ways on one stream).
- `INKEY$ #4`, to look without waiting, comes with step "Window input" (item 5 of `HANDOFF_NEXT.md`).

**Numbers (R)**
- Each machine has a random 32-bit id from its start, carried in every block. Whoever held a number first keeps it;
  two claims at once: the lower id keeps it. A stream sends to the id it found, so a change of number cannot move it to
  another machine; the mailbox files messages by id.
- `FORMAT "n:";5` when 5 is taken: **J**. A chosen number lasts until reset.

**Not protected.** Nothing is authenticated. Anyone on the home network can send, can forge a number (so `LOAD "n:1"`
may run a stranger's program), and received text can carry BASIC keywords into `INPUT #4;n`. Said in the manual page.

## 3. Rules for `w:`
- Read only. `PRINT #`, `SAVE`, `LOAD`, `ERASE` and `CAT` with `w:` are **J**. To run a web program, `MOVE` it to `c:`.
- `INPUT #n;LINE a$` (as taught: without `LINE` a quote is an error): LF and CR LF read as ENTER, TAB as a space, any other
  byte under 32 or over 127 as `?`. The same for `n:`. `MOVE` changes nothing.
- At most 1 MB (**4 Out of memory**). 15 s of silence or 60 s in all: **J**. `BREAK`: D.
- Not found (HTTP 404, 410): **F**. Network off, refused address, any other answer or failure: **J**.

## 4. What a program may reach
- **The switch.** Off at first. Simulator: a "Network" tick on the lab panel, kept by the browser. A machine file,
  a snapshot, a tape or a 2068 program cannot set it. Pi 400: the bridge runs with `--net` or without; `pi-kit.mjs net
  on|off` changes it (nothing typed at the Pi). Off: every `w:` and `n:` use is **J**.
- **Web:** `https`, `GET`, port 443 only, no cookies, no referrer.
- **The address is checked after it is parsed** (`127.1` is `127.0.0.1`). Refused: any port or `user@`; a trailing
  dot; `localhost` and names ending `.localhost`, `.local`, `.lan`, `.home.arpa`, `.localdomain`, `.internal`, `.home`, `.intranet`, `.corp`, `.private`, `fritz.box`; names with no dot; IPv6 literals;
  any private, loopback or link-local address; spaces, control bytes and characters outside ASCII (`£`, `©` too).
- **Pi bridge:** resolves the name, refuses if **any** address is not public, connects to the address it checked while
  checking the certificate against the name, checks again at each redirect (at most 5), ignores proxy settings, asks
  for no compression.
- **Simulator:** `credentials:'omit'`, no referrer, `redirect:'error'`, `cache:'no-store'`. A page cannot see what a
  name resolves to, so a public-looking name that points at a home device **is still sent the request**, even though
  the answer may be hidden. Weaker than the Pi; the manual page says so.
- **Not stopped:** with the network on, a downloaded program can send what it holds to any public site (inside the
  address) and to other machines. The panel says "programs can use the network".
- **The Pi's LAN listener** (only with `--net`): takes packets only from private or link-local addresses on its own
  subnet; checks mark, version and lengths; takes only blocks for its number or for all; answers "who" with one short
  "here" to the asker; sends only to addresses so learned and only to its own port; limits how fast one source may send.

## 5. Hardware
**One part, registers `$D0-$DF`**, shaped like the storage part (command, status, error code, 4 handles, one data
register, a host that answers or says PENDING). `core/net-part.js`, no DOM, no network.

| Register | Read / write |
|---|---|
| `$D0` | version (1) / - |
| `$D1` | status: BUSY, ERROR, END, ON (the switch), WAITING (no room at the other end) |
| `$D2` | last command / command: OPEN_WEB, OPEN_WEB_TEXT, OPEN_LINK, SEND, RECEIVE, CLOSE, ABORT, LIST |
| `$D3` | error code |
| `$D4` | chosen handle |
| `$D5-$D6` | bytes that may be read or written now |
| `$D7` | data: the address (zero ends it), then the stream |
| `$D8` | this machine's number / set it |

- The Z80 never waits inside a register access.
- **The mailbox and the time limits live in the host** (page code, bridge, or the FPGA's helper), in real time, outside
  the emulation: a paused or hidden machine still receives, and turbo does not shorten the 3 s. **(R)**

| | Web | Link |
|---|---|---|
| Simulator | the page's `fetch` (**only sites that allow other pages** answer) | `BroadcastChannel` between windows of one browser; numbers by the Web Locks API |
| Pi 400, or this computer running the bridge | `/pi/web`, guarded as `/pi/files` | UDP on the home network, port 20680 |
| FPGA (not designed) | a Wi-Fi helper (ESP32 class) doing TLS and HTTP | the same helper, the same UDP blocks |

- **(R)** Because the bridge runs on this computer too, its page can link with the Pi. A plain browser window (no
  bridge) cannot. This gives a two-machine test with the one Pi.
- **Link block:** mark, version, to, from, sender's id, message number, block number, type (text, program, end, drop,
  who, here), length, up to 1 KB. Answers name id, message and block, and say "taken", "full" or "no". A repeat is
  answered again and not stored twice. "Full" does not count toward the 5 tries. Written down in `NETWORK.md`, since
  the Pi and a later FPGA must agree.

**Z80 and door changes**
- A new command bank F4 holds the driver (`SOURCES` in `commands-build.mjs`). F3 has about 160 bytes below its gate.
- `prefix` (bank F3) learns `n` and `w`; `OPEN`, `CAT`, `FORMAT`, `MOVE` hand them to F4. `ERASE` stays `c:`/`m:`.
- **The tape door's arming check learns `n` and `w`** (`core/command-hw.js`, `LETTERS`; in an FPGA two more letter
  comparisons), with its "Start tape" skips; the header is renamed for `n:` as for `c:`, so `LOAD "n:1"` accepts what
  was saved as `n:2`. A change to an existing door, not a new one. No stock ROM byte changes.

**FPGA note (not designed, nothing measured):** in the FPGA, the register file, two 256-byte buffers per handle and the
link to the helper (shared with storage's helper, `STORAGE.md` option b). Outside: the Wi-Fi module. The helper holds
the mailbox (about 272 KB) and passes a web file through as it arrives; with `m:` as well it needs PSRAM. Unknown: TLS
memory on the helper, fetch times, certificate upkeep.

## 6. Parts, tests, demo
**N0, done 2026-12-08** (throwaway probe, simulator): `OPEN #` with `n:`, `w:` or a variable reaches our door; `CAT`,
`FORMAT` and `MOVE` reach the plain-words door, which does not yet know the letters; `SAVE`/`LOAD "n:"` go to the tape
until the arming check changes.

| Part | What | Checks |
|---|---|---|
| N1 | the part and its host interface | fake hosts: slow, failing, BREAK, reset, `NEW` |
| N2 | `w:` words: `OPEN`, `INPUT #`, `MOVE`, J for the rest; the switch; the page's host | real keys; a pretend web host; every refused form |
| mid review (Opus) | | |
| N3 | `n:` words, mailbox, `CAT`, `FORMAT`, `SAVE`, `LOAD`, `MOVE`; two machines in one Node test; two windows | real keys on both; nobody there, full, BREAK in mid-send, repeats, lost blocks, sender restarted, same number |
| N4 | the bridge: web and link; `pi-kit.mjs net` | here, with a local pretend site and two bridges; each guard; then this computer and the Pi |
| N5 | demo, speed test, manual, docs | screens looked at |
| end review (Opus), then `--everything` | | |

- No test reaches the real internet. `programs` and `rom-compare` must match stock.
- **Second window (R):** its `c:` files last only while it is open, so two windows cannot overwrite each other
  (`STORAGE.md`, two tabs). It takes number 2.
- **Demo "Network":** says what it is on screen. It fetches a short text from this lab's own web copy; a "Second
  machine" button opens the second window, sends a message and a picture, and shows them arriving. The demo never turns
  the network on: its button asks the person.
- **Owner's typed test** (final text fixed at N5, after typing it): two windows. In the first
  `OPEN #4,"n:2": PRINT #4;"HELLO": CLOSE #4`; then in the second `OPEN #4,"n:1": INPUT #4;LINE a$: PRINT a$`. The second
  shows `HELLO`, although it was typed after the send.

## 7. Not known or not checked
- Which public address serves the demo's text, and that it allows other pages, is not chosen or tried.
- A browser may freeze a window hidden for a long time; then it receives nothing. Two windows side by side is the plan.
- Speed of a 48K send is not estimated well enough to state.
- Whether the home network passes UDP broadcast between the Pi (Wi-Fi) and this computer. **Nothing here is tried on a
  Pi 400.**
