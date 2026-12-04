// The storage part's host in the page (docs/STORAGE.md, step E2). The files live in a memory disk (core/storage-part.js);
// what makes them last is a "backing": the browser's IndexedDB (one key per file, `file:NAME`) or the Pi bridge's folder.
// A file is kept at CLOSE, at the program's FLUSH and at ERASE; a full buffer going out does not keep it (a mode 6 picture
// would be kept 768 times). Keeping takes time, so these calls answer PENDING until it is done, and the part asks again
// (at the next register access and once a frame). abort() and reset() drop what is waiting: nothing finishes later.
//
// A backing is { read?(name) -> bytes | null, write(name, bytes), remove(name) -> was it there, list?() -> { entries, free }, load?() -> [[name, bytes]] }.
// With `read` the host fetches a file when it is opened (the Pi's folder may change under it); without, `load` gave it all at the start.
// No DOM here; the page and the Node tests give it the backing.
"use strict";

import { createMemoryDisk, storageName, ERROR, PENDING } from '../core/storage-part.js';

export const CAP_BYTES = 64 * 1024 * 1024;          // what the browser keeps: one machine's card (decision 1 of E2: 64 MB)

// A backing's promise that rejects with { code } says which error the 2068 sees (full = 4); anything else is a failure (6).
const fail = (e) => ({ error: typeof e?.code === 'number' ? e.code : ERROR.failed });

export async function createDiskHost(backing, { capacity = CAP_BYTES } = {}) {
  const inner = createMemoryDisk({}, { capacity });
  for (const [name, bytes] of (await backing.load?.()) ?? []) inner.put(name, bytes);
  const opened = new Map();                          // the inner file -> { name, dirty }
  let inflight = null;                               // the one thing being waited for: { key, done, result }

  // Start `start(live)` the first time a call with this key comes; PENDING until it is over; then its result, once.
  // `live()` is false once abort() or reset() has dropped the call: what it was going to do inside the host must not happen
  // (a request already on its way cannot be recalled; the file is whole on the other side either way).
  function once(key, start) {
    if (inflight && inflight.key === key) {
      if (!inflight.done) return PENDING;
      const { result } = inflight;
      inflight = null;
      return result;
    }
    const mine = inflight = { key, done: false, result: undefined };
    start(() => inflight === mine).then((result) => result, fail).then((result) => { if (inflight === mine) { mine.done = true; mine.result = result; } });
    return PENDING;
  }
  const names = () => new Set([...opened.values()].map((o) => o.name));
  const media = () => inner.status().media;
  const bytesOf = (name) => inner.get(name)?.slice();

  // Keep a file now (a copy: the part goes on writing).
  async function keep(file) {
    const entry = opened.get(file);
    if (!entry?.dirty) return true;
    await backing.write(entry.name, bytesOf(entry.name));
    entry.dirty = false;
    return true;
  }
  // With a backing that fetches, a closed file need not stay in memory.
  const forget = (name) => { if (backing.read && !names().has(name)) inner.erase(name); };

  // What the folder or store holds: [{ name, size }], and the free space when the backing knows.
  async function list() {
    let entries, free = null;
    if (backing.list) {
      ({ entries, free } = await backing.list());
      const open = new Map(entries.map((e) => [e.name, e]));
      for (const o of opened.values()) if (inner.get(o.name)) open.set(o.name, { name: o.name, size: inner.get(o.name).length });   // being written: not in the folder yet
      entries = [...open.values()];
    } else entries = inner.names().map((name) => ({ name, size: inner.get(name).length }));
    return { entries: entries.filter((e) => storageName(e.name) === e.name).sort((a, b) => (a.name < b.name ? -1 : 1)), free };
  }

  const host = {
    backing, inner,
    status: () => inner.status(),
    setMedia: (on) => inner.setMedia(on), setReadOnly: (on) => inner.setReadOnly(on),
    get media() { return inner.media; },
    get openFiles() { return opened.size; },
    reset() { inflight = null; opened.clear(); inner.reset(); },
    abort() { inflight = null; },

    open(name, mode) {
      if (!media()) return { error: ERROR.noMedia };
      const take = (fresh = mode === 'write') => {         // a file made or emptied is kept at CLOSE even if nothing was written to it
        const r = inner.open(name, mode);
        if (r.error) return r;
        opened.set(r.file, { name, dirty: fresh });
        return r;
      };
      if (!backing.read || mode === 'write' || names().has(name)) return take();
      return once(`open:${name}:${mode}`, async (live) => {                   // fetch what is in the folder now
        const bytes = await backing.read(name);
        if (!live()) return { error: ERROR.aborted };
        if (bytes === null) { if (mode === 'read') return { error: ERROR.notFound }; } else inner.put(name, bytes);
        return take(bytes === null);
      });
    },
    read: (file, n) => inner.read(file, n),
    write(file, bytes) {
      const r = inner.write(file, bytes);
      if (r === true) opened.get(file).dirty = true;
      return r;
    },
    flush(file) {
      if (!media()) return { error: ERROR.noMedia };
      const key = `flush:${opened.get(file)?.name}`;
      if (!opened.get(file)?.dirty && inflight?.key !== key) return true;
      return once(key, () => keep(file));
    },
    close(file) {
      const entry = opened.get(file);
      if (!entry) return true;
      const key = `close:${entry.name}`;
      const result = entry.dirty || inflight?.key === key ? once(key, () => keep(file)) : true;      // (keeping clears `dirty` before the answer is taken)
      if (result === PENDING) return PENDING;
      opened.delete(file);                                                // closed, kept or not (a failure says the data is lost)
      inner.close(file);
      forget(entry.name);
      return result;
    },
    erase(name) {
      if (!media()) return { error: ERROR.noMedia };
      if (inner.status().readOnly) return { error: ERROR.readOnly };
      return once(`erase:${name}`, async () => {
        const had = await backing.remove(name);
        inner.erase(name);
        return had ? true : { error: ERROR.notFound };
      });
    },
    dir(from, n) {
      if (!media()) return { error: ERROR.noMedia };
      return once('dir', async () => {
        const { entries } = await list();
        return { entries: entries.slice(from, from + n), more: from + n < entries.length };
      });
    },
    info() {
      if (!media()) return { error: ERROR.noMedia };
      if (!backing.list) return inner.info();
      return once('info', async () => ({ free: (await list()).free ?? 0 }));
    },

    // ---- for the Files panel (the page, not the 2068) ----------------------------------------------------------
    async files() { return (await list()).entries; },
    async free() { const { entries, free } = await list(); return free ?? Math.max(0, capacity - entries.reduce((t, e) => t + e.size, 0)); },
    async fileBytes(name) { return backing.read ? backing.read(name) : bytesOf(name) ?? null; },
    async importFile(name, bytes) {
      if (names().has(name)) throw Object.assign(new Error('in use'), { code: ERROR.state });
      const had = inner.get(name)?.length ?? 0, used = (await list()).entries.reduce((t, e) => t + e.size, 0);
      if (!backing.list && used - had + bytes.length > capacity) throw Object.assign(new Error('full'), { code: ERROR.full });
      await backing.write(name, bytes);
      if (!backing.read) inner.put(name, bytes);
    },
    async deleteFile(name) {
      if (names().has(name)) throw Object.assign(new Error('in use'), { code: ERROR.state });
      const had = await backing.remove(name);
      inner.erase(name);
      return had;
    },
  };
  return host;
}

