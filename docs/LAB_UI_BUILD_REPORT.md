# Report on building the new lab interface (2026-12-01)

Kept as the builder (a Sonnet agent) wrote it, on commits `9f7c858` and `4114c23`. A forced full test run then
passed all 29 test sets (low-cost agent, 2026-12-01). The main session looked at three of its screenshots only. Its
screenshots were in temporary storage and are not saved. **Since this report:** the `demos/basic-move` button was added
("MOVE in classic BASIC", a seventh demo), and the owner accepted the picture's slight softness. Still open from this
report: Load... and Open... share one picker; the "nothing started" waits (8 s, 3 s) are guesses; a multi-part tape with
stages more than 3 s apart is reported "Loaded" early; nothing was checked on a Pi 400, in Firefox, with touch or with
hi-res modes at an uneven size.

REPORT: new Lab interface built on branch basic-video. Not pushed. Nothing tried on a Pi 400.

COMMITS (each message ends with the Co-Authored-By line)
- 9f7c858  app, index.html and tests: layout, panel, behaviour fixes, tests.
- 4114c23  docs: README.md, docs/STATUS.md (top), COMMANDS.md, EXTENSION_ROM.md, SCLD2.md, LAB_UI_REVIEW.md (one line saying it is built).
- Deviation from "commit each step": steps 1-6 were written together, so they are in one commit, not six. The step-by-step commits you asked for do not exist.

WHAT WAS BUILT (files: index.html, app/app.css, app/lab.js, app/main.js, app/bridge-host.js, app/speed.html, app/speed.js)
1. Layout:
   - Left tabbed panel, grouped toolbar, one-line status bar (a message replaces the status when there is one).
   - The panel goes below the picture, behind Lab, at 600 px or less. The last toolbar group goes under More at 900 px or less.
   - Fixed-height notes, so nothing above a control moves.
   - Colour tokens as in the mock-up: edge colour near 3:1, amber for "delayed" and caveats, red only for failures, color-scheme set.
   - Picture scaling as in the mock-up: drawn without smoothing at a multiple of 320 across, then smoothed down to the box. An exact multiple gets no smoothing.
   - Works with the 640x240 and the 640x480 frame. The raw frame is kept in a separate canvas (`lab.frame`).
   - `?appliance` kept.
2. Machine tab:
   - Menus, a fixed 84 px "differs from stock" box built from the real settings, and a ROM-starts line.
   - Stock machine (also takes out cartridge, tape and own ROMs; says so in the message).
   - Save (file named after the machine, e.g. `classic-rom-4x.ts2068.json`) and Open.
   - The Preset menu is gone. PRESETS and presetFor() are kept for Compare and the tests.
3. Look tab:
   - Memory: the four sizes, map, ports line, bank squares. "In a slot" is a round mark, so it does not rely on colour.
   - Video: Resolution, Colours, cost line, Test picture, Stock picture, live colour count, Red/Green/Blue sliders, palette. The palette is a listbox with arrow keys and uses the panel width.
   - Pi: pins show "wired 0" / "wired 1" and are disabled when the Pi is not fitted.
4. Demos tab: six distinct names with what each fits: Added memory, Screens in memory, New colours, Bigger screens (the D1 modes demo), Video from BASIC, Pi pins. After loading, the message gives the "Press SPACE" text and "Fitted: ...". The list says a demo restarts the machine.
5. Compare tab:
   - Explanatory sentence, machine A (yours) and machine B (48K stock, from PRESETS), one-sentence verdict, two bars.
   - 2068 time is the main result. The simulator speed is in a lesser line.
   - Results clear when the machine, the program or machine B changes.
   - It links to the speed page.
6. Behaviour fixes: see the findings lists below.
- Bridge flake:
  - app/bridge-host.js now backs off its polling when the bridge does not answer (20 ms up to 1 s).
  - tests/page.mjs now accepts only net::ERR_CONNECTION_*, ERR_SOCKET_NOT_CONNECTED and ERR_EMPTY_RESPONSE errors for /pi/sync, and only those logged after the moment the bridge was stopped. Any other error, at any time, still fails.
  - The browser's own network error log cannot be hidden from page code. The flake itself was not reproduced; the fix is by reasoning and the test passed once in my runs.

