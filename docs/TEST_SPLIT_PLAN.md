# Test split plan: run only what a change can affect

Status: plan, revised after review (2026-12-07). Nothing here is built. Times are from `out/tests/times.json` (79 tests,
6,283 s); they are wall seconds per test, and `rom-compare`, `programs` and `rom-compare-video` each use 2 threads.
"After" times are estimates unless marked measured.

Owner (2026-12-07): "we can't have new features continue to add so long to test times"; "split the tests so only the
affected parts run". Also: many tests are only needed once, not on every unrelated change.

**Owner's answers (2026-12-07): yes to all four:** `demos-page` runs flat out; one-time proofs move to the step-end tier;
`windows-picture` uses `c:`, not real tape; `--all` before a push and `--everything` at the end of each step. **Changed since:** no `--everything` at a step's end
(owner, 2026-12-08); testing is by named units (`fpga/DECISIONS.md` F-228, 2026-12-27).

## 0. Review: what changed from the first draft, and why

1. **No strace-recorded file lists.** The draft itself says they narrow nothing in core (`core/config.js` imports every
   part, so every machine test opens every part). Outside core, the cost comes from a few shared folders (`core`,
   `roms`, `rom-ext`, `demos`, `app`), and named groups fix those. A recorded list also has the worst failure: a read the
   trace does not see (git, Chrome's cache, environment, time) skips a test for good, with nothing to show it. Instead
   (2.2): named groups by hand, plus the test's own `import` lines followed by the runner, which needs no tool and cannot
   miss a static import.
2. **No command-bank footprints for typed tests (for now).** Checked in git: of the last 20 commits that changed
   `roms/commands.bin`, 17 changed bank F0 (each 8K bank compared with its parent). Every `*` word and `@` function
   enters through F0 (`core/command-hw.js`: a door shows bank 0), and F0 starts with its jump table and names table, so
   most edits move the rest of F0. A typed test therefore shows F0 and reruns on nearly every command ROM change; the
   draft's "F2 or F3 only" row is the rare case. Bank footprints are kept where they do pay: the stock comparisons,
   where most of the 1,139 cases never open a door (2.3). There they need no core hook.
3. **No part-use hooks and no `parts-idle` for now.** They save time only on edits to an optional part alone (3 of the
   last 80 commits). Section 2.8 says when to build them and how.
4. **Added: the stock comparisons cache their reference side** (2.3). It is exact: the reference is stock ROMs on the
   stock machine, and its result depends only on the files `rig.mjs` imports, the ROMs and the case. About half the
   work of `rom-compare` and `programs` is the reference (plus identity runs, which are reference-only).
   `rom-compare-video` has the same reference as `rom-compare` (same stock ROMs; `VIDEO_ROM_FREE` and the fit touch the
   candidate only), so every full run reuses it.
5. **Added: tests made faster without checking less** (2.4): `demos-page` runs the page flat out (nothing it checks is
   timed: end captions, line 9990, files on c:, slots, `@max`); the Pi kit test runs the speed page once instead of three
   times (only the `--local` run checks its text); `windows-picture` spends 219 of its 226 s on a real-tape round trip
   (log: save 102 s, load 117 s) that c: checks the same way (owner question 3).
6. **Dropped from the draft:** frozen demo tapes for `page` and `ui-behaviour` (they click the real Demos panel, so a
   server remap would be needed: machinery for a small saving); the `app.css` hand rule and the smoke-demo unit (with
   the page flat out, running every demo unit is cheaper than a rule); one checks file per demo (editing `demos.mjs`
   reruns its demo units, about 1 min; editing `demos-page.mjs` about 2 min after turbo; split only past 5 min).
7. **Kept from the draft:** units, the pi split, per-demo units, `bench` only by name, `--why`, `--everything` with its
   "would have skipped" report, `alone` only for wall-clock tests, two browser lanes.
8. **What no split fixes.** Every command ROM change reruns about 3,000 s of typed tests, and each new typed test adds
   to that. A finer ROM footprint (bytes read) would not help: F0 code moves with each edit. The lever is the typed
   tests' own speed (part 7); the six biggest are 1,434 s of the 3,077 s.

## 1. Why almost everything reruns now

`uses` lists are folders. `roms` and `rom-ext` are in `TYPED`, so a new `*` word reruns about 6,090 s. `core` is in
nearly every list, so any core file reruns all of it. `roms` is in `PAGE`, so the command ROM reruns the page tests.
`demos` reruns demos-page (543 s), pi-trial (317-347 s), demos and lab. `bench` always runs.

## 2. Design

### 2.1 Units

A unit is what the runner caches: a test file, or one part of it chosen by an argument (`run.mjs` already passes
`args`). Names: `file:part`.

| Now | Units | Depends on |
|---|---|---|
| pi-trial (317-347 s) | `pi-card` (parts 1-3, about 40 s) | `tools/pi-kit.mjs`, `pi-card.sh`, `pi-bridge.py`, `pi/`, and the **names** of the committed files in the card's include list (`git ls-files`, hashed by the runner) |
| | `pi-demos` (part 4, about 300 s now) | the kit files, `tools/pi-demos.mjs`, `app/speed.html`, `app/speed.js`, `pi/`, imports. Not app, core, roms or demos: the kit copies the committed HEAD anyway |
| demos (55 s) | `demos:ID`, one per demo in `demos.mjs` | its tape and `.bas`, `app/lab.js`, core, stock ROMs, `commands.bin`, imports |
| demos-page (543 s) | `demos-page:ID`, one per demo in `demos-page.mjs` | its tape and `.bas`, `app`, `index.html`, imports. Not core and not `commands.bin`: `demos:ID` runs the same demo on the same core and bytes |
| rom-compare, programs, rom-compare-video | unchanged as units; each caches per case inside (2.3) | as now, without `rom-ext` |

The demo ids come from `DEMOS` in `app/lab.js` (the runner imports it for the tape names). Both demo files must fail
when an id they are given runs no check: otherwise a renamed demo passes with nothing tested.

### 2.2 Dependencies: named groups, and the imports followed

Each unit's list = its test file + every file its relative imports reach (followed by the runner, through
`import ... from './x'`, `import('./x')` with a literal path and `new URL('./x', import.meta.url)` with a literal path),
stopping at `core/` + the groups it names:

