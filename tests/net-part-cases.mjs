// The network part's cases at the registers (core/net-part.js): run against the lab's part (net-part.mjs) and against the board's Z80 program (fpga-net.mjs).
// rig(host) -> { part, get, set, status, error, send, open, wait, avail, readAll, allClosed }. PIECE: the most one read of a handle's buffer holds.
"use strict";
import { NET, NET_STATUS as S, NET_COMMAND as C, NET_ERROR as E } from '../core/net-part.js';
import { createPretendWeb, bytesOf } from './net-lib.mjs';

export const textOf = (bytes) => String.fromCharCode(...bytes);
// The helpers every rig has, over get(register) and set(register, value).
export function driver(get, set) {
  const status = () => get(NET.status);
  const error = () => (status() & S.error ? get(NET.error) : 0);
  const send = (text) => { for (const b of bytesOf(text)) set(NET.data, b); };
  const open = (address, command = C.openWeb, handle = 0) => { set(NET.handle, handle); send(address); set(NET.data, 0); set(NET.command, command); };
  const wait = () => { let n = 0; while (status() & S.busy) if (++n > 100000) throw new Error('stuck busy'); return n; };
  const avail = () => get(NET.availLow) | (get(NET.availHigh) << 8);
  const readAll = () => { const out = []; for (;;) { wait(); if (error() || status() & S.end) return out; const n = avail(); for (let i = 0; i < n; i++) out.push(get(NET.data)); } };
  return { get, set, status, error, send, open, wait, avail, readAll };
}

