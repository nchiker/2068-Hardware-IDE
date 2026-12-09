# Step U: how a group member gets the lab (web and Pi), and the project's front page

Owner, 2026-12-09: "review the whole process of how someone gets this on the Pi and set up the GitHub to be like the 2068
Arcade and other Leap pages, with full info, interactive demo, etc. Members of the 2068 group should be able to start testing on
the web and on their Raspberry Pi's." Plan, then an Opus review of the plan **and** of the journey as it is today; the review's
"As reviewed" section wins over the text above it.

## Owner questions (defaults are used unless the owner says otherwise)
1. Keep the app at the site's root URL (`nchiker.github.io/2068-Hardware-IDE/`) and add the front page beside it
   (`start.html`)? **Default yes:** the URL, bookmarks and every test keep working.
2. Who sees the first image? Default: the draft release is tried by the owner on the spare card, then published; the group is
   pointed at the release page.
3. Where do group members report? Default: GitHub Issues with a "Pi trial report" form (needs a GitHub account); the owner may
   prefer the group's own channel (say which).

## The journey today (what a member has to do)
Web: open the site, the app runs in the browser. Nothing to install. Pi 400: download `ts2068-....img.xz` from Releases, write it
with Raspberry Pi Imager ("Use custom"), insert, power on, F9 for the lab, System > Network to join Wi-Fi, System > Update for
later versions. Gaps found while writing this plan (to be confirmed by the review): the README says "Release 0.2" and "nothing has
been tried on a Pi 400"; no page says where to start; the release text is a build log, not a how-to; no screenshots; no demo
links; nothing says how to report a problem or which version one has; the quick start says "Not tried on a Pi 400".

## Parts (one builder, each committed and pushed when its tests pass)
- **U1. README rewrite** in the shape of the Leap Desktop README: one-line what-it-is, a button row (Try it in the browser, Start
  on a Raspberry Pi, What it is / technical page, Demos, Download the card image, Design docs), a screenshot, status (what is
  built, what is tried on a Pi, said plainly), layout, credits, licence, "not affiliated" line. Old run-from-source text moves down.
- **U2. `start.html`** (plain page, no build, same look as the app): three big choices (In the browser; On a Raspberry Pi 400; With a
  keyboard-only 2068 view), the demos as **links that open the app with the demo running** (`?demo=ID` if the app has no such link
  yet, add it, and the demo explains itself as it already must), what the lab is (hardware ideas for a 2068 successor, FPGA-feasible),
  what has and has not been tried (Pi 400: the lab, F9, 4x, demos; not yet: Network, Update, real pins; FPGA: nothing built).
- **U3. Pi page `pi.html`** (or a section of start.html): the card journey with real screenshots, what to buy (Pi 400, 8 GB+ card,
  HDMI monitor), the Imager steps with the exact choices, power on, F9, Wi-Fi, update, factory key, what is kept, what is erased.
  Screenshots are made by a script from the running app (Chromium headless), not by hand, and listed in `docs/screens/`.
- **U4. Release text and version.** The workflow's draft notes become the how-to (link to pi.html, the SHA-256 of the image,
  what is new = the notes input, "Timex ROMs are inside" line, the Imager steps in 5 lines). The lab shows its version and
  release number (header or System tab) so a report says which build it was.
- **U5. Reporting.** `.github/ISSUE_TEMPLATE/pi-trial.yml` (version, card, what was tried from `PI_TRIAL_CHECKLIST.md`, what
  happened, photo) and `web-bug.yml`; links from the pages and the lab's Update screen.
- **U6. Site publish check.** Pages already publishes main; add a test that every link in README / start.html / pi.html resolves to
  a file in the repo or to a named external URL, and that the page names no private path, user, address or key.

