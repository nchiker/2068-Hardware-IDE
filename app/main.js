// The app: a TS2068 in a page, and the lab around it.
"use strict";

import { applyQueueMarks } from './sound-margin.js';
import { FRAME_HZ } from '../core/clock.js';
import { machineFor, stockConfig, makeConfig, configToText, configFromText, sha256, currentRom, leapNextNeeds, LEAPNEXT_NAMES, ROM_LABELS, MEMORY_LABELS, VIDEO_LABELS, EXTRAS_LABELS } from '../core/config.js';
import { createPcKeyboard, PROFILES, textChords, STOCK_SYMBOLS } from './pc-keyboard.js';
import { pasteChords, keyWait, createPaste, editLine } from './paste.js';
import { openStore } from './store.js';
import { createLab, machineName, DEMOS } from './lab.js';
import { createPretendPi } from '../core/pretend-pi.js';
import { createMouseCapture } from './mouse-capture.js';
import { createBridgeHost, RELEASED } from './bridge-host.js';
import { createDiskHost, indexedBacking, bridgeBacking, CAP_BYTES } from './disk-host.js';
import { createWebHost, webUrl } from './web-host.js';
import { createLinkHost, createNetHost } from './link-host.js';
import { createWindowTransport } from './link-window.js';
import { bridgeFetch, createBridgeTransport } from './net-bridge.js';
import { createFilesPanel } from './files-panel.js';
import { createStepDown, runningSpeed, SLOWER, START_SETTLE_SECONDS } from './step-down.js';
import { createSystem } from './system.js';
import { manualFor } from './manual-links.js';
import {
  initSound, pushSound, resumeSound, resetSound, soundIsRunning, soundWantsFrame,
  setSoundStateCallback, setSoundMuted, setSoundVolume, setSoundPaused,
} from './tsrun/sound.js';

const HOME_BYTES = 16384, EXROM_BYTES = 8192;
const BOOT_FRAMES = 200;                  // long enough for the stock ROM to be waiting at its prompt
const KEY_FRAMES = 6;                     // how long a typed key is held, and then released
const TURBO_MS = 12;                      // time per screen refresh spent running ahead while a tape plays
// ?turbo, for tests/demos-page.mjs only: run ahead like that all the time, with no sound.
const TURBO = new URLSearchParams(location.search).has('turbo');
const MAX_CATCH_UP = 4;
// ?nostep: never step the speed down (for measuring what this computer really does at the speed chosen).
const NOSTEP = new URLSearchParams(location.search).has('nostep');
const JOY = { ArrowUp: 0x01, ArrowDown: 0x02, ArrowLeft: 0x04, ArrowRight: 0x08, Space: 0x80 };

const $ = (id) => document.getElementById(id);
const canvas = $('screen'), context = canvas.getContext('2d');
// The frame as the machine draws it (640 wide, 240 or 480 high). The canvas on the page shows it, scaled to the box.
const frameCanvas = document.createElement('canvas'), frameContext = frameCanvas.getContext('2d');
frameCanvas.width = canvas.width; frameCanvas.height = canvas.height;

let machine, keyboard, image, bundledRoms, store, sfx = null;
let capture = null;                       // the PC's mouse as the 2068's (app/mouse-capture.js)
let paused = false, typing = [], typingWait = 0, joyHeld = new Set();
let pasting = null;                       // { job: from createPaste, skipped: note for the status line } while text is typed in
// The Keys demo needs the arrows: joystick mode is set aside while it runs, and the person's setting is not changed.
// null, or { quiet: whether the program has set the keyboard's $24 bit 0 yet }; when it clears it, the demo has ended.
let joyAside = null;
const joystickOn = () => settings.joystick && !joyAside;
let piHost, piPretend = true;            // what the machine on screen's Pi part talks to
let diskHost, filesPanel;                 // the files on c: (one for every machine built, so a rebuilt machine keeps them)
let webHost;                              // the network switch, and the web and the other machines behind it
let piAddress = '';                       // on the Pi: where it is on the network, shown at power-on and in the status line
let setupOn = false, setupKept = true;    // served by the bridge on the Pi (--setup): what is chosen is kept there (docs/STEP_T_PLAN.md)
let system = null;                        // the System tab (the Pi card), when the helper is there
let chosen = null;                        // the slots the person chose; a demo's own are not kept
let saving = Promise.resolve(), toldNotKept = false;
let secondRuns = null;                    // the demo a second machine is to run, after the Network demo here
// ?second: the second machine's window. It keeps nothing: its c: files and its choices go when it closes, so two windows
// cannot overwrite each other's.
const second = new URLSearchParams(location.search).has('second');
let roms, lab, held = false;              // held: the lab is using the processor, so the machine on screen waits
let workMs = 0;                           // smoothed time one drawn frame takes to run
let cap = null;                           // this visit's step down from a speed the computer cannot hold (never saved: the choice is kept)
let tickWork = 0, tickFrames = 0, pretendCostMs = 0;   // machine time of the frames made since the last drawing; pretendCostMs is for tests
const stepper = createStepDown({ frameMs: 1000 / FRAME_HZ });
const files = { cartridge: null, tape: null, homeRom: null, exRom: null };   // each { name, bytes }
// network: the switch. Off at first, kept by the browser, and in no machine file: only the tick on the panel sets it.
const settings = { volume: 100, muted: false, joystick: false, media: true, network: false, slots: stockConfig().slots };
const stats = { frames: 0, samples: 0, audible: 0 };

// One line at the bottom. A long one can be opened (click it) to grow upward over the picture; an error opens itself.
const say = (text, isError = false) => {
  const line = $('message');
  line.textContent = text;
  line.title = text;
  line.classList.remove('open', 'long');
  line.classList.toggle('error', isError);
  requestAnimationFrame(() => {
    const long = line.scrollWidth > line.clientWidth + 1;
    line.classList.toggle('long', long);
    line.classList.toggle('open', long && isError);
  });
};
let typedSince = false;                   // the user has typed on the 2068 since it last started
let watching = null;                      // a tape load whose end (or failure to start) is to be reported
const customRoms = () => files.homeRom !== null || files.exRom !== null;

// ---- the machine ------------------------------------------------------------------------------------

// What the keys mean follows the ROM in use. Your own ROM files are taken to be like the classic ROM.
const ROM_PROFILES = { 'leap-v2': 'leap', leapnext: 'leap', leapnextc: 'leapnextc' };
const profile = () => PROFILES[(!customRoms() && ROM_PROFILES[settings.slots.rom]) || 'classic'];
// LeapNext and LeapNext-C have no tape at all: they take no tape and the app types nothing for one.
const onLeapNext = () => Object.hasOwn(LEAPNEXT_NAMES, settings.slots.rom) && !customRoms();

// Both "Manual" links, for the ROM in use.
function showManual() {
  const manual = manualFor(settings.slots.rom, customRoms());
  for (const [id, label] of [['manual-top', manual.top], ['manual-link', manual.link]]) {
    Object.assign($(id), { textContent: label, title: manual.title });
    $(id).setAttribute('href', manual.href);
  }
}

function buildMachine() {
  endJoyAside();
  showManual();
  const chosen = bundledRoms[settings.slots.rom];
  // Your own ROM files never get the "*" commands: they are made for the stock ROM's own addresses.
  roms = customRoms() ? { home: files.homeRom?.bytes ?? chosen.home, ex: files.exRom?.bytes ?? chosen.ex } : chosen;
  piHost.pins(RELEASED);                    // whatever the old machine held
  webHost.reset();                          // whatever the old machine was fetching
  stepper.reset(START_SETTLE_SECONDS);      // a machine just started is slow for a while: judged only after the longer start-up settle time
  machine = machineFor({ ...settings.slots, speed: runningSpeed(settings.slots.speed, cap) }, roms, { piHost, storageHost: diskHost, netHost: webHost });
  if (files.cartridge) machine.insertCartridge(files.cartridge.bytes);
  if (files.tape) machine.tape.insert(files.tape.bytes);
  // A computer with a mouse plugs it into a machine that has the ports; a touch screen alone leaves it "no mouse".
  if (matchMedia('(any-pointer: fine)').matches) machine.added?.mouse?.plug();
  if (sfx) machine.sound.listen(sfx.context.sampleRate);
  keyboard = createPcKeyboard(machine.keyboard.matrix, { type: typeKeys, profile: profile(), device: machine.keyboard,
    takesF5: () => Boolean(document.fullscreenElement) || matchMedia('(display-mode: fullscreen)').matches });   // the kiosk is the latter
  typing = [];
  pasting = null;                           // it was typing into the old machine
  typedSince = false;
  if (lab) refresh();
}

