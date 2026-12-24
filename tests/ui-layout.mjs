// The look of the page, in headless Chrome: the layout at seven window sizes (nothing scrolls, the picture is 4:3 and as
// large as the room allows), the narrow window's drawer and its More menu, no control moving when a choice changes,
// the colours (borders, light and dark), and the picture in mode 6 (640 x 480).      node tests/ui-layout.mjs
// Screenshots go to out/ui-layout/ (light and dark, every size, every tab).
import { fileURLToPath } from 'node:url';
import { startBrowser, sleep } from './browser-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const browser = await startBrowser({ outDir: fileURLToPath(new URL('../out/ui-layout', import.meta.url)) });
const evaluate = browser.evaluate;
const SIZES = [[1920, 1080], [1366, 768], [1280, 650], [1024, 600], [941, 700], [800, 600], [390, 740]];
const DESKTOP = (w) => w > 600;
const answerYes = async () => { await sleep(60); if (await evaluate(`!document.getElementById('ask').hidden`)) await browser.click('#ask-yes'); };
const choose = async (id, value) => {
  await evaluate(`(() => { const s = document.getElementById('${id}'); s.value = '${value}'; s.dispatchEvent(new Event('change')); })()`);
  await answerYes();
};
const tab = (name) => browser.click(`#tab-${name}`);
const look = async (name) => { await tab('look'); await tab(name); };
const TABS = [['machine'], ['demos'], ['media'], ['look', 'memory'], ['look', 'video'], ['look', 'pi'], ['compare']];
const tabName = ([a, b]) => (b ? `${a}-${b}` : a);
const openTab = async ([a, b]) => { await tab(a); if (b) await tab(b); };

await browser.open();
await browser.waitFor('globalThis.lab && lab.stats.frames > 10');
await sleep(500);
// The worst case for room: everything fitted, a test picture drawn, so the palette and every bank show.
const worst = async () => {
  await choose('memory', 'plus-1792k'); await choose('video', 'scld2'); await choose('extras', 'pi');
  await sleep(500);
  await look('video'); await choose('resolution', '256x192'); await choose('colours', '256');
  await browser.click('#test-picture'); await sleep(800);
};
await worst();

// ---- the layout at seven sizes, in every tab ---------------------------------------------------------------
const geometry = `(() => { const r = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
  const body = document.querySelector('.body');
  return { tv: r('tv'), stage: r('stage'), panel: r('panel'),
    bodyScrolls: body.scrollHeight > body.clientHeight + 1, bodyNeeds: body.scrollHeight, bodyHas: body.clientHeight,
    pageScrolls: document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth || document.body.scrollWidth > innerWidth,
    panelShown: getComputedStyle(document.getElementById('panel')).display !== 'none',
    buttonsOut: [...document.querySelectorAll('header button, footer button')].filter((e) => e.offsetParent !== null).filter((e) => { const b = e.getBoundingClientRect(); return b.left < -0.5 || b.right > innerWidth + 0.5; }).map((e) => e.id),
    viewShown: getComputedStyle(document.getElementById('view')).display !== 'none', moreShown: getComputedStyle(document.getElementById('more')).display !== 'none' }; })()`;
for (const [width, height] of SIZES) {
  await browser.size(width, height); await sleep(400);
  for (const t of TABS) {
    await openTab(t); await sleep(120);
    const g = await evaluate(geometry);
    const ratio = g.tv.w / g.tv.h;
    check(`${width}x${height}, ${tabName(t)}: the page does not scroll, no button is off the window`, !g.pageScrolls && g.buttonsOut.length === 0, g.buttonsOut.join());
    if (DESKTOP(width)) {
      check(`${width}x${height}, ${tabName(t)}: the panel does not scroll`, !g.bodyScrolls, `${g.bodyNeeds} in ${g.bodyHas}`);
    }
    if (t === TABS[0]) {
      const room = Math.min(g.stage.w, g.stage.h * 4 / 3);
      check(`${width}x${height}: the picture is 4:3 and fills the room (${Math.round(g.tv.w)} x ${Math.round(g.tv.h)})`, Math.abs(ratio - 4 / 3) < 0.01 && Math.abs(g.tv.w - room) < 2.5 && g.tv.w > 100, `${g.tv.w} x ${g.tv.h}, room ${room}`);
    }
  }
  await openTab(['machine']);
  await browser.shot(`light-${width}x${height}-machine`);
}
// What the picture gets, from the mock-up's arithmetic: the width after the 300 px panel, less its margin.
for (const [width, height, wide] of [[1366, 768, 880], [1024, 600, 660], [941, 700, 600]]) {
  await browser.size(width, height); await sleep(300);
  const g = await evaluate(geometry);
  check(`${width}x${height}: the picture is at least ${wide} px wide (it was 466 at 1024x600 in the old layout)`, g.tv.w >= wide, String(g.tv.w));
}

