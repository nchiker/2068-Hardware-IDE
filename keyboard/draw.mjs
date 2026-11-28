#!/usr/bin/env node
// Check layout.mjs and draw it:   node keyboard/draw.mjs
// Writes layout.svg, layout.png (needs headless Chrome) and layout-kle.json, which keyboard-layout-editor.com
// and plate-drawing tools can open.
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { KEYS, UNIT_MM, MAIN, WIDTH, STANDARD_WIDTHS, size } from './layout.mjs';
import { MATRIX_KEY } from '../app/pc-keyboard.js';

const here = (name) => fileURLToPath(new URL(name, import.meta.url));

// ---- checks -------------------------------------------------------------------------------------------
const problems = [];
const count = (kind) => KEYS.filter((k) => k.kind === kind).length;
if (count('stock') !== 42) problems.push(`${count('stock')} TS2068 keys; it has 42`);
const rects = KEYS.flatMap((k) => k.rects.map((r) => ({ ...r, k })));
for (const [i, a] of rects.entries()) {
  for (const b of rects.slice(i + 1)) {
    if (a.k !== b.k && a.y === b.y && a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9) problems.push(`${a.k.label} and ${b.k.label} overlap`);
  }
}
// Every row of the main block is filled from edge to edge, with no gaps.
for (let y = 0; y < 5; y++) {
  let at = MAIN;
  for (const r of rects.filter((r) => r.y === y && r.x >= MAIN).sort((a, b) => a.x - b.x)) {
    if (Math.abs(r.x - at) > 1e-9 && !(y === 2 && r.k.label === 'ENTER' && Math.abs(r.x - at) < 1e-9)) problems.push(`row ${y + 1}: gap or overlap before ${r.k.label}`);
    at = r.x + r.w;
  }
  if (Math.abs(at - MAIN - WIDTH) > 1e-9) problems.push(`row ${y + 1} ends at ${at - MAIN} u, not ${WIDTH}`);
}
for (const k of KEYS) {
  if (k.rects.length !== 1 || !STANDARD_WIDTHS.includes(k.rects[0].w)) problems.push(`${k.label} is not a standard size`);
}
// The letter rows are offset as on a PC: measured from "1", Q is 0.5 u right, A 0.75 u, Z 1.25 u.
const startOf = (label) => KEYS.find((k) => k.label === label).rects[0].x;
for (const [label, offset] of [['Q', 0.5], ['A', 0.75], ['Z', 1.25]]) {
  if (Math.abs(startOf(label) - startOf('1') - offset) > 1e-9) problems.push(`${label} is ${startOf(label) - startOf('1')} u from 1, not ${offset}`);
}
// The arrows sit as on a PC: left, down, right in a row with up directly above down.
const where = (label) => KEYS.find((k) => k.label === label).rects[0];
const [up, left, down, right] = ['↑', '←', '↓', '→'].map(where);
if (!(left.y === down.y && right.y === down.y && left.x === down.x - 1 && right.x === down.x + 1 && up.x === down.x && up.y === down.y - 1)) {
  problems.push('the arrow keys are not in the PC arrangement');
}
// The owner's rule: PC places carry the matching 2068 function. [what a PC has there, what this keyboard has]
const RULE = [['Esc', 'BREAK'], ['Backspace', 'DELETE'], ['Caps Lock', 'CAPS LOCK'], ['Shift', 'CAPS SHIFT'],
  ['Ctrl', 'SYMBOL SHIFT'], ['Alt', 'EXTEND MODE'], ['Enter', 'ENTER'], ['Space', 'SPACE']];
