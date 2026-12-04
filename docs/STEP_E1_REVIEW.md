# Step E1 review: the storage part (commit 0199180)

Reviewed by Opus, 2026-12-04, at gate G1. Read: `core/storage-part.js`, the `core/config.js` change, `tests/storage-hw.mjs`,
`tests/storage-speed.mjs/.asm`, `demos/storage-hw.asm`, `docs/STORAGE.md`, the plan (`STEP_E_PLAN.md` 1-3, 6, 7, 9),
`core/pi-part.js`, `core/hwregs.js`. Marks: **V** = run here (a scratch script or a mutation of a scratch copy of the part), **I** =
read in the code or inferred. Both test files pass as committed (V: 112 checks; 4 checks, 75 / 74 / 74 / 1,969 frames, as the docs say).

**Verdict: not ready to build E3-E5 on. Two HIGH bugs in the write and failure paths make a program hang or lose data
without an error. The read path, EOF at piece boundaries, append, 32-bit sizes, the XOR register and reset are right. The fixes are small.
The interface still fits an FPGA helper behind a mailbox.**

## HIGH

**1. FLUSH on an empty buffer stops every later write (V).** `core/storage-part.js:150` sets `flushQueued = true`. `begin()` at `:154`
skips when `curLen === 0` and never clears it. Then `:174` never queues the next automatic flush. After 256 more bytes, AVAIL is 0,
BUSY 0, ERROR 0, EOF 0, for ever. The test program's own loop (`put`) spins.
Reproduced three ways: FLUSH just after OPEN_WRITE; **256 bytes then FLUSH** (the automatic flush has already taken the buffer);
the same with `busy: 0`. Also any file whose size is a multiple of 256 that a driver FLUSHes (E5 `PRINT #`, E3 `*save`).
*Why it matters:* E3-E5 drivers will FLUSH. The machine hangs with no error and no BREAK path except ABORT.
*Fix:* in `begin()`, set `h.flushQueued = false` on every path (skip included). Better: in `putByte`, queue the flush whenever
`curLen === PIECE` and no flush job for this handle is waiting to start. Add tests: FLUSH on empty, then 600 bytes; 256 + FLUSH + 600.

**2. A failed handle hangs the copy loop, and CLOSE reports success for lost data (V).** After a failed refill or flush
(`:114`, `:131`), or after ABORT (`:283`), the handle shows AVAIL 0, BUSY 0, EOF 0 (`:79`, `:74`). The documented loop
("wait for BUSY 0, take AVAIL, if AVAIL 0 and EOF then end") never ends. The demo's `recvblock`/`sendblock`
(`demos/storage-hw.asm:223-284`) loop for ever too; SPACE is checked only while BUSY.
A failed **write** handle still takes bytes into its buffer (`:171-174`); the flush is then skipped (`:154`) and the bytes vanish.
Then CLOSE clears ERROR (`:295`) and ends with no error (V: 266 bytes written, ABORT, 246 more, CLOSE gives 0, file length 0).
Also, ERROR is one flag for the whole part. A background failure on handle 1 is wiped by any command on handle 0 (V: INFO on
handle 0, then handle 1 shows no error and AVAIL 256, and takes bytes that are lost).
The test at `tests/storage-hw.mjs:175` passes either way (`=== 0 || err === noMedia`), so it cannot catch this.
*Why it matters:* a card pulled mid-save, a full disk or BREAK leads to a hang or a file that is silently short.
*Fix (keeps the registers):* keep the failure per handle. While a handle has failed: reading or writing `$C7` gives error 6
(or the stored code); status shows ERROR for that handle whenever it is chosen, even after another command; CLOSE of a failed
handle closes it but ends with that error. Say in `STORAGE.md` that a copy loop must check ERROR as well as BUSY and EOF. Give the demo's
loops an exit on ERROR, and a SPACE check when AVAIL is 0 and not BUSY.

## MEDIUM

**3. The tests do not prove the two-buffer overlap, early EOF or ABORT (V, mutations of a scratch copy).** 17 mutations were tried.
11 were caught: the read XOR, a single write buffer, CLOSE without a flush, the piece time, the ignored command, reset, stream errors,
DIR "more", 32-bit sizes, the 5th handle and the name-in-use rule. These pass all 112 checks:
- refill only when the buffer is empty (no overlap, one buffer reading): passes. Nothing times a whole multi-piece read. The speed test has
  no limit ("fails only if the program does not finish").
