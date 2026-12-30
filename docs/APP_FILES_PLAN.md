# App files: one compiled program per file on the SD card (plan rev 3, 2026-12-30; step 1, the trial, done in the simulator and reviewed)

**Aim (owner):** an IDE for the new languages (LeapNext, LeapNext-C, later ones) makes a file. It goes on the FPGA
board's SD card, is picked from a menu and runs at once: **already compiled**, no editor, it runs only that program.
Preferably no FPGA change. A minor LeapNext change is allowed.

Reviewed by Opus on 2026-12-29 (source and documents read, nothing run). Its findings are built into this revision.
Opus reviewed the trial on 2026-12-30: the approach holds and nothing needs an FPGA change. Its findings are fixed in the
trial or listed under step 2.

Rev 1 (compile when picked) and the idea of a whole-machine snapshot are both dropped.

## 1. The design

**The runtime saves and loads its own compiled program.**

1. The IDE compiles in the simulator with the language's own compiler, on a machine with the board's memory
   (1,792K, 224 banks).
2. It stops just before the program starts (LeapNext: `V2_COMPILE_RUN.base`, after the arrays are bound).
3. It saves two things: the fixed cells `$E000-$F7FF` and the compiled code banks. **Not the program's source banks**,
   the compiler's tables or the data windows. (The cells still hold scraps of source in edit buffers: step 2 clears them.)
4. On the board the runtime starts normally (which sets up the hardware), loads those regions, **clears the variable
   tables** (`VM_CARVE_TABLES`) and enters at the same point. That code sets the screen mode and clears both pictures,
   so no screen memory is saved. Sections 2 and 3 list what else step 2 must set up.

**Why not a whole-machine snapshot:** hardware state outside memory (sound chip, open files, register selection, drawing
engine) would have to be restored by hand; it could reach 2.3 MB; and it would carry the source.

**Carrier, no FPGA change:** one ROM set per language (`ROMS/APPS/` for LeapNext) and single files `FILES/NAME.APP`.
The set lists the files for its own language. `DEFAULT.TXT` can start the board in it. Apps are not limited in number;
**languages are**: each takes one of the boot menu's nine sets.

### The file
A header (marker, language, runtime build, bank count 224, number of code banks), then the cells and the banks. Measured
in step 1: 14K for a small program, 30K for one of about 3,600 lines. No checksum yet. A file with the wrong bank count or build, or cut short, is refused with a
message. A file works only with the runtime build that made it: after a LeapNext update, export it again.

### What the app does
| Event | Behaviour |
|---|---|
| Start or reset | No recovery of an old program left in memory. One `.APP`: run it. Several: list. None: say where to put them |
| End, `STOP`, error | The message (errors with `LINE n`); a key runs it again |
| BREAK | Back to the list |
| Hold S1 for 2 s | The board menu, as now |

## 2. Step 1: the trial (done 2026-12-30, simulator only, reviewed)

Throwaway code in `spike/app-trial/`, on a 1,792K machine with LeapNext's current build (only read). `trial.mjs` compiles
a program, saves it to a file on `c:`, and in a second machine with different junk in its added memory and in the
variable tables' area, and its own program text overwritten, `loader.asm` (Z80) restores it. It then runs, and its
screen text, picture and colours are compared with an ordinary `RUN`. The second machine has just done its own `RUN`:
this is not yet "start, load, enter".

