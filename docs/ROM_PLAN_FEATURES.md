# Our own ROM: what each wanted feature needs (research, 2026-11-29; nothing changed, nothing run)

Marks: **[S]** read in `out/rom-disasm/movable/` (labels and stock addresses; `A_xxxx` is an unnamed one; EXROM marked `x:`).
**[M]** Technical Manual. **[P]** taken from a project doc, not re-checked. **[G]** guess; every size is one (bytes of Z80).
Disassembly comments are another person's; claims rest on the instructions. "Suite" is `tests/rom-compare.mjs`.

Owner's limits: BASIC stays as close to stock as possible; old software need not run; the ROM may grow.

**Suite, for all features.** It can show that stock behaviour is unchanged with no new hardware [P]. It cannot judge new
behaviour (that needs its own tests; deliberate differences go in `allow.mjs`, one case and field each). It builds the
machine from a HOME and an EXROM image [S `rig.mjs`], so a third ROM needs a rig change [G]. It ran 88.8% of HOME and
62.2% of EXROM instruction bytes [P]. Mostly not run: AROS paths (`AR_LN`, `AROS`), bank parts of `NEWDEV`, `OPCHAN`,
`CLCHAN`, `CHG_V`, bank services [P `coverage.txt`]. Speed never fails a case, so speed needs its own tests [P].

## 1. Native new commands
- **Change:** `KEWTBL` $1945 and records `PACAT PAFORM PAMOVE PAERA`; handlers `CAT FORMAT MOVE ERASE` $25C8-$2600.
  Parser `SYNTAX` $1A27, `CLASTBL` $1B64, `EXECUTE` $1AD8 [S].
- **Any arguments:** today these records are "class 10 (string), comma, class 5". With class 5 alone (`TEM5` $1B74) the
  routine parses everything itself, both on line entry and at run (`INTPTQ` $2889), using `TEM6` $1BE5, `TEM8` $1BDD,
  `TEM10` $1BEF, ending in `ENDQ`. `SOUND` $2128 already takes a list this way [S]. Hidden number copies come from the
  ROM's expression check on entry [P]. So the stub, bank chaining and "numbers only" loop all go.
- **New keywords:** no spare byte was found. `$A5-$FF` are tokens, `$7B-$7F` are partly keywords, `$80-$A4` are block
  and user graphics [S `PRTTOK`, `A_063B`, defs]. Choices: reuse the four (cheap); a two-byte token (touches entry,
  keys, `PUT_LN` $1795, `LIST`, `SYNTAX`); give up some graphics codes; or spell new words after one keyword.
- **Size:** reuse 100-200 plus each command; a two-byte token 300-600 [G]. **Needs:** 6. **Unknown:** every place that
  assumes one byte per token (find by a full read before choosing). Suite protects the parser and every word well.

## 2. PRINT, editor, reports, INPUT, scroll, LIST in new modes
- **Good news:** TV output funnels through channel K or S to `SENDTV` $0500; glyphs are drawn at `A_063B`/`A_06B4`,
  colour at `ATTBYT` $0710 [S]. Reports, editor, `INPUT` $222B and `LIST` $1545 print through this path.
- **Also change:** `CLS` $08EA, `K_CLS` $08A6, `CLLHS` $08A9, `CLS_B` $097F, scroll `SCRL1` $0939, line address `A_09D6`,
  attribute address `A_09C3`, `STTVC` $0914, `STTVCU` $05F3, `LDTVCU` $061A, `SET_AT` $05B2, `TVFUL` $0790 (also swaps
  attribute rows with $5AE0), cursor and `?` marker `PR_CUR` $162D / `FLASHA` $160D, `COPY` `K_DUMP` $0A02 [S].
- **Assumptions [S]:** $40/$58 and $5AC0/$5AE0 built in; thirds interleave; 32 columns, 24 lines (constants $18, $19,
  $20, $21; `AND $1F` at `A_05DA`; `TSLIST` $14E1 uses 704 characters). `DFCC`/`DFCCL` hold 16-bit screen addresses.
  The cursor is the FLASH bit. The lower screen takes its colour from `BORDCR`. Code that fills channel records writes
  `SENDTV` back: `A_08CF` (in every `CLS`) and `A_0597`/`A_059E` (every `INK`, `AT`, `TAB` operand). `IN_K` patches
  the first record at `CHANS`. A replacement screen driver in the record would not survive.
