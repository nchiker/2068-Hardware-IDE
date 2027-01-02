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

// Start headless Chrome with a debugging port of its own choosing, on this computer only.
export async function launchChrome({ width = 1366, height = 768, page = 'about:blank' } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'hwlab-'));
  const chrome = spawn(findChrome(), ['--headless', '--no-sandbox', '--mute-audio', '--remote-debugging-port=0',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost',     // no test reaches the internet
    `--user-data-dir=${profile}`, '--autoplay-policy=no-user-gesture-required', `--window-size=${width},${height}`, page],
  { stdio: ['ignore', 'ignore', 'pipe'] });
  const stop = () => { try { chrome.kill('SIGKILL'); } catch { /* gone */ } };
  process.on('exit', stop);
  // Chrome says on stderr which port it chose.
  const port = await new Promise((resolve, reject) => {
    let text = '';
    chrome.stderr.on('data', (d) => { text += d; const m = text.match(/DevTools listening on ws:\/\/[^:]+:(\d+)\//); if (m) resolve(m[1]); });
    chrome.on('exit', () => reject(new Error('Chrome stopped: ' + text.slice(-500))));
  });
  return { httpBase: `http://127.0.0.1:${port}`, stop, remove: () => rmSync(profile, { recursive: true, force: true }) };
}

const SEND_LIMIT_MS = 120000;       // one question to the page: longer than this and the connection is taken as lost

// Drive the page of a Chrome that is already running, through its debugging address (also tools/pi-demos.mjs: the Pi's,
// through an ssh tunnel). The size of the page is left alone.
export async function attach({ httpBase, outDir, pick = () => true }) {
  mkdirSync(outDir, { recursive: true });
  let target;
  for (let i = 0; i < 200 && !target; i++) {
    const targets = await (await fetch(`${httpBase}/json`, { signal: AbortSignal.timeout(5000) })).json().catch(() => null);
    // A web page before any of the browser's own (an installed browser may list one of its own pages as well).
    const pages = targets?.filter((t) => t.type === 'page' && pick(t)) ?? [];
    target = pages.find((t) => !/^(chrome|chrome-extension|chrome-untrusted|devtools):/.test(t.url)) ?? pages[0];
    if (!target) await sleep(50);
  }
  if (!target) throw new Error(`no page to drive at ${httpBase}`);
  // The address must be the one we reach it by (a tunnel's end), whatever the browser calls itself.
  const address = new URL(target.webSocketDebuggerUrl);
  address.host = new URL(httpBase).host;
  const ws = new WebSocket(address.href);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error(`could not connect to the page at ${httpBase}`));
    setTimeout(() => reject(new Error(`no answer from the page at ${httpBase}`)), 20000).unref();
  });
  let id = 0, closed = false;
  const waiting = new Map(), pageErrors = [], listeners = new Map();
  ws.onerror = () => {};
  ws.onclose = () => {
    closed = true;
    for (const { reject } of waiting.values()) reject(new Error('the connection to the page was closed'));
    waiting.clear();
  };
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id) { waiting.get(message.id)?.resolve(message); waiting.delete(message.id); }
    else listeners.get(message.method)?.(message.params);
    if (message.method === 'Runtime.exceptionThrown') pageErrors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    if (message.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(message.params.type)) {
      pageErrors.push(message.params.args.map((a) => a.value ?? a.description).join(' '));
    }
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') pageErrors.push(`${message.params.entry.text} ${message.params.entry.url ?? ''}`);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    if (closed) { reject(new Error('the connection to the page was closed')); return; }
    const n = ++id;
    const timer = setTimeout(() => { waiting.delete(n); reject(new Error(`the page did not answer ${method}`)); }, SEND_LIMIT_MS);
    waiting.set(n, { resolve: (m) => { clearTimeout(timer); resolve(m); }, reject: (e) => { clearTimeout(timer); reject(e); } });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable'); await send('DOM.enable');

  async function evaluate(expression) {
    const reply = await send('Runtime.evaluate', { expression: `(async () => (${expression}))()`, awaitPromise: true, returnByValue: true });
    if (reply.result.exceptionDetails) throw new Error(reply.result.exceptionDetails.exception?.description ?? 'evaluate failed');
    return reply.result.result.value;
  }
  return {
    send, evaluate, pageErrors, startUrl: target.url,
    on: (method, fn) => listeners.set(method, fn),            // a DevTools event, such as Fetch.requestPaused
    get closed() { return closed; },
    async waitFor(expression, ms = 20000) {
      for (const end = Date.now() + ms; ;) {
        const value = await evaluate(expression).catch(() => null);
        if (value || closed || Date.now() > end) return value;
        await sleep(100);
      }
    },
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
    disconnect() { ws.close(); },
  };
}

export async function startBrowser({ outDir, width = 1366, height = 768, limitMs = 300000 }) {
  const { server, url } = await serve(0);
  const chrome = await launchChrome({ width, height });
  setTimeout(() => { console.error(`page test: gave up after ${limitMs / 60000} minutes`); process.exit(2); }, limitMs).unref();
  const page = await attach({ httpBase: chrome.httpBase, outDir });
  const size = (w, h) => page.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await size(width, height);
  return Object.assign(page, {
    url, size,
    // Another window of this browser that the page has opened.
    httpBase: chrome.httpBase,
    window: (pick) => attach({ httpBase: chrome.httpBase, outDir, pick }),
    open: () => page.send('Page.navigate', { url }),
    // Page.reload answers before the old page is gone, so: mark the old one, and wait for a loaded page without the mark.
    async reload(ms = 60000) {
      await page.evaluate('(globalThis.beforeReload = true)');
      await page.send('Page.reload');
      if (!await page.waitFor(`!globalThis.beforeReload && document.readyState === 'complete'`, ms)) throw new Error('the page did not reload');
    },
    close() { page.disconnect(); chrome.stop(); server.close(); setTimeout(chrome.remove, 200); },
  });
}