// The person's choice (the tick, or the answer to a demo's question): nothing else turns the network on.
function setNetwork(on) {
  settings.network = on;
  webHost.setOn(on);
  $('network').checked = on;
  store.set('settings', settings);
}

// Another machine, in a window of its own, to send to and receive from. Linking needs the network and the "*" commands
// in both: the app sets them, once the person agrees.
function openSecondMachine() {
  if (webHost.status().on && settings.slots.rom === 'stock-commands' && !customRoms()) return openSecondWindow();
  ask('2nd machine needs Network and Classic + * commands. Set both? (restarts)', () => {
    if (!webHost.status().on) setNetwork(true);
    if (customRoms()) { files.homeRom = files.exRom = null; buildMachine(); remember(); }
    const notes = [];
    applySlots(withCommandNeeds({ ...settings.slots, rom: 'stock-commands' }, notes), notes);
    openSecondWindow();                     // in the click's own turn, or the browser would block the window
  }, () => {}, ['Set both', 'Not now']);
}
// The window reads the choices just stored: the browser's store answers in the order it was asked.
function openSecondWindow() {
  const address = new URL(location.href);
  address.searchParams.set('second', '');
  if (secondRuns) address.searchParams.set('demo', secondRuns);
  else address.searchParams.delete('demo');
  if (!window.open(address, 'ts2068-second', 'popup,width=900,height=700')) say('The browser would not open a window. Allow pop-ups for this page.', true);
}

// Press chords one after another (for [ ] \ and the function keys' commands).
function typeKeys(chords) {
  if (!typing.length) typingWait = 0;
  typing.push(...chords);
}

// A tape goes back to its start: after a load it would otherwise stay at its end.
function reset() {
  typing = [];
  typedSince = false;
  releaseKeys();
  machine.reset();
  webHost.reset();                          // the reset button empties the mailbox of "n:" (NEW does not)
  if (files.tape) machine.tape.insert(files.tape.bytes);
  if (sfx) resetSound(sfx);
  refresh();
}

// Type LOAD "" ENTER once the ROM has started, so a tape loads with no typing.
function typeLoad() {
  typing = [...profile().loadTape];
  typingWait = BOOT_FRAMES;
}
// A tape that holds only a screen (made by *SAVE "name" SCREEN) is read with *LOAD "" SCREEN.
function typeScreenLoad() {
  typing = textChords('*load "" screen\n', STOCK_SYMBOLS);
  typingWait = BOOT_FRAMES;
}
const isScreenTape = (bytes) => bytes.length > 21 && (bytes[0] | (bytes[1] << 8)) === 19 && bytes[2] === 0 && bytes[3] === 4;

// The clipboard's text typed on the 2068 (app/paste.js). Paced in emulated frames; reset, leaving the page and any key stop it.
function startPaste(text) {
  if (!text) return say('Nothing to paste: the clipboard has no text.', true);
  if (paused) return say('Paused: press Pause again, then paste.', true);
  const rom = customRoms() ? 'own' : settings.slots.rom, leap = profile() !== PROFILES.classic;
  // LeapNext's indent is left to its editor; LeapNext-C's is emptied, and the text's own is typed (a C "}" would sit too far in).
  const { chords, skipped } = pasteChords(text, profile(), { without: rom === 'leap-v2' ? '^' : '', trimIndent: rom === 'leapnext', tabStop: rom === 'leapnextc' ? 4 : 0 });
  const left = skipped.length ? ` ${skipped.length} skipped (cannot be typed): ${[...new Set(skipped)].slice(0, 8).join(' ')}` : '';
  if (!chords.length) return say(`Nothing to paste.${left}`, true);
  releaseKeys();
  typing = [];
  typedSince = true;
  pasting = { job: createPaste(machine, chords, leap ? keyWait(roms.home) : null, rom === 'leapnextc' ? editLine(roms.home) : null), left };
  say(`Pasting ${chords.length} keys. Any key stops it.${left}${leap ? '' : ' This ROM types keywords with single keys, so a listing does not arrive as written.'}`);
}

function cancelPaste() {
  if (!pasting) return false;
  const { job, left } = pasting;
  pasting = null;
  keyboard.releaseAll();
  say(`Paste stopped after ${job.sent} of ${job.total} keys.${left}`);
  return true;
}

const MAC = /Mac|iPhone|iPad/.test(navigator.platform);
const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'OS']);
// The browser's paste shortcut: left to the browser, which then sends "paste". Right Ctrl + V stays SYMBOL SHIFT + V.
const isPasteKey = (e) => (/^v$/i.test(e.key) || (e.code === 'KeyV' && !/^[a-z]$/i.test(e.key)))
  && !e.altKey && (MAC ? e.metaKey : e.ctrlKey && !keyboard.rightCtrlOnly);

function applyTyping() {
  if (pasting) {
    const { job, left } = pasting;
    if (!job.step()) return;
    pasting = null;                           // the last key is let go: the matrix is empty
    say(`Pasted ${job.total} keys.${left}`);
    return;
  }
  if (!typing.length) return;
  const matrix = machine.keyboard.matrix;
  if (typingWait > 0) { typingWait--; return; }
  // Each key: held for KEY_FRAMES, then released for KEY_FRAMES.
  typing.held = (typing.held ?? 0) + 1;
  matrix.fill(0x1F);
  machine.keyboard.added.fill(0x1F);
  if (typing.held <= KEY_FRAMES) for (const { row, bit } of typing[0]) matrix[row] &= ~(1 << bit);
  if (typing.held >= 2 * KEY_FRAMES) { typing.held = 0; typing.shift(); if (!typing.length) keyboard.sync(); }
}

function endJoyAside() {
  if (!joyAside) return;
  joyAside = null;
  showSettings();
}

function watchJoyAside() {
  if (!joyAside) return;
  if (machine.keyboard.quiet) joyAside.quiet = true;
  else if (joyAside.quiet) endJoyAside();
}

function readSticks() {
  let bits = 0xFF;
  for (const code of joyHeld) bits &= ~JOY[code];
  for (const pad of navigator.getGamepads?.() ?? []) {
    if (!pad) continue;
    const down = (i) => pad.buttons[i]?.pressed;
    if (pad.axes[1] <= -0.5 || down(12)) bits &= ~0x01;
    if (pad.axes[1] >= 0.5 || down(13)) bits &= ~0x02;
    if (pad.axes[0] <= -0.5 || down(14)) bits &= ~0x04;
    if (pad.axes[0] >= 0.5 || down(15)) bits &= ~0x08;
    if ([0, 1, 2, 3, 4, 5, 6, 7].some(down)) bits &= ~0x80;
  }
  machine.sound.joystick[0] = bits;
}

function runFrame({ show = true, hear = true } = {}) {
  applyTyping();
  readSticks();
  machine.video.videoOn = show;
  const started = performance.now();
  machine.runFrame();
  if (machine.added?.hwregs?.takeMenuAsked()) { reset(); say('Board menu asked for. The lab has none, so the machine was reset.'); return; }
  watchJoyAside();
  if (show) { tickWork += performance.now() - started; tickFrames++; }
  stats.frames++;
  const chunk = machine.sound.take();
  if (!chunk.n) return;
  stats.samples += chunk.n;
  const loudAt = (i) => [chunk.ula, chunk.a, chunk.b, chunk.c, chunk.a2, chunk.b2, chunk.c2].some((channel) => channel?.[i] > 0.01);
  for (let i = 0; i < chunk.n; i += 16) if (loudAt(i)) { stats.audible++; break; }
  if (hear && sfx && soundIsRunning(sfx)) pushSound(sfx, chunk);
}

