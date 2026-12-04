// What the app remembers between visits (IndexedDB): loaded files and settings. If storage is not
// available the app still runs; it just forgets.
"use strict";

const NAME = 'ts2068-hardware-lab', STORE = 'keep';

export async function openStore(factory = globalThis.indexedDB) {
  const done = (request) => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  let db = null;
  try {
    const opening = factory.open(NAME, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
    db = await done(opening);
  } catch (error) {
    console.warn('storage is not available', error);
  }
  const store = (mode) => db.transaction(STORE, mode).objectStore(STORE);
  return {
    available: db !== null,
    get: async (key) => (db ? done(store('readonly').get(key)) : undefined),
    set: async (key, value) => { if (db) await done(store('readwrite').put(value, key)); },
    remove: async (key) => { if (db) await done(store('readwrite').delete(key)); },
    // Every key that starts with `prefix` (the files are one key each: `file:NAME`), with its value.
    entries: async (prefix) => {
      if (!db) return [];
      const range = IDBKeyRange.bound(prefix, prefix + '\uffff');
      const [keys, values] = await Promise.all([done(store('readonly').getAllKeys(range)), done(store('readonly').getAll(range))]);
      return keys.map((key, i) => [key, values[i]]);
    },
    // Ask the browser not to throw the data away when space runs short. It may say no (and says so quietly).
    async persist() { try { return (await navigator.storage?.persist?.()) === true; } catch { return false; } },
  };
}
