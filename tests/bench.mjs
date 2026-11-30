// Speed of the stock machine.   node tests/bench.mjs           in Node
//                               node tests/bench.mjs --chrome  in headless Chrome (CHROME=/path overrides)
//                               node tests/bench.mjs --commands  in Node, with the "*" command hardware fitted
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { homedir, tmpdir, loadavg } from 'node:os';
import { join, extname, normalize } from 'node:path';

const load = () => loadavg()[0].toFixed(1);
console.log(`load average before: ${load()}`);

if (!process.argv.includes('--chrome')) {
  const { runBench } = await import('./bench-run.js');
  const { homeRom, exRom } = await import('./lib.mjs');
  const fit = process.argv.includes('--commands') ? (await import('./commands-fit.mjs')).default : null;
  console.table(runBench(homeRom, exRom, { fit }));
  console.log(`load average after: ${load()}`);
} else {
  const PROJECTS = new URL('../../', import.meta.url).pathname;
  const ALLOW = ['/2068-Hardware-IDE/core/', '/2068-Hardware-IDE/tests/', '/Leap-IDE/tsrun/roms/'];
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript' };
  const cache = join(homedir(), '.cache/ms-playwright');
  const shell = readdirSync(cache).filter((d) => d.startsWith('chromium_headless_shell-')).sort().at(-1);
  const bin = process.env.CHROME ?? join(cache, shell, 'chrome-headless-shell-linux64/chrome-headless-shell');
  const profile = mkdtempSync(join(tmpdir(), 'hwlab-'));
  let chrome;
  const finish = (code) => {
    chrome.kill('SIGKILL'); server.close();
    setTimeout(() => { rmSync(profile, { recursive: true, force: true }); process.exit(code); }, 300);
  };
  const server = createServer(async (req, res) => {
    if (req.method === 'POST') {
      let body = ''; for await (const part of req) body += part;
      res.end();
      const result = JSON.parse(body);
      if (result.error) console.error(result.error); else console.table(result);
      console.log(`load average after: ${load()}`);
      finish(result.error ? 1 : 0);
      return;
    }
    const path = normalize(new URL(req.url, 'http://x').pathname);
    try {
      if (!ALLOW.some((prefix) => path.startsWith(prefix))) throw new Error('outside');
      const data = await readFile(join(PROJECTS, path));
      res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' });
      res.end(data);
    } catch { res.writeHead(404); res.end(); }
  });
  server.listen(0, '127.0.0.1', () => {
    console.log('browser:', bin.split('/').at(-3));
    chrome = spawn(bin, ['--headless', '--no-sandbox', `--user-data-dir=${profile}`,
      `http://127.0.0.1:${server.address().port}/2068-Hardware-IDE/tests/bench.html`], { stdio: 'ignore' });
  });
  setTimeout(() => { console.error('timed out'); finish(2); }, 480000).unref();
}
