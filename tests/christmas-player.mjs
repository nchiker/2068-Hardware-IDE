// The Christmas demo's music (demos/christmas-player.asm, demos/christmas-tune.inc), loaded as the demo loads it (the tape block after the
// program, from c:) and watched: a tick for every frame through the "*" words, then the two tunes heard note by note against the melodies
// (written here from the tunes as sung: Jingle Bells' chorus, We Wish You a Merry Christmas), the tempo, the six voices, the bang, and quiet
// with the stock interrupt after BREAK, STOP, an error, a POKE and NEW.      node tests/christmas-player.mjs
"use strict";
import { rom } from './motion-lib.mjs';
import { machine, run, text, enter, chord } from './commands-lib.mjs';
import { BREAK } from './rom-compare/keymap.mjs';
import { basicTape, assemble } from '../demos/basic-tape.mjs';
import { PLAYER } from '../demos/christmas-data.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const ON = PLAYER + 3, TICKS = PLAYER + 4, BANG = PLAYER + 6, LEVELS = PLAYER + 7, MARK = PLAYER + 13, STEP = PLAYER + 14, RESULTS = 65030;
const code = assemble('christmas-player');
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
  [10, `CLEAR ${PLAYER - 1}: IF PEEK ${MARK}<>83 THEN LOAD ""CODE`],
  [20, `RANDOMIZE USR ${PLAYER}: LET n=0: LET b=0: DIM s(64,4): DIM a$(300)`],
  [30, 'FOR i=1 TO 64: LET s(i,1)=i*3: LET s(i,3)=1: LET s(i,4)=1: NEXT i'],
  [40, 'LET m=@max: *speed @max'],
  [100, 'LET n=n+1: *mode 2: INK 3: *box 0,0,255,175: *copy 0,0,64,64,128,64'],
  [110, '*palette 20,n,0,0: *sprites s(): *camera n,0: *flip: *flip'],
  [120, '*store 0,0,a$: *fetch 0,0,a$: *dma 256,0,0,0,40000'],
  [130, 'FOR i=1 TO 20: OUT 39,9: IF IN 47<>LN m/LN 2 THEN LET b=b+1'],
  [140, `NEXT i: POKE ${RESULTS},n: POKE ${RESULTS + 1},b: *mode 6: PRINT "sixty four";n`],
  [150, 'GO TO 100'],
];
function start(speed, lines = LOOP) {
  const m = machine(rom, { memory: 'plus-128k', video: 'scld2', speed }, false);
  m.added.storage.host.put('PLAY.TAP', basicTape('play', lines, code, PLAYER));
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
  const passes = peek(m, RESULTS), bad = peek(m, RESULTS + 1), running = peek(m, 23610) === 0xFF;
  check(`... the program's own register choice was never changed, and no error`, passes > 1 && bad === 0 && running, `${passes} passes, ${bad} wrong, ERR_NR ${peek(m, 23610)}`);
}

// ---- the tunes ----------------------------------------------------------------------------------------------------------------------
// The melodies as sung, each note with its octave and its length in eighths (a quarter note is 2). Jingle Bells' chorus is in bars of 4
// beats. We Wish You a Merry Christmas is in bars of 3, so a bar of it is 6 eighths; its pickup "we" is the 2 eighths before. The tag is the
// chorus' first four bars again.
const bells = ['E5/2 E5/2 E5/4', 'E5/2 E5/2 E5/4', 'E5/2 G5/2 C5/3 D5/1', 'E5/8', 'F5/2 F5/2 F5/3 F5/1', 'F5/2 E5/2 E5/2 E5/1 E5/1', 'E5/2 D5/2 D5/2 E5/2', 'D5/4 G5/4',
  'E5/2 E5/2 E5/4', 'E5/2 E5/2 E5/4', 'E5/2 G5/2 C5/3 D5/1', 'E5/8', 'F5/2 F5/2 F5/3 F5/1', 'F5/2 E5/2 E5/2 E5/1 E5/1', 'G5/2 G5/2 F5/2 D5/2', 'C5/6'];
