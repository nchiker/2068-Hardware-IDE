// The lab's System tab (step T1, docs/STEP_T_PLAN.md): the Network screen of the Pi card. It talks to the bridge's /pi/admin,
// which talks to the root helper; the tab is shown only when the helper answers (a PC, or the developer card, has none).
// A Wi-Fi name is read and joined by its bytes (hex) and shown as text, never as HTML. The password is typed into one box,
// sent once and wiped from the page. Nothing here has run on a Pi 400.
"use strict";

const HEADERS = { 'Content-Type': 'application/json', 'X-TS2068': '1' };
const POLL_MS = 5000;                  // only while the System tab is on the screen
const HEALTHY_MS = 8000;
const JOIN_POLL_MS = 3000, JOIN_POLLS = 40;      // a join may take longer than the bridge waits: the page asks how it went
const WORDS = {
  country: 'Choose your country first.',
  off: 'Turn the network on first.',
  'bad-password': 'The password must be 8 to 63 characters, or 64 hex digits.',
  'bad-name': 'That name cannot be used.',
  'not-seen': 'That network is not in range now. Press Rescan.',
  'scan-failed': 'Could not scan. Press Rescan.',
  'no-helper': 'The system does not answer.',
  'bad-country': 'That country is not in the list.',
  failed: 'That did not work.',
};
// The Update screen's words: what went wrong, plainly. The helper's codes are the keys.
const UPDATE_WORDS = {
  off: 'Turn the network on first (Network).',
  network: 'Could not reach the update server. Check the network and try again.',
  clock: 'The clock is not set yet. Wait a minute and press Check again.',
  'no-update': 'No update has been published yet.',
  'bad-signature': 'This update is not signed by us. It was not used.',
  'bad-update': 'The update did not check out. Nothing was changed.',
  'bad-archive': 'The update file is damaged. Nothing was changed.',
  'too-big': 'The update is too big. Nothing was changed.',
  'needs-card': 'Needs a new card: write the new image.',
  'not-newer': 'You have this version or a newer one.',
  'not-kept': 'This card has no place to keep an update.',
  'bad-partition': 'The settings part of the card cannot be used.',
  'no-space': 'There is no room on the card for it.',
  busy: 'Busy: try again in a moment.',
  cancelled: 'Cancelled.',
  'check-first': 'Press Check first.',
  failed: 'That did not work. Nothing was changed.',
};
const UPDATE_POLL_MS = 700;

// The line under the switch, from the helper's status answer.
export function statusLine(s) {
  if (!s.on) return s.country ? 'Off.' : 'Off. Choose your country, then turn it on.';
  if (!s.country) return 'On. Choose your country first.';
  let line;
  switch (s.state) {
    case 'connected': line = `Connected${s.kind === 'cable' ? ' by cable' : s.name ? ` to ${s.name}` : ''}${s.address ? `, ${s.address}` : ''}.`; break;
    case 'no-internet': line = `Connected${s.name ? ` to ${s.name}` : ''}, but the internet cannot be reached.`; break;
    case 'wrong-password': line = `Wrong password${s.saved_name ? ` for ${s.saved_name}` : ''}.`; break;
    case 'failed': line = 'Could not join that network.'; break;
    case 'joining': line = 'Joining…'; break;
    default: line = s.saved ? `Not connected${s.saved_name ? ` to ${s.saved_name}` : ''}.` : 'On, not connected. Choose a network.';
  }
  if (s.state === 'connected' && s.clock === false) line += ' The clock is not set yet: secure sites may fail for a minute.';
  return line;
}

// The version line of the Update screen, from the helper's `app` answer.
export function versionLine(app) {
  if (!app) return '';
  const text = app.factory ? `Factory version${app.version ? ` (${app.version})` : ''}.` : `Update ${app.number}${app.version ? ` (${app.version})` : ''}${app.trial ? ', on trial' : ''}.`;
  return app.failed ? `${text} Update ${app.failed} did not start, so the factory version came back.` : text;
}

