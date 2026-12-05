// Headless Chrome over the DevTools protocol, no packages. Cut down from Leap IDE's tests/browser-lib.mjs.
import { spawn } from 'node:child_process';
import { readdirSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from '../tools/serve.mjs';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const cache = join(homedir(), '.cache/ms-playwright');
  const shell = readdirSync(cache).filter((d) => d.startsWith('chromium_headless_shell-')).sort().at(-1);
  if (!shell) throw new Error('No Chrome found: set CHROME=/path/to/chrome');
  return join(cache, shell, 'chrome-headless-shell-linux64/chrome-headless-shell');
}

export async function startBrowser({ outDir, width = 1366, height = 768, limitMs = 300000 }) {
  mkdirSync(outDir, { recursive: true });
  const { server, url } = await serve(0);
  const profile = mkdtempSync(join(tmpdir(), 'hwlab-'));
  const chrome = spawn(findChrome(), ['--headless', '--no-sandbox', '--mute-audio', '--remote-debugging-port=0',
    `--user-data-dir=${profile}`, '--autoplay-policy=no-user-gesture-required', `--window-size=${width},${height}`, 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe'] });
  const stop = () => { try { chrome.kill('SIGKILL'); } catch { /* gone */ } };
  process.on('exit', stop);
  setTimeout(() => { console.error(`page test: gave up after ${limitMs / 60000} minutes`); process.exit(2); }, limitMs).unref();

  // Chrome says on stderr which port it chose.
  const port = await new Promise((resolve, reject) => {
    let text = '';
    chrome.stderr.on('data', (d) => { text += d; const m = text.match(/DevTools listening on ws:\/\/[^:]+:(\d+)\//); if (m) resolve(m[1]); });
    chrome.on('exit', () => reject(new Error('Chrome stopped: ' + text.slice(-500))));
  });
  let targets;
  for (let i = 0; i < 100 && !targets?.some((t) => t.type === 'page'); i++) {
    targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json().catch(() => null);
    await sleep(50);
  }
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0;
  const waiting = new Map(), pageErrors = [];
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id) waiting.get(message.id)?.(message);
    if (message.method === 'Runtime.exceptionThrown') pageErrors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    if (message.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(message.params.type)) {
      pageErrors.push(message.params.args.map((a) => a.value ?? a.description).join(' '));
    }
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') pageErrors.push(`${message.params.entry.text} ${message.params.entry.url ?? ''}`);
  };
  const send = (method, params = {}) => new Promise((resolve) => { const n = ++id; waiting.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params })); });
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable'); await send('DOM.enable');

  const size = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await size(width, height);
  async function evaluate(expression) {
    const reply = await send('Runtime.evaluate', { expression: `(async () => (${expression}))()`, awaitPromise: true, returnByValue: true });
    if (reply.result.exceptionDetails) throw new Error(reply.result.exceptionDetails.exception?.description ?? 'evaluate failed');
    return reply.result.result.value;
  }
  return {
    url, send, evaluate, size, pageErrors,
    async waitFor(expression, ms = 20000) {
      for (const end = Date.now() + ms; ;) {
        const value = await evaluate(expression).catch(() => null);
        if (value || Date.now() > end) return value;
        await sleep(100);
      }
    },
    open: () => send('Page.navigate', { url }),
    reload: () => send('Page.reload'),
    async shot(name) {
      const reply = await send('Page.captureScreenshot', { format: 'png' });
      const path = join(outDir, name + '.png');
      writeFileSync(path, Buffer.from(reply.result.data, 'base64'));
      return path;
    },
    // A real key press to the page.
    // modifiers: 1 Alt, 2 Ctrl, 8 Shift (added up).
    async key(key, code, { text, holdMs = 150, modifiers = 0 } = {}) {
      await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code, text, modifiers });
      await sleep(holdMs);
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers });
      await sleep(holdMs);
    },
    keyDown: (key, code, modifiers = 0) => send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, modifiers }),
    keyUp: (key, code, modifiers = 0) => send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers }),
    async click(selector) {
      const box = await evaluate(`(() => { const r = document.querySelector('${selector}').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...box, button: 'left', clickCount: 1 });
    },
    // Choose a file in a file input, as a person would.
    async choose(selector, path) {
      const { result } = await send('DOM.getDocument');
      const node = await send('DOM.querySelector', { nodeId: result.root.nodeId, selector });
      await send('DOM.setFileInputFiles', { nodeId: node.result.nodeId, files: [path] });
    },
    close() { ws.close(); stop(); server.close(); setTimeout(() => rmSync(profile, { recursive: true, force: true }), 200); },
  };
}