- **Design [G]:** a small "screen back-end" (draw glyph, clear rows, scroll, cursor, set colour, locate), chosen by
  mode, below `SENDTV`. Cursor and print position become row and column, not addresses. Keep 32 x 24 at first.
- **Paging traps:** the font ($3D00) is in slot 1, where a code bank sits today [S, P]. UDGs, a user `CHARS` or the
  string being printed may lie in the slot borrowed to reach video RAM [G]. Copy 8 bytes first, or draw by hardware.
- **Speed:** copying 256x192 takes 0.29 s at 256 colours, 0.15 s at 16, at 1x (calculated `LDIR`) [P `SCLD2.md`].
  One scroll by software costs about that. **Hardware scroll or copy and fill is needed** (or at least a start-line
  register) [G]. None is designed.
- **Size:** 1-2K [G]. **Needs:** 6, hardware choice. **Unknown:** 256-colour meaning of BRIGHT, FLASH, 8, 9, and OVER
  and INVERSE; test by writing the rules, then screen tests. Suite protects the stock back-end byte for byte.

## 3. Graphics
- **Change:** `PLOT` $2635, `PLOTBC` $263E, pixel address `SCRMBL` $2603, `GET_XY` $2660, `DRAW` $26DB, `DRAWLN` $2813,
  `CIRCLE` $2679, `POINT` `F_PNT` $2624, `ATTR` `F_ATTR` $28D7, `SCREEN$` `F_SCRN` $288E, colours `TV_COL` $23BB,
  `COLOUR` $23DE, `HIFLSH` $241D, `BORDER` command `A_243E` [S].
- **Assumptions [S]:** `GET_XY` returns two bytes plus signs; `SCRMBL` rejects y above 175 ($AF); `XCOORD`/`YCOORD` are
  one byte each; `DRAWLN` steps in bytes; `CIRCLE` stores bytes. `POINT` returns 0 or 1. `ATTR` reads the $58 area.
  `COLOUR` accepts 0-9 and packs ink and paper into 3 bits each of `ATTRT`/`ATTRP`. `SCREEN$` compares screen bytes with
  96 glyphs at `CHARS`+256, one bit a pixel.
- **256 colours needs:** a byte each for ink and paper in new variables, and a range check by mode [G]. `POINT` and
  `ATTR` need agreed meanings. `SCREEN$` must reduce a cell to one bit first. Larger modes need 16-bit coordinates
  through `GET_XY`, `DRAWLN`, `CIRCLE` and the arc code, and new `XCOORD` storage (`PEEK` of 23677 changes).
- **Size:** 256x192 about 600-1,200; 16-bit coordinates another 500-1,000 [G]. **Needs:** 2's back-end, colour state,
  6. **Unknown:** whether 256x192 line and circle shapes can stay pixel-identical (compare logical pixels with stock).
  Suite protects stock mode only.

## 4. Getting back to a readable screen
- **Where:** report path `LE3` $0055, main loop `A_0E28`-`A_0EC8` and the report printer after it; `BREAK` $2009;
  `NEW` $0D82; `INIT` $0D31; NMI at $0066 [S]. `ON ERR` trapped errors leave the loop before `A_0EC8` [S].
- **Facts:** `NEW` writes 0 to port $FF but nothing to ports $27/$2F, so an SCLD 2 mode and slot registers would
  survive it [S]. Hardware Reset gives mode 0 [P]. NMI jumps through `USRNMI` only when it is **zero** [S].
- **Best answer:** once feature 2 draws text in every mode, no switch is needed. Still needed: `NEW` restores mode,
  palette, slots and extra chips; a rule for unreadable colours (reports use a safe pair, or a "panic" key) [G].
- **Size:** 50-150 [G]. **Needs:** 2, or the owner's earlier switch-back choice [P `STATUS.md`]. Suite protects it.

