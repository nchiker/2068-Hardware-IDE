// The app: a TS2068 in a page, and the lab around it.
"use strict";

import { FRAME_HZ } from '../core/clock.js';
import { machineFor, stockConfig, makeConfig, presetFor, configToText, configFromText, sha256, currentRom } from '../core/config.js';
import { createPcKeyboard, PROFILES } from './pc-keyboard.js';
import { openStore } from './store.js';
import { createLab } from './lab.js';
import { createPretendPi } from '../core/pretend-pi.js';
import { createBridgeHost, RELEASED } from './bridge-host.js';
import {
  initSound, pushSound, resumeSound, resetSound, soundIsRunning, soundWantsFrame,
  setSoundNeedCallback, setSoundStateCallback, setSoundMuted, setSoundPaused,
} from './tsrun/sound.js';

const HOME_BYTES = 16384, EXROM_BYTES = 8192;
const BOOT_FRAMES = 200;                  // long enough for the stock ROM to be waiting at its prompt
const KEY_FRAMES = 6;                     // how long a typed key is held, and then released
const TURBO_MS = 12;                      // time per screen refresh spent running ahead while a tape plays
const MAX_CATCH_UP = 4;
const JOY = { ArrowUp: 0x01, ArrowDown: 0x02, ArrowLeft: 0x04, ArrowRight: 0x08, Space: 0x80 };

const $ = (id) => document.getElementById(id);
const canvas = $('screen'), context = canvas.getContext('2d');

let machine, keyboard, image, bundledRoms, store, sfx = null;
let paused = false, typing = [], typingWait = 0, joyHeld = new Set();
let piHost, piPretend = true;            // what the machine on screen's Pi part talks to
let roms, lab, held = false;              // held: the lab is using the processor, so the machine on screen waits
let workMs = 0;                           // smoothed time one drawn frame takes to run
const files = { cartridge: null, tape: null, homeRom: null, exRom: null };   // each { name, bytes }
const settings = { muted: false, joystick: false, slots: stockConfig().slots };
const stats = { frames: 0, samples: 0, audible: 0 };

const say = (text, isError = false) => {
  $('message').textContent = text;
  $('message').classList.toggle('error', isError);
};
const customRoms = () => files.homeRom !== null || files.exRom !== null;

// ---- the machine ------------------------------------------------------------------------------------

// What the keys mean follows the ROM in use. Your own ROM files are taken to be like the classic ROM.
const profile = () => PROFILES[!customRoms() && settings.slots.rom === 'leap-v2' ? 'leap' : 'classic'];

function buildMachine() {
  const chosen = bundledRoms[settings.slots.rom];
  // Your own ROM files never get the "*" commands: they are made for the stock ROM's own addresses.
  roms = customRoms() ? { home: files.homeRom?.bytes ?? chosen.home, ex: files.exRom?.bytes ?? chosen.ex } : chosen;
  piHost.pins(RELEASED);                    // whatever the old machine held
  machine = machineFor(settings.slots, roms, { piHost });
  if (files.cartridge) machine.insertCartridge(files.cartridge.bytes);
  if (files.tape) machine.tape.insert(files.tape.bytes);
  if (sfx) machine.sound.listen(sfx.context.sampleRate);
  keyboard = createPcKeyboard(machine.keyboard.matrix, { type: typeKeys, profile: profile() });
  typing = [];
}

// Press chords one after another (for [ ] \ and the function keys' commands).
function typeKeys(chords) {
  if (!typing.length) typingWait = 0;
  typing.push(...chords);
}

function reset() {
  typing = [];
  releaseKeys();
  machine.reset();
  if (sfx) resetSound(sfx);
}

// Type LOAD "" ENTER once the ROM has started, so a tape loads with no typing.
function typeLoad() {
  typing = [...profile().loadTape];
  typingWait = BOOT_FRAMES;
}

