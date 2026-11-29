// Start tools/pi-bridge.py (pretend pins only) on a free port.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function startBridge(args = []) {
  const child = spawn('python3', ['-B', fileURLToPath(new URL('../tools/pi-bridge.py', import.meta.url)), '--port', '0', ...args]);
  const stop = () => { child.kill('SIGKILL'); };
  process.on('exit', stop);
  return new Promise((resolve, reject) => {
    let text = '';
    child.stdout.on('data', (d) => { text += d; const m = text.match(/http:\/\/127\.0\.0\.1:\d+\//); if (m) resolve({ url: m[0], banner: text.trim(), stop }); });
    child.stderr.on('data', (d) => { text += d; });
    child.on('exit', () => reject(new Error('the bridge stopped: ' + text)));
  });
}