export function createSystem({ $, say, onPrograms }) {
  let gen = 0, known = false, status = null, chosen = null, busy = false, scanning = false, networks = [];

  async function post(verb, body = {}) {
    try {
      const response = await fetch(new URL(`../pi/admin/${verb}`, import.meta.url), { method: 'POST', headers: HEADERS, body: JSON.stringify(body) });
      return response.status === 503 ? { ok: false, error: 'no-helper' } : await response.json();
    } catch { return { ok: false, error: 'no-helper' }; }
  }
  const problem = (answer) => WORDS[answer.error] ?? 'That did not work.';
  const text = (id, value) => { $(id).textContent = value; };

  function drawList() {
    const list = $('net-list');
    list.replaceChildren();
    for (const n of networks) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'net-row';
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(chosen?.ssid === n.ssid));
      const name = document.createElement('span');
      name.textContent = n.name || '(no name)';                       // text, never HTML
      const bars = document.createElement('span');
      bars.className = 'net-signal';
      bars.textContent = `${n.lock ? 'lock ' : 'open '}${n.signal}%`;
      row.append(name, bars);
      row.addEventListener('click', () => { chosen = n; $('net-password').value = ''; drawList(); drawJoin(); if (n.lock) $('net-password').focus(); else $('net-join-button').focus(); });
      list.append(row);
    }
    $('net-empty').hidden = networks.length > 0;
  }
  function drawJoin() {
    $('net-join').hidden = chosen === null;
    $('net-password-row').hidden = chosen === null || !chosen.lock;
    if (chosen) text('net-chosen', chosen.name || '(no name)');
  }
  function draw() {
    if (!status) return;
    const on = status.on === true;
    $('net-on').setAttribute('aria-pressed', String(on));
    $('net-off').setAttribute('aria-pressed', String(!on));
    $('net-country').value = status.country ?? '';
    text('net-status', statusLine(status));
    $('net-wifi').hidden = !on || !status.country;
    $('net-forget').hidden = status.saved !== true;
    $('net-forget').textContent = status.saved_name ? `Forget ${status.saved_name}` : 'Forget';
    $('net-programs').checked = status.programs !== false;
    $('net-programs').disabled = busy;
    $('net-kept').hidden = status.kept !== false;
    for (const id of ['net-on', 'net-off', 'net-country', 'net-rescan', 'net-join-button', 'net-forget']) $(id).disabled = busy;
    if (typeof status.programs_on === 'boolean') onPrograms(status.programs_on);
  }
  function take(answer) {
    if (answer.ok === false) { say(problem(answer), true); return false; }
    status = { ...status, ...answer };
    draw();
    return true;
  }
  async function guard(action) {
    if (busy) return;
    gen++;
    busy = true; draw();
    try { await action(); } finally { busy = false; draw(); }
  }

  async function rescan() {
    if (!status?.on || !status.country || scanning) return;
    scanning = true;
    text('net-wifi-line', 'Looking for networks…');
    const answer = await post('scan');
    scanning = false;
    text('net-wifi-line', '');
    if (answer.ok === false) { say(problem(answer), true); return; }
    networks = answer.networks;
    if (chosen && !networks.some((n) => n.ssid === chosen.ssid)) chosen = null;
    drawList(); drawJoin();
  }
  async function setNetwork(state, country) {
    let ok = false;
    await guard(async () => {
      const body = { state };
      if (country) body.country = country;
      ok = take(await post('net', body));
    });
    if (ok && state === 'on') await rescan();
  }

  const onScreen = () => !$('system-panel').hidden && $('system-panel').offsetParent !== null && !document.hidden;
  async function refresh(force = false) {
    if (!known || busy || (!force && !onScreen())) return;
    const was = gen;
    const answer = await post('status');
    if (answer.ok !== false && !busy && was === gen) { status = answer; draw(); if (!updating) { app = answer.update?.app ?? app; if (shownScreen === 'update') drawUpdate(); } }     // not an answer older than what the person did since
  }

  async function start() {
    const hello = await post('hello');
    if (hello.ok !== true) return false;
    known = true;
    const select = $('net-country');
    select.replaceChildren(new Option('Choose…', ''));
    for (const [code, name] of hello.countries) select.append(new Option(name, code));          // text, never HTML
    text('net-readonly', hello.readonly ? 'The system is read-only: yes.' : 'The system is read-only: no.');
    $('tab-system').hidden = false;
    document.body.classList.add('has-system');
    status = await post('status');
    app = status.update?.app ?? hello.app ?? null;
    draw();
    setTimeout(() => post('healthy'), HEALTHY_MS);        // an updated lab says it works; the helper then keeps it (docs/STEP_T_PLAN.md)
    return true;
  }


  // ---- the Update screen -----------------------------------------------------------------------------------------------
  let app = null, available = null, updating = false, shownScreen = 'network';
  const upWords = (code) => UPDATE_WORDS[code] ?? UPDATE_WORDS.failed;
  function screen(which) {
    shownScreen = which;
    $('sys-network').hidden = which !== 'network';
    $('sys-updates').hidden = which !== 'update';
    $('sys-net').setAttribute('aria-pressed', String(which === 'network'));
    $('sys-update').setAttribute('aria-pressed', String(which === 'update'));
    if (which === 'update') drawUpdate();
  }
  function drawUpdate(line = null, bad = false) {
    text('up-version', versionLine(app));
    $('up-factory').hidden = !app || app.factory || updating;
    $('up-check').disabled = updating;
    $('up-install').hidden = !available || !available.newer || available.needs_card || updating;
    if (available) $('up-install').textContent = `Install ${available.number}`;
    $('up-notes').hidden = !available || !available.notes;
    text('up-notes', available?.notes ?? '');                                      // text, never HTML
    if (line !== null) { text('up-line', line); $('up-line').classList.toggle('warn', bad); }
  }
  function takeUpdate(update) {
    if (!update) return;
    app = update.app ?? app;
    available = update.available ?? null;
  }
  async function check() {
    updating = true; drawUpdate('Checking…');
    const answer = await post('check');
    updating = false;
    if (answer.ok === false) { available = null; drawUpdate(upWords(answer.error), true); return; }
    takeUpdate(answer.update);
    if (!available) drawUpdate('Nothing found.');
    else if (available.needs_card) drawUpdate('Needs a new card: write the new image.', true);
    else if (!available.newer) drawUpdate('You have the newest version.');
    else drawUpdate(`Update ${available.number} is ready (${Math.max(1, Math.round(available.size / 1024))} KB).`);
  }
  async function install() {
    if (!available) return;
    const number = available.number;
    updating = true; drawUpdate('Starting…');
    const started = await post('install', { number });
    if (started.ok === false) { updating = false; drawUpdate(upWords(started.error), true); return; }
    $('up-progress').hidden = false;
    for (;;) {
      const now = await post('status');
      if (now.ok === false) { if (now.error === 'no-helper') { drawUpdate('Installed? The system is restarting the lab…'); break; } continue; }
      const u = now.update;
      takeUpdate(u);
      if (u.state === 'error') { updating = false; $('up-progress').hidden = true; drawUpdate(upWords(u.error), true); return; }
      if (u.state === 'done') { updating = false; $('up-progress').hidden = true; drawUpdate(`Update ${number} is installed. The lab restarts now, and the new version is tried for a minute.`); return; }
      $('up-progress').value = u.total ? Math.round(100 * u.done / u.total) : 0;
      drawUpdate(u.state === 'installing' ? 'Installing…' : `Downloading… ${u.total ? Math.round(100 * u.done / u.total) : 0}%`);
      await new Promise((resolve) => setTimeout(resolve, UPDATE_POLL_MS));
    }
    updating = false; $('up-progress').hidden = true;
  }
  async function factory() {
    updating = true; drawUpdate('Going back…');
    const answer = await post('factory');
    updating = false;
    if (answer.ok === false) { drawUpdate(upWords(answer.error), true); return; }
    takeUpdate({ app: answer.app });
    available = null;
    drawUpdate('The factory version is back. The lab restarts now.');
  }
  $('sys-net').addEventListener('click', () => screen('network'));
  $('sys-update').addEventListener('click', () => screen('update'));
  $('up-check').addEventListener('click', check);
  $('up-install').addEventListener('click', install);
  $('up-factory').addEventListener('click', factory);

  $('net-on').addEventListener('click', () => {
    const country = $('net-country').value;
    if (!country && !status?.country) { say('Choose your country first.', true); $('net-country').focus(); return; }
    setNetwork('on', status?.country ? undefined : country);
  });
  // The page lets go of w: and n: before the bridge does, so no request meets a closed port.
  $('net-off').addEventListener('click', () => { gen++; onPrograms(false); setNetwork('off'); });
  $('net-country').addEventListener('change', (e) => { if (e.target.value) setNetwork(status?.on ? 'on' : 'off', e.target.value); });
  $('net-rescan').addEventListener('click', () => rescan());
  $('net-show').addEventListener('click', () => {
    const box = $('net-password'), show = box.type === 'password';
    box.type = show ? 'text' : 'password';
    $('net-show').textContent = show ? 'Hide' : 'Show';
  });
  const join = () => guard(async () => {
    if (!chosen) return;
    const password = $('net-password').value;
    if (chosen.lock && !(password.length >= 8 && password.length <= 63 && /^[ -~]+$/.test(password)) && !/^[0-9A-Fa-f]{64}$/.test(password)) { say(WORDS['bad-password'], true); return; }
    text('net-status', `Joining ${chosen.name}…`);
    let answer = await post('join', chosen.lock ? { ssid: chosen.ssid, password } : { ssid: chosen.ssid });
    $('net-password').value = '';                                       // the page keeps nothing of it
    // No answer yet (the join takes longer than the bridge waits): the helper goes on, and `status` says "joining" until it is over.
    for (let n = 0; answer.error === 'no-helper' && n < JOIN_POLLS; n++) {
      text('net-status', `Still joining ${chosen.name}…`);
      await new Promise((resolve) => setTimeout(resolve, JOIN_POLL_MS));
      const now = await post('status');
      if (now.ok === true && now.state !== 'joining') answer = now;
    }
    if (!take(answer)) return;
    if (answer.state === 'connected' || answer.state === 'no-internet') { chosen = null; drawJoin(); drawList(); say(`Connected to ${answer.name ?? 'the network'}.`); }
    else say(answer.state === 'wrong-password' ? 'Wrong password.' : 'Could not join that network.', true);
  });
  $('net-join-button').addEventListener('click', join);
  $('net-password').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); join(); } });
  $('net-forget').addEventListener('click', () => guard(async () => {
    if (take(await post('forget'))) { chosen = null; drawJoin(); say('Forgotten.'); }
  }));
  $('net-programs').addEventListener('change', async (e) => {
    const on = e.target.checked;
    gen++;
    if (!on) onPrograms(false);
    const answer = await post('programs', { on });
    if (answer.ok !== true) { say('Could not change that.', true); e.target.checked = !on; return; }
    status = { ...status, programs: answer.programs, programs_on: answer.programs_on };
    onPrograms(answer.programs_on);
    say(on ? '2068 programs may use the network (w: and n:) while it is on.' : '2068 programs may not use the network.');
  });

  setInterval(() => refresh(), POLL_MS);
  return { start, refresh: () => refresh(true), get known() { return known; } };
}
