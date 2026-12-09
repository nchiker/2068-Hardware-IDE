# Step S study: window input, `INKEY$ #` on the network, printing to a file (2026-12-08)

Nothing is built. **[E]** verified by experiment in the simulator (Node; trial builds were made from a copy of the ROM
sources in a scratch folder). **[C]** read from code or the Technical Manual listing. **[U]** unknown.

## Answer in short
| Item | Can it be done? | Worth it? | Size |
|---|---|---|---|
| A. `INPUT #n` typed inside a window | Yes; trial worked in modes 2 and 5 | Yes, if windows are to feel like windows | small to medium |
| A. `INKEY$ #n` on a window | Yes; trial worked in mode 2 | Little: plain `INKEY$` already does the job | comes with the above |
| `INKEY$ #4` on `n:` that does not wait | Yes; trial worked | Yes: cheap, and a game over the link needs it | very small |
| B. `LPRINT`/`LLIST` into a file | Yes; trial worked | Yes: cheap, and old programs need no editing | very small |

No new hardware, no stock ROM change, no new hardware door: only our command banks change, and only where the answer
today is J or a wait.

## 1. What stock does
- **`INPUT`** selects stream 1 (K), clears the lower lines, then reads its items. `#n` is an item that changes the
  stream. It clears the lower lines again at the end. So the clearing happens for any `#n`; the channel is not forced
  to K [C]. The clearing seen on a stock machine with `INPUT #1` [E].
- The line editor takes characters from the current channel's input routine until ENTER, and keeps the line itself.
  It echoes only for channel K [C]. This is why our channels can supply a line.
- A channel's input routine answers: a character, "none yet" (`INPUT` asks again), or "end" (8 End of file) [C].
- **`INKEY$ #n` is accepted by the 2068.** It selects the stream, asks once, and gives "" if there is no character [C].
  `INKEY$ #0` gives 0 OK; `#2`, `#3` and `INPUT #2` give J [E].
- **`LPRINT` and `LLIST`** are `PRINT` and `LIST` on stream 3, nothing more is hard-wired. `LPRINT #4` and `LLIST #4`
  go to stream 4 [C][E].
- `OPEN #3,"s"` sends `LPRINT` to the screen; `CLOSE #3` puts stream 3 back on the printer (streams 0-3 are restored,
  not closed) [E].

## 2. Our channels today
A channel of ours is a record in stock's channel area with a driver for out, in and close (`channels.inc`) [C].
- **Window:** the driver refuses "in" on purpose ("window input is not built"): J for `INPUT #4` and `INKEY$ #4` [C][E].
- **File:** "in" gives the next byte, so `INPUT #` and `INKEY$ #` already work on a file open for reading [E].
- **Network:** `INKEY$ #4` does **not** report J. It **waits** until a byte arrives (BREAK stops it), because the
  driver loops until there is one [C][E]. For a web file the whole file is already there [C].
- **`OPEN #3,"c:log"` is J**, also after `CLOSE #3` [E]. Stream 3 is never empty, and both our `OPEN` code and the
  channel code refuse a stream that is on K, S or P [C].

## 3A. Input in a window
**Type:** `INPUT #4;"Name? ";a$` (also numbers and `LINE` [U for `LINE`]).
**Screen:** the prompt and the typing appear in the window; the lower lines are cleared and stay empty.
**How:** the window driver answers "in" with the last key pressed (the stock keyboard flag and key byte), printing it
in the window; "none yet" otherwise. The stock editor does the line, DELETE and `STOP`. `INKEY$` is told from `INPUT`
by the system variable FLAGX, so it does not echo.

