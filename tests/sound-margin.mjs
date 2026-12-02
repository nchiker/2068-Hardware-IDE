// The sound queue's margin follows the sound device's burst size (app/sound-margin.js).   node tests/sound-margin.mjs
import { queueMarks, applyQueueMarks, MAX_LOW_FRAMES } from '../app/sound-margin.js';
import { checker } from './lib.mjs';

const { check, done } = checker();
const FRAME = 798;            // samples in one frame at 48 kHz and 60.1145 frames a second
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Measured on the Pi 400 (2026-12-02): bursts of 2,048 samples; 5 frames lost nothing, cap 9.
check('Pi 400: a 2,048-sample burst gives low 5, cap 9', same(queueMarks(2048, FRAME, 4), { low: 5, cap: 9 }), JSON.stringify(queueMarks(2048, FRAME, 4)));
check('a desktop with 480-sample bursts keeps the stock 2 frames, cap 6', same(queueMarks(480, FRAME, 4), { low: 2, cap: 6 }));
check('a burst of exactly one frame keeps the stock margin', queueMarks(FRAME, FRAME, 4).low === 2);
check('a burst just over one frame asks for 2 + 2 = 4', queueMarks(FRAME + 1, FRAME, 4).low === 4);
check('a very large burst is held at the most (8 frames)', queueMarks(48000, FRAME, 4).low === MAX_LOW_FRAMES && queueMarks(48000, FRAME, 4).cap === MAX_LOW_FRAMES + 4);
check('no figure from the device: stock margin', same(queueMarks(NaN, FRAME, 4), { low: 2, cap: 6 }) && same(queueMarks(undefined, FRAME, 4), { low: 2, cap: 6 }) && same(queueMarks(0, FRAME, 4), { low: 2, cap: 6 }));
check('the cap always leaves room for one whole catch-up above the low mark', [0, 300, 798, 1000, 2048, 5000, 48000].every((b) => { const m = queueMarks(b, FRAME, 4); return m.cap - m.low === 4; }));

// The sound object: what is changed and what is sent to the audio thread.
const sent = [];
const sfx = { context: { baseLatency: 2048 / 48000, sampleRate: 48000 }, frameSampleCount: FRAME, lowSamples: 2 * FRAME, node: { port: { postMessage: (m) => sent.push(m) } } };
const marks = applyQueueMarks(sfx, 4);
check('applyQueueMarks returns the marks and sets the low mark in samples', same(marks, { low: 5, cap: 9 }) && sfx.lowSamples === 5 * FRAME, `${JSON.stringify(marks)} ${sfx.lowSamples}`);
check('and sends one queue-samples message with both marks in samples', sent.length === 1 && sent[0].type === 'queue-samples' && sent[0].low === 5 * FRAME && sent[0].cap === 9 * FRAME, JSON.stringify(sent));
const bare = { context: { sampleRate: 44100 }, frameSampleCount: 734, lowSamples: 1, node: { port: { postMessage() {} } } };
check('a context with no base latency gets the stock margin', applyQueueMarks(bare, 4).low === 2 && bare.lowSamples === 2 * 734);

done();
