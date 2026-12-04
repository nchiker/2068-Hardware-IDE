# Step E2 review (Opus, 2026-12-04)

Commits b703022, 4302a0c, 1d69556 on `basic-video`. V = run or tried by the reviewer; I = read in code or inferred.

**Verdict: sound design, safe bridge, good tests. Two host bugs (an ABORT leak and stale results) and the Pi
kiosk's "Kept by this browser" message should be fixed before G2 closes. Nothing escapes the folder.**

## HIGH

**1. On the Pi kiosk, without `--files`, the panel says "Kept by this browser", but the files are lost at power-off (I).**
`app/main.js:661, 685`, `app/files-panel.js:99`, `pi/labwc/autostart:4`. The kiosk starts the bridge with no `--files`. So
`/pi/info` says `bridge: true, files: false`, and the page uses IndexedDB. `PI_HARDWARE.md:112` says that store is in the
kiosk's `--user-data-dir` under the read-only overlay, so it goes at power-off. The panel still says "Kept by this browser".
The owner's main form loses files and the page says they are kept. "The app does its own setup" also does not hold on the
Pi: the partition, fstab, overlay-off and autostart steps are all by hand (said honestly in `PI_HARDWARE.md:105`).
*Fix:* (a) when `info.bridge && !info.files`, say "Not kept: goes at power-off. See Files on the Pi." instead of "Kept by
this browser". (b) Owner decision: put `--files /mnt/ts2068-files` in the project's `pi/labwc/autostart`. It is harmless
when the folder is missing (the bridge says so and turns files off, V by `storage-pi`), so the kiosk works once the
partition exists. Editing only the installed copy (`PI_HARDWARE.md:111`) is lost at the next install. Step 3 should also
say the overlay must be off to edit `~/.config` (I).

## MEDIUM

**2. ABORT just after an OPEN's fetch returns leaves the file open in the host for ever (V).** `app/disk-host.js:28-38, 73`.
`once()` runs `take()` inside the promise, as soon as the fetch ends. Then the result waits until the part asks again (next
register access or frame). If ABORT comes in that gap, the part's `abort()` closes nothing (its job has no `reply` yet),
and `host.abort()` only drops `inflight`. Reviewer's script (Pi-style backing): OPEN_READ, wait 20 ms, ABORT gives
`host.openFiles === 1`, and the Files panel then refuses Delete with "in use" until a reset. The E1 finding 10 fix covers
only ABORT *before* the fetch returns (that is what `storage-pi.mjs:250-256` tests). *Fix:* in `abort()`, if `inflight`
is done and its result has a `file`, call `inner.close(file)` and `opened.delete(file)`. Or keep the bytes in the promise
and call `take()` only when the part takes the answer. Add a test that waits for the fetch before ABORT.

**3. A result that nobody took is handed to a later call with the same key (V).** `app/disk-host.js:28-38, 69`.
The early returns (`!media()` in `flush`, `erase`, `dir`, `info`) leave a finished `inflight` behind. Reviewer's script:
ERASE `B.TAP` (PENDING), Media off (error 1), Media on, a new `B.TAP` is made, ERASE `B.TAP` gets the stale answer
(error 2) at once, and the new file is **not** erased. FLUSH works the same way: the second FLUSH says OK without a PUT.
The key `dir` also ignores `from` and `n`. There is no generation counter. *Fix:* `setMedia()` clears `inflight`; the key
holds all arguments (`dir:from:n`); and any call whose key differs from a *finished* `inflight` drops it. A generation
number bumped by `abort`, `reset` and `setMedia` is the simplest whole fix.

**4. IndexedDB writes are "done" before they are committed (I).** `app/store.js:8-11, 24`. `done()` resolves on the
request's `onsuccess`. The transaction commits later (`oncomplete`), and can still abort. So CLOSE and FLUSH tell the 2068
"kept" a little early. A reload or crash in that gap loses a file the program was told was kept. Chrome's default
`durability: 'relaxed'` also means a power cut can lose it (matters on the Pi). *Fix:* for `set`/`remove`, resolve on
`transaction.oncomplete`, and open the transaction with `{ durability: 'strict' }` for `file:` keys.

**5. Import silently replaces a file with the same 8.3 name (I).** `app/files-panel.js:58-71`, `app/disk-host.js:140-145`.
`verylongname1.tap` and `verylongname2.tap` both become `VERYLONG.TAP`; in one drop the second replaces the first, and the
message line says "Added as VERYLONG.TAP" twice. Importing `SCREEN.SCR` over the demo's file also replaces it without a
word. Decision 10 says "converts the name and says so"; losing a file is not said. *For the owner:* say "Replaced X" when
the name is there, or make the converted name unique (`VERYLON1.TAP`), as FAT does with `~1`.

**6. Two tabs see different files (I).** `app/disk-host.js:20, 182-188`. The browser backing has no `read` or `list`:
each tab loads every file once at start. A file saved in tab A is not in tab B's DIR or Files list. Tab B's next CLOSE of
the same name overwrites A's. Each key is written whole, so nothing is torn. *Fix:* give `indexedBacking` a `read` (one
`get`) and a `list` (`getAllKeys` plus sizes), as the bridge backing has. OPEN and DIR then see the store now. Or a
`BroadcastChannel` that reloads the list.

**7. The power-cut claims are stated as fact (I).** `tools/pi-bridge.py:149`, `PI_HARDWARE.md:110`,
`STORAGE.md:142` ("Rules (all tested)"). FAT has no journal; a rename on vfat is not crash-atomic, and a cut during it can
leave the old file, the new one, or lost clusters. The tests ran on the reviewer's ext4 temp folder, not FAT and not a Pi.
`PI_HARDWARE.md:114` does say "not measured", but line 110 and the bridge docstring say it as fact. *Fix:* "meant to leave
the old file; not tried on FAT or a Pi 400"; say the tests ran on the build computer's own file system.

