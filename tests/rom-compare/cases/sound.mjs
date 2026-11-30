// Sound and ports: BEEP SOUND OUT, plus STICK and FREE.
// A witness can only read the lower screen and the screen. So the AY registers are read back through ports
// 245 and 246, and BEEP cases take their numbers from variables and print them after the sound. What the
// speaker, the AY and the ports really did is compared by the harness (beeps, ay, ports), not by the witness.
"use strict";

const RUN = '{RUN}';
const OK = (line, statement) => new RegExp(`^0 OK, ${line}:${statement}$`);
const lines = (...rows) => new RegExp(`^${rows.join('\\n')}$`, 'm');
const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const toStep = (s) => (typeof s === 'string' ? { enter: s } : s);
const make = (name, covers, kinds, steps, report, screen) => ({
  id: `sound-${name}`, covers, kinds, steps: steps.map(toStep),
  witness: { ...(report && { report }), ...(screen && { screen }) },
});
const reject = (name, word, text, shown) => make(`reject-${name}`, [word], ['S'], [text], shown);
// An error case: prints a tag and the value of v, then `statement` must stop with `report`.
const error = (name, word, value, statement, report, extraKinds = []) => make(
  name, [word], ['E', ...extraKinds],
  [`{LET} v=${value}: {PRINT} "${name} ";v: ${statement}`],
  new RegExp(`^${literal(report)}, 0:3$`), new RegExp(`^${literal(`${name} ${value}`)}$`, 'm'),
);

const RANGE = 'B Integer out of range', TOO_BIG = '6 Number too big', MISSING = '2 Variable not found';
const ARGUMENT = 'A Invalid argument', NONSENSE = 'C Nonsense in BASIC';

// ---- BEEP ----------------------------------------------------------------------------------------------
const beep = (name, duration, pitch, shown, kinds = ['N', 'C']) => make(`beep-${name}`, ['BEEP'], kinds,
  [`{LET} d=${duration}: {LET} p=${pitch}: {BEEP} d,p: {PRINT} "beeped ";d;" at ";p`], OK(0, 4), lines(`beeped ${shown}`));
const beeps = [
  beep('middle-c', '.5', '0', '0\\.5 at 0'),
  beep('a-440', '.25', '9', '0\\.25 at 9'),
  beep('fraction-pitch', '.2', '.5', '0\\.2 at 0\\.5'),
  beep('negative-pitch', '.2', '-12', '0\\.2 at -12'),
  beep('highest', '.05', '69', '\\.05 at 69', ['B', 'C']),
  beep('above-69-fraction', '.05', '69.5', '\\.05 at 69\\.5', ['B', 'C']),
  // 8 Hz: the edges are too far apart for the harness to measure a pitch; their number is compared.
  beep('lowest', '.5', '-60', '0\\.5 at -60', ['B', 'C']),
  beep('duration-0', '0', '0', '0 at 0', ['B', 'C']),
  beep('short', '.01', '24', '\\.01 at 24', ['B', 'C']),
  make('beep-duration-10', ['BEEP'], ['B', 'C'],
    [{ limit: 3000 }, '{LET} d=10: {BEEP} d,-20: {PRINT} "long ";d'], OK(0, 3), lines('long 10')),
  // Only the whole part of the duration is limited: 10.01 is accepted.
  make('beep-duration-10-fraction', ['BEEP'], ['B', 'C'],
    [{ limit: 3000 }, '{LET} d=10.01: {BEEP} d,0: {PRINT} "long ";d'], OK(0, 3), lines('long 10\\.01')),
  make('beep-scale', ['BEEP'], ['N', 'C'],
    ['10 {FOR} p=0 {TO} 12 {STEP} 2: {BEEP} .05,p: {PRINT} p;" ";: {NEXT} p', RUN], OK(10, 4), /^0 2 4 6 8 10 12$/m),
  make('beep-expressions', ['BEEP', 'SQR'], ['N', 'S', 'C'],
    ['{LET} a=4: {BEEP} {SQR} a/10,a*3-5: {PRINT} {SQR} a/10;" ";a*3-5'], OK(0, 3), lines('0\\.2 7')),
  // The border during a BEEP comes from the system variable BORDCR.
  make('beep-border-from-bordcr', ['BEEP', 'POKE'], ['C'],
    ['{POKE} 23624,16: {BEEP} .05,12: {PRINT} "bordcr ";{PEEK} 23624'], OK(0, 3), lines('bordcr 16')),
  make('beep-keeps-border', ['BEEP', 'BORDER'], ['C'],
    ['{BORDER} 5: {BEEP} .05,12: {PRINT} {PEEK} 23624'], OK(0, 3), lines('40')),
  error('beep-pitch-high', 'BEEP', 70, '{BEEP} .1,v', RANGE, ['B']),
  error('beep-pitch-low', 'BEEP', -61, '{BEEP} .1,v', RANGE, ['B']),
  error('beep-pitch-low-fraction', 'BEEP', -60.5, '{BEEP} .1,v', RANGE, ['B']),
  error('beep-duration-11', 'BEEP', 11, '{BEEP} v,0', RANGE, ['B']),
  error('beep-duration-negative', 'BEEP', -1, '{BEEP} v,0', RANGE, ['B']),
  make('beep-too-big', ['BEEP'], ['E'], ['{PRINT} "big": {BEEP} 1e38*10,0'], new RegExp(`^${TOO_BIG}, 0:2$`), lines('big')),
  make('beep-no-variable', ['BEEP'], ['E'], ['{PRINT} "a": {BEEP} 1,q'], new RegExp(`^${MISSING}, 0:2$`), lines('a')),
  reject('beep-one', 'BEEP', '{BEEP} 1', /^BEEP +1\?/),
  reject('beep-three', 'BEEP', '{BEEP} 1,2,3', /^BEEP +1,2\?,3/),
  reject('beep-string', 'BEEP', '{BEEP} "a",1', /^BEEP +"a"\?,1/),
];

