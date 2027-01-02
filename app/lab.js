// The lab panel: choose the machine, run demos, look at memory, video and pins, and compare two machines.
"use strict";

import { PRESETS, SLOTS, ROM_LABELS, CONTENTION_LABELS, EXTRAS_LABELS, MEMORY_LABELS, VIDEO_LABELS, ADDED_KB, bootCheck, memoryMap } from '../core/config.js';
import { BENCHMARKS, createRun } from '../core/benchmarks.js';
import { USABLE_PINS } from '../core/pi-part.js';
import { MODES, RESOLUTIONS, COLOURS, screenCost, testPicture } from '../core/scld2.js';
import { FRAME_W, FRAME_H, SCREEN_X, SCREEN_Y, SCREEN_W, SCREEN_H } from '../core/raster.js';
import { STOCK, VIDEO_BANK, BANK_SIZE } from '../core/mapper.js';
import { cpuHz } from '../core/clock.js';

const $ = (id) => document.getElementById(id);
const START_FRAMES = 100;                  // more than enough for stock's start-up to reach $0D31
const STOCK_SLOTS = { rom: 'stock', speed: 1, contention: 'measured', memory: 'stock-48k', video: 'scld', extras: 'none' };

const fill = (select, options) => select.replaceChildren(...options.map(([value, label]) => new Option(label, value)));
const hex = (value, digits) => value.toString(16).toUpperCase().padStart(digits, '0');
const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

// Short names, so a menu is never clipped: "experimental" is said in the note under the menu.
const SPEED_LABEL = (s) => `${s}× · ${(cpuHz(s) / 1e6).toFixed(3)} MHz`;
const SHORT = {
  rom: { stock: 'Classic ROM', 'stock-commands': '* commands ROM', 'leap-v2': 'Leap V2 ROM', leapnext: 'LeapNext ROM', leapnextc: 'LeapNext-C ROM' },
  video: { scld: 'Stock SCLD', scld2: 'SCLD 2' },
  extras: { none: 'None', pi: 'Pi hardware' },
};

// What differs from a stock TS2068: [[name, value]...], empty for a stock machine.
export function differences(slots, ownRom) {
  const list = [];
  if (slots.rom !== STOCK_SLOTS.rom) list.push(['ROM', ROM_LABELS[slots.rom]]);
  if (ownRom) list.push(['ROM', 'your own file']);
  if (slots.speed !== 1) list.push(['Processor', `${slots.speed}×`]);
  if (slots.contention !== 'measured') list.push(['Video delays', CONTENTION_LABELS[slots.contention]]);
  if (slots.memory !== 'stock-48k') list.push(['Memory', MEMORY_LABELS[slots.memory]]);
  if (slots.video !== 'scld') list.push(['Video', SHORT.video[slots.video]]);
  if (slots.extras !== 'none') list.push(['Extras', SHORT.extras[slots.extras]]);
  return list;
}
// A name for the machine, for its file and for the Compare tab: "Stock TS2068", or what is different from it.
export function machineName(slots, ownRom = false) {
  const names = { stock: 'Classic ROM', 'stock-commands': '* commands ROM', 'leap-v2': 'Leap V2 ROM', leapnext: 'LeapNext ROM', leapnextc: 'LeapNext-C ROM' };
  const parts = [ownRom ? 'Your own ROM' : names[slots.rom]];
  if (slots.speed !== 1) parts.push(`${slots.speed}×`);
  if (slots.contention !== 'measured') parts.push(slots.contention === 'none' ? 'no video delays' : "Fuse's delays");
  if (slots.memory !== 'stock-48k') parts.push(MEMORY_LABELS[slots.memory]);
  if (slots.video !== 'scld') parts.push(SHORT.video[slots.video]);
  if (slots.extras !== 'none') parts.push(SHORT.extras[slots.extras]);
  return parts.length === 1 && slots.rom === 'stock' && !ownRom ? 'Stock TS2068' : parts.join(', ');
}