export function netCases({ check, rig, PIECE, LIVE_SWITCH }) {
{ // With nothing behind it.
  const r = rig();
  check('version 1; no host: the switch reads off', r.get(NET.version) === 1 && !(r.status() & S.on));
  r.open('a.example/x');
  check('... an open is error 1 (off)', r.error() === E.off && !(r.status() & S.open), r.error());
}
{ // A file, byte for byte, in pieces of 256.
  const body = Uint8Array.from({ length: 1000 }, (_, i) => (i * 7) & 0xFF);
  const web = createPretendWeb({ 'a.example/f': body });
  const r = rig(web);
  r.open('a.example/f');
  check('OPEN_WEB: the host is asked for the address as written, the handle is open, ON', web.log.asked[0] === 'a.example/f' && (r.status() & (S.open | S.on)) === (S.open | S.on) && !r.error());
  check(`AVAIL is ${PIECE} at first`, r.avail() === PIECE, r.avail());
  const got = r.readAll();
  check('every byte comes back as it is, then END', got.length === 1000 && got.every((v, i) => v === body[i]) && !!(r.status() & S.end) && r.avail() === 0, got.length);
  r.get(NET.data);
  check('a read past the end is error 7 (underrun)', r.error() === E.underrun, r.error());
  r.set(NET.command, C.close);
  check('CLOSE: closed, no error, the request freed', !(r.status() & S.open) && !r.error() && web.log.live.size === 0);
  r.set(NET.command, C.close);
  check('CLOSE of a closed handle is error 8', r.error() === E.state);
}
{ // Text: LF and CR LF are ENTER, over 127 is "?", and a last line with no end gets one.
  const web = createPretendWeb({ 'a.example/t': Uint8Array.from([...bytesOf('one\ntwo\r\nthree\rfour\n\n'), 0xC3, 0xA9, ...bytesOf('five')]) }, { piece: 4 });
  const r = rig(web);
  r.open('a.example/t', C.openWebText);
  const got = textOf(r.readAll());
  check('OPEN_WEB_TEXT converts, also when CR LF is split between two reads', got === 'one\rtwo\rthree\rfour\r\r??five\r', JSON.stringify(got));
  const crlf = createPretendWeb({ 'a.example/c': 'ab\r\ncd\r\n' }, { piece: 3 });
  const r2 = rig(crlf);
  r2.open('a.example/c', C.openWebText);
  check('... a LF alone in its piece after a CR is dropped', textOf(r2.readAll()) === 'ab\rcd\r');
  const r3 = rig(createPretendWeb({ 'a.example/e': '' }));
  r3.open('a.example/e', C.openWebText);
  check('an empty file is END at once, with no line made up', r3.readAll().length === 0 && !!(r3.status() & S.end) && !r3.error());
}
{ // A slow host: BUSY until it answers; the Z80 never waits inside an access.
  const web = createPretendWeb({ 'a.example/s': 'x'.repeat(600) }, { openDelay: 20, readDelay: 5 });
  const r = rig(web);
  r.open('a.example/s');
  check('opening: BUSY, OPEN, nothing to read', (r.status() & (S.busy | S.open)) === (S.busy | S.open) && r.avail() === 0);
  const asks = r.wait();
  check('... BUSY goes when the host answers', asks > 5 && !r.error(), asks);
  check('a slow second piece is waited for too', r.readAll().length === 600 && !r.error());
  const r2 = rig(createPretendWeb({ 'a.example/s': 'x' }, { openDelay: 3 }));
  r2.open('a.example/s');
  if (r2.part.tick) {                      // (on the board a visit comes only when the program looks: nothing ticks)
    for (let i = 0; i < 10; i++) r2.part.tick(1e6 + i);
    check('the frame tick asks the host again with no register access', r2.part.handles[0].state === 'read');
  }
}
{ // Giving up (the program's BREAK), and starting again.
  const web = createPretendWeb({ 'a.example/never': 'x' }, { openDelay: 1e9 });
  const r = rig(web);
  r.open('a.example/never');
  r.set(NET.command, C.abort);
  check('ABORT while opening: closed, not busy, no error, the host told', !(r.status() & (S.busy | S.open)) && !r.error() && web.log.closed === 1 && web.log.live.size === 0);
  r.send('junk');
  r.set(NET.command, C.abort);
  r.open('a.example/never');
  check('ABORT forgets bytes left of an address', web.log.asked.at(-1) === 'a.example/never', web.log.asked.at(-1));
}
{ // Failures.
  const r = rig(createPretendWeb({ 'a.example/no': { error: E.refused }, 'a.example/f': 'x'.repeat(600) }, { failRead: 2 }));
  r.open('a.example/missing');
  check('not found: error 2, closed', r.error() === E.notFound && !(r.status() & S.open));
  r.open('a.example/no');
  check('the host\'s own refusal comes through (3)', r.error() === E.refused);
  r.open('a.example/f');
  r.set(NET.command, C.openWeb);
  check('OPEN on an open handle: error 8, and the file stays open', r.error() === E.state && !!(r.status() & S.open));
  r.set(NET.command, C.close);
  r.open('a.example/f');
  const got = r.readAll();
  check('a read that fails: what came before, then error 5, nothing more to read', got.length === PIECE && r.error() === E.failed && r.avail() === 0, `${got.length} ${r.error()}`);
  r.set(NET.data, 65);
  check('a byte written to an open web handle is error 8 (read only)', r.error() === E.state);
}
{ // Addresses at the registers: a zero inside, too long, empty.
  const web = createPretendWeb();
  const r = rig(web);
  r.send('a.example/\0more'); r.set(NET.data, 0); r.set(NET.command, C.openWeb);
  check('a zero inside an address refuses it (nothing is cut short)', r.error() === E.refused && web.log.asked.length === 0);
  r.open('a'.repeat(256));
  check('256 characters: refused', r.error() === E.refused && web.log.asked.length === 0);
  r.open('a'.repeat(255));
  check('255 characters: given to the host', web.log.asked[0]?.length === 255);
  r.set(NET.command, C.openWeb);
  check('no address: refused', r.error() === E.refused);
}
{ // Four handles, each with its own error; the link commands are N3's.
  const web = createPretendWeb({ 'a.example/1': 'ONE', 'a.example/2': 'TWO' });
  const r = rig(web);
  r.open('a.example/1', C.openWeb, 0);
  r.open('a.example/2', C.openWeb, 1);
  r.open('a.example/missing', C.openWeb, 2);
  check('handle 2 failed', r.error() === E.notFound);
  r.set(NET.handle, 0);
  check('... handle 0 has no error and reads its own file', !r.error() && textOf([r.get(NET.data), r.get(NET.data), r.get(NET.data)]) === 'ONE');
  r.set(NET.handle, 1);
  check('handle 1 reads its own', textOf([r.get(NET.data), r.get(NET.data), r.get(NET.data)]) === 'TWO');
  r.set(NET.handle, 4);
  check('there is no handle 4: ERROR, code 6', !!(r.status() & S.error) && r.get(NET.error) === E.noHandle);
  r.set(NET.handle, 3);
  for (const c of [C.openLink, C.openFileLink, C.list]) { r.set(NET.command, c); check(`command ${c} with a host that does not link: error 10`, r.error() === E.notBuilt); }
  for (const c of [C.send, C.receive]) { r.set(NET.command, c); check(`command ${c} on a closed handle: error 8`, r.error() === E.state); }
  check('$D8 reads 0 (no number), $DA-$DF read 0', r.get(NET.number) === 0 && r.get(0xDF) === 0);
}
if (LIVE_SWITCH) { // The switch off while things are open. (The board's switch is a file read at start.)
  const web = createPretendWeb({ 'a.example/f': 'x'.repeat(600) }, { openDelay: 4 });
  const r = rig(web);
  r.open('a.example/f', C.openWeb, 1);
  r.open('a.example/f', C.openWeb, 0);
  r.wait();
  web.setOn(false);
  check('off: ON reads 0, an open file stops with error 1', !(r.status() & S.on) && r.error() === E.off && r.avail() === 0);
  r.set(NET.handle, 1);
  r.part.tick(1e9);
  check('... and one still opening fails with error 1, freed at the host', r.error() === E.off && !(r.status() & S.open));
  web.setOn(true);
  r.set(NET.handle, 0);
  check('on again: the stopped file stays stopped until it is closed', r.error() === E.off);
  r.set(NET.command, C.close);
  check('... CLOSE ends it', !r.error() && web.log.live.size === 0);
}
{ // Reset and NEW close everything at the host.
  const web = createPretendWeb({ 'a.example/f': 'abc' }, { openDelay: 2 });
  const r = rig(web);
  r.open('a.example/f', C.openWeb, 0);
  r.open('a.example/f', C.openWeb, 3);
  r.part.reset();
  const chosen = r.get(NET.handle);       // (the board's program hears of a reset at the next access)
  r.status();
  check('reset: every handle closed and freed, handle 0 chosen', web.log.live.size === 0 && r.allClosed() && chosen === 0);

}
}
