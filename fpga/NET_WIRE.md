# The network through the helper board: the wire, and what ts_net does (part E, steps E1 to E3)

**E1 and E2 built 2026-12-25, E3 2026-12-26** (section 6). E3 passed the owner's five-line check on the board 2026-12-26 (the pretend helper; `PICO_BRIDGE.md`); nothing on the air. Not tried on a Pi 400.
E1 and E2: the Z80 part (`fpga/store/net.inc`, built with `-DNET`), models of the hardware and the helper
(`fpga/sim/store/net-hw.mjs`, `net-helper.mjs`, `net-wire.mjs`) and the helper's logic in C++ (`fpga/pico/net_helper/`, no board calls).

## 1. Who does what
| Part | Does |
|---|---|
| `ts_net` (E3) | `$D0-$D9` data as hardware; the serial line; brings a visit when something needs thought |
| Storage program (`net.inc`) | the rules of `core/net-part.js`: handles, errors, status, text conversion |
| Helper | what the lab calls the host: web, link blocks, numbers, mailbox, retries, time limits, address rules |

## 2. The wire
Serial, about 1 Mbaud, 8N1, 3.3 V. The machine asks, the helper answers; the helper never speaks first.

| | Frame |
|---|---|
| Question | `$5A`, number, operation, length (2, low first), data, check |
| Answer | `$A5`, the question's number and operation, length (2), status, this machine's number (0: none), data, check |

- The check byte makes the sum of everything after the first byte 0. A question's data is at most 260 bytes, an answer's length at most 140.
- A frame cut off for 100 ms is forgotten. No good answer within 30 frames: the same frame is sent once more, and the helper answers it again
  without doing it again (HELLO is always done). A second silence: no helper until the next reset or `NEW`; the network reads as off.
- Status: 0 done, 1 pending, 2 the end, `$80` + an error code of `core/net-part.js`.

| Op | Question (h = handle 0-3) | Data of the answer |
|---|---|---|
| 1 HELLO | wire version (1), 1 after `NEW` or at first use / 2 after a reset (the mailbox is emptied) | version, switch on, links machines |
| 2 WEB | h, the address | |
| 3 OPENED | h | |
| 4 READ | h, most (128) | bytes |
| 5 CLOSE | h: whatever it holds is freed | |
| 6 LINK | h, number (0: all), 1 for a program | |
| 7 PUSH | h, bytes of the message (status 4: too big) | |
| 8 SEND | h (8: one is still on its way) | |
| 9 FINISH | h: what is left, then the end mark (8 as above) | |
| 10 SENT | h | while pending: 1 if the other end is full |
| 11 RECEIVE | h, most (128) | bytes |
| 12 DROP | h: the unfinished message goes | |
| 13 LIST | h | |
| 14 CLAIM | h, number | |
| 15 RESULT | h, after LIST or CLAIM | the numbers |
| 16 NUMBER | nothing | |

Every HELLO frees all four handles.

## 3. What ts_net does (`fpga/rtl/board/ts_net.v`; modelled by `net-hw.mjs`)
The program's side, `$D0-$DF` through `OUT ($27)` and port `$2F`. It has a state memory of its own for its four handles (not the storage handles' 4-7) and uses block RAM pointers `$440-$6FF` of the storage block.

| Register | Read | Write |
|---|---|---|
| `$D0` | 1 | |
| `$D1` | byte `$440` | |
| `$D2` | byte `$443` | to `$443`; visit |
| `$D3` | byte `$441` | |
| `$D4` | the chosen handle | chosen handle; visit |
| `$D5` | 256 - count when readable and no error, else 0 | |
| `$D6` | the same, high byte | |
| `$D7` | readable, no error, count under 256: the byte at `$500 + h*128 + count - 128`; count steps, XOR; at 256 a visit. Else 0 and a visit | writable and under 128 staged: to `$480 + staged`; a visit at 128, at a 13, or while BUSY. Else a visit. XOR whenever the handle is a link |
| `$D8` | byte `$442`; always a visit | visit |
| `$D9` | XOR | clears it |

- Any read of `$D1-$D8` while the program has set BUSY brings a visit. A chosen handle over 3: `$D5-$D7` and `$D9` read 0, `$D7` writes are ignored.
- The first access after a reset or `NEW` is a visit, as for `$Cx` (causes `C_COLD`, `C_FRESH` on `$D1`). Reset and `NEW` clear the state, the chosen handle and the staged count, and set `$440` to `$02` (error), `$441` to 1 (off), `$442-$443` to 0, which stands until a storage program with `NET` writes them.
- A report brings a visit, once the network has been used: the fetch at `$0055` after the read of `$0054`, whose byte says the code (`0 OK` and `8 STOP` are not failures).
- A visit's cause is dropped when the visit ends, so a `STORAGE.BIN` built without `NET` cannot loop on it.
- A visit comes before the next instruction, as storage's do.
- The storage program's ports are in `fpga/store/ports.inc` (`$E3-$F7`): the serial line, the causes, a handle select, count, state and pointer
  of its own, so the storage driver's are never touched. The frame count (`$DF`) must go on counting during a visit.
