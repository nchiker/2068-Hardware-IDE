// Shared by tests/pi-update.mjs and tests/pi-update-screen.mjs (step T2): throwaway signing keys, archives (good and hostile) made by
// Python's tarfile, and a local test server standing in for GitHub's "latest/download" (which redirects to another host name).
"use strict";
import { execFileSync, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

export const NS = 'ts2068-update';
export async function updateWorld(root) {
  const keysDir = join(root, 'keys'), assets = join(root, 'assets');
  for (const d of [keysDir, assets]) mkdirSync(d);
  for (const k of ['main', 'spare', 'wrong']) execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', `test-${k}`, '-f', join(keysDir, k)]);
  const pub = (k) => readFileSync(join(keysDir, `${k}.pub`), 'utf8').trim().split(' ').slice(0, 2).join(' ');
  const trusted = join(keysDir, 'update-keys');
  writeFileSync(trusted, `# test keys\n${['main', 'spare'].map((k) => `${NS} namespaces="${NS}" ${pub(k)}`).join('\n')}\n`);
  const sign = (file, key, namespace = NS) => { rmSync(`${file}.sig`, { force: true }); execFileSync('ssh-keygen', ['-q', '-Y', 'sign', '-n', namespace, '-f', join(keysDir, key), file]); };

  // ---- archives, made by Python's tarfile so that hostile ones can be made too ----------------------------------------
  const MAKER = String.raw`
  import io, sys, tarfile
  kind, out, number = sys.argv[1], sys.argv[2], int(sys.argv[3])
  def add(t, name, data=b'', typ=tarfile.REGTYPE, link='', mode=0o644, size=None):
      ti = tarfile.TarInfo(name); ti.type = typ; ti.mode = mode; ti.linkname = link
      ti.size = len(data) if typ == tarfile.REGTYPE else 0
      t.addfile(ti, io.BytesIO(data) if typ == tarfile.REGTYPE else None)
  def folder(t, name): add(t, name, typ=tarfile.DIRTYPE, mode=0o755)
  with tarfile.open(out, 'w:gz') as t:
      release = number if kind != 'wrongrelease' else number + 7
      p = '' if kind != 'dotslash' else './'
      if kind != 'noindex': add(t, p + 'index.html', b'<!doctype html><title>lab ' + str(number).encode() + b'</title>')
      add(t, p + 'VERSION', b'abc123 2026-12-09\nrelease ' + str(release).encode() + b'\n')
      folder(t, p + 'app'); add(t, p + 'app/main.js', b'export default 1;\n')
      folder(t, p + 'tools'); add(t, p + 'tools/pi-bridge.py', b'print(1)\n', mode=0o755)
      if kind == 'setuid': add(t, p + 'app/suid', b'x', mode=0o4777)
      if kind == 'parent': add(t, '../evil', b'x')
      if kind == 'innerparent': add(t, 'app/../../evil', b'x')
      if kind == 'absolute': add(t, '/tmp/ts2068-test-evil', b'x')
      if kind == 'symlink': add(t, 'app/link', typ=tarfile.SYMTYPE, link='/etc')
      if kind == 'symlink-up': add(t, 'app/link', typ=tarfile.SYMTYPE, link='../../..')
      if kind == 'hardlink': add(t, 'app/hard', typ=tarfile.LNKTYPE, link='index.html')
      if kind == 'fifo': add(t, 'app/pipe', typ=tarfile.FIFOTYPE)
      if kind == 'device': add(t, 'app/dev', typ=tarfile.CHRTYPE)
      if kind == 'backslash': add(t, 'app/a\\b', b'x')
      if kind == 'space': add(t, 'app/a b', b'x')
      if kind == 'control': add(t, 'app/a\x07b', b'x')
      if kind == 'long': add(t, 'app/' + 'a' * 150, b'x')
      if kind == 'deep': add(t, '/'.join(['d'] * 14) + '/x', b'x')
      if kind == 'many':
          for i in range(4100): add(t, 'app/f%d' % i, b'')
      if kind == 'big':
          for i in range(3): add(t, 'app/big%d' % i, b'\0' * (30 * 1024 * 1024))
      if kind == 'dup': add(t, 'app/main.js', b'second\n')
      if kind == 'pax':
          add(t, 'app/' + 'p' * 300, b'x')
  `;
  writeFileSync(join(root, 'make-tar.py'), MAKER.replace(/^  /gm, ''));
  const makeTar = (kind, number, path) => { const r = spawnSync('python3', ['-I', join(root, 'make-tar.py'), kind, path, String(number)], { encoding: 'utf8' }); if (r.status !== 0) throw new Error(r.stderr); return readFileSync(path); };

  // ---- the test server: GitHub's "latest/download" redirects to another host name ------------------------------------------
  const server = { mode: 'normal', hits: [] };
  const http = createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    server.hits.push(pathname);
    const name = pathname.split('/').pop();
    if (pathname.startsWith('/latest/download/')) {
      if (server.mode === 'loop') { res.writeHead(302, { Location: pathname }); return res.end(); }
      if (server.mode === 'ftp') { res.writeHead(302, { Location: 'ftp://127.0.0.1/x' }); return res.end(); }
      if (server.mode === 'file') { res.writeHead(302, { Location: 'file:///etc/passwd' }); return res.end(); }
      res.writeHead(302, { Location: `http://localhost:${http.address().port}/assets/${name}` });
      return res.end();
    }
    if (pathname.startsWith('/assets/') && existsSync(join(assets, name))) {
      let data = readFileSync(join(assets, name));
      if (server.mode === 'extra' && name.endsWith('.tar.gz')) data = Buffer.concat([data, Buffer.alloc(4096)]);
      res.writeHead(200, { 'Content-Length': data.length });
      return res.end(data);
    }
    res.writeHead(404); res.end('no');
  });
  await new Promise((r) => http.listen(0, '127.0.0.1', r));
  const BASE = `http://127.0.0.1:${http.address().port}/latest/download/`;
  process.on('exit', () => http.close());

  function publish({ number = 2, kind = 'good', system = 1, notes = 'A nicer screen', key = 'main', namespace = NS, edit = (j) => j, tar = null, editSigned = false } = {}) {
    for (const f of readdirSync(assets)) rmSync(join(assets, f));
    const tarPath = join(assets, `ts2068-lab-${number}.tar.gz`);
    const bytes = tar ?? makeTar(kind, number, tarPath);
    writeFileSync(tarPath, bytes);
    const json = edit({ number, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), system, notes });
    const file = join(assets, 'update.json');
    writeFileSync(file, JSON.stringify(json));
    sign(file, key, namespace);
    if (editSigned) writeFileSync(file, JSON.stringify({ ...json, notes: 'edited after signing' }));
  }


  return { publish, server, BASE, trusted, assets, sign, keysDir, close: () => http.close() };
}
