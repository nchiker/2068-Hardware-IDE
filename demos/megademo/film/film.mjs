#!/usr/bin/env node
// The mock-up film of SECOND SUNRISE (docs/MEGADEMO_PLAN.md, step B0): every scene at its planned size, colours, rate
// and length, drawn by this PC within the board's limits, with rough music. Not the board, not the lab. Needs ffmpeg.
//   node demos/megademo/film/film.mjs                     the whole film: out/sunrise-mockup.mp4
//   node demos/megademo/film/film.mjs --scene 5 [--still]  one scene, without sound (or only its stills; --at 0,96,-2: which)
// Prints each scene's movement figure and the highest of each count the plan limits; stills go to out/stills/.
"use strict";
import { spawn, execFile, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { availableParallelism } from 'node:os';
import { screen, glyph } from './screen.mjs';
import { score, wav, pulse, SECTIONS, FRAMES } from './music.mjs';
import { RATE, greys, meter } from '../lib/motion.mjs';
import { writeRgb } from '../lib/png.mjs';
import { burst } from './scenes/burst.mjs';
import { solids } from './scenes/solids.mjs';
import { road } from './scenes/road.mjs';
import { glass } from './scenes/glass.mjs';
import { tunnel } from './scenes/tunnel.mjs';
import { dots } from './scenes/dots.mjs';
import { twist } from './scenes/twist.mjs';
import { rotor } from './scenes/rotor.mjs';
import { pour } from './scenes/pour.mjs';
import { thread } from './scenes/thread.mjs';
import { waves } from './scenes/waves.mjs';
import { megamix } from './scenes/megamix.mjs';
import { finale } from './scenes/finale.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url)), OUT = HERE + 'out/';
const SCENE = [burst, solids, road, glass, tunnel, dots, twist, rotor, pour, thread, waves, megamix, finale];
const STILLS = 8;

// what a scene is told: the frame in the show, and the beat
function context(sc, start, len, f) {
  const g = start + f;
  const since = (list, at = f) => { let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; if (list[m] <= start + at) lo = m + 1; else hi = m; } return lo ? start + at - list[lo - 1] : 1e9; };
  return {
    start, len, kicks: sc.kicks, snares: sc.snares, since,
    kick: () => pulse(sc.kicks, g), snare: () => pulse(sc.snares, g), kickAt: (at) => pulse(sc.kicks, start + at),
    count: (list, from, to) => list.filter((x) => x >= from && x <= to).length,
    as: (s2, l2, f2) => context(sc, s2, l2, f2),
  };
}

// the film's own words, in the border, outside anything the board would draw
function write(rgb, text, cy) {
  const x0 = (640 - text.length * 8) >> 1;
  for (let y = 0; y < 16; y++) for (let x = -6; x < text.length * 8 + 6; x++) {
    const at = 3 * (640 * (cy + y) + x0 + x), on = x >= 0 && x < text.length * 8 && glyph(text[x >> 3], x & 7, y);
    rgb[at] = on ? 235 : 0; rgb[at + 1] = on ? 235 : 0; rgb[at + 2] = on ? 200 : 0;
  }
}