// The demos: one list. needs(slots) says what the demo fits; after is shown when it has loaded. onC: the demo is a BASIC program kept
// as a file on c: (the app puts it there, as NAME.TAP, and types LOAD "c:name"); the other demos are tapes or machine code.
const withMemory = (slots) => (slots.memory === 'stock-48k' ? { memory: 'plus-128k' } : {});
export const DEMOS = [
  { id: 'showcase', name: 'Showcase', file: 'showcase', onC: 'showcase', keys: true, about: 'Fits * commands, SCLD 2, 4x. With music.', needs: (s) => ({ rom: 'stock-commands', video: 'scld2', speed: Math.max(s.speed, 4), ...withMemory(s) }), after: '' },
  { id: 'christmas', name: 'Christmas', file: 'christmas', onC: 'xmas', keys: true, about: 'Fits * commands, SCLD 2, 4x. Snow, a tree, a tune.', needs: (s) => ({ rom: 'stock-commands', video: 'scld2', speed: Math.max(s.speed, 4), ...withMemory(s) }), after: '' },
  { id: 'memory', name: 'Added memory', file: 'memory', onC: 'memory', about: 'Fits memory. BASIC: banks and a table.', needs: (s) => ({ rom: 'stock-commands', ...withMemory(s) }), after: '' },
  { id: 'flipbook', name: 'Flip book', file: 'flipbook', onC: 'flipbook', about: 'Fits * commands, memory. 6 pages played.', needs: (s) => ({ rom: 'stock-commands', ...withMemory(s) }), after: '' },
  { id: 'dma', name: 'Block copy', file: 'dma', onC: 'dma', about: 'Fits * commands, SCLD 2. A tall picture.', needs: (s) => ({ rom: 'stock-commands', video: 'scld2', ...withMemory(s) }), after: '' },
  { id: 'speed', name: 'Speed', file: 'speed', onC: 'speed', about: 'Fits * commands. BASIC: 1x to 8x.', needs: (s) => ({ rom: 'stock-commands', ...withMemory(s) }), after: '' },
  { id: 'chips', name: 'Two chips', file: 'chips', onC: 'chips', about: 'Fits * commands. BASIC: a tune.', needs: (s) => ({ rom: 'stock-commands', ...withMemory(s) }), after: '' },
  { id: 'ask', name: 'Ask the machine', file: 'ask', onC: 'ask', about: 'Fits * commands, SCLD 2. BASIC: @ words.', needs: (s) => ({ rom: 'stock-commands', video: 'scld2', ...withMemory(s) }), after: '' },
  { id: 'keys', name: 'Keys', file: 'keys', onC: 'keys', keys: true, about: 'Fits * commands, SCLD 2. A keyboard.', needs: (s) => ({ rom: 'stock-commands', video: 'scld2', ...withMemory(s) }), after: '' },
  { id: 'network', name: 'Network', file: 'network', onC: 'network', network: true, about: 'Fits * commands. BASIC: web, 2nd 2068.', needs: (s) => ({ rom: 'stock-commands', ...withMemory(s) }), after: '' },
  { id: 'colours', name: 'New colours', file: 'scld2-colours', about: 'Fits SCLD 2. 256 colours.', needs: () => ({ video: 'scld2' }), after: 'Press SPACE for the next screen.' },
  { id: 'modes', name: 'Bigger screens', file: 'scld2-modes', about: 'Fits SCLD 2. Modes 3 to 6.', needs: () => ({ video: 'scld2' }), after: 'Press SPACE for the next mode.' },
  { id: 'draw', name: 'Drawing', file: 'scld2-draw', about: 'Fits SCLD 2. Fill, circles.', needs: () => ({ video: 'scld2' }), after: 'Press SPACE for the next page.' },
  { id: 'video-basic', name: 'Video from BASIC', file: 'video', onC: 'video', about: 'Fits * commands, SCLD 2. A town at dusk.', needs: (s) => ({ rom: 'stock-commands', video: 'scld2', ...withMemory(s) }), after: '' },
  { id: 'files', name: 'Files on c:', file: 'files', onC: 'files', about: 'Fits * commands. Save notes. Run twice.', needs: (s) => ({ rom: 'stock-commands', ...withMemory(s) }), after: '' },
  { id: 'motion', name: 'Motion', file: 'motion', onC: 'motion', about: 'Fits * commands, SCLD 2. Balls, a game.', needs: (s) => ({ rom: 'stock-commands', video: 'scld2', ...withMemory(s) }), after: '' },
  { id: 'pi', name: 'Pi pins', file: 'pi-pins', about: 'Fits Pi: see Look > Pi.', needs: () => ({ extras: 'pi' }), after: 'Press SPACE to stop it.' },
];

