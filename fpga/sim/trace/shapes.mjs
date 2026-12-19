// The rows of each bus call (F3_BRIEF.md 4.1): identical to the recorder in tests/z80-bus.js, which F2's vectors and T80 were compared on.
// Each function calls emit(addr, data, pins, m1, rfsh) once per T-state, in order. data is the byte on the data bus in that T-state (what
// the CPU writes on a write row, what it reads on a read row) or null; pins is 'r-m-' style. The acknowledge's rows are a placeholder
// (the compare masks them, mask M3).
"use strict";

export function shapeFetch(a, ir, v, emit) { emit(a, null, '----', true, false); emit(a, null, 'r-m-', true, false); emit(ir, v, '----', false, true); emit(ir, null, '----', false, true); }
export function shapeRead(a, v, emit) { emit(a, null, '----', false, false); emit(a, null, 'r-m-', false, false); emit(a, v, '----', false, false); }
export function shapeWrite(a, v, emit) { emit(a, null, '----', false, false); emit(a, v, '-wm-', false, false); emit(a, null, '----', false, false); }
export function shapeIdle(a, n, emit) { for (let i = 0; i < n; i++) emit(a, null, '----', false, false); }
export function shapeIn(p, v, emit) { emit(p, null, '----', false, false); emit(p, null, '----', false, false); emit(p, null, 'r--i', false, false); emit(p, v, '----', false, false); }
export function shapeOut(p, v, emit) { emit(p, null, '----', false, false); emit(p, null, '----', false, false); emit(p, v, '-w-i', false, false); emit(p, null, '----', false, false); }
export function shapeAck(pc, emit) { for (let i = 0; i < 7; i++) emit(pc, null, '----', i < 3, false); }
