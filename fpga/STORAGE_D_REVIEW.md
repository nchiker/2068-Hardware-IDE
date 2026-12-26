# Several writers and storage step D: end review of the code (Opus, 2026-12-25)

Reviewed: branch `store-wt` at `4c598e0` against `main`: several files open for writing (`ea7b5c7`), and the storage program loaded from the card (`cc5cde1`, `4c598e0`).

**Verdict: the code is sound. No path was found that damages the card, loses a finished file, hangs the menu or starts a half-loaded storage program, and Classic at 1x is still stock. Four small things come before merging (1 to 4). None of them needs a new FPGA build.**

Marks: **shown** = run for this review; **read** = from the source only. Nothing was run on the board. Not tried on a Pi 400.

## The menu question

| Word in NEEDS.TXT | Accept now? | Why |
|---|---|---|
| AY2 | **Yes** | `ts_ay2` is always in the build and `$04` bit 2 already reads 1. Only the menu's byte (`FIT0_V` bit 2) says no. |
| KEYS2 | **Yes** | The same, bit 3. The keys come from the USB keyboard. |
| SCLD2 | **Not true yet** | Modes 1 to 4 and sprites are there; the parts below are not. |

**What LeapNext uses of SCLD 2 that is missing (read, from its source):**
- **Picture modes 5 and 6.** They are LeapNext words (`MODE 5`, `MODE 6`). The display treats both as "stock", so LeapNext's picture vanishes.
- **DMA to video memory.** Used by `MEMCOPY` with banks 256 to 319. `ts_dma` answers error 1, and LeapNext reports error 15.
- **`$84`:** `HIT` always answers 0 (row 21).
- **R4 is not needed by LeapNext:** it turns the watch off (`$45` = 0) and uses no video ROM or screen doors.

So set the SCLD2 bit with modes 5 and 6 and DMA to video, not with R4 as `SCLD2_REST_PLAN.md` says now. LeapNext's start and editor need only mode 4, and it has run on the board when loaded over USB. Finding 3 lets it start from the card until then.

## Before merging

### 1. `fpga-rom map` fails on this branch (shown)
- **Where:** `fpga/sim/boot/map-build.mjs` (file list); `tests/fpga-rom.mjs` line 270.
- **Failure, two causes.** The bench does not build: `ts_visit.v` and `ts_store.v` are not in its list ("Cannot find file containing module: 'ts_storage'"). `main` has the same list and the same top file, so it should fail there too since the storage merge (read, not run). With the list corrected, the test still fails: it wants `$C5` to read `51`, and this branch's bench has `D1`.
- **It is the test, not the machine.** With both corrected in a scratch copy it passes, and all three planted faults are found.
- **Fix:** add the two files; expect `ff00d10000ff`.

### 2. The USB loader still takes 248 banks (read)
- **Where:** `tools/fpga-load.mjs` line 18, `MAXLEN[3]` = `0x1F0000`; line 58 cuts the number to 244.
- **Failure:** a banks file of 245 to 248 banks is accepted and sent into pages 252 to 255, the storage program's place. The set then starts with 244 banks and no message. LeapNext has 7 banks, so nothing hits this today. Row 25 says the limit is 244.
- **Fix:** `0x1E8000` (244 x 8,192), so the file is refused.

### 3. LeapNext cannot start from the card (shown)
- **Where:** `tools/fpga-card.mjs` line 28 writes `COMMANDS 512K SCLD2 DMA AY2 KEYS2 SPEED STORAGE`.
- **Failure:** with the board's byte (`$D1`) the menu says "THIS MACHINE LACKS SCLD2 AY2". With the AY2 and KEYS2 bits set it still says "LACKS SCLD2".
- **Two of the words are not needs.** LeapNext's session says AY2 and KEYS2 are optional.
- **Fix now, one line, no build:** take out AY2 and KEYS2, and also SCLD2 until its bit is set, with a comment saying why and when it goes back. Shown: LeapNext's set then starts with 7 banks and storage on. Tell LeapNext (row 25), with the missing parts listed above.
- **The other way:** set the SCLD2 bit now and name the gaps in the row. I advise against it: every later set would be told that modes 5 and 6 are there.

### 4. The text about a bad STORAGE.BIN is not true for a read error (shown)
- **Where:** `docs/LEAPNEXT_CHANGES.md` row 25 ("missing or wrong: ... the set starts"); `fpga/boot/boot.asm` `LOADST`, which leaves through `E3`.
- **Failure:** STORAGE.BIN with a broken cluster chain gives "CARD READ ERROR. PRESS A KEY", and no set with command banks starts from that card. It is not a hang: a key returns to the menu, and sets without banks start. A wrong size, header or sum, or a chain that ends early, does start the set without `c:`, as the text says.
- **Fix now:** correct the text. **With the next build:** a bad chain in this one file should count as "missing", so the set starts. The boot ROM has 593 bytes free.

## With the next release build

### 5. The menu's byte contradicts the machine (read)
`fpga/boards/tangnano20k/ts_top.v` line 109: base `8'hC0` to `8'hCC` (AY2 and KEYS2). Change the bench's copy too (`board_machine_top.v` line 68), and the `fit1` value in `tests/fpga-rom.mjs` line 577. These are hand copies that nothing compares; let one test read `FIT0_V` from `ts_top.v`.