function applyTyping() {
  if (!typing.length) return;
  const matrix = machine.keyboard.matrix;
  if (typingWait > 0) { typingWait--; return; }
  // Each key: held for KEY_FRAMES, then released for KEY_FRAMES.
  typing.held = (typing.held ?? 0) + 1;
  matrix.fill(0x1F);
  if (typing.held <= KEY_FRAMES) for (const { row, bit } of typing[0]) matrix[row] &= ~(1 << bit);
  if (typing.held >= 2 * KEY_FRAMES) { typing.held = 0; typing.shift(); if (!typing.length) keyboard.sync(); }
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
  if (show) workMs += (performance.now() - started - workMs) * 0.05;
  stats.frames++;
  const chunk = machine.sound.take();
  if (!chunk.n) return;
  stats.samples += chunk.n;
  for (let i = 0; i < chunk.n; i += 16) if (chunk.a[i] > 0.01 || chunk.b[i] > 0.01 || chunk.c[i] > 0.01 || chunk.ula[i] > 0.01) { stats.audible++; break; }
  if (hear && sfx && soundIsRunning(sfx)) pushSound(sfx, chunk);
}

// The canvas follows the frame: 240 rows, or 480 while the picture is 384 lines high (the shape on screen stays 4:3).
function draw() {
  const { width, height, rgba } = machine.video.frame();
  if (image.height !== height) {
    canvas.height = height;
    image = context.createImageData(width, height);
  }
  new Uint32Array(image.data.buffer).set(rgba);
  context.putImageData(image, 0, 0);
}

// ---- pacing -------------------------------------------------------------------------------------------
// With sound running, the sound card sets the pace: a frame runs when it needs more. Otherwise the clock does.

let last = performance.now(), owed = 0;
const tapePlaying = () => machine.tape.state === 'playing';

function pump() {
  if (paused || held || document.hidden || tapePlaying() || !(sfx && soundIsRunning(sfx))) return false;
  let n = 0;
  while (n < MAX_CATCH_UP && soundWantsFrame(sfx)) { runFrame(); n++; }
  return n > 0;
}

function tick(now) {
  const elapsed = now - last;
  last = now;
  let ran = false;
  if (!paused && !held) {
    if (tapePlaying()) {
      // Loading: run ahead as fast as this refresh allows, silently, then show one frame.
      const until = performance.now() + TURBO_MS;
      while (tapePlaying() && performance.now() < until) runFrame({ show: false, hear: false });
      runFrame({ hear: false });
      ran = true;
      owed = 0;
    } else if (sfx && soundIsRunning(sfx)) {
      ran = pump();
      owed = 0;
    } else {
      owed = Math.min(owed + elapsed * FRAME_HZ / 1000, MAX_CATCH_UP);
      while (owed >= 1) { runFrame(); owed--; ran = true; }
    }
  }
  if (ran) draw();
  lab.updatePins();
  showStatus(now);
  requestAnimationFrame(tick);
}

let shownAt = 0, shownFrames = 0;
function showStatus(now) {
  if (now - shownAt < 500) return;
  const speed = Math.round((stats.frames - shownFrames) / ((now - shownAt) / 1000) / FRAME_HZ * 100);
  shownAt = now; shownFrames = stats.frames;
  const parts = [];
  parts.push(files.cartridge ? `Cartridge: ${files.cartridge.name}` : 'No cartridge');
  if (files.tape) parts.push(`Tape: ${files.tape.name} (${machine.tape.state === 'playing' ? 'loading…' : machine.tape.state})`);
  if (customRoms()) parts.push(`Your ROM: ${[files.homeRom, files.exRom].filter(Boolean).map((f) => f.name).join(', ')}`);
  parts.push(paused ? 'Paused' : held ? 'Waiting while the lab runs' : `${speed}%`);
  // How many times over this computer could run the machine on screen, drawing included.
  if (!paused && !held && workMs > 0) parts.push(`this computer has ${(1000 / FRAME_HZ / workMs).toFixed(1)}× to spare`);
  lab.updateMap();
  if (!sfx) parts.push('No sound available');
  else if (!settings.muted && !soundIsRunning(sfx)) parts.push('Click or press a key for sound');
  $('status').textContent = parts.join('  ·  ');
}

