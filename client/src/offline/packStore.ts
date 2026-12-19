import { useEffect, useState } from 'react';
import type { OfflinePackManifest, ResortGraph } from '@alpinesync/core';

const DB_NAME = 'alpinesync-offline-packs';
const DB_VERSION = 1;
const STORE_NAME = 'packs';

export interface InstalledPackMeta {
  resortId: string;
  resortName: string;
  version: string;
  sizeBytes: number;
  downloadedAtMs: number;
}

const memoryFallback = new Map<string, OfflinePackManifest>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openPackDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'resortId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function estimateJsonBytes(value: unknown): number {
  const json = JSON.stringify(value);
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(json).byteLength;
  }
  return json.length * 2;
}

function isManifest(input: OfflinePackManifest | ResortGraph): input is OfflinePackManifest {
  return 'graph' in input && 'resortId' in input;
}

function toManifest(input: OfflinePackManifest | ResortGraph): OfflinePackManifest {
  if (isManifest(input)) {
    return {
      ...input,
      downloadedAtMs: input.downloadedAtMs || Date.now(),
      sizeBytes: input.sizeBytes || estimateJsonBytes(input.graph),
    };
  }
  return {
    resortId: input.summary.id,
    resortName: input.summary.name,
    version: '1.0.0',
    downloadedAtMs: Date.now(),
    sizeBytes: estimateJsonBytes(input),
    graph: input,
  };
}

function toMeta(manifest: OfflinePackManifest): InstalledPackMeta {
  return {
    resortId: manifest.resortId,
    resortName: manifest.resortName,
    version: manifest.version,
    sizeBytes: manifest.sizeBytes,
    downloadedAtMs: manifest.downloadedAtMs,
  };
}

export async function savePack(
  input: OfflinePackManifest | ResortGraph,
): Promise<InstalledPackMeta> {
  const record = toManifest(input);

  if (!hasIndexedDb()) {
    memoryFallback.set(record.resortId, record);
    return toMeta(record);
  }

  const db = await openPackDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve(toMeta(record));
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to save resort pack'));
    };
  });
}

export async function getPack(resortId: string): Promise<OfflinePackManifest | null> {
  if (!hasIndexedDb()) {
    return memoryFallback.get(resortId) ?? null;
  }

  const db = await openPackDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(resortId);
    req.onsuccess = () => {
      const result = req.result as OfflinePackManifest | undefined;
      db.close();
      resolve(result ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('Failed to read resort pack'));
    };
  });
}

export async function listInstalledPacks(): Promise<InstalledPackMeta[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryFallback.values())
      .map(toMeta)
      .sort((a, b) => b.downloadedAtMs - a.downloadedAtMs);
  }

  const db = await openPackDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const rows = (req.result as OfflinePackManifest[] | undefined) ?? [];
      db.close();
      resolve(rows.map(toMeta).sort((a, b) => b.downloadedAtMs - a.downloadedAtMs));
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('Failed to list resort packs'));
    };
  });
}

export async function deletePack(resortId: string): Promise<void> {
  if (!hasIndexedDb()) {
    memoryFallback.delete(resortId);
    return;
  }

  const db = await openPackDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(resortId);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to delete resort pack'));
    };
  });
}

export async function estimateStorageBytes(): Promise<{
  usedBytes: number;
  quotaBytes: number;
  packBytes: number;
}> {
  const packs = await listInstalledPacks();
  const packBytes = packs.reduce((sum, p) => sum + p.sizeBytes, 0);

  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      return {
        usedBytes: estimate.usage ?? packBytes,
        quotaBytes: estimate.quota ?? 50 * 1024 * 1024,
        packBytes,
      };
    } catch {
      // Fall through to pack-based estimate
    }
  }

  return {
    usedBytes: packBytes,
    quotaBytes: 50 * 1024 * 1024,
    packBytes,
  };
}

export const packStore = {
  savePack,
  getPack,
  listInstalledPacks,
  deletePack,
  estimateStorageBytes,
};

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}