| Check | Result |
|---|---|
| Restored by the Z80 loader | 13 programs match |
| Programs covered | more than one code bank; arrays and strings (also large ones); variables read before being set; deep `PROC` recursion; maths and `DEF FN`; drawing and sprites; `PLAY`; a file on `c:`; `WHEN ERROR`; a run-time error's line number; a user font; `SAVE`/`LOAD ... PICTURE` |
| A large old program in the second machine | 13 of 13 match |
| Bad files | no file, not an app, another memory size, another build, cut short, header only: each refused, nothing written. A bank number out of range is found part way: refused, that bank not written |
| Controls | without the cells: the 2 programs tried fail. Without the code banks: the 3 tried fail |
| Load time, simulator at 1x (the card's busy times are invented) | 0.09 s for 14K, 0.20 s for 30K |
| Loader | about 350 bytes of Z80, without the file list |

**Two faults the first run of the trial hid, found by the review:**
- **The variable tables were neither saved nor cleared.** A restored program printed `-18505` for a variable never set.
  The loader now clears them.
- **A run-time error hangs the app** when the source banks hold zeros (as the lab leaves added memory): the runtime
  tries to show the failing source line. Reproduced. With that one jump patched out of the ROM, the error and its line
  number show. This needs the LeapNext change in step 2.

**Not checked:**
- Run again after the end, an error or BREAK, and one app after another: need the app build.
- Sound, and where sprites are on screen: only text, picture and colours were compared.
- A program that reads keys.
- A failed read part way through a file (there is no checksum or time-out).
- The board. Nothing here has run on it.
- This repo's current simulator core: the trial used the older copy LeapNext's own tools are pinned to.

## 3. Later steps (only if the trial passes)

Each: Sonnet builds, Opus reviews the design and the result, impacted tests once.

| # | Step | Where | Done when |
|---|---|---|---|
| 2 | **App build of LeapNext:** list, load, start, and section 1's end behaviour. One build with a switch, so the addresses a file depends on are the same in the IDE and on the card | LeapNext (its session) | The trial's checks pass on the real build; the ordinary ROMs' hashes are unchanged |
| 3 | **One board run:** `tools/fpga-card.mjs` writes `ROMS/APPS/` and a sample | Hardware-IDE, the owner | Owner's check with real keys; load time measured |
| 4 | **New IDE:** editor, check, run, "Save .APP" | New project (open, below) | A program written there runs on the board |
| 5 | **LeapNext-C:** its own set; its plan already has "save compiled programs" (P6A). Same file header. It must also reload its static data on a restart | LeapNext-C, once it has a ROM | Same checks |
| 6 | **Only if wanted, self-contained files:** the image travels in extra command banks, loaded by an "Apps" page in the boot menu | Hardware-IDE and LeapNext | Needs a new FPGA build (boot program only; 1,409 of 12,288 bytes free in the 2026-12-29 build) and LeapNext allowing more than 8 command banks (its H3, not approved) |

The boot program cannot restore the regions itself: it cannot write added memory, and starting the machine resets the
processor. So in step 6 too the runtime does the loading.

**Demo:** the sample app of step 3 shows SCLD 2 graphics, sound and a file on `c:`, and explains itself on screen.
**Speed test:** load time, from picking to the first line, at the set's speed.

### What step 2 must do (from the trial and its review; read in the source unless said otherwise)
1. After a run-time error, keep the line number and do not load the source line.
2. Before loading: close open files, silence both sound chips, stop DMA (what `RUN` does), and restore the palette and
   screen mode.
3. Keep the running machine's own values of `FRAMES`, the native-keyboard cells (`$F520-$F526`), the key-tracking cells
   and `IO_SCAN_TABLE`. Otherwise keys can fail on a different keyboard, and random seeds repeat.
4. Keep the gate and slot cells the ROM is using while the cells are copied: read them into a spare bank, copy them last
   with interrupts off, then re-show the window.
5. Run the loader from a command bank. `$C000`, used by the trial, is where large variable tables are.
6. At export: refuse a program with Array Store arrays (their locators are in the cleared tables), clear the source
   left in the edit and token buffers, and check which banks are claimed for a program with many symbols (not checked).
7. In the file: a checksum, a build identity over all ROM images, and a restart of the runtime after a failed load.

### Board check (step 3; passed, owner 2026-12-30: "that works"; load time not reported)
The sample is `demos/app/APPDEMO.BAS`: 256-colour rings moved by the palette, three voices, a run count kept in `APPRUNS.TXT` on `c:`, all said on screen.
In the simulator (2026-12-30, app set from `d964a88`, 8x) it starts 35 frames after a cold start with one `.APP` (about 0.6 s; card times invented),
and a key runs it again with the count one higher. Sound was not checked, nor was the board's boot menu with this set.

Cards: `node tools/fpga-card.mjs DIR --leapnext --apps` (after `node tools/build.mjs` in LeapNext). Onto a card in the board, with the menu up (hold S1 for 2 s):

```
node tools/fpga-send.mjs out/card-apps/ROMS/APPS/* --to ROMS/APPS
node tools/fpga-send.mjs out/card-apps/FILES/DEMO.APP
```

| Do | Expect |
|---|---|
| Press the number of `LeapNext apps` in the menu | The app starts with no editor. Say how long it takes if it is more than about a second |
| Watch and listen | Rings change colour, three voices play, the text says run 1 |
| Press a key, then another key | The end lines show; the second key runs it again: run 2 |
| Press Esc | A list with `DEMO.APP`; ENTER runs it |

`.APP` files go in the card's `FILES` folder (that is `c:`), not the card's root as LeapNext's `docs/parts/APP.md` section 10 says.
**Owner, 2026-12-30:** the set and its sample stay out of the public download and site until the whole plan is done.

## 4. FPGA and other forms

Steps 1 to 5 add nothing to the FPGA and no outside part: a ROM set, the existing SD slot and storage. The browser lab
runs the same code. The board does not clear memory at power-on (the lab does), hence the junk fills in the trial.
Not tried on the board or a Pi 400.

## 5. Open

- Where the IDE lives: its own project, `~/Projects/LeapNext-IDE` (owner, 2026-12-30; local git only). Step 4 built there; its plan is `docs/PLAN.md`. Waiting for the owner: a program written there, run on the board.
- **Not checked:** where the loader and file list go in LeapNext (free, from its status: bank 5 3,658 bytes, bank 6 1,064;
  HOME has 821 with a floor of 704, so about 117 are usable).
- **Not checked:** sending an `.APP` to the card over USB from the boot menu.
- Step 2: approved by the owner 2026-12-30, entered as row 52 of `LEAPNEXT_CHANGES.md`. The LeapNext session has not been told yet (none was open).
