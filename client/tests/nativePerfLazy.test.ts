import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cachedFetchArrayBuffer,
  clearLazyTileCache,
  getLazyTileCacheStats,
  resetLazyTileCacheForTests,
} from '../src/lib/lazyTileCache';
import {
  getNativePlatform,
  hapticImpact,
  hapticNotification,
  hapticSelection,
  hideNativeSplashScreen,
  isNativePlatform,
  subscribeNativeAppLifecycle,
  subscribeNativeNetwork,
  syncNativeStatusBar,
} from '../src/lib/nativeBridge';
import {
  loadRenderProfile,
  resolveRenderConfig,
  saveRenderProfile,
} from '../src/lib/renderProfile';

describe('lazyTileCache', () => {
  beforeEach(() => {
    resetLazyTileCacheForTests();
  });

  it('deduplicates concurrent fetches and serves L1 hits with zero extra network calls', async () => {
    let calls = 0;
    const mockFetch = (async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 10));
      return new Response(new Uint8Array([1, 2, 3, 4]).buffer, { status: 200 });
    }) as typeof fetch;

    const results = await Promise.all([
      cachedFetchArrayBuffer('tile:1/2/3', 'https://example.com/1/2/3', { fetchImpl: mockFetch }),
      cachedFetchArrayBuffer('tile:1/2/3', 'https://example.com/1/2/3', { fetchImpl: mockFetch }),
      cachedFetchArrayBuffer('tile:1/2/3', 'https://example.com/1/2/3', { fetchImpl: mockFetch }),
      cachedFetchArrayBuffer('tile:1/2/3', 'https://example.com/1/2/3', { fetchImpl: mockFetch }),
    ]);

    expect(calls).toBe(1);
    expect(results).toHaveLength(4);
    expect(results[0].byteLength).toBe(4);

    // Subsequent sequential call hits L1 RAM
    const second = await cachedFetchArrayBuffer('tile:1/2/3', 'https://example.com/1/2/3', {
      fetchImpl: mockFetch,
    });
    expect(calls).toBe(1);
    expect(second.byteLength).toBe(4);

    const stats = await getLazyTileCacheStats();
    expect(stats.entries).toBe(1);
    expect(stats.totalBytes).toBe(4);

    await clearLazyTileCache();
    const afterClear = await getLazyTileCacheStats();
    expect(afterClear.entries).toBe(0);
  });

  it('falls back to cached tile bytes when network is offline', async () => {
    const okFetch = (async () =>
      new Response(new Uint8Array([9, 8, 7]).buffer, { status: 200 })) as typeof fetch;

    await cachedFetchArrayBuffer('tile:stale', 'https://example.com/stale', {
      fetchImpl: okFetch,
      ttlMs: -10,
    });

    const failingFetch = (async () => {
      throw new Error('Offline');
    }) as typeof fetch;

    const recovered = await cachedFetchArrayBuffer('tile:stale', 'https://example.com/stale', {
      fetchImpl: failingFetch,
    });
    expect(new Uint8Array(recovered)).toEqual(new Uint8Array([9, 8, 7]));
  });
});

