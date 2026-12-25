// Ours (F7 part 4), MIT. Loads ROM images into the board's bank 2 over the key stream (pin 70, brief 2.6), with the machine held in reset, and starts them.
//   node tools/fpga-load.mjs [--home F] [--exrom F] [--banks F] [--storage F] [--name S] [--no-start] [--leapnext-build [DIR]] [--speed S] [--gap MS] [--port /dev/ttyUSB1] [--no-resend]
//   --storage F: the storage program (out/fpga/store/STORAGE.BIN) to its place in bank 2, and the start frame says it is loaded (map bit 2). The release build takes no serial load. It goes with a ROM set that has command
//     banks, in the same run (--banks or --leapnext-build): the * commands are in them.
//   RS: HOME and EXROM default to the stock files roms/ts2068-0.rom and -1.rom: a card build has no block ROM, so it needs both sent. --bram-rom (a --rom bram build only) sends none that is not named.
//     The start frame says the EXROM is stock's (map bit 3) when the file holds stock's bytes at the tape door's places: the doors then open over it as over the block ROM's.
//   --speed S: a ROM sent over USB starts with the speed ceiling at 1x, so SPEED 4 would do nothing; S (1, 2, 4 or 8) is sent after the start frame as the developer frame 57 AB 8C s (s = 0, 1, 2, 3; the board clamps it to its own
//   top). The default is 4 with --leapnext-build and nothing is sent otherwise.
//   Frames: 87 t (select HOME 1, EXROM 2, BANKS 3, the storage program 4: the machine is held, the image counter cleared), 88 n d1..dn sum (up to 255 bytes, written in order), then 89 10 m b c1..c8 sum (start: m bit 0 HOME and bit 1 EXROM
//   come from bank 2, bit 2 the storage program is loaded, bit 3 that EXROM is stock's, b the banks, the name of 8 characters $20-$5F, upper-cased and padded with spaces). After each image the tool reads the report's IMG line (LEN and SUM) and, if they differ from the file, sends that image once more.
//   --leapnext-build [DIR]: the three files leapnext-0.rom, leapnext-1.rom, leapnext-banks.bin of DIR (default roms/) as HOME, EXROM and BANKS, name LEAPNEXT, banks 7.
//   --gap: milliseconds after a frame's transmission time before the next (default 4: the frame is delivered and written within about 0.3 ms of its last byte; this is a margin).
//   HOME is at most 16,384 bytes, EXROM 8,192, BANKS at most 228 banks (0x1C8000 = 1,867,776 bytes; pages 236-251 are the cartridge's, 252-255 the storage program's); the logic drops a byte past the end and counts it in IERR.
// Exports the frame encoder (frame87, frame88, frame89, frame8B, imageFrames, startFrame, sumOf) for the benches; the main program runs only when this file is the command.
"use strict";
import { readFileSync, existsSync, createReadStream, openSync, writeSync, closeSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { exromProblems } from '../fpga/build/roms.mjs';

export const T_HOME = 1, T_EXROM = 2, T_BANKS = 3, T_STORE = 4, MAXLEN = { 1: 0x4000, 2: 0x2000, 3: 0x1C8000, 4: 0x8000 };
export const sumOf = (a) => { let s = 0; for (const b of a) s = (s + b) & 255; return s; };
export const sum16 = (a) => { let s = 0; for (const b of a) s = (s + b) & 0xFFFF; return s; };
export const frame87 = (t) => [0x57, 0xAB, 0x87, t];
export const frame8B = () => [0x57, 0xAB, 0x8B];
const SPEEDS = [1, 2, 4, 8];
export const frame8C = (speed) => { const s = SPEEDS.indexOf(speed); if (s < 0) throw new Error('speed must be 1, 2, 4 or 8: ' + speed); return [0x57, 0xAB, 0x8C, s]; };
// --speed: the number given, else 4 for --leapnext-build, else null (nothing is sent)
export const speedOf = (given, leapnext) => (given !== null ? Number(given) : leapnext ? 4 : null);
export const frame88 = (d) => { if (d.length < 1 || d.length > 255) throw new Error('88 frame of ' + d.length + ' bytes'); return [0x57, 0xAB, 0x88, d.length, ...d, sumOf(d)]; };
export function nameBytes(name) {
  const n = String(name).toUpperCase().padEnd(8, ' ').slice(0, 8);
  const b = [...n].map((c) => c.charCodeAt(0)); if (b.some((x) => x < 0x20 || x > 0x5F)) throw new Error('name characters must be $20-$5F (letters, digits, punctuation): "' + name + '"');
  return b;
}
export function frame89(m, banks, name, force = false) {
  if (!force && (banks < 0 || banks > 228)) throw new Error('banks 0-228');
  const d = [m, banks, ...nameBytes(name)]; return [0x57, 0xAB, 0x89, d.length, ...d, sumOf(d)];
}
export const startFrame = ({ home, exrom, storage = false, exstd = false, banks = 0, name }) => frame89((home ? 1 : 0) | (exrom ? 2 : 0) | (storage ? 4 : 0) | (exstd ? 8 : 0), banks, name);
export function imageFrames(t, data, chunk = 255, force = false) {
  if (!force && data.length > MAXLEN[t]) throw new Error('image type ' + t + ' of ' + data.length + ' bytes is over ' + MAXLEN[t]);
  const out = [frame87(t)]; for (let o = 0; o < data.length; o += chunk) out.push(frame88([...data.subarray(o, Math.min(o + chunk, data.length))])); return out;
}
// a frame's time on the serial line, in milliseconds at 115,200 baud (10 bits a byte)
export const frameMs = (f) => f.length * 10 / 115.2;

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
async function main() {
  const args = process.argv.slice(2); const opt = (n, d) => { const i = args.indexOf(n); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; }; const flag = (n) => { const i = args.indexOf(n); if (i < 0) return false; args.splice(i, 1); return true; };
  const ROOT = fileURLToPath(new URL('..', import.meta.url));
  let ln = args.indexOf('--leapnext-build'), lnDir = null; if (ln >= 0) { args.splice(ln, 1); lnDir = ROOT + 'roms/'; if (args[ln] && !args[ln].startsWith('--')) lnDir = args.splice(ln, 1)[0].replace(/\/?$/, '/'); }
  const port = opt('--port', '/dev/ttyUSB1'), gap = Number(opt('--gap', 4)); let home = opt('--home', null), exrom = opt('--exrom', null), banksF = opt('--banks', null), storeF = opt('--storage', null), name = opt('--name', null);
  const nostart = flag('--no-start'), noresend = flag('--no-resend'), speed = speedOf(opt('--speed', null), !!lnDir), bramRom = flag('--bram-rom');
  if (speed !== null && !SPEEDS.includes(speed)) { console.log('--speed must be 1, 2, 4 or 8'); process.exit(2); }
  if (lnDir) { home ??= lnDir + 'leapnext-0.rom'; exrom ??= lnDir + 'leapnext-1.rom'; banksF ??= lnDir + 'leapnext-banks.bin'; name ??= 'LEAPNEXT'; }
  if (storeF && !banksF) { console.log('--storage goes with a ROM set that has command banks (--banks or --leapnext-build)'); process.exit(2); }
  if (!home && !exrom && !banksF) { console.log('usage: node tools/fpga-load.mjs [--home F] [--exrom F] [--banks F] [--storage F] [--name S] [--no-start] [--leapnext-build [DIR]] [--speed S] [--gap MS] [--port P] [--no-resend] [--bram-rom]'); process.exit(2); }
  if (!bramRom) { home ??= ROOT + 'roms/ts2068-0.rom'; exrom ??= ROOT + 'roms/ts2068-1.rom'; }
  const files = [[T_HOME, home], [T_EXROM, exrom], [T_BANKS, banksF], [T_STORE, storeF]].filter((x) => x[1]).map(([t, f]) => { if (!existsSync(f)) { console.log('no such file: ' + f); process.exit(1); } return { t, f, data: readFileSync(f) }; });
  for (const x of files) if (x.data.length > MAXLEN[x.t]) { console.log(x.f + ': ' + x.data.length + ' bytes is over the ' + MAXLEN[x.t] + ' of its place'); process.exit(1); }
  const bankCount = banksF ? Math.min(228, Math.ceil(files.find((x) => x.t === T_BANKS).data.length / 8192)) : 0;
  const stt = spawnSync('stty', ['-F', port, '115200', 'raw', '-echo', 'cs8', '-cstopb', '-parenb', '-crtscts', '-hupcl']);
  if (stt.status !== 0) { console.log(port + ': stty failed: ' + String(stt.stderr).trim()); process.exit(1); }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const fd = openSync(port, 'w'); const send = (bytes) => writeSync(fd, Buffer.from(bytes));
  const reports = []; let buf = ''; const st = createReadStream(port, { encoding: 'latin1' });
  st.on('data', (d) => { buf += d; for (;;) { const a = buf.indexOf('TS2068 FPGA '), b = a < 0 ? -1 : buf.indexOf('\n\n', a); if (a < 0 || b < 0) break; const blk = buf.slice(a, b); buf = buf.slice(b + 2);
    const m = /IMG (.) (\d{7}) SUM ([0-9A-F]{4}) ERR (\d\d)/.exec(blk); if (m) reports.push({ at: Date.now(), t: m[1], len: Number(m[2]), sum: parseInt(m[3], 16), err: Number(m[4]) }); } });
  const finish = (code, msg) => { if (msg) console.log(msg); try { closeSync(fd); } catch {} st.destroy(); process.stdout.write('', () => process.kill(process.pid, code === 0 ? 'SIGKILL' : 'SIGKILL')); return new Promise(() => {}); };
  let failed = false;
  for (const x of files) {
    const wantLen = x.data.length, wantSum = sum16(x.data); let ok = false;
    for (let attempt = 1; attempt <= (noresend ? 1 : 2) && !ok; attempt++) {
      const t0 = Date.now();
      for (const f of imageFrames(x.t, x.data)) { send(f); await sleep(Math.ceil(frameMs(f)) + gap); }
      const sentS = (Date.now() - t0) / 1000;
      const tSent = Date.now();
      for (let i = 0; i < 100 && reports.filter((q) => q.at > tSent).length < 2; i++) await sleep(100);       // the report is sent about once a second; the second one that ends after the last byte holds the final LEN
      const r = reports.filter((q) => q.at > tSent).pop();
      if (!r) { console.log(x.f + ': no report (is the board running, the report on pin 69, and this build a F7 one?)'); break; }
      ok = r.len === wantLen && r.sum === wantSum;
      console.log(x.f + ' attempt ' + attempt + ': IMG ' + r.t + ' LEN ' + r.len + ' SUM ' + r.sum.toString(16).toUpperCase().padStart(4, '0') + ' ERR ' + r.err + ' sent in ' + sentS.toFixed(2) + ' s (' + (x.data.length / sentS / 1000).toFixed(2) + ' KB/s); file: LEN ' + wantLen + ' SUM ' + wantSum.toString(16).toUpperCase().padStart(4, '0') + ')' + (ok ? ' equal' : ' DIFFERENT'));
    }
    if (!ok) failed = true;
  }
  if (failed) await finish(1, 'FAILED: an image in bank 2 does not match its file; the machine is still held');
  if (!nostart) {
    const ex = files.find((x) => x.t === T_EXROM), exstd = !!ex && exromProblems(ex.data).length === 0;
    const f = startFrame({ home: !!home, exrom: !!exrom, storage: !!storeF, exstd, banks: bankCount, name: name ?? 'CUSTOM' }); send(f); await sleep(Math.ceil(frameMs(f)) + gap);
    console.log('started: ' + (name ?? 'CUSTOM') + ' (HOME ' + (home ? 'from bank 2' : 'BRAM') + ', EXROM ' + (exrom ? 'from bank 2' : 'BRAM') + ', banks ' + bankCount + (storeF ? ', storage program loaded' : '') + ')');
    if (speed !== null) { await sleep(50); send(frame8C(speed)); await sleep(50); console.log('speed ceiling: ' + speed + 'x asked for (developer frame 8C ' + frame8C(speed)[3] + '; a board with a lower top clamps it)'); }       // after the start's 1 ms reset
    await finish(0);
  }
  await finish(0, 'OK: loaded, not started (the machine is held; fpga-keys.mjs --menu or a start frame follows)');
}
