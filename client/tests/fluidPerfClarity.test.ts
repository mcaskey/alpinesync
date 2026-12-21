import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cachedFetchArrayBuffer,
  resetLazyTileCacheForTests,
} from '../src/lib/lazyTileCache';
import { FrameSmoothnessMonitor, yieldToMain } from '../src/lib/frameMonitor';
import { computeDoubleTapDragZoomDelta } from '../src/map/gestureEngine';
import { buildWinterStyle } from '../src/map/winterStyle';

describe('lazyTileCache L2 fast-miss bypass', () => {
  const g = globalThis as unknown as { indexedDB?: IDBFactory };
  const prevIndexedDb = g.indexedDB;

  beforeEach(() => {
    resetLazyTileCacheForTests();
  });

  afterEach(() => {
    if (prevIndexedDb === undefined) {
      delete g.indexedDB;
    } else {
      g.indexedDB = prevIndexedDb;
    }
    resetLazyTileCacheForTests();
  });

  it('skips IndexedDB get() on cache miss once l2KnownKeys has hydrated', async () => {
    const getSpy = vi.fn();
    const putSpy = vi.fn();

    const makeReq = <T>(result: T) => {
      const req: {
        result: T;
        onsuccess: null | (() => void);
        onerror: null | (() => void);
      } = {
        result,
        onsuccess: null,
        onerror: null,
      };
      queueMicrotask(() => req.onsuccess?.());
      return req;
    };

    const mockStore = {
      getAllKeys: () => makeReq(['tile:known-1']),
      get: (key: string) => {
        getSpy(key);
        return makeReq(undefined);
      },
      put: (rec: unknown) => {
        putSpy(rec);
        return makeReq(undefined);
      },
      delete: () => makeReq(undefined),
      clear: () => makeReq(undefined),
      index: () => ({ openCursor: () => makeReq(null) }),
      createIndex: vi.fn(),
    };

    const mockDb = {
      objectStoreNames: { contains: () => true },
      transaction: () => {
        const tx: {
          objectStore: () => typeof mockStore;
          oncomplete: null | (() => void);
          onerror: null | (() => void);
        } = {
          objectStore: () => mockStore,
          oncomplete: null,
          onerror: null,
        };
        queueMicrotask(() => tx.oncomplete?.());
        return tx;
      },
    };

    g.indexedDB = {
      open: () => makeReq(mockDb),
    } as unknown as IDBFactory;

    const mockFetch = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]).buffer, { status: 200 })) as unknown as typeof fetch;

    // First call triggers DB open + async getAllKeys() hydration
    await cachedFetchArrayBuffer('tile:miss-1', 'https://example.com/miss-1', {
      fetchImpl: mockFetch,
    });
    // Allow hydration microtask to complete
    await new Promise((r) => setTimeout(r, 10));

    getSpy.mockClear();

    // Second miss on an unknown key should bypass readL2() completely (<0.01ms)
    const buf = await cachedFetchArrayBuffer('tile:miss-2', 'https://example.com/miss-2', {
      fetchImpl: mockFetch,
    });
    expect(buf.byteLength).toBe(3);
    expect(getSpy).not.toHaveBeenCalled();
  });
});

describe('frameMonitor & yieldToMain', () => {
  const g = globalThis as unknown as { window?: Record<string, unknown> };
  const prevWin = g.window;

  afterEach(() => {
    if (prevWin === undefined) {
      delete g.window;
    } else {
      g.window = prevWin;
    }
  });

  it('steps down DPR after 6 consecutive slow frames in auto profile and restores at >= 55fps', () => {
    const onStepDownDpr = vi.fn();
    const onRestoreDpr = vi.fn();
    const monitor = new FrameSmoothnessMonitor({
      profile: 'auto',
      basePixelRatio: 2.25,
      onStepDownDpr,
      onRestoreDpr,
    });

    // 5 slow frames should not trigger yet
    for (let i = 0; i < 5; i += 1) {
      monitor.recordFrameDelta(25);
    }
    expect(onStepDownDpr).not.toHaveBeenCalled();

    // 6th slow frame steps down 2.25 -> 2.0
    monitor.recordFrameDelta(25);
    expect(onStepDownDpr).toHaveBeenCalledWith(2.0);
    expect(monitor.getCurrentPixelRatio()).toBe(2.0);

    // Step down again -> 1.75 -> 1.5, and floor at 1.5
    for (let i = 0; i < 6; i += 1) monitor.recordFrameDelta(28);
    expect(monitor.getCurrentPixelRatio()).toBe(1.75);
    for (let i = 0; i < 6; i += 1) monitor.recordFrameDelta(28);
    expect(monitor.getCurrentPixelRatio()).toBe(1.5);
    for (let i = 0; i < 6; i += 1) monitor.recordFrameDelta(28);
    expect(monitor.getCurrentPixelRatio()).toBe(1.5);

    // Sustained >= 55fps (<= 18.2ms) restores smoothly
    for (let i = 0; i < 18; i += 1) {
      monitor.recordFrameDelta(16.6);
    }
    expect(onRestoreDpr).toHaveBeenCalledWith(1.75);
    expect(monitor.getCurrentPixelRatio()).toBe(1.75);
  });

  it('does not step down DPR when profile is ultra or battery', () => {
    const onStepDownDpr = vi.fn();
    const ultra = new FrameSmoothnessMonitor({
      profile: 'ultra',
      basePixelRatio: 3.0,
      onStepDownDpr,
    });
    for (let i = 0; i < 10; i += 1) ultra.recordFrameDelta(30);
    expect(onStepDownDpr).not.toHaveBeenCalled();
  });

  it('yieldToMain uses scheduler.yield when available and falls back to setTimeout', async () => {
    const yieldSpy = vi.fn(async () => undefined);
    g.window = { scheduler: { yield: yieldSpy } };
    await yieldToMain();
    expect(yieldSpy).toHaveBeenCalledTimes(1);

    delete g.window;
    await expect(yieldToMain()).resolves.toBeUndefined();
  });
});