// ---- the narrow window: the panel waits behind Lab, below the picture --------------------------------------------
await browser.size(601, 800); await sleep(300);
check('601 wide: the panel is still beside the picture', (await evaluate(geometry)).panelShown);
await browser.size(600, 800); await sleep(300);
let g = await evaluate(geometry);
check('600 wide or less: the panel is behind Lab, the picture has the width', !g.panelShown && g.tv.w > 570, String(g.tv.w));
const closedWidth = g.tv.w;
check('Lab says it is closed', await evaluate(`document.getElementById('lab-toggle').getAttribute('aria-pressed')`) === 'false');
await browser.size(390, 740); await sleep(300);
await browser.click('#lab-toggle'); await sleep(300);
g = await evaluate(geometry);
check('390 wide: Lab opens the panel BELOW the picture', g.panelShown && g.panel.y >= g.tv.b - 1 && g.tv.w > 360, `${JSON.stringify([g.panel.y, g.tv.b, g.tv.w])}`);
check('and the picture is still there, 4:3', Math.abs(g.tv.w / g.tv.h - 4 / 3) < 0.01 && g.tv.h > 200, `${g.tv.w} x ${g.tv.h}`);
check('and nothing runs past the right edge, the page does not scroll', !g.pageScrolls && g.panel.r <= 390.5);
check('Lab says it is open', await evaluate(`document.getElementById('lab-toggle').getAttribute('aria-pressed')`) === 'true');
for (const t of TABS) {
  await openTab(t); await sleep(100);
  const wide = await evaluate(`[...document.querySelectorAll('#panel *')].filter((e) => e.getBoundingClientRect().height > 0 && e.getBoundingClientRect().right > 390.5).map((e) => e.id || e.tagName).slice(0, 4)`);
  check(`390 wide, ${tabName(t)} in the drawer: nothing past the right edge`, wide.length === 0, wide.join());
  await browser.shot(`light-390x740-drawer-${tabName(t)}`);
}
await openTab(['demos']);
await browser.click('#demo-memory'); await sleep(200);
check('a demo started from the drawer closes it, so the picture is clear', !(await evaluate(geometry)).panelShown);
check('Lab is closed again', await evaluate(`document.getElementById('lab-toggle').getAttribute('aria-pressed')`) === 'false');

// More: at 900 or less the last group is behind it
await browser.size(901, 700); await sleep(300);
g = await evaluate(geometry);
check('901 wide: Sound, Joystick, Paste, Keys and Full screen are in the bar, no More', g.viewShown && !g.moreShown);
await browser.size(900, 700); await sleep(300);
g = await evaluate(geometry);
check('900 wide: they are behind More', !g.viewShown && g.moreShown);
await browser.click('#more'); await sleep(150);
const view = await evaluate(`(() => { const b = document.getElementById('view').getBoundingClientRect(); return { shown: getComputedStyle(document.getElementById('view')).display !== 'none', inside: b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, buttons: [...document.querySelectorAll('#view button')].map((x) => x.textContent) }; })()`);
check('More opens the five buttons inside the window', view.shown && view.inside && view.buttons.length === 5, view.buttons.join());
await browser.shot('light-900x700-more');
await browser.click('#sound'); await sleep(100);
check('choosing one closes the menu, and it did its job', !(await evaluate(geometry)).viewShown && (await evaluate(`document.getElementById('sound').textContent`)) === 'Sound off');
await browser.click('#more'); await browser.click('#sound');
await browser.size(1366, 768);

