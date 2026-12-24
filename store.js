/* Everything is kept in this browser's IndexedDB. Nothing is sent anywhere. */
(function (root) {
  'use strict';
  const STORES = ['customers', 'loans', 'payments', 'files', 'meta'];
  let db;

  const wrap = req => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });
  const done = tx => new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => no(tx.error); });

  async function open() {
    const req = indexedDB.open('khata', 1);
    req.onupgradeneeded = () => STORES.forEach(s => req.result.createObjectStore(s, { keyPath: 'id' }));
    db = await wrap(req);
  }
  const all = store => wrap(db.transaction(store).objectStore(store).getAll());

  /* ops: [[store, 'put', record] | [store, 'delete', id] | [store, 'clear']], applied all or nothing */
  async function write(ops) {
    const tx = db.transaction(STORES, 'readwrite');
    const finished = done(tx);
    for (const [store, action, value] of ops) tx.objectStore(store)[action](value);
    await finished;
  }

  root.Store = { STORES, open, all, write };
})(this);
