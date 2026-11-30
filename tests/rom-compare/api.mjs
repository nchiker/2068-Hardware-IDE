// ROM comparison tests: the interface. Constants and types only, no logic. Design: docs/ROM_TESTS_DESIGN.md.
//
// FOR CASE-FILE AUTHORS (tests/rom-compare/cases/NAME.mjs: export default [Case]; ids start "NAME-"):
//  - Keywords are written {PRINT}, {GO TO}, {<=}, {OPEN #}; {$8F} is a raw byte. Other text is
//    typed as ASCII 32-122 through the ROM's editor ({ | } ~ are keyword codes here). Type a space only where you want one stored.
//  - Every case needs a witness (report and/or screen RegExp). It is checked on the REFERENCE at the last
//    checkpoint. Make it specific: /^0 OK/ alone also passes for many wrong programs. report is the text of the
//    lower screen; screen is all 24 rows joined by "\n", trailing spaces cut. Unknown glyphs read as "·".
//  - The last step must be {enter}, {check:true} or {check:'now'}. "Ready" means: RAM quiet for 4 frames, the
//    lower two rows not blank, interrupts on, port $FE untouched. PAUSE 0, loops and programs that print in the
//    lower screen and run on need {frames:n} then {check:'now'} (compared at a frame number: speed matters there).
//  - A rejected line (flashing "?") makes the case invalid unless kinds has 'S'. An 'S' case must still have a
//    witness that tells accept from reject.
//  - covers lists words; each must be typed as a token in the case (except in a 'K' case made with {keys}).
//  - A case that covers PAUSE or BEEP: put {timed:true} on the {enter} that RUNS the PAUSE (BEEP length and
//    pitch are measured from the speaker anyway; PAUSE without timed is invalid).
//  - SEED, RAMTOP, program, variables and the other PEEKable variables are compared. Use RND from boot or after
//    RANDOMIZE n. After plain RANDOMIZE, do RANDOMIZE n again before the checkpoint. Never print FRAMES.
//  - A start delayed by 1-7 frames must change nothing; control (a) tests that on a sample of cases only
//    (--full-control: all). Run it after adding cases.
//  - POKE only above RAMTOP (CLEAR first) or into the screen or variables: free memory below RAMTOP is not
//    compared. PEEK of ROM and USR into ROM are not compared by default (the font at $3D00 is).
//  - Printer (port $FB), tape output and {tape:{fromSave}} need channels.mjs. Without it such a case is INVALID
//    (exit 2). SAVE cases need {keys:[['ENTER']]} for "press any key", then {check:true}.
//  - A 'K' case that makes words with {keys} only must leave their tokens in the stored program (checked).
//  - {DELETE} is code $0C: the DELETE command only where a command goes; inside a line it deletes the character
//    before. For the DELETE key use {keys:[['CS','0']]}.
//  - timed:true times the whole step, from ENTER to ready, within 2 frames or 2%: keep such a step to little more
//    than the PAUSE, or a slower candidate fails it. Key clicks are in beeps and are compared too.
//  - Only the first differing checkpoint is reported. The "?" check applies to {enter}, not to {type}/{keys}.
//  - {keys} chords use the names in app/pc-keyboard.js MATRIX_KEY: 'A', '1', 'CS', 'SS', 'ENTER', 'SPACE'.
//  - Deliberate differences belong in allow.mjs, never in a case.
"use strict";

export const FIRST_TOKEN = 0xA5;
const HIGH_TOKENS = [
  'RND', 'INKEY$', 'PI', 'FN', 'POINT', 'SCREEN$', 'ATTR', 'AT', 'TAB', 'VAL$', 'CODE', 'VAL', 'LEN', 'SIN', 'COS',
  'TAN', 'ASN', 'ACS', 'ATN', 'LN', 'EXP', 'INT', 'SQR', 'SGN', 'ABS', 'PEEK', 'IN', 'USR', 'STR$', 'CHR$', 'NOT',
  'BIN', 'OR', 'AND', '<=', '>=', '<>', 'LINE', 'THEN', 'TO', 'STEP', 'DEF FN', 'CAT', 'FORMAT', 'MOVE', 'ERASE',
  'OPEN #', 'CLOSE #', 'MERGE', 'VERIFY', 'BEEP', 'CIRCLE', 'INK', 'PAPER', 'FLASH', 'BRIGHT', 'INVERSE', 'OVER',
  'OUT', 'LPRINT', 'LLIST', 'STOP', 'READ', 'DATA', 'RESTORE', 'NEW', 'BORDER', 'CONTINUE', 'DIM', 'REM', 'FOR',
  'GO TO', 'GO SUB', 'INPUT', 'LOAD', 'LIST', 'LET', 'PAUSE', 'NEXT', 'POKE', 'PRINT', 'PLOT', 'RUN', 'SAVE',
  'RANDOMIZE', 'IF', 'CLS', 'DRAW', 'CLEAR', 'RETURN', 'COPY',
];
// Keyword -> the byte typed. The 97 words of the design: $A5-$FF, $7B-$7F and DELETE ($0C).
export const TOKENS = Object.freeze({
  ...Object.fromEntries(HIGH_TOKENS.map((name, i) => [name, FIRST_TOKEN + i])),
  'ON ERR': 0x7B, STICK: 0x7C, SOUND: 0x7D, FREE: 0x7E, RESET: 0x7F, DELETE: 0x0C,
});
export const KEY_ENTER = 0x0D;
export const KINDS = Object.freeze(['N', 'E', 'B', 'S', 'K', 'C']);
export const STEP_NAMES = Object.freeze(['enter', 'type', 'keys', 'brk', 'frames', 'check', 'tape', 'joystick', 'limit']);