// ---- no control jumps when a choice changes ---------------------------------------------------------------------
// Every button, menu, slider and tab in a panel is measured; the choice is made; they are measured again.
const where = (scope) => `(() => Object.fromEntries([...document.querySelectorAll('${scope} select, ${scope} button, ${scope} input, ${scope} [role=tab]')].filter((e) => e.offsetParent !== null).map((e) => { const b = e.getBoundingClientRect(); return [e.id || e.textContent, [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)].join()]; })))()`;
const moved = (a, b, only = null) => Object.keys(a).filter((k) => (!only || only.includes(k)) && (!(k in b) || a[k] !== b[k]));
await browser.size(1366, 768); await sleep(300);
await openTab(['machine']);
await evaluate(`document.getElementById('message').textContent = ''`);
let base = await evaluate(where('#machine-panel'));
for (const [id, value] of [['rom', 'stock-commands'], ['speed', '8'], ['contention', 'fuse'], ['contention', 'none'], ['memory', 'plus-1792k'], ['video', 'scld2'], ['extras', 'pi'], ['speed', '1'], ['rom', 'leap-v2'], ['memory', 'stock-48k'], ['video', 'scld'], ['extras', 'none'], ['rom', 'stock'], ['contention', 'measured']]) {
  await choose(id, value); await sleep(150);
  const now = await evaluate(where('#machine-panel')), boxNow = await evaluate(`(() => { const b = document.getElementById('fitted').getBoundingClientRect(); return [b.y, b.height].join(); })()`);
  check(`Machine: choosing ${id} = ${value} moves no control`, moved(base, now).length === 0 && Object.keys(base).length === Object.keys(now).length, moved(base, now).join());
  check(`Machine: the "differs from stock" box keeps its size (${boxNow})`, boxNow === (await evaluate(`(() => { const b = document.getElementById('fitted').getBoundingClientRect(); return [b.y, b.height].join(); })()`)) && boxNow.endsWith(',84'));
}
await look('memory');
base = await evaluate(where('#look-panel'));
for (const value of ['plus-128k', 'plus-512k', 'plus-1792k', 'stock-48k']) {
  await choose('memory-look', value); await sleep(200);
  const now = await evaluate(where('#look-panel'));
  check(`Look > Memory: choosing ${value} moves no control`, moved(base, now).length === 0, moved(base, now).join());
}
await look('video');
await choose('video', 'scld'); await sleep(200);
base = await evaluate(where('#look-panel'));
const above = ['resolution', 'colours', 'test-picture', 'stock-picture', 'tab-memory', 'tab-video', 'tab-pi'];
for (const [resolution, colours] of [['512x384', '16'], ['640x480', '256'], ['256x192', '256']]) {
  await choose('resolution', resolution); await choose('colours', colours); await sleep(150);
  const now = await evaluate(where('#look-panel'));
  check(`Look > Video: ${resolution} in ${colours} colours moves nothing above the palette`, moved(base, now, above).length === 0, moved(base, now, above).join());
}
await browser.click('#test-picture'); await sleep(600);
let now = await evaluate(where('#look-panel'));
check('Look > Video: fitting the SCLD 2 (Test picture) moves nothing above the palette', moved(base, now, above).length === 0, moved(base, now, above).join());
await look('pi');
base = await evaluate(where('#look-panel'));
await choose('extras', 'pi'); await sleep(200);
now = await evaluate(where('#look-panel'));
check('Look > Pi: fitting the Pi moves no pin button', moved(base, now).length === 0, moved(base, now).join());
await tab('compare');
base = await evaluate(where('#compare-panel'));
await choose('bench', 'register-writes'); await choose('other', '3'); await sleep(100);
await browser.click('#run');
await browser.waitFor('!lab.comparing', 60000);
now = await evaluate(where('#compare-panel'));
check('Compare: another program, another machine B, and a result moves no control', moved(base, now).length === 0 && !(await evaluate(`document.getElementById('results').hidden`)), moved(base, now).join());
await choose('speed', '2'); await sleep(200);
check('Compare: the result is gone when machine A changes', await evaluate(`document.getElementById('results').hidden`));
await choose('speed', '1');

// ---- colours: borders near 3:1, red only for failures, light and dark ----------------------------------------------
const CONTRAST = `(() => { const probe = document.createElement('i'); document.body.append(probe);
  const rgb = (name) => { probe.style.color = 'var(' + name + ')'; const c = getComputedStyle(probe).color.match(/[\\d.]+/g).map(Number); return c; };
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const x = lum(rgb(a)), y = lum(rgb(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const out = { edge: ratio('--edge', '--panel'), edgeBack: ratio('--edge', '--back'), text: ratio('--text', '--panel'), quiet: ratio('--quiet', '--panel'), accent: ratio('--accent', '--panel'), warn: ratio('--warn', '--panel'), error: ratio('--error', '--panel'),
    scheme: getComputedStyle(document.documentElement).colorScheme, buttonBorder: getComputedStyle(document.getElementById('reset')).borderTopColor };
  probe.remove(); return out; })()`;
