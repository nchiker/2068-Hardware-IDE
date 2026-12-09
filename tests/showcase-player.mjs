// The Showcase demo's music player (demos/showcase-player.asm), loaded as the demo loads it (the tape block after the program, from c:)
// and watched: a tick for every frame through the "*" words, the program's own hardware register choice kept, the tune on both chips,
// the bang, and quiet with the stock interrupt after BREAK, STOP, an error, a POKE and NEW.      node tests/showcase-player.mjs
"use strict";
import { rom } from './motion-lib.mjs';
import { machine, run, text, enter, chord } from './commands-lib.mjs';
import { BREAK } from './rom-compare/keymap.mjs';
import { basicTape, assemble } from '../demos/basic-tape.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const ORG = 63488, ON = 63491, TICKS = 63492, BANG = 63494, LEVELS = 63495, MARK = 63501, STEP = 63502;
const code = assemble('showcase-player');
const peek = (m, a) => m.bus.peek(a);
const ticks = (m) => peek(m, TICKS) | (peek(m, TICKS + 1) << 8);
const frames = (m) => peek(m, 23672) | (peek(m, 23673) << 8) | (peek(m, 23674) << 16);
const one = (m) => Array.from(m.sound.regs), two = (m) => Array.from(m.added.sound2.regs);
const volumes = (m) => [...two(m).slice(8, 11), ...one(m).slice(8, 11)];
const quiet = (m) => volumes(m).every((v) => v === 0) && m.cpu.state.im === 1 && peek(m, ON) === 0;
const playing = (m) => peek(m, ON) === 1 && m.cpu.state.im === 2 && m.cpu.state.i === 0xFD;

// The program: load the code once, start it, then every kind of "*" word in a loop. The program chooses hardware register 9 and reads it
// back (the app's speed): the interrupt must not change the choice.
const LOOP = [
  [10, 'CLEAR 63487: IF PEEK 63501<>83 THEN LOAD ""CODE'],
  [20, 'RANDOMIZE USR 63488: LET n=0: LET b=0: DIM s(64,4): DIM a$(300)'],
  [30, 'FOR i=1 TO 64: LET s(i,1)=i*3: LET s(i,3)=1: LET s(i,4)=1: NEXT i'],
  [40, 'LET m=@max: *speed @max'],
  [100, 'LET n=n+1: *mode 2: INK 3: *box 0,0,255,175: *copy 0,0,64,64,128,64'],
  [110, '*palette 20,n,0,0: *sprites s(): *camera n,0: *flip: *flip'],
  [120, '*store 0,0,a$: *fetch 0,0,a$: *dma 256,0,0,0,40000'],
  [130, 'FOR i=1 TO 20: OUT 39,9: IF IN 47<>LN m/LN 2 THEN LET b=b+1'],
  [140, 'NEXT i: POKE 65030,n: POKE 65031,b: *mode 6: PRINT "sixty four";n'],
  [150, 'GO TO 100'],
];
function start(speed, lines = LOOP) {
  const m = machine(rom, { memory: 'plus-128k', video: 'scld2', speed }, false);
  m.added.storage.host.put('PLAY.TAP', basicTape('play', lines, code, ORG));
  enter(m, '{LOAD} "c:play"', 60);
  return m;
}

for (const speed of [1, 4]) {
  const m = start(speed);
  check(`${speed}x: the code loads from the tape block after the program and plays`, peek(m, MARK) === 83 && playing(m), `mark ${peek(m, MARK)} on ${peek(m, ON)} im ${m.cpu.state.im}`);
  run(m, 60);
  const f0 = frames(m), t0 = ticks(m);
  run(m, 1200);
  const f = frames(m) - f0, t = ticks(m) - t0;
  check(`... a tick for every frame through *mode, *box, *copy, *sprites, *flip, *store, *dma (the tempo is the frame's)`, Math.abs(f - t) <= 1 && f > 1100, `frames ${f}, ticks ${t}`);
  const passes = peek(m, 65030), bad = peek(m, 65031), running = peek(m, 23610) === 0xFF;
  check(`... the program's own register choice was never changed, and no error`, passes > 1 && bad === 0 && running, `${passes} passes, ${bad} wrong, ERR_NR ${peek(m, 23610)}`);
}

