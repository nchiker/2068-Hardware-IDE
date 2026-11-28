// Spike A in headless Chrome:  node spike/run-a-chrome.mjs   (CHROME=/path overrides)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { join, extname, normalize } from 'node:path';

const PROJECTS = new URL('../../', import.meta.url).pathname;
const ALLOW = ['/2068-Hardware-IDE/spike/', '/Leap-IDE/tsrun/'];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript' };
const pw = join(homedir(), '.cache/ms-playwright');
const shell = readdirSync(pw).filter((d) => d.startsWith('chromium_headless_shell-')).sort().at(-1);
const bin = process.env.CHROME ?? join(pw, shell, 'chrome-headless-shell-linux64/chrome-headless-shell');
const profile = mkdtempSync(join(tmpdir(), 'hwlab-'));
let chrome;

const server = createServer(async (req, res) => {
  if (req.method === 'POST') {
    let body = ''; for await (const c of req) body += c;
    res.end();
    const r = JSON.parse(body);
    if (r.error) console.error(r.error); else console.table(r);
    done(r.error ? 1 : 0);
    return;
  }
  const path = normalize(new URL(req.url, 'http://x').pathname);
  try {
    if (!ALLOW.some((a) => path.startsWith(a))) throw new Error('outside');
    const body = await readFile(join(PROJECTS, path));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' }); res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
function done(code) {
  chrome.kill('SIGKILL'); server.close();
  setTimeout(() => { rmSync(profile, { recursive: true, force: true }); process.exit(code); }, 300);
}
server.listen(0, '127.0.0.1', () => {
  chrome = spawn(bin, ['--headless', '--no-sandbox', `--user-data-dir=${profile}`,
    `http://127.0.0.1:${server.address().port}/2068-Hardware-IDE/spike/bench.html`], { stdio: 'ignore' });
  console.log('browser:', bin.split('/').at(-3));
});
setTimeout(() => { console.error('timed out'); done(2); }, 240000);