// Channels the core compares in every case. 'tape' and 'printer' come from channels.mjs.
export const CORE_CHANNELS = Object.freeze(['screen', 'vars', 'program', 'userRam', 'ports', 'ay', 'beeps']);
export const EXTRA_CHANNELS = Object.freeze(['tape', 'printer']);

export const ADDR = Object.freeze({
  LAST_K: 0x5C08, CHARS: 0x5C36, ERR_NR: 0x5C3A, FLAGS: 0x5C3B, VARS: 0x5C4B, PROG: 0x5C53, E_LINE: 0x5C59,
  DF_SZ: 0x5C6B, VIDMOD: 0x5CC2, FLAGX: 0x5C71, RAMTOP: 0x5CB2, SCREEN: 0x4000, ATTRS: 0x5800, FILE1: 0x6000,
});
export const PORT = Object.freeze({ ULA: 0xFE, PAGE: 0xF4, VIDEO: 0xFF, AY_SELECT: 0xF5, AY_DATA: 0xF6, PRINTER: 0xFB });

export const LIMITS = Object.freeze({
  step: 1500,              // frames a reference step may take ({limit:n} changes it for the steps after it)
  candidateFactor: 3, candidateExtra: 100,
  bootLeast: 60, boot: 1500,
  quiet: 4,                // identical frames that mean "ready"
  keysLead: 15, chordDown: 6, chordUp: 6, brk: 12,
});

/**
 * @typedef {{ id:string, covers:string[], kinds:string[], steps:Step[],
 *             witness:{report?:RegExp, screen?:RegExp}, observe?:string[], bootRam?:'dirty', cartridge?:Uint8Array }} Case
 * cartridge: the bytes of a .dck file. The case gets its own cold boot with it fitted; start with {check:true}
 * to compare the start-up screen.
 * The design's mustFail is reserved: a case that sets it is invalid. Self-tests live in controls.mjs.
 *
 * @typedef {{enter:string, timed?:boolean} | {type:string} | {keys:string[][]} | {brk:true} | {frames:number}
 *   | {check:true|'now'} | {tape:number[][]|{fromSave:string}} | {joystick:number[]} | {limit:number}} Step
 *   tape: blocks, each the bytes of one tape block with flag and checksum; or the name (case id) of a case whose
 *   reference run saved them. joystick: two bytes, active low.
 *
 * @typedef {{ step:number, screen:Uint8Array, attrs:Uint8Array, screen2:?Uint8Array, videoMode:number,
 *   border:number, text:string[], report:string, marker:boolean, vars:Object<string,string>, program:Uint8Array,
 *   variables:Uint8Array, userRam:{base:number, bytes:Uint8Array}, ports:string[], ay:number[][],
 *   beeps:{edges:number, ms:number, hz:number}[], tape:*, printer:*, time:?number, osMoved:boolean }} Obs
 *   ports, ay, beeps, tape and printer hold what happened since the checkpoint before.
 *
 * @typedef {{field:string, step:number, ref:string, cand:string, detail:string}} Diff
 *
 * createRig(roms, options) -> rig            roms = {home:Uint8Array, ex:Uint8Array, font:Uint8Array (ref HOME)}
 * rig.fresh(case, {delay}) -> session        a new machine from the boot snapshot (or a dirty cold boot)
 * runCase(rig, case, {delay, stepFrames, tapeBlocks}) -> {status:'ok'|'timeout'|'invalid', why, checkpoints:Obs[],
 *   stepFrames:number[], frames, typed:number[], used:{tape:boolean, printer:boolean}}
 * compare(refObs, candObs) -> Diff[]         (observe.mjs)
 * writeLog(results) -> {text, exitCode}      (log.mjs)
 *
 * CHANNELS: what tests/rom-compare/channels.mjs must provide. The core does border, port $FF video mode, OUT to
 * unclaimed ports, AY writes, speaker beeps and playing {tape} blocks into the machine itself. channels.mjs does
 * only tape output decoding and the printer.
 *
 *   export const supported = ['tape', 'printer'];      // list only what really works; [] for a stub
 *   export function createChannel(name) -> Channel     // a fresh one for every machine
 *
 * Channel = {
 *   devices: [busDevice],    // fitted at createMachine, after the stock parts (docs/DEVICE_INTERFACE.md). The
 *                            // printer's claims port $FB here. Fitted during boot too, for both ROMs.
 *   attach?(machine),        // called once the machine exists and any snapshot has been restored
 *   ulaWrite?(value, tick),  // every write to an even port (bit 3 is tape out). tick: bus master ticks.
 *                            // May come before attach (boot, snapshot restore): take() is then discarded.
 *   busy?() -> boolean,      // true while output is still arriving: "ready" waits
 *   take() -> value | null,  // output since the last call, then forgotten. Plain data only (arrays, typed
 *                            // arrays, numbers, strings, objects). null = nothing.
 *                            // tape MUST give {blocks:[bytes with flag and checksum, ...], ...}
 *   compare?(ref, cand) -> null | {ref:string, cand:string, detail:string},   // default: deep equality
 * }
 * take() must throw if it saw output it cannot decode (the case then is invalid, never "same"). If the machine
 * toggled tape out, or touched port $FB, in a channel that is not in `supported`, the core makes the case invalid.
 */
