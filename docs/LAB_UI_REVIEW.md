# Lab interface reviews and the approved layout (2026-12-01)

## The approved layout (owner, 2026-12-01: "that panel position works for me, I like all the changes")
Mock-up: `docs/lab-ui-mockup.html` (open it in a browser; nothing is emulated). **Built in the real lab on 2026-12-01** (see `STATUS.md`); this file keeps the reviews.
- One tabbed panel, full height, **on the left**: Machine, Demos, Look (Memory, Video, Pi), Compare. At 600 pixels
  wide or less it goes below the picture, behind **Lab**.
- Top buttons over the picture, one height, in joined groups: Load/Eject, Reset/Pause, sound/joystick/keys/full
  screen. At 900 wide or less the last group is under **More**.
- One-line status bar. Nothing above a control changes height when a choice changes.
- Machine: ROM; Processor and Video delays (**no speed preset menu**: it only set those two); Memory, Video, Extras;
  a fixed-size box saying what differs from stock; Stock machine, Save, Open.
- Memory: the four real sizes, on Machine and on Look > Memory, with one square for each added 8K bank.
- Video: Resolution, Colours, Test picture, Stock picture, **Red/Green/Blue sliders**, palette.
- Compare: says what it does; machine A (yours) against machine B (a 48K stock machine with another speed or video
  delays); one sentence and two bars, shorter is faster. How fast the computer simulated it goes in a lesser place.

**The mock-up's limits:** sample pictures, a stock memory table, shortened program descriptions, made-up Compare
numbers. The Pi pins, the live colour count, the followed-writes count and the memory port line are not in it; they
must fit in the real panel. Its last two versions were not tested or screenshotted: test narrow windows, dark mode and
every control when building. Palette squares cannot be reached by keyboard in it. Its picture scaling (sharp to a
whole multiple, then smoothed down) still needs the owner's eye.

**Behaviour to fix when building** (the mock-up only imitates some): load results are never reported; a menu change
erases a typed program without warning; `demos/scld2-picture.tap` is loaded with `LOAD ""` and shows nothing; Tab
goes to the 2068, so the controls cannot be reached by keyboard.

---

The two reviews below are kept as the Sonnet agent wrote them, on the lab **before D1** (commit `e926891`), in
headless Chrome; the main session did not re-check them, apart from two screenshots at 1024x600. Their screenshot
paths were in temporary storage and are not saved. Neither tried a Pi 400.

---

