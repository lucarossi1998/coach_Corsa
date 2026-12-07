(() => {
  "use strict";
  const DB_NAME = "coach-corsa-essential";
  const DB_VERSION = 1;
  let dbPromise;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("sessions")) {
          const store = db.createObjectStore("sessions", { keyPath: "id" });
          store.createIndex("date", "date");
        }
        if (!db.objectStoreNames.contains("activities")) {
          const store = db.createObjectStore("activities", { keyPath: "id" });
          store.createIndex("date", "date");
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Database non disponibile"));
    });
    return dbPromise;
  }

  async function all(storeName) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const request = db.transaction(storeName, "readonly").objectStore(storeName).getAll();
      request.onsuccess = () => resolve(request.result.sort((a, b) => b.date.localeCompare(a.date)));
      request.onerror = () => reject(request.error);
    });
  }

  async function put(storeName, value) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve(value);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("Salvataggio annullato"));
    });
  }

  async function remove(storeName, id) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).delete(id);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }

  async function replaceAll(sessions, activities) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(["sessions", "activities"], "readwrite");
      const sessionStore = tx.objectStore("sessions");
      const activityStore = tx.objectStore("activities");
      sessionStore.clear();
      activityStore.clear();
      sessions.forEach(item => sessionStore.put(item));
      activities.forEach(item => activityStore.put(item));
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("Ripristino non riuscito"));
      tx.onabort = () => reject(tx.error || new Error("Ripristino annullato"));
    });
  }

  window.CoachDB = { open, all, put, remove, replaceAll };
})();