// 極簡 IndexedDB 包裝：比 localStorage 容量大很多（照片縮圖也放得下）
const DB = 'diet-tracker';
const STORE = 'docs';
let dbp;

function open() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'key' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbp;
}

export async function loadAll() {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// entries: [{ coll, doc }]
export async function putMany(entries) {
  if (!entries.length) return;
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const os = tx.objectStore(STORE);
    for (const { coll, doc } of entries) os.put({ key: `${coll}/${doc.id}`, coll, doc });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