## Review 1: use
**UI review of commit e926891.** I ran it from a `git archive` snapshot in headless Chrome (Playwright's cached copy), served on localhost. I changed nothing in the repo. "Seen" means I observed it in that browser; "code" means I inferred it. The page logged no errors in normal use. The only error logged was from the startup failure I forced.

S = `/tmp/claude-1000/-home-charlie-day-Projects-2068-Hardware-IDE/6b7d7d00-e905-4dc1-ac99-fce464274ff2/scratchpad/uishots`

## Findings, worst first

1. **The message line reports progress and never reports the result.** Seen.
   - "Loading x.tap: the app types LOAD "" for you." stays blue after the tape is done.
   - A classic tape under Leap shows "BAD TAPE VERSION" on the 2068. The app still says "Loading...", and the tape stays "(ready)".
   - "Cartridge, tape and your own ROMs are out." stayed through later ROM and speed changes. See `app/main.js:35,208`.
   - Fix: say "Loaded" when done. Say when a tape has not started after a few seconds. Clear old messages on the next action.
   - `S/leap-classic-tape.png`, `S/memory-demo-done.png`

2. **`demos/scld2-picture.tap` cannot be loaded the obvious way.** Seen.
   - The app types `LOAD ""`, which runs through the whole tape and shows no picture. It did this with both the classic and the * commands ROM. There was a red border with classic; I did not look at the commands screenshot.
   - Reset leaves the tape "(done)", so `*load "" screen` has nothing left to read. Loading the file again types `LOAD ""` again.
   - Code suggests one workaround: press Reset before the tape starts. The tape then stays "(ready)". I saw that state, but did not complete a picture load that way.
   - Fix: detect a screen-only tape and type the right command, or just insert it. Add Rewind, or have Reset rewind (`app/main.js:200-208`).
   - `S/picture-tape-end.png`, `S/picture-tape-commands-end.png`

3. **Keyboard users cannot reach any control.** Seen.
   - After four Tabs, focus was still on the page body, because Tab goes to the 2068 (`app/pc-keyboard.js:163,199`). This is intended for typing, but there is no way out.
   - By code, palette squares are `<i>` elements and cannot get focus (`app/lab.js:177`).
   - Fix: give one documented key that moves focus to the toolbar, and make the swatches buttons.

4. **A ROM menu opened and closed with no choice keeps focus.** Seen in headless only; check on a real desktop.
   - After click then Esc, focus stayed on ROM. One ArrowDown switched to "* commands" and rebuilt the machine.
   - By code, typing then goes to the menu (`app/main.js:347`, `app/lab.js:73`).
   - Fix: return focus to the 2068 when a menu closes or the picture is clicked.

5. **One menu change erases the typed program without warning.** Seen: I typed `10 REM`, changed Memory, and got the boot screen with no message.
   - By code, ROM, Video, Extras, Eject and every demo do the same (`app/main.js:238-246`).
   - The warning is only in tooltips, and the ROM tooltip does not mention it.
   - Fix: say "Machine restarted" every time, and confirm if the user has typed since boot.
   - `S/program-typed.png`, `S/program-after-memory-change.png`

6. **No clear way back to a stock machine, and the labels mislead.** Seen.
   - Eject keeps the * commands ROM, 128K and SCLD 2. README.md says Eject "goes back to a plain machine".
   - Preset still reads "Stock TS2068" with all that fitted, because presets cover only speed and delays (`core/config.js`, `presetFor`).
   - Save machine names the file after that preset. I got `twice-as-fast.ts2068.json` with SCLD 2 and Pi fitted.
   - Demos leave their hardware fitted. By code it is remembered between visits.
   - Fix: add a "Stock machine" button, rename Preset to "Speed preset", and name saved files after the real machine.
   - `S/after-eject.png`

7. **Pause makes other actions look broken.** Seen.
   - A tape loaded while paused says "Loading..." and never moves. Demo buttons do unpause (`app/main.js:264`); file loads do not.
   - Test picture while paused says "Test picture drawn", but the screen does not change (`app/main.js:158`, `app/lab.js:312`).
   - Typing while paused does nothing, and only small footer text and the button say it is paused.
   - Fix: unpause on load, redraw after lab actions, and put "Paused" over the picture.
   - `S/tape-while-paused.png`, `S/testpicture-while-paused.png`

8. **Compare results go stale and become false.** Seen: after switching this machine to 2×, it still said "Twice as fast is 2.00× as fast as this machine".
   - Fix: clear results when any choice changes, or name both real machines in the result (`app/lab.js:286`).
   - `S/compare-stale.png`

9. **Narrow windows: Lab covers the picture.** Seen.
   - At 800×600 only a middle strip shows.
   - At 390 wide the picture is fully covered and the Machine menus are cut off. It stays open after pressing a demo.
   - The footer cuts off error text ("...16K (HOME) or 8K (…"), with no way to read the rest (`app/app.css:101-107,113`).
   - At 941×700 the two panels leave the picture only 383 px wide, with large empty bands.
   - Fix: one drawer at a time that closes after a demo, let errors wrap, and raise the breakpoint.
   - `S/labopen-800x600.png`, `S/labopen-390-after-demo.png`, `S/err-390.png`, `S/first-941x700.png`

10. **The Video tab mixes a calculator with controls.** Seen.
    - With a "Not built yet" resolution, Test picture and Demo are disabled although Demo ignores the menus. BASIC demo stays enabled (`app/lab.js:218`).
    - "Colours: 256" sits beside "Colours now: 2".
    - "Writes followed" is unexplained.
    - Fix: label the menus as a cost estimate and never disable Demo.
    - `S/video-not-built.png`

11. **First run and demos give little guidance.**
    - Seen: the message line is empty. Demos are hidden under the Memory and Video tabs. Two buttons are both called "BASIC demo" but do different things.
    - Seen: the colour demo waits for SPACE, but only the tooltip says so (`index.html:84`). With joystick mode on, Space does not type (the help line does say this).
    - Code: `demos/basic-move` and `pi-pins` have no button.
    - Fix: one visible "Demos" list with distinct names, and show "Press SPACE" in the message line.

12. **Speed page.** Seen: it works. Code: the app has no link to it, and it has no link back. Its row names ("screen hammer + contention") are jargon. Fix: link both ways and use plain names. `S/speed-done.png`

13. **Pi pins.** Seen: after a click the pin reads "5 — (wired)" whether wired low or high until a program makes it an input (`app/lab.js:263-266`). With Pi not fitted, 26 dead buttons look live. Fix: show "wired 0" or "wired 1", and disable the buttons. `S/pi-fitted.png`

14. **Startup failure.** Seen with one ROM blocked: it shows "Could not start: Failed to fetch", with empty menus, a black screen and normal-looking buttons. It names no file and gives no next step. Code: opening `index.html` as a file would likely give no message at all. `S/start-failure.png`

15. **Smaller points.**
    - Wording (seen): "this computer has 15.8× to spare", "No cartridge", "$F4/$FF" and "Delayed" are a lot for the first screen. Loading shows a speed like "1565%".
    - Load… and Open… open the same picker (code, `app/main.js:436`).
    - Toggle labels such as "Sound: on" and "Arrows: cursor keys" can read as state or action.
    - Contrast (seen): body text looks readable in light and dark. Empty memory-bank squares are very faint, especially in dark. I did not measure ratios. Palette squares get tiny at 1024×600, and at 941×540 the Video panel scrolls (408 px in 363).
    - Accessibility (code): tabs have no `aria-controls` or tabpanel roles and no arrow keys. Bank details are tooltip-only. Lab has no pressed or expanded state.

## What works well
- It boots straight to the 2068 with no setup.
- At 1920×1080, 1366×768, 1280×650 and 1024×600 the main layout fits and the picture is large.
- All four demo buttons fitted their hardware and loaded in about 5 s. The colour demo advanced on SPACE.
- The bad-file errors for .txt, .tap, .json, .rom and .dck are in red and name the file.
- Dark mode looks clean.
- The help line changes with the ROM and joystick mode.
- Toolbar and lab buttons hand the keyboard back after a click.
- Compare and the speed page ran with clear progress or results.

## Not checked
- A real Pi 400 (not tried), the Pi bridge or real pins. 1280×650 and 1920×1080 only stand in for its desktop.
- Firefox or any headed browser, real native menu popups, a screen reader, or touch.
- Audible sound, full screen, drag and drop, gamepad.
- Loading your own valid ROM or cartridge, opening a valid machine file, persistence across reload, and `?appliance`.
- Slider and palette editing, and detailed Leap typing.
- I did not run the repo's tests.

My driver scripts are in `/tmp/claude-1000/-home-charlie-day-Projects-2068-Hardware-IDE/6b7d7d00-e905-4dc1-ac99-fce464274ff2/scratchpad/uidriver`.

---

## Review 2: looks and layout
**Visual and layout review of e926891.** I took 121 fresh screenshots in headless Chrome at 1× pixel density. They cover all seven sizes, light and dark, and every tab, with drawers open and closed at 940 px and below. I used two states: stock, and full (all parts fitted, test picture, Compare result). I looked at all of them as 28 combined sheets, mostly scaled down, plus three enlarged pixel crops. I changed nothing in the repo and did not run its tests.

`V` = `/tmp/claude-1000/-home-charlie-day-Projects-2068-Hardware-IDE/6b7d7d00-e905-4dc1-ac99-fce464274ff2/scratchpad/vis`

## Picture size (measured)

"Scale" is screen pixels per 2068 pixel. It is the same across and down, so shapes are not stretched.

| Window | Picture | Share of window | Scale | Both side panels, share of width |
|---|---|---|---|---|
| 1920×1080 | 1250×938 | 57% | 3.91 | 28% |
| 1366×768 | 808×606 | 47% | 2.53 | 39% |
| 1280×650 | 677×508 | 41% | 2.12 | 42% |
| 1024×600 | 466×350 | 27% | 1.46 | 53% |
| 941×700 | 383×287 | 17% | 1.20 | 57% |
| 800×600 (closed) | 571×428 | 51% | 1.78 | drawers |
| 390×740 (closed) | 370×278 | 36% | 1.16 | drawers |

## Findings, worst first

1. **The picture's pixels look uneven.** No tested size has a whole-number scale (`app/app.css:110-111`, nearest-neighbour).
   - At 1.46 and 1.20, strokes are 1 or 2 px at random. The letters in "1982" and the © look broken. It is mild at 2.53.
   - By arithmetic, below 640 px wide (1024, 941, 390) the 640-column canvas also drops columns. This matters for 512-wide modes. I did not test one.
   - Change: give the picture enough room first. Then draw at a whole multiple and smooth it down to fit, or offer an exact 2×/3× setting. Forcing whole numbers alone would shrink 808 to 640 and 466 to 320.
   - `V/sheets/pixels-1024x600.png`, `V/sheets/pixels-941x700.png`, `V/sheets/pixels-1366x768.png`, `V/stock-light-1024x600-memory.png`

2. **The side panels squeeze the picture while mostly empty (941–1280 wide).**
   - The panels are a fixed 232 + 306 px.
   - At 941×700 the picture is 17% of the window, with about 135 px empty bands above and below. At 1024×600 the bands are about 54 px.
   - From the CSS I estimate that at 940 wide the picture is about 700 px wide, against 383 at 941. I did not measure 940.
   - Change: show only one panel below about 1300 px, and let either panel fold away.
   - `V/stock-light-941x700-memory.png`, `V/stock-dark-1024x600-memory.png`

3. **At 390 wide, parts of the Machine drawer are lost.** This adds to the first review.
   - Each drawer is half the window, but the right one needs more and covers most of the left. About 80 px of the Machine drawer shows.
   - In the full state its content is 583 px tall in a 512 px box that cannot scroll (`app.css:30`). The warning is cut off and Save machine and Open are below the edge. In the stock state Save machine is cut.
   - The header takes 155 px (three rows of buttons). Header plus footer is 31% of the height.
   - At 800×600 the two drawers leave a thin strip of picture.
   - Change: one full-width drawer with a Machine tab beside the others, which can scroll. Keep the top bar to one row with a "More" button.
   - `V/full-light-390x740-memory.png`, `V/full-light-390x740-closed.png`, `V/stock-dark-800x600-memory.png`

4. **Menu text is clipped.**
   - At 941–1280 it shows "Classic + * comman", "8× · 28.224 MHz (exp" and "Raspberry Pi hardwa".
   - At 1366 and 1920 the 8× entry still ends "(experime".
   - Change: shorter labels ("8× 28 MHz", "Pi hardware"), with "experimental" in the note below.
   - `V/full-light-1024x600-memory.png`, `V/full-light-1920x1080-memory.png`

5. **Colour sends the wrong signals.**
   - On first load the only red is "delayed", which is normal behaviour but looks like an error. Red is also used for real errors and the speed caveat (`app.css:47,68`).
   - Blue means the selected tab, a message, "HOME ROM", an output pin and "in a slot".
   - In the full state the eye goes to the picture, then the red caveat. Nothing leads to the demos.
   - Change: keep red for failures, make "delayed" and caveats neutral or amber, make "HOME ROM" plain text, and keep blue for selection.
   - `V/stock-light-1366x768-memory.png`, `V/full-light-1366x768-memory.png`

6. **Dark mode leaves browser controls light.**
   - The Video scrollbar is a bright white bar, and slider tracks are near-white. `app.css` sets no `color-scheme`; `speed.html` does.
   - Change: add `color-scheme: light dark` to `:root`.
   - `V/full-dark-800x600-video.png`, `V/full-dark-390x740-video.png`

7. **Low contrast on shapes.** Text is fine. Ratios are calculated from the CSS colours, not sampled from pixels.

   | Pair | Light | Dark |
   |---|---|---|
   | Body text on panel | 16.9 | 13.0 |
   | Grey notes on panel | 6.1 | 5.9 |
   | Blue on panel | 5.8 | 6.6 |
   | Red on panel | 6.5 | 7.0 |
   | Disabled button text | 2.7 | 3.5 |
   | Button or menu border on panel | 1.46 | 1.40 |
   | Button fill on panel | 1.10 | 1.17 |
   | "Has data" against "in a slot" squares | 1.05 | 1.11 |
   | Amber "picture" squares on panel | 2.4 | 6.5 |
   | Picture's grey edge against its surround | 1.38 | 11.2 |

   - Buttons and menus are faint boxes, and empty memory squares nearly vanish, mostly in dark.
   - "Has data" and "in a slot" differ almost only in hue.
   - In light mode the picture's edge is weak. In dark mode the picture stands out well.
   - Change: borders near 3:1, a different mark (not just colour) for "in a slot", and a darker surround or thin frame in light mode.
   - `V/full-dark-1366x768-memory.png`, `V/stock-light-1920x1080-memory.png`

8. **The footer wastes height.**
   - It is 73 px: 10% of 768 and 12% of 600. With the top bar that is 122 px.
   - On first load its top line is blank, so there is an odd gap.
   - The most prominent footer text is "No cartridge · 100% · … to spare".
   - Change: one line holding the message, or short status when there is none. Put key help behind a "Keys" button.
   - `V/stock-light-1024x600-memory.png`

9. **The palette is sized by window height, not free space, and Video can scroll.**
   - Swatches are 13 px at 1920 and 1366, 10.6 at 1280×650, and 7.5 at 1024×600 and 800×600.
   - At 1920 there is a large empty area below, yet the palette stays 224 px wide.
   - In the full state Video scrolls at 800×600 (415 px in 393) and 390 (504 in 457).
   - Change: use the panel width, and shorten the text and buttons above it.
   - `V/full-light-1920x1080-video.png`, `V/full-light-1024x600-video.png`, `V/full-light-800x600-video.png`

10. **Grouping is unclear.**
    - ROM sits above Preset, although Preset only changes the two menus below it.
    - "ROM starts: yes" and the speed caveat float between Extras and Save. The caveat is far from Processor and pushes the buttons down.
    - Memory demo buttons sit under bank squares, so their position moves when memory is fitted.
    - On Video, the cost estimate, actions, live count and colour editor run together with no headings.
    - Change: groups headed Software, Speed, Hardware and Demos. Put each note under its control.
    - `V/full-light-1366x768-memory.png`, `V/full-light-1366x768-video.png`

11. **Controls are inconsistent.**
    - Buttons come in three text sizes (15, 14, 13 px).
    - Video's four buttons have unequal widths, and three wrap to two lines. "Run both" is full width; other actions are not.
    - On/off buttons look the same as action buttons.
    - Menu labels sit above the menus at 1366×768 but beside them at 700 px high or less (`app.css:90-94`). At 390×740 they are above.
    - Text uses five sizes from 12 to 16 px, with much 12 px grey. The Compare result is larger than the text around it, which does suit a result.
    - The centred palette breaks the left edge. The left panel has a heading and the right has none.
    - Change: two text sizes plus a heading size, one button size, a two-by-two grid on Video, and a switch style for on/off.
    - `V/stock-light-1366x768-video.png`, `V/stock-light-1280x650-video.png`

12. **Large screens have unused space.** At 1920×1080 the stock Machine content ends at 497 px of 958, and the tabs end at 239–419 px. The picture is large and nothing scrolls, so this matters least. It would allow Machine and demos to share one panel. `V/stock-light-1920x1080-compare.png`

## Suggested arrangement

Desktop:
```
+------------------------------------------------------------------+
| TS2068 Lab   [Load] [Reset] [Pause]  [Sound][Joystick][Full][Keys]|
+--------------------------------------------------+---------------+
|                                                  |[Machine][Demos]|
|                                                  |[Look][Compare] |
|               2068 PICTURE                       | Software: ROM  |
|         (all remaining width/height)             | Speed          |
|                                                  | Hardware       |
|                                                  | [Stock machine]|
|                                                  | [Save] [Open]  |
+--------------------------------------------------+---------------+
| one line: message, else short status            [hide panel >]    |
+------------------------------------------------------------------+
```
Memory, Video and Pi go under "Look". With one panel of about 300 px, I calculate the 1024×600 picture could be about 680×510 with a slim footer, enough for exact 2× (640×480). At 1366×768 it could be about 890×670. I did not build or test this.

Narrow:
```
+---------------------------+
| TS2068 Lab  [Load][Lab][..]|
|      2068 PICTURE (4:3)    |
| message / status           |
+---------------------------+
|[Machine][Demos][Look][Cmp] |  full width, below the picture,
|  one tab, scrolls if needed|  closed by default
+---------------------------+
```
In portrait the picture stays visible above the drawer. In a short landscape window, the drawer would be one side sheet with a close button.

## What looks good
- At 1920, 1366 and 1280 the picture is clearly the first thing you see.
- Panels did not overflow in the measured states at 941 wide and up. The 941×540 Video scroll from the first review still applies; I did not retest it.
- The 4:3 shape holds everywhere.
- Light and dark share one tidy style.
- The closed 800×600 view uses its space well.

## Not checked
- A real Pi 400, Firefox, headed Chrome, or pixel density above 1× (phones and scaled desktops will differ in findings 1 and 3).
- Open native menu lists, hover and focus looks, touch target sizes, and colour-blind simulation.
- Error and Paused looks at every size (see the first review), the speed page's layout at all sizes, `?appliance`, full screen, and landscape phones.
- 512-wide modes, Leap at every size, and pixel-sampled contrast.

The file names in `V` follow `{stock|full}-{light|dark}-{size}-{memory|video|compare|pi|closed}.png`. The combined sheets are in `V/sheets`.

---

## Outside opinion: ChatGPT (pasted in by the owner; summarised here)
It would keep the three columns and refine them: group the left menus in expandable sections; give each right-hand
tab one clear purpose (maybe a CPU tab later); let the picture fit, with 1x-4x, pixel-perfect and CRT choices and
resizable panels; group the toolbar; show the hardware profile. Its main idea: the left says what hardware exists,
the right inspects and experiments with it.

Main session, then: the picture already fitted the window; expandable sections would add clicks for seven menus; the
left/right idea and showing what is fitted were its best points. After review 2 the main session changed its advice
from keeping three columns to one panel.
