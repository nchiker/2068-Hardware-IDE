// Start tests/pretend-bridge.py: the Pi's bridge with a pretend web and a pretend home network (all on this computer).
"use strict";
import { execFileSync, spawn } from 'node:child_process';
import { createSocket } from 'node:dgram';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// A pretend https site on this computer with a certificate of its own for `names`. cert: the file a bridge is to trust.
export async function startPretendSite(names, answer) {
  const folder = mkdtempSync(join(tmpdir(), 'pretend-site-'));
  process.on('exit', () => rmSync(folder, { recursive: true, force: true }));
  const cert = join(folder, 'cert.pem'), key = join(folder, 'key.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1', '-subj', `/CN=${names[0]}`,
    '-addext', `subjectAltName=${names.map((n) => `DNS:${n}`).join()}`], { stdio: 'ignore' });
  const server = createServer({ cert: readFileSync(cert), key: readFileSync(key) }, answer);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, cert, port: server.address().port, stop() { server.closeAllConnections(); server.close(); } };
}

export function startPretendBridge(wanted) {
  const child = spawn('python3', ['-B', fileURLToPath(new URL('pretend-bridge.py', import.meta.url)), JSON.stringify(wanted)]);
  const stop = () => { child.kill('SIGKILL'); };
  process.on('exit', stop);
  const connects = [];
  return new Promise((resolve, reject) => {
    let text = '', errors = '';
    child.stdout.on('data', (d) => {
      text += d;
      const lines = text.split('\n');
      text = lines.pop();
      for (const line of lines) {
        if (line.startsWith('CONNECT ')) connects.push(line.slice(8));
        else if (line.startsWith('http://')) resolve({ url: line, connects, stop, get errors() { return errors; } });
      }
    });
    child.stderr.on('data', (d) => { errors += d; });
    child.on('exit', () => reject(new Error(`the pretend bridge stopped: ${errors}`)));
  });
}

// Two UDP ports on this computer that are free now.
export async function freeUdpPorts(n = 2) {
  const sockets = await Promise.all(Array.from({ length: n }, () => new Promise((resolve) => {
    const socket = createSocket('udp4');
    socket.bind(0, '127.0.0.1', () => resolve(socket));
  })));
  const ports = sockets.map((s) => s.address().port);
  for (const s of sockets) s.close();
  return ports;
}