| Group | Files |
|---|---|
| `CORE` | `core/` (all of it: optional parts are not separated in this design) |
| `STOCK` | `roms/ts2068-0.rom`, `roms/ts2068-1.rom` |
| `CMD_ROM` | `roms/commands.bin`, the bytes. Not `rom-ext/`: `commands-bin` (0 s) proves the sources build to it and runs on any change to either |
| `VIDEO_ROM` | `roms/ts2068-0-video.rom`, `roms/screen-bank*.bin`, `roms/video-doors.json`; `rom-video/` for tests that build it |
| `PAGE` | `CORE`, `STOCK`, `VIDEO_ROM`, `app/`, `index.html`. Not `CMD_ROM` |

`demos/storage.inc` goes with `commands-bin` only (it is assembled into the command ROM). Tests that build the command
ROM from source (`functions`, `plain-words`) name `rom-ext/` themselves. `ui-behaviour` stops using `README.md` as its
sample non-tape file (any file of its own will do). Data read through a computed path (a tape named by a variable) is
named by hand, as now.

`node tests/run.mjs --why FILE` prints the units a change to FILE would run; `--list UNIT` prints a unit's files. Both
read the lists without running anything.

### 2.3 Stock comparisons: a reference cache and a per-case footprint

Both live inside `rom-compare.mjs` and `programs.mjs`, behind `--cache DIR` (the runner passes `out/stock-cache/`;
without it nothing is cached). The runner still decides whether the unit runs; the cache decides which halves of which
cases run again.