## 5. Added memory
- **Assumptions [S]:** every BASIC pointer is 16 bits (`VARS PROG NXTLIN DATADD ELINE CHADD WORKSP STKBOT STKEND
  RAMTOP` and more). `INSERT` $12BB / `REMGSZ` $12CA move one flat block and fix pointers. `FIND_L` $16D6 walks lines
  in a row; `RECLEN` $1720 tells lines from variables by top bits. `FIND_N` $2C70, `LET` $2EBD, `DIM` $2FC0 use direct
  pointers. `CHK_SZ` $1FBB compares with `RAMTOP`. `PEEK`, `POKE`, `USR` take 0-65535. `GO_SUB` $1F99 uses the
  machine stack and fails within about 240 bytes below `MSTBOT` ($6200), so deep recursion is capped too.
- **Levels, in rising cost [G]:** (a) RAM disk through channels or `SAVE`: 500-1,200 and no BASIC internals.
  (b) More of the 64K free: the stock display file is freed only if the new video replaces it, and fixed variables at
  $5B00-$5CCB sit between it and `PROG`; gain and layout need a study. (c) Arrays in banks: a new reference form through
  `FIND_N`, slicing, `LET`, `DIM`, `SAVE DATA`: 1.5-3K. (d) Programs over 64K: touches the whole interpreter, 3K or
  more, high risk. Precedent: `AR_LN` $17EA runs cartridge BASIC by copying one line at a time into a RAM buffer [S].
- **Needs:** a slot-borrowing rule (slots 4-6 may hold BASIC data [P]), 8. **Unknown:** what size programs the owner
  wants; every place holding a pointer across a bank change (read the evaluator). `FREE` and `PEEK` results will show
  new layouts; suite protects (a) well, (c) and (d) only where small programs reach.

## 6. A larger ROM
- **Now:** 16K HOME has 36 spare bytes at $3CDC, apparently unused [P]. The built way is bank $F0 in slot 1 [P].
- **Interrupt:** `INTRPT` $0038 calls `UPD_K` $02E1 and `K_SCAN` $02B0, all in slot 0 [S]. Paging slot 1 looked safe
  for code run and for key reading [P]. Anything that pages slot 0 must repeat the restarts, $0038 and $0066, or keep
  interrupts off. With EXROM in chunk 0, `x:XRST38` goes to `x:INT` $10AE or its RAM copy by `VIDMOD` [S].
- **Slot 1 hides** much of the evaluator, graphics, calculator and font [S]. So a bank there cannot call or read them
  directly. Since we own the source, choose a layout instead of copying the stub trick [G]: slot 0 fixed (restarts,
  interrupt, far call, bank table); evaluator, calculator and font fixed too if possible; movable whole features
  (graphics, screen back-ends, drivers) in banks. Whether a good split fits 16K fixed is **unknown**: build a call graph.
- **Far call must handle [G]:** nesting, `RST 8` errors from a bank (`ERRSP` unwinds, so the report path restores the
  ROM bank), `ON ERR`, calculator literals, BREAK, an interrupt at any instruction, the caller's registers.
- **Cartridges and Timex paging:** slot registers sit above $F4/$FF paging [P], so a bank in slot 1 hides a DOCK or
  `LROS` chunk there and must give it back. EXROM and RAM services use $F4/$FF [S `x:X_BANK_ENABLE` $1299].
- **Tools:** `layout.mjs` fixes tables and positions that must move together [S]; the build asserts one-byte reaches.
- **Size:** far call and table 100-250 [G]. **Needs:** hardware map (owner may choose a wholly new one). Suite protects
  the rearrangement strongly (moved ROMs passed except `BREG`) [P]; unexecuted address uses remain a risk.

## 7. Timex's expansion banks
- **Where [S]:** `SELECT` `A_1265` (stream value high byte $80+ uses `SYSCON`, `CRCBN`), `SENDCH` `A_1205`, `CLCHAN`
  `A_13D8`, `SRCHSC` $1374, bank open code after `A_1486` (the jump before it skips it), same in `NEWDEV` after $24EC;
  `x:EXTINIT` $08E7, `x:BLDSCT` $09F4, `x:GET_NUMBER` $125E, `x:CALL_BANK` $13D0, `x:XFER_BYTES` $1522.
