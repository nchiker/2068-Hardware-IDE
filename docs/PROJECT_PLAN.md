# TS2068 Hardware Lab: project plan

Written 2026-11-28 from a review of `TS2068 Hardware Simulator.md` (the spec), the Leap IDE source
(`~/Projects/Leap-IDE`), the TS2068 Technical Manual (local text copy) and `~/ts2068-debug`.
Written before any code. Current state: `STATUS.md`.

**Owner's direction (2026-11-28):** this is for fun. The main goal is to play "what if" with the hardware,
which could lead to a successor machine built in emulation or by other modern means. A working TS2068 is
available. Josef Jelínek has given permission to use TSRun (as reported by the owner).

Marks used below: **[V]** verified by me in the named source; **[N]** taken from the owner's existing notes,
not re-checked; **[A]** my assumption or inference; **[?]** unknown.

## Verdict

The idea is sound and buildable by one person with agents, but not as the spec describes it. The spec is a
chat-generated wish list: its technology choices (Rust/WebAssembly, React, worker) solve a speed problem that
does not exist, its first milestone is the picture rather than the machine, and it never says how a "redesigned
ULA" is actually written. The owner already has most of the hard-won knowledge (a working TS2068 emulator in the
browser, three-emulator comparison tooling, hardware notes, the manual). The plan: a plain-JavaScript,
no-build-step simulator with its own bus-cycle-timed Z80 and a small device interface, proven headless against
existing emulators first, then a compact page where hardware is chosen from short lists.

---

## 1. Critical review of the spec

### Sound
- Device-oriented core with the stock TS2068 as the reference machine, kept separate from the UI.
- RAM size and CPU address space are separate; a banking device decides what the Z80 sees.
- Video device produces a frame for a standard display; display code does not change with the chip.
- Clocks as a subsystem: a faster CPU must not speed up video or the sound chip.
- Deterministic runs; versioned JSON machine files; regression tests so a new device cannot break the stock machine.
- Build the original machine before experiments.

### Hardware claims checked against the Technical Manual

Manual: `~/Projects/LeapG/docs/TS2068_Technical_Manual.txt` (text of the 401-page PDF; the same PDF the spec links).
Manual statements are documentary, not measured on hardware.

| Spec claim | Finding |
|---|---|
| CPU "approximately 3.58 MHz" (section 2 table) | **Wrong, and contradicts the spec's own section 7.** 3.528 MHz = 14.112 MHz / 4 [V manual 2.1.3.1, 2.1.8.2]. 3.579545 MHz is the colour burst frequency [V manual, video specifications] |
| 14.112 MHz master, 3.528 MHz CPU (section 7) | Correct [V]. Also: sound chip clock = master / 8 = 1.764 MHz; line = master / 896 = 224 T-states; 262 lines; 60.1145 Hz [V manual 2.1.6, 2.1.8.3] |
| ROM 24 KB, RAM 48 KB | Correct: 16K HOME ROM at `$0000-$3FFF`, 8K EXROM in the Extension bank [V manual 2.1.4]; RAM `$4000-$FFFF` |
| Memory map picture: "`$2000-$3FFF` Home RAM", "`$4000-$7FFF` Video RAM" | **Wrong.** `$2000-$3FFF` is HOME ROM. `$4000-$7FFF` is ordinary RAM that holds the display files (`$4000-$5AFF`, second file `$6000-$7AFF`) |
| Eight 8 KB chunks; Home, Extension and Dock banks | Correct [V manual 1.1, 2.1.8.1]. Port `$F4` bit n moves chunk n out of HOME; port `$FF` bit 7 picks EXROM (1) or DOCK (0) [V manual 2.1.13.5] |
| SCLD generates the CPU clock and stops it on contention | Correct in principle: "the CPU clock is stopped in the high state" when the CPU addresses the display RAM while video needs it [V manual 2.1.8.2]. **The exact pattern is not in the manual** [V: searched] |
| "All three original display modes" | Manual lists four selections on `$FF` bits 0-2: normal, second display file, "hi res graphics" (8x1 colour), 64 column (512x192); others "unpredictable" [V manual, port FF table p.49] |
| Joysticks | Through the AY's I/O port A [V manual 2.1.6]; not a separate interface chip |
| "Z80B @ 7.16 MHz" | Doubtful twice. Z80B is the 6 MHz part (8 MHz is Z80H) [A: from memory, datasheet not checked]. And 7.159 MHz does not divide from the 14.112 MHz crystal; the natural turbo steps are 7.056 and 14.112 MHz [A] |
| "Native TS2068 tape formats rather than Spectrum" | Misleading. TSRun loads ordinary TAP/TZX files through the stock ROM loader [V TSRun README]; no separate format is needed |
| "ZEsarUX as the primary qualification reference" | **Wrong for timing.** ZEsarUX runs the TS2068 with the 48K Spectrum frame (69,888 T instead of 58,688) [N `docs/ARCADE_HARDWARE_NOTES.md` section 3]. Good for paging, screens and stepping; not for frame timing |
| NMI | Unused on the stock machine, available on the expansion connector [V manual 2.1.3.2.1] |

