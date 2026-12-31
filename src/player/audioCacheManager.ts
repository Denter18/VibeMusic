const DB_NAME = 'vibe_audio_cache';
const DB_VERSION = 1;
const STORE_NAME = 'blobs';

interface CachedAudioRecord {
  trackId: string;
  blob: Blob;
  size: number;
  cachedAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'trackId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open audio cache DB'));
  });
  return dbPromise;
}

async function getRecord(trackId: string): Promise<CachedAudioRecord | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(trackId);
      req.onsuccess = () => resolve((req.result as CachedAudioRecord | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export const audioCacheManager = {
  async isFullyCached(trackId: string): Promise<boolean> {
    const rec = await getRecord(trackId);
    return rec !== null && rec.size > 0;
  },

  async getCachedBlobUrl(trackId: string): Promise<string | null> {
    const rec = await getRecord(trackId);
    if (!rec || !rec.blob || rec.size <= 0) return null;
    return URL.createObjectURL(rec.blob);
  },

  async downloadToCache(trackId: string, streamUrl: string): Promise<void> {
    const res = await fetch(streamUrl);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const blob = await res.blob();
    if (blob.size === 0) {
      throw new Error('Пустой аудиофайл');
    }

    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: CachedAudioRecord = {
        trackId,
        blob,
        size: blob.size,
        cachedAt: Date.now(),
      };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Ошибка сохранения в кэш'));
    });
  },

  async removeFromCache(trackId: string): Promise<void> {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(trackId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Ignore if DB unavailable
    }
  },

  async getCacheSizeBytes(): Promise<number> {
    try {
      const db = await openDb();
      return await new Promise<number>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => {
          const items = (req.result as CachedAudioRecord[]) || [];
          const total = items.reduce((sum, item) => sum + (item.size || 0), 0);
          resolve(total);
        };
        req.onerror = () => reject(req.error);
      });
    } catch {
      return 0;
    }
  },

  async clearAll(): Promise<void> {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Ignore if DB unavailable
    }
  },
};
