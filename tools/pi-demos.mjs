// "demos" and "show" of the Pi 400 trial kit (docs/STEP_L_PLAN.md sections 4-6). Loaded by tools/pi-kit.mjs only for
// those two, so that check, copy, back and off never depend on it. NOT tried on a Pi 400.
//
// On the Pi: debugging is turned on (the kiosk restarts), reached through an ssh tunnel that ends on this computer only,
// and turned off again by restarting the Pi. With --local the "kiosk" is the staged copy served here, in headless Chrome.
"use strict";
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attach, launchChrome, sleep } from '../tests/browser-lib.mjs';
import { FRAME_HZ } from '../core/clock.js';
import { DEMOS } from '../app/lab.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = process.env.TS2068_OUT ?? join(ROOT, 'out/pi-trial');
const TUNNEL_PORT = Number(process.env.TS2068_TUNNEL_PORT ?? 19222);
const LOAD_LIMIT_MS = 120000, START_LIMIT_MS = 20000, SPEED_LIMIT_MS = 600000, PAGE_LIMIT_MS = 120000;
const SPEED_PAGE = process.env.TS2068_SPEED_PAGE !== '0';   // 0: for trying the kit (tests/pi-trial.mjs)
const SPACE_EVERY_S = 10;
const SETTLE_MS = 2000;                                     // after a load, before measuring: the sound output catches up
const SLOW_BELOW = 98;                                       // percent of a real 2068's speed
const NEXT_ON_SPACE = /Press SPACE for the next/;           // not "Press SPACE to stop it"
const LOADED = `!lab.typing && !lab.watching && !['playing', 'blocked'].includes(lab.machine.tape.state)`;

// ---- the kiosk to drive ----

const portFree = (port) => new Promise((resolve) => {
  const server = createServer().once('error', () => resolve(false)).once('listening', () => server.close(() => resolve(true)));
  server.listen(port, '127.0.0.1');
});

// The Pi's kiosk with debugging on, through the tunnel. Debugging is already on when this is called.
async function piPage(kit, outDir) {
  if (!(await portFree(TUNNEL_PORT))) kit.stop(`something on this computer already uses port ${TUNNEL_PORT} (an earlier run still open?).`);
  const tunnel = kit.target.tunnel(TUNNEL_PORT);
  let lastError = null;
  for (const end = Date.now() + 30000; Date.now() < end && !tunnel.ended(); ) {
    try {
      const page = await attach({ httpBase: `http://127.0.0.1:${TUNNEL_PORT}`, outDir });
      return { page, close: () => { page.disconnect(); tunnel.close(); } };
    } catch (error) {
      lastError = error;
      await sleep(500);
    }
  }
  tunnel.close();
  return kit.stop(`could not reach the Pi's browser through the tunnel. ${tunnel.said()} ${lastError?.message ?? ''}`);
}