// ---- backings --------------------------------------------------------------------------------------------------------

// The browser's own store: one IndexedDB key per file. `store` is app/store.js.
export async function indexedBacking(store) {
  const key = (name) => `file:${name}`;
  return {
    kind: 'browser',
    load: async () => (await store.entries('file:')).map(([k, bytes]) => [k.slice(5), bytes]),
    write: (name, bytes) => store.set(key(name), bytes),
    remove: async (name) => { const had = (await store.get(key(name))) !== undefined; await store.remove(key(name)); return had; },
  };
}

// The Pi bridge's folder (tools/pi-bridge.py): `base` ends in /pi/ ; `fetcher` is fetch (the Node tests pass their own).
export function bridgeBacking(base, { fetcher = globalThis.fetch } = {}) {
  const headers = { 'X-TS2068': '1' };
  const url = (name) => `${base}file/${encodeURIComponent(name)}`;
  const problem = async (response) => {
    const text = await response.text().catch(() => '');
    let said = text;
    try { said = JSON.parse(text).error ?? text; } catch { /* plain text */ }
    return Object.assign(new Error(`the bridge said ${response.status}: ${said}`), { code: response.status === 413 || response.status === 507 ? ERROR.full : ERROR.failed });
  };
  return {
    kind: 'pi',
    async list() {
      const response = await fetcher(`${base}files`, { headers, cache: 'no-store' });
      if (!response.ok) throw await problem(response);
      const { files, free } = await response.json();
      return { entries: files, free };
    },
    async read(name) {
      const response = await fetcher(url(name), { headers, cache: 'no-store' });
      if (response.status === 404) return null;
      if (!response.ok) throw await problem(response);
      return new Uint8Array(await response.arrayBuffer());
    },
    async write(name, bytes) {
      const response = await fetcher(url(name), { method: 'PUT', headers: { ...headers, 'Content-Type': 'application/octet-stream' }, body: bytes });
      if (!response.ok) throw await problem(response);
    },
    async remove(name) {
      const response = await fetcher(url(name), { method: 'DELETE', headers });
      if (response.status === 404) return false;
      if (!response.ok) throw await problem(response);
      return true;
    },
  };
}