- `net.inc` does nothing when bits 7-2 of `$E5` are not 0: a new `STORAGE.BIN` on a bitstream without `ts_net` behaves as before.

**The boot program's two ports (2026-12-26, the menu's NET ON / OFF).** While the boot latch is open `ts_net` answers `$E3` and `$E5` (as in a visit) and nothing else, whatever the gateway's
state. `boot.asm` sends HELLO (number 0, wire version 1, "first use") about once a second until answered, never waits for the answer, and shows the switch. No program can see these ports after the hand-over,
and HELLO empties no mailbox. Outside: nothing new.

## 4. Where the board differs from the lab
| Difference | Why |
|---|---|
| A handle gives 128 bytes at a time, not 256 | the block RAM |
| The switch is read once, when the helper is greeted. Switching off later is not noticed by an open handle | the board's switch is a file read at start |
| Nothing moves on by itself: an opening file, a close, are looked at only when the program reads a register | a visit comes only from the program |
| `$D8` shows the number as of the visit before | a read brings the visit after it |
| A message over 4K (a program over 64K) reports 4 up to 127 bytes late | bytes are staged |
| A reset empties the mailbox at the next use of the network, so mail that came in between goes too | the helper has no reset wire |
| `w:` opens when the answer is good, then passes the file through a 4K buffer. A broken transfer shows while reading. The 60 s limit counts only time with room in the buffer | the helper cannot hold 1 MB |
| A name written `xn--...` is not checked for form by the helper | no IDNA code; it then does not resolve |

**Checked once with the lab's ROM words (2026-12-25, by hand, not a unit):** `node --import ./tests/net-z80-hook.mjs tests/web.mjs` (and `link.mjs`)
runs the lab's machine with the Z80 program in the part's place. `web.mjs`: 96 of 100; the 4 that fail switch the network off and on while running
(row 2 above). `link.mjs`: 123 of 125 in one run; the other 2 passed on their own with the adapter's `tx` added and longer retry times (the
simulation is slow, and the link's retries run in real time). It takes about 9 minutes.

## 5. Left for E3 to E5
**Open, to be decided with E3 and E4:**
- **The helper's memory has no total limit.** Each part is bounded (4 mailboxes of 4K lines and a 64K program, 4 lines to all, 4 messages going out,
  4K a web stream), but nothing caps the sum or says what happens when an allocation fails. `std::vector`/`deque` without exceptions ends the program.
- **Switch on and Wi-Fi joined are one flag** (`set_on`). Whether the switch reads on before the network is joined, and what a program sees while it joins, is not decided.

Other known differences and gaps:
- The first read of `$D1` after a reset shows the value from before the helper was greeted (`$02`: ERROR set, ON 0, with `$D3` = 1): the visit comes after the read.
  The ROM's words write `$D4` first, so they do not see it.
- A report before the helper has ever answered is ignored (no line can be half written then).

- Longest visit: one exchange is under 2 ms of line time (C); with no helper one visit waits a second (bench: 28,180,000 T at 8x). Not measured on hardware.
- `NET/WIFI.TXT` on the card is read by nothing yet.
- The firmware must call `public_ipv4` (and an IPv6 rule, not written) on what a name resolves to, and keep the link's rules of `NETWORK.md`
  (private addresses only, port 20680, the rate limits): none of those are in the plain C++.

## 6. E3 (2026-12-26)
**Built:** `ts_net.v` in `ts_top.v` (and the simulated board machine), pins 52 out and 53 in (`PINS.md`), `STORAGE.BIN` built with `NET`, and in the present
Pico's firmware the helper's logic with pretend answers (`fpga/pico/net_helper/pretend.cpp`). Checks: `node tests/fpga-net-rtl.mjs` (ts_net on a serial
bench), `tests/fpga-net-scene.mjs` (the whole board machine with the real boot ROM and T80, with the pretend helper and with nothing wired),
`tests/net-board-check.mjs` (the owner's lines in the lab). The board check: `PICO_BRIDGE.md`.

**What a machine sees without the right parts**
| Case | What happens |
|---|---|
| New bitstream and `STORAGE.BIN`, no helper wired | `$D0` reads 1; the first use waits about a second, then the network is off (error 1). Nothing freezes |
| New bitstream, old `STORAGE.BIN` | `$D0` reads 1, `$D1` stays `$02` (error) and `$D3` 1 (off): every command reports J. Nothing freezes |
| Old bitstream, new `STORAGE.BIN` | as before: no network |
| No `STORAGE.BIN` | `$D0` reads 0 |

**How it is built in the FPGA:** all of `ts_net` is inside the chip: the register side, a 16-word state memory, a 1 Mbaud sender and receiver with a
256-byte receive FIFO in one block RAM; buffers are in the storage block RAM. Outside: two wires at 3.3 V and the helper board (today a Pico for the
pretend answers, later a Pico W class board). Speed: a line holds 100,000 bytes a second (C); what a program gets has not been measured.
**Unknown:** anything on real pins; the Pico doing keys and the serial line at once (on its two cores); Wi-Fi (E4).