// ---- SOUND ---------------------------------------------------------------------------------------------
// Prints the value of each listed AY register, read through ports 245 and 246.
const readBack = (...registers) => registers.map((r) => `{OUT} 245,${r}: {PRINT} {IN} 246;" ";`).join(': ');
const sound = (name, kinds, command, registers, expected) => make(`sound-${name}`, ['SOUND'], kinds,
  [`${command}: ${readBack(...registers)}`], /^0 OK, 0:\d+$/, lines(expected));
const sounds = [
  make('sound-all-registers', ['SOUND', 'OUT', 'IN'], ['N', 'S', 'C'],
    ['{SOUND} 0,11;1,2;2,33;3,4;4,55;5,6;6,7;7,56;8,9;9,10;10,11;11,12;12,13;13,14: {FOR} r=0 {TO} 13: {OUT} 245,r: {PRINT} {IN} 246;" ";: {NEXT} r'],
    OK(0, 5), /^11 2 33 4 55 6 7 56 9 10 11 12 1\n3 14$/m),
  sound('one-pair', ['N', 'C'], '{SOUND} 0,100', [0], '100'),
  sound('tone-on', ['N', 'C'], '{SOUND} 0,254;1,0;7,62;8,15', [0, 1, 7, 8], '254 0 62 15'),
  sound('envelope', ['N', 'C'], '{SOUND} 7,56;8,16;9,16;11,200;12,10;13,14', [8, 9, 11, 12, 13], '16 16 200 10 14'),
  sound('register-masks', ['B', 'C'], '{SOUND} 1,255;3,254;5,253;6,255;8,255;13,255', [1, 3, 6, 8, 13], '15 14 31 31 15'),
  sound('expressions', ['N', 'S', 'C'], '{LET} r=8: {LET} v=7: {SOUND} r,v*2;r+1,v', [8, 9], '14 7'),
  sound('rounds', ['B', 'C'], '{SOUND} 0.6,1.5', [1], '2'),
  // Stock keeps the low byte of each number and drops the sign.
  sound('low-byte', ['B', 'C'], '{SOUND} 258,300', [2], '44'),
  sound('sign-ignored', ['B', 'C'], '{SOUND} -2,-33', [2], '33'),
  sound('value-256', ['B', 'C'], '{SOUND} 0,99: {SOUND} 0,256', [0], '0'),
  sound('register-65536', ['B', 'C'], '{SOUND} 0,99: {SOUND} 65536,7', [0], '7'),
  // Register 16 is accepted (the chip has 16, numbered 0 to 15); 17 and up stop with report C.
  make('sound-register-16', ['SOUND'], ['B', 'C'],
    ['{LET} r=16: {SOUND} r,1;8,3: {PRINT} "took ";r'], OK(0, 3), lines('took 16')),
  sound('register-14-15', ['B', 'C'], '{SOUND} 7,63;15,9;0,44', [7, 15, 0], '63 255 44'),
  make('sound-huge-number', ['SOUND'], ['B', 'C'],
    ['{LET} v=1e10: {SOUND} 0,v: {OUT} 245,0: {PRINT} v;" gave ";{IN} 246'], OK(0, 4), /^1E\+10 gave 2$/m),
  make('sound-in-program', ['SOUND'], ['N', 'C'],
    ['10 {FOR} n=1 {TO} 5: {SOUND} 0,n*40;8,n: {NEXT} n', `20 ${readBack(0, 8)}`, RUN], OK(20, 4), lines('200 5')),
  error('sound-register-17', 'SOUND', 17, '{SOUND} v,1', NONSENSE, ['B']),
  error('sound-register-99', 'SOUND', 99, '{SOUND} v,1', NONSENSE),
  error('sound-register-65535', 'SOUND', 65535, '{SOUND} v,1', NONSENSE, ['B']),
  // The pairs before the bad one have already reached the chip.
  make('sound-bad-third-pair', ['SOUND'], ['E', 'C'],
    ['{PRINT} "third": {SOUND} 8,15;0,10;99,0;1,1'], new RegExp(`^${NONSENSE}, 0:2$`), lines('third')),
  make('sound-too-big', ['SOUND'], ['E'], ['{PRINT} "big": {SOUND} 1e38*10,0'], new RegExp(`^${TOO_BIG}, 0:2$`), lines('big')),
  make('sound-no-variable', ['SOUND'], ['E'], ['{PRINT} "a": {SOUND} q,1'], new RegExp(`^${MISSING}, 0:2$`), lines('a')),
  reject('sound-empty', 'SOUND', '{SOUND}', /^SOUND +\?/),
  reject('sound-one', 'SOUND', '{SOUND} 0', /^SOUND +0\?/),
  reject('sound-trailing-semicolon', 'SOUND', '{SOUND} 0,1;', /^SOUND +0,1;\?/),
  reject('sound-commas', 'SOUND', '{SOUND} 0,1,2,3', /^SOUND +0,1\?,2,3/),
  reject('sound-half-pair', 'SOUND', '{SOUND} 0,1;2', /^SOUND +0,1;2\?/),
  reject('sound-string', 'SOUND', '{SOUND} "a",1', /^SOUND +"a"\?,1/),
];