describe('gestureEngine computeDoubleTapDragZoomDelta', () => {
  it('maps downward drag to zoom-in, upward drag to zoom-out, and clamps spikes', () => {
    expect(computeDoubleTapDragZoomDelta(0)).toBe(0);
    expect(computeDoubleTapDragZoomDelta(Number.NaN)).toBe(0);
    expect(computeDoubleTapDragZoomDelta(50)).toBeCloseTo(0.6, 5);
    expect(computeDoubleTapDragZoomDelta(-50)).toBeCloseTo(-0.6, 5);
    expect(computeDoubleTapDragZoomDelta(1000)).toBe(1.5);
    expect(computeDoubleTapDragZoomDelta(-1000)).toBe(-1.5);
  });
});

describe('winterStyle cartographic clarity', () => {
  it('configures semantic POI colors, calm macro minzooms, difficulty-keyed run labels, and distinct lifts', () => {
    const lightStyle = buildWinterStyle({ theme: 'light', basemapMode: 'topo' });
    const darkStyle = buildWinterStyle({ theme: 'dark', basemapMode: 'night' });

    const byId = (style: ReturnType<typeof buildWinterStyle>, id: string) =>
      style.layers.find((l) => l.id === id);

    // Road minzooms raised to 12.6
    expect(byId(lightStyle, 'base-roads-casing')?.minzoom).toBe(12.6);
    expect(byId(lightStyle, 'base-roads-core')?.minzoom).toBe(12.6);

    // Run arrows enlarged to 14px
    const arrows = byId(lightStyle, 'osm-runs-arrows') as { layout?: Record<string, unknown> };
    expect(arrows?.layout?.['text-size']).toBe(14);

    // Run labels difficulty-keyed ink + 2.6px halo + padding 12
    const lightLabels = byId(lightStyle, 'osm-runs-labels') as {
      layout?: Record<string, unknown>;
      paint?: Record<string, unknown>;
    };
    expect(Number(lightLabels?.layout?.['text-padding'])).toBeGreaterThanOrEqual(12);
    expect(Number(lightLabels?.paint?.['text-halo-width'])).toBeGreaterThanOrEqual(2.6);
    const lightColorStr = JSON.stringify(lightLabels?.paint?.['text-color']);
    expect(lightColorStr).toContain('#14693D');
    expect(lightColorStr).toContain('#155299');
    expect(lightColorStr).toContain('#B91C1C');
    expect(lightColorStr).toContain('#0B0D10');
    expect(lightColorStr).toContain('#9A6B04');

    const darkLabels = byId(darkStyle, 'osm-runs-labels') as {
      paint?: Record<string, unknown>;
    };
    const darkColorStr = JSON.stringify(darkLabels?.paint?.['text-color']);
    expect(darkColorStr).toContain('#4ADE80');
    expect(darkColorStr).toContain('#60A5FA');
    expect(darkColorStr).toContain('#F87171');
    expect(darkColorStr).toContain('#F8FAFC');
    expect(darkColorStr).toContain('#FBBF24');

    // Semantic POI dot colors
    const pois = byId(lightStyle, 'osm-mountain-pois-circle') as {
      paint?: Record<string, unknown>;
    };
    const poiColorStr = JSON.stringify(pois?.paint?.['circle-color']);
    expect(poiColorStr).toContain('#1F7A4C');
    expect(poiColorStr).toContain('#B91C1C');
    expect(poiColorStr).toContain('#1D5FA8');
    expect(poiColorStr).toContain('#475569');

    // Lifts distinct from black runs
    const lifts = byId(lightStyle, 'osm-lifts-line') as {
      paint?: Record<string, unknown>;
    };
    expect(lifts?.paint?.['line-dasharray']).toBeUndefined();
    expect(byId(lightStyle, 'osm-lifts-pylons')).toBeDefined();
    expect(JSON.stringify(lifts?.paint?.['line-color'])).toContain('#334155');
  });
});