const wish = ['C5/2 C5/1 D5/1 C5/1 B4/1', 'A4/2 A4/2 A4/2', 'D5/2 D5/1 E5/1 D5/1 C5/1', 'B4/2 G4/2 G4/2', 'E5/2 E5/1 F5/1 E5/1 D5/1', 'C5/2 A4/2 G4/1 G4/1', 'A4/2 D5/2 B4/2'];
const melody = [...bells.slice(0, 15), 'C5/6 G4/2', ...wish, 'C5/4 G4/2', ...wish, 'C5/6', ...bells.slice(0, 4)].join(' ').split(' ').map((w) => {
  const [name, length] = w.split('/');
  return { n: 1 + (Number(name[1]) - 2) * 12 + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[name[0]], name, length: Number(length) };
});
let at = 0;
for (const note of melody) { note.step = at; at += note.length; }
check('the melody as sung is 256 eighths long: the chorus (16 bars), We Wish You twice (48 each, pickups included), the tag (4 bars)', at === 256, `${at}`);

const m = start(4, [[10, `CLEAR ${PLAYER - 1}: IF PEEK ${MARK}<>83 THEN LOAD ""CODE`], [20, `RANDOMIZE USR ${PLAYER}`], [30, 'PAUSE 0: GO TO 30']]);
const periodOf = (reg) => reg[0] | (reg[1] << 8), harmonyOf = (reg) => reg[2] | (reg[3] << 8);
const CLOCK = 1764000;
const noteOfPeriod = (p) => { const hz = CLOCK / 16 / p; return Math.round(12 * Math.log2(hz / 65.406)) + 1; };
const mixers = new Set(), heard = [0, 0, 0, 0, 0, 0], tune = new Set(), noise = new Set(), selected = new Set(), bass = new Set();
const perStep = new Map(), onsets = [], steps = [];
let level = true, lastStep = 255, lastLevel = 255;
while (peek(m, STEP) !== 255) run(m, 1);                        // from the last step of a round, so that the sampling starts at its first
for (let f = 0; f < 3840; f++) {                          // a whole loop is 256 steps of 15 frames
  run(m, 1);
  mixers.add(`${two(m)[7]},${one(m)[7]}`);
  selected.add(m.sound.portRead(0xF6));
  volumes(m).forEach((v, i) => { heard[i] = Math.max(heard[i], v); });
  if (volumes(m).some((v, i) => v !== peek(m, LEVELS + i))) level = false;
  tune.add(periodOf(two(m))); bass.add(one(m)[0] | (one(m)[1] << 8)); noise.add(two(m)[6]);
  const s = peek(m, STEP);
  if (s !== lastStep) { steps.push([f, s]); lastStep = s; perStep.set(s, { tune: noteOfPeriod(periodOf(two(m))), harmony: noteOfPeriod(harmonyOf(two(m))), at: f }); }
  const lv = peek(m, LEVELS);
  if (lv > lastLevel) onsets.push(s);
  lastLevel = lv;
}
check('chip 2 has tone A, B and noise C, chip 1 its three tones, and the mixers are never written again', [...mixers].join() === '28,56', [...mixers].join(' / '));
check('chip 1 is always left with register 7 chosen (stock\'s report write cannot go astray)', [...selected].join() === '56', [...selected].join());
check('all six voices are heard: tune, harmony, drums, bass, two chord notes', heard.every((v) => v >= 9), heard.join());
check('the six volumes BASIC can PEEK are the chips\' volumes', level);
const gaps = new Set(steps.slice(1).map(([f], i) => f - steps[i][0]));
run(m, 16);                                                   // the last step (255) has lasted its 15 frames: round again
check('a step every 15 frames (an eighth note, 120 beats a minute), round after 256 steps = 3840 frames = 64 s', [...gaps].join() === '15' && steps.length === 256 && steps[0][1] === 0 && steps.at(-1)[1] === 255 && peek(m, STEP) === 0, `${[...gaps]} frames, ${steps.length} steps, now at step ${peek(m, STEP)}`);