Trial (54 bytes): "bob" and a number came back right in modes 2 and 5; `STOP` gave H; `INKEY$ #4` gave the key [E].
Still to write (the trial lacks them): erasing on DELETE (it removed the letter from the line but not from the window),
a cursor, new line at ENTER, CAPS LOCK (the key's code would go into the line [C]), colour and cursor keys.
- **Limits:** a bad number stops with a report (2 or C) instead of letting you retype, since stock allows retyping only
  on channel K [E: report 2]. Editing is DELETE only. A long line that scrolls the window while DELETE goes back over
  it [U]. A window while drawing and shown pictures differ: typing is not seen, as for `INPUT` today [C].
- **Bytes:** about 120-180 in all (estimate). Bank F2 has 280 free before the gate.
- **Work:** one builder part, with typed tests; `tests/windows.mjs` now expects J and must change.
- **Today without it** [E ran, 0 OK]: `10 PRINT #4;"Name? ";: INPUT a$: PRINT #4;a$` (typing is on the bottom lines,
  then shown in the window). For single keys, plain `INKEY$`.
- `INKEY$ #4` on a window differs from `INKEY$` only in reading the last key pressed, as `INKEY$ #0` does: a short tap
  is not missed, but a held key is not seen continuously [C].

## 3B. `INKEY$ #4` on the network
**Type:** `10 LET k$=INKEY$ #4: IF k$="" THEN GO TO 10` (do other work in the loop).
**How:** when the call is not from `INPUT` (FLAGX again), ask the part for what has come and answer "none yet" if
nothing has. About 15 bytes in bank F4 (1,790 free before the gate). `MOVE` from a stream already retries on "none yet" [C].
- Trial: "" with nothing sent; then H, then I (code 73), then ENTER (13), one per call [E].
- A line arrives whole (`NETWORK.md`), so after the first character the rest are there [C]. A program can take one
  character this way and the rest with `INPUT #4;LINE a$` [U: not tried].
- An end mark read this way gives "" and is used up: the program cannot tell it from "nothing yet" [C].
- **Risk:** a program that relies on `INKEY$ #4` waiting changes behaviour. No demo uses it [C].
- **Today without it** [E]: ask the part by its registers, for the first network stream opened (handle 0):
  `OUT 39,212: OUT 47,0: OUT 39,210: OUT 47,5: OUT 39,213: LET n=IN 47` gives 0 with nothing there, 3 after "HI" was
  sent, and `INPUT #4;LINE a$` then gets it without waiting. It works but is too obscure to teach.

## 3C. Printing to a file
**Type:** `OPEN #3,"c:+log"`, then `LPRINT` and `LLIST` as always, then `CLOSE #3` (back to the printer). `m:` too.
**Screen:** only `0 OK`. `MOVE "c:log" TO #2` shows what was printed.
**How:** let `OPEN #` take stream 3 while it is still on the printer. Trial: about 23 bytes (bank F0 9, with 1,206 free;
bank F3 14, with 176 free before the gate). `LPRINT` with `TAB` and `LLIST` went into the file, another file stayed
open beside it, and `CLOSE #3` restored the printer [E]. `m:` with this [U: same code path].
- Stream 3 after `OPEN #3,"s"` stays refused, as the trial was written [E].
- **A file that exists opens for reading**, so a second `OPEN #3,"c:log"` makes `LPRINT` report J. Use `"c:+log"` [C].
- **Close it.** `NEW` with an open file left it with 0 bytes (true of every file stream today) [E].
- It takes one of the three file streams [C].
- **The file is not a PC text file:** `LLIST` stores keywords as one-byte codes, `TAB` as three bytes, ENTER as 13 [E].
  The 2068 shows it correctly. Plain text for a PC would need the keywords spelled out: not designed, not recommended.
- Printing to another machine (`OPEN #3,"n:2"`) needs the same change in bank F4; not tried [U].
- **Today without it** [E]: edit the program: `PRINT #4`, `LIST #4`, `LPRINT #4;` or `LLIST #4` into a file on stream 4.
  Or without editing: open `#4`, then `POKE 23580,PEEK 23582: POKE 23581,PEEK 23583`, and afterwards
  `POKE 23580,16: POKE 23581,0` before `CLOSE #4`.

## Free bytes now (before the gate / above it) [E, from the build]
| Bank | F0 | F1 | F2 | F3 | F4 |
|---|---|---|---|---|---|
| before | 1206 | 367 | 280 | 176 | 1790 |
| above | 1235 | 3139 | 2476 | 1336 | 3139 |

## Pi 400 and FPGA
Browser, Pi 400 and FPGA run the same bank code. Behind it are things already there: the keyboard and stock's
interrupt, the video chip's windows, the storage part and the network part. Nothing new in the FPGA, no outside parts,
no timing needs beyond today's. Not tried on a Pi 400; the FPGA parts behind these are not designed or measured.

## Risks common to all three
- Stock programs: a machine without our commands is untouched; with them, only cases that are J or a wait today change.
- Machine code that calls stock's input routine on a network stream would now get "none yet" [C].
- Trials were not run against the test suite, `programs` or `rom-compare` [U].

## Questions for the owner
1. **Typing inside a window?** Recommend **yes**: prompt and typing in the window, DELETE and ENTER only, no retype
   after a bad number. `INKEY$ #n` on a window comes with it.
2. **Should `INKEY$ #4` on the network stop waiting** and give "" when nothing is there? Recommend **yes**.
3. **Words for printing to a file:** stock's own `OPEN #3,"c:+log"` ... `CLOSE #3`, no new word? Recommend **yes**, with
   the same file rules as every other stream (`+` appends).
4. **Is a file in 2068 codes enough** (no plain text for a PC)? Recommend **yes** for now.

Suggested order: printing and the network `INKEY$` together (an afternoon-sized part), then window input.