// The canvas follows the frame: 240 rows, or 480 while the picture is 384 lines high (the shape on screen stays 4:3).
function draw() {
  const { width, height, rgba } = machine.video.frame();
  if (image.height !== height) {
    frameCanvas.height = height;
    image = frameContext.createImageData(width, height);
  }
  new Uint32Array(image.data.buffer).set(rgba);
  frameContext.putImageData(image, 0, 0);
  present();
}

// The picture is sharp up to a whole multiple, then smoothed down to the box: the frame is first drawn without
// smoothing at the next multiple of 320 across that is not smaller than the box, then smoothed to the box itself.
// (The box is measured in screen pixels, so a high-density screen gets its own pixels.)
const bigCanvas = document.createElement('canvas'), bigContext = bigCanvas.getContext('2d');
function present() {
  const box = $('tv').getBoundingClientRect(), density = devicePixelRatio || 1;
  const w = Math.round(box.width * density), h = Math.round(box.height * density);
  if (!w || !h) return;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const n = Math.max(2, Math.ceil(w / 320));
  if (w === 320 * n && h === 240 * n) {            // an exact multiple: no smoothing at all
    context.imageSmoothingEnabled = false;
    context.drawImage(frameCanvas, 0, 0, w, h);
    return;
  }
  if (bigCanvas.width !== 320 * n || bigCanvas.height !== 240 * n) { bigCanvas.width = 320 * n; bigCanvas.height = 240 * n; }
  bigContext.imageSmoothingEnabled = false;
  bigContext.drawImage(frameCanvas, 0, 0, bigCanvas.width, bigCanvas.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(bigCanvas, 0, 0, w, h);
}
// Draw again now. While paused, one frame runs first, so a change made in the lab (a test picture, a colour) shows.
function refresh() {
  if (paused && !held) runFrame({ hear: false });
  draw();
}

// ---- pacing -------------------------------------------------------------------------------------------
// With sound running, the sound card sets the pace: a frame runs when it needs more. Otherwise the clock does.

let last = performance.now(), owed = 0;
const tapePlaying = () => machine.tape.state === 'playing';
const tapeLine = () => (files.tape ? `${files.tape.name} (${TAPE_WORDS[machine.tape.state] ?? machine.tape.state})` : 'No tape. Load… takes one.');

// A computer too slow for the speed chosen (a Pi 400 at 8x runs 0.8 of real time) must still answer a key. Frames run only here,
// from the screen's refresh, and after the first one only while this refresh's FRAME_BUDGET_MS lasts (at most MAX_CATCH_UP
// frames): the rest of the time goes to the keys, F9 and the drawing. The sound asks only through the queue it keeps (soundWantsFrame), never by running
// frames itself (it did, and its calls piled up until the page stopped answering).
const FRAME_BUDGET_MS = 40;      // 9 gave one frame a refresh: a Pi at 4x (11 ms a frame, 30 refreshes a second) made 30 frames, not 50
function pump() {
  if (TURBO || paused || held || document.hidden || tapePlaying() || !(sfx && soundIsRunning(sfx))) return false;
  const start = performance.now();
  let n = 0;
  while (n < MAX_CATCH_UP && soundWantsFrame(sfx) && (n === 0 || performance.now() - start < FRAME_BUDGET_MS)) { runFrame(); n++; }
  return n > 0;
}

function tick(now) {
  const elapsed = now - last;
  last = now;
  let ran = false;
  if (!paused && !held) {
    if (TURBO || tapePlaying()) {
      // Loading: run ahead as fast as this refresh allows, silently, then show one frame.
      const until = performance.now() + TURBO_MS;
      while ((TURBO || tapePlaying()) && performance.now() < until) runFrame({ show: false, hear: false });
      runFrame({ hear: false });
      ran = true;
      owed = 0;
    } else if (sfx && soundIsRunning(sfx)) {
      ran = pump();
      owed = 0;
    } else {
      owed = Math.min(owed + elapsed * FRAME_HZ / 1000, MAX_CATCH_UP);
      const begun = performance.now();
      while (owed >= 1 && (!ran || performance.now() - begun < FRAME_BUDGET_MS)) { runFrame(); owed--; ran = true; }
    }
  }
  const drawBegan = performance.now();
  if (ran) draw();
  if (ran && tickFrames) {                    // what one frame cost on this computer, drawing included
    const cost = (tickWork + performance.now() - drawBegan) / tickFrames + pretendCostMs;
    workMs += (cost - workMs) * 0.05;
    if (watchingSpeed()) stepper.note(cost, tickFrames);
  }
  if (watchingSpeed()) { if (sfx) stepper.heard(sfx.stats.gap); }
  else if (programHoldsSpeed()) stepper.hold();        // the program's own speed, or a tape: set aside, not started over
  else stepper.reset();
  tickWork = 0; tickFrames = 0;
  lab.updatePins();
  checkWatch(now);
  showStatus(now);
  requestAnimationFrame(tick);
}

// A speed this computer cannot hold (a Pi 400 at 8x) is stepped down, one step at a time, for this visit only (app/step-down.js):
// the person's choice stays as it was and is what is saved. Looked at only while the machine is on screen and running as chosen:
// not paused or held, not loading a tape, not hidden, not with the lab open (its drawing costs time the machine on its own would not).
const labIsOpen = () => document.body.classList.contains('open') || document.body.classList.contains('labopen');   // the drawer, or F9 on the kiosk
const pageIsWatchable = () => !NOSTEP && !paused && !held && !document.hidden && !TURBO && !labIsOpen() && sfx !== null && soundIsRunning(sfx);
const programHoldsSpeed = () => pageIsWatchable() && (tapePlaying() || machine.bus.base < machine.bus.speed);   // Showcase sets its own speed and loads from tape
const watchingSpeed = () => pageIsWatchable() && !tapePlaying() && machine.bus.base >= machine.bus.speed;
function stepDownIfSlow() {
  const lower = SLOWER[machine.bus.speed];
  if (!lower || !watchingSpeed()) return;
  const why = stepper.verdict();
  if (!why) return;
  const from = machine.bus.speed;
  cap = lower;
  machine.setSpeed(runningSpeed(settings.slots.speed, cap));
  stepper.reset(true);
  say(`${from}× is too fast for this computer (${why}): running ${lower}×. Your choice stays ${settings.slots.speed}×.`);
}

let shownAt = 0, shownFrames = 0;
const TAPE_WORDS = { ready: 'waiting', playing: 'loading…', blocked: 'loading…', done: 'finished', empty: 'empty' };
function showStatus(now) {
  if (now - shownAt < 500) return;
  const speed = Math.round((stats.frames - shownFrames) / ((now - shownAt) / 1000) / FRAME_HZ * 100);
  shownAt = now; shownFrames = stats.frames;
  stepDownIfSlow();
  const parts = [];
  parts.push(paused ? 'Paused' : held ? 'Waiting while Compare runs' : tapePlaying() ? 'Loading…' : `${speed}%`);
  if (settings.slots.speed > machine.bus.speed && machine.bus.base >= machine.bus.speed) parts.push(`running ${machine.bus.speed}× (${settings.slots.speed}× chosen: too fast for this computer)`);
  else if (machine.bus.base < machine.bus.speed) parts.push(`${machine.bus.base}× of ${machine.bus.speed}×`);   // the speed register or a tape holds the CPU below the panel's speed
  if (files.cartridge) parts.push(`Cartridge: ${files.cartridge.name}`);
  if (files.tape) parts.push(`Tape: ${tapeLine()}`);
  if (customRoms()) parts.push(`Your ROM: ${[files.homeRom, files.exRom].filter(Boolean).map((f) => f.name).join(', ')}`);
  // How many times over this computer could run the machine on screen, drawing included.
  if (!paused && !held && workMs > 0) parts.push(`${(1000 / FRAME_HZ / workMs).toFixed(1)}× to spare`);
  lab.updateMap();
  if (piAddress) parts.push(piAddress);
  if (!sfx) parts.push('No sound available');
  else if (!settings.muted && !soundIsRunning(sfx)) parts.push('Click or press a key for sound');
  $('status').textContent = parts.join('  ·  ');
  $('status').title = 'To spare: how many times over this computer could run the machine on screen, drawing it included.';
}

// ---- say what a load did -------------------------------------------------------------------------------------
const NOT_STARTED_MS = 8000, REST_MS = 3000;
function watchTape(name, { quiet = false, after = '', fitted = '' } = {}) {
  watching = { name, quiet, after, fitted, sawPlay: false, since: performance.now(), rest: performance.now() };
}
function checkWatch(now) {
  if (!watching) return;
  const state = machine.tape.state;
  if (paused || held || document.hidden || typing.length) { watching.since = now; watching.rest = now; return; }
  if (state === 'playing' || state === 'blocked') { watching.sawPlay = true; watching.rest = now; return; }
  const { name, after, fitted } = watching;
  if (watching.sawPlay && (state === 'done' || now - watching.rest > REST_MS)) {
    watching = null;
    say(`Loaded ${name}.${settings.slots.rom === 'leap-v2' && !customRoms() ? ' Leap V2 may not take a classic tape: look at the screen.' : ''}${after ? ' ' + after : ''}${fitted ? ' ' + fitted : ''}`.replace(/\s+/g, ' '));
  } else if (!watching.sawPlay && !watching.quiet && state === 'ready' && now - watching.since > NOT_STARTED_MS) {
    watching = null;
    say(`Nothing has started: ${name} is waiting. Press F1 (LOAD "") on the 2068, or Reset to try again.${settings.slots.rom === 'leap-v2' ? ' Leap V2 may not take a classic tape.' : ''}`, true);
  }
}

// ---- asking first -------------------------------------------------------------------------------------------
// A change that restarts the machine throws away what was typed since it started, so it asks first, in the page.
let asked = null;
function ask(text, yes, no = () => {}, [yesWords, noWords] = ['Restart', 'Keep it']) {
  asked = { yes, no };
  $('ask-text').textContent = text;
  $('ask-yes').textContent = yesWords;
  $('ask-no').textContent = noWords;
  $('ask').hidden = false;
  $('ask-yes').focus();
}
function answer(yes) {
  const { yes: go, no } = asked;
  asked = null;
  $('ask').hidden = true;
  returnKeyboard();
  if (yes) { typedSince = false; go(); } else { no(); lab.show(); }
}
// Guard: run the action now, or after the user agrees to lose what was typed.
function guard(why, action) {
  if (typedSince) ask(`${why} This restarts the machine and loses what you typed.`, action);
  else action();
}
function returnKeyboard() { document.activeElement?.blur?.(); }

// ---- files ------------------------------------------------------------------------------------------

const remember = () => store.set('files', files).catch((e) => console.warn('could not save', e));
const RESTARTED = 'Machine restarted.';

async function loadFile(file, { title = file.name, after = '', fitted = '' } = {}) {
  const bytes = new Uint8Array(await file.arrayBuffer()), kind = file.name.toLowerCase().split('.').pop();
  const entry = { name: file.name, bytes };
  if (paused) setPaused(false);                                   // something loaded while paused would never move
  watching = null;
  endJoyAside();
  if (kind === 'json') {
    return openMachine(file.name, new TextDecoder().decode(bytes));
  } else if (kind === 'dck') {
    const error = machine.insertCartridge(bytes);
    if (error) return say(`${file.name}: ${error}`, true);
    files.cartridge = entry; files.tape = null; machine.tape.eject();
    // Cartridges are made for the classic ROM, which is what starts them.
    const switched = settings.slots.rom !== 'stock' && !customRoms();
    if (switched) applySlots({ ...settings.slots, rom: 'stock' }, []); else reset();
    say(`Loaded ${file.name}. ${RESTARTED}${switched ? ' Cartridges need the classic ROM, so it is back in.' : ''}`);
  } else if (kind === 'tap' || kind === 'tzx') {
    const error = machine.tape.insert(bytes);
    if (error) return say(`${file.name}: ${error}`, true);
    // A cartridge would start instead of BASIC, so it comes out.
    files.cartridge = null; files.tape = entry;
    machine.memory.ejectCartridge();
    if (customRoms()) {
      reset();
      say(`${file.name} is in. ${RESTARTED} Start loading with your ROM's own command.`);
    } else if (onLeapNext()) {
      // No tape in LeapNext or LeapNext-C: nothing is typed, and the picture-tape upgrade below must not switch it to the stock ROM.
      reset();
      say(`${file.name} is in, but ${LEAPNEXT_NAMES[settings.slots.rom]} has no tape. ${RESTARTED}`);
    } else if (kind === 'tap' && isScreenTape(bytes)) {
      // A picture tape: *LOAD "" SCREEN reads it, with the * commands and the SCLD 2 (and the memory they use).
      const s = settings.slots, needs = { rom: 'stock-commands', video: 'scld2', memory: s.memory === 'stock-48k' ? 'plus-128k' : s.memory };
      const changed = Object.keys(needs).some((k) => needs[k] !== s[k]);
      if (changed) applySlots({ ...s, ...needs }, []); else reset();
      typeScreenLoad();
      watchTape(title, { after, fitted: fittedNote(s, settings.slots) });
      say(`${file.name} holds a picture. The app types *load "" screen for you (about 5 minutes at stock speed). ${RESTARTED}${changed ? ` ${fittedNote(s, settings.slots)}` : ''}`);
    } else {
      reset();
      typeLoad();
      watchTape(title, { after, fitted });
      say(`Loading ${title}: the app types ${profile() === PROFILES.leap ? 'load ""' : 'LOAD ""'} for you. ${RESTARTED}`);
    }
  } else if (kind === 'rom' || kind === 'bin') {
    if (bytes.length !== HOME_BYTES && bytes.length !== EXROM_BYTES) {
      return say(`${file.name}: a ROM file must be 16K (HOME) or 8K (EXROM); this one is ${bytes.length} bytes.`, true);
    }
    files[bytes.length === HOME_BYTES ? 'homeRom' : 'exRom'] = entry;
    buildMachine();
    showSettings();
    say(`Loaded ${file.name}. It replaces the ${bytes.length === HOME_BYTES ? 'HOME ROM' : 'EXROM'}. ${RESTARTED}`);
  } else {
    return say(`${file.name}: use a .dck, .tap, .tzx, .rom or machine (.json) file.`, true);
  }
  lab.show();
  await remember();
}

// "Fitted: the * commands ROM, 128K memory." for what a change added.
function fittedNote(before, after) {
  const added = [];
  if (after.rom !== before.rom) added.push(ROM_LABELS[after.rom]);
  if (after.memory !== before.memory) added.push(`${MEMORY_LABELS[after.memory]} memory`);
  if (after.video !== before.video) added.push(VIDEO_LABELS[after.video]);
  if (after.extras !== before.extras) added.push(EXTRAS_LABELS[after.extras]);
  return added.length ? `Fitted: ${added.join(', ')}.` : '';
}

// ---- the machine's slots, and machine files --------------------------------------------------------------

// The "*" commands keep screens in added memory and drive the SCLD 2, so choosing them fits both. The app does its
// own setup. The SCLD 2 shows the stock picture until a program changes the mode.
function withCommandNeeds(slots, notes) {
  if (Object.hasOwn(LEAPNEXT_NAMES, slots.rom)) {   // LeapNext and LeapNext-C: the SCLD 2 and at least 512K, always (also when less is picked later)
    const needs = leapNextNeeds(slots);
    if (needs.added.length) notes.push(`Added ${needs.added.join(' and ')} for ${LEAPNEXT_NAMES[slots.rom]}.`);
    return needs.slots;
  }
  if (slots.rom === 'stock-commands' && settings.slots.rom !== 'stock-commands') {
    const added = [];
    if (slots.memory === 'stock-48k') { slots = { ...slots, memory: 'plus-128k' }; added.push('128K of memory'); }
    if (slots.video === 'scld') { slots = { ...slots, video: 'scld2' }; added.push('the SCLD 2'); }
    if (added.length) notes.push(`Added ${added.join(' and ')} for the * commands.`);
  }
  return slots;
}
const restarts = (slots) => slots.rom !== settings.slots.rom || ['memory', 'video', 'extras'].some((k) => slots[k] !== settings.slots[k]);

// From the lab: ask first if that would lose what was typed. then() runs once the change is made.
function setSlots(slots, then) {
  const notes = [], wanted = withCommandNeeds(slots, notes);
  if (restarts(wanted)) {
    guard('This change', () => { applySlots(wanted, notes); then?.(); });
  } else {
    applySlots(wanted, notes);
    if (notes.length && Object.hasOwn(LEAPNEXT_NAMES, wanted.rom)) say(`${LEAPNEXT_NAMES[wanted.rom]} needs 512K and the SCLD 2. ${notes.join(' ')}`);   // nothing restarts, so say it here
    then?.();
  }
}

function applySlots(slots, notes = []) {
  slots = leapNextNeeds(slots).slots;            // LeapNext or LeapNext-C is never fitted below its need, whichever way the slots came
  const romChanged = slots.rom !== settings.slots.rom, rebuild = restarts(slots);
  if (slots.speed !== settings.slots.speed) cap = null;      // a new choice of speed is looked at afresh
  settings.slots = { ...slots };
  if (rebuild) {
    // A different ROM or new hardware is a different machine: it starts afresh. A cartridge stays only with the
    // classic ROM, and choosing a ROM here takes out your own ROM files.
    if (romChanged) {
      files.homeRom = files.exRom = null;
      if (slots.rom !== 'stock') files.cartridge = null;
    }
    buildMachine();
    if (sfx) resetSound(sfx);
    showSettings();
    remember();
    say([...notes, RESTARTED].join(' '));
  } else {
    machine.setSpeed(runningSpeed(slots.speed, cap));      // both change while it runs
    machine.setContention(slots.contention);
  }
  store.set('settings', settings);
  lab?.show();
}

// A demo is a tape for the classic ROM. It fits what it needs, then loads and runs with no typing.
async function runDemo(demo) {
  const response = await fetch(new URL(`../demos/${demo.file}.tap`, import.meta.url));
  if (!response.ok) return say(`Could not load the demo ${demo.name} (demos/${demo.file}.tap: HTTP ${response.status}).`, true);
  const bytes = await response.arrayBuffer();
  if (customRoms()) return say('Demos need the classic ROM: press Eject to take your own ROM out.', true);
  const start = () => guard(`${demo.name} is a demo.`, async () => {
    const before = settings.slots;
    applySlots({ ...before, rom: 'stock', ...demo.needs(before) }, []);
    lab.closeDrawer();
    setLabOpen(false);                                     // on the kiosk the lab goes and the keys are the 2068's (F9 brings the lab back)
    secondRuns = demo.network ? demo.id : null;           // what "2nd machine" is to run
    joyAside = demo.keys ? { quiet: false } : null;       // joystick mode would keep the arrows from the keyboard
    releaseKeys();
    showSettings();
    if (demo.network) await tellNetworkDemo();
    if (demo.onC) return loadFromC(demo, bytes, fittedNote(before, settings.slots));
    await loadFile(new File([bytes], `${demo.file}.tap`), { title: demo.name, after: demo.after, fitted: fittedNote(before, settings.slots) });
  });
  // A demo never turns the network on: the person is asked. (Served by the bridge, only its --net can: the demo says so.)
  if (demo.network && piPretend && !webHost.status().on) {
    ask('This demo uses your network. Turn it on?', () => { setNetwork(true); start(); }, start, ['Turn it on', 'Not now']);
  } else start();
}

// The network demo reads from c:netdemo which web file to read: this lab's own copy of its text, or the
// project's public one when the page is not on the public web (a program may not reach this computer or the home network).
const PUBLIC_DEMO_TEXT = 'nchiker.github.io/2068-Hardware-IDE/demos/network.txt';
async function tellNetworkDemo() {
  const own = new URL('../demos/network.txt', import.meta.url);
  const here = own.protocol === 'https:' ? own.href.slice('https://'.length) : '';
  const text = `${webUrl(here) ? here : PUBLIC_DEMO_TEXT}\r`;
  await diskHost.importFile('NETDEMO.TAP', new TextEncoder().encode(text)).catch((error) => console.warn('could not write NETDEMO.TAP', error));
}

// A BASIC demo is a file on c: (the storage part comes with the * commands): put it there as NAME.TAP, switch the card on, and
// type LOAD "c:name" for the person. About a second, where a tape takes half a minute.
async function loadFromC(demo, bytes, fitted) {
  const name = `${demo.onC.toUpperCase()}.TAP`;
  diskHost.setMedia(true);
  settings.media = true;
  store.set('settings', settings);
  try { await diskHost.importFile(name, new Uint8Array(bytes)); } catch (error) { return say(`Could not put ${name} on c: (${error.message}).`, true); }
  filesPanel?.refresh?.(true);
  filesPanel?.showMedia?.();
  if (paused) setPaused(false);
  watching = null;
  files.tape = null; machine.tape.eject();
  reset();
  typing = textChords(`j"c:${demo.onC}"\n`, STOCK_SYMBOLS);          // J is LOAD at the start of a line
  typingWait = BOOT_FRAMES;
  lab.show();
  say(`${demo.name}: put on c: as ${name}; the app types LOAD "c:${demo.onC}" for you. ${RESTARTED}${demo.after ? ' ' + demo.after : ''}${fitted ? ' ' + fitted : ''}`.replace(/\s+/g, ' '));
  await remember();
}

// The real machine's name, not the name of a speed preset.
async function saveMachine() {
  const rom = async (file) => (file ? { name: file.name, sha256: await sha256(file.bytes) } : null);
  const name = machineName(settings.slots, customRoms());
  const config = makeConfig(name, settings.slots, { home: await rom(files.homeRom), exrom: await rom(files.exRom) });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([configToText(config)], { type: 'application/json' }));
  link.download = `${name.toLowerCase().replace(/×/g, 'x').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.ts2068.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  say(`Saved ${link.download} to your downloads.`);
}

function openMachine(fileName, text, { save = true } = {}) {
  const { config, error } = configFromText(text);
  if (error) return say(`${fileName}: ${error}`, true);
  guard(`Opening ${config.name}.`, async () => {
    // A machine file names its ROMs but does not contain them.
    const missing = [];
    for (const [wanted, loaded] of [[config.roms.home, files.homeRom], [config.roms.exrom, files.exRom]]) {
      if (wanted && (!loaded || await sha256(loaded.bytes) !== wanted.sha256)) missing.push(wanted.name);
    }
    applySlots(config.slots, []);
    reset();
    if (save) chose(); else chosen = { ...settings.slots };
    say(missing.length ? `Opened ${config.name}. ${RESTARTED} It was saved with your own ROM: load ${missing.join(' and ')} too.` : `Opened ${config.name}. ${RESTARTED}`, missing.length > 0);
  });
}

// A true stock machine: the stock ROM, 1x, measured delays, 48K, the stock SCLD, nothing else, and nothing in it.
function stockMachine() {
  guard('The stock machine.', async () => {
    files.cartridge = files.tape = files.homeRom = files.exRom = null;
    settings.slots = { ...stockConfig().slots };
    if (paused) setPaused(false);
    buildMachine();
    if (sfx) resetSound(sfx);
    showSettings();
    store.set('settings', settings);
    lab.show();
    say(`Stock TS2068: classic ROM, 1×, measured video delays, 48K, stock SCLD, nothing else fitted. ${RESTARTED}`);
    chose();
    await remember();
  });
}

// ---- the setup kept on the Pi ----------------------------------------------------------------------------------
// A choice of the person's (the Machine tab's menus, Stock machine, an opened machine file, sound, joystick, media) is sent to
// the bridge at once, which keeps it on the card: the browser's own store is gone at every power-off there. The 2068
// starts as it, or else as the full machine. A tape, a cartridge and your own ROMs are not kept.
const SETUP_HEADERS = { 'X-TS2068': '1' };
const piUrl = (name) => new URL(`../pi/${name}`, import.meta.url);
function chose() {
  chosen = { ...settings.slots };
  saveSetup();
}
function saveSetup() {
  if (!setupOn || second || !chosen) return;       // only what the person chose or powered on as; never a demo's machine
  const config = makeConfig(machineName(chosen), chosen);
  config.lab = { volume: settings.volume, muted: settings.muted, joystick: settings.joystick, media: settings.media !== false };
  const text = configToText(config);
  saving = saving.then(async () => {
    const response = await fetch(piUrl('setup'), { method: 'POST', headers: { ...SETUP_HEADERS, 'Content-Type': 'application/json' }, body: text });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (!setupKept && !toldNotKept) { toldNotKept = true; say('Settings are not kept: this card has no place for them.', true); }
  }).catch((error) => { console.warn('could not keep the setup', error); if (!toldNotKept) { toldNotKept = true; say('Settings are not kept: this card has no place for them.', true); } });
}
// The sound, joystick and media choices that came with a setup.
function applyLabChoices(choices) {
  settings.muted = choices?.muted === true;
  settings.volume = Number.isFinite(choices?.volume) ? Math.min(100, Math.max(0, Math.round(choices.volume))) : 100;
  settings.joystick = choices?.joystick === true;
  settings.media = choices?.media !== false;
  joyAside = null;
  diskHost.setMedia(settings.media);
  if (sfx) { setSoundMuted(sfx, settings.muted); setSoundVolume(sfx, settings.volume / 100); }
  filesPanel?.showMedia?.();
  showSettings();
}
// A setup (saved, or the full machine) takes over: nothing from the old machine stays in.
function takeSetup(config, choices) {
  files.cartridge = files.tape = files.homeRom = files.exRom = null;
  if (paused) setPaused(false);
  applySlots(config.slots, []);
  applyLabChoices(choices);
  chosen = { ...settings.slots };
  reset();
}
async function fullMachine() {
  const { config, error } = configFromText(await (await fetch(piUrl('full'), { headers: SETUP_HEADERS })).text());
  if (error) throw new Error(`the full machine's file: ${error}`);
  return config;
}
// At power-on: the saved setup, else the machine file on the boot partition (the developer's way), else the full machine.
async function startingSetup(info) {
  let problem = '';
  if (setupOn) {
    const answer = await fetch(piUrl('setup'), { headers: SETUP_HEADERS }).then((r) => r.json()).catch(() => ({ text: null, kept: false }));
    setupKept = answer.kept === true;
    if (typeof answer.text === 'string') {
      const { config, error } = configFromText(answer.text);
      if (!error) {
        chosen = { ...leapNextNeeds(config.slots).slots };
        let choices = null;
        try { choices = JSON.parse(answer.text).lab; } catch { /* checked above */ }
        takeSetup(config, choices);
        return;
      }
      problem = `The saved setup is not usable (${error}). The full machine starts: choose again to replace it.`;
    } else if (answer.text !== null && answer.text !== undefined) {
      problem = 'The saved setup is not usable. The full machine starts: choose again to replace it.';
    }
  }
  if (info.machine && !problem) {
    const response = await fetch(piUrl('machine'));
    if (response.ok) await openMachine('the bridge\'s machine file', await response.text(), { save: false });
    else say('The bridge could not read its machine file.', true);
    return;
  }
  if (setupOn) {
    try { takeSetup(await fullMachine(), null); } catch (error) { problem ||= `${error.message}. The stock machine starts.`; }
  }
  if (problem) say(problem, true);
}
// "Starting setup": forget what was chosen, and be the full machine.
function startingSetupButton() {
  guard('Starting setup.', async () => {
    try {
      const response = await fetch(piUrl('setup'), { method: 'DELETE', headers: SETUP_HEADERS });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      chosen = null;
      takeSetup(await fullMachine(), null);
      say(`Starting setup: the full machine. What you chose is forgotten. ${RESTARTED}`);
      lab.show();
    } catch (error) { say(`Could not go back to the starting setup: ${error.message}`, true); }
  });
}

