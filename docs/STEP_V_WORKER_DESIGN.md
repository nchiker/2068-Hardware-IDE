# Step V, item 4: the machine in a Worker (design, 2026-12-09; for an Opus review BEFORE any building)

Why: `docs/HANDOFF_NEXT.md` "Opus review of the whole Pi setup". On a Pi 400 the machine runs on the page's one main thread,
together with drawing, keys, the F9 panel, the bridge's polling and the page's own garbage collection. Measured there:
4x holds (frame about 10.4 ms of the 16.6 ms), 8x cannot (18-20 ms a frame), and an overloaded main thread stops
answering keys. A Worker (a) gives the machine a core of its own (the Pi 400 has four), (b) keeps keys, F9 and drawing
alive when the machine is too slow, (c) is the seam where a faster core (WASM) can be put in later. It does NOT make 8x
possible by itself: one frame is still one thread's work.

## What was measured here (this PC, Node 24; the Pi 400 is about 7 times slower) and what it says about WASM
`node --cpu-prof`, self time, the stock-ROM idle at 4x: `step` 26%, `block3`+`block0`+`prefixCB`+`imm`+`pop`+`push`+`read16`
about 23% (all the Z80 core), `paintSpan` (video) 11%, `runFrame` 6%, `bus.write`+`bus.read` 7%. Screen hammer at 8x: `bus.wait`
(contention) 16%, `paintSpan` 15%, Z80 (`blockLoad`, `step`, `prefixED`) 30%, `beforeWrite` (video catching up before a
write) 9%, `bus.read` 6%. So the Z80 alone is 45-50%; the bus (memory, contention, video catch-up on each access) is
the rest and cannot be separated from it: every instruction touches the bus several times. A WASM Z80 that calls back
into JavaScript for each memory access would lose its gain at the boundary; a useful WASM core must own the Z80, the bus,
memory and the video painter together (and call out only for the devices behind ports: sound chips, the SCLD 2 command
engine, storage, net, Pi). That is a rewrite of `core/`, not a swap of `core/z80.js`. Not part of this step.

## The design

### The split (decision D1)
The **Worker owns** everything under `core/` and every host the core calls synchronously: `machineFor(...)` and the machine,
the typing queue (it is frame-timed: `applyTyping`, `KEY_FRAMES`), the joystick bits as the machine sees them, the pretend
Pi / bridge host (`bridge-host.js`, `fetch` works in a Worker), the disk host and its backing (`disk-host.js`; IndexedDB
works in a Worker), the net host (`link-host.js`, `web-host.js`; `fetch` and `BroadcastChannel` work in a Worker), frame
pacing, `workMs`, and the frame's RGBA.
The **main thread keeps** everything that needs the DOM or a user gesture: `pc-keyboard.js` (key events), gamepads
(`navigator.getGamepads` is not in Workers), the canvas drawing and `present()`, the AudioContext and the worklet node
(created on the page), the F9/lab panel and its tabs, the files panel, the settings and `store` (localStorage/IndexedDB
handle for settings), the status line, `say`, and `ask`.

