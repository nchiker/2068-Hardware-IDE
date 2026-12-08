// The Media tab's Files part (docs/lab-ui-mockup.html, step E2): the files on c: with a Download and a Delete each, drop files
// on the list (or Add…) to import them, and the Media on/off control (off is like pulling the card: programs get error 1).
// The host (app/disk-host.js) holds the files; the 2068 reads and writes them too, so the list is looked at again every second
// while the tab is showing. Names the 2068 cannot use are converted, and the message line says so (decision 10).
"use strict";

import { convertName, freeName, ERROR } from '../core/storage-part.js';

const $ = (id) => document.getElementById(id);
const REFRESH_MS = 1000;
const size = (n) => n.toLocaleString('en-US');
const kb = (n) => (n / 1024).toFixed(n % 1024 === 0 ? 0 : 1);
const megabytes = (n) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : `${(n / 1024 ** 2).toFixed(1)} MB`);

export function createFilesPanel({ host, say, tapeLine, kept, persisted, setMediaOn, cap, limit, ramInfo = () => null }) {
  let drawn = '';
  const on = () => host.media;

  function row(file) {
    const line = document.createElement('div');
    line.className = 'file';
    line.setAttribute('role', 'listitem');
    const name = document.createElement('b');
    name.textContent = file.name;
    const bytes = document.createElement('i');
    bytes.textContent = file.unsaved ? 'not kept' : size(file.size);
    if (file.unsaved) { bytes.style.color = 'var(--error)'; bytes.title = 'The last save failed: this is what the page holds, the store has the older file.'; }
    const download = document.createElement('button'), remove = document.createElement('button');
    download.textContent = 'Download'; download.dataset.act = 'download';
    remove.textContent = 'Delete'; remove.dataset.act = 'delete';
    for (const b of [download, remove]) { b.dataset.name = file.name; b.disabled = !on(); b.title = `${b.textContent} ${file.name}`; }
    download.addEventListener('click', (e) => act(e, () => save(file.name)));
    remove.addEventListener('click', (e) => act(e, () => erase(file.name)));
    line.append(name, bytes, download, remove);
    return line;
  }
  const act = (e, work) => {
    if (e.detail > 0) e.currentTarget.blur();                      // a click hands the keyboard back to the 2068
    work().catch((error) => say(`${error.message}`, true));
  };

  async function save(name) {
    const bytes = await host.fileBytes(name);
    if (bytes === null) { await refresh(true); throw new Error(`${name} is not there any more.`); }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    say(`Downloaded ${name}.`);
  }
  async function erase(name) {
    try {
      await host.deleteFile(name);
      say(`Deleted ${name}.`);
    } catch (error) {
      throw new Error(error.code === ERROR.state ? `${name} is open on the 2068: not deleted.` : `Could not delete ${name}: ${error.message}`);
    }
    await refresh(true);
  }

  // One file in: the name made 8.3, said so, kept. A name that is already there is never replaced: the next free one is used
  // (VERYLON1.TAP, as FAT short names do) and said.
  async function importOne(file) {
    const converted = convertName(file.name);
    if (converted === null) return say(`Not added: ${file.name} has no name a 2068 can use.`, true);
    const taken = new Set((await host.files()).map((f) => f.name)), name = freeName(converted.name, taken);
    if (name === null) return say(`Not added: ${file.name}: too many files with that name.`, true);
    try {
      await host.importFile(name, new Uint8Array(await file.arrayBuffer()));
    } catch (error) {
      const why = error.big ? `it is over ${limit}, the most a file can be.` : error.code === ERROR.full ? (kept === 'pi' ? "the Pi's folder is full." : `c: is full (${cap}).`)
        : error.code === ERROR.state ? `${name} is open on the 2068.` : error.message;
      return say(`Not added: ${file.name}: ${why}`, true);
    }
    if (name !== converted.name) say(`Added as ${name}: ${converted.name} was already there (${file.name}). Nothing was replaced.`);
    else say(converted.changed ? `Added as ${name}: the 2068 only has 8.3 names (${file.name} became ${name}).` : `Added ${name}.`);
  }
  // One import at a time, so two drops never choose the same free name.
  let queue = Promise.resolve();
  const importAll = (list) => (queue = queue.then(async () => {
    for (const file of list) await importOne(file);
    await refresh(true);
  }));

  async function refresh(force = false) {
    const files = await host.files().catch((error) => { console.warn('files', error); return null; });
    const free = files === null ? null : await host.free().catch(() => null);
    const ram = ramInfo();
    const state = JSON.stringify([files, free, on(), tapeLine(), ram]);
    if (!force && state === drawn) return;
    drawn = state;
    $('tape-line').textContent = tapeLine();
    // m:, the RAM disk (E6): one short line. It lives in the machine's storage part, is empty at power-off and is not kept.
    $('ram-line').textContent = ram ? `m: ${kb(ram.size)} KB, ${kb(ram.used)} KB used. Not kept.` : 'm: not made. FORMAT "m:";64 makes it.';
    const box = $('files');
    box.classList.toggle('off', !on());
    if (files === null) {
      const problem = document.createElement('p');
      problem.className = 'empty';
      problem.textContent = 'The files cannot be read just now.';
      box.replaceChildren(problem);
    } else if (files.length === 0) {
      const none = document.createElement('p');
      none.className = 'empty';
      none.textContent = 'No files yet.';
      box.replaceChildren(none);
    } else box.replaceChildren(...files.map(row));
    $('files-free').textContent = !on() ? 'Media is off: programs see no card (error 1).'
      : kept === 'lost' ? 'Not kept: no files folder on the Pi, so they go at power-off. See Files on the Pi.'
      : kept === 'second' ? 'Second machine: these files go when its window closes.'
        : free === null ? ''
          : `Free ${megabytes(free)}${kept === 'pi' ? " on the Pi's folder." : `. ${kept === 'browser' ? 'Kept by this browser' : 'Not kept: this browser cannot store files, they go when the page closes'}.${kept === 'browser' && !persisted ? ' It may clear them if the disk fills.' : ''}`}`;
  }

  function showMedia() {
    const state = on();
    $('media-on').setAttribute('aria-pressed', String(state));
    $('media-on').textContent = state ? 'Media on' : 'Media off';
    $('add-files').disabled = !state;
  }
  $('media-on').addEventListener('click', (e) => {
    if (e.detail > 0) e.currentTarget.blur();
    const state = !on();
    setMediaOn(state);
    showMedia();
    refresh(true);
    say(state ? 'Media on.' : 'Media off: the 2068 sees no card.');
  });
  $('add-files').addEventListener('click', (e) => { if (e.detail > 0) e.currentTarget.blur(); $('files-input').click(); });
  $('files-input').addEventListener('change', async () => { const list = [...$('files-input').files]; $('files-input').value = ''; await importAll(list); });
  const box = $('files');
  box.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); if (on()) box.classList.add('over'); });
  box.addEventListener('dragleave', () => box.classList.remove('over'));
  box.addEventListener('drop', async (e) => {
    e.preventDefault(); e.stopPropagation();                       // the page's own drop would load these as a tape or a ROM
    box.classList.remove('over');
    if (!on()) return say('Media is off: switch it on to add files.', true);
    await importAll([...e.dataTransfer.files]);
  });

  showMedia();
  const timer = setInterval(() => { if (!$('media-panel').hidden && !document.hidden) refresh(); }, REFRESH_MS);
  refresh(true);
  return { refresh, importAll, showMedia, stop: () => clearInterval(timer) };
}