- **Blockers:** memory-mapped bank registers the lab does not model; known bugs (`CALL_BANK` fix: $6610 = 9) [M].
- **Size:** unknown; mostly hardware work. **Unknown:** the register protocol (read the Brzozowski series [P] and the
  RAM service source). Needs 6, 8. Suite gives almost no protection. Owner already put it later [P].

## 8. Channels and streams
- **Change:** `OPEN` $142A (only K, S, P kept on an open stream), `OPCHAN` $1465 (name must be one letter), `OPTAB`,
  `KLOOK`, `CSTRTA`, `CLOSE` $139F, `CLCHAN` $13BE, `SELECT` $1230, `SENDCH` $11ED, `CHINIT` $11AA, `SMINIT`, `NEW` [S].
- **Assumptions [S]:** record is 5 bytes (out, in, letter); 21 bytes copied to a fixed $6840 at `NEW`; `CHANS` moves
  if the second display file opens (`x:CHG_V` $0E8E inserts $12C0 there); handlers are 16-bit with no ROM bank.
  `CSTRTA` search result is not checked on close [S, P]. Screen code rewrites handler addresses (feature 2).
- **Design [G]:** driver table (name match, open, close, in, out, status, bank); a longer record with driver number and
  handle; `OPEN #n,"name"` keeps K, S, P. QL-style names [P]. End of file and `INKEY$#`/`INPUT#` rules.
- **Size:** 300-600, plus drivers [G]. **Needs:** 6. Suite protects K, S, P cases; add close and error cases first.

## 9. Storage
- **Where:** `SAVE LOAD VERIFY MERGE` go via `NEWDEV` $24D2 and `DOSAVE` to `x:SLVM` $01AB, which finds the command from
  a syntax table address; `x:SAVE` $0851, `x:LOAD` $05CC, tape `x:W_TAPE` $0068, `x:R_TAPE` $00FC; header buffer 17
  bytes, 10-letter names, 16-bit lengths [S]. `SAVE *` is accepted, then refused [S].
- **Design [G]:** keep stock tape syntax; split "what to save" from "where"; pick the device by name or `*` form; `CAT`,
  `ERASE`, `FORMAT`, `MOVE` act on it. **Clash:** these four are screen and video commands now [P]; decide first.
- **Hardware:** no storage registers exist [P `PI_HARDWARE.md`]. **Size:** hooks 500-1,000 plus a driver [G]; far more
  if the Z80 handles a disk format. **Needs:** 1, 6, 8, a host-side file service. Suite protects tape except BREAK in SAVE.

## 10. Network
- **ROM:** a channel driver only (feature 8), perhaps `LOAD`/`SAVE` by name (9). No registers, no design [P].
- **Hardware first [G]:** the host does protocols; the Z80 sees open, bytes, status; never blocks without BREAK.
- **Size:** 300-700 driver [G]. **Unknown:** whether programs may reach the network at all (owner [P]). Suite: none.

## 11. Second sound chip
- **Change:** `SOUND` $2128 sends registers 0-16 to ports $F5/$F6; the pre-report path `A_0EC8` writes register 7 =
  $FF on that chip only; `STICK` selects register 14 [S]. `NEW` must silence both [G].
- **Design [G]:** extra register numbers, or a chip number before a new separator; `TEM5` parsing allows either.
- **Size:** 50-150 [G]. **Needs:** ports or registers $80-$9F [P]. Note: after a report `STICK` reads 0 in our model
  [P, not checked]. Suite protects chip one's write order.

## 12. Faster CPU
- **CPU-timed [S]:** `BEEP` $0436 and loop `PARP` $03F3 (also key click and rasp); tape `x:W_TAPE`, `x:R_TAPE`, `x:LOAD`;
  delay at $09E7 (40,000 passes); direct printer waits by status port. Frame-counted: `PAUSE` $1FEB, key repeat, `FRAMES`.
- **Design [G]:** one helper pair "go to 1x / restore" around beeper and tape, restoring on errors and BREAK; or the
  hardware slows itself on port $FE use. Register $08 is built (step H).