for (const [pc, label] of RULE) {
  const there = KEYS.filter((k) => k.pc === pc);
  if (!there.length || there.some((k) => k.label !== label)) problems.push(`the PC ${pc} place should be ${label}`);
}
// An added key must stand for what the TS2068's own keys say that combination does.
for (const added of KEYS.filter((k) => k.kind === 'added')) {
  for (const name of [...added.combo, ...(added.then ?? [])]) if (!MATRIX_KEY[name]) problems.push(`${added.label}: no stock key called ${name}`);
  if (added.then) {                                   // Extended Mode, then SYMBOL SHIFT + a letter
    const target = KEYS.find((k) => k.kind === 'stock' && k.label === added.then[1]);
    if (target?.extSym !== added.label) problems.push(`${added.label}: the ${added.then[1]} key says ${target?.extSym}`);
    continue;
  }
  if (added.combo.length === 1 || added.combo.join() === 'CS,SS') continue;       // not printed as a legend
  const [shift, base] = added.combo, target = KEYS.find((k) => k.kind === 'stock' && k.label === base);
  const printed = shift === 'CS' ? target?.ext : target?.sym;
  if (!(printed === added.label || (added.label === 'GRAPH' && printed === 'GRAPHICS'))) {
    problems.push(`${added.label} = ${added.combo.join('+')}, but the ${base} key says ${printed}`);
  }
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }

// ---- the drawing -----------------------------------------------------------------------------------------
const U = 84, EDGE = 28, TITLE = 66, FOOT = 66;
const { width, height } = size();
const W = width * U + 2 * EDGE, H = height * U + TITLE + FOOT;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const text = (x, y, s, size_, fill, extra = '') => `<text x="${x}" y="${y}" font-size="${size_}" fill="${fill}" text-anchor="middle" ${extra}>${esc(s)}</text>`;
const fit = (s, room, size_) => (s.length * size_ * 0.62 > room ? `textLength="${room}" lengthAdjust="spacingAndGlyphs"` : '');
const COLOURS = { stock: ['#f4f2ec', '#55575c'], added: ['#ffd76a', '#8a6100'], function: ['#9cc4ff', '#1d4f9e'], spare: ['#dfe1e6', '#7b7f88'] };
const SHORT = { CS: 'CAPS', SS: 'SYM' };

function outline(k, fill, stroke) {
  const style = `fill="${fill}" stroke="${stroke}" stroke-width="1.5"`;
  const px = (u) => EDGE + u * U, py = (u) => TITLE + u * U;
  if (k.rects.length === 1) {
    const [r] = k.rects;
    return `<rect x="${px(r.x) + 3}" y="${py(r.y) + 3}" width="${r.w * U - 6}" height="${U - 6}" rx="8" ${style}/>`;
  }
  const [top, low] = k.rects, right = px(top.x + top.w) - 3;
  return `<path d="M${px(top.x) + 3} ${py(top.y) + 3} H${right} V${py(low.y + 1) - 3} H${px(low.x) + 3} V${py(low.y) - 3} H${px(top.x) + 3} Z" stroke-linejoin="round" ${style}/>`;
}

function draw(k) {
  const r = k.rects[k.rects.length - 1];
  const x = EDGE + r.x * U + 3, y = TITLE + r.y * U + 3, w = r.w * U - 6, h = U - 6, middle = x + w / 2;
  const parts = [outline(k, ...COLOURS[k.kind])];
  if (k.keyword !== undefined) {
    parts.push(text(middle, y + 14, k.ext, 11, '#1b7f3b', fit(k.ext, w - 8, 11)));
    parts.push(text(k.keyword ? x + 17 : middle, y + 37, k.label, 22, '#111', 'font-weight="700"'));
    if (k.keyword) parts.push(text(x + w - 28, y + 35, k.keyword, 11, '#111', fit(k.keyword, 40, 11)));
    parts.push(`<rect x="${x + 7}" y="${y + 43}" width="${w - 14}" height="16" rx="3" fill="#23252a"/>`);
    parts.push(text(middle, y + 55, k.sym, 12, '#fff', fit(k.sym, w - 18, 12)));
    parts.push(text(middle, y + 72, k.extSym, 11, '#b3261e', fit(k.extSym, w - 8, 11)));
    return parts.join('');
  }
  const lines = k.label.length > 6 && r.w < 2 ? k.label.split(' ') : [k.label];
  const big = k.label.length <= 2 ? (k.kind === 'function' ? 22 : 28) : 14;
  lines.forEach((line, i) => parts.push(text(middle, y + h / 2 + 5 + (i - (lines.length - 1) / 2) * 17, line, big, '#111', `font-weight="700" ${fit(line, w - 10, big)}`)));
  if (k.kind === 'added') {
    const keys = (list) => list.map((c) => SHORT[c] ?? c).join('+');
    if (k.then) {
      parts.push(text(middle, y + h - 17, 'EXT, then', 10, '#6b4b00', fit('EXT, then', w - 8, 10)));
      parts.push(text(middle, y + h - 5, keys(k.then), 10, '#6b4b00', fit(keys(k.then), w - 8, 10)));
    } else parts.push(text(middle, y + h - 6, keys(k.combo), 10, '#6b4b00', fit(keys(k.combo), w - 8, 10)));
  }
  if (k.kind === 'spare') parts.push(text(middle, y + h - 6, `PC: ${k.pc}`, 9, '#555', fit(`PC: ${k.pc}`, w - 8, 9)));
  return parts.join('');
}

