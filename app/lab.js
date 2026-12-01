// The lab panels: choose the machine, watch its memory map, and compare two machines on a benchmark.
"use strict";

import { PRESETS, SLOTS, HARDWARE_SLOTS, ROM_LABELS, CONTENTION_LABELS, EXTRAS_LABELS, MEMORY_LABELS, VIDEO_LABELS, ADDED_KB, speedLabel, presetFor, bootCheck, memoryMap } from '../core/config.js';
import { BENCHMARKS, createRun } from '../core/benchmarks.js';
import { USABLE_PINS } from '../core/pi-part.js';
import { MODES, RESOLUTIONS, COLOURS, screenCost, testPicture } from '../core/scld2.js';
import { FRAME_W, FRAME_H, SCREEN_X, SCREEN_Y, SCREEN_W, SCREEN_H } from '../core/raster.js';
import { STOCK, VIDEO_BANK, BANK_SIZE } from '../core/mapper.js';
import { cpuHz } from '../core/clock.js';

const $ = (id) => document.getElementById(id);
const CUSTOM = 'custom', THIS = 'this';
const START_FRAMES = 100;                  // more than enough for stock's start-up to reach $0D31

const fill = (select, options) => select.replaceChildren(...options.map(([value, label]) => new Option(label, value)));
const hex = (value, digits) => value.toString(16).toUpperCase().padStart(digits, '0');
const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