## Not in this step
Signing and publishing a release (the owner's word), Pi 4/5, a custom domain, translations.

## What the review is asked
(1) Is the journey the shortest safe one for a member? What breaks for someone with no terminal, a Mac or Windows PC, a Pi 400
with an old bootloader, a 4 GB card? (2) Anything in the published image, release text or pages that must not be public (ROMs were
allowed by the owner; check keys, names, paths, the owner's Wi-Fi). (3) Is keeping the app at the root right? (4) What must be
true before the group is told (a first trial on the spare card, the factory-key path, update trial) and what the page must say
that is not yet tried. (5) Missing parts.

## As reviewed (Opus, 2026-12-09; this section wins over the text above)
Facts: the draft `card-2026-12-09` exists (image 715 MB packed, 5.80 GB unpacked, system partition 3.9 GB; 46 checks pass on
GitHub's runner, which cannot search for the owner's login, ssh key or Wi-Fi: only a run of `tests/pi-image.mjs` on the owner's
computer does). Order: **U4, U6 (widened), U2, U3, U5, U1 last** (the README links to the rest). Findings, ranked:
1. **Imager's "OS customisation" can break the card** (it edits `cmdline.txt` with `systemd.run=firstrun.sh`; with a read-only boot
   partition the edit is never removed: a restart loop is likely; untried). Try it on the spare card, or make the image ignore
   or undo it; the pages say **No** in bold until then.
2. **Publishing keeps the draft's title and "NOT signed yet" text**: RELEASING step 4 must replace both. Name the image
   `ts2068-release-N.img.xz` (the commit hash does not say which is newer). Every published release must carry
   `update.json` and `update.json.sig` or every card's Check fails; any other release is a pre-release.
3. **Private details already public** (Pages publishes all of main): `/tmp/claude-1000/-home-<login>-...` paths in
   `docs/LAB_UI_REVIEW.md`, `LAB_UI_BUILD_REPORT.md`, `STEP_D1_CODE_REVIEW.md`; the working card's user name and key file in
   `docs/HANDOFF_PI_CARD.md`, `STEP_T_PLAN.md`; a home network address in `docs/STATUS.md`; the owner's name as test data in
   `tests/store-words.mjs`; the owner's full name in `LICENSE` (also inside the image). U6 covers every published file and reads
   the names to search for from an uncommitted file. Removing the scratch paths, the home address and the name used as test data is done (2026-12-09); the Pi user name and key file name stay as they are the kit's own defaults; the name in LICENSE
   (an MIT notice) is the owner's decision.
4. Chromium may open only `127.0.0.1:8068`: links from the Pi's Update screen cannot open; show addresses as text. Consider
   "Save report to c:" (the c: drive is FAT32, readable on Windows and Mac).
5. Card: Imager accepts `.img.xz`; a 4 GB card is refused (unpacked 5.8 GB), 8 GB fits; no resize at first start (a 32 GB card
   leaves the rest unused; c: is 1 GB, settings 256 MB): the pages say so. The keyboard is fixed to US (UK/European Pi 400s
   mistype punctuation). Sound only through the monitor. Windows says "format disk?" twice (Cancel), a Mac "not readable"
   (Ignore). Suggest a second card (the first holds Pi OS). SHA-256 in the release text is optional (Imager and `.xz` check
   damage; no signature on the image itself).
6. U2: cut the keyboard-only choice; demo links need a click-to-start screen (sound needs a click) and "Chrome; needs a
   keyboard". U3: photos by the owner for the logo and boot screens; screenshots by script only for the browser app. U5: needs a GitHub account; the
   browser app shows no version (add it).
**Must be true before the group is told:** (1) the draft image passes the public lines of `PI_TRIAL_CHECKLIST` on the spare card;
(2) the customisation prompt is tried or guarded; (3) Network tried (Wi-Fi and cable) or the pages say untried; (4) `update.json.sig`
attached and title/text replaced; Update and Factory tried after a release 2, or labelled untried; (5) private details removed and
the LICENSE name decided; (6) README and quick start say what was actually tried; (7) issue forms exist and the report channel chosen.
