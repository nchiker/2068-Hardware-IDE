// When a computer cannot hold the speed chosen, the page steps down for this visit only (app/step-down.js).   node tests/step-down.mjs
import { createStepDown, runningSpeed, SLOWER, LIMIT } from '../app/step-down.js';
import { checker } from './lib.mjs';

const { check, done } = checker();
const FRAME = 1000 / 60.1145;
let t = 0;
const clock = () => t;
const make = () => { t = 0; return createStepDown({ frameMs: FRAME, now: clock }); };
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

check('the steps are 8 to 4 to 2 to 1', SLOWER[8] === 4 && SLOWER[4] === 2 && SLOWER[2] === 1 && SLOWER[1] === undefined);
check('the speed run is the lower of the choice and this visit\'s step down', runningSpeed(8, null) === 8 && runningSpeed(8, 4) === 4 && runningSpeed(2, 4) === 2 && runningSpeed(1, 2) === 1);
done();
