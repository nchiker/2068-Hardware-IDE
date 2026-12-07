# Test split review (2026-12-07)

Scope: commits ed0c177..731f836 on `dma`, against `docs/TEST_SPLIT_PLAN.md`. Findings only, most severe first. Nothing
was run beyond `--list`, `--why` and small scripts that read the lists and sources.

No finding is a hole that lets a change go untested **today**. The stock cache, the import follower and `paintLastOnly()`
were checked closely (see "Checked, no finding" at the end). Findings 1-3 are about what the split can miss later, or
what it no longer runs at all.

## 1. Medium: the plan's `--everything` after part 4 has not been run, so nothing has checked the cache yet

`docs/TEST_SPLIT_PLAN.md:227` says "one `--everything` run after part 4, and one after part 8". `docs/STATUS.md:5` and the
runbook log both still list `--everything` as to do. Every `--all` run since part 3 has used `out/stock-cache`. The
builder's proofs (two runs give the same log; one byte of F3 reruns 30 cases) show the cache is consistent with itself.
They do not show it matches an uncached run.

Scenario: a key misses an input. A cached "same" then keeps `rom-compare` green on every `--all`. The only thing that
would show it is the uncached run that has not happened. Run `--everything` before pushing `dma` or moving `main`, and
read its "would have skipped" lines.

## 2. Medium: a demo block the runner's pattern does not match is never run by any unit, `--everything` included

`tests/run.mjs:81` makes the demo units from the pattern `only('id')`, with single quotes and a literal id. The guards at
`tests/demos.mjs:393` and `tests/demos-page.mjs:107` only catch an id that is *passed in* and runs nothing. They do not
catch a block that no unit passes an id to. The runner never runs either file without an argument, and `--everything`
runs units, not files.

Scenario: someone adds `if (only("colours")) { ... }`, or `for (const id of ['colours', 'modes']) if (only(id)) { ... }`.
`perDemo` makes no unit for it. `--all` and `--everything` both pass, and the new checks have never run. Today all 8 and
all 9 calls match (checked). The fix is cheap: in `perDemo`, count the `only(` calls in the file and stop the runner if
the pattern found fewer.

## 3. Low-medium: no one runs the demos in one page, one after another, any more

Before part 1, `demos-page` clicked all nine demos in a single page session. That is the way the owner uses the Demos
panel. Now each `demos-page:ID` starts its own Chrome and a fresh page. Neither `--all` nor `--everything` runs the
sequence. (The `demos:ID` units in Node lose nothing: each block already built fresh machines.)

Scenario: a change leaves state behind when a demo ends, for example the speed slot at 8x after "Speed", a video mode,
or slots fitted by the panel. The next demo clicked in the same page then misbehaves. Every per-demo unit passes, because
each starts clean. `page` and `ui-behaviour` click only colours, memory, flipbook and video-basic, in a fixed order. The
cheapest guard: have `--everything` also run `node tests/demos-page.mjs` with no argument once (about 2 min with
`?turbo`).

## 4. Low: `--everything` calls a held-back failure a "wrong list"

The code is `tests/run.mjs:333`: `if (everything && unchanged) missed.push('failed, but selection would have skipped
it: ...')`. For units marked `only` (`stepEnd`, line 71), `--all` never selects them, whatever their files. A step-end
unit that passed before and fails now therefore gets this line, and the header (`tests/run.mjs:5-6`) and plan 2.6 say
"any such line is a wrong list; widen it".

Scenario: `fast-numbers` breaks because of a command ROM change. `--everything` prints "selection would have skipped
it". The reader widens its list, which changes nothing, or learns to ignore the line, which hides the next real wrong
list. Give `only` units their own wording ("held for the step end").

## 5. Low: `paintLastOnly()` turns painting back on for machines made with `draw = false`

In `tests/commands-lib.mjs:19-25`, when `sparing` is on, `run()` sets `m.video.videoOn = true` for the last 3 frames of
every run longer than 3 frames. `machine(rom, slots, draw)` (`tests/commands-lib.mjs:41-44`) calls `run(m, 200)` itself.
So with `paintLastOnly()`, `draw = false` stops working: every machine ends its own setup with painting on, and every
run of 3 frames or fewer after that paints too. `tests/functions.mjs:20` makes most of its machines with `draw = false`.

This is time, not coverage: nothing is checked less. Painting only ever adds work. It does mean the part 7 seconds for
`functions` are worse than they could be. To fix it, keep the machine's `draw` choice and only ever turn painting
*off* under `sparing`, never on.

