// Shared by the page and service worker. Each slot has one latest intention.
// A reply to an older request must never remove a newer local edit.
self.MealQueue = (() => {
  const databases = {};
  function open(name) {
    if (!databases[name]) databases[name] = new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore("pending", { keyPath: "key" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return databases[name];
  }

  async function transaction(mode, work, entries = false) {
    const db = await open(entries ? "dailybuddy-entries" : "dailybuddy-meals");
    return new Promise((resolve, reject) => {
      const tx = db.transaction("pending", mode);
      const request = work(tx.objectStore("pending"));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  }

  const all = async () => {
    const read = entries => transaction("readonly", store => store.getAll(), entries);
    const [attendance, logs] = await Promise.all([read(false), read(true)]);
    return attendance.concat(logs.sort((a, b) => a.created - b.created));
  };
  function append(owner, fields, summary) {
    const id = crypto.randomUUID();
    return transaction("readwrite", store => store.add({
      owner, fields, summary, id, date: new URLSearchParams(fields).get("date"),
      key: [owner, id], created: Date.now(),
    }), true);
  }
  const list = async owner => (await all()).filter(item => item.owner === owner);
  const put = item => transaction("readwrite", store => store.put({
    ...item, key: [item.owner, item.date, item.meal], id: crypto.randomUUID(),
  }));

  function settle(item, conflict, replacement) {
    return transaction("readwrite", store => {
      const read = store.get(item.key);
      read.onsuccess = () => {
        if (read.result?.id !== item.id) return;
        if (replacement) store.put({ ...item, ...replacement, conflict: null });
        else if (conflict) store.put({ ...item, conflict });
        else store.delete(item.key);
      };
      return read;
    }, !!item.fields);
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
      const body = item.fields ? new URLSearchParams(item.fields) :
        new URLSearchParams({ date, meal, status, base });
      body.set("owner", item.owner);
      if (item.fields) body.set("entry_id", item.id);
      const response = await fetch(item.fields ? "/offline/entries/" : url, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout?.(30000), headers: { "X-CSRFToken": auth.csrf },
        body,
      });
      if (response.status === 401 || response.status === 403) return "login";
      if (item.fields) {
        const result = await response.json();
        if (response.ok && result.saved === item.id) await settle(item);
        else if ([400, 409].includes(response.status) && result.error) await settle(item, result);
        else throw new Error("Entry sync unavailable");
        continue;
      }
      if (response.status === 400) await settle(item, { invalid: true });
      else if (response.status === 409) await settle(item, await response.json());
      else if (response.ok && (await response.json()).status === status) await settle(item);
      else throw new Error("Sync unavailable");
    }
  }

  function flush(owner) {
    return navigator.locks ? navigator.locks.request("dailybuddy-sync", () => send(owner)) : send(owner);
  }

  function resolve(item, changes) {
    // Preserve the original receipt ID when retrying a food or workout.
    return settle(item, null, item.fields ? { fields: changes } :
      { base: item.conflict.base, id: crypto.randomUUID() });
  }
  return { list, put, append, settle, flush, resolve };
})();
