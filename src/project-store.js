const DB_NAME = 'word-capsule-studio-v4';
const STORE_NAME = 'studio-projects';
const DB_VERSION = 1;

let databasePromise;

function openDatabase() {
  if (databasePromise) return databasePromise;
  databasePromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt');
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error || new Error('Could not open the project database.'));
    request.onblocked = () => reject(new Error('The project database is blocked by another tab.'));
  }).catch(error => {
    databasePromise = null;
    throw error;
  });
  return databasePromise;
}

async function requestResult(mode, operation) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const store = tx.objectStore(STORE_NAME);
    let request;
    let result;
    let requestFailed = false;
    try { request = operation(store); }
    catch (error) { tx.abort(); reject(error); return; }
    request.onsuccess = () => { result = request.result; };
    request.onerror = () => {
      requestFailed = true;
      reject(request.error || new Error('Project database request failed.'));
    };
    tx.oncomplete = () => { if (!requestFailed) resolve(result); };
    tx.onabort = () => reject(tx.error || new Error('Project database transaction was aborted.'));
    tx.onerror = () => reject(tx.error || new Error('Project database transaction failed.'));
  });
}

export const ProjectStore = Object.freeze({
  list: () => requestResult('readonly', store => store.getAll()),
  get: id => requestResult('readonly', store => store.get(id)),
  put: project => requestResult('readwrite', store => store.put(project)),
  remove: id => requestResult('readwrite', store => store.delete(id)),
});

export function createProjectId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `project-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