const mm = (units) => Math.round(units * UNIT_MM);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="DejaVu Sans, Arial, sans-serif">
<rect width="${W}" height="${H}" fill="#cfd2d8"/>
${text(W / 2, 30, 'TS2068 successor keyboard, draft 5: PC habits, 2068 functions', 21, '#111', 'font-weight="700"')}
${text(W / 2, 52, `${KEYS.length} keys: the 2068's ${count('stock')} (cream), ${count('added')} for its combinations (yellow), ${count('function')} function keys (blue), ${count('spare')} spare (grey)`, 14, '#333')}
${KEYS.map(draw).join('\n')}
${text(W / 2, H - 40, `Key area about ${mm(width)} × ${mm(height)} mm at ${UNIT_MM} mm spacing. Yellow keys show the old combination they press.`, 13, '#222')}
${text(W / 2, H - 18, 'On letter and number keys: green = extended mode, black bar = SYMBOL SHIFT, red = extended mode with SYMBOL SHIFT.', 13, '#222')}
</svg>
`;
writeFileSync(here('layout.svg'), svg);

// keyboard-layout-editor.com: an array of rows; each key may be preceded by its offset, width and shape.
const rows = [];
for (let y = 0; y < height; y++) {
  const items = [];
  let cursor = 0;
  // The L-shaped ENTER belongs to its upper row; KLE describes it by the lower (narrow) part.
  for (const k of KEYS.filter((k) => k.rects[0].y === y).sort((a, b) => a.rects[0].x - b.rects[0].x)) {
    const tall = k.rects.length > 1, r = k.rects[tall ? 1 : 0], props = { c: COLOURS[k.kind][0] };
    if (r.x - cursor > 1e-9) props.x = +(r.x - cursor).toFixed(3);
    if (r.w !== 1) props.w = r.w;
    if (tall) Object.assign(props, { h: 2, w2: k.rects[0].w, h2: 1, x2: +(k.rects[0].x - r.x).toFixed(3) });
    items.push(props, k.keyword !== undefined ? `${k.sym}\n${k.label}\n\n\n${k.keyword}` : k.label);
    cursor = r.x + r.w;
  }
  rows.push(items);
}
writeFileSync(here('layout-kle.json'), JSON.stringify([{ name: 'TS2068 successor, draft 5' }, ...rows], null, 1) + '\n');
console.log(`${KEYS.length} keys (${count('stock')} stock, ${count('added')} added, ${count('function')} function, ${count('spare')} spare); ${mm(width)} x ${mm(height)} mm; checks passed`);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { startBrowser, sleep } = await import(pathToFileURL(here('../tests/browser-lib.mjs')));
  const browser = await startBrowser({ outDir: here('.'), width: Math.ceil(W), height: Math.ceil(H) });
  await browser.send('Page.navigate', { url: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64') });
  await sleep(700);
  await browser.shot('layout');
  browser.close();
  process.exit(0);
}