- **Size:** 40-120 [G]. **Unknown:** other CPU-timed loops (run the suite at 8x and read every difference); key bounce
  and the long interrupt request above 1x (designed answer in `HARDWARE_CONTROL.md` [P]). Suite protects 1x only.

## 13. The 31-key keyboard
- **Today:** new keys press old combinations until bit 0 of `$24` is set [P], so **no ROM change is needed** to start.
- **Native:** `K_SCAN` $02B0 (40 positions, at most two keys, special cases for the shifts), `UPD_K` $02E1, `KSTATE`
  (8 bytes), key tables from $0227 (may move only together), decoder to $03F2, `IN_K` $0C0E, `EDIT_K` $0A82; `BREAK`
  $2009 reads the matrix itself [S]. Registers `$20-$25` are built (step Q1); the native scan code in ROM is **not built** [P].
- **Traps:** this runs in the interrupt: the handler must save and restore the chosen register `$27` [P], and the code
  must be reachable with any bank paged. **Size:** 200-400 [G]. **Unknown:** meaning of spare and function keys.
  Suite's real-key cases protect the stock keys.

## Shared foundations: design each once
1. **Source and build we own:** rearrangeable, labelled, with the suite as gate; third ROM image in the rig.
2. **ROM map and far call** (1-4, 8-10, 13), including errors, interrupt and cartridge rules.
3. **One owner of ports $27/$2F and slot borrowing:** saves selected register, slot and protection; safe in interrupts
   and error unwinding; never hides the stack, data in use or code. Used by 2, 3, 5, 9, 10, 13.
4. **New system variables.** $5CCC-$5EE9 (542 bytes) is reserved and unused by the stock OS [M]. Add a version byte.
   One list for: mode, wide colours, 16-bit coordinates, cursor, driver table, bank state.
5. **Screen back-end and colour model** (2, 3, 4), with the hardware draw, scroll and fill interface decided with it.
6. **Parser rules and keyword policy** (1, 9, 11).
7. **Channel and driver format** (5a, 8, 9, 10, and `SYSCON` later).
8. **One "restore the machine" routine** for `NEW`, errors, BREAK: video, slots, speed, sound.

## Suggested order, with reasons
1. Owner decisions below; then foundations 1-2, moving code only. The suite proves most here, while nothing else moves.
2. Foundations 3, 4, 8. Small, and everything after leans on them.
3. Native commands (1): drops the hack and gives every later feature its way in.
4. Screen back-end with only the stock screen behind it; suite must be unchanged. Settle video hardware helpers.
5. Text in 256x192 (2), then readable return (4), then graphics (3). Text first, so mistakes can be seen.
6. Channels (8), then RAM disk (5a), then storage (9), then network (10): each reuses the one before.
7. Sound, speed, keyboard (11-13) are nearly independent: any time after step 2.
8. Last: larger modes (16-bit coordinates), then banked arrays or programs (5c-d), then Timex banks (7).
Before steps 4-6, sketch 5d, larger modes and Timex far enough that records and variables leave room (bank bytes,
16-bit coordinates, driver numbers). This answers the owner's worry about early fixes blocking later ones.

## Decisions only the owner can make
1. ROM map: any new hardware map we like, or must it fit the 2068's chunks with DOCK and EXROM?
2. Must `PEEK`/`POKE` of system variables and `CHARS` keep working at stock addresses? (Font position too.)
3. Keywords: reuse the four only, two-byte tokens, or give up graphics codes? What do they mean once storage exists?
4. Video hardware may gain scroll, fill, copy or text drawing? Does it replace the stock screen or sit beside it?
5. 256 colours: how `INK n` maps; what BRIGHT, FLASH, 8, 9, `ATTR`, `POINT`, `SCREEN$` mean; larger modes: more text
   rows and columns or the same 32 x 24; new coordinate range or the old one scaled?
6. After an error or `NEW`: keep mode and palette, or force a safe picture?
7. More memory for what first: RAM disk, arrays, or programs?
8. May programs reach the network? Which folder may storage see?
9. Rights to Timex's code before anything is published (unsettled [P]).
