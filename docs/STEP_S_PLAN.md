# Step S: window input, network `INKEY$ #`, printing to a file

**Plan (2026-12-08). Owner: "yes to all four, build it". Facts and sizes: `STEP_S_STUDY.md`.** No new hardware, no new
word, no stock ROM change, no new door. Only cases that report J or wait today change.

## Decided (owner, 2026-12-08)
1. Typing happens inside the window; DELETE and ENTER are the editing; a bad number reports, no retype.
2. `INKEY$ #n` on a network stream gives "" when nothing has come.
3. Printing to a file is stock's `OPEN #3,"c:+log"` ... `CLOSE #3`.
4. The file holds 2068 codes.

## S1: printing to a file, network `INKEY$ #`
- `OPEN #3,` takes a file (`c:`, `m:`) while stream 3 is on the printer; `n:` too if it falls out of the same change.
  Other of streams 0-3, and stream 3 after `OPEN #3,"s"`, stay refused. `CLOSE #3` gives the printer back and the file
  is written, as for any stream. `LPRINT`, `LLIST`, `TAB`, `,` as stock sends them.
- `INKEY$ #n` on `n:` and `w:`: not from `INPUT` (FLAGX) and nothing there: "". `INPUT #n` and `MOVE` wait as before.

## S2: input in a window
- `INPUT #n` on a window: prompt and typing appear in the window with a cursor; DELETE erases on screen too; ENTER ends
  the line and moves to a new line; `LINE` works; `STOP` as stock. CAPS LOCK toggles, and no control, colour or cursor
  key code gets into the line.
- DELETE back across the window's wrap, and after the window has scrolled, erases correctly or is stated as a limit.
- `INKEY$ #n` on a window gives the last key pressed, without echo.
- The lower screen is cleared and left empty, as stock does for any `INPUT`.

Banks (free before the gate): F2 280 for the window, F4 1,790 and F0 1,206 / F3 176 for S1. Check again before building.

## Tests, each typed with real keys
Stock programs unchanged (`rom-compare`, `programs`); the J cases that stay J; modes 1-6, mode 0 has no windows;
two windows; a window while another file stream is open; BREAK during each wait; `NEW` and an error with `#3` open;
a program saved and `LLIST`ed to `c:` and `m:` and read back; `INKEY$ #` between two machines.
Docs: `COMMANDS.md`, manual. "Not tried on a Pi 400" until it is.

## FPGA, demo, speed
No new hardware, so no new FPGA note: the same bank code runs on the keyboard, windows, storage and network parts already
there. The Network demo may use `INKEY$ #` only if it gets better by it; no new demo (the Demos list is full). Speed: the
cost of one empty `INKEY$ #4` and of one `LPRINT` line to `m:`, in the tests.
