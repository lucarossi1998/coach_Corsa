(() => {
  "use strict";
  const DB_NAME = "coach-corsa-rimini-pdf";
  const DB_VERSION = 1;
  let opening;

  function open() {
    if (opening) return opening;
    opening = new Promise((resolve,reject) => {
      const request = indexedDB.open(DB_NAME,DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("weekLogs")) db.createObjectStore("weekLogs",{keyPath:"code"});
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => { opening=null; reject(request.error || new Error("Archivio non disponibile")); };
    });
    return opening;
  }
  async function all() {
    const db=await open();
    return new Promise((resolve,reject)=>{
      const r=db.transaction("weekLogs","readonly").objectStore("weekLogs").getAll();
      r.onsuccess=()=>resolve(r.result||[]);
      r.onerror=()=>reject(r.error);
    });
  }
  async function get(code) {
    const db=await open();
    return new Promise((resolve,reject)=>{
      const r=db.transaction("weekLogs","readonly").objectStore("weekLogs").get(code);
      r.onsuccess=()=>resolve(r.result||null);
      r.onerror=()=>reject(r.error);
    });
  }
  async function put(value) {
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction("weekLogs","readwrite");
      tx.objectStore("weekLogs").put(value);
      tx.oncomplete=()=>resolve(value);
      tx.onerror=()=>reject(tx.error || new Error("Salvataggio non riuscito"));
      tx.onabort=()=>reject(tx.error || new Error("Salvataggio annullato"));
    });
  }
  async function replaceAll(items) {
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction("weekLogs","readwrite");
      const store=tx.objectStore("weekLogs");
      store.clear();
      items.forEach(item=>store.put(item));
      tx.oncomplete=resolve;
      tx.onerror=()=>reject(tx.error || new Error("Ripristino non riuscito"));
      tx.onabort=()=>reject(tx.error || new Error("Ripristino annullato"));
    });
  }
  window.RiminiLogDB={open,all,get,put,replaceAll};
})();