// ---- OUT -----------------------------------------------------------------------------------------------
const out = [
  make('out-border-all', ['OUT'], ['N', 'C'],
    ['10 {FOR} b=0 {TO} 7: {OUT} 254,b: {PRINT} b;: {NEXT} b: {PRINT} " ";{PEEK} 23624', RUN], OK(10, 5), lines('01234567 56')),
  make('out-border-stays', ['OUT'], ['B', 'C'],
    ['{OUT} 254,2: {PRINT} "bordcr ";{PEEK} 23624'], OK(0, 2), lines('bordcr 56')),
  make('out-even-ports', ['OUT'], ['B', 'C'],
    ['{LET} p=32766: {OUT} p,5: {PRINT} "even ";p'], OK(0, 3), lines('even 32766')),
  // The pauses put the two speaker edges far apart, so no time between them is measured.
  make('out-speaker-edges', ['OUT'], ['N', 'C'],
    ['{OUT} 254,23: {PAUSE} 6: {OUT} 254,7: {PRINT} "two edges"'], OK(0, 4), lines('two edges')),
  make('out-unclaimed-ports', ['OUT'], ['N', 'C'],
    ['{LET} a=31: {LET} b=64513: {OUT} a,9: {OUT} b,200: {OUT} 123,45: {PRINT} a;" ";b'], OK(0, 6), lines('31 64513')),
  make('out-value-negative', ['OUT'], ['B', 'C'],
    ['{LET} v=-1: {OUT} 31,v: {OUT} 31,-255: {PRINT} "sent ";v'], OK(0, 4), lines('sent -1')),
  make('out-limits-and-rounding', ['OUT'], ['B', 'S', 'C'],
    ['{LET} p=65533: {OUT} p,255: {OUT} 30.6,2.5: {OUT} 0+33,0: {PRINT} "top ";p'], OK(0, 5), lines('top 65533')),
  make('out-ay-registers', ['OUT', 'IN'], ['N', 'C'],
    ['{OUT} 245,8: {OUT} 246,13: {PRINT} {IN} 246'], OK(0, 3), lines('13')),
  make('out-paging-0', ['OUT', 'IN'], ['N', 'C'],
    ['{OUT} 244,0: {PRINT} "f4 ";{IN} 244'], OK(0, 2), lines('f4 0')),
  error('out-port-65536', 'OUT', 65536, '{OUT} v,1', RANGE, ['B']),
  error('out-port-negative', 'OUT', -1, '{OUT} v,1', RANGE, ['B']),
  error('out-value-256', 'OUT', 256, '{OUT} 31,v', RANGE, ['B']),
  error('out-value-minus-256', 'OUT', -256, '{OUT} 31,v', RANGE, ['B']),
  make('out-too-big', ['OUT'], ['E'], ['{PRINT} "big": {OUT} 31,1e38*10'], new RegExp(`^${TOO_BIG}, 0:2$`), lines('big')),
  make('out-no-variable', ['OUT'], ['E'], ['{PRINT} "a": {OUT} q,1'], new RegExp(`^${MISSING}, 0:2$`), lines('a')),
  reject('out-empty', 'OUT', '{OUT} ', /^OUT +\?/),
  reject('out-one', 'OUT', '{OUT} 31', /^OUT +31\?/),
  reject('out-three', 'OUT', '{OUT} 31,1,2', /^OUT +31,1\?,2/),
];