- **Reference.** Key: the files `tests/rom-compare/rig.mjs` imports (followed into `core/`: `machine.js` and what it
  imports, not `config.js` or the parts), the stock ROMs, `channels.mjs`, `allow.mjs`, the case's file, the arguments
  that touch the reference. Stored: the reference result per case (checkpoints, step frames, tape blocks) and the
  identity-sample results. The controls (a few cases and the mutants) run every time.
  Check while building: no dynamic import in `core/`; the size of the cache (unknown; store gzip if large).
- **Candidate, per case.** Key: the candidate's inputs except `commands.bin` (the fit file and what it imports, the
  rig's files, `VIDEO_ROM` files, `VIDEO_ROM_FREE`, the case) + the hash of each command bank the case **showed**. The
  fit wraps `mapper.showCommand` (`core/mapper.js`), the only way a command bank reaches the machine: `command-hw.js`
  calls it at each door and at register $32/$31 writes, and the ROM's bytes are visible only through `romViews` there.
  Banks shown while booting count for every case. A fit that does not report what was shown means "all banks".
  Check while building: nothing else reads the mapper's copy of the ROM.
- `rom-compare-video` runs after `rom-compare` (a runner `after` field), so it finds the reference ready.
- `--everything` runs them without the cache. The rule that work stops if `programs` or `rom-compare` no longer matches
  stock is unchanged.

| Change | What runs inside |
|---|---|
| Core files the reference imports; stock ROMs; the harness | everything |
| An optional part, `config.js`, a fit file | candidate halves of every case; reference from cache |
| `commands.bin` | candidate halves of the cases that showed a changed bank (share unknown until measured; doors open only for CLOSE, CAT, ERASE, MOVE, FORMAT, odd OPEN names and non-keyword statements) |
| App, demos, docs | the unit does not run |

### 2.4 Faster, checking the same

- **`demos-page` flat out.** A `?turbo` page flag (test use only): the page runs frames for most of each refresh, as it
  already does while a tape loads (`TURBO_MS`), with sound off, and draws once per refresh. Same clicks, same checks,
  same screens. Real-speed playing stays checked by `page` (95-105 %) and the Pi kit's measurements. Check while
  building: the c: host in the page answers asynchronously, so more frames pass during a file read; nothing in
  `demos-page` checks frame counts. Estimate: 543 s to about 100 s.
- **Pi kit: the speed page once.** Of the three kit runs that reach the speed page (`--local`, through the tunnel,
  Ctrl+C), only `--local` checks its text. A test setting (`TS2068_SPEED_PAGE=0`, like the existing `TS2068_POLL_MS`)
  skips it in the other two. First print seconds per check, to see where the 304 s of the five browser checks go.
  Estimate: 300 s to 180-240 s.
- **`alone` only for the wall clock.** Speed tests that count the program's own frames (`scld2-draw64-speed`,
  `scld2-window-speed`, and any other found so) run with the rest. `page`'s two real-speed checks become `page-speed`
  (alone); the rest of `page` does not need to be alone. Now 661 s of tests run one at a time.
- **Two browser lanes**, each browser unit with its own `out/` folder.
- **`windows-picture` through c:** (owner question 3): about 210 s off every command ROM change.
- **Profile the six biggest typed tests** (`functions` 307, `motion-words` 270, `scld2-text64` 234, `windows-picture`
  226, `scld2-tape` 208, `scld2-draw64` 189): take only changes that check the same (for example the picture not drawn
  between looks during long tape phases, as `rom-compare` already does). Each change states its seconds before and after.
- Guide for new work: a new typed test over 60 s says why in its plan; every command ROM change pays for it.

### 2.5 Measurements and one-time proofs

- `bench` runs only by name or with `--everything`.
- **Step-end tier** (owner question 2): tests that prove something once, run by name and by `--everything` only:
  `scld2-old` (16 s), `fast-numbers` (141 s), `machine-vs-tsrun` (10 s), `slot-count` (64 s), `engine-time`,
  `above-gate` (a study), `hardware-probes`, and the Z80 proofs `zex`, `z80-vectors`, `z80-vs-tsrun` (not in `run.mjs`
  today; add them to this tier). Optional: `scld2-tape`'s mode-1 real-tape round trip (about 180 s) as its own unit
  here, the c: checks of modes 2, 3 and 6 staying in the normal run.
