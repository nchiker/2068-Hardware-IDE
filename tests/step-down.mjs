// When a computer cannot hold the speed chosen, the page steps down for this visit only (app/step-down.js).   node tests/step-down.mjs
import { createStepDown, runningSpeed, SLOWER, LIMIT, DROPOUT_MS, SETTLE_SECONDS, START_SETTLE_SECONDS } from '../app/step-down.js';
import { checker } from './lib.mjs';

const { check, done } = checker();
const FRAME = 1000 / 60.1145;
let t = 0;
const clock = () => t;
const make = () => { t = 0; return createStepDown({ frameMs: FRAME, settle: 0, now: clock }); };
// Make frames for `seconds` of the pretend clock: one every `every` ms, each costing `ms`.
const run = (sd, seconds, ms, every = FRAME) => { const end = t + seconds * 1000; while (t < end) { t += every; sd.note(ms); } };

let sd = make();
run(sd, 9, 20);
check('nothing is decided before the watch has had its 10 seconds', sd.verdict() === '');
sd = make(); run(sd, 11, 20);
check('frames costing 20 ms of 16.6 for 10 seconds: too slow', sd.verdict() !== '', sd.verdict());
sd = make(); run(sd, 11, FRAME * LIMIT * 0.9);
check('frames under a frame\'s time: fine', sd.verdict() === '', sd.verdict());
sd = make(); run(sd, 11, FRAME * LIMIT * 1.1);
check('frames just over a frame\'s time: too slow', sd.verdict() !== '', sd.verdict());

// One slow frame in a hundred (a collection pause, a switched tab) does not move the median.
sd = make();
for (let i = 0, end = 11000; t < end; i++) { t += FRAME; sd.note(i % 100 === 0 ? 200 : 5); }
check('one slow frame in a hundred is not too slow', sd.verdict() === '', sd.verdict());

// Fast frames, but the computer made too few of them (the page was not given the time): behind real time.
sd = make(); run(sd, 11, 4, FRAME / 0.7);
check('fewer frames than real time (70%) with cheap frames: too slow, said in percent', /^\d+% of real time$/.test(sd.verdict()), sd.verdict());
sd = make(); run(sd, 11, 4, FRAME / 0.99);
check('99% of real time with cheap frames: fine', sd.verdict() === '', sd.verdict());

// A reset (the machine changed, the lab opened) starts the watch again.
sd = make(); run(sd, 11, 20); sd.reset();
check('after a reset nothing is decided at once', sd.verdict() === '');
run(sd, 11, 20);
check('and after another 10 seconds it is again', sd.verdict() !== '');
// Old frames fall out of the watch.
sd = make(); run(sd, 11, 20); run(sd, 11, 3);
check('a computer that got faster (frames of 3 ms for the last 10 seconds) is fine', sd.verdict() === '', sd.verdict());

// Several frames made in one refresh are counted as that many.
sd = make();
for (const end = 11000; t < end;) { t += FRAME * 4; sd.note(3, 4); }
check('four frames in one refresh count as four frames', sd.verdict() === '', sd.verdict());

// A program that holds the speed down for a while (tape, its own speed register) does not start the watch again.
sd = make(); run(sd, 6, 20); sd.hold(); t += 20000; run(sd, 6, 20);
check('time set aside by hold() is not counted: 12 s of frames over 32 s are enough to decide', sd.verdict() !== '', sd.verdict());
sd = make(); run(sd, 6, 20); sd.hold(); t += 20000; run(sd, 3, 20);
check('and 9 s of watched time is still not enough', sd.verdict() === '', sd.verdict());
sd = make(); run(sd, 6, 4); sd.hold(); t += 20000; run(sd, 5, 4);
check('a hold does not count as missing frames (cheap frames, 11 s watched around a 20 s hold: fine)', sd.verdict() === '', sd.verdict());
sd = make(); run(sd, 6, 20); sd.hold(); sd.reset(); run(sd, 6, 20);
check('reset() still starts over, even after a hold', sd.verdict() === '', sd.verdict());

// The sound running dry is too slow, even when frames are cheap and nearly all arrive.
const withSound = (lostPerSecond) => { const d = make(); let total = 0; for (const end = 11000; t < end;) { t += FRAME; d.note(5); total += lostPerSecond * FRAME / 1000; d.heard(total); } return d; };
sd = withSound(0);
check('no silence in the sound: fine', sd.verdict() === '', sd.verdict());
sd = withSound(DROPOUT_MS / 10 * 3);
check('about 3 times the allowed silence in a watch: too slow, and says so', /^the sound lost \d+ ms/.test(sd.verdict()), sd.verdict());

// A page just started, or a machine just stepped down, is judged only after the settle time.
t = 0; sd = createStepDown({ frameMs: FRAME, settle: 20, now: clock }); run(sd, 25, 20);
check('nothing is decided in the settle time plus the watch minus a second, even when every frame is slow', sd.verdict() === '', sd.verdict());
run(sd, 6, 20);
check('but after both it is', sd.verdict() !== '');
sd.reset(true); run(sd, 25, 20);
check('reset(true) settles again', sd.verdict() === '', sd.verdict());
sd.reset(); run(sd, 11, 20);
check('a plain reset does not', sd.verdict() !== '');
sd.reset(45); run(sd, 54, 20);
check('reset(45) waits 45 s and then watches', sd.verdict() === '', sd.verdict());
run(sd, 3, 20);
check('and then decides', sd.verdict() !== '');
check('a machine just started waits longer than a step down', START_SETTLE_SECONDS > SETTLE_SECONDS);

check('the steps are 8 to 4 to 2 to 1', SLOWER[8] === 4 && SLOWER[4] === 2 && SLOWER[2] === 1 && SLOWER[1] === undefined);
check('the speed run is the lower of the choice and this visit\'s step down', runningSpeed(8, null) === 8 && runningSpeed(8, 4) === 4 && runningSpeed(2, 4) === 2 && runningSpeed(1, 2) === 1);
done();