// ---- STICK ---------------------------------------------------------------------------------------------
// STICK(1,player) is the stick (up 1, down 2, left 4, right 8); STICK(2,player) is the button. The two joystick
// bytes are active low (bit 7 = button). Before every reading after the first command, SOUND 7,63 puts AY
// port A back to input: the ROM leaves register 7 at 255, and this simulator then does not read the sticks.
const INPUT_PORT = '{SOUND} 7,63: ';
const ALL_FOUR = '{PRINT} {STICK} (1,1);" ";{STICK} (1,2);" ";{STICK} (2,1);" ";{STICK} (2,2)';
const stick = (name, kinds, bytes, expected) => make(`stick-${name}`, ['STICK'], kinds,
  [{ joystick: bytes }, `${INPUT_PORT}${ALL_FOUR}`], OK(0, 2), lines(expected));
const sticks = [
  stick('centre', ['N'], [0xFF, 0xFF], '0 0 0 0'),
  stick('up-and-right', ['N'], [0xFE, 0xF7], '1 8 0 0'),
  stick('down-and-left', ['N'], [0xFD, 0xFB], '2 4 0 0'),
  stick('diagonals', ['N'], [0xF6, 0xF5], '9 10 0 0'),
  stick('other-diagonals', ['N'], [0xFA, 0xF9], '5 6 0 0'),
  stick('button-1', ['N'], [0x7F, 0xFF], '0 0 1 0'),
  stick('button-2-and-left', ['N'], [0xFF, 0x7B], '0 4 0 1'),
  make('stick-first-command', ['STICK'], ['N'], [{ joystick: [0xF7, 0x7E] }, ALL_FOUR], OK(0, 1), lines('8 1 0 1')),
  make('stick-in-program', ['STICK'], ['N'],
    [{ joystick: [0xFE, 0xF7] }, `10 ${INPUT_PORT}${ALL_FOUR}`, RUN, { joystick: [0x7D, 0xFB] }, RUN], OK(10, 2), lines('2 4 1 0')),
  make('stick-expression', ['STICK'], ['S', 'N'],
    [{ joystick: [0xF7, 0xFF] }, `${INPUT_PORT}{LET} d=1: {PRINT} {STICK} (d,d)*10+{STICK} (d+1,2-d)`], OK(0, 3), lines('80')),
  make('stick-argument-rounds', ['STICK'], ['B'],
    [{ joystick: [0xFE, 0xF7] }, `${INPUT_PORT}{PRINT} {STICK} (1.4,1.6)`], OK(0, 2), lines('8')),
  error('stick-first-0', 'STICK', 0, '{PRINT} {STICK} (v,1)', ARGUMENT, ['B']),
  error('stick-first-3', 'STICK', 3, '{PRINT} {STICK} (v,1)', ARGUMENT, ['B']),
  error('stick-first-rounds-to-3', 'STICK', 2.5, '{PRINT} {STICK} (v,1)', ARGUMENT),
  error('stick-player-0', 'STICK', 0, '{PRINT} {STICK} (1,v)', ARGUMENT, ['B']),
  error('stick-player-3', 'STICK', 3, '{PRINT} {STICK} (1,v)', ARGUMENT, ['B']),
  error('stick-first-256', 'STICK', 256, '{PRINT} {STICK} (v,1)', RANGE),
  error('stick-player-256', 'STICK', 256, '{PRINT} {STICK} (1,v)', RANGE),
  make('stick-no-variable', ['STICK'], ['E'], ['{PRINT} "a": {PRINT} {STICK} (q,1)'], new RegExp(`^${MISSING}, 0:2$`), lines('a')),
  reject('stick-no-brackets', 'STICK', '{PRINT} {STICK} 1,1', /^PRINT +STICK +\?1,1/),
  reject('stick-one-argument', 'STICK', '{PRINT} {STICK} (1)', /^PRINT +STICK +\(1\?\)/),
  reject('stick-string', 'STICK', '{PRINT} {STICK} ("1",1)', /^PRINT +STICK +\("1"\?,1\)/),
  reject('stick-as-command', 'STICK', '{STICK} (1,1)', /^STICK +\?\(1,1\)/),
];