describe('renderProfile', () => {
  const g = globalThis as unknown as { window?: { localStorage?: Storage } };
  const prevWin = g.window;

  beforeEach(() => {
    const mem = new Map<string, string>();
    g.window = {
      localStorage: {
        get length() {
          return mem.size;
        },
        clear: () => mem.clear(),
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => {
          mem.set(k, String(v));
        },
        removeItem: (k: string) => {
          mem.delete(k);
        },
        key: (i: number) => Array.from(mem.keys())[i] ?? null,
      },
    };
  });

  afterEach(() => {
    if (prevWin === undefined) {
      delete g.window;
    } else {
      g.window = prevWin;
    }
  });

  it('resolves auto, ultra, and battery profiles with DPR caps and Save-Data respect', () => {
    const autoMobile = resolveRenderConfig('auto', {
      devicePixelRatio: 3,
      isNativeOrMobile: true,
      saveData: false,
    });
    expect(autoMobile.pixelRatio).toBe(2.25);
    expect(autoMobile.enable3DBuildings).toBe(true);
    expect(autoMobile.fineContours).toBe(true);

    const autoSaveData = resolveRenderConfig('auto', {
      devicePixelRatio: 3,
      isNativeOrMobile: true,
      saveData: true,
    });
    expect(autoSaveData.pixelRatio).toBe(1.5);
    expect(autoSaveData.enable3DBuildings).toBe(false);

    const ultra = resolveRenderConfig('ultra', { devicePixelRatio: 3 });
    expect(ultra.pixelRatio).toBe(3);
    expect(ultra.maxTileCacheSize).toBe(220);

    const battery = resolveRenderConfig('battery', { devicePixelRatio: 3 });
    expect(battery.pixelRatio).toBe(1.5);
    expect(battery.enable3DBuildings).toBe(false);
    expect(battery.fineContours).toBe(false);
  });

  it('persists profile selection to localStorage', () => {
    expect(loadRenderProfile()).toBe('auto');
    saveRenderProfile('ultra');
    expect(loadRenderProfile()).toBe('ultra');
  });
});

describe('nativeBridge', () => {
  const win = globalThis as unknown as { window?: Record<string, unknown> };
  const prevWin = win.window;

  beforeEach(() => {
    if (!win.window) {
      win.window = {};
    }
  });

  afterEach(() => {
    if (win.window) {
      delete (win.window as Record<string, unknown>).Capacitor;
    }
    if (!prevWin) {
      delete win.window;
    }
  });

  it('safely falls back to web mode when Capacitor runtime is absent', () => {
    expect(isNativePlatform()).toBe(false);
    expect(getNativePlatform()).toBe('web');
    expect(() => hapticImpact('medium')).not.toThrow();
    expect(() => hapticSelection()).not.toThrow();
    expect(() => hapticNotification('success')).not.toThrow();
    expect(() => syncNativeStatusBar('dark', false)).not.toThrow();
    expect(() => hideNativeSplashScreen()).not.toThrow();
  });

  it('dispatches Haptics, StatusBar, SplashScreen, Network, and App plugins when Capacitor is present', () => {
    const impact = vi.fn(async () => undefined);
    const selectionChanged = vi.fn(async () => undefined);
    const setOverlaysWebView = vi.fn(async () => undefined);
    const setStyle = vi.fn(async () => undefined);
    const hide = vi.fn(async () => undefined);
    const addNetListener = vi.fn(() => ({ remove: vi.fn() }));
    const addAppListener = vi.fn(() => ({ remove: vi.fn() }));

    (win.window as Record<string, unknown>).Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => 'ios',
      Plugins: {
        Haptics: { impact, selectionChanged },
        StatusBar: { setOverlaysWebView, setStyle },
        SplashScreen: { hide },
        Network: {
          getStatus: async () => ({ connected: true, connectionType: 'wifi' }),
          addListener: addNetListener,
        },
        App: {
          addListener: addAppListener,
        },
      },
    };

    expect(isNativePlatform()).toBe(true);
    expect(getNativePlatform()).toBe('ios');

    hapticImpact('heavy');
    expect(impact).toHaveBeenCalledWith({ style: 'HEAVY' });

    hapticSelection();
    expect(selectionChanged).toHaveBeenCalled();

    syncNativeStatusBar('dark', false);
    expect(setOverlaysWebView).toHaveBeenCalledWith({ overlay: true });
    expect(setStyle).toHaveBeenCalledWith({ style: 'DARK' });

    hideNativeSplashScreen();
    expect(hide).toHaveBeenCalledWith({ fadeOutDuration: 220 });

    const unsubNet = subscribeNativeNetwork(() => undefined);
    expect(addNetListener).toHaveBeenCalled();
    unsubNet();

    const unsubApp = subscribeNativeAppLifecycle({
      onStateChange: () => undefined,
      onBackButton: () => undefined,
      onUrlOpen: () => undefined,
    });
    expect(addAppListener).toHaveBeenCalledTimes(3);
    unsubApp();
  });
});