WHERE IT DIFFERS FROM THE MOCK-UP (kept what the real lab has)
- Added the Pi pins demo (6th demo), the Pi tab, the live colour count, the followed-writes count, the ports line, the boot check line and the speed-page link.
- The palette shows 16 or 256 swatches by the Colours menu, as in the mock-up. The old lab always showed 256.
- The mock-up's "Joystick off" / "Sound on" labels are used, with aria-pressed. Pause stays "Pause" with aria-pressed.
- The question before a restart is a box over the picture (Restart / Keep it), not in the footer.
- The status bar keeps "N× to spare", which the old test checks. The explanation is in its tooltip.
- Mock-up invented values are not in the app.

FINDINGS FIXED
Review 1 (use):
- 1 Loaded / Nothing has started / messages cleared on the next action: fixed.
- 2 Picture tapes: fixed. Detected by header type 4; fits the * commands ROM, the SCLD 2 and memory; types `*load "" screen`. Tested with demos/scld2-picture.tap: mode 2, more than 200 colours, "Loaded". Reset rewinds the tape.
- 3 Keyboard reach: fixed. F9 goes to the toolbar, Tab continues into the panel, Esc returns. Shown under Keys. Palette by keyboard.
- 4 Focus after a menu: fixed. Esc from a closed menu returns focus; a mouse choice returns it; a keyboard choice keeps it. The real native menu popup was not checked in headless Chrome.
- 5 Typed program erased: fixed. In-page question, plus "Machine restarted" every time.
- 6 Stock machine, saved file names, Preset label: fixed.
- 7 Pause: fixed. A load unpauses, lab actions redraw by running one frame, "Paused" shows over the picture.
- 8 Compare stale results: fixed.
- 9 Narrow windows: fixed. The drawer is below the picture and closes after a demo; errors open wrapped over the picture; the breakpoint is at 600 px.
- 10 Video tab mixed with a calculator: partly fixed. Demos moved to the Demos tab and Test picture is only disabled for a size that is not built. The cost line is not labelled "estimate" beyond its wording.
- 11 Demos list and "Press SPACE": fixed, except demos/basic-move has no button.
- 12 Speed page: fixed. Links both ways; plain names via a map in app/speed.js; core/speed.js was not touched.
- 13 Pi pins: fixed.
- 14 Startup failure: fixed. It names the file and what to do, the controls are greyed, and a file:// open gets a message too.
- 15 Smaller points: partly fixed.
  - Wording shortened; labels are Sound on/off and Joystick on/off with aria-pressed.
  - Load… and Open… still open the same picker.
  - Tabs have aria-controls, roles and arrow keys; Lab has aria-pressed.
  - Bank details are still tooltip-only.

Review 2 (looks):
- 1 Pixel unevenness: see sharpness below. Fixed in method, not perfect.
- 2 Panels squeezing the picture: fixed by the one-panel layout. Picture widths: 1024x600 is 672, 1366x768 is 896, 941x700 is 625.
- 3 390 px drawer: fixed.
- 4 Clipped menus: fixed by shorter labels.
- 5 Colour signals: fixed. "delayed" is amber, red only for failures (checked: nothing red while nothing has failed).
- 6 color-scheme: fixed.
- 7 Contrast: borders and edges are at least 3:1 in light and dark, measured from the tokens. Mark for "in a slot" is a circle. A thin frame around the picture was added.
- 8 Footer: fixed. It is one line; keys moved behind the Keys button.
- 9 Palette and Video scroll: fixed. The palette uses the panel; the Video tab does not scroll at any desktop size tested, with SCLD 2 fitted and a test picture drawn.
- 10 Grouping: fixed with headings Software, Speed, Added hardware.
- 11 Inconsistent controls: mostly fixed. One button size, one text size (13 px) plus 12 px notes.
- 12 Unused space on large screens: not changed. It is the approved layout.