// ---- files ------------------------------------------------------------------------------------------

const remember = () => store.set('files', files).catch((e) => console.warn('could not save', e));

async function loadFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer()), kind = file.name.toLowerCase().split('.').pop();
  const entry = { name: file.name, bytes };
  if (kind === 'json') {
    return openMachine(file.name, new TextDecoder().decode(bytes));
  } else if (kind === 'dck') {
    const error = machine.insertCartridge(bytes);
    if (error) return say(`${file.name}: ${error}`, true);
    files.cartridge = entry; files.tape = null; machine.tape.eject();
    // Cartridges are made for the classic ROM, which is what starts them.
    const switched = settings.slots.rom !== 'stock' && !customRoms();
    if (switched) setSlots({ ...settings.slots, rom: 'stock' });
    else reset();
    say(`Started ${file.name}.${switched ? ' Cartridges need the classic ROM, so it is back in.' : ''}`);
  } else if (kind === 'tap' || kind === 'tzx') {
    const error = machine.tape.insert(bytes);
    if (error) return say(`${file.name}: ${error}`, true);
    // A cartridge would start instead of BASIC, so it comes out.
    files.cartridge = null; files.tape = entry;
    machine.memory.ejectCartridge();
    reset();
    if (customRoms()) say(`${file.name} is in. Start loading with your ROM's own command.`);
    else { typeLoad(); say(`Loading ${file.name}: the app types ${profile() === PROFILES.leap ? 'load ""' : 'LOAD ""'} for you.`); }
  } else if (kind === 'rom' || kind === 'bin') {
    if (bytes.length !== HOME_BYTES && bytes.length !== EXROM_BYTES) {
      return say(`${file.name}: a ROM file must be 16K (HOME) or 8K (EXROM); this one is ${bytes.length} bytes.`, true);
    }
    files[bytes.length === HOME_BYTES ? 'homeRom' : 'exRom'] = entry;
    buildMachine();
    showSettings();
    say(`${file.name} replaces the ${bytes.length === HOME_BYTES ? 'HOME ROM' : 'EXROM'}.`);
  } else {
    return say(`${file.name}: use a .dck, .tap, .tzx, .rom or machine (.json) file.`, true);
  }
  lab.show();
  await remember();
}

// ---- the machine's slots, and machine files --------------------------------------------------------------

function setSlots(slots) {
  // The "*" commands keep screens in added memory and drive the SCLD 2, so choosing them fits both. The app
  // does its own setup. The SCLD 2 shows the stock picture until a program changes the mode.
  if (slots.rom === 'stock-commands' && settings.slots.rom !== 'stock-commands') {
    const added = [];
    if (slots.memory === 'stock-48k') { slots = { ...slots, memory: 'plus-128k' }; added.push('128K of memory'); }
    if (slots.video === 'scld') { slots = { ...slots, video: 'scld2' }; added.push('the SCLD 2'); }
    if (added.length) say(`Added ${added.join(' and ')} for the * commands.`);
  }
  const romChanged = slots.rom !== settings.slots.rom;
  const partsChanged = ['memory', 'video', 'extras'].some((k) => slots[k] !== settings.slots[k]);
  settings.slots = { ...slots };
  if (romChanged || partsChanged) {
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
  } else {
    machine.setSpeed(slots.speed);            // both change while it runs
    machine.setContention(slots.contention);
  }
  store.set('settings', settings);
}

// A demo is a tape for the classic ROM. It fits what it needs, then loads and runs with no typing.
async function runDemo(name, needs) {
  const response = await fetch(new URL(`../demos/${name}.tap`, import.meta.url));
  if (!response.ok) return say(`Could not load the demo ${name}.`, true);
  const bytes = await response.arrayBuffer();
  if (customRoms()) return say('Demos need the classic ROM: press Eject to take your own ROM out.', true);
  setSlots({ ...settings.slots, rom: 'stock', ...needs });
  lab.show();
  if (paused) setPaused(false);
  await loadFile(new File([bytes], `${name}.tap`));
}