// ---- FREE ----------------------------------------------------------------------------------------------
const free = [
  make('free-at-start', ['FREE'], ['N', 'S'], ['{PRINT} {FREE}'], OK(0, 1), lines('38651')),
  make('free-array-cost', ['FREE', 'DIM'], ['N'], ['{LET} f={FREE}: {DIM} a(100): {PRINT} "array ";f-{FREE}'], OK(0, 3), lines('array 517')),
  make('free-string-cost', ['FREE'], ['N'],
    ['{LET} a=0: {LET} f={FREE}: {LET} b$="0123456789": {PRINT} "string ";f-{FREE}'], OK(0, 4), /^string 24$/m),
  make('free-program-cost', ['FREE'], ['N'],
    ['{LET} f={FREE}', '10 {REM} 1234567890', '{PRINT} "line ";f-{FREE}'], OK(0, 1), /^line 37$/m),
  make('free-after-clear', ['FREE', 'CLEAR'], ['N', 'B'], ['{CLEAR} 40000: {PRINT} {FREE}'], OK(0, 2), lines('13269')),
  make('free-clear-difference', ['FREE', 'CLEAR'], ['N'],
    ['{CLEAR} 50000: {LET} f={FREE}: {CLEAR} 49000: {PRINT} {FREE}'], OK(0, 4), lines('22247')),
  make('free-low-memory', ['FREE', 'CLEAR', 'DIM'], ['B'],
    ['{CLEAR} 27300', '{PRINT} "free ";{FREE}', '{DIM} a(1000)'], /^4 Out of memory, 0:1$/, /^free 576$/m),
  make('free-in-expression', ['FREE', 'INT'], ['N', 'S'],
    ['{PRINT} {INT} ({FREE}/1000);" ";{FREE}>30000;" ";-{FREE}<0'], OK(0, 1), lines('38 1 1')),
  reject('free-argument', 'FREE', '{PRINT} {FREE} 1', /^PRINT +FREE +\?1/),
  reject('free-brackets', 'FREE', '{PRINT} {FREE} ()', /^PRINT +FREE +\?\(\)/),
  reject('free-assigned', 'FREE', '{LET} {FREE}=1', /^LET +\? ?FREE +=1/),
];

export default [...beeps, ...sounds, ...out, ...sticks, ...free];