// app: { machine(), slots(), setSlots(slots, then), roms(), customRoms(), save(), open(), stockMachine(), hold(on), pi(),
//        runDemo(demo), say(text), refresh(), files }
export function createLab(app) {
  fill($('rom'), SLOTS.rom.map((r) => [r, ROM_LABELS[r]]));
  fill($('speed'), SLOTS.speed.map((s) => [String(s), SPEED_LABEL(s)]));
  fill($('contention'), SLOTS.contention.map((c) => [c, CONTENTION_LABELS[c]]));
  fill($('extras'), SLOTS.extras.map((e) => [e, EXTRAS_LABELS[e]]));
  for (const id of ['memory', 'memory-look']) fill($(id), SLOTS.memory.map((m) => [m, MEMORY_LABELS[m]]));
  fill($('video'), SLOTS.video.map((v) => [v, VIDEO_LABELS[v]]));
  fill($('resolution'), RESOLUTIONS.map(([w, h]) => [`${w}x${h}`, `${w}×${h}`]));
  fill($('colours'), COLOURS.map((c) => [String(c), String(c)]));
  $('colours').value = '256';
  fill($('bench'), BENCHMARKS.map((b) => [b.id, b.name]));
  fill($('other'), PRESETS.map((p, i) => [String(i), p.name]));
  $('other').value = '1';

  // A choice made with the mouse hands the keyboard back to the 2068; one made with the keys keeps it.
  let byPointer = false;
  addEventListener('pointerdown', () => { byPointer = true; }, true);
  addEventListener('keydown', () => { byPointer = false; }, true);
  const letGo = (element) => { if (byPointer) element.blur(); };

  let checking = 0;
  function showBoot() {
    const line = $('boots'), turn = ++checking;
    line.className = 'hint one';
    if (app.customRoms()) { line.textContent = 'ROM starts: not checked, your own ROM is loaded'; return; }
    line.textContent = 'ROM starts: checking…';
    const steps = bootCheck(app.slots(), app.roms());
    const advance = () => {                               // a slice at a time, so the machine on screen keeps going
      if (turn !== checking) return;                      // the choice changed: this check no longer matters
      const step = steps.next();
      if (!step.done) { setTimeout(advance, 4); return; }
      line.textContent = step.value.boots ? 'ROM starts: yes' : `ROM starts: no, ${step.value.why}`;
      line.classList.toggle('warn', !step.value.boots);
    };
    setTimeout(advance, 30);
  }

  let resultFor = '';
  const signature = () => JSON.stringify([app.slots(), app.customRoms()]);
  function clearResults() {
    $('results').hidden = true;
    $('verdict-wait').textContent = '';
    resultFor = '';
  }

  function show() {
    const slots = app.slots();
    $('rom').value = slots.rom;
    $('speed').value = String(slots.speed);
    $('contention').value = slots.contention;
    $('extras').value = slots.extras;
    $('memory').value = $('memory-look').value = slots.memory;
    $('video').value = slots.video;
    $('cpuhint').textContent = slots.speed === 1 ? '1× is a real 2068.' : slots.speed === 8 ? '8× is experimental: no real 2068 does this.' : 'Faster than any real 2068.';
    $('cpuhint').classList.toggle('warn', slots.speed === 8);
    const assumed = slots.speed > 1 && slots.contention !== 'none';
    $('caveat').textContent = assumed ? 'No real 2068 runs this fast: how video delays treat it is our assumption.'
      : 'Time the processor waits for the video chip. “Measured” is like a real 2068.';
    $('caveat').classList.toggle('warn', assumed);
    const own = app.customRoms(), list = differences(slots, own);
    const box = $('fitted');
    box.replaceChildren();
    const title = document.createElement('b');
    title.textContent = list.length ? 'Differs from stock:' : 'Stock TS2068';
    box.append(title, list.length ? list.map(([name, value]) => `${name}: ${value}`).join(' · ') : 'Nothing added or changed.');
    $('mine').textContent = `${machineName(slots, own)}. This is the machine as it is now, with what is fitted.`;
    if (signature() !== resultFor) clearResults();
    showBoot();
    updateMap(true);
    updatePins(true);
    updateVideo(true);
  }

  const change = (changes, then) => app.setSlots({ ...app.slots(), ...changes }, then);
  const onChoice = (id, action) => $(id).addEventListener('change', () => { app.say(''); letGo($(id)); action($(id).value); });
  const onButton = (id, action) => $(id).addEventListener('click', (e) => { app.say(''); if (e.detail > 0) e.currentTarget.blur(); action(); });
  onChoice('rom', (value) => change({ rom: value }));
  onChoice('speed', (value) => change({ speed: Number(value) }));
  onChoice('contention', (value) => change({ contention: value }));
  onChoice('extras', (value) => change({ extras: value }));
  onChoice('memory', (value) => change({ memory: value }));
  onChoice('memory-look', (value) => change({ memory: value }));
  onChoice('video', (value) => change({ video: value }));
  onChoice('resolution', () => updateVideo(true));
  onChoice('colours', () => { updateVideo(true); });
  onChoice('bench', () => { showAbout(); clearResults(); });
  onChoice('other', () => clearResults());
  onButton('stock-machine', () => app.stockMachine());
  onButton('save-machine', () => app.save());
  onButton('open-machine', () => app.open());

  // ---- tabs (with the arrow keys) -----------------------------------------------------------------------
  let tab = 'machine', sub = 'memory';
  const group = (names, current, setCurrent) => {
    const select = (name, focus = false) => {
      setCurrent(name);
      for (const other of names) {
        $(`tab-${other}`).setAttribute('aria-selected', String(other === name));
        $(`tab-${other}`).tabIndex = other === name ? 0 : -1;
        $(`${other}-panel`).hidden = other !== name;
      }
      if (focus) $(`tab-${name}`).focus();
      updateMap(true);
      updatePins(true);
      updateVideo(true);
    };
    for (const name of names) {
      onButton(`tab-${name}`, () => select(name));
      $(`tab-${name}`).addEventListener('keydown', (e) => {
        const shown = names.filter((n) => !$(`tab-${n}`).hidden), at = shown.indexOf(name), step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (step) { e.preventDefault(); select(shown[(at + step + shown.length) % shown.length], true); }
      });
    }
    select(current);
    return select;
  };
  const looking = (name) => tab === 'look' && sub === name;
  onButton('lab-toggle', () => {
    const open = document.body.classList.toggle('open');
    $('lab-toggle').setAttribute('aria-pressed', String(open));
  });
  const closeDrawer = () => { document.body.classList.remove('open'); $('lab-toggle').setAttribute('aria-pressed', 'false'); };

  // ---- the machine's memory map -------------------------------------------------------------------------
  const rows = Array.from({ length: 8 }, () => {
    const row = document.createElement('tr');
    row.append(...Array.from({ length: 3 }, () => document.createElement('td')));
    $('map').append(row);
    return row.children;
  });
  let drawn = '';
  function updateMap(force = false) {
    updateVideo(force);
    if (!looking('memory')) return;
    updateBanks();
    const machine = app.machine(), map = memoryMap(machine);
    const ports = `$F4 = $${hex(machine.memory.f4, 2)}   $FF = $${hex(machine.video.portFF, 2)}   screen mode ${machine.video.portFF & 7}`;
    const now = JSON.stringify(map) + ports;
    if (!force && now === drawn) return;
    drawn = now;
    map.forEach((chunk, i) => {
      const [address, what, delay] = rows[i];
      address.textContent = `${hex(chunk.start, 4)}–${hex(chunk.end, 4)}`;
      what.textContent = chunk.kind + (chunk.note ? ` · ${chunk.note}` : '');
      delay.textContent = chunk.delayed ? 'delayed' : '';
    });
    $('ports').textContent = ports;
  }

  // ---- added memory and video memory, bank by bank --------------------------------------------------------
  const cell = () => document.createElement('i');
  const hasData = (bytes) => new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4).some((v) => v !== 0);
  let banksDrawn = '';
  // base: for video memory, which of its banks the first square shows now ($48).
  function drawBanks(box, count, ram, first, mapper, pictureBanks, base = null) {
    if (box.childElementCount !== count) box.replaceChildren(...Array.from({ length: count }, cell));
    return Array.from({ length: count }, (_, i) => {
      const bank = first + i;
      const slot = [...mapper.slots].findIndex((b) => b === bank && b !== STOCK);
      const used = hasData(ram.subarray(i * BANK_SIZE, (i + 1) * BANK_SIZE));
      const state = slot >= 0 ? 'shown' : i < pictureBanks ? 'picture' : used ? 'used' : 'free';
      const title = `Bank $${hex(bank, 2)}${base === null ? '' : ` (video memory bank ${base + i})`}${used ? ', has data' : ''}${slot >= 0 ? `, at $${hex(slot * 0x2000, 4)}` : ''}${i < pictureBanks ? ', in the picture' : ''}`;
      return [state, title];
    });
  }
  function updateBanks() {
    const { memory, video } = app.machine().added;
    if (!memory) {
      if (banksDrawn !== 'none') { banksDrawn = 'none'; $('banks').replaceChildren(); $('video-banks').replaceChildren(); $('added-title').textContent = 'No added memory'; $('video-title').textContent = ''; }
      return;
    }
    const shown = video?.mode ? MODES[video.mode] : null, base = video?.windowBase ?? 0;
    const picture = shown ? screenCost(shown.width, shown.height, shown.colours, 1).banks : 0;
    const ramCells = drawBanks($('banks'), memory.bankCount, memory.ram, 0, memory, 0);
    const videoCells = video ? drawBanks($('video-banks'), memory.videoBanks, video.ram.subarray(base * BANK_SIZE), VIDEO_BANK, memory, picture - base, base) : [];
    if (!video) $('video-banks').replaceChildren();
    const now = JSON.stringify([ramCells, videoCells]);
    if (now === banksDrawn && $('banks').firstChild?.dataset.state) return;
    banksDrawn = now;
    $('added-title').textContent = memory.bankCount
      ? `Added memory: ${ADDED_KB[app.slots().memory].toLocaleString('en-US')}K in ${memory.bankCount} banks of 8K` : 'No added memory';
    $('video-title').textContent = video ? `Video RAM: 512K. $E0–$E5 show banks ${base}–${base + memory.videoBanks - 1}` : '';
    for (const [box, cells] of [[$('banks'), ramCells], [$('video-banks'), videoCells]]) {
      cells.forEach(([state, title], i) => { box.children[i].dataset.state = state; box.children[i].title = title; });
    }
  }

  // ---- video: what a screen would cost, a test picture, the palette -------------------------------------------
  const shape = () => {
    const [width, height] = $('resolution').value.split('x').map(Number), colours = Number($('colours').value);
    return screenCost(width, height, colours, cpuHz(app.slots().speed));
  };
  let chosenColour = 0, videoDrawn = '';
  const swatches = Array.from({ length: 256 }, (_, n) => {
    const swatch = document.createElement('i');
    swatch.id = `colour-${n}`;
    swatch.setAttribute('role', 'option');
    swatch.addEventListener('click', () => { chosenColour = n; $('palette').focus({ preventScroll: true }); updateVideo(true); });
    return swatch;
  });
  $('palette').append(...swatches);
  const asHex = (rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
  const shownColours = () => Number($('colours').value);
  const across = () => (shownColours() === 16 ? 4 : 16);
  // The palette is a listbox with one tab stop: the arrow keys move through it.
  $('palette').addEventListener('keydown', (e) => {
    const n = shownColours(), step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -across(), ArrowDown: across() }[e.key];
    let next = chosenColour + (step ?? 0);
    if (e.key === 'Home') next = 0; else if (e.key === 'End') next = n - 1; else if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    chosenColour = Math.max(0, Math.min(n - 1, next));
    updateVideo(true);
  });
  // Sliders in the panel, not the browser's pop-up chooser, which the page cannot keep on the screen.
  const PARTS = ['red', 'green', 'blue'];
  for (const part of PARTS) {
    $(part).addEventListener('input', () => {
      const video = app.machine().added.video;
      if (!video) return;
      video.setColour(chosenColour, PARTS.map((name) => Number($(name).value)));
      updateVideo(true);
      app.refresh();
    });
    // Let go of the slider with the mouse and the keys go back to the 2068.
    $(part).addEventListener('change', () => letGo($(part)));
  }
  // Counted from the drawn picture itself (without the border), not from what the mode promises.
  function coloursOnScreen() {
    const { rgba, height } = app.machine().video.frame(), seen = new Set(), rows = height / FRAME_H;
    for (let y = SCREEN_Y * rows; y < (SCREEN_Y + SCREEN_H) * rows; y++) {
      for (let x = SCREEN_X; x < SCREEN_X + SCREEN_W; x++) seen.add(rgba[y * FRAME_W + x]);
    }
    return seen.size;
  }
  function updateVideo(force = false) {
    if (!looking('video')) return;
    const cost = shape(), video = app.machine().added.video, count = shownColours();
    if (chosenColour >= count) chosenColour = 0;
    const colours = video ? Array.from({ length: count }, (_, n) => asHex(video.colour(n))) : [];
    const counted = coloursOnScreen();
    // The lab's view of what the chip was told: the count in the line, the last few instructions when pointed at.
    const followed = video ? video.seen.bitmap + video.seen.attribute : 0;
    const told = video?.log.length ? `Last told: ${video.log.slice(-6).join('; ')}.` : '';
    // Step F: which picture is shown and drawn on, the view offset, how many sprites are shown (not the count of anything else).
    const motion = video?.mode ? `Showing picture ${video.shown}, drawing on ${video.drawn}. View offset ${video.offset.x}, ${video.offset.y}. Sprites: ${video.sprites.on ? video.sprites.list.length : 0} shown.` : '';
    const now = JSON.stringify([cost, colours, chosenColour, video?.mode, counted, followed, told, count, motion]);
    if (!force && now === videoDrawn) return;
    videoDrawn = now;
    const seconds = cost.copySeconds < 0.095 ? cost.copySeconds.toFixed(3) : cost.copySeconds.toFixed(2);
    $('cost').textContent = `${cost.bytes / 1024}K of video RAM (${cost.banks} banks). Copying a screen: ${seconds} s at ${app.slots().speed}×. `
      + (!cost.mode ? 'Not built yet.' : cost.mode < 3 ? 'Works in the lab.' : 'Works in the lab, not from BASIC yet.');
    $('test-picture').disabled = cost.mode === null;
    $('stock-picture').disabled = !video?.mode;
    $('on-screen').textContent = followed ? `Colours now: ${counted}. Writes followed: ${followed.toLocaleString('en-US')}`
      : `Different colours in the picture now: ${counted}`;
    $('on-screen').title = told;
    $('motion').hidden = !motion;
    $('motion').textContent = motion;
    $('palette-box').hidden = !video;
    $('palette-title').hidden = !!video;
    $('palette-title').textContent = 'The palette and its sliders appear when the SCLD 2 is fitted. Test picture fits it.';
    if (!video) return;
    const side = across();
    $('palette').style.gridTemplateColumns = `repeat(${side}, 1fr)`;
    swatches.forEach((swatch, n) => {
      swatch.hidden = n >= count;
      if (n >= count) return;
      swatch.style.background = colours[n];
      swatch.title = `Colour ${n}: ${colours[n]}`;
      swatch.setAttribute('aria-selected', String(n === chosenColour));
      swatch.classList.toggle('chosen', n === chosenColour);
    });
    $('palette').setAttribute('aria-activedescendant', `colour-${chosenColour}`);
    $('edit-name').textContent = `Colour ${chosenColour}: ${colours[chosenColour]}. Click, or use the arrows.`;
    video.colour(chosenColour).forEach((value, i) => { $(PARTS[i]).value = value; $(`${PARTS[i]}-value`).textContent = value; });
  }

  // ---- the Pi's pins ------------------------------------------------------------------------------------
  const numbers = Array.from({ length: 32 }, (_, pin) => pin).filter((pin) => USABLE_PINS & (1 << pin));
  const buttons = numbers.map((pin) => {
    const button = document.createElement('button');
    button.id = `pin-${pin}`;
    // With a pretend Pi, clicking wires an input: not connected, then to ground, then to 3.3 V.
    button.addEventListener('click', (e) => {
      app.say('');
      if (e.detail > 0) button.blur();
      const { host, pretend } = app.pi();
      if (!pretend) return;
      const now = host.driven(pin);
      host.drive(pin, now === null ? 0 : now === 0 ? 1 : null);
      updatePins(true);
    });
    return button;
  });
  $('pins').append(...buttons);
  let pinsDrawn = '';
  function updatePins(force = false) {
    if (!looking('pi')) return;
    const { host, pretend, realPins } = app.pi(), fitted = app.slots().extras === 'pi';
    const state = host.state ?? { out: 0, level: 0, up: 0, down: 0 }, levels = host.levels();
    const status = !fitted ? 'Not fitted. Choose Pi hardware under Extras on the Machine tab.'
      : pretend ? 'Pretend pins. Click an input to wire it to 0 or 1.'
        : !host.status().connected ? `The bridge is not answering. ${host.problem}`
          : realPins ? 'REAL PINS, through the bridge.' : 'Bridge connected, with pretend pins.';
    const cells = numbers.map((pin) => {
      const bit = 1 << pin, high = levels & bit ? 1 : 0;
      const wiredTo = pretend && fitted ? host.driven(pin) : null;
      const wired = wiredTo === null ? '' : ` wired ${wiredTo}`;
      if (fitted && state.out & bit) return ['out', `${pin} out ${high}`];
      if (fitted && (state.up | state.down) & bit) return ['in', `${pin} in ${high}${wired}`];
      return ['off', `${pin} —${wired}`];
    });
    const now = JSON.stringify([status, cells, fitted, pretend]);
    if (!force && now === pinsDrawn) return;
    pinsDrawn = now;
    $('pi-status').textContent = status;
    cells.forEach(([kind, label], i) => { buttons[i].dataset.kind = kind; buttons[i].textContent = label; buttons[i].disabled = !fitted || !pretend; });
  }

  // ---- demos --------------------------------------------------------------------------------------------
  for (const demo of DEMOS) {
    const button = document.createElement('button');
    button.id = `demo-${demo.id}`;
    button.className = 'demo';
    const name = document.createElement('b');
    name.textContent = demo.name;
    const about = document.createElement('span');
    about.textContent = demo.about + (demo.after ? ' ' + demo.after.replace(/^Press SPACE.*/, 'SPACE moves on.') : '');
    button.append(name, about);
    button.addEventListener('click', (e) => { app.say(''); if (e.detail > 0) button.blur(); app.runDemo(demo); });
    $('demo-list').append(button);
  }

  // ---- compare ------------------------------------------------------------------------------------------
  function showAbout() {
    $('about').textContent = BENCHMARKS.find((b) => b.id === $('bench').value).about;
  }
  let running = false;
  async function compare() {
    if (running) return;
    running = true;
    $('run').disabled = true;
    $('results').hidden = true;
    app.hold(true);                                        // the machine on screen waits, so the timing is fair
    const benchmark = BENCHMARKS.find((b) => b.id === $('bench').value), other = PRESETS[Number($('other').value)];
    const sides = [{ name: 'A: yours', slots: app.slots() }, { name: `B: ${other.name}`, slots: other.slots }];
    const started = signature();
    try {
      for (const [i, side] of sides.entries()) {
        $('verdict-wait').textContent = `Running on machine ${i === 0 ? 'A' : 'B'}…`;
        await pause();
        const run = createRun(benchmark, side.slots, app.roms());
        for (;;) { side.result = run.step(); if (side.result) break; await pause(); }
        $(`time-${i}`).textContent = `${side.result.seconds.toFixed(3)} s`;
        $(`name-${i}`).textContent = `${side.name}, ${side.result.seconds.toFixed(3)} s`;
        $(`host-${i}`).textContent = `${(side.result.seconds / side.result.hostSeconds).toFixed(1)}× real time`;
      }
      const [a, b] = sides.map((s) => s.result.seconds), ratio = a / b, longest = Math.max(a, b);
      $('verdict').textContent = Math.abs(ratio - 1) < 0.005 ? 'A and B take the same time.'
        : ratio > 1 ? `B (${other.name}) is ${ratio.toFixed(2)}× as fast as A (yours).`
          : `A (yours) is ${(1 / ratio).toFixed(2)}× as fast as B (${other.name}).`;
      $('bar-0').style.width = `${(a / longest) * 100}%`;
      $('bar-1').style.width = `${(b / longest) * 100}%`;
      $('verdict-wait').textContent = '';
      resultFor = started;
      $('results').hidden = signature() !== started;       // the machine changed meanwhile: no result
    } catch (error) {
      console.error(error);
      $('verdict-wait').textContent = `Could not run: ${error.message}`;
    } finally {
      app.hold(false);
      $('run').disabled = false;
      running = false;
    }
  }
  onButton('run', compare);
  onButton('test-picture', () => {
    const { mode } = shape();
    if (mode === null) return;
    const draw = (fitted) => {
      // A machine just rebuilt has not started yet, and stock's start-up turns new parts off: let it get past that.
      const machine = app.machine();
      for (let i = 0; i < START_FRAMES && machine.added.startup.seen.startups === 0; i++) machine.runFrame();
      testPicture(machine.added.video, mode);
      app.say(`${fitted ? 'Fitted the SCLD 2. Machine restarted. ' : ''}Test picture drawn. “Stock picture” goes back.`);
      updateVideo(true);
      app.refresh();
    };
    if (!app.machine().added.video) change({ video: 'scld2' }, () => draw(true)); else draw(false);
  });
  onButton('stock-picture', () => { app.machine().added.video?.setMode(0); updateVideo(true); app.refresh(); });
  showAbout();
  group(['machine', 'demos', 'media', 'look', 'compare', 'system'], tab, (name) => { tab = name; });
  group(['memory', 'video', 'pi'], sub, (name) => { sub = name; });
  show();

  return { show, updateMap, updatePins, closeDrawer, get comparing() { return running; } };
}
