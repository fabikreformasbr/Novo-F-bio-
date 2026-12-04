import { compressImage } from './utils/imageCompressor';

export { compressImage };

const MEDIA_DB_NAME = 'fabik_premium_media_v1';
const MEDIA_STORE_NAME = 'blobs';
const IDB_PREFIX = 'idb:';
const CHUNK_SIZE = 8 * 1024 * 1024; // 8 MB per chunk

interface SingleMediaRecord {
  __fabikMedia: true;
  mimeType: string;
  size: number;
  data: ArrayBuffer;
}

interface ChunkedMediaRecord {
  __fabikChunked: true;
  mimeType: string;
  size: number;
  chunkCount: number;
}

const objectUrlCache = new Map<string, string>();
const inFlightGets = new Map<string, Promise<string | null>>();
const missingMediaIds = new Set<string>();
const UPLOAD_TIMESTAMPS_KEY = 'fabik_media_upload_timestamps_v1';
let dbPromise: Promise<IDBDatabase> | null = null;

function readTimestampMap(): Record<string, string> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(UPLOAD_TIMESTAMPS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeTimestampMap(map: Record<string, string>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const entries = Object.entries(map);
    const trimmed = entries.length > 2000 ? Object.fromEntries(entries.slice(-1500)) : map;
    localStorage.setItem(UPLOAD_TIMESTAMPS_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota issues
  }
}

export function recordMediaUploadTimestamp(idOrRef: string, iso?: string): string {
  const ts = iso || new Date().toISOString();
  if (!idOrRef) return ts;
  const id = isIdbMediaRef(idOrRef) ? extractIdbMediaId(idOrRef) : idOrRef;
  const ref = makeIdbMediaRef(id);
  const map = readTimestampMap();
  map[id] = ts;
  map[ref] = ts;
  writeTimestampMap(map);
  return ts;
}

export function getMediaUploadTimestamp(idOrRef?: string): string | undefined {
  if (!idOrRef) return undefined;
  const map = readTimestampMap();
  if (map[idOrRef]) return map[idOrRef];
  const id = isIdbMediaRef(idOrRef) ? extractIdbMediaId(idOrRef) : idOrRef;
  return map[id] ?? map[makeIdbMediaRef(id)];
}

export function getAllMediaUploadTimestamps(): Record<string, string> {
  return readTimestampMap();
}

function openMediaDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      dbPromise = null;
      reject(new Error('Armazenamento IndexedDB não disponível neste navegador.'));
      return;
    }
    const req = indexedDB.open(MEDIA_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(MEDIA_STORE_NAME)) {
        db.createObjectStore(MEDIA_STORE_NAME);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Falha ao abrir armazenamento de mídias.'));
    };
    req.onblocked = () => {
      dbPromise = null;
      reject(new Error('Armazenamento de mídias bloqueado por outra aba.'));
    };
  });
  return dbPromise;
}

function idbPut(db: IDBDatabase, key: string, value: unknown): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
    tx.objectStore(MEDIA_STORE_NAME).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(
        tx.error ||
          new Error('Não foi possível salvar o arquivo de mídia no navegador.'),
      );
    tx.onabort = () =>
      reject(
        tx.error ||
          new Error('Espaço insuficiente no navegador para salvar esta mídia.'),
      );
  });
}

function idbGet<T = unknown>(db: IDBDatabase, key: string): Promise<T | undefined> {
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE_NAME, 'readonly');
    const req = tx.objectStore(MEDIA_STORE_NAME).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error || new Error('Erro ao ler mídia.'));
  });
}

function idbDeleteKeys(db: IDBDatabase, keys: string[]): Promise<void> {
  if (keys.length === 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
    const store = tx.objectStore(MEDIA_STORE_NAME);
    for (const k of keys) {
      store.delete(k);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Erro ao excluir mídia.'));
  });
}

function chunkKey(id: string, index: number): string {
  return `${id}::chunk::${index}`;
}

export function isIdbMediaRef(url?: string): boolean {
  return typeof url === 'string' && url.startsWith(IDB_PREFIX);
}

