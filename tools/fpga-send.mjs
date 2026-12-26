#!/usr/bin/env node
// Ours (send from the PC, fpga/SEND.md), MIT. Puts files on the card in the board's slot over the USB cable, with no card moving. The board stands on its menu (hold S1 for 2 s); this tool does the rest.
//   node tools/fpga-send.mjs FILE... [--to FOLDER] [--as NAME]       .tap goes to TAPES, .dck to CARTS, anything else to FILES; --to FOLDER overrides (made if missing, e.g. ROMS/MYSET)
//   node tools/fpga-send.mjs --list [FOLDER]                          what is on the card (the root without FOLDER)
//   options: --port /dev/ttyUSB1   --baud 115200|460800 (default 115200; 460800 falls back to it if the link does not carry it)   --stay (leave the board on the send screen)
// Names are 8.3 (A-Z, 0-9 and a few marks), folders too. Needs node and sjasmplus; no npm.
"use strict";
import { spawnSync } from 'node:child_process';
import { openSync, readSync, writeSync, closeSync, readFileSync, constants } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

export const OP = { ping: 1, baud: 2, list: 3, begin: 4, data: 5, commit: 6, abort: 7, bye: 8 };
export const DIVISORS = { 115200: 245, 460800: 61 };
export const BLOCK = 1024;
export const ERRORS = { 1: 'damaged frames', 2: 'no card in the slot', 3: 'no such folder on the card', 4: 'the card is full', 5: 'this card may not be written (write protected, no CRC, or one FAT only)', 6: 'card error',
  7: 'a folder or a read-only file has that name', 8: 'the board did not understand the request', 9: 'file too big for this card\'s cluster size', 10: 'the card\'s two FATs differ: run a disk check on a PC', 11: 'not a FAT16 or FAT32 card', 12: 'the card gave back other bytes than were sent: nothing was changed' };

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; return c >>> 0; });
export function crc32(b) { let c = 0xFFFFFFFF; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
const le = (v, n) => Array.from({ length: n }, (_, i) => Math.floor(v / 256 ** i) & 255);
const withCrc = (head, body) => Buffer.from([...head, ...body, ...le(crc32(Uint8Array.from(body)), 4)]);
export const request = (op, seq, payload = []) => withCrc([0x54, 0x58], [op, seq, ...le(payload.length, 2), ...payload]);
export const upload = (program) => withCrc([0x54, 0x53], [...le(program.length, 2), ...program]);

// ---- names
export function name83(s) {
  const up = String(s).toUpperCase(), m = /^([A-Z0-9!#$%&'()\-@^_`{}~]{1,8})(?:\.([A-Z0-9!#$%&'()\-@^_`{}~]{1,3}))?$/.exec(up);
  if (!m) throw new Error('"' + s + '" is not an 8.3 name (use --as NAME)');
  return [...Buffer.from(m[1].padEnd(8) + (m[2] ?? '').padEnd(3), 'latin1')];
}
export const show83 = (b) => { const s = Buffer.from(b).toString('latin1'), base = s.slice(0, 8).trimEnd(), ext = s.slice(8, 11).trimEnd(); return ext ? base + '.' + ext : base; };
export function folderNames(path) {
  const p = String(path ?? '').split(/[\/\\]/).filter(Boolean);
  if (p.length > 4) throw new Error('folders more than 4 deep: ' + path);
  return p.map(name83);
}
const pathBytes = (folders) => [folders.length, ...folders.flat()];
export const defaultFolder = (file) => (/\.tap$/i.test(file) ? 'TAPES' : /\.dck$/i.test(file) ? 'CARTS' : 'FILES');

// ---- the session. link: { write(bytes), read(n, ms) -> Buffer (n bytes) or null, setBaud(baud), drop() (throw away what has come in), sleep(ms) }
export function makeSession(link, { log = () => {} } = {}) {
  let baud = 115200, seq = 0;
  const wireMs = (n) => n * 10000 / baud;
  // a reply frame: { status, seq, data } or null
  async function reply(ms) {
    let prev = 0;
    for (;;) {
      const b = await link.read(1, ms); if (!b) return null;
      if (prev === 0x74 && b[0] === 0x78) break;
      prev = b[0];
    }
    const h = await link.read(4, 500); if (!h) return null;
    const len = h[2] + h[3] * 256; if (len > 1100) return null;
    const rest = await link.read(len + 4, 500 + wireMs(len + 4)); if (!rest) return null;
    const body = Buffer.concat([h, rest.subarray(0, len)]);
    if (rest.readUInt32LE(len) !== crc32(body)) return null;
    return { status: h[0], seq: h[1], data: rest.subarray(0, len) };
  }
  async function req(op, payload = [], { ms = 2000, tries = 8, quiet = false } = {}) {
    seq = (seq + 1) % 250;
    const f = request(op, seq, payload);
    for (let t = 1; t <= tries; t++) {
      await link.drop();
      await link.write(f);
      const end = wireMs(f.length) + ms;
      for (;;) {
        const r = await reply(end); if (!r) break;
        if (r.status === 1) break;                       // the board saw a damaged frame
        if (r.seq === seq) return r;
      }
      if (!quiet) log('try ' + t + ' of ' + tries + ': no good answer, sending again');
    }
    return null;
  }
  const must = async (op, payload, opts) => {
    const r = await req(op, payload, opts);
    if (!r) throw new Error('the board does not answer');
    if (r.status !== 0) throw new Error(ERRORS[r.status] ?? 'error ' + r.status);
    return r.data;
  };
  const ping = async (tries, ms = 250) => { const r = await req(OP.ping, [], { tries, ms, quiet: true }); return !!r && r.status === 0; };
  async function setBaud(b) { await link.setBaud(b); baud = b; }

  // the board running our program: asked at both speeds, else the program is sent to the menu
  async function connect(program, { fast = 115200, waitS = 90, say = () => {} } = {}) {
    for (const b of [115200, 460800]) { await setBaud(b); if (await ping(1)) { await switchBaud(fast); return; } }
    await setBaud(115200);
    const f = upload(program);
    for (let t = 0, told = false; ; t++) {
      await link.drop(); await link.write(f);
      let r; const end = wireMs(f.length) + 600;
      while ((r = await reply(end)) && !(r.status === 0 && r.seq === 0xFF)) ;
      if (r) break;
      if (t % 4 === 3 && await ping(1)) break;          // the program is running already (it has come back to 115200)
      if (!told && t >= 2) { told = true; say('waiting for the menu: hold S1 on the board for 2 seconds'); }
      if (t * end / 1000 > waitS) throw new Error('the board does not answer (is it on the menu, with a build that has this? Is the port right?)');
    }
    await switchBaud(fast);
  }
  async function switchBaud(want) {
    if (want === baud) return;
    const r = await req(OP.baud, [DIVISORS[want]], { tries: 3 }); if (!r || r.status !== 0) return;
    await link.sleep(60);
    await setBaud(want);
    if (await ping(3)) return;
    log('the link does not carry ' + want + ' baud: back to 115200');
    await setBaud(115200);
    if (!(await ping(30)))                  // (the board comes back after 4 s of noise)
      throw new Error('the board does not answer after the change of speed');
  }

  async function list(folder) {
    const folders = folderNames(folder), out = [];
    for (let skip = 0; ;) {
      const d = await must(OP.list, [...le(skip, 2), ...pathBytes(folders)], { ms: 8000, tries: 3 });
      for (let i = 0; i < d[1]; i++) { const e = d.subarray(2 + 16 * i, 18 + 16 * i); out.push({ name: show83(e.subarray(0, 11)), dir: !!(e[11] & 0x10), readonly: !!(e[11] & 1), size: e.readUInt32LE(12) }); }
      if (!d[0]) return out;
      skip += d[1];
    }
  }
  async function send(data, name, folder, { progress = () => {} } = {}) {
    const n = name83(name), folders = folderNames(folder);
    if (data.length >= 1 << 24) throw new Error(name + ': 16 MB or more');
    await must(OP.begin, [...le(data.length, 4), ...le(crc32(data), 4), ...pathBytes(folders), ...n], { ms: 120000, tries: 2 });
    for (let i = 0; i * BLOCK < data.length; i++) {
      await must(OP.data, [...le(i, 2), ...data.subarray(i * BLOCK, (i + 1) * BLOCK)], { ms: 8000 });
      progress(Math.min(data.length, (i + 1) * BLOCK), data.length);
    }
    const d = await must(OP.commit, [], { ms: 300000, tries: 2 });
    return { warning: d[0] === 1 };
  }
  const abort = () => req(OP.abort, [], { tries: 2 });
  const bye = () => req(OP.bye, [], { tries: 2 });
  return { connect, list, send, abort, bye, ping, req, get baud() { return baud; } };
}

// ---- the serial port. Read without blocking (a blocked read would keep node from ending): O_NONBLOCK, asked every 2 ms
export function serialLink(port) {
  const stty = (b) => { const s = spawnSync('stty', ['-F', port, String(b), 'raw', '-echo', 'cs8', '-cstopb', '-parenb', '-crtscts', '-hupcl']); if (s.status !== 0) throw new Error(port + ': ' + String(s.stderr).trim()); };
  stty(115200);
  const fd = openSync(port, constants.O_RDWR | constants.O_NONBLOCK | constants.O_NOCTTY);
  let have = Buffer.alloc(0);
  const chunk = Buffer.alloc(4096);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pull = () => { for (;;) { let n; try { n = readSync(fd, chunk, 0, chunk.length, null); } catch (e) { if (e.code === 'EAGAIN') return; throw e; } if (n <= 0) return; have = Buffer.concat([have, chunk.subarray(0, n)]); } };
  return {
    sleep,
    write: async (bytes) => { for (let o = 0; o < bytes.length;) { try { o += writeSync(fd, bytes, o); } catch (e) { if (e.code !== 'EAGAIN') throw e; await sleep(2); } pull(); } },
    read: async (n, ms) => {
      const end = Date.now() + ms;
      for (;;) {
        pull();
        if (have.length >= n) { const out = have.subarray(0, n); have = have.subarray(n); return out; }
        if (Date.now() >= end) return null;
        await sleep(2);
      }
    },
    setBaud: async (b) => stty(b),
    drop: async () => { pull(); have = Buffer.alloc(0); },
    close: () => { try { closeSync(fd); } catch {} },
  };
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (n, d) => { const i = args.indexOf(n); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
  const flag = (n) => { const i = args.indexOf(n); if (i < 0) return false; args.splice(i, 1); return true; };
  const port = opt('--port', '/dev/ttyUSB1'), to = opt('--to', null), as = opt('--as', null), baud = Number(opt('--baud', 115200)), stay = flag('--stay'), listing = flag('--list');
  const usage = 'usage: node tools/fpga-send.mjs FILE... [--to FOLDER] [--as NAME] | --list [FOLDER]   [--port P] [--baud 115200|460800] [--stay]';
  if (!DIVISORS[baud] || (!listing && !args.length) || (as && args.length !== 1)) { console.log(usage); process.exit(2); }
  // everything that can be wrong on this side is found before the board is asked
  let files, folderList;
  try {
    if (listing) { folderList = args[0] ?? ''; folderNames(folderList); }
    else files = args.map((f) => { const name = as ?? basename(f), folder = to ?? defaultFolder(name); name83(name); folderNames(folder); return { name, folder, data: readFileSync(f) }; });
  } catch (e) { console.log(e.message); process.exit(1); }
  const { buildSend } = await import('../fpga/build/send.mjs');
  const program = buildSend().bin;
  let link, code = 0;
  try {
    link = serialLink(port);
    const s = makeSession(link, { log: (m) => console.log(m) });
    await s.connect(program, { fast: baud, say: (m) => console.log(m) });
    try {
      if (listing) {
        for (const e of await s.list(folderList)) console.log(e.name.padEnd(13) + (e.dir ? '  <folder>' : String(e.size).padStart(10)) + (e.readonly ? '  read-only' : ''));
      } else for (const f of files) {
        const t0 = Date.now(); let last = 0;
        const { warning } = await s.send(f.data, f.name, f.folder, { progress: (n, all) => { if (Date.now() - last > 500 || n === all) { last = Date.now(); process.stdout.write('\r' + f.name + ' ' + Math.round(n / 1024) + ' of ' + Math.round(all / 1024) + ' KB '); } } });
        const sec = (Date.now() - t0) / 1000;
        console.log((f.data.length ? '\r' : '') + f.folder + '/' + f.name.toUpperCase() + ': ' + f.data.length + ' bytes, written and checked, ' + sec.toFixed(1) + ' s (' + (f.data.length / 1024 / sec).toFixed(1) + ' KB/s at ' + s.baud + ' baud)');
        if (warning) console.log('warning: ' + f.name.toUpperCase() + ' is saved, but the card reported an error afterwards (old space or the free count): run a disk check on a PC');
      }
    } catch (e) { await s.abort(); throw e; }
    finally { if (!stay) await s.bye(); }
  } catch (e) { console.log('\nfpga-send: ' + e.message); code = 1; }
  link?.close();
  process.exitCode = code;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
