# Handoff: what comes next (owner, 2026-12-07)

## Where it stands (2026-12-09, after steps P, Q, R, S, T)
- **Built, Opus-reviewed, pushed:** `*sprites` (P), keyboard registers `@key`/`*keys` (Q), the Showcase demo (R; owner:
  "very good"; sound drops on the Pi fixed: cut 5 ms, gap 0 over 90 s), window `INPUT #`, `LPRINT`/`LLIST` into a file
  via `OPEN #3,"c:log"`, network `INKEY$ #` that does not wait (S), and step T (`STEP_T_PLAN.md`): F9 lab on the Pi,
  full machine at power-on, remembered setup, the Network screen with a root helper, Update from GitHub releases with
  signing and factory fall-back, a GitHub Actions workflow that builds the card to a DRAFT.
- **Pi 400 card (owner's working card):** has `5823efa` (T0 and the lab; no helper or data partition there).
- **Nothing of T1/T2 has run on a Pi, or on GitHub.** First trial: write a new image to the spare card.
- **Card image:** `out/pi-image/ts2068-804f28bca028.img.xz` is the OLD public image (built by the owner's `sudo`, 28
  checks pass), before T1. A new one comes from GitHub (workflow `card.yml`, manual run) or `sudo bash
  tools/pi-image-build.sh`.
- **Owner's decisions made:** published image may include the Timex ROMs; signing key stays on this computer
  (`~/.config/ts2068/signing/`, no passphrase: copy it somewhere safe); publishing only on the owner's word.
- **Next:** (1) the owner's go to run the workflow once as a private draft; (2) spare-card trial of the T1/T2 image
  (`PI_TRIAL_CHECKLIST.md`, `docs/PI_QUICKSTART.md`, `docs/RELEASING.md`); (3) Pi 400 hardware words (pins) wait.

## Earlier (after step N)
- **Networking (step N) is built, reviewed twice and pushed** (`NETWORK.md`, `NETWORK_END_REVIEW.md`): `w:` reads the
  web, `n:` links machines, the "Network" demo.
- **Network demo between two computers (`b610c53`):** this computer and the Pi 400 over Wi-Fi, both start orders: worked
  (`NETWORK.md`, "Demo and speed").
- **The Pi powers on as the setup saved from the lab (`c6b8fe8`).** Owner: "The Pi should power on with the setup
  selected from the lab and be built from that." Lab "Save machine", then `node tools/pi-kit.mjs machine`. Tried on the
  Pi with a trial `*` commands setup from a cold restart: worked; that setup was then removed. **The owner's setup is on the card** (2026-12-08: `*` commands, 4x, 512K, SCLD 2, Pi hardware);
  the Network demo ran on it against this computer (keys sent remotely). The card image build does the same (`tools/pi-image-build.sh --machine FILE`; built, not yet run as root).
- Found: the Pi's browser storage is read-only (overlay), so settings chosen on the Pi are lost at power-off.
- The owner said the typed test they were asked for works.
- Demo text: the Network caption shows `OPEN #5,"w:": INPUT #5;LINE a$`; Speed at 1x says the faster speeds are in the
  browser lab (owner chose rewording).
- `page` and `pi-demos` now run alone. `--everything` on this work: 109 of 112; the 3 failures were from the new demo
  text, fixed, then those and the affected tests passed (`--everything` not rerun whole).
- **Pi 400:** network on. On `6fa6389` the `network` and `speed` demos ran at 100%, no throttling
  (`measurements/pi400-demos-network-speed-2026-12-08.md`). The Network demo's web part read the public file there.
- The bridge printed a BrokenPipeError traceback when the page dropped a link poll; fixed in `2154524`. Not yet checked
  on the Pi that it is gone.
- The public site (GitHub Pages) publishes `main`.
- Owner decided: no check for newer ROM and demo files (caching stays as it is).
- Owner's: the two-window typed test (`NETWORK.md`), the `*store`/`*fetch` typed test on the Pi.
- Choices Claude made in step N that the owner has not objected to or confirmed: `NETWORK_PLAN.md` (R) marks,
  `NETWORK_MID_REVIEW.md`, `NETWORK_END_REVIEW.md`.
- **Start here: `RUNBOOK_NEXT.md`.** Item 2 (DMA to devices) skipped by the owner (`STEP_O_REVIEW.md`).
- The earlier open items are in `HANDOFF_PI_CARD.md`, "Other open items" and "Owner's".

## Order (agreed)
1. **Networking, by channels, and linking machines as Sinclair did** (`MACHINE_PLAN.md` 4.9). Design first, then an
   Opus review of the plan. Settle: names for the web and for another machine, long addresses, what `INPUT #` and
   `MOVE` do with a web file, how two machines connect in the browser, Pi 400 and FPGA, and what a downloaded program
   may reach (`PI_HARDWARE.md`). `CHANNELS_STUDY.md` has the Sinclair and QL forms.
   **Planned and reviewed 2026-12-08 (`NETWORK_PLAN.md`); Done 2026-12-08.**
2. ~~DMA to and from devices~~ **skipped** (owner, 2026-12-08). Was: **DMA to and from devices** (owner, 2026-12-08): files first (`MOVE`, `SAVE`, `LOAD`; the Z80's byte loop limits `MOVE`
   today), then network copies. The DMA's place 3 is kept for devices; nothing is designed behind it.
3. **A word that moves many sprites from a table** in one statement (owner, 2026-12-08). Not designed.
4. **Keyboard registers.**
5. **Window input:** `INPUT #n` and `INKEY$ #n` on a window (both report J today). With it,
   **printing to a file** (owner, 2026-12-07): `LPRINT` and `LLIST` into a file. Not designed; redirecting the stock
   printer stream is not checked.
6. **Showcase demo** (owner, 2026-12-07): sprites, 256 colours, smooth scrolling and both sound chips at once, using
   what is built (no new hardware). It explains itself on screen. Not designed; check it runs at full speed on the Pi.
7. **Pi card build** (`HANDOFF_PI_CARD.md`, `PI_CARD_BUILD_PLAN.md`), once the parts above are in.
8. **Hardware words for the Pi device** (pins, clock, temperature; later I2C, SPI, mouse). Serial is on hold (owner, 2026-12-07; modern
   machines have no serial port; a USB-carried serial channel was discussed).

Other channel items noted as "later", not placed in the order and not checked against the code: borders and drawing in
a window; placing the stock view (`*stockscreen`).

Other "wow" ideas, not agreed: a two-player game over the link; sampled sound fed by DMA; raster effects ("copper").