### 6. A set that asks for STORAGE starts without it and says nothing (read)
Bit 7 is 1 "with or without" the file. With STORAGE.BIN missing, a set whose NEEDS.TXT says STORAGE starts and `c:` is absent, with no reason given. Fix: one message line before the hand-over, or a refusal for such a set.

**Done 2026-12-25:** 1, 2, 3 and the text half of 4 (no Gowin build). **Still to do with the next release build:** `FIT0_V` bits 2 and 3 (finding 5: `ts_top.v`, `board_machine_top.v`, `fit1` in `tests/fpga-rom.mjs`), a message or refusal for a set that asks STORAGE without the file (finding 6), and in `fpga/boot/boot.asm` a bad chain in STORAGE.BIN counted as "missing" (finding 4). `SCLD2` goes back into LeapNext's NEEDS.TXT (`tools/fpga-card.mjs`) with its bit. Finding 5 is done (2026-12-25, `tests/fpga-menu.mjs`), and so is the word in LeapNext's NEEDS.TXT.

## Tests

7. **The 248 to 244 change in the RTL is not really tested** (read). `tests/fpga-rom.mjs load` refuses 249 banks, so it would pass with the old 248 in `ts_romctl`. No test reaches `cmd_eff >= 244` in `ts_gw.v`. Fix: 245 refused and 244 accepted in `load` (line 396); one read of bank 244 in `fpga-gw`.
8. **No test boots the RTL from a card with STORAGE.BIN** (read). `rel` uses a card without it, and `fpga-store-load` puts the program in by a bench door. I ran it once from a scratch copy and it is right (below). Fix: put STORAGE.BIN on card C2, so `rel` covers it, and compare `$1F8000`.
9. **The storage tests start from zeroed work RAM** (read). On the board it holds anything. My random check started from random and stale bytes and passed. Fix: fill it with random bytes in `tests/fpga-store-write.mjs`.

## Low

10. `HDR_VERSION` is still 1, and nothing ties STORAGE.BIN to the ports of the bitstream. Raise it whenever `ports.inc` changes.
11. Old "248" texts: `ts_gateway.v` line 39, `f-storage-s2.md` line 19, the F7 and F8 briefs.

## What was run

| Check | Result |
|---|---|
| `fpga-rom load` (RTL: `ts_keys`, `ts_romctl`) | passes |
| `fpga-rom map` | **fails** (finding 1); a corrected scratch copy passes |
| `fpga-rom rel` (RTL, the real boot program, a card without STORAGE.BIN) | passes; 5 frames equal stock |
| The same bench from a scratch copy, card made by `tools/fpga-card.mjs` with STORAGE.BIN, Classic + * | STORAGE.BIN byte for byte at `$1F8000`, `commands.bin` at `$10000`, storage bit 1, 5 banks, 122 SD blocks; 5 frames equal stock |
| `fpga-gw regs` (the changed `ts_gw.v`) | passes; no banks equals stock; LeapNext's 7 banks match; the planted faults are found |
| Menu and bad-file cases on the JS boot bench (scratch) | findings 3 and 4 |
| Random check of four handles on the JS storage bench (scratch) | passes: 12 seeds, about 15,700 operations, 115 `NEW` in the middle of a command, FAT16 and FAT32 |

**About the random check:** open, append, read, flush, close, discard and erase in random order, starting from random work RAM. The files were compared and `fsck.fat` run after every round. Its first version failed on one `fsck.fat` line: after a `NEW` in the middle of a command, a file can own more clusters than its size needs. That loses space, not data, and is what the write order allows, so I accept it only after such a `NEW`. The three seeds without `NEW` had to be fully clean, and were.

**Not run:** `map2`, `map3`, the other gateway parts, `fpga-store-load`, any Gowin build, the board.

## Looked at and found right (read, unless a line above shows it)
- **Loading:** size, header, version, length and sum are checked. The storage bit is cleared at every start and set only after the sum matches. A set without banks loads nothing.
- **Stale memory:** the hand-over's reset gives the storage program a cold start.
- **Classic at 1x:** with no command banks the gateway is off, so there is no register and no visit.
- **244 banks:** the menu, `ts_gw`, `ts_romctl` and the card tool agree (not the USB loader: finding 2). Classic + * has 5 banks; LeapNext has 7 and plans 8 at most.
- **Four writers:** one job runs at a time, FAT changes are written at once, a name cannot be open twice for writing, a pulled card fails every handle, and `DISCARD` frees only its own clusters.
- **The new write tests can fail:** they compare contents and run `fsck.fat`, also after a power cut at every write.
- **Unrelated changes:** none.

## Must be fixed before merging
1. `fpga-rom map`: two files in the bench's list and the expected byte.
2. `tools/fpga-load.mjs`: 244 banks at most.
3. `tools/fpga-card.mjs`: LeapNext's NEEDS.TXT, so that it starts from the menu; tell LeapNext.
4. Row 25: what a read error in STORAGE.BIN does.

Then run `fpga-rom map` and the card test once. Findings 5 and 6, and the code half of 4, go into the next release build. Findings 7 to 9 can follow.