async function saveMachine() {
  const rom = async (file) => (file ? { name: file.name, sha256: await sha256(file.bytes) } : null);
  const name = presetFor(settings.slots)?.name ?? 'My machine';
  const config = makeConfig(name, settings.slots, { home: await rom(files.homeRom), exrom: await rom(files.exRom) });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([configToText(config)], { type: 'application/json' }));
  link.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ts2068.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  say(`Saved ${link.download} to your downloads.`);
}

async function openMachine(fileName, text) {
  const { config, error } = configFromText(text);
  if (error) return say(`${fileName}: ${error}`, true);
  // A machine file names its ROMs but does not contain them.
  const missing = [];
  for (const [wanted, loaded] of [[config.roms.home, files.homeRom], [config.roms.exrom, files.exRom]]) {
    if (wanted && (!loaded || await sha256(loaded.bytes) !== wanted.sha256)) missing.push(wanted.name);
  }
  setSlots(config.slots);
  reset();
  lab.show();
  say(missing.length ? `Opened ${config.name}. It was saved with your own ROM: load ${missing.join(' and ')} too.` : `Opened ${config.name}.`, missing.length > 0);
}

async function eject() {
  files.cartridge = files.tape = files.homeRom = files.exRom = null;
  buildMachine();
  if (sfx) resetSound(sfx);
  showSettings();
  say('Cartridge, tape and your own ROMs are out.');
  lab.show();
  await remember();
}

// ---- controls -------------------------------------------------------------------------------------------

function releaseKeys() {
  joyHeld = new Set();
  keyboard.releaseAll();
}

function setPaused(on) {
  paused = on;
  releaseKeys();
  if (sfx) setSoundPaused(sfx, on);
  $('pause').textContent = on ? 'Resume' : 'Pause';
  last = performance.now();
}