// The tune heard, step by step: the pitch sounding at each step is the melody's, and each note begins where the melody's does.
const sounding = melody.flatMap(({ n, length }) => Array.from({ length }, () => n));
const wrong = sounding.map((n, s) => [s, n, perStep.get(s)?.tune]).filter(([, n, got]) => n !== got);
check('the tune sounds the melody: 256 steps, the pitch of every step is the one sung (Jingle Bells chorus, We Wish You twice, the tag)', wrong.length === 0, wrong.slice(0, 5).map(([s, n, g]) => `step ${s} wants ${n} heard ${g}`).join('; '));
const starts = melody.map((w) => w.step), got = [...new Set(onsets)].filter((s) => s >= 0);
const missing = starts.filter((s) => !got.includes(s)), extra = got.filter((s) => !starts.includes(s));
check('... every note begins on its own step (a repeated note is sounded again), and no other step sounds one', missing.length === 0 && extra.length === 0, `missing ${missing.slice(0, 8)}, extra ${extra.slice(0, 8)}`);
// The notes as heard, in letters, printed so that they can be read against the tunes.
const LETTER = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const spell = (n) => LETTER[(n - 1) % 12] + (2 + Math.floor((n - 1) / 12));
const heardAt = (from, to) => got.filter((st) => st >= from && st < to).map((st) => spell(perStep.get(st).tune)).join(' ');
console.log(`      heard, Jingle Bells:  ${heardAt(0, 126)}`);
console.log(`      heard, We Wish You:   ${heardAt(126, 176)} | ${heardAt(176, 224)}`);
console.log(`      heard, the tag:       ${heardAt(224, 256)}`);
// The harmony: a diatonic third below the tune, at every step.
const SCALE = [0, 2, 4, 5, 7, 9, 11];                          // C major
const degree = (n) => { const o = Math.floor((n - 1) / 12), k = SCALE.indexOf((n - 1) % 12); return k < 0 ? null : o * 7 + k; };
const apart = sounding.map((n, s) => [s, degree(n) - degree(perStep.get(s)?.harmony)]).filter(([, d]) => d !== 2);
check('the harmony sounds a third below the tune (two steps of the scale), at every step', apart.length === 0, apart.slice(0, 5).join(' / '));
check('the bass has its own notes (C, F, G, D), the drums three noises (kick, jingle, bell)', bass.size >= 6 && [31, 4, 2].every((p) => noise.has(p)), `${bass.size} bass notes, noise ${[...noise]}`);

// ---- the bang --------------------------------------------------------------------------------------------------------------------
m.memory.ram[BANG] = 1;
run(m, 2);
const loud = two(m)[10], deep = two(m)[6];
let rose = 0, was = loud, length = 2;
const during = new Set();
while (peek(m, BANG) && length < 200) { run(m, 1); length++; during.add(two(m)[6]); if (two(m)[10] > was) rose++; was = two(m)[10]; }
check(`POKE ${BANG},1: a deep bang that dies away over about a second, no drum hit inside it`, loud >= 14 && deep === 31 && rose === 0 && length > 40 && length < 80 && [...during].join() === '31', `volume ${loud}, ${length} frames, noise ${[...during]}`);
run(m, 120);
check('... the drums are back', two(m)[6] !== 31 || two(m)[10] > 0, `${two(m)[6]} ${two(m)[10]}`);

// ---- stopping --------------------------------------------------------------------------------------------------------------------
chord(m, BREAK); run(m, 20);
const counting = () => { const a = frames(m); run(m, 30); return frames(m) - a; };
check('BREAK: both chips quiet, interrupt mode 1, FRAMES still counting', quiet(m) && two(m)[7] === 0xFF && (one(m)[7] & 0x3F) === 0x3F && counting() >= 29, `${volumes(m)} im ${m.cpu.state.im} mixers ${two(m)[7]},${one(m)[7]}`);
check('... BASIC answers', /0 OK/.test(enter(m, '{PRINT} 2+2', 40)), text(m).slice(-40));
enter(m, `{RANDOMIZE} {USR} ${PLAYER}`, 0);
check('a report quiets it at once: the "0 OK" of a typed start', (run(m, 10), quiet(m)));
// Counted at the disk: a second LOAD ""CODE would read the file again.
const disk = m.added.storage.host, reading = disk.read.bind(disk);
let reads = 0;
disk.read = (...args) => { reads++; return reading(...args); };
enter(m, '{RUN}', 60);
check('RUN again: the code is not loaded again and it plays', playing(m) && reads === 0, `on ${peek(m, ON)}, ${reads} reads ${text(m).slice(-60)}`);
m.memory.ram[ON] = 0; run(m, 3);
check(`POKE ${ON},0 stops it: volumes 0, interrupt mode 1`, quiet(m), `${volumes(m)} im ${m.cpu.state.im}`);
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
