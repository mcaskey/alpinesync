import type { RangeResponse, Source } from 'pmtiles';
import { EtagMismatch } from 'pmtiles';

const DB_NAME = 'alpinesync-tile-cache-v1';
const DB_VERSION = 1;
const STORE_NAME = 'tiles';
const INDEX_NAME = 'by_lastAccess';

const L1_MAX_ENTRIES = 180;
const L1_MAX_BYTES = 36 * 1024 * 1024;
const L2_SOFT_MAX_ENTRIES = 600;
const L2_SOFT_MAX_BYTES = 96 * 1024 * 1024;
const DEFAULT_TTL_MS = 14 * 24 * 60 * 60 * 1000;

interface L1Entry {
  buffer: ArrayBuffer;
  etag?: string;
  cacheControl?: string;
  expiresAtMs: number;
  byteLength: number;
}

interface L2Record {
  key: string;
  buffer: ArrayBuffer;
  etag?: string;
  cacheControl?: string;
  expiresAtMs: number;
  byteLength: number;
  lastAccessMs: number;
}

const l1Cache = new Map<string, L1Entry>();
let l1TotalBytes = 0;
const inFlight = new Map<
  string,
  Promise<{ data: ArrayBuffer; etag?: string; cacheControl?: string }>
>();
let dbPromise: Promise<IDBDatabase | null> | null = null;
let writeCountSincePrune = 0;
const l2KnownKeys = new Set<string>();
let l2Hydrated = false;
let l2HydrationStarted = false;
let pruneScheduled = false;

function scheduleIdle(cb: () => void): void {
  if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    (
      window as unknown as {
        requestIdleCallback: (fn: () => void, opts?: { timeout?: number }) => number;
      }
    ).requestIdleCallback(cb, { timeout: 1000 });
    return;
  }
  setTimeout(cb, 200);
}

function hydrateL2Keys(db: IDBDatabase): void {
  if (l2HydrationStarted) return;
  l2HydrationStarted = true;
  try {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    if (typeof store.getAllKeys === 'function') {
      const req = store.getAllKeys();
      req.onsuccess = () => {
        const keys = req.result;
        if (Array.isArray(keys)) {
          for (const k of keys) {
            if (typeof k === 'string') l2KnownKeys.add(k);
          }
        }
        l2Hydrated = true;
      };
      req.onerror = () => {
        l2Hydrated = false;
      };
      return;
    }
    const cursorReq = store.openKeyCursor();
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        if (typeof cursor.key === 'string') l2KnownKeys.add(cursor.key);
        cursor.continue();
      } else {
        l2Hydrated = true;
      }
    };
    cursorReq.onerror = () => {
      l2Hydrated = false;
    };
  } catch {
    l2Hydrated = false;
  }
}

function getL1(key: string): L1Entry | undefined {
  const hit = l1Cache.get(key);
  if (!hit) return undefined;
  l1Cache.delete(key);
  l1Cache.set(key, hit);
  return hit;
}

function setL1(key: string, entry: L1Entry): void {
  const existing = l1Cache.get(key);
  if (existing) {
    l1TotalBytes -= existing.byteLength;
    l1Cache.delete(key);
  }
  if (entry.byteLength > L1_MAX_BYTES) return;
  while (
    (l1Cache.size >= L1_MAX_ENTRIES || l1TotalBytes + entry.byteLength > L1_MAX_BYTES) &&
    l1Cache.size > 0
  ) {
    const oldestKey = l1Cache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = l1Cache.get(oldestKey);
    if (oldest) l1TotalBytes -= oldest.byteLength;
    l1Cache.delete(oldestKey);
  }
  l1Cache.set(key, entry);
  l1TotalBytes += entry.byteLength;
}

function openTileDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          store.createIndex(INDEX_NAME, 'lastAccessMs', { unique: false });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        hydrateL2Keys(db);
        resolve(db);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function readL2(key: string): Promise<L2Record | null> {
  if (l2Hydrated && !l2KnownKeys.has(key)) {
    return null;
  }
  const db = await openTileDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as L2Record | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeL2(record: L2Record): Promise<void> {
  const db = await openTileDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => {
        l2KnownKeys.add(record.key);
        resolve();
      };
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });

  writeCountSincePrune += 1;
  if (writeCountSincePrune >= 24 && !pruneScheduled) {
    writeCountSincePrune = 0;
    pruneScheduled = true;
    scheduleIdle(() => {
      pruneScheduled = false;
      void pruneL2(db);
    });
  }
}