export function extractIdbMediaId(url: string): string {
  return url.slice(IDB_PREFIX.length);
}

export function makeIdbMediaRef(id: string): string {
  return `${IDB_PREFIX}${id}`;
}

export function getCachedMediaBlobUrl(idOrRef?: string): string | null {
  if (!idOrRef) return null;
  const id = isIdbMediaRef(idOrRef) ? extractIdbMediaId(idOrRef) : idOrRef;
  return objectUrlCache.get(id) ?? null;
}

export function isMediaKnownMissing(idOrRef?: string): boolean {
  if (!idOrRef) return false;
  const id = isIdbMediaRef(idOrRef) ? extractIdbMediaId(idOrRef) : idOrRef;
  return missingMediaIds.has(id);
}

function recordToObjectUrl(
  id: string,
  stored: Blob | SingleMediaRecord | ChunkedMediaRecord | undefined,
): string | null {
  if (!stored) return null;
  let blob: Blob;
  if (stored instanceof Blob) {
    blob = stored;
  } else if (
    typeof stored === 'object' &&
    '__fabikMedia' in stored &&
    stored.__fabikMedia
  ) {
    blob = new Blob([stored.data], { type: stored.mimeType });
  } else {
    return null;
  }
  const url = URL.createObjectURL(blob);
  objectUrlCache.set(id, url);
  missingMediaIds.delete(id);
  return url;
}

export async function saveMediaBlob(
  id: string,
  blob: Blob,
  onProgress?: (percent: number) => void,
  uploadedAtIso?: string,
): Promise<string> {
  const effectiveBlob =
    blob.type.startsWith('image/') && blob.type !== 'image/svg+xml'
      ? await compressImage(blob)
      : blob;
  const mimeType = effectiveBlob.type || 'application/octet-stream';

  recordMediaUploadTimestamp(id, uploadedAtIso);
  missingMediaIds.delete(id);
  const cached = objectUrlCache.get(id);
  if (cached) {
    URL.revokeObjectURL(cached);
    objectUrlCache.delete(id);
  }
  const sessionUrl = URL.createObjectURL(effectiveBlob);
  objectUrlCache.set(id, sessionUrl);

  let writtenChunks = 0;
  try {
    const db = await openMediaDb();
    if (effectiveBlob.size <= CHUNK_SIZE) {
      const data = await effectiveBlob.arrayBuffer();
      const record: SingleMediaRecord = {
        __fabikMedia: true,
        mimeType,
        size: effectiveBlob.size,
        data,
      };
      await idbPut(db, id, record);
      onProgress?.(100);
    } else {
      const chunkCount = Math.ceil(effectiveBlob.size / CHUNK_SIZE);
      for (let i = 0; i < chunkCount; i++) {
        const start = i * CHUNK_SIZE;
        const end = Math.min(effectiveBlob.size, start + CHUNK_SIZE);
        const buf = await effectiveBlob.slice(start, end).arrayBuffer();
        await idbPut(db, chunkKey(id, i), buf);
        writtenChunks = i + 1;
        onProgress?.(Math.min(99, Math.round((writtenChunks / chunkCount) * 100)));
      }
      const meta: ChunkedMediaRecord = {
        __fabikChunked: true,
        mimeType,
        size: effectiveBlob.size,
        chunkCount,
      };
      await idbPut(db, id, meta);
      onProgress?.(100);
    }
  } catch {
    // Clean up partial chunks if IndexedDB quota/policy blocks persistence,
    // while preserving the active session ObjectURL so the request can still be sent.
    if (writtenChunks > 0) {
      try {
        const db = await openMediaDb();
        const keys: string[] = [];
        for (let i = 0; i < writtenChunks; i++) {
          keys.push(chunkKey(id, i));
        }
        await idbDeleteKeys(db, keys);
      } catch {
        // Ignore cleanup failure
      }
    }
    onProgress?.(100);
  }

  return makeIdbMediaRef(id);
}