- `motion-speed`, `scld2-colours-speed`, `scld2-text64-speed` stay hand-run.

### 2.6 `--everything`

`node tests/run.mjs --everything --jobs 6`: every unit, forced, no stock cache, with the step-end tier and `bench`. It
prints **"failed, but selection would have skipped it"** for each such unit: any such line is a wrong list; widen it.
When: only after a Node, Chrome or sjasmplus upgrade, or when asked (owner, 2026-12-08: not at a step's end).

### 2.7 The uncommitted changes

Keep the child-process cleanup in `tests/pi-trial.mjs` (it goes with `pi-demos`). Drop the `alone` just added to
`pi-trial`: no check in it is timed (the report rows are matched for the presence of numbers only).

### 2.8 Later, only when a step needs it: part and bank footprints for typed tests

Build when a step's plan says most of its work is in one optional part (for example SCLD 2: `scld2.js` is the most
edited core file, 26 commits) or in one command bank other than F0 (as step E was in F3). Then: an observer in
`core/hwregs.js` (part read or written) and in `mapper.showCommand` (bank shown), set by `tests/lib.mjs` when the runner
asks, written per unit; no record means "everything". A new test `parts-idle` proves a part fitted but not addressed
changes nothing (ticks, memory, picture, including stock's own screen modes through port $FF). SCLD 2 counts as used
whenever fitted unless `parts-idle` covers its stock modes. Expected: a part-only edit from about 4,300 s to 300-600 s.

## 3. What each narrowing could miss

| Narrowing | Could miss | Caught by |
|---|---|---|
| Imports followed + named groups | data read through a computed path that no list names | `--everything` report |
| Page tests not on `commands.bin` | a command ROM change that fails only in Chrome (same bytes, same core) | `demos:ID` and typed tests on the same bytes; `--everything` |
| `demos-page:ID` not on core | a core change that breaks a demo only in Chrome | `page`, `ui-*`, `storage-lab` (on core); `--everything` |
| `pi-demos` not on app | the app renaming what the kit reads (`lab.typing`, `lab.watching`, `lab.stats`, `lab.spare`, `lab.sound`, `#demo-ID`, `#ask-yes`, `#message`) | one check of those names in `ui-behaviour`; `--everything` |
| `pi-card` on names only | a copy problem caused by a file's contents (size) | `--everything` |
| Reference cache | an input of the stock machine outside `rig.mjs`'s imports | the no-dynamic-import check; `--everything` without cache |
| Per-case bank footprint | command ROM bytes reaching the machine without `showCommand` | the `romViews` check; `--everything` without cache |
| `demos-page` flat out | a page fault seen only at real speed | `page-speed`, Pi kit measurements, the owner's look |
| Step-end tier | a regression a proof would catch between steps | run that unit by name |

## 4. Typical changes

"Test time" is the sum over units; "wait" is with `--jobs 6` on this 8-CPU computer. "Share" is how many of the last 80
commits were of that kind (35 were docs only).

| Change (share) | Now: test time, wait | After parts 1-7: what runs | After: test time, wait (estimates) |
|---|---|---|---|
| Docs only (35) | 47-360 s | nothing (manual: `manual-motion`) | 0-30 s |
| One demo, not used by the page tests: motion, dma, chips, ask, files, speed (part of 29) | 1,280 s, about 20 min | `demos:ID`, `demos-page:ID`, `demo-listings`, `lab` | 40-60 s, under 1 min |
| One demo the page tests click: memory, flipbook, video, colours (part of 29) | 1,280 s, about 20 min | the same, plus `page`, `ui-behaviour` (and `ui-layout` for memory) | 330-400 s, 3-4 min |
| App UI, `app/main.js` (part of 29) | 1,330 s, about 22 min | `page`, `page-speed`, `ui-layout`, `ui-behaviour`, `storage-lab`, `lab`, `keyboard`, every `demos-page:ID` | about 520 s, 4-6 min |
| Pi kit (part of 29) | 317-347 s | `pi-card`, `pi-demos` | 220-280 s |
| New `*` word or `@` function, any bank (8) | 6,090 s, 26-33 min | every typed unit, `commands-bin`, the stock cases that opened a door (candidate half) | 3,000-3,200 s, 9-11 min |
| One optional part, `dma.js` or `scld2.js` (3) | 6,280 s, 26-33 min | everything on core except the page demo and kit units; stock candidate halves | about 4,300 s, 14-16 min (300-600 s with 2.8) |
| Base core: Z80, bus, machine, `config.js`, `hwregs.js` (5) | 6,280 s, 26-33 min | everything except `demos-page:ID` and `pi-demos`; the stock reference once for both comparisons; Z80 proofs at step end | about 4,850 s, 15-18 min |

Over those 80 commits: about 139,000 s of test time now, about 72,000 s after parts 1-7 (roughly half). Section 2.8
would take it to about 60,000 s. What remains is mostly the typed tests every command ROM change reruns, and full runs
for base core changes.

## 5. Build order

One Sonnet builder, one commit per part, biggest saving first. Parts 1-5 change no core file.

1. **Runner.** Groups and followed imports (2.2), `--why`, `--list`, `--everything` with its report, `bench` by name
   only, page tests off `CMD_ROM`, `TYPED` off `rom-ext`, `ui-behaviour` off `README.md`, per-demo units for `demos` and
   `demos-page` from `DEMOS`, and both demo files failing on an id that runs no check. Then `--why` on one file of each
   group, pasted in the commit message.
2. **Pi split.** `pi-trial.mjs` takes the part to run; units `pi-card` and `pi-demos`; names hash for the card; seconds
   printed per check; the speed page once; no `alone`; the names check in `ui-behaviour`.
3. **Stock reference cache** (2.3) in `rom-compare.mjs` and `programs.mjs`; `--cache`; `rom-compare-video` after
   `rom-compare`. Proof: two runs give the same log; the second's reference time is near zero; the cache size noted.
4. **Stock per-case footprint** (2.3): the fit reports banks shown; candidate halves cached per case. Proof: change one
   byte of bank F3 in a scratch copy of `commands.bin`; only cases that showed F3 run; the share of cases that open a
   door is noted.
5. **`alone` audit and `page-speed`** (2.4), two browser lanes with their own `out/` folders.
6. **`demos-page` flat out** (after owner question 1): `?turbo` in `app/main.js`, used by `demos-page.mjs`.
7. **Faster typed tests**: profile the six biggest; `windows-picture` through c: if the owner agrees (question 3).
8. **Step-end tier** (after owner question 2).

Before trusting it: one `--everything` run after part 4, and one after part 8.

## 6. Owner questions

1. **`demos-page` runs the page flat out** (2.4): the same clicks, checks and screens, not at real speed. Real-speed
   playing stays checked by `page-speed` and the Pi kit. Recommended: yes (543 s to about 100 s).
2. **A step-end tier** (2.5): the listed one-time proofs run at the end of each step and by name, not on every change.
   Recommended: yes, as listed, with `scld2-tape`'s real-tape round trip in it too.
3. **`windows-picture` saves and loads its mode-5 picture through c:** instead of real tape, as decision E4 did for modes
   2, 3 and 6 (the file is a .TAP, so the blocks checked are the tape's blocks; real tape stays checked in mode 1).
   Recommended: yes (about 210 s off every command ROM change).
4. **The push rule.** CLAUDE.md says "the full suite before a push". Proposed: `--all` (every unit whose files changed
   since it last passed) before a push, and `--everything` at the end of each step. Until the owner agrees, the rule
   stands as written. (Since answered: see the top of this file.)