async function render(index, stillsOnly, at) {
  const sec = SECTIONS[index], sc = score(), s = screen(), rgb = Buffer.alloc(640 * 480 * 3);
  const whole = meter(), area = meter();
  let ff = null, done = null, sampled = 0;
  if (!stillsOnly) {
    ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '640x480', '-r', '60', '-i', '-', '-vf', 'scale=1280:960:flags=neighbor,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-threads', '2', OUT + 'seg' + (index + 1) + '.mp4'], { stdio: ['pipe', 'inherit', 'inherit'] });
    done = new Promise((ok, no) => ff.on('close', (code) => (code ? no(new Error('ffmpeg ' + code)) : ok())));
  }
  const stillAt = new Set(at ?? Array.from({ length: STILLS }, (_, i) => Math.floor((i + 0.55) * sec.frames / STILLS) + (i * 7) % 23));
  for (let f = 0; f < sec.frames; f++) {
    if (stillsOnly && !stillAt.has(f)) continue;
    s.begin();
    SCENE[index](s, f, context(sc, sec.start, sec.frames, f));
    // the cut: one plain colour while the next scene sets up (4 frames, the plan allows 6)
    if (f < 4 && index && sec.name !== 'MEGAMIX') { const c = [0, 0xFFE0A0, 0xFFF090, 0xE8A820, 0x000000, 0xFFFFFF, 0x000000, 0xC8A000, 0xF8C800, 0x000000, 0x000000, 0x000000, 0x000000][index]; s.begin(); s.pal[1] = c; s.pal[16] = c; s.clear(16); s.border = 1; }
    s.compose(rgb);
    if (f >= sampled * 60 / RATE) { sampled++; whole.add(greys(rgb)); area.add(greys(rgb, true)); }
    write(rgb, 'MOCK-UP: drawn on a PC, not the board', 14);
    const time = Math.floor((sec.start + f) / 60);
    write(rgb, (index + 1) + '/13 ' + sec.name + '  ' + Math.floor(time / 60) + ':' + String(time % 60).padStart(2, '0'), 450);
    if (stillAt.has(f)) writeRgb(OUT + 'stills/' + String(index + 1).padStart(2, '0') + '-' + [...stillAt].indexOf(f) + '.png', rgb, 640, 480);
    if (ff && !ff.stdin.write(Buffer.from(rgb))) await new Promise((ok) => ff.stdin.once('drain', ok));
  }
  if (ff) { ff.stdin.end(); await done; }
  return { index, name: sec.name, whole: whole.result(), area: area.result(), stats: s.stats };
}

const args = process.argv.slice(2), opt = (n) => { const i = args.indexOf(n); return i < 0 ? null : args[i + 1]; };
mkdirSync(OUT + 'stills', { recursive: true });
if (args.includes('--child')) {
  console.log(JSON.stringify(await render(+opt('--scene') - 1, false)));
} else {
  const one = opt('--scene');
  const line = (r) => {
    const m = (x) => x.mean.toFixed(1) + '% (still ' + x.still.toFixed(0) + '%, longest ' + x.longest.toFixed(2) + ' s)';
    console.log(String(r.index + 1).padStart(2) + ' ' + r.name.padEnd(8) + (args.includes('--still') ? '' : ' movement: frame ' + m(r.whole) + '; picture alone ' + m(r.area)) + '  ' + Object.entries(r.stats).map(([k, v]) => k + ' ' + v).join(', '));
  };
  if (one) line(await render(+one - 1, args.includes('--still'), opt('--at')?.split(',').map((x) => (+x < 0 ? SECTIONS[+one - 1].frames + +x : +x))));
  else {
    const results = [], todo = SECTIONS.map((_, i) => i);
    const worker = async () => {
      while (todo.length) {
        const i = todo.shift();
        const out = await new Promise((ok, no) => execFile(process.execPath, [fileURLToPath(import.meta.url), '--child', '--scene', String(i + 1)], { maxBuffer: 1 << 22 }, (e, so, se) => (e ? no(new Error(se)) : ok(so))));
        results[i] = JSON.parse(out.trim().split('\n').pop());
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.floor(availableParallelism() / 2)) }, worker));
    results.forEach(line);
    const mean = (k) => results.reduce((a, r) => a + r[k].mean * SECTIONS[r.index].frames, 0) / FRAMES;
    console.log('whole film: movement, frame ' + mean('whole').toFixed(1) + '%; picture alone ' + mean('area').toFixed(1) + '%');
    writeFileSync(OUT + 'music.wav', wav());
    writeFileSync(OUT + 'list.txt', SECTIONS.map((_, i) => "file 'seg" + (i + 1) + ".mp4'\n").join(''));
    const film = OUT + 'sunrise-mockup.mp4';
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', OUT + 'list.txt', '-i', OUT + 'music.wav', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-shortest', film]);
    SECTIONS.forEach((_, i) => rmSync(OUT + 'seg' + (i + 1) + '.mp4'));
    rmSync(OUT + 'list.txt');
    console.log(film);
  }
}