export async function getMediaBlobUrl(idOrRef: string): Promise<string | null> {
  const id = isIdbMediaRef(idOrRef) ? extractIdbMediaId(idOrRef) : idOrRef;
  const cached = objectUrlCache.get(id);
  if (cached) return cached;
  if (missingMediaIds.has(id)) return null;

  const existingFlight = inFlightGets.get(id);
  if (existingFlight) return existingFlight;

  const loadPromise = (async (): Promise<string | null> => {
    try {
      const db = await openMediaDb();
      const stored = await idbGet<
        Blob | SingleMediaRecord | ChunkedMediaRecord | undefined
      >(db, id);
      if (!stored) {
        missingMediaIds.add(id);
        return null;
      }

      const directUrl = recordToObjectUrl(id, stored);
      if (directUrl) return directUrl;

      if (
        typeof stored === 'object' &&
        '__fabikChunked' in stored &&
        stored.__fabikChunked
      ) {
        const parts: ArrayBuffer[] = [];
        for (let i = 0; i < stored.chunkCount; i++) {
          const part = await idbGet<ArrayBuffer | undefined>(db, chunkKey(id, i));
          if (!part) {
            missingMediaIds.add(id);
            return null;
          }
          parts.push(part);
        }
        const blob = new Blob(parts, { type: stored.mimeType });
        const url = URL.createObjectURL(blob);
        objectUrlCache.set(id, url);
        missingMediaIds.delete(id);
        return url;
      }

      missingMediaIds.add(id);
      return null;
    } catch {
      return null;
    } finally {
      inFlightGets.delete(id);
    }
  })();

  inFlightGets.set(id, loadPromise);
  return loadPromise;
}

export async function preloadMediaRefs(refs: string[]): Promise<void> {
  const uniqueIds: string[] = [];
  const seen = new Set<string>();
  for (const ref of refs) {
    if (!isIdbMediaRef(ref)) continue;
    const id = extractIdbMediaId(ref);
    if (!id || seen.has(id) || objectUrlCache.has(id) || missingMediaIds.has(id) || inFlightGets.has(id)) {
      continue;
    }
    seen.add(id);
    uniqueIds.push(id);
  }
  if (uniqueIds.length === 0) return;

  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readonly');
      const store = tx.objectStore(MEDIA_STORE_NAME);
      for (const id of uniqueIds) {
        const req = store.get(id);
        req.onsuccess = () => {
          const stored = req.result as
            | Blob
            | SingleMediaRecord
            | ChunkedMediaRecord
            | undefined;
          if (!stored) {
            missingMediaIds.add(id);
            return;
          }
          if (!objectUrlCache.has(id)) {
            recordToObjectUrl(id, stored);
          }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Silent background preload
  }
}

export async function deleteMediaBlob(idOrRef: string): Promise<void> {
  const id = isIdbMediaRef(idOrRef) ? extractIdbMediaId(idOrRef) : idOrRef;
  const cached = objectUrlCache.get(id);
  if (cached) {
    URL.revokeObjectURL(cached);
    objectUrlCache.delete(id);
  }
  const db = await openMediaDb();
  const existing = await idbGet<ChunkedMediaRecord | unknown>(db, id);
  const keys = [id];
  if (
    existing &&
    typeof existing === 'object' &&
    '__fabikChunked' in existing &&
    (existing as ChunkedMediaRecord).__fabikChunked
  ) {
    const count = (existing as ChunkedMediaRecord).chunkCount;
    for (let i = 0; i < count; i++) {
      keys.push(chunkKey(id, i));
    }
  }
  await idbDeleteKeys(db, keys);
}

export async function clearAllMediaStorage(): Promise<void> {
  objectUrlCache.forEach((url) => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore revoke error
    }
  });
  objectUrlCache.clear();
  inFlightGets.clear();
  missingMediaIds.clear();

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(UPLOAD_TIMESTAMPS_KEY);
    } catch {
      // Ignore storage removal failure
    }
  }

  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
      tx.objectStore(MEDIA_STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignore IndexedDB wipe errors if unavailable
  }
}

export function formatBytesCompact(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
}
