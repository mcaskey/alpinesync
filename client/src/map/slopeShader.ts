import * as maplibregl from 'maplibre-gl';
import { cachedFetchArrayBuffer } from '../lib/lazyTileCache';
import { shadeTerrariumSlopePixels } from './slopeShaderCore';

const MAPTERHORN_DEM_TILES = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';
const MAX_CACHE_TILES = 80;
const WORKER_POOL_SIZE = 2;

const tileCache = new Map<string, ArrayBuffer>();
let slopeProtocolRegistered = false;
let emptyPngBufferPromise: Promise<ArrayBuffer> | null = null;

interface PendingWorkerJob {
  resolve: (pngBytes: ArrayBuffer | null) => void;
}

const workerPool: Worker[] = [];
const pendingJobs = new Map<number, PendingWorkerJob>();
let nextJobId = 1;
let nextWorkerIdx = 0;
let workerPoolDisabled = false;

function getSlopeWorker(): Worker | null {
  if (
    workerPoolDisabled ||
    typeof Worker === 'undefined' ||
    typeof OffscreenCanvas === 'undefined'
  ) {
    return null;
  }
  try {
    while (workerPool.length < WORKER_POOL_SIZE) {
      const worker = new Worker(new URL('./slopeShader.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (e: MessageEvent<{ id: number; pngBytes: ArrayBuffer | null }>) => {
        const pending = pendingJobs.get(e.data.id);
        if (pending) {
          pendingJobs.delete(e.data.id);
          pending.resolve(e.data.pngBytes);
        }
      };
      worker.onerror = () => {
        workerPoolDisabled = true;
        for (const [jobId, pending] of pendingJobs.entries()) {
          pendingJobs.delete(jobId);
          pending.resolve(null);
        }
      };
      workerPool.push(worker);
    }
    const chosen = workerPool[nextWorkerIdx % workerPool.length];
    nextWorkerIdx = (nextWorkerIdx + 1) % workerPool.length;
    return chosen;
  } catch {
    workerPoolDisabled = true;
    return null;
  }
}

async function shadeInWorker(
  demBuffer: ArrayBuffer,
  z: number,
  y: number,
): Promise<ArrayBuffer | null> {
  const worker = getSlopeWorker();
  if (!worker) return null;
  const id = nextJobId++;
  // Slice so the shared L1 cache ArrayBuffer is never detached by transferable postMessage
  const copy = demBuffer.slice(0);
  return new Promise<ArrayBuffer | null>((resolve) => {
    pendingJobs.set(id, { resolve });
    try {
      worker.postMessage({ id, demBytes: copy, z, y }, [copy]);
    } catch {
      pendingJobs.delete(id);
      resolve(null);
    }
  });
}

function getEmptyTransparentPng(): Promise<ArrayBuffer> {
  if (emptyPngBufferPromise) return emptyPngBufferPromise;

  emptyPngBufferPromise = (async () => {
    const minimalPng = new Uint8Array([
      137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1,
      0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 11, 73, 68, 65, 84,
      120, 156, 99, 96, 0, 2, 0, 0, 5, 0, 1, 13, 10, 45, 180, 0, 0, 0, 0, 73, 69,
      78, 68, 174, 66, 96, 130,
    ]);
    return minimalPng.buffer;
  })();

  return emptyPngBufferPromise;
}

function getCachedTile(key: string): ArrayBuffer | undefined {
  const hit = tileCache.get(key);
  if (!hit) return undefined;
  tileCache.delete(key);
  tileCache.set(key, hit);
  return hit;
}

function setCachedTile(key: string, data: ArrayBuffer): void {
  if (tileCache.has(key)) {
    tileCache.delete(key);
  } else if (tileCache.size >= MAX_CACHE_TILES) {
    const oldestKey = tileCache.keys().next().value;
    if (oldestKey !== undefined) {
      tileCache.delete(oldestKey);
    }
  }
  tileCache.set(key, data);
}

function parseSlopeTileUrl(url: string): { z: number; x: number; y: number } | null {
  const match = url.match(/^slope-angle:\/\/(\d+)\/(\d+)\/(\d+)/);
  if (!match) return null;
  const z = Number(match[1]);
  const x = Number(match[2]);
  const y = Number(match[3]);
  if (!Number.isFinite(z) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { z, x, y };
}

function extractImageData(bitmap: ImageBitmap): ImageData | null {
  const width = bitmap.width;
  const height = bitmap.height;
  if (width === 0 || height === 0) return null;

  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    return ctx.getImageData(0, 0, width, height);
  }

  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    return ctx.getImageData(0, 0, width, height);
  }

  return null;
}

async function encodeImageDataToPng(imageData: ImageData): Promise<ArrayBuffer> {
  const { width, height } = imageData;

  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return getEmptyTransparentPng();
    ctx.putImageData(imageData, 0, 0);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    return blob.arrayBuffer();
  }

  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return getEmptyTransparentPng();
    ctx.putImageData(imageData, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return getEmptyTransparentPng();
    return blob.arrayBuffer();
  }

  return getEmptyTransparentPng();
}

async function shadeOnMainThread(
  demBuffer: ArrayBuffer,
  z: number,
  y: number,
): Promise<ArrayBuffer> {
  const blob = new Blob([demBuffer], { type: 'image/webp' });
  const bitmap = await createImageBitmap(blob);
  try {
    const srcData = extractImageData(bitmap);
    if (!srcData) return getEmptyTransparentPng();
    const outPixels = shadeTerrariumSlopePixels(srcData.data, srcData.width, srcData.height, z, y);
    const shaded = new ImageData(new Uint8ClampedArray(outPixels), srcData.width, srcData.height);
    return encodeImageDataToPng(shaded);
  } finally {
    bitmap.close();
  }
}

/**
 * Registers the `slope-angle://{z}/{x}/{y}` custom MapLibre protocol that fetches
 * Mapterhorn Terrarium DEM tiles and renders an avalanche slope-angle heatmap (27 deg - 45+ deg)
 * off the main thread via a lazy Web Worker pool (with main-thread fallback).
 */
export function registerSlopeAngleProtocol(ml: typeof maplibregl = maplibregl): void {
  if (typeof window === 'undefined' || slopeProtocolRegistered) return;

  try {
    ml.addProtocol('slope-angle', async (params, abortController) => {
      const parsed = parseSlopeTileUrl(params.url);
      if (!parsed) {
        return { data: await getEmptyTransparentPng() };
      }

      const cacheKey = `${parsed.z}/${parsed.x}/${parsed.y}`;
      const cached = getCachedTile(cacheKey);
      if (cached) {
        return { data: cached };
      }

      const demUrl = MAPTERHORN_DEM_TILES.replace('{z}', String(parsed.z))
        .replace('{x}', String(parsed.x))
        .replace('{y}', String(parsed.y));

      try {
        const demBuffer = await cachedFetchArrayBuffer(`dem:${cacheKey}`, demUrl, {
          signal: abortController.signal,
        });
        const workerResult = await shadeInWorker(demBuffer, parsed.z, parsed.y);
        const pngBuffer = workerResult ?? (await shadeOnMainThread(demBuffer, parsed.z, parsed.y));
        setCachedTile(cacheKey, pngBuffer);
        return { data: pngBuffer };
      } catch {
        return { data: await getEmptyTransparentPng() };
      }
    });
    slopeProtocolRegistered = true;
  } catch {
    slopeProtocolRegistered = true;
  }
}