// app: { machine(), slots(), setSlots(slots), roms(), customRoms(), save(), open(), hold(on), pi(), runDemo(name, needs), say(text) }
export function createLab(app) {
  fill($('preset'), [...PRESETS.map((p, i) => [String(i), p.name]), [CUSTOM, 'Your own']]);
  $('preset').options[PRESETS.length].disabled = true;
  fill($('rom'), SLOTS.rom.map((r) => [r, ROM_LABELS[r]]));
  fill($('speed'), SLOTS.speed.map((s) => [String(s), speedLabel(s)]));
  fill($('contention'), SLOTS.contention.map((c) => [c, CONTENTION_LABELS[c]]));
  fill($('extras'), SLOTS.extras.map((e) => [e, EXTRAS_LABELS[e]]));
  fill($('memory'), SLOTS.memory.map((m) => [m, MEMORY_LABELS[m]]));
  fill($('video'), SLOTS.video.map((v) => [v, VIDEO_LABELS[v]]));
  fill($('resolution'), RESOLUTIONS.map(([w, h]) => [`${w}x${h}`, `${w}×${h}`]));
  fill($('colours'), COLOURS.map((c) => [String(c), String(c)]));
  $('colours').value = '256';
  fill($('bench'), BENCHMARKS.map((b) => [b.id, b.name]));
  fill($('other'), PRESETS.map((p, i) => [String(i), p.name]));
  $('other').value = '1';

  let checking = 0;
  function showBoot() {
    const line = $('boots'), turn = ++checking;
    line.className = 'note';
    if (app.customRoms()) { line.textContent = 'ROM starts: not checked, your own ROM is loaded'; return; }
    line.textContent = 'ROM starts: checking…';
    const steps = bootCheck(app.slots(), app.roms());
    const advance = () => {                               // a slice at a time, so the machine on screen keeps going
      if (turn !== checking) return;                      // the choice changed: this check no longer matters
      const step = steps.next();
      if (!step.done) { setTimeout(advance, 4); return; }
      line.textContent = step.value.boots ? 'ROM starts: yes' : `ROM starts: no, ${step.value.why}`;
      line.classList.toggle('bad', !step.value.boots);
    };
    setTimeout(advance, 30);
  }

  function show() {
    const slots = app.slots(), preset = presetFor(slots);
    $('preset').value = preset ? String(PRESETS.indexOf(preset)) : CUSTOM;
    $('rom').value = slots.rom;
    $('speed').value = String(slots.speed);
    $('contention').value = slots.contention;
    $('extras').value = slots.extras;
    $('memory').value = slots.memory;
    $('video').value = slots.video;
    // No real TS2068 runs faster than stock, so how the video chip would treat it is our own assumption.
    $('caveat').textContent = slots.speed > 1 && slots.contention !== 'none'
      ? 'No real 2068 runs this fast: how video delays treat it is our assumption.' : '';
    showBoot();
    updateMap(true);
    updatePins(true);
    updateVideo(true);
  }

  const change = (changes) => { app.setSlots({ ...app.slots(), ...changes }); show(); };
  const onChoice = (id, action) => $(id).addEventListener('change', () => { $(id).blur(); action($(id).value); });
  // A preset changes the hardware and leaves the ROM as it is.
  onChoice('preset', (value) => {
    if (value !== CUSTOM) change(Object.fromEntries(HARDWARE_SLOTS.map((k) => [k, PRESETS[Number(value)].slots[k]])));
  });
  onChoice('rom', (value) => change({ rom: value }));
  onChoice('speed', (value) => change({ speed: Number(value) }));
  onChoice('contention', (value) => change({ contention: value }));
  onChoice('extras', (value) => change({ extras: value }));
  onChoice('memory', (value) => change({ memory: value }));
  onChoice('video', (value) => change({ video: value }));
  onChoice('resolution', () => updateVideo(true));
  onChoice('colours', () => updateVideo(true));
  onChoice('bench', () => showAbout());
  onChoice('other', () => {});
  const onButton = (id, action) => $(id).addEventListener('click', (e) => { e.currentTarget.blur(); action(); });
  onButton('save-machine', () => app.save());
  onButton('open-machine', () => app.open());

  // ---- tabs ---------------------------------------------------------------------------------------------
  let tab = 'memory';
  const TABS = ['memory', 'video', 'compare', 'pi'];
  for (const name of TABS) {
    onButton(`tab-${name}`, () => {
      tab = name;
      for (const other of TABS) {
        $(`tab-${other}`).setAttribute('aria-selected', String(other === name));
        $(`${other}-panel`).hidden = other !== name;
      }
      updateMap(true);
      updatePins(true);
      updateVideo(true);
    });
  }
  onButton('lab-toggle', () => document.body.classList.toggle('lab-open'));

  // ---- memory map ---------------------------------------------------------------------------------------
  const rows = Array.from({ length: 8 }, () => {
    const row = document.createElement('tr');
    row.append(...Array.from({ length: 3 }, () => document.createElement('td')));
    $('map').append(row);
    return row.children;
  });
  let drawn = '';
  function updateMap(force = false) {
    updateVideo(force);
    if (tab !== 'memory') return;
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
      what.dataset.kind = chunk.kind.split(' ')[0].toLowerCase();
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
    $('added').hidden = !memory;
    $('map-note').hidden = memory !== null;
    if (!memory) { banksDrawn = ''; return; }
    const shown = video?.mode ? MODES[video.mode] : null, base = video?.windowBase ?? 0;
    const picture = shown ? screenCost(shown.width, shown.height, shown.colours, 1).banks : 0;
    const ramCells = drawBanks($('banks'), memory.bankCount, memory.ram, 0, memory, 0);
    const videoCells = video ? drawBanks($('video-banks'), memory.videoBanks, video.ram.subarray(base * BANK_SIZE), VIDEO_BANK, memory, picture - base, base) : [];
    if (!video) $('video-banks').replaceChildren();
    const now = JSON.stringify([ramCells, videoCells]);
    if (now === banksDrawn && $('banks').firstChild?.dataset.state) return;
    banksDrawn = now;
    $('added-title').textContent = memory.bankCount
      ? `Added RAM: ${ADDED_KB[app.slots().memory].toLocaleString('en-US')}K in ${memory.bankCount} banks of 8K` : 'No added RAM';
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
    swatch.addEventListener('click', () => { chosenColour = n; updateVideo(true); });
    return swatch;
  });
  $('palette').append(...swatches);
  const asHex = (rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
  // Sliders in the panel, not the browser's pop-up chooser, which the page cannot keep on the screen.
  const PARTS = ['red', 'green', 'blue'];
  for (const part of PARTS) {
    $(part).addEventListener('input', () => {
      const video = app.machine().added.video;
      if (!video) return;
      video.setColour(chosenColour, PARTS.map((name) => Number($(name).value)));
      updateVideo(true);
    });
    // Let go of the slider and the keys go back to the 2068.
    $(part).addEventListener('change', () => $(part).blur());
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
    if (tab !== 'video') return;
    const cost = shape(), video = app.machine().added.video;
    const colours = video ? Array.from({ length: 256 }, (_, n) => asHex(video.colour(n))) : [];
    const counted = coloursOnScreen();
    // The lab's view of what the chip was told: the count in the line, the last few instructions when pointed at.
    const followed = video ? video.seen.bitmap + video.seen.attribute : 0;
    const told = video?.log.length ? `Last told: ${video.log.slice(-6).join('; ')}.` : '';
    const now = JSON.stringify([cost, colours, chosenColour, video?.mode, counted, followed, told]);
    if (!force && now === videoDrawn) return;
    videoDrawn = now;
    const seconds = cost.copySeconds < 0.095 ? cost.copySeconds.toFixed(3) : cost.copySeconds.toFixed(2);
    $('cost').textContent = `${cost.bytes / 1024}K of video RAM (${cost.banks} banks). Copying a screen: ${seconds} s at ${app.slots().speed}×. `
      + (!cost.mode ? 'Not built yet.' : cost.mode < 3 ? 'Works in the lab.' : 'Works in the lab, not from BASIC yet.');
    $('test-picture').disabled = $('video-demo').disabled = cost.mode === null;
    $('stock-picture').disabled = !video?.mode;
    $('on-screen').textContent = followed ? `Colours now: ${counted}. Writes followed: ${followed.toLocaleString('en-US')}`
      : `Different colours in the picture now: ${counted}`;
    $('on-screen').title = told;
    $('palette-title').textContent = video ? '' : 'The palette appears when the SCLD 2 is fitted.';
    $('palette').hidden = $('edit-colour').hidden = !video;
    if (!video) return;
    swatches.forEach((swatch, n) => {
      swatch.style.background = colours[n];
      swatch.title = `Colour ${n}: ${colours[n]}`;
      swatch.classList.toggle('chosen', n === chosenColour);
    });
    $('edit-name').textContent = `Colour ${chosenColour}: ${colours[chosenColour]}. Click a square to pick another.`;
    video.colour(chosenColour).forEach((value, i) => { $(PARTS[i]).value = value; $(`${PARTS[i]}-value`).textContent = value; });
  }

  // ---- the Pi's pins ------------------------------------------------------------------------------------
  const numbers = Array.from({ length: 32 }, (_, pin) => pin).filter((pin) => USABLE_PINS & (1 << pin));
  const buttons = numbers.map((pin) => {
    const button = document.createElement('button');
    button.id = `pin-${pin}`;
    // With a pretend Pi, clicking wires an input: not connected, then to ground, then to 3.3 V.
    button.addEventListener('click', () => {
      button.blur();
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
    if (tab !== 'pi') return;
    const { host, pretend, realPins } = app.pi(), fitted = app.slots().extras === 'pi';
    const state = host.state ?? { out: 0, level: 0, up: 0, down: 0 }, levels = host.levels();
    const status = !fitted ? 'Not fitted: choose it under Extras.'
      : pretend ? 'Pretend pins. Click an input to wire it low or high.'
        : !host.status().connected ? `The bridge is not answering. ${host.problem}`
          : realPins ? 'REAL PINS, through the bridge.' : 'Bridge connected, with pretend pins.';
    const cells = numbers.map((pin) => {
      const bit = 1 << pin, high = levels & bit ? 1 : 0;
      const wired = pretend && host.driven(pin) !== null ? ' (wired)' : '';
      if (fitted && state.out & bit) return ['out', `${pin}  out ${high}`];
      if (fitted && (state.up | state.down) & bit) return ['in', `${pin} in ${high}${wired}`];
      return ['off', `${pin}  —${wired}`];
    });
    const now = JSON.stringify([status, cells]);
    if (!force && now === pinsDrawn) return;
    pinsDrawn = now;
    $('pi-status').textContent = status;
    cells.forEach(([kind, label], i) => { buttons[i].dataset.kind = kind; buttons[i].textContent = label; });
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
    app.hold(true);                                        // the machine on screen waits, so the timing is fair
    const benchmark = BENCHMARKS.find((b) => b.id === $('bench').value), other = PRESETS[Number($('other').value)];
    const sides = [{ name: 'This machine', slots: app.slots() }, { name: other.name, slots: other.slots }];
    try {
      for (const [i, side] of sides.entries()) {
        $('verdict').textContent = `Running on ${side.name}…`;
        await pause();
        const run = createRun(benchmark, side.slots, app.roms());
        for (;;) { side.result = run.step(); if (side.result) break; await pause(); }
        $(`name-${i}`).textContent = side.name;
        $(`time-${i}`).textContent = `${side.result.seconds.toFixed(3)} s`;
        $(`host-${i}`).textContent = `${(side.result.seconds / side.result.hostSeconds).toFixed(1)}× real time`;
      }
      const [a, b] = sides.map((s) => s.result.seconds), ratio = a / b;
      $('verdict').textContent = Math.abs(ratio - 1) < 0.005 ? 'The two take the same time.'
        : ratio > 1 ? `${sides[1].name} is ${ratio.toFixed(2)}× as fast as this machine.`
          : `This machine is ${(1 / ratio).toFixed(2)}× as fast as ${sides[1].name}.`;
      $('results').hidden = false;
    } catch (error) {
      console.error(error);
      $('verdict').textContent = `Could not run: ${error.message}`;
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
    if (!app.machine().added.video) change({ video: 'scld2' });
    // A machine just rebuilt has not started yet, and stock's start-up turns new parts off: let it get past that.
    const machine = app.machine();
    for (let i = 0; i < START_FRAMES && machine.added.startup.seen.startups === 0; i++) machine.runFrame();
    testPicture(machine.added.video, mode);
    app.say('Test picture drawn. “Stock picture” goes back.');
    updateVideo(true);
  });
  onButton('stock-picture', () => { app.machine().added.video?.setMode(0); updateVideo(true); });
  // The demo for the size chosen above: 256 across, or the bigger screens (modes 3-6).
  onButton('video-demo', () => app.runDemo((shape().mode ?? 0) >= 3 ? 'scld2-modes' : 'scld2-colours', { video: 'scld2' }));
  const withMemory = () => (app.slots().memory === 'stock-48k' ? { memory: 'plus-128k' } : {});
  onButton('memory-demo', () => app.runDemo('memory-banks', withMemory()));
  onButton('basic-demo', () => app.runDemo('commands-screens', { rom: 'stock-commands', ...withMemory() }));
  onButton('video-basic-demo', () => app.runDemo('commands-video', { rom: 'stock-commands', video: 'scld2', ...withMemory() }));
  showAbout();

  return { show, updateMap, updatePins, get comparing() { return running; } };
}