- EOF shown while the second buffer still holds data (`:74` without `!h.nextReady`): passes. No check reads EOF at sizes 256 or 512 while
  AVAIL > 0.
- ABORT that keeps the queue (`:286`): passes. No test checks that the dropped open or refill never completes later.
- XOR not cleared at OPEN (`:215`): passes, because every XOR test clears `$CC` first.
- (The append and "queued fill" mutations do nothing: the host keeps the append position and `fillQueued` implies
  `hostPos < size`. Not a test gap.)
Also weak: `:161` checks `s.get(ST.handle) === 0`, always true; `:238` checks only OPEN bits; `:356-359` cannot fail, because the part never
sees `$27`.
*Fix:* a test that reads 8 pieces with the invented times and checks the total is about `open + piece + 8 x drain`, not `+ 8 x piece`;
EOF checked at 255, 256, 257, 512 while AVAIL > 0 (my scratch loop read sizes 0-768 right, V); after ABORT, move time far and check the handle
stayed closed and the host has no open file; XOR read right after OPEN without a clear; make `:175` strict.

**4. "Asked again on register access" only: a slow host does no work while the program does not touch the part (I).** Background
jobs start only inside `settle()` (`:91`), which runs on a register access. `enqueue()` (`:86`) does not call the host. For the memory
host this does not matter: the time is worked out from `clockAt`. For E2's IndexedDB or bridge host, the flush queued by the last `OTIR` byte
is not sent until the program next reads a register. The overlap is lost for exactly the hosts that need it. The plan says "register
access **or timer tick**" (section 2); the code and `STORAGE.md:56` say register access only.
*Fix before E2:* give the part a `tick(now)` that the machine calls once a frame (or call `settle` from `enqueue`), and say which in
`STORAGE.md`. A program that never polls then still gets its refills and flushes.