## LOW

**8. The bridge's name check lets a trailing newline through (V).** `tools/pi-bridge.py:34, 175, 286`. Python's `$`
matches before a final `\n`. `PUT /pi/file/A.BAS%0A` returned 200 and made a file named `A.BAS\n`; `/pi/files` lists it.
No escape (no slash can pass), but the comment "nothing but 8.3 capitals gets past this" is wrong. *Fix:* `fullmatch`
(or `\Z`), and a test name `A.BAS%0A`.

**9. PUT and DELETE do not check the path prefix (V).** `tools/pi-bridge.py:285`. They go straight to `files_request`,
which slices off nine characters whatever they were. `PUT /xx/file/C.BAS` made `C.BAS`. Harmless (the name is still
checked) but loose. *Fix:* require `raw.startswith('/pi/file/')`, else 404.

**10. Case and look-alike names on a case-sensitive disk (V/I).** `tools/pi-bridge.py:159, 174`. With `b.bas` and `B.BAS`
both there (ext4), `/pi/files` lists `B.BAS` twice (V), and both rows give the same file. `str.upper()` maps `ſ` to `S` and
`ı` to `I`, so a non-ASCII name can show as an 8.3 one (I). On the Pi's vfat neither can happen. *Fix:* skip names that are
not ASCII before `upper()`; list each upper-case name once.

**11. The panel says "c: is full (64 MB)" on the Pi (I).** `app/files-panel.js:67`, `app/main.js:681`. On the Pi a 413
means "over 16 MB", and 507 the partition is full. *Fix:* pass `cap` from the backing ("16 MB a file" on the Pi).

**12. A browser file may be bigger than a Pi file (I).** The browser takes one file up to 64 MB; the bridge refuses over
16 MB and does not list it. Same machine, different limit. *Fix:* a 16 MB file limit in the browser host too (import and
write), or say it as a difference.

**13. A failed CLOSE in the browser still shows the new bytes (I).** `app/disk-host.js:100-110`. Memory keeps them, the
panel lists and downloads them; IndexedDB has the old file; a reload goes back. The 2068 did get error 6. *Fix:* after a
failed keep, put the stored copy back in memory, or mark the row "not kept".

**14. A store quota error is error 6, not 4 (I).** `app/disk-host.js:17`. `QuotaExceededError` has no numeric `code`
match. On the Pi's Chromium the quota (open question 2) may come before 64 MB. *Fix:* map `QuotaExceededError` to
`ERROR.full`.

## Tests (item 6)
- `storage-lab.mjs:59` passes on a broken page: `navigator.storage.persisted()` is a boolean whether or not `persist()` was
  called. Check that the page called it (a spy before load), or drop the claim.
- The ABORT and reset tests (`storage-pi.mjs:250-263`) ABORT before the fetch returns; they cannot see finding 2.
- Not tested: import or Delete of an open file (builder says refused); DELETE of a real folder (`SUB` exists but only GET
  is tried on a symlinked folder); FLUSH through the browser host; the page with the bridge (Chromium's own `Origin` on
  PUT and DELETE, and `new URL('../pi/', import.meta.url)`); a name clash on import; a trailing `%0A`.
- Good: the bad-name sweep (19 names x 3 methods), symlinks out, the header rules, the half-sent PUT, the 16 MB edge, "no
  PUT for a full buffer" (would fail on a host that PUTs per buffer), the frame tick alone finishing work (and
  `hwregs.js:65` / `machine.js:61` do call it), bridge gone gives error 6. `storage-pi` passes (V, cached run).

## Security summary (item 1, V unless marked)
Path escape: `..`, `/`, `\`, `%2e`, `%2f`, `%00`, double encoding, non-ASCII all refused by the ASCII-only regex (except
the newline, finding 8). Symlinks: resolved, parent compared, `is_file` required; out-of-folder links 403 for all three
methods and not listed; a link inside the folder is replaced, not followed, on PUT (I). Folders and broken links: 403 (I for
DELETE of a real folder). Header rule: Host must be this computer and `X-TS2068: 1`; PUT/DELETE also need the page's own
`Origin`; GET needs no Origin, but the custom header forces a preflight the bridge does not answer, so another site cannot
read (I). Same strength as `/pi/sync`. Size: Content-Length checked before any byte is read; missing or negative is 400.
Write: temp file, `fsync`, `os.replace`, folder `fsync`; a half-sent PUT never reaches `write`; a 30 s timeout frees the
thread. A killed bridge can leave a `.NAME.tmp` (not listed, takes space; I). Concurrency: one lock around read, write,
delete; the temp name is per file. The folder is never left.

## The six differences (item 4)
1. Optional `host.flush`: sound and small; the only way to tell FLUSH from a full buffer. Keep.
2. Media as a fifth tab: fine; `ui-layout` still passes with 12 px tab labels. Owner may want to see it.
3. Bridge folder off unless `--files`: sound as a default, but see finding 1 (owner: add it to autostart).
4. No 64 MB cap on the Pi: fine; see finding 12 for the per-file limit.
5. Open files not importable or deletable: sound; untested; finding 2 can leave a name "open" for ever.
6. Lower case on the card shown as capitals: sound for FAT; finding 10 for other disks.

## Pi claims (item 5)
"Not tried on a Pi 400" is on `PI_HARDWARE.md:105`, `STORAGE.md:150`, `STEP_E_PLAN.md:505` and the test header. The
exceptions are the fact-like power-cut lines (finding 7) and "Rules (all tested)", which should say "tested on the build
computer".