### Messages (one module, `app/machine-host.js`, plain functions that take a `post(message, transfer)` and give back
`receive(message)`; the Worker file `app/machine-worker.js` is a 20-line shell over it)
- main -> worker: `build {slots, roms, files, settings}` (also the reset/rebuild), `keys {matrix[8], added[8], newKeys[..],
  quietShift}` sent on change only, `type {chords}`, `joy {bits}` on change, `reset`, `hold {on}`, `pause {on}`, `speed/contention
  {..}` (the live changes `setSlots` makes), `insert {kind, bytes}` (tape, cartridge) and `eject`, `volume/mute` are NOT sent
  (sound is on the main thread's node), `query {id, what}` and `command {id, what, args}` for the lab (below), `giveBack
  {buffer}` for a drawn frame's buffer, `sound {need}` (see D2), `box {w,h}` only if drawing moves (D3).
- worker -> main: `frame {buffer (transferred RGBA), width, height, frames, workMs, status bits (tape state, base speed,
  paused...)}`, `reply {id, value}`, `event {what}` for things that change the UI (a demo's `joyAside` ended, a tape
  load finished, a hardware switch), `pins {...}` (at 10 Hz while the lab's Pi tab is open), `say {text,isError}`.

### Pacing and sound (decision D2)
Today the sound queue sets the pace (`soundWantsFrame`), with `pump()` on the main thread's refresh. In the Worker: the
Worker keeps the queue's own model (`queuedSamples`, `queuedAt`, `lowSamples`, as `sound.js` does) and runs a frame
whenever it is below the low mark, using a timer in the Worker (`setTimeout` 0-4 ms or a `MessageChannel` pulse; Workers have
no rAF). The audio worklet's `need` messages should reach the Worker without touching the main thread: the main thread
creates a `MessageChannel`, sends one port to the worklet (one new message type in `sound.worklet.js`: `attach {port}`, a small
marked change to TSRun's file as `sound.js` already has one) and the other to the Worker; chunks go Worker -> worklet with the
buffer transferred, and `spent` buffers come back the same way. If the review prefers no change to TSRun's worklet, the main
thread relays (adds a hop on the main thread; a long main-thread task then delays sound by that much, the queue's margin
being 2-8 frames).
Muting, volume, pan and `resetSound` stay on the main thread's node (they are gain and messages to the worklet). `hold`/`pause`
tell the Worker to stop producing and the worklet to pause (as now).
TURBO (tape loading, `?turbo`): the Worker runs ahead for `TURBO_MS` per slice, silently, as the main thread does now, and
posts one frame per slice.

### Frames to the screen (decision D3)
First step: the Worker posts each frame's RGBA (`machine.video.frame()`, 640x240 or 640x480 x 4 bytes) as a transferred
`ArrayBuffer` out of a pool of 3 (main gives each back after `putImageData`; a frame arriving while the main thread is
busy replaces the one not yet drawn, so a slow main thread drops pictures, never stops the machine). Main draws the newest
one on each refresh (`draw()` unchanged except where the pixels come from; this also removes the per-frame `new Uint32Array`
garbage, review item 6). Later, optional: `transferControlToOffscreen()` so the Worker also scales and draws and the main
thread only composites; not in this step.

### The lab panel (decision D5), the difficult part
`app/lab.js` reads the live machine directly (`app.machine()`): memory map and ports (`memoryMap(machine)`, `memory.f4`,
`video.portFF`), the added video (`machine.added.video`: test picture, set mode, shape, colours), `video.frame()` for the colour
count, `added.startup.seen`, the storage part's `ramInfo()`, the Pi tab's pins. Tests do the same through `lab.machine` (8 files,
about 75 uses, plus `lab.pi`, `lab.disk`, `lab.web`).
Design: **one module, two ways to load it.** `machine-host.js` is transport-agnostic. The page loads it **inline** (on the main thread, the
host called directly, `lab.machine` is the real machine, every existing test works unchanged) or **in the Worker**
(proxied: the lab's reads become async `query` calls, answered with a plain-data snapshot: the memory map, the ports, the
video mode and colour table, the RAM disk figure; its actions become `command`s: `setMode`, `testPicture`, `refresh`). The panel is
refreshed 2-4 times a second, so a snapshot per refresh is enough; nothing reads the machine every frame except `updatePins`
(made a pushed message). Inline is used: by the page tests (fast, synchronous), when a Worker cannot start (file:, a
browser without module Workers), and under `?inline`. The Worker is used by default in the app and on the Pi.
Risk the reviewer should weigh: a test run inline does not run the shipped path. Mitigation: a worker-mode set of page tests
(typed keys, frames per second, F9 stays alive while the machine is overloaded, sound gap, rebuild on a slot change) and the
owner's typed test is run in worker mode.
Compare (two machines, A and B, and the benchmarks) and the boot check make their own machines on the main thread now
and stay there (they hold the machine on screen with `hold`); the Worker only has to stop and say so.

### What does not change
`core/` (no DOM, still runs in Node unchanged; `machine-host.js` imports it and is itself DOM-free, so Node tests can drive
it with a fake `post`), the sound code's marks and `sound-margin.js`, `pc-keyboard.js` (it writes to a matrix; in worker mode
the matrix is a main-side copy that `keys` ships on change).

### Step-down (item 1) in this design
The Worker measures `workMs` (machine work + frame copy) and reports it with each frame; the page decides (median over
10 s, per session, never saved, shows "running 4x (8x chosen, too fast for this computer)") and sends `speed`.

## Questions for the review
1. Is the split right? Anything the core calls synchronously that I put on the main thread by mistake (or the reverse)?
   Check `core/net-part.js`, `core/storage-part.js`, `core/pi-part.js` and the hosts in `app/` for calls that need an answer
   in the same instruction (a Worker cannot ask the main thread and wait without SharedArrayBuffer + Atomics, which needs
   cross-origin isolation headers that GitHub Pages cannot send; the Pi's bridge could).
2. D2: direct worklet <-> Worker port (small marked change to TSRun's worklet) or relay through the main thread? How does the
   queue model (`queuedSamples`, `queuedAt`, `need.remain/received/time`) move to the Worker without `performance.now`
   skew or `context.currentTime`, which a Worker cannot read (`AudioContext` is not in Workers)?
3. D3: frames as transferred buffers with a pool of 3, newest wins. Right, or draw in the Worker with an OffscreenCanvas now?
4. D5: "one module, two ways to load it" and the inline mode kept for tests: is the cost (two paths, tests not on the shipped
   path) worth it against converting every test to the async proxy? Or is a different seam better?
5. Typing, joystick and key state: any timing change that a program could see (a key now reaches the matrix a message later)?
   Does `?second`, `?turbo`, the Keys demo's `joyAside`, `hold`, and Compare keep working?
6. Hosts and life-cycle: `pagehide` for the bridge host and BroadcastChannel in a Worker; the disk host's write-behind and
   what happens to unsaved files when the page closes; two windows (`?second`) each with its Worker.
7. A Worker on the Pi's Chromium (kiosk, 4 GB, no swap): memory per Worker, three frame buffers (1.2 MB each at 640x480),
   startup time, and the effect on the `--disk-cache`/tmpfs limits of item 3.
8. Is there a smaller first step that gets most of the value (for example: Worker only runs frames and sound and the lab
   panel stays on a main-thread copy that is rebuilt only when the panel is open)? Is the design a good seam for the WASM core
   later (the question above about what a WASM core must own)?
9. What would you build and test first, and what is the order of parts so every part leaves the page working?