function showSettings() {
  $('sound').textContent = settings.muted ? 'Sound: off' : 'Sound: on';
  $('joystick').textContent = settings.joystick ? 'Arrows + Space: joystick' : 'Arrows: cursor keys';
  $('help').textContent = (settings.joystick ? 'Arrows and Space work joystick 1: Space does NOT type  ·  ' : '') + profile().help;
  $('help').title = profile() === PROFILES.leap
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

function wireControls() {
  const gesture = () => { if (sfx) resumeSound(sfx); };
  addEventListener('pointerdown', gesture);
  addEventListener('keydown', (e) => {
    gesture();
    if (e.target.matches?.('select, button')) return;      // the keys belong to the control that has them
    if (settings.joystick && e.code in JOY) { joyHeld.add(e.code); e.preventDefault(); return; }
    keyboard.keyDown(e);
  });
  addEventListener('keyup', (e) => {
    if (joyHeld.delete(e.code)) { e.preventDefault(); return; }
    keyboard.keyUp(e);
  });
  addEventListener('blur', releaseKeys);
  // Ctrl is SYMBOL SHIFT, and Ctrl+W closes a tab: make the browser ask before closing while Ctrl is down.
  addEventListener('beforeunload', (e) => { if (keyboard.holdingCtrl) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) navigator.keyboard?.unlock?.(); releaseKeys(); });
  document.addEventListener('visibilitychange', () => { releaseKeys(); if (sfx) setSoundPaused(sfx, document.hidden || paused); last = performance.now(); });

  // Buttons give the keyboard back, so Space and Enter go to the 2068 and not to the last button.
  const button = (id, action) => $(id).addEventListener('click', (e) => { e.currentTarget.blur(); action(); });
  button('load', () => $('file').click());
  button('eject', eject);
  button('reset', () => { reset(); if (paused) setPaused(false); say(''); });
  button('pause', () => setPaused(!paused));
  button('fullscreen', () => toggleFullScreen().catch((error) => say(`Full screen is not available: ${error.message}`, true)));
  button('sound', () => {
    settings.muted = !settings.muted;
    if (sfx) setSoundMuted(sfx, settings.muted);
    showSettings();
    store.set('settings', settings);
  });
  button('joystick', () => {
    settings.joystick = !settings.joystick;
    releaseKeys();
    showSettings();
    store.set('settings', settings);
  });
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
  const response = await fetch(new URL(`../roms/${name}`, import.meta.url));
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

// The video ROM, its screen bank and doors (rom-video/build.mjs): *mode 1 and 2 turn it on.
async function videoRom() {
  const table = JSON.parse(new TextDecoder().decode(await rom('video-doors.json')));
  return { image: await rom('ts2068-0-video.rom'), bank: await rom('screen-bank.bin'), table };
}

async function start() {
  const pair = async (name) => ({ home: await rom(`${name}-0.rom`), ex: await rom(`${name}-1.rom`) });
  bundledRoms = { stock: await pair('ts2068'), 'leap-v2': await pair('leap') };
  bundledRoms['stock-commands'] = { ...bundledRoms.stock, commands: await rom('commands.bin'), video: await videoRom() };
  store = await openStore();
  Object.assign(settings, await store.get('settings'));
  Object.assign(files, await store.get('files'));
  // Remembered choices must still be ones this version can fit.
  settings.slots = { rom: 'stock', extras: 'none', ...settings.slots };
  settings.slots.rom = currentRom(settings.slots.rom);
  if (configFromText(configToText(makeConfig('remembered', settings.slots))).error) settings.slots = stockConfig().slots;
  const info = await bridgeInfo();
  piPretend = !info.bridge;
  piHost = info.bridge ? createBridgeHost({ real: info.real }) : createPretendPi();
  // ?appliance: just the 2068, filling the window.
  document.body.classList.toggle('appliance', new URLSearchParams(location.search).has('appliance'));
  buildMachine();
  image = context.createImageData(canvas.width, canvas.height);
  lab = createLab({
    machine: () => machine, slots: () => settings.slots, setSlots, roms: () => roms, customRoms,
    save: saveMachine, open: () => $('file').click(),
    runDemo: (name, needs) => runDemo(name, needs).catch((error) => say(`Could not run the demo: ${error.message}`, true)), say,
    pi: () => ({ host: piHost, pretend: piPretend, realPins: info.real === true }),
    hold(on) {
      held = on;
      releaseKeys();
      if (sfx) setSoundPaused(sfx, on || paused);
      last = performance.now();
      shownAt = last; shownFrames = stats.frames;             // the speed shown starts again from here
    },
  });
  lab.show();
  wireControls();
  showSettings();
  initSound(FRAME_HZ, (error, ready) => {
    if (error) { console.warn(error); return; }
    sfx = ready;
    machine.sound.listen(sfx.context.sampleRate);
    setSoundMuted(sfx, settings.muted);
    setSoundNeedCallback(sfx, () => { if (pump()) draw(); });
    setSoundStateCallback(sfx, () => { last = performance.now(); });
    resumeSound(sfx);
  });
  // A machine file the bridge was started with (on a Pi, the one on the card) decides the machine.
  if (info.machine) {
    const response = await fetch(new URL('../pi/machine', import.meta.url));
    if (response.ok) await openMachine('the bridge\'s machine file', await response.text());
    else say('The bridge could not read its machine file.', true);
  }
  requestAnimationFrame(tick);
  // For the page test and for looking around from the console.
  globalThis.lab = {
    stats, files,
    get machine() { return machine; },
    get slots() { return settings.slots; },
    get comparing() { return lab.comparing; },
    get spare() { return workMs > 0 ? 1000 / FRAME_HZ / workMs : 0; },
    openMachine,
    get pi() { return piHost; },
    get soundRunning() { return sfx !== null && soundIsRunning(sfx); },
    get typing() { return typing.length > 0; },
  };
}

start().catch((error) => { console.error(error); say(`Could not start: ${error.message}`, true); });