### Wrong or unsupported engineering claims
- **"Avoid putting the emulation engine in JavaScript."** Measured today: TSRun (plain JS) runs the stock ROM at
  2,388 frames/s with video and 4,302 without, in Node 24 on this laptop (i7-10610U): **40x and 72x real time** [V].
  Rust/WebAssembly would add a toolchain and a build step for no need.
- **Per-device "advance(master_ticks)" for every tick.** Stepping every device every tick is slow and unnecessary.
  Lazy catch-up (devices run to "now" only when touched or when an event is due) gives the same results; TSRun
  already does this for video and sound [V `tsrun/machine.js` `videoRunTo`, `renderSound`].
- **"Compatibility determined by actual device specifications."** That means electrical and timing data nobody will
  enter. What can be built: a few declared rules plus an empirical check (does the stock ROM boot, do the tests pass).

### Contradictions
- First milestone is the motherboard picture; the spec then warns against spending time on the picture.
- "Not a fork of an existing emulator" and "reuse proven CPU and emulation technology".
- Tailwind + React + Vitest + Cargo for a solo developer whose working projects are all no-build-step.

### Over-scoped (cut or defer)
Z180 and eZ80 (each is a new emulator plus on-chip peripherals); "experimental CPUs" and a CPU interface that
assumes no Z80; SD, IDE, DMA, coprocessors; visual wiring of components; motherboard illustration; community
hardware library; six file extensions; tablet layout; WebGL "advanced video"; "any Z80 computer" platform.

### Missing
- **Licences**: of the emulator code to reuse, and of the Timex ROMs.
- **How a custom chip is authored.** "Custom ULA: user-defined video architecture" has no mechanism behind it.
- **What the stock ROM does on changed hardware** (see risks).
- A definition of "accurate" and who the judge is when emulators disagree.
- Whether a real TS2068 is available for measurements.
- How software for new hardware gets written and loaded (assembler, symbols).
- Debugging banked memory (an address is bank + chunk + offset, not 16 bits).
- Running untrusted "community" device code safely.

### Hardest technical risks

| # | Risk | Why it matters | Answer in this plan |
|---|---|---|---|
| R1 | Configurable bus vs speed | Every memory and port access goes through a device table | Spike A measures it. 40x headroom today makes this likely fine [A] |
| R2 | Bus-cycle timing | Contention, wait states and a faster CPU beside unchanged video all need the time of each bus cycle, not each instruction. TSRun's Z80 counts per instruction and keeps no MEMPTR [V `tsrun/z80.js` 138-163, 1127] | A new Z80 core with a timestamp on every bus cycle (phase 1) |
| R3 | No ground truth for TS2068 timing | Contention pattern, interrupt latching and `$FF` read-back are unknown on hardware [N]; the three emulators disagree [N contention `CONTRACT.md`] | Make contention a labelled, switchable model; record what each oracle is trusted for (spike D). **Largely measured 2026-11-28** |
| R4 | ROM compatibility when hardware changes | Faster CPU: ROM tape loops and BEEP are CPU-timed, so tape breaks and pitch doubles. More RAM: the ROM never uses it. New video: the ROM knows only SCLD modes | Rules: every video device resets into SCLD mode 0; tape uses a ROM trap or a clock drop; extra RAM is for new software. A "boots stock ROM" test per preset |
| R5 | Expressing a "redesigned ULA" | A GUI cannot define a video chip | A device is a small JS module with a fixed interface (section 2, D5). Spike C proves it with a toy 256-colour device before anything depends on it |
| R6 | Scope | The spec is several products | A first release that is useful with four choices (section 4) |

---

## 2. Recommended scope and architecture

