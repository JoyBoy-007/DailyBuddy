// Shared by the page and service worker. Each slot has one latest intention.
// A reply to an older request must never remove a newer local edit.
self.MealQueue = (() => {
  let database;
  function open() {
    if (!database) database = new Promise((resolve, reject) => {
      const request = indexedDB.open("dailybuddy-meals", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("pending", { keyPath: "key" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return database;
  }

  async function transaction(mode, work) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("pending", mode);
      const request = work(tx.objectStore("pending"));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  }

  const all = () => transaction("readonly", store => store.getAll());
  const list = async owner => (await all()).filter(item => item.owner === owner);
  const put = item => transaction("readwrite", store => store.put({
    ...item, key: [item.owner, item.date, item.meal], id: crypto.randomUUID(),
  }));

  function settle(item, conflict) {
    return transaction("readwrite", store => {
      const read = store.get(item.key);
      read.onsuccess = () => {
        if (read.result?.id !== item.id) return;
        if (conflict) store.put({ ...item, conflict });
        else store.delete(item.key);
      };
      return read;
    });
  }

  async function send(owner) {
    const entries = (await all()).filter(item => !item.conflict && (!owner || item.owner === owner));
    if (!entries.length) return;
    const url = "/attendance/sync/";
    const session = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout?.(30000) });
    if (session.status === 401) return "login";
    if (!session.ok) throw new Error("Session unavailable");
    const auth = await session.json();
    if (owner && auth.owner !== owner) return "login";
    for (const item of entries) {
      if (item.owner !== auth.owner) continue;
      const { date, meal, status, base } = item;
      const response = await fetch(url, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout?.(30000), headers: { "X-CSRFToken": auth.csrf },
        body: new URLSearchParams({ owner: item.owner, date, meal, status, base }),
      });
      if (response.status === 401 || response.status === 403) return "login";
      if (response.status === 400) await settle(item, { invalid: true });
      else if (response.status === 409) await settle(item, await response.json());
      else if (response.ok && (await response.json()).status === status) await settle(item);
      else throw new Error("Sync unavailable");
    }
  }

  function flush(owner) {
    return navigator.locks ? navigator.locks.request("dailybuddy-sync", () => send(owner)) : send(owner);
  }

  return { list, put, settle, flush };
})();