TESTS RUN (single tests, via `node tests/run.mjs ... --force`; --all not run)
- page 109 checks, 0 failed
- lab 38, 0 failed (7 new checks)
- machine 26, added 49, media 22, keyboard 23, pi 47, basic 30: all 0 failed
- ui-layout 159 checks, 0 failed (new, registered in run.mjs)
- ui-behaviour 53 checks, 0 failed (new, registered in run.mjs)
- ui-layout covers:
  - 7 sizes × 6 tabs: no page scroll, no horizontal scroll, panel does not scroll on desktop, picture 4:3 and filling its room.
  - The 600/601 breakpoint, the drawer at 390, More at 900/901.
  - No control jumps (positions measured before and after) on Machine, Look > Memory, Look > Video, Look > Pi and Compare.
  - Contrast in light and dark.
  - Mode 6 frame (640x480) and the stock frame (640x240).
  - An exact 640x480 box with no smoothing.
- ui-behaviour covers: load results, Nothing has started (a hung machine), Leap with a classic tape, the question (Restart / Keep it / Esc), Stock machine, demos, the picture tape, Pause, F9/Tab/Esc, palette keys, focus, long errors, saved file name, failed start (blocked ROM), speed page links.
- Existing page checks were kept. Changes were mostly renames, plus a "yes" helper for the new question.

SCREENSHOTS
- Looked at: dark 1024x600 sheet (machine, demos, memory, video, pi, compare), dark 1366x768, and dark and light of the Video tab at 1024x600, 1366x768, 800x600 and 390x740.
- Found and fixed: a palette that did not render at all, a clipped cost line, a wrapped "Compare with" label.
- Not looked at again after the last fix: light mode in all tabs; the other sizes (1920, 1280, 941, 800, 390 drawer) were only checked by the tests; the 900 More menu; the long-error and start-failure shots.
- All in /tmp/claude-1000/-home-charlie-day-Projects-2068-Hardware-IDE/6b7d7d00-e905-4dc1-ac99-fce464274ff2/scratchpad/newui/s/ (copied from out/ui/ after the last layout run, including start-failure.png, long-error-390.png, picture-tape.png), e.g. a.png, dark-1024x600-look-video.png, light-390x740-drawer-machine.png.
- Sharpness crops, 4× enlarged: .../newui/crop-1024x600.png and .../newui/crop-1366x768.png.

SHARPNESS RESULT
- At 1024x600 the picture box is 672x504, about 1.05× of 640. At 1366x768 it is 896x672, 1.4×.
- Both look slightly soft but even: strokes are uniform, with no broken letters, and legible. The "1982" and © are clean.
- 1024x600 is the softer of the two, because it is smoothed down from a double-size copy by only 5%.
- Whole multiples are crisp: a test shows exactly 640x480 gives no in-between colours.
- Hi-res (512-column) content at an odd step (n=3, which is 1.5×) will be uneven; I did not test that.
- This is the owner's call. Option: use the whole multiple below and leave a margin.

NOT DONE OR UNCERTAIN
- Nothing tried on a Pi 400.
- Not checked: Firefox, headed Chrome, real native menu popups, touch, high-density screens, full screen, drag and drop, sound, gamepad.
- The sharpness of hi-res modes was not looked at. Performance of the double-draw per frame on a Pi is unknown. In headless Chrome it keeps real time and "to spare" was about 9-13×.
- 8x: the page test still passes, but the headless check here is not a real desktop.
- demos/basic-move has no button. Load… and Open… share one picker.
- The "Not started" wait is 8 s and "rest" is 3 s; those numbers are guesses.
- A multi-part tape whose stages are more than 3 s apart would be reported "Loaded" early.
- The bridge-flake fix is by reasoning; the original failure could not be reproduced.
- Test timing: page takes about 3 minutes against its 5-minute limit.
