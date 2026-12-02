import type { VideoProject, VideoProjectSummary } from './model';

const DB_NAME = 'motion-kit-video-studio';
const STORE_NAME = 'video-projects';
const DB_VERSION = 1;
let databasePromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise;
  databasePromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('This browser does not support local project storage.'));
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
    request.onerror = () => reject(request.error || new Error('Could not open video project storage.'));
    request.onblocked = () => reject(new Error('Video project storage is busy in another tab.'));
  }).catch(error => { databasePromise = null; throw error; });
  return databasePromise;
}

async function transact<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    let result: T;
    let failed = false;
    let request: IDBRequest<T>;
    try { request = action(tx.objectStore(STORE_NAME)); }
    catch (error) { tx.abort(); reject(error); return; }
    request.onsuccess = () => { result = request.result; };
    request.onerror = () => { failed = true; reject(request.error || new Error('Video project request failed.')); };
    tx.oncomplete = () => { if (!failed) resolve(result!); };
    tx.onerror = () => reject(tx.error || new Error('Video project transaction failed.'));
    tx.onabort = () => reject(tx.error || new Error('Video project transaction was aborted.'));
  });
}

export const VideoProjectStore = {
  list: async (): Promise<VideoProjectSummary[]> => {
    const rows = await transact<VideoProject[]>('readonly', store => store.getAll());
    return rows.map(row => ({
      id: row.id, title: row.title, updatedAt: row.updatedAt, clipCount: row.clips.length,
      duration: row.clips.reduce((sum, clip) => sum + Math.max(0, clip.trimEnd - clip.trimStart) / clip.speed, 0),
      thumbnail: row.clips[0]?.thumbnail,
    })).sort((a, b) => b.updatedAt - a.updatedAt);
  },
  get: (id: string) => transact<VideoProject | undefined>('readonly', store => store.get(id)),
  put: (project: VideoProject) => transact<IDBValidKey>('readwrite', store => store.put({ ...project, updatedAt: Date.now() })),
  remove: (id: string) => transact<undefined>('readwrite', store => store.delete(id)),
};

export async function storageUsage(): Promise<{ usage: number; quota: number } | null> {
  try {
    const estimate = await navigator.storage?.estimate?.();
    if (!estimate || typeof estimate.usage !== 'number' || typeof estimate.quota !== 'number') return null;
    return { usage: estimate.usage, quota: estimate.quota };
  } catch { return null; }
}
