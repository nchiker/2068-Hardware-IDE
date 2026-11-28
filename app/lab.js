// The lab panels: choose the machine, watch its memory map, and compare two machines on a benchmark.
"use strict";

import { PRESETS, SLOTS, HARDWARE_SLOTS, ROM_LABELS, CONTENTION_LABELS, speedLabel, presetFor, bootCheck, memoryMap } from '../core/config.js';
import { BENCHMARKS, createRun } from '../core/benchmarks.js';

const $ = (id) => document.getElementById(id);
const CUSTOM = 'custom', THIS = 'this';

const fill = (select, options) => select.replaceChildren(...options.map(([value, label]) => new Option(label, value)));
const hex = (value, digits) => value.toString(16).toUpperCase().padStart(digits, '0');
const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

// app: { machine(), slots(), setSlots(slots), roms(), customRoms(), save(), open(), hold(on) }
export function createLab(app) {
  fill($('preset'), [...PRESETS.map((p, i) => [String(i), p.name]), [CUSTOM, 'Your own']]);
  $('preset').options[PRESETS.length].disabled = true;
  fill($('rom'), SLOTS.rom.map((r) => [r, ROM_LABELS[r]]));
  fill($('speed'), SLOTS.speed.map((s) => [String(s), speedLabel(s)]));
  fill($('contention'), SLOTS.contention.map((c) => [c, CONTENTION_LABELS[c]]));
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
    // No real TS2068 runs faster than stock, so how the video chip would treat it is our own assumption.
    $('caveat').textContent = slots.speed > 1 && slots.contention !== 'none'
      ? 'No real 2068 runs this fast: how video delays treat it is our assumption.' : '';
    showBoot();
    updateMap(true);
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
  onChoice('bench', () => showAbout());
  onChoice('other', () => {});
  const onButton = (id, action) => $(id).addEventListener('click', (e) => { e.currentTarget.blur(); action(); });
  onButton('save-machine', () => app.save());
  onButton('open-machine', () => app.open());

  // ---- tabs ---------------------------------------------------------------------------------------------
  let tab = 'memory';
  for (const name of ['memory', 'compare']) {
    onButton(`tab-${name}`, () => {
      tab = name;
      for (const other of ['memory', 'compare']) {
        $(`tab-${other}`).setAttribute('aria-selected', String(other === name));
        $(`${other}-panel`).hidden = other !== name;
      }
      updateMap(true);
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
    if (tab !== 'memory') return;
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
  showAbout();

  return { show, updateMap, get comparing() { return running; } };
}