async function pruneL2(db: IDBDatabase): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const idx = store.index(INDEX_NAME);
      const records: Array<{ key: string; byteLength: number }> = [];
      let totalBytes = 0;
      const cursorReq = idx.openCursor(null, 'prev');
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          const val = cursor.value as L2Record;
          records.push({ key: val.key, byteLength: val.byteLength || 0 });
          totalBytes += val.byteLength || 0;
          cursor.continue();
          return;
        }
        // Delete oldest items beyond soft caps
        let runningBytes = totalBytes;
        for (let i = records.length - 1; i >= 0; i -= 1) {
          const overCount = i >= L2_SOFT_MAX_ENTRIES;
          const overBytes = runningBytes > L2_SOFT_MAX_BYTES;
          if (!overCount && !overBytes) break;
          store.delete(records[i].key);
          l2KnownKeys.delete(records[i].key);
          runningBytes -= records[i].byteLength;
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function deleteL2(key: string): Promise<void> {
  const db = await openTileDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => {
        l2KnownKeys.delete(key);
        resolve();
      };
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export interface CachedFetchOptions {
  signal?: AbortSignal;
  headers?: HeadersInit;
  fetchImpl?: typeof fetch;
  ttlMs?: number;
}

/**
 * Fetches an ArrayBuffer with L1 RAM + L2 IndexedDB persistence, in-flight deduplication,
 * and automatic stale fallback when offline.
 */
export async function cachedFetchArrayBuffer(
  cacheKey: string,
  url: string,
  options: CachedFetchOptions = {},
): Promise<ArrayBuffer> {
  const now = Date.now();
  const l1Hit = getL1(cacheKey);
  if (l1Hit && l1Hit.expiresAtMs > now) {
    return l1Hit.buffer;
  }

  const l2Hit = await readL2(cacheKey);
  if (l2Hit && l2Hit.expiresAtMs > now) {
    setL1(cacheKey, {
      buffer: l2Hit.buffer,
      etag: l2Hit.etag,
      cacheControl: l2Hit.cacheControl,
      expiresAtMs: l2Hit.expiresAtMs,
      byteLength: l2Hit.byteLength,
    });
    return l2Hit.buffer;
  }

  const existingFlight = inFlight.get(cacheKey);
  if (existingFlight) {
    const shared = await existingFlight;
    return shared.data;
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;

  const flight = (async () => {
    try {
      const res = await fetchImpl(url, {
        headers: options.headers,
        signal: options.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.arrayBuffer();
      const etag = res.headers.get('etag') ?? undefined;
      const cacheControl = res.headers.get('cache-control') ?? undefined;
      const expiresAtMs = Date.now() + ttlMs;
      setL1(cacheKey, {
        buffer: data,
        etag,
        cacheControl,
        expiresAtMs,
        byteLength: data.byteLength,
      });
      void writeL2({
        key: cacheKey,
        buffer: data,
        etag,
        cacheControl,
        expiresAtMs,
        byteLength: data.byteLength,
        lastAccessMs: Date.now(),
      });
      return { data, etag, cacheControl };
    } catch (err) {
      // Offline / network failure: serve stale cached entry if available
      if (l1Hit) return { data: l1Hit.buffer, etag: l1Hit.etag, cacheControl: l1Hit.cacheControl };
      if (l2Hit) return { data: l2Hit.buffer, etag: l2Hit.etag, cacheControl: l2Hit.cacheControl };
      throw err;
    } finally {
      inFlight.delete(cacheKey);
    }
  })();

  inFlight.set(cacheKey, flight);
  const res = await flight;
  return res.data;
}

/**
 * Persistent L1 + L2 IndexedDB pmtiles.Source wrapper that caches HTTP 206 byte ranges
 * across iOS WKWebView, Android WebView, and browser restarts.
 */
export function createCachedPmtilesSource(url: string): Source {
  return {
    getKey(): string {
      return url;
    },
    async getBytes(
      offset: number,
      length: number,
      signal?: AbortSignal,
      etag?: string,
    ): Promise<RangeResponse> {
      const cacheKey = `pmtiles:${url}:${offset}:${length}`;
      const now = Date.now();

      const l1Hit = getL1(cacheKey);
      if (l1Hit && l1Hit.expiresAtMs > now && (!etag || !l1Hit.etag || l1Hit.etag === etag)) {
        return {
          data: l1Hit.buffer,
          etag: l1Hit.etag,
          cacheControl: l1Hit.cacheControl,
        };
      }

      const l2Hit = await readL2(cacheKey);
      if (l2Hit && l2Hit.expiresAtMs > now && (!etag || !l2Hit.etag || l2Hit.etag === etag)) {
        setL1(cacheKey, {
          buffer: l2Hit.buffer,
          etag: l2Hit.etag,
          cacheControl: l2Hit.cacheControl,
          expiresAtMs: l2Hit.expiresAtMs,
          byteLength: l2Hit.byteLength,
        });
        return {
          data: l2Hit.buffer,
          etag: l2Hit.etag,
          cacheControl: l2Hit.cacheControl,
        };
      }

      const existingFlight = inFlight.get(cacheKey);
      if (existingFlight) {
        const res = await existingFlight;
        if (etag && res.etag && res.etag !== etag) {
          throw new EtagMismatch(etag);
        }
        return res;
      }

      const flight = (async (): Promise<RangeResponse> => {
        try {
          const headers = new Headers();
          headers.set('Range', `bytes=${offset}-${offset + length - 1}`);
          const res = await fetch(url, { headers, signal });
          if (res.status === 416) {
            throw new EtagMismatch(etag ?? '');
          }
          if (!res.ok) {
            throw new Error(`PMTiles HTTP ${res.status}`);
          }
          const respEtag = res.headers.get('etag') ?? undefined;
          if (etag && respEtag && respEtag !== etag) {
            l1Cache.delete(cacheKey);
            void deleteL2(cacheKey);
            throw new EtagMismatch(respEtag);
          }
          const data = await res.arrayBuffer();
          const cacheControl = res.headers.get('cache-control') ?? undefined;
          const expiresAtMs = Date.now() + DEFAULT_TTL_MS;
          setL1(cacheKey, {
            buffer: data,
            etag: respEtag,
            cacheControl,
            expiresAtMs,
            byteLength: data.byteLength,
          });
          void writeL2({
            key: cacheKey,
            buffer: data,
            etag: respEtag,
            cacheControl,
            expiresAtMs,
            byteLength: data.byteLength,
            lastAccessMs: Date.now(),
          });
          return { data, etag: respEtag, cacheControl };
        } catch (err) {
          if (err instanceof EtagMismatch) throw err;
          if (l1Hit) {
            return { data: l1Hit.buffer, etag: l1Hit.etag, cacheControl: l1Hit.cacheControl };
          }
          if (l2Hit) {
            return { data: l2Hit.buffer, etag: l2Hit.etag, cacheControl: l2Hit.cacheControl };
          }
          throw err;
        } finally {
          inFlight.delete(cacheKey);
        }
      })();

      inFlight.set(cacheKey, flight);
      return flight;
    },
  };
}

export async function getLazyTileCacheStats(): Promise<{ entries: number; totalBytes: number }> {
  const db = await openTileDb();
  if (!db) {
    return { entries: l1Cache.size, totalBytes: l1TotalBytes };
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      let entries = 0;
      let totalBytes = 0;
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const val = cursor.value as L2Record;
          entries += 1;
          totalBytes += val.byteLength || 0;
          cursor.continue();
        } else {
          resolve({ entries, totalBytes });
        }
      };
      req.onerror = () => resolve({ entries: l1Cache.size, totalBytes: l1TotalBytes });
    } catch {
      resolve({ entries: l1Cache.size, totalBytes: l1TotalBytes });
    }
  });
}

export async function clearLazyTileCache(): Promise<void> {
  l1Cache.clear();
  l1TotalBytes = 0;
  inFlight.clear();
  l2KnownKeys.clear();
  const db = await openTileDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function resetLazyTileCacheForTests(): void {
  l1Cache.clear();
  l1TotalBytes = 0;
  inFlight.clear();
  l2KnownKeys.clear();
  l2Hydrated = false;
  l2HydrationStarted = false;
  dbPromise = null;
  writeCountSincePrune = 0;
  pruneScheduled = false;
}
