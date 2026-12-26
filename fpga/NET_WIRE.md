# The network through the helper board: the wire, and what ts_net must do (part E, steps E1 and E2)

**Built 2026-12-25, on a PC only.** No FPGA logic (`ts_net.v` is step E3), no firmware, no board, nothing on the air. Not tried on a Pi 400.
Built: the Z80 part (`fpga/store/net.inc`, only with `-DNET`: `STORAGE.BIN` is unchanged), models of the hardware and the helper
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

## 3. What ts_net must do (E3; modelled by `net-hw.mjs`)
The program's side, `$D0-$DF` through `OUT ($27)` and port `$2F`. It uses state memory handles 4-7 and block RAM pointers `$440-$6FF`.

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
- The first access after a reset or `NEW` is a visit, as for `$Cx` (causes `C_COLD`, `C_FRESH` on `$D1`). Reset and `NEW` clear the state, the chosen handle and the staged count.
- A report (the error entry `$0055`, watched already) brings a visit.
- A visit comes before the next instruction, as storage's do.
- The storage program's ports are in `fpga/store/ports.inc` (`$E3-$F7`): the serial line, the causes, a handle select, count, state and pointer
  of its own, so the storage driver's are never touched. The frame count (`$DF`) must go on counting during a visit.
- Estimate (E, not built): the 200-350 cells and 1 block RAM of `REMAINING_PLAN.md` part E are not re-checked against this list.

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
- The first read of `$D1` after a reset shows the value from before the helper was greeted (ON may read 0): the visit comes after the read.
  The ROM's words write `$D4` first, so they do not see it.
- A report before the helper has ever answered is ignored (no line can be half written then).

- `ts_net.v`, the second register page, the report pulse; `STORAGE.BIN` built with `-DNET`; pretend answers in the present Pico's firmware.
- Longest visit: one exchange is under 2 ms of line time (C); with no helper one visit waits a second (bench: 28,180,000 T at 8x). Not measured on hardware.
- `NET/WIFI.TXT` on the card is read by nothing yet.
- The firmware must call `public_ipv4` (and an IPv6 rule, not written) on what a name resolves to, and keep the link's rules of `NETWORK.md`
  (private addresses only, port 20680, the rate limits): none of those are in the plain C++.
