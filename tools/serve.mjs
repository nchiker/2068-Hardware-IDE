#!/usr/bin/env node
// Serve the app on this computer only:   node tools/serve.mjs [port] [--open]
// (A page of ES modules cannot be opened straight from a file.)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.rom': 'application/octet-stream', '.png': 'image/png' };
const PUBLIC = ['/index.html', '/app/', '/core/', '/roms/', '/demos/', '/manual/'];

export function serve(port = 0) {
  const server = createServer(async (req, res) => {
    try {
      let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
      // The app asks whether tools/pi-bridge.py is serving it. This server is not that.
      if (path === '/pi/info') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"bridge":false}'); return; }
      if (path === '/') path = '/index.html';
      if (!PUBLIC.some((p) => (p.endsWith('/') ? path.startsWith(p) : path === p))) throw new Error('not part of the app');
      const body = await readFile(join(ROOT, path));
      res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404); res.end('not found');
    }
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}/` }));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? 8068);
  const { url } = await serve(port);
  console.log(`TS2068 Hardware Lab: ${url}   (Ctrl+C stops it)`);
  if (process.argv.includes('--open')) spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref();
}
