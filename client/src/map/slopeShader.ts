import maplibregl from 'maplibre-gl';
import { cachedFetchArrayBuffer } from '../lib/lazyTileCache';

const MAPTERHORN_DEM_TILES = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';
const MAX_CACHE_TILES = 80;
const EARTH_CIRCUMFERENCE_M_PER_PX_Z0 = 156543.03392;

const tileCache = new Map<string, ArrayBuffer>();
let slopeProtocolRegistered = false;
let emptyPngBufferPromise: Promise<ArrayBuffer> | null = null;

/**
 * Generates and caches a 1x1 transparent PNG ArrayBuffer for graceful offline/error fallbacks.
 */
function getEmptyTransparentPng(): Promise<ArrayBuffer> {
  if (emptyPngBufferPromise) return emptyPngBufferPromise;

  emptyPngBufferPromise = (async () => {
    // Minimal valid 1x1 transparent PNG bytes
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
  // Refresh LRU order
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

/**
 * Decodes an ImageBitmap to RGBA ImageData using OffscreenCanvas (with HTMLCanvasElement fallback).
 */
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

/**
 * Encodes an RGBA ImageData buffer to PNG ArrayBuffer.
 */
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

/**
 * Computes avalanche terrain slope angle (degrees) from Terrarium RGB DEM pixels
 * and shades critical avalanche incline bands (27 deg to 45+ deg).
 */
function shadeTerrariumSlope(
  src: ImageData,
  z: number,
  y: number,
): ImageData {
  const { width, height, data } = src;
  const elevations = new Float32Array(width * height);

  for (let i = 0, p = 0; i < elevations.length; i++, p += 4) {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    elevations[i] = r * 256 + g + b / 256 - 32768;
  }

  // Latitude-corrected meters per pixel (scaled for tile pixel dimensions vs 256px Web Mercator base)
  const n = Math.pow(2, z);
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / n)));
  const metersPerPixel =
    ((EARTH_CIRCUMFERENCE_M_PER_PX_Z0 * Math.cos(latRad)) / n) * (256 / width);
  const inv8Res = 1 / (8 * Math.max(0.05, metersPerPixel));
  const radToDeg = 180 / Math.PI;

  const out = new Uint8ClampedArray(width * height * 4);

  for (let py = 0; py < height; py++) {
    const ym1 = py > 0 ? py - 1 : 0;
    const yp1 = py < height - 1 ? py + 1 : height - 1;
    const rowTop = ym1 * width;
    const rowMid = py * width;
    const rowBot = yp1 * width;

    for (let px = 0; px < width; px++) {
      const xm1 = px > 0 ? px - 1 : 0;
      const xp1 = px < width - 1 ? px + 1 : width - 1;

      const tl = elevations[rowTop + xm1];
      const tm = elevations[rowTop + px];
      const tr = elevations[rowTop + xp1];
      const ml = elevations[rowMid + xm1];
      const mr = elevations[rowMid + xp1];
      const bl = elevations[rowBot + xm1];
      const bm = elevations[rowBot + px];
      const br = elevations[rowBot + xp1];

      const dzdx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * inv8Res;
      const dzdy = (bl + 2 * bm + br - (tl + 2 * tm + tr)) * inv8Res;
      const slopeDeg = Math.atan(Math.hypot(dzdx, dzdy)) * radToDeg;

      const outIdx = (rowMid + px) * 4;
      if (slopeDeg < 27) {
        out[outIdx] = 0;
        out[outIdx + 1] = 0;
        out[outIdx + 2] = 0;
        out[outIdx + 3] = 0;
      } else if (slopeDeg < 30) {
        // 27-30 deg: amber-yellow rgba(250, 204, 21, 0.50)
        out[outIdx] = 250;
        out[outIdx + 1] = 204;
        out[outIdx + 2] = 21;
        out[outIdx + 3] = 128;
      } else if (slopeDeg < 35) {
        // 30-35 deg: orange rgba(249, 115, 22, 0.58)
        out[outIdx] = 249;
        out[outIdx + 1] = 115;
        out[outIdx + 2] = 22;
        out[outIdx + 3] = 148;
      } else if (slopeDeg <= 45) {
        // 35-45 deg: red rgba(220, 38, 38, 0.65)
        out[outIdx] = 220;
        out[outIdx + 1] = 38;
        out[outIdx + 2] = 38;
        out[outIdx + 3] = 166;
      } else {
        // > 45 deg: violet rgba(147, 51, 234, 0.70)
        out[outIdx] = 147;
        out[outIdx + 1] = 51;
        out[outIdx + 2] = 234;
        out[outIdx + 3] = 179;
      }
    }
  }

  return new ImageData(out, width, height);
}

/**
 * Registers the `slope-angle://{z}/{x}/{y}` custom MapLibre protocol that fetches
 * Mapterhorn Terrarium DEM tiles and renders an avalanche slope-angle heatmap (27 deg - 45+ deg).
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
        const blob = new Blob([demBuffer], { type: 'image/webp' });
        const bitmap = await createImageBitmap(blob);
        try {
          const srcData = extractImageData(bitmap);
          if (!srcData) {
            return { data: await getEmptyTransparentPng() };
          }
          const shaded = shadeTerrariumSlope(srcData, parsed.z, parsed.y);
          const pngBuffer = await encodeImageDataToPng(shaded);
          setCachedTile(cacheKey, pngBuffer);
          return { data: pngBuffer };
        } finally {
          bitmap.close();
        }
      } catch {
        return { data: await getEmptyTransparentPng() };
      }
    });
    slopeProtocolRegistered = true;
  } catch {
    // Protocol may already be registered across hot reloads
    slopeProtocolRegistered = true;
  }
}