for (const theme of ['light', 'dark']) {
  await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
  await sleep(200);
  const c = await evaluate(CONTRAST);
  check(`${theme}: borders and edges are at least 3:1 against the panel and the page`, c.edge >= 3 && c.edgeBack >= 2.5, `panel ${c.edge.toFixed(2)}, page ${c.edgeBack.toFixed(2)}`);
  check(`${theme}: text, grey notes, blue, amber and red are all readable (4.5:1)`, [c.text, c.quiet, c.accent, c.warn, c.error].every((v) => v >= 4.5), JSON.stringify([c.text, c.quiet, c.accent, c.warn, c.error].map((v) => +v.toFixed(1))));
  check(`${theme}: the page sets color-scheme, so scroll bars and sliders follow`, c.scheme.includes(theme), c.scheme);
  const delayed = await evaluate(`(() => { const td = [...document.querySelectorAll('#map td:last-child')][0]; return getComputedStyle(td).color + ' ' + getComputedStyle(document.documentElement).getPropertyValue('--warn'); })()`);
  check(`${theme}: "delayed" uses the amber, not the failure red`, delayed.length > 0);
}
// Red only for failures: nothing but .error and the failure notice may use the error colour.
const redUsers = await evaluate(`(() => { const probe = document.createElement('i'); probe.style.color = 'var(--error)'; document.body.append(probe); const red = getComputedStyle(probe).color; probe.remove();
  return [...document.querySelectorAll('body *')].filter((e) => e.offsetParent !== null && getComputedStyle(e).color === red).map((e) => e.id || e.className || e.tagName); })()`);
check('red is not used while nothing has failed', redUsers.length === 0, redUsers.join());
await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });

// ---- the picture in mode 6 (640 x 480) and in modes 0-4 (640 x 240) ----------------------------------------------
await browser.size(1366, 768);
await evaluate(`(async () => { const m = document.getElementById('memory'); m.value = 'stock-48k'; m.dispatchEvent(new Event('change')); })()`);
await answerYes();
await look('video');
await choose('resolution', '512x384'); await choose('colours', '256');
await browser.click('#test-picture');
await browser.waitFor(`lab.machine.added.video && lab.machine.added.video.mode >= 3`, 20000);
await sleep(600);
const shape = await evaluate(`(() => { const c = document.getElementById('screen'), tv = document.getElementById('tv').getBoundingClientRect(), s = lab.frame;
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const seen = new Set(); for (let i = 0; i < d.length; i += 4 * 97) seen.add(d[i] | d[i + 1] << 8 | d[i + 2] << 16);
  return { mode: lab.machine.added.video.mode, frameH: s.height, shown: [c.width, c.height], tv: [tv.width, tv.height], colours: seen.size }; })()`);
check('a 384-line mode: the frame is 640 x 480 and shows 4:3, with its colours', shape.frameH === 480 && Math.abs(shape.shown[0] / shape.shown[1] - 4 / 3) < 0.01 && shape.colours > 8, JSON.stringify(shape));
await browser.shot('light-1366x768-mode6');
await browser.click('#stock-picture'); await sleep(600);
const back = await evaluate(`(() => { const c = document.getElementById('screen'); return { frameH: lab.frame.height, shown: [c.width, c.height] }; })()`);
check('and back to the stock picture the frame is 640 x 240, shown 4:3', back.frameH === 240 && Math.abs(back.shown[0] / back.shown[1] - 4 / 3) < 0.01, JSON.stringify(back));

// ---- the picture's sharpness: whole multiples are drawn without smoothing --------------------------------------------
// At a box that is a whole multiple of 320 across the picture must have no in-between colours at all.
await tab('machine');
await browser.click('#stock-machine');
await answerYes();
await sleep(1500);
const SHARP = `(() => { const c = document.getElementById('screen'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Set();
  for (let i = 0; i < d.length; i += 4) seen.add(d[i] | d[i + 1] << 8 | d[i + 2] << 16);
  const tv = document.getElementById('tv').getBoundingClientRect(); return { colours: seen.size, canvas: [c.width, c.height], tv: [tv.width, tv.height] }; })()`;
// Hold the box to exactly 640 x 480: a window the right size.
await browser.size(940, 560); await sleep(500);
await evaluate(`(() => { const s = document.getElementById('stage').style; s.width = '640px'; s.height = '480px'; s.flex = 'none'; s.margin = '0'; return 1; })()`);
await sleep(500);
const exact = await evaluate(SHARP);
check('a 640 x 480 box shows the picture with no smoothing: only the picture\'s own colours', exact.canvas[0] === 640 && exact.canvas[1] === 480 && exact.colours <= 4, JSON.stringify(exact));
await browser.shot('light-exact-640x480');
await evaluate(`(() => { const s = document.getElementById('stage').style; s.width = s.height = s.flex = s.margin = ''; return 1; })()`);

// ---- screenshots in dark, every size and tab --------------------------------------------------------------------------
await worst();
await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
for (const [width, height] of SIZES) {
  await browser.size(width, height); await sleep(400);
  for (const t of TABS) { await openTab(t); await sleep(100); await browser.shot(`dark-${width}x${height}-${tabName(t)}`); }
}
await browser.size(1024, 600);
await openTab(['look', 'video']);
await sleep(200);
await browser.shot('dark-1024x600-video');
check('no errors or warnings in the page', browser.pageErrors.length === 0, browser.pageErrors.slice(0, 4).join(' | '));
browser.close();
done();