function eject() {
  guard('Eject.', async () => {
    files.cartridge = files.tape = files.homeRom = files.exRom = null;
    buildMachine();
    if (sfx) resetSound(sfx);
    showSettings();
    say(`Cartridge, tape and your own ROMs are out. ${RESTARTED}`);
    lab.show();
    await remember();
  });
}

// ---- controls -------------------------------------------------------------------------------------------

function releaseKeys() {
  cancelPaste();
  joyHeld = new Set();
  keyboard.releaseAll();
}

function setPaused(on) {
  paused = on;
  releaseKeys();
  if (sfx) setSoundPaused(sfx, on);
  $('pause').setAttribute('aria-pressed', String(on));
  $('notice').hidden = !on;
  $('notice').className = '';
  $('notice').textContent = 'Paused';
  last = performance.now();
}

function showSettings() {
  $('volume').value = settings.volume;
  $('sound').textContent = settings.muted ? 'Sound off' : 'Sound on';
  $('sound').setAttribute('aria-pressed', String(!settings.muted));
  $('joystick').textContent = joystickOn() ? 'Joystick on' : 'Joystick off';
  $('joystick').setAttribute('aria-pressed', String(joystickOn()));
  $('help').textContent = (joystickOn() ? 'Arrows and Space work joystick 1: Space does NOT type  ·  ' : '') + profile().help
    + (MAC ? '  ·  Cmd+V = paste' : '  ·  Ctrl+V = paste (right Ctrl+V = SYMBOL SHIFT+V)');
  $('help').title = profile() === PROFILES.leapnextc
    ? 'Punctuation types itself, { } [ ] | ~ and backslash too. F1 to F4 are the editor\'s own keys (run, list, save, load); F5 empties the line. Tab brings back the last command.'
    : profile() === PROFILES.leap
    ? 'Punctuation types itself. F1 to F4 type commands on the editor\'s empty last line. Keys Leap has no use for, such as Tab and Alt, do nothing.'
    : 'Shift = CAPS SHIFT, Caps Lock, Backspace = DELETE, Page Up / Down = TRUE / INVERSE VIDEO, Windows key = GRAPH (if your desktop lets it through). Punctuation types itself. F1 to F4 type commands at the start of a line.';
}