// --local: the staged copy (what "copy" would put on the card), its own bridge, and headless Chrome at a monitor's size.
async function localPage(staged, folder, outDir) {
  const files = mkdtempSync(join(tmpdir(), 'pi-kit-files-'));
  const bridge = spawn('python3', ['-B', join(folder, 'tools/pi-bridge.py'), '--port', '0', '--files', files]);
  process.on('exit', () => bridge.kill('SIGKILL'));
  const url = await new Promise((resolve, reject) => {
    let text = '';
    bridge.stdout.on('data', (d) => { text += d; const m = text.match(/http:\/\/127\.0\.0\.1:\d+\//); if (m) resolve(m[0]); });
    bridge.stderr.on('data', (d) => { text += d; });
    bridge.on('exit', () => reject(new Error(`the page server stopped: ${text}`)));
  });
  const chrome = await launchChrome({ width: 1920, height: 1080, page: `${url}?appliance` });
  const page = await attach({ httpBase: chrome.httpBase, outDir });
  return { page, close: () => { page.disconnect(); chrome.stop(); bridge.kill('SIGKILL'); setTimeout(chrome.remove, 200); rmSync(files, { recursive: true, force: true }); } };
}

// ---- driving the page ----

function driver(page, kit) {
  const alive = () => {
    if (kit.interrupted()) kit.stop('stopped by you.');
    if (page.closed) kit.stop('the connection to the page was lost.');
  };
  // Poll until the expression is true; false when the time is up.
  async function until(expression, ms) {
    for (const end = Date.now() + ms; ; await sleep(200)) {
      alive();
      if (await page.evaluate(expression).catch(() => false)) return true;
      if (Date.now() > end) return false;
    }
  }
  let origin = null;
  async function open(path) {
    if (!origin) {
      if (!(await until(`location.protocol === 'http:'`, PAGE_LIMIT_MS))) kit.stop('the browser is not showing the lab.');
      origin = await page.evaluate('location.origin');
    }
    await page.evaluate('(globalThis.oldPage = true)');
    await page.send('Page.navigate', { url: origin + path });
    const ready = path.startsWith('/?') ? 'globalThis.lab && lab.stats.frames > 10' : `document.getElementById('run') && document.readyState === 'complete'`;
    if (!(await until(`!globalThis.oldPage && ${ready}`, PAGE_LIMIT_MS))) kit.stop(`the page ${path} did not start.`);
  }
  // Click the demo's button, answer the "restart?" question, wait for the loading to end.
  async function startDemo(id) {
    const began = Date.now(), problems = [];
    // Watched from inside the page: from out here a slow answer could miss the short time the app spends typing.
    alive();
    const started = await page.evaluate(`new Promise((resolve) => {
      document.getElementById('demo-${id}').click();
      const end = performance.now() + ${START_LIMIT_MS};
      const look = () => {
        if (!document.getElementById('ask').hidden) document.getElementById('ask-yes').click();
        else if (lab.typing) return resolve(true);
        if (performance.now() > end) return resolve(false);
        setTimeout(look, 20);
      };
      look();
    })`);
    if (!started) problems.push(`it did not start within ${START_LIMIT_MS / 1000} s`);
    else if (!(await until(LOADED, LOAD_LIMIT_MS))) problems.push(`still loading after ${LOAD_LIMIT_MS / 1000} s`);
    return { load: (Date.now() - began) / 1000, problems };
  }
  // Sample once a second.
  async function measure(seconds, pressSpace) {
    const sample = () => page.evaluate('({ t: performance.now(), frames: lab.stats.frames, audible: lab.stats.audible, spare: lab.spare, sound: lab.sound, line: lab.machine.bus.peek(23621) + 256 * lab.machine.bus.peek(23622), mode: lab.machine.added.video?.mode ?? 0 })');
    const samples = [await sample()];
    for (let second = 1; second <= seconds; second++) {
      await sleep(1000);                                    // at least a second apart, however slow the answers are
      alive();
      samples.push(await sample());
      if (pressSpace && second % SPACE_EVERY_S === 0 && second < seconds) await page.key(' ', 'Space', { text: ' ' });
    }
    return summary(samples);
  }
  return { until, open, startDemo, measure };
}

function summary(samples) {
  const percent = (a, b) => (b.frames - a.frames) / ((b.t - a.t) / 1000) / FRAME_HZ * 100;
  const first = samples[0], last = samples.at(-1);
  const spare = samples.map((s) => s.spare).filter((v) => v > 0).sort((a, b) => a - b);
  const grew = (name) => (first.sound && last.sound ? last.sound[name] - first.sound[name] : 0);
  return {
    speed: percent(first, last),
    slowest: Math.min(...samples.slice(1).map((s, i) => percent(samples[i], s))),
    spareLow: spare[0] ?? 0,
    spareMid: spare[Math.floor(spare.length / 2)] ?? 0,
    running: Boolean(last.sound?.running),
    cut: Math.round(grew('cut')),                           // whole milliseconds: less than one is not marked
    gap: Math.round(grew('gap')),
    audible: last.audible > first.audible,
    // The seconds in which sound was cut or missing, with the BASIC line and video mode at their end.
    drops: samples.slice(1).flatMap((s, i) => {
      const more = (name) => Math.round((s.sound?.[name] ?? 0) - (samples[i].sound?.[name] ?? 0));
      return more('cut') > 0 || more('gap') > 0 ? [`second ${i + 1}: cut ${more('cut')} ms, gap ${more('gap')} ms, line ${s.line}, mode ${s.mode}`] : [];
    }),
  };
}

// ---- the report ----

const marked = (row) => row.problems.length > 0 || !row.m || row.m.speed < SLOW_BELOW || row.m.cut > 0 || row.m.gap > 0 || !row.m.running;

function reportText(r) {
  const row = (x) => {
    const m = x.m;
    const cells = m
      ? [x.load === null ? '-' : x.load.toFixed(1), `${m.speed.toFixed(0)} (${m.slowest.toFixed(0)})`, `${m.spareLow.toFixed(1)} / ${m.spareMid.toFixed(1)}`,
        `${m.running ? 'running' : 'NOT running'}, ${m.audible ? 'heard' : 'silent'}`, m.cut.toFixed(0), m.gap.toFixed(0)]
      : ['-', '-', '-', '-', '-', '-'];
    return `| ${x.name} | ${cells.join(' | ')} | ${marked(x) ? '**look**' : 'ok'} |`;
  };
  const problems = r.rows.flatMap((x) => x.problems.map((p) => `- ${x.name}: ${p}`));
  return `${r.local ? 'this computer, not a Pi 400\n\n' : ''}# Pi 400 trial run, ${r.when}

${r.header.join('\n')}

## Speed page
\`\`\`
${r.speedPage || '(not finished)'}
\`\`\`

## Idle and demos
Speed is percent of a real 2068 (lowest second in brackets); spare is how many times over the machine could run.
Sound: whether the page's sound output runs, and "heard" if the 2068 made any sound (a quiet demo is rightly "silent");
cut and gap are milliseconds the output ran short. None of it is what came out of the speakers.
Pictures are what the page drew, **not what the monitor shows**. A "look" is something to look at, not a verdict.

| run | load s | speed % | spare low / median | sound | cut ms | gap ms | mark |
|---|---|---|---|---|---|---|---|
${r.rows.map(row).join('\n')}

## Seconds with sound drops
${r.rows.flatMap((x) => (x.m?.drops ?? []).map((d) => `- ${x.name}, ${d}`)).join('\n') || 'none'}

## Errors
${[...problems, ...r.errors.map((e) => `- ${e}`)].join('\n') || 'none'}

## System and logs
\`\`\`
${r.system.join('\n')}
\`\`\`

Not judged by this run: the picture on the monitor, the sound as heard, the keys.

## Owner
`;
}

// ---- the two commands ----

// What the Pi says about itself (as the ssh user, not root).
const INFO = 'uname -r; grep MemAvailable /proc/meminfo; vcgencmd measure_temp 2>&1; vcgencmd get_throttled 2>&1; true';
// The home folder's path (it holds the user's name) is shown as ~: the report may be committed (measurements/).
const LOGS = 'for f in chromium.log lab-server.log; do echo "--- $f"; tail -n 15 "$HOME/$f" 2>&1; done | sed "s#$HOME#~#g"; true';

function chosen(ids, kit) {
  const unknown = ids.filter((id) => !DEMOS.some((d) => d.id === id));
  if (unknown.length) kit.stop(`there is no demo "${unknown.join('", "')}". Nothing was done. The demos: ${DEMOS.map((d) => d.id).join(' ')}`);
}

async function listFromPage(page) {
  return page.evaluate(`import('/app/lab.js').then((m) => m.DEMOS.map((d) => ({ id: d.id, name: d.name, after: d.after })))`);
}

// Turn debugging on. If it fails after starting, the Pi is restarted (the card side also does that itself).
async function debugOn(kit) {
  const before = await kit.readState(kit.target);
  if (!before) kit.stop('could not read the Pi. Nothing was done.');
  kit.say('Turning debugging on (the 2068 restarts on the monitor)...');
  const result = await kit.target.card('debug-on');
  if (result.code === 0) return;
  if (result.code === 2) kit.stop(result.err.trim());
  kit.say(result.err.trim());
  await kit.restart(before);
  kit.stop('debugging could not be turned on; the 2068 has been restarted.');
}

// Debugging off = a restart, and a check that it is off.
async function debugOff(kit) {
  try {
    await kit.off(kit.target);
  } catch (error) {
    kit.say(error.message);
    kit.stop('Debugging may still be on: unplug the Pi and plug it in again, or run: node tools/pi-kit.mjs off');
  }
}

export async function demos(kit) {
  const { target, options } = kit;
  chosen(options.ids, kit);
  const now = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  const outDir = join(OUT, now);
  const report = { local: target.local, when: now, header: [], speedPage: '', rows: [], errors: [], system: [] };
  const save = () => writeFileSync(join(outDir, 'report.md'), reportText(report));

  await kit.withStagedCopy(async (staged, folder) => {
    if (!target.local) {
      await kit.check(target);
      await debugOn(kit);
    }
    mkdirSync(outDir, { recursive: true });
    let kiosk = null;
    try {
      kiosk = target.local ? await localPage(staged, folder, outDir) : await piPage(kit, outDir);
      const { page } = kiosk, drive = driver(page, kit);
      const info = async (label) => report.system.push(`${label}: ${(await target.user(target.local ? 'uname -r' : INFO)).trim()}`);
      await info('before');
      await drive.open('/?appliance');
      const state = await kit.readState(target);
      const version = target.local ? staged.version : state?.version ?? 'unknown';
      const browser = (await page.send('Browser.getVersion')).result.product;
      const size = await page.evaluate('`${innerWidth} x ${innerHeight}, devicePixelRatio ${devicePixelRatio}`');
      const files = await page.evaluate(`fetch('/pi/info').then((r) => r.json()).then((i) => i.files).catch(() => false)`);
      report.header.push(`- build: ${version}`, `- browser: ${browser}`, `- page: ${size}`,
        `- c: files: ${files ? 'a folder of the bridge' : "the browser's memory (no files folder)"}`, `- ${options.seconds} s measured per demo`);
      const all = await listFromPage(page);
      const list = options.ids.length ? all.filter((d) => options.ids.includes(d.id)) : all;

      if (SPEED_PAGE) {
        kit.say('Speed page (several minutes on a small computer)...');
        await drive.open('/app/speed.html');
        await page.evaluate(`(document.getElementById('run').click(), true)`);
        const finished = await drive.until(`/^(Done|Could not)/.test(document.getElementById('status').textContent)`, SPEED_LIMIT_MS);
        // A slow answer here must not end the whole run: the demos still follow (a lost connection stops at the next step).
        const said = await page.evaluate(`document.getElementById('status').textContent`).catch(() => '');
        report.speedPage = String(await page.evaluate(`document.getElementById('text').value`).catch(() => '')).trim();
        if (!finished || said !== 'Done.') report.errors.push(`speed page: ${said || 'did not finish in time'}`);
      } else report.speedPage = '(skipped: TS2068_SPEED_PAGE=0)';
      save();

      // One row: errors that appear while it runs are its own.
      let seen = 0;
      const run = async (id, name, start, space) => {
        const x = { name, load: null, m: null, problems: [] };
        report.rows.push(x);
        try {
          const loaded = await start();
          if (loaded) { x.load = loaded.load; x.problems.push(...loaded.problems); }
          await sleep(SETTLE_MS);
          x.m = await drive.measure(options.seconds, space);
          const message = await page.evaluate(`document.querySelector('#message.error')?.textContent ?? ''`);
          if (message) x.problems.push(`the page says: ${message}`);
          await page.shot(id);
        } catch (error) {
          x.problems.push(error.message);
          if (kit.interrupted() || page.closed) throw error;
        } finally {
          x.problems.push(...page.pageErrors.slice(seen));
          seen = page.pageErrors.length;
          save();
        }
      };
      await drive.open('/?appliance');
      report.errors.push(...page.pageErrors.splice(0));          // from the speed page
      kit.say(`Idle at the BASIC prompt, ${options.seconds} s...`);
      await run('idle', 'idle', async () => null, false);
      for (const demo of list) {
        kit.say(`${demo.name} (${demo.id})...`);
        await run(demo.id, demo.name, () => drive.startDemo(demo.id), NEXT_ON_SPACE.test(demo.after));
      }
      await info('after');
      report.system.push((await target.user(target.local ? 'echo "logs: skipped (local)"' : LOGS)).trim());
    } catch (error) {
      report.errors.push(`the run stopped early: ${error.message}`);
      throw error;
    } finally {
      save();
      kit.say(`Report: ${join(outDir, 'report.md')}`);
      kiosk?.close();
      if (!target.local) await debugOff(kit);
    }
  });
  const looks = report.rows.filter(marked).map((x) => x.name);
  kit.say(looks.length ? `To look at: ${looks.join(', ')}` : 'Nothing marked to look at.');
}

export async function show(kit) {
  const { target, options } = kit;
  if (options.ids.length !== 1) kit.stop(`say which demo: node tools/pi-kit.mjs show ID\nThe demos: ${DEMOS.map((d) => d.id).join(' ')}`);
  chosen(options.ids, kit);
  const [id] = options.ids;
  await kit.withStagedCopy(async (staged, folder) => {
    if (!target.local) {
      await kit.check(target);
      await debugOn(kit);
    }
    const outDir = join(OUT, 'show');
    let kiosk = null, shown = false;
    try {
      kiosk = target.local ? await localPage(staged, folder, outDir) : await piPage(kit, outDir);
      const drive = driver(kiosk.page, kit);
      await drive.open('/?appliance');
      const { problems } = await drive.startDemo(id);
      if (problems.length) kit.stop(`${id}: ${problems.join('; ')}`);
      shown = true;
      if (target.local) { await kiosk.page.shot(id); kit.say(`skipped (local): ${id} started; there is no screen to leave it on (${join(outDir, `${id}.png`)})`); }
      else kit.say(`${id} is on the Pi's screen. Debugging stays on until: node tools/pi-kit.mjs off   (or a power cycle).`);
    } finally {
      kiosk?.close();
      if (!shown && !target.local) await debugOff(kit);
    }
  });
}