**5. The plan and STATUS say "one change from the plan"; there are seven (I).** `STATUS.md:4` and `MACHINE_PLAN.md:409` list only
error 10. `STEP_E_PLAN.md` was not touched. `STORAGE.md` does describe all seven. Go to the owner as a short list:
- error 10 "wrong state" (sound; the plan's rules need it);
- error 7 also for a handle above 3 (sound; with chosen handles "too many open" cannot otherwise happen; say so);
- BUSY also means "the chosen handle has no data or room" (sound and good for a simple loop; a command is still accepted then, see 6);
- ERROR stays until the next command (sound for commands; wrong for stream failures, see 2);
- DIR leaves the handle open as a listing until CLOSE (sound; it costs a handle, so a program with 4 files open cannot list; say so);
- host calls take `now`, optional `reset()`/`abort()` (sound, simulator only);
- invented busy times for close, erase and info (sound, marked invented).
*Fix:* an "E1 as built" note in `STEP_E_PLAN.md` section 2 and 11, and the STATUS/MACHINE_PLAN lines say "seven changes, see `STORAGE.md`".

**6. "A command written while BUSY is ignored" is not what the code does (V).** Only a running command blocks a new one (`:294`).
When BUSY means "the chosen handle is waiting for data", a command is taken (V: INFO while a refill waits works). This is the better
behaviour, but `STORAGE.md:31` and the `$C2` row say otherwise. Also an ignored command sets error 10 on top of the running
one. If that one then succeeds, the program's `command` routine sees ERROR and code 10 for an OPEN that worked (V).
*Fix:* say "ignored while a command is running". Do not set ERROR for an ignored write. Or keep it and say the program must not do it.

**7. The FPGA note does not say the mailbox is not designed (I).** `STORAGE.md:78` lists the helper, firmware and cards.
It does not list the mailbox handshake, who owns which buffer when, or what is logic and what is helper firmware. In logic: BUSY, AVAIL,
EOF, the XOR, name collection, error 10. In the helper: the state checks (`nameInUse`, `:192`) and DIR formatting. Nothing in the part needs JS speed:
BUSY, AVAIL and EOF are simple functions of per-handle counters and flags a register block can hold (I).
Two places where the model is not the hardware:
- A flush copies the buffer (`:156` `slice`) instead of swapping `cur`. Hardware copying the code literally would let the Z80
  overwrite the buffer the helper is reading.
- A refill lands whole and at once (`:134`); a helper fills block RAM over time, so "ready" must be a flag it sets at the end.
*Fix:* add these to the "not designed" list. Swap `cur` on a flush, as the header comment at `:148` already says.

## LOW

**8. OPEN_READ whose first read fails leaves the handle open (V).** Error 6 is shown, but the OPEN bit is set and the host file stays open.
A program that sees the error and opens again gets error 10. *Fix:* on a failed first fill, close the file and reset the handle.

**9. A second name is ignored while an unused one is waiting (V).** `:167`: write "A", run INFO, write "B", OPEN_READ: it opens A.
*Fix:* a zero-ended name is replaced by the next name byte written after a command, or say "a name stays until a command that takes it".

**10. ABORT and reset leave work in a real host (I).** `abort()` (`:279`) calls `host.close` only for an open whose answer has
arrived. An open still PENDING may finish inside the host later. `reset()` relies on `host.reset()`, which is optional. Fine for the
memory host; E2's hosts must make `abort()` and `reset()` required. Note it in `STORAGE.md`.

**11. Speed and doc numbers (V/I).** The numbers agree with the code (V: 75 frames, 1.25 s; 74; 1,969). Small points:
- `STORAGE.md:92` says "one frame is 1/60 s"; the test divides by 60.1145.
- The plan's "about 1.5 s expected" (`STEP_E_PLAN.md:39`, `:298`) assumed no overlap. Say why it came out at 1.25 s: the 1,500 T
  refill is hidden behind the 5,376 T `INIR`.
- Only reading is measured. Add a 192K write row (`OTIR`) if cheap.
- "Not tried on a Pi 400" and "invented hardware" are in `STORAGE.md`, `ACCURACY.md` and the part's header. Good.

**12. Named constants (I).** The asm uses bare numbers for status bits and commands: `demos/storage-hw.asm:45` (`bit 3`), `:188`
(`and 2`); `tests/storage-speed.asm:30` (`ld a,1`), `:55` (`bit 2`), `:80` (`ld a,4`). The test also uses `reg(4)` and `& 1`. *Fix:*
`ST_BUSY`, `ST_ERROR`, `ST_EOF`, `ST_MEDIA`, `C_OPENR`, `C_CLOSE` in a shared `storage.inc`. E3's bank code needs it anyway.
No DOM in core (V): `storage-part.js` imports only `clock.js`.

## 13. The demo text is hard to read (I)
The stripes fill every row (`demos/storage-hw.asm:287-317`). Every text line sits on a coloured band: bright white on blue, red or
magenta paper, between rows of high-contrast diagonals (`$4040` is a red row, `$5020` blue, `$5040` red). Clearing the pixels of a
text row is not enough; the eye still sees a busy band.
*Fix (the screen is still a full 6,912-byte test):* draw the stripes only in character rows 4-15. Leave rows 0-3 and 16-23 with no
pixels and attribute `$38` (black ink on white paper, as `cls` does). Then the title, "SAVING...", the result and the error line sit on
plain paper. The comparison still covers the whole screen, since the text is part of what is saved and read back. Optionally put a
one-row gap of plain paper between the picture and the text.

## What is right (V unless marked)
- EOF and data at file sizes 0, 1, 255, 256, 257, 511, 512, 513, 768 read back exactly; writes of 0-513 bytes and append 300 + 500 are exact.
- The write flush at 256 and at CLOSE, the double buffer on writing (room returns while the first piece is in flight).
- 32-bit sizes in OPEN and DIR, and 300K both ways. The XOR across refills.
- The 5th handle gives error 7. Reset or `NEW` drops a stuck BUSY and closes handles. ABORT frees a host that never answers.
- The `config.js` change: `storage: null` leaves the part out; it comes with the command ROM (decision 13); the start-up door resets it.
- Like `pi-part.js`: `{name, bit, registers, read, write, reset}`, no DOM, the host behind it; the Z80 never waits inside an access.