// ---- the tune --------------------------------------------------------------------------------------------------------------------
const m = start(4, [[10, 'CLEAR 63487: IF PEEK 63501<>83 THEN LOAD ""CODE'], [20, 'RANDOMIZE USR 63488'], [30, 'PAUSE 0: GO TO 30']]);
const mixers = new Set(), steps = [], heard = [0, 0, 0, 0, 0, 0], tune = new Set(), noise = new Set(), selected = new Set(), bass = new Set();
let last = -1, level = true;
for (let f = 0; f < 920; f++) {                               // a whole loop is 128 steps of 7 frames
  run(m, 1);
  mixers.add(`${two(m)[7]},${one(m)[7]}`);
  selected.add(m.sound.portRead(0xF6));                      // what chip 1's chosen register reads: the mixer
  volumes(m).forEach((v, i) => { heard[i] = Math.max(heard[i], v); });
  if (volumes(m).some((v, i) => v !== peek(m, LEVELS + i))) level = false;
  tune.add(two(m)[0] | (two(m)[1] << 8)); bass.add(one(m)[0] | (one(m)[1] << 8)); noise.add(two(m)[6]);
  const s = peek(m, STEP);
  if (s !== last) { steps.push([f, s]); last = s; }
}
check('chip 2 has tone A, B and noise C, chip 1 its three tones, and the mixers are never written again', [...mixers].join() === '28,56', [...mixers].join(' / '));
check('chip 1 is always left with register 7 chosen (stock\'s report write cannot go astray)', [...selected].join() === '56', [...selected].join());
check('all six voices are heard: tune, harmony, drums, bass, two chord notes', heard.every((v) => v >= 9), heard.join());
check('the six volumes BASIC can PEEK are the chips\' volumes', level);
const gaps = new Set(steps.slice(2).map(([f], i) => f - steps[i + 1][0]));
check('a step every 7 frames, round 128 steps', [...gaps].join() === '7' && steps.some(([, s], i) => i && s === 0 && steps[i - 1][1] === 127), `${[...gaps]} frames`);
check('the tune has many notes (A4 is 251), the bass its own, the drums three noises', tune.size >= 10 && tune.has(251) && bass.size >= 8 && [31, 9, 2].every((p) => noise.has(p)), `${tune.size} tune, ${bass.size} bass, noise ${[...noise]}`);

// ---- the bang --------------------------------------------------------------------------------------------------------------------
m.memory.ram[BANG] = 1;
run(m, 2);
const loud = two(m)[10], deep = two(m)[6];
let rose = 0, was = loud, length = 2;
const during = new Set();
while (peek(m, BANG) && length < 200) { run(m, 1); length++; during.add(two(m)[6]); if (two(m)[10] > was) rose++; was = two(m)[10]; }
check('POKE 63494,1: a deep bang that dies away over about a second, no drum hit inside it; then the drums go on', loud >= 14 && deep === 31 && rose === 0 && length > 40 && length < 80 && [...during].join() === '31', `volume ${loud}, ${length} frames, noise ${[...during]}`);
run(m, 120);
check('... the drums are back', two(m)[6] !== 31 || two(m)[10] > 0, `${two(m)[6]} ${two(m)[10]}`);

// ---- stopping --------------------------------------------------------------------------------------------------------------------
chord(m, BREAK); run(m, 20);
const counting = () => { const a = frames(m); run(m, 30); return frames(m) - a; };
check('BREAK: both chips quiet, interrupt mode 1, FRAMES still counting', quiet(m) && two(m)[7] === 0xFF && (one(m)[7] & 0x3F) === 0x3F && counting() >= 29, `${volumes(m)} im ${m.cpu.state.im} mixers ${two(m)[7]},${one(m)[7]}`);
check('... BASIC answers', /0 OK/.test(enter(m, '{PRINT} 2+2', 40)), text(m).slice(-40));
enter(m, '{RANDOMIZE} {USR} 63488', 0);
check('a report quiets it at once: the "0 OK" of a typed start', (run(m, 10), quiet(m)));
// Counted at the disk: a second LOAD ""CODE would read the file again.
const disk = m.added.storage.host, reading = disk.read.bind(disk);
let reads = 0;
disk.read = (...args) => { reads++; return reading(...args); };
enter(m, '{RUN}', 60);
check('RUN again: the code is not loaded again and it plays', playing(m) && reads === 0, `on ${peek(m, ON)}, ${reads} reads ${text(m).slice(-60)}`);
m.memory.ram[ON] = 0; run(m, 3);
check('POKE 63491,0 stops it: volumes 0, interrupt mode 1', quiet(m), `${volumes(m)} im ${m.cpu.state.im}`);
chord(m, BREAK); run(m, 20);
for (const [label, line] of [['STOP', '{STOP}'], ['an error', '{PRINT} 1/0']]) {
  enter(m, '{RUN}', 60);
  const before = playing(m);
  chord(m, BREAK); run(m, 20);
  enter(m, line, 30);
  check(`${label} after it: quiet`, before && quiet(m), `${volumes(m)} ${text(m).slice(-40)}`);
}
enter(m, '{RUN}', 60);
chord(m, BREAK); run(m, 20);
enter(m, '{NEW}', 100);
chord(m, ['ENTER']); run(m, 20);
check('NEW: quiet, the stock interrupt, and BASIC answers', m.cpu.state.im === 1 && volumes(m).every((v) => v === 0) && /0 OK/.test(enter(m, '{PRINT} 2+2', 40)), `${volumes(m)} im ${m.cpu.state.im}`);
done();