**Product in one line:** a browser page that runs a TS2068 built from a short list of devices, lets you swap
or re-parameterise them, shows the resulting memory map, and compares how the same program runs on two machines.

| # | Decision | Reason | Spec? |
|---|---|---|---|
| D1 | Plain ES modules, no build step, no npm; JSDoc types with optional `tsc --noEmit` | Measured speed is ample; matches Leap IDE and TSRun; agents work best in one language with instant runs | Departs (Rust/WASM, React, Tailwind) |
| D2 | Core has no DOM and runs in Node unchanged | The headless tests are the project's backbone | Agrees |
| D3 | Own Z80 core, timed per bus cycle, Z80 only. Faster CPUs are a clock setting | R2: TSRun's CPU is timed per instruction, which permission does not change. Excellent public test vectors exist | Departs (Z180, eZ80, generic CPU cut) |
| D4 | Time is counted in integer ticks of 28.224 MHz (twice the oscillator, so an 8x CPU fits; changed 2026-11-28 from 14.112; stock T-state = 8 ticks). The CPU drives; devices catch up lazily; a small event queue holds the next interrupt and frame end | Exact integer clock ratios; proven pattern; no per-tick loop | Refines "master-tick scheduler" |
| D5 | A device is a JS module: `reset`, `runTo(t)`, memory regions it maps, ports it decodes, optional `irq`, `nextEvent`, `saveState`/`loadState`, and declared parameters. The bus is the Z80 bus and is implicit; devices are not "wired" | The smallest thing that can express a bank controller, a second AY and a new video chip | Departs (no visual connections) |
| D6 | Three levels of change: (1) parameters (clock, RAM size, ROM image, contention model); (2) pick a built-in device per slot; (3) user-written device module, later | Levels 1-2 cover most of the spec's examples; level 3 is where real invention happens and needs the interface to be stable first | Narrows "Custom ULA" |
| D7 | A machine is JSON: schema version, slots (CPU/clock, memory, video, sound, dock, extras), parameters, ROM hashes. One file type (`.ts2068.json`); ROM/DCK/TAP keep their usual extensions | Fewer formats, existing tools still work | Departs (six extensions) |
| D8 | Compatibility = declared rules per device plus a real boot test, shown as one line ("Boots stock ROM: yes / no, because ...") | Honest and testable | Replaces the "compatibility engine" |
| D9 | Contention is a switchable model on the stock video device: **measured** (default, from the owner's machine, see `ACCURACY.md`), Fuse, or none. Updated 2026-11-28 | Benchmarks depend on it, so the choice must be visible | New |
| D10 | Main thread first, paced by audio as TSRun does; worker only if profiling asks for it | A frame costs under 1 ms; a worker adds message plumbing for nothing | Departs |
| D11 | UI: one screen, no scrolling. Left: slots (one row each, a drop-down and at most two settings). Centre: the TS2068 screen. Right: tabs Memory map / Debug / Benchmark. A generated block diagram replaces the motherboard picture | Owner's preferences; the diagram is driven by the config for free | Departs |
| D12 | Nothing to set up: ROMs bundled (subject to decision O2), machines auto-saved in IndexedDB, presets in a drop-down, Load buttons for DCK/TAP/ROM | "The app manages setup itself" | Agrees |
| D13 | Oracles: the manual for documented facts; TSRun, Fuse and ZEsarUX as cross-checks, each for what it is trusted for; real hardware last word when available | R3 | Corrects the spec |
| D14 | Own git repo for this folder (it is currently an untracked folder inside the `~/Projects` repo [V]) | The owner's other projects each have their own | New |
| D15 | The FPGA build may use GPL-3.0 code (owner, 2026-12-17). The simulator, app and docs stay MIT; our own HDL is MIT; each GPL part is a marked, credited file (`CREDITS.md`); each bitstream released goes out with its full source. No GPL-2.0-only code, no locked bitstreams | Lets the build reuse proven parts (NextNano's SDRAM controller and HDMI, JT49) instead of rewriting them; the repo is public anyway | New |

Not in scope until the first releases are in use: other CPUs, storage devices, DMA, motherboard art, wiring
editor, community library, tablet layout, an in-browser assembler (use SjASMPlus, which is installed [V]).
"TS3068" is not a feature; it is a preset that becomes possible once levels 1-3 exist.

**What the first enhanced video device should be** [A, owner to confirm in O6]: SCLD-compatible at reset, plus
one new mode selected through an unused port, reading from its own video RAM. That is enough to prove the path
from "new chip" to "software written for it" without disturbing the ROM.

---

## 3. Reuse map (Leap IDE and Arcade)

"Opened" = I read at least the relevant part; "listed" = I saw the file and rely on its description elsewhere.

| What | Path (under `~/Projects/Leap-IDE` unless absolute) | Use here | Caveat |
|---|---|---|---|
| TS2068 machine: paging, port decode, beam-following raster, tape detection | `tsrun/machine.js` (opened: 1-60, 300-390, 485-505, 885-980, 1140-1190, 1356-1412) | Reference design and **differential oracle**. Memory map logic is 20 lines and matches the manual | No LICENSE file; GitHub reports `license: null` for `josef-jelinek/TSRun` and the fork [V]. Reuse rests on the author's permission (O1): credit Josef and record the permission |
| Z80 | `tsrun/z80.js` (opened: 1-255, function list) | Oracle for instruction results. Not suitable as the core: instruction-level timing, no MEMPTR (its own comment at 1127) | Same |
| AY, tape, DCK parse, WebGL screen, audio worklet | `tsrun/ay.js`, `tape.js`, `dock.js`, `screen.js`, `sound.js`, `sound.worklet.js` (listed; behaviour from `tsrun/README.md`, opened) | Reuse directly, with credit: about two phases of work saved [A] | Same |
| Stock and Leap ROMs | `tsrun/roms/` + `tsrun/roms/README.md` (opened) | Stock pair for the reference machine; Leap ROMs as a fully free alternative | Stock ROMs: "partially released by Amstrad free for non-commercial purposes and partially abandon-ware" per that README. Leap ROMs are MIT (owner's) |
| Hardware facts with confidence grades and a real-hardware checklist | `docs/ARCADE_HARDWARE_NOTES.md` (opened) | Starting point for the accuracy table; its section 7 is the hardware checklist | Agent-gathered; it says "spot-check before relying" |
| Three contention models side by side, timing harness | `arcade/spike/ray-eval/contention/CONTRACT.md` (opened top), `harness.asm`, `run.mjs`, `fuse.mjs`, `zesarux.py` (listed) | Basis for spike D and the timing probes | Emulator models only |
| Headless TSRun runner | `arcade/tools/xemu/tsrun-run.mjs` (opened top) | Pattern for running a DCK for N frames and dumping the display file | Owner's code |
| Same scenario on Fuse and ZEsarUX | `arcade/tools/xemu/*-fuse.sh`, `*-zesarux.py`, `*-compare.mjs` (listed) | Pattern for cross-emulator screen comparison | Owner's code |
| Emulator host: frame loop, audio pacing, pause / step / watch hook | `src/emulator.js` (opened top), described in `docs/DEBUGGER.md` (opened top) | Pattern for the page host and the debugger hook | Owner's code; tied to Leap profiles, so copy the pattern, not the file |
| Debugger panel | `src/debugger.js` (listed; 453 lines) | Registers, memory, Z80 breakpoints are generic there | Owner's code |
| PC keyboard to TS2068 matrix | `src/pc-keyboard.js` (listed; 110 lines) | Reuse nearly as is | Owner's code |
| IndexedDB project store, DOM-free, with a Node stand-in | `src/arcade-store.js` (opened top), `tests/fake-idb.mjs` (listed) | Model for the machine store | Owner's code |
| Headless Chrome page tests, no npm | `tests/browser-lib.mjs` (opened top), `tests/browser-smoke.mjs` (listed) | Reuse for page smoke tests | Owner's code |
| Node test style against real ROMs | `tests/rom-checks.mjs` (listed), `docs/TESTS.md` (opened top) | The house style: one `node tests/x.mjs`, named checks, PASS/FAIL count | Owner's code |
| Module worker pattern, cache-busting import map | `src/arcade-check-worker.js` (opened top), `tools/stamp-modules.py` (described in `CLAUDE.md`) | Needed on GitHub Pages; worker pattern if D10 changes | Owner's code |
| Conventions | `CLAUDE.md` "Coding Conventions" (opened): ES2020 modules, `"use strict"`, functions over classes, constants for addresses, one CSS file, themes via CSS variables | Adopt unchanged | |
| ZEsarUX controller | `~/ts2068-debug` (README opened; MIT, owner's) | Stepping, registers, paging state and screen hashes from ZEsarUX 13.0 for functional comparison | ZEsarUX itself is GPL: use as an external program only. Wrong frame length for timing [N] |
| Fuse 1.9.1 and its Z80 test set | `/usr/local/bin/fuse`, `~/fuse-build/z80/tests/tests.expected` (found, not opened) | Timing oracle with the right frame length [N]; extra CPU vectors | GPL: read test data from that path at test time, do not copy into the repo |
| Technical Manual | `~/Projects/LeapG/docs/TS2068_Technical_Manual.txt` and `.pdf` | Hardware authority | Documentary |

Not reusable: `ide.js`, `studio.js`, the language profiles, the editor. This project has no source editor.

---

## 4. Phased plan

Sizes: **S** about one agent session, **M** two to four, **L** five or more. Every phase ends with tests that
run with one `node` command, and a short `docs/STATUS.md` update.

### Spikes first (throwaway code, kept in `spike/`)

| Spike | Question | Deliverable | Exit criterion | Size | Needs |
|---|---|---|---|---|---|
| A | Does a device-table bus with per-cycle timestamps stay fast? | A minimal bus (region table per 8K chunk, port list) driving a stub CPU loop or TSRun's Z80 locally, timed in Node and headless Chrome | At least 10x real time with video in Node and 5x in Chrome on this laptop. Below that: revisit D1/D10 | S | - |
| B | Can the new Z80 be verified cheaply? | Test runner for a public per-instruction vector set (SingleStepTests `z80` is the intended one [?: licence and format to confirm]); 20 opcodes implemented | Those opcodes pass on registers, flags, cycle count and bus activity | S | - |
| C | Can a replaced video chip be expressed in the D5 interface? | Interface written down in two pages; a toy 256-colour device and a 30-line Z80 program for it | Stock ROM still boots with the toy device in place; the program shows 256 colours; no core change was needed to add it | M | A |
| D | Who is right about timing? | `docs/ACCURACY.md`: one row per fact (frame length, interrupt point, contention, `$FF` read, AY clock), with the manual, TSRun, Fuse, ZEsarUX and the chosen default | Every row has a default and a label (documented / emulator consensus / unknown); a candidate contention pattern derived from the manual's "one fetch pair every 1.134 microseconds" (4 T-states) is written down [A] | S | - |

Any spike may reshape sections 2 and 4; stop and update this plan if A or C fails.

### Build phases

| # | Phase | Deliverables | Exit criterion | Size | Needs |
|---|---|---|---|---|---|
| 0 | Repo and ground rules | Own repo, `CLAUDE.md`, `docs/STATUS.md`, licence and credits note with Josef's permission recorded | Repo set up locally; the owner is asked before anything is pushed to GitHub | S | - |
| 1 | Z80 core | `core/z80.js` with a timestamp per bus cycle, undocumented flags, MEMPTR, IM 0/1/2, NMI, HALT, EI delay | All vectors of spike B pass; ZEXALL passes; instruction results match TSRun over 10 million instructions of the stock ROM | M | B |
| 2 | Stock machine, headless | Bus, clock, memory device (HOME/EXROM/DOCK, `$F4`/`$FF`), SCLD video (modes 0, 1, 2, 6, border, frame interrupt, `$FF` bit 6), keyboard | Stock ROM reaches the copyright screen; display file identical to TSRun's at fixed frames; with contention off, PC and T-state trace identical to TSRun's for the boot | M | 1, A, D |
| 3 | Sound, joystick, dock, tape | AY and beeper, joysticks on AY port A, DCK loading, TAP by ROM trap and by real edges, adapting TSRun's code into the D5 interface | Three of the owner's Arcade cartridges give the same display files as TSRun at scripted frames; AY register write log identical; a TAP loads | S-M | 2 |
| 4 | **Release 0.1: the stock machine in a page** | Screen, sound, keyboard, Reset, Pause, Load DCK/TAP/ROM, auto-save | Headless Chrome smoke test: boots, a key appears on screen, sound is produced | S-M | 3 |
| 5 | **Release 0.2: first usable lab** | Machine JSON v1 and presets; slots panel; CPU clock 3.528 / 7.056 / 14.112 MHz; contention model selector; live memory map (follows `$F4`/`$FF`); Benchmark tab running one program on two machines and showing simulated time side by side, with host speed shown separately | Stock ROM boots in every preset; at 2x clock a CPU-bound benchmark takes half the simulated time within 1% while frame rate and AY pitch are unchanged; machine file round-trips | M | 4 |
| 6 | Debugger | Registers, disassembly, breakpoints, step, memory viewed by bank and chunk, port write log, beam position | A breakpoint in EXROM code stops there with the right bank shown; test drives it headless | M | 5 |
| 7 | Memory options | Paged RAM expansion device (64K to 1 MB behind a port-latched pager); save states | A test program writes and reads every page; stock ROM still boots; save, load, continue gives identical frames | M | 5 |
| 8 | Enhanced video device | The device chosen in O6, its two-page programmer's note, one demo program | Boots stock ROM in compatible mode; demo's frame hash is stable; benchmark compares the same drawing task on SCLD and the new device | M-L | 7, C |
| 9 | Sound options | Second AY, as the first added sound device | A demo plays on both chips; stock ROM still boots; the stock AY's register log is unchanged | S | 7 |
| 10 | User-written devices | Load a device module from a file, run it isolated, parameter form generated from its declaration | A device written only from the interface document (by an agent that has not seen the core) works on first load | L | 8 |

**Order after 0.2: 7, 8, 9, 6, 10.** The owner's what-if priority is processor speed (in 0.2), memory,
graphics, then sound. New hardware is the fun part, so it comes before the full debugger. Pull
phase 6 forward if writing test programs for the new devices gets painful.

**First usable release is 0.2 (after phase 5).** It already answers real questions ("how much faster is the ray
caster at 7 MHz; how much does contention cost") with four choices on screen. Everything after it is additive.

**Agreed rules for new hardware.**
- **FPGA feasibility is required** (owner, 2026-11-30; replaces "real chips, FPGA, or emulation only"). The wording
  of the rule is in `CLAUDE.md`. Devices built earlier have not been rechecked against it.
- Each new device ships with a ready-to-run demo and a speed test, written by the agent: the owner picks it and
  runs it. Owner-written assembly can be loaded too. Teaching Leap or Arcade to use new hardware is a separate,
  later project.

Later, unplanned: ROM-visible bank expansion in the style the manual sketches (the ROM reserves table space for
eleven "proposed expansion banks" [V manual 3.3.2]; how the ROM would drive them is not researched [?]);
storage devices; a TS3068 preset; share links.

**Later items from the owner (2026-11-29), after first seeing memory and video:**
- **Redesign the UI at some point:** it is getting busy (D11's one screen with side panels now holds seven machine
  menus and four tabs). Not now. Until then, keep the one-screen rules and avoid adding controls without need.
- **Direction (owner, 2026-11-29): concentrate on features you can reach from BASIC with the extension ROM.** New
  work is judged by what a person can type. This puts Timex banking and the rest behind it until the owner says
  otherwise.
- **Expand the demos** going forward. Today: memory banks, SCLD 2 colours, BASIC `MOVE`, and the Pi pins (parked).
  Which new ones is not decided.

---

## 5. Test and accuracy strategy

1. **CPU, in isolation.** Public per-instruction vectors (every opcode, registers, flags, cycles, bus activity),
   then ZEXALL, then Fuse's Z80 tests read from the local Fuse build. Runs in seconds; run on every change.
2. **Differential against TSRun.** Same ROM, same inputs, contention off: compare PC, registers and T-states at
   every instruction for the boot and for scripted cartridge runs. First divergence is printed with a short
   trace. This is the main regression net for phases 2-3. Expect and document deliberate differences (MEMPTR
   flags, timing inside instructions).
3. **Golden frames.** Display file and attribute dumps at fixed frames for the stock ROM, the Leap ROMs and a
   few Arcade cartridges, compared with TSRun; selected ones also with Fuse and ZEsarUX using the existing
   `xemu` pattern and `ts2068-debug screen-hash`.
4. **Timing probes.** Small cartridges that measure one thing (frame length in T-states, interrupt to first
   pixel, contended versus uncontended loop) and leave the number in RAM. Run on this simulator, Fuse and
   ZEsarUX; results go in `docs/ACCURACY.md`. The same code, as tape programs, runs on the owner's TS2068.
5. **Configuration invariants.** For every preset and every built-in device: stock ROM boots; changing the CPU
   clock leaves frame length and AY pitch unchanged; save-state round trip; same inputs give the same frame
   hashes twice (determinism).
6. **Device tests.** Each non-stock device ships with its own test program and expected result, and is labelled
   in the UI as "invented" (cannot be verified against hardware), as the spec asks.
7. **Page smoke tests** in headless Chrome for boot, input, sound and the slots panel.

Accuracy labels shown to the user, per fact: **documented** (manual), **emulator consensus**, **unknown**.
What cannot be claimed today: cycle-exact agreement with a real TS2068. No hardware measurement exists in any
of the owner's notes [N]. For a what-if project this does not block anything: measure when convenient.

### Measuring on the real TS2068 (optional, any time after spike D)

No test equipment is needed. The video chip and CPU run from one crystal, so the frame interrupt is the ruler.
A probe waits for an interrupt (`HALT`), counts passes through a loop of known length until the next one, and
prints the count on screen. The owner loads it, photographs the screen and sends the photo.

| Probe | Method | Tells us |
|---|---|---|
| Frame length | Count a loop running above `$8000`; refine with short padding delays | T-states per frame (manual implies 224 x 262 = 58,688) |
| Contention cost | Same loop run from `$4000-$7FFF` and from above `$8000`; compare counts | How much the video chip slows the CPU |
| Contention pattern | After `HALT`, delay N T-states, make a run of contended accesses, time it; sweep N | Where in each line the delays fall |
| Port `$FF` and interrupt during `DI` | Read and print; hold `DI` across a frame, then `EI` and see if one fires | Two open facts |

**Use the existing probe first:** ts2068-p4's `q10probe` (see `ACCURACY.md`) covers most of this table, apart from
interrupt-during-`DI` and `$FF` read-back. Run it as an outside tool; its GPL code and tape stay out of this repo.

Each probe is run first on Fuse, ZEsarUX and this simulator, so the real machine's numbers can be compared at
once. Loading: the owner types programs in today and is willing to try tape audio from the laptop's headphone jack to
the TS2068's EAR socket. Prove that first with a tiny one-line program, before building any probe [A: expected
to work]. Fallback: short probes typed in as BASIC with the machine code in DATA lines. As a sanity check on the absolute
speed, a BASIC program can count about 10 minutes of frames against a stopwatch.

---

## 6. Owner decisions (all answered 2026-11-28)

| # | Decision | Recommended default |
|---|---|---|
| O1 | TSRun permission | **Answered:** Josef gave permission. Keep a copy of the message (scope: reuse, changes, redistribution, public repo). A LICENSE file in TSRun would settle it for everyone |
| O2 | Ship the stock Timex ROMs with this app | **Agreed:** Yes, same files and notice as Leap IDE, non-commercial, with a Load ROM button; the MIT Leap ROMs are the fallback default if you prefer to ship nothing with unclear rights |
| O3 | Public repo and GitHub Pages, MIT licence for the new code, own repo for this folder | **Agreed:** Yes to all, as with the other Leap projects |
| O4 | Real TS2068 | **Answered:** the owner has a working one. Timing probes are optional (section 5); how to load programs onto it is still to be confirmed |
| O5 | Main purpose | **Answered:** playing "what if" with the hardware, for fun, possibly leading to a successor. Swapping hardware matters most; accuracy needs to be good enough for fair comparisons, and labelled. No motherboard picture for now |
| O6 | What the first enhanced video chip should do | **Agreed:** SCLD-compatible at reset plus one new mode: 256x192, 16 colours per pixel from its own video RAM, no colour clash. Small, clearly useful, easy to compare with the SCLD |
| O7 | Name | **Agreed:** "TS2068 Hardware Lab" (the folder can stay `2068-Hardware-IDE`) |

---

## Not verified

- TS2068 contention pattern, whether a frame interrupt is latched during `DI`, and what `$FF` reads back on real hardware.
- ZEsarUX's 69,888 T frame and Fuse's contention model: taken from the owner's notes, not re-read in their sources.
- TSRun's `ay.js`, `tape.js`, `screen.js`, `sound.js`: not opened; quality judged from its README and `machine.js`.
- Speed in a browser (only Node was measured), and speed of the proposed device bus (spike A).
- Licence and format of the per-instruction Z80 vector set; the Z80B / Z80H speed grades.
- Legal status of the stock ROMs beyond TSRun's own note.
- How the stock ROM's expansion-bank table was meant to be used.
- The spec's linked web pages other than the manual were not opened.