// A browser keeps some shortcuts, such as Ctrl+W, for itself. In full screen, where the browser supports it,
// the page can have those too.
async function toggleFullScreen() {
  if (document.fullscreenElement) { await document.exitFullscreen(); return; }
  await document.documentElement.requestFullscreen();
  try {
    await navigator.keyboard?.lock?.();
    say('Full screen. To leave, hold Esc (a short press is BREAK).');
  } catch (error) {
    console.info('this browser does not give the page every key', error);
    say('Full screen. Your browser still keeps some shortcuts.');
  }
}

const CONTROLS = 'header, aside, #ask, #message';       // where the keys belong to the page, not to the 2068
const TYPING_ONLY = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'OS']);

// ?appliance: the lab over the 2068 (F9). The pointer shows while it is open and not otherwise.
function setLabOpen(on) {
  if (!document.body.classList.contains('appliance')) return;
  document.body.classList.toggle('labopen', on);
  if (on) capture?.release();
  $('f9-hint').hidden = true;
  if (on) { releaseKeys(); $('load').focus(); if (system && !system.known) system.start(); } else returnKeyboard();
}

function wireControls() {
  const gesture = () => { if (sfx) resumeSound(sfx); };
  addEventListener('pointerdown', gesture);
  addEventListener('keydown', (e) => {
    gesture();
    const inControls = e.target.closest?.(CONTROLS);
    // F9 goes from the 2068 to the buttons and menus, and back; Esc comes back too. On the kiosk (?appliance) F9 shows the
    // whole lab over the 2068 and hides it again.
    if (e.key === 'F9') {
      e.preventDefault();
      capture?.release();
      if (document.body.classList.contains('appliance')) setLabOpen(!document.body.classList.contains('labopen'));
      else if (inControls) returnKeyboard(); else $('load').focus();
      return;
    }
    if (inControls) {                                       // the keys belong to the control that has them
      if (e.key === 'Escape' && !$('ask').hidden && e.target.closest('#ask')) { e.preventDefault(); answer(false); }
      else if (e.key === 'Escape') {
        e.preventDefault();
        document.body.classList.remove('more'); $('more').setAttribute('aria-pressed', 'false');
        returnKeyboard();
        setLabOpen(false);
      }
      return;
    }
    if (document.body.classList.contains('appliance') && document.body.classList.contains('labopen')) {
      // The lab is over the 2068: its keys are the lab's, even after a click on the picture. Esc closes it.
      if (e.key === 'Escape') { e.preventDefault(); setLabOpen(false); }
      return;
    }
    if (isPasteKey(e)) { if (e.repeat) e.preventDefault(); return; }   // once, however long it is held
    // A key pressed during a paste only stops it: the 2068 does not get it.
    if (pasting && !e.repeat && !MODIFIERS.has(e.key)) { e.preventDefault(); cancelPaste(); return; }
    if (joystickOn() && e.code in JOY) { joyHeld.add(e.code); e.preventDefault(); return; }
    if (!TYPING_ONLY.has(e.key)) typedSince = true;
    keyboard.keyDown(e);
  });
  addEventListener('keyup', (e) => {
    if (joyHeld.delete(e.code)) { e.preventDefault(); return; }
    keyboard.keyUp(e);
  });
  addEventListener('blur', releaseKeys);
  // Where the keys are the 2068's, a paste is typed on it; a page control (a password box) keeps its own.
  addEventListener('paste', (e) => {
    // By the focus, as for keys: the browser aims "paste" at the text selection, which may be left in the panel.
    if (document.activeElement?.closest(CONTROLS) || (document.body.classList.contains('appliance') && document.body.classList.contains('labopen'))) return;
    e.preventDefault();
    startPaste(e.clipboardData?.getData('text/plain') ?? '');
  });
  // Ctrl is SYMBOL SHIFT, and Ctrl+W closes a tab: make the browser ask before closing while Ctrl is down.
  addEventListener('beforeunload', (e) => { if (keyboard.holdingCtrl) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) navigator.keyboard?.unlock?.(); releaseKeys(); });
  document.addEventListener('visibilitychange', () => { releaseKeys(); if (sfx) setSoundPaused(sfx, document.hidden || paused); last = performance.now(); });
  new ResizeObserver(() => present()).observe($('tv'));
  // Clicking the picture gives the keyboard to the 2068.
  $('stage').addEventListener('pointerdown', returnKeyboard);
  capture = createMouseCapture({ doc: document, element: $('stage'), mouse: () => machine?.added?.mouse ?? null, say,
    allowed: () => !document.body.classList.contains('labopen') });
  $('stage').addEventListener('click', () => capture.click());
  $('message').addEventListener('click', () => $('message').classList.toggle('open'));
  $('message').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('message').classList.toggle('open'); } });
  $('ask-yes').addEventListener('click', () => answer(true));
  $('ask-no').addEventListener('click', () => answer(false));

  // A click on a button hands the keyboard back, so Space and Enter go to the 2068 and not to the last button;
  // a press of Enter or Space on a focused button keeps the focus there.
  const button = (id, action) => $(id).addEventListener('click', (e) => { if (e.detail > 0) e.currentTarget.blur(); say(''); action(); });
  const toggle = (id, on) => { $(id).setAttribute('aria-pressed', String(on)); };
  button('load', () => $('file').click());
  button('eject', eject);
  button('reset', () => {
    if (paused) setPaused(false);
    endJoyAside();
    reset();
    say(files.tape ? `${RESTARTED} The tape is back at its start.` : RESTARTED);
  });
  button('pause', () => setPaused(!paused));
  button('fullscreen', () => toggleFullScreen().catch((error) => say(`Full screen is not available: ${error.message}`, true)));
  $('volume').addEventListener('input', () => {
    settings.volume = Number($('volume').value);
    if (sfx) setSoundVolume(sfx, settings.volume / 100);
  });
  $('volume').addEventListener('change', () => { store.set('settings', settings); saveSetup(); });   // kept when the slider is let go
  button('sound', () => {
    settings.muted = !settings.muted;
    if (sfx) setSoundMuted(sfx, settings.muted);
    showSettings();
    store.set('settings', settings);
    saveSetup();
  });
  $('network').checked = webHost.status().on;
  if (!piPretend) {                         // served by the bridge: shown, not set, here
    $('network').disabled = true;
    $('network-text').textContent = webHost.available ? 'Network on (bridge)' : 'Network off (bridge)';
    $('network').parentElement.title = 'Set where the bridge is started, with --net (on the Pi card: the System tab).';
  }
  $('second-machine').hidden = second || !webHost.available;
  button('second-machine', openSecondMachine);
  button('starting-setup', startingSetupButton);
  // A click on the words reaches the box as a click of its own with no pointer count, so `detail` cannot tell: look at what
  // was used last. Left focused, the next Space meant for the 2068 would flip the switch.
  let byPointer = false;
  addEventListener('pointerdown', () => { byPointer = true; }, true);
  addEventListener('keydown', () => { byPointer = false; }, true);
  $('network').addEventListener('click', (e) => {
    if (byPointer) e.currentTarget.blur();
    setNetwork(e.currentTarget.checked);
    if (!settings.network) say('Network off.');
    else say(settings.slots.rom === 'stock-commands' ? 'Network on: programs can use the network.' : 'Network on. w: and n: need the ROM "Classic + * commands".');
  });
  button('joystick', () => {
    settings.joystick = !joystickOn();
    joyAside = null;
    releaseKeys();
    showSettings();
    store.set('settings', settings);
    saveSetup();
  });
  button('paste', () => {
    const refused = () => say('The browser would not give the clipboard: press Ctrl+V instead.', true);
    if (!navigator.clipboard?.readText) return refused();
    navigator.clipboard.readText().then(startPaste, refused);
  });
  button('keys-button', () => { const on = $('keys').hidden; $('keys').hidden = !on; toggle('keys-button', on); });
  button('more', () => { const on = !document.body.classList.contains('more'); document.body.classList.toggle('more', on); toggle('more', on); });
  $('view').addEventListener('click', (e) => { if (e.target.closest('button') && e.target.id !== 'keys-button') { document.body.classList.remove('more'); toggle('more', false); } });
  $('file').addEventListener('change', async () => {
    for (const file of $('file').files) await loadFile(file);
    $('file').value = '';
  });
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', async (e) => {
    e.preventDefault();
    for (const file of e.dataTransfer.files) await loadFile(file);
  });
}