## 6. Low (within the approved plan, for awareness): the step-end tier holds regression tests of often-edited code

The owner approved the list in plan 2.5, so this is not a request to change it. Three of the units in the tier are not
one-time proofs. They check behaviour that changes with ordinary edits, and they now run only at a step's end:

- `fast-numbers` compares 143 typed lines with results recorded before step G. It is the only check of the `*` words'
  number paths, and those can change with any `commands.bin` change in F0 or F2.
- `engine-time` checks hand-worked engine charges, and `slot-count` checks that counting changes nothing. Both cover
  `core/scld2.js`, the most-edited core file (plan 2.8).

Scenario: a mid-step `*` word edit moves a number path. `fast-numbers` would catch it, but it does not run until the
step ends. By then several commits sit on top of the change.

Related (doc only): the header of `tests/windows-picture.mjs:3-4` says "real tape is checked in mode 1 by
`tests/scld2-tape.mjs`". That is now `scld2-tape-real`, a step-end unit. Before a push, no test saves a picture to
real tape (multi-block `W_TAPE`) any more; `picture-files` only checks that `*save` asks "Start tape".

## Checked, no finding

- **Stock reference cache** (`tests/rom-compare/cache.mjs`, `rom-compare.mjs`, `programs.mjs`): the keys cover what the
  reference reaches through imports into `core/`, the reference ROMs, `channels.mjs`, `allow.mjs`, the controls, the
  test itself, the case's file and the files of its `fromSave` sources. They also cover the program bytes and
  `scripts.mjs` and `manifest.mjs`, and the Node version. Nothing on that path reads `process.env` apart from
  `VIDEO_ROM_FREE`, which only touches the candidate. Case files read no outside files, and `core/` has no dynamic
  import. `runPair` and `runProgramPair` use only the returned result, never the reference rig's state afterwards, so
  a cached result is a true stand-in. The programs cache's `session: null` is never read. Controls, mutants and the
  boot pair run every time. `--everything` passes no `--cache`.
- **Per-case bank footprint:** command ROM bytes reach the machine only through `romViews[command]` in
  `mapper.mapMemory` (`core/mapper.js:83-85`). `command` is set only by `showCommand` or `reset`. Door decisions in
  `command-hw.js` use fetch addresses and `romBanks`, not ROM bytes, and the bank count is in the key. Each case gets a
  new machine from `rig.fresh()`, so no shown bank carries over between cases. Cold boots (dirty RAM, cartridges,
  `.dck` resets) happen inside the case and are seen. Banks shown while the rig boots are added to every case.
- **`paintLastOnly()` and pictures:** the latch, FLASH phase, touch and hit answers and every register read are the
  same whether frames are painted or not (`core/scld2.js:205-218, 1041-1047, 1062-1100`; `core/scld.js:58, 89-92`). The
  last 3 frames of each run are painted from the frame start, so every `frame()` read and PNG `save()` after a run sees
  a complete frame. Short runs paint every frame. The slot counter counts while painting, but none of the six tests
  that use `paintLastOnly()` reads it.
- **Import follower and named groups:** a scan of every unit's list for repository paths named as literals in its own
  non-core sources found nothing missing that the plan does not exclude on purpose. (It excludes core, `commands.bin`
  and `app` for `demos-page:*` and `pi-demos`, and `demos/storage.inc` for the source-building tests, which
  `commands-bin` covers.) No core file imports outside `core/`. `.asm` includes are covered (`rom-ext` comes with
  `commands-build.mjs`; `dma.inc`, `hw.inc` and `storage.inc` are named).
- **`alone` audit:** the speed tests that lost `alone` (`storage-speed`, `ram-disk-speed`, `open-speed`,
  `tape-door-speed`, `scld2-window-speed`, `scld2-draw64-speed`, `fast-speed`, `functions-speed`) measure by frame
  counts. None reads the wall clock or `core/speed.js`.
- **Removed checks:** the only `check(` lines removed are the three real-speed checks of `page`, now in `page-speed`
  (same conditions: a plain machine at 4x, then 8x), and the mode 1 and mode 5 real-tape checks (now
  `scld2-tape-real`, and c: as the owner chose).
- **Pi split:** the speed page is still read by the `--local` run in `pi-demos` (`tests/pi-trial.mjs:402-407`), and
  `TS2068_SPEED_PAGE=0` is set only for the stand-in Pi runs. `ui-behaviour` checks the names the kit reads.
