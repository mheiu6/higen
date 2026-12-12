// Tiny IndexedDB store for visual-regression baselines. Stays client-side on
// purpose (same architecture as the audit/diff features): baselines are
// working data — losing them when browser data is cleared is acceptable, and
// IndexedDB holds hundreds of MB where localStorage caps out around 5MB.
export type StoredBaseline = { blob: Blob; ts: number; url: string };

const DB_NAME = 'higen-baselines';
const STORE = 'baselines';

let dbPromise: Promise<IDBDatabase> | null = null;

const openDb = () =>
  (dbPromise ||= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));

export const baselineGet = async (key: string): Promise<StoredBaseline | null> => {
  const db = await openDb();
  return await new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
    req.onsuccess = () => resolve((req.result as StoredBaseline | undefined) || null);
    req.onerror = () => reject(req.error);
  });
};

export const baselinePut = async (key: string, value: StoredBaseline): Promise<void> => {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readwrite').objectStore(STORE).put(value, key);
    req.onsuccess = () => resolve(null);
    req.onerror = () => reject(req.error);
  });
};