// The bridge (tools/pi-bridge.py) says what it can do; any other server means a pretend Pi.
async function bridgeInfo() {
  try {
    const response = await fetch(new URL('../pi/info', import.meta.url));
    return response.ok ? await response.json() : { bridge: false };
  } catch (error) {
    console.info('no Pi bridge', error);
    return { bridge: false };
  }
}

// ---- start --------------------------------------------------------------------------------------------

async function rom(name) {
  const where = `roms/${name}`;
  let response;
  try {
    response = await fetch(new URL(`../${where}`, import.meta.url));
  } catch (error) {
    throw new Error(`${where} could not be fetched (${error.message})`);
  }
  if (!response.ok) throw new Error(`${where} is missing (the server said ${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

// The video ROM, its screen bank and doors (rom-video/build.mjs): *mode 1 and 2 turn it on.
async function videoRom() {
  const table = JSON.parse(new TextDecoder().decode(await rom('video-doors.json')));
  const bigBanks = [await rom('screen-bank-64x24.bin'), await rom('screen-bank-64x48.bin')];   // step D2: 64 columns
  return { image: await rom('ts2068-0-video.rom'), bank: await rom('screen-bank.bin'), bigBanks, table };
}

// The lab could not start: say which file, and what to do. The controls look dead, as they are.
function failedToStart(error) {
  console.error(error);
  document.body.classList.add('failed');
  const text = `Could not start: ${error.message}. Start the lab with "node tools/serve.mjs" in the project folder, open the address it prints, then reload this page.`;
  $('notice').className = 'failure';
  $('notice').textContent = text;
  $('notice').hidden = false;
  say(text, true);
}

async function start() {
  const pair = async (name) => ({ home: await rom(`${name}-0.rom`), ex: await rom(`${name}-1.rom`) });
  bundledRoms = { stock: await pair('ts2068'), 'leap-v2': await pair('leap') };
  // LeapNext: HOME, EXROM and its command-ROM banks (the same slot as commands.bin); no video ROM (video stays unset).
  bundledRoms.leapnext = { home: await rom('leapnext-0.rom'), ex: await rom('leapnext-1.rom'), commands: await rom('leapnext-banks.bin') };
  // LeapNext-C: the same three parts, and no video ROM either.
  bundledRoms.leapnextc = { home: await rom('leapnextc-0.rom'), ex: await rom('leapnextc-1.rom'), commands: await rom('leapnextc-banks.bin') };
  bundledRoms['stock-commands'] = { ...bundledRoms.stock, commands: await rom('commands.bin'), video: await videoRom() };
  store = await openStore();
  if (second) store = { ...store, set: async () => {}, remove: async () => {} };
  Object.assign(settings, await store.get('settings'));
  Object.assign(files, await store.get('files'));
  // Remembered choices must still be ones this version can fit.
  settings.slots = { rom: 'stock', extras: 'none', ...settings.slots };
  settings.slots.rom = currentRom(settings.slots.rom);
  settings.slots = leapNextNeeds(settings.slots).slots;
  if (configFromText(configToText(makeConfig('remembered', settings.slots))).error) settings.slots = stockConfig().slots;
  const info = await bridgeInfo();
  piPretend = !info.bridge;
  piHost = info.bridge ? createBridgeHost({ real: info.real }) : createPretendPi();
  // The files on c: are the Pi's folder when the bridge has one, else this browser's own store (one key per file).
  const onPi = info.bridge && info.files === true;
  const backing = onPi && !second ? bridgeBacking(new URL('../pi/', import.meta.url).href) : await indexedBacking(store);
  if (second) backing.remove = async (name) => diskHost.inner.get(name) !== undefined;   // a copy in memory is all it has
  diskHost = await createDiskHost(backing, { capacity: CAP_BYTES });
  diskHost.setMedia(settings.media !== false);
  const persisted = onPi ? true : store.available && await store.persist();
  // The web is this page's own fetch, and the other machines are the other windows of this browser. Served by the bridge
  // (the Pi) both go through the bridge, and its --net is the switch, not the tick.
  const windows = createWindowTransport(), base = new URL('../', import.meta.url).href;
  const transport = info.bridge ? createBridgeTransport({ base, claim: windows.claim }) : windows;
  webHost = createNetHost(createWebHost(info.bridge ? { fetch: bridgeFetch(base), available: info.net === true || info.admin === true } : {}), createLinkHost({ transport }));
  webHost.setOn(info.bridge ? info.net === true : settings.network === true);
  // The Pi card's System tab: shown only when the root helper answers; its tick turns w: and n: on and off in the bridge.
  if (info.admin === true) {
    system = createSystem({ $, say, onPrograms(on) {
      webHost.setOn(on);
      if ($('network').checked !== on) $('network').checked = on;
      $('network-text').textContent = on ? 'Network on (System tab)' : 'Network off (System tab)';
    } });
    system.start();
  }
  // ?appliance: just the 2068, filling the window.
  document.body.classList.toggle('appliance', new URLSearchParams(location.search).has('appliance'));
  buildMachine();
  image = frameContext.createImageData(frameCanvas.width, frameCanvas.height);
  lab = createLab({
    machine: () => machine, slots: () => settings.slots, setSlots: (slots, then) => setSlots(slots, () => { chose(); then?.(); }), roms: () => roms, customRoms,
    save: saveMachine, open: () => $('file').click(), stockMachine, refresh,
    runDemo: (demo) => runDemo(demo).catch((error) => say(`Could not run the demo: ${error.message}`, true)), say,
    pi: () => ({ host: piHost, pretend: piPretend, realPins: info.real === true }),
    hold(on) {
      held = on;
      releaseKeys();
      if (sfx) setSoundPaused(sfx, on || paused);
      last = performance.now();
      shownAt = last; shownFrames = stats.frames;             // the speed shown starts again from here
    },
  });
  wireControls();
  filesPanel = createFilesPanel({
    host: diskHost, say, tapeLine, persisted, cap: '64 MB', limit: '16 MB', ramInfo: () => machine?.added?.storage?.ramInfo?.() ?? null,
    kept: second ? 'second' : onPi ? 'pi' : info.bridge ? 'lost' : store.available ? 'browser' : 'none',
    setMediaOn(on) { diskHost.setMedia(on); settings.media = on; store.set('settings', settings); saveSetup(); },
  });
  showSettings();
  draw();
  initSound(FRAME_HZ, (error, ready) => {
    if (error) { console.warn(error); return; }
    sfx = ready;
    applyQueueMarks(sfx, MAX_CATCH_UP);       // a margin that covers the device's bursts (see sound-margin.js)
    machine.sound.listen(sfx.context.sampleRate);
    setSoundMuted(sfx, settings.muted);
    setSoundVolume(sfx, settings.volume / 100);
    setSoundStateCallback(sfx, () => { last = performance.now(); });
    resumeSound(sfx);
  });
  // On the Pi: the saved setup, else the machine file the bridge was started with, else the full machine.
  setupOn = info.setup === true && !second;
  $('starting-setup').parentElement.hidden = !setupOn;
  if (info.bridge && info.address) piAddress = `${info.hostname}.local · ${info.address}`;
  if (setupOn && document.body.classList.contains('appliance')) {       // five seconds of "F9: lab" at power-on
    $('f9-hint').textContent = info.address ? `F9: lab · ${info.hostname}.local · ${info.address}` : 'F9: lab · no network';
    $('f9-hint').hidden = false;
    setTimeout(() => { $('f9-hint').hidden = true; }, 5000);
  }
  if (setupOn || info.machine) await startingSetup(info);
  requestAnimationFrame(tick);
  // A second machine opened after the Network demo runs the other half of it.
  const asked = second && DEMOS.find((d) => d.network && d.id === new URLSearchParams(location.search).get('demo'));
  if (asked) runDemo(asked).catch((error) => say(`Could not run the demo: ${error.message}`, true));
  else if (second) {                          // past the start screen, ready to type
    typing = textChords('\n', STOCK_SYMBOLS);
    typingWait = BOOT_FRAMES;
  }
  // For the page test and for looking around from the console.
  globalThis.lab = {
    stats, files,
    // Sound the output queue lost, in ms: cut = thrown away (ran ahead), gap = silence filled in (fell behind).
    get sound() { return sfx ? { cut: sfx.stats.cut, gap: sfx.stats.gap, running: soundIsRunning(sfx) } : null; },
    get machine() { return machine; },
    get slots() { return settings.slots; },
    get comparing() { return lab.comparing; },
    get spare() { return workMs > 0 ? 1000 / FRAME_HZ / workMs : 0; },
    get stepCap() { return cap; },                          // this visit's step down, or null
    set pretendCostMs(ms) { pretendCostMs = ms; },           // tests/page-speed.mjs: make every frame look this much slower
    openMachine,
    get pi() { return piHost; },
    get disk() { return diskHost; },
    get web() { return webHost; },
    get filesPanel() { return filesPanel; },
    get soundRunning() { return sfx !== null && soundIsRunning(sfx); },
    get typing() { return typing.length > 0; },
    get typedSince() { return typedSince; },
    get paused() { return paused; },
    get frame() { return frameCanvas; },
    get watching() { return watching !== null; },
  };
}

start().catch(failedToStart);
