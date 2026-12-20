export type NativePlatform = 'ios' | 'android' | 'web';

export interface NativeNetworkState {
  connected: boolean;
  connectionType: string;
  saveData: boolean;
}

export interface NativePositionCoords {
  latitude: number;
  longitude: number;
  altitude?: number | null;
  speed?: number | null;
  heading?: number | null;
  accuracy?: number | null;
}

export interface NativePositionSample {
  coords: NativePositionCoords;
  timestamp: number;
}

interface CapacitorPluginHandle {
  remove: () => Promise<void> | void;
}

interface CapacitorRuntime {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    Haptics?: {
      impact?: (opts: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<void>;
      selectionChanged?: () => Promise<void>;
      notification?: (opts: { type: 'SUCCESS' | 'WARNING' | 'ERROR' }) => Promise<void>;
    };
    StatusBar?: {
      setOverlaysWebView?: (opts: { overlay: boolean }) => Promise<void>;
      setStyle?: (opts: { style: 'DARK' | 'LIGHT' }) => Promise<void>;
    };
    SplashScreen?: {
      hide?: (opts?: { fadeOutDuration?: number }) => Promise<void>;
    };
    Network?: {
      getStatus?: () => Promise<{ connected?: boolean; connectionType?: string }>;
      addListener?: (
        event: 'networkStatusChange',
        cb: (status: { connected?: boolean; connectionType?: string }) => void,
      ) => Promise<CapacitorPluginHandle> | CapacitorPluginHandle;
    };
    App?: {
      addListener?: (
        event: string,
        cb: (payload: Record<string, unknown>) => void,
      ) => Promise<CapacitorPluginHandle> | CapacitorPluginHandle;
    };
    Geolocation?: {
      requestPermissions?: () => Promise<unknown>;
      getCurrentPosition?: (opts?: Record<string, unknown>) => Promise<NativePositionSample>;
      watchPosition?: (
        opts: Record<string, unknown>,
        cb: (position: NativePositionSample | null, err?: { message?: string; code?: number }) => void,
      ) => Promise<string> | string;
      clearWatch?: (opts: { id: string }) => Promise<void>;
    };
  };
}

function getCap(): CapacitorRuntime | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { Capacitor?: CapacitorRuntime }).Capacitor ?? null;
}

export function isNativePlatform(): boolean {
  const cap = getCap();
  if (!cap) return false;
  if (typeof cap.isNativePlatform === 'function') {
    return Boolean(cap.isNativePlatform());
  }
  const p = cap.getPlatform?.();
  return p === 'ios' || p === 'android';
}

export function getNativePlatform(): NativePlatform {
  const cap = getCap();
  const p = cap?.getPlatform?.();
  if (p === 'ios' || p === 'android') return p;
  return 'web';
}

export function hapticImpact(style: 'light' | 'medium' | 'heavy' = 'light'): void {
  const haptics = getCap()?.Plugins?.Haptics;
  if (!haptics?.impact) return;
  const mapped = style === 'heavy' ? 'HEAVY' : style === 'medium' ? 'MEDIUM' : 'LIGHT';
  void haptics.impact({ style: mapped }).catch(() => undefined);
}

export function hapticSelection(): void {
  const haptics = getCap()?.Plugins?.Haptics;
  if (!haptics?.selectionChanged) return;
  void haptics.selectionChanged().catch(() => undefined);
}

export function hapticNotification(type: 'success' | 'warning' | 'error' = 'success'): void {
  const haptics = getCap()?.Plugins?.Haptics;
  if (!haptics?.notification) return;
  const mapped = type === 'error' ? 'ERROR' : type === 'warning' ? 'WARNING' : 'SUCCESS';
  void haptics.notification({ type: mapped }).catch(() => undefined);
}

export function syncNativeStatusBar(theme: 'light' | 'dark', isSatellite = false): void {
  if (!isNativePlatform()) return;
  const sb = getCap()?.Plugins?.StatusBar;
  if (!sb) return;
  void sb.setOverlaysWebView?.({ overlay: true }).catch(() => undefined);
  // DARK = light text for dark backgrounds; LIGHT = dark text for light backgrounds
  const useLightText = theme === 'dark' || isSatellite;
  void sb.setStyle?.({ style: useLightText ? 'DARK' : 'LIGHT' }).catch(() => undefined);
}

let splashHidden = false;
export function hideNativeSplashScreen(): void {
  if (splashHidden || !isNativePlatform()) return;
  const splash = getCap()?.Plugins?.SplashScreen;
  if (!splash?.hide) return;
  splashHidden = true;
  void splash.hide({ fadeOutDuration: 220 }).catch(() => undefined);
}

function readNavigatorSaveData(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
  return Boolean(conn?.saveData);
}

export function subscribeNativeNetwork(
  onChange: (state: NativeNetworkState) => void,
): () => void {
  let active = true;
  let handle: CapacitorPluginHandle | null = null;
  const networkPlugin = getCap()?.Plugins?.Network;

  const emit = (connected: boolean, connectionType: string) => {
    if (!active) return;
    const saveData = readNavigatorSaveData() || connectionType === 'cellular';
    onChange({ connected, connectionType, saveData });
  };

  if (networkPlugin?.getStatus) {
    void networkPlugin
      .getStatus()
      .then((s) => emit(s.connected !== false, s.connectionType || 'wifi'))
      .catch(() => undefined);
  } else if (typeof navigator !== 'undefined') {
    emit(navigator.onLine !== false, 'wifi');
  }

  if (networkPlugin?.addListener) {
    const maybe = networkPlugin.addListener('networkStatusChange', (s) => {
      emit(s.connected !== false, s.connectionType || 'unknown');
    });
    if (maybe && typeof (maybe as Promise<CapacitorPluginHandle>).then === 'function') {
      void (maybe as Promise<CapacitorPluginHandle>).then((h) => {
        if (!active) {
          void h.remove?.();
        } else {
          handle = h;
        }
      });
    } else if (maybe) {
      handle = maybe as CapacitorPluginHandle;
    }
  }

  const onOnline = () => emit(true, 'wifi');
  const onOffline = () => emit(false, 'none');
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
  }

  return () => {
    active = false;
    void handle?.remove?.();
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    }
  };
}

export function subscribeNativeAppLifecycle(handlers: {
  onStateChange?: (isActive: boolean) => void;
  onBackButton?: () => void;
  onUrlOpen?: (url: string) => void;
}): () => void {
  let active = true;
  const handles: CapacitorPluginHandle[] = [];
  const appPlugin = getCap()?.Plugins?.App;

  const registerCap = (
    event: string,
    cb: (payload: Record<string, unknown>) => void,
  ) => {
    if (!appPlugin?.addListener) return;
    const maybe = appPlugin.addListener(event, cb);
    if (maybe && typeof (maybe as Promise<CapacitorPluginHandle>).then === 'function') {
      void (maybe as Promise<CapacitorPluginHandle>).then((h) => {
        if (!active) {
          void h.remove?.();
        } else {
          handles.push(h);
        }
      });
    } else if (maybe) {
      handles.push(maybe as CapacitorPluginHandle);
    }
  };

  if (handlers.onStateChange) {
    registerCap('appStateChange', (payload) => {
      handlers.onStateChange?.(Boolean(payload.isActive));
    });
  }
  if (handlers.onBackButton) {
    registerCap('backButton', () => {
      handlers.onBackButton?.();
    });
  }
  if (handlers.onUrlOpen) {
    registerCap('appUrlOpen', (payload) => {
      if (typeof payload.url === 'string' && payload.url) {
        handlers.onUrlOpen?.(payload.url);
      }
    });
  }

  const onVis = () => {
    if (typeof document !== 'undefined') {
      handlers.onStateChange?.(!document.hidden);
    }
  };
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', onVis);
  }

  return () => {
    active = false;
    for (const h of handles) {
      void h.remove?.();
    }
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', onVis);
    }
  };
}

export async function getCurrentNativePosition(
  options: PositionOptions = { enableHighAccuracy: true, maximumAge: 4000, timeout: 10000 },
): Promise<NativePositionSample> {
  const geo = getCap()?.Plugins?.Geolocation;
  if (isNativePlatform() && geo?.getCurrentPosition) {
    await geo.requestPermissions?.().catch(() => undefined);
    return geo.getCurrentPosition({
      enableHighAccuracy: options.enableHighAccuracy ?? true,
      maximumAge: options.maximumAge ?? 4000,
      timeout: options.timeout ?? 10000,
    });
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new Error('Geolocation unavailable');
  }

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          coords: {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            altitude: pos.coords.altitude,
            speed: pos.coords.speed,
            heading: pos.coords.heading,
            accuracy: pos.coords.accuracy,
          },
          timestamp: pos.timestamp || Date.now(),
        }),
      reject,
      options,
    );
  });
}

export function watchNativePosition(
  onSuccess: (sample: NativePositionSample) => void,
  onError: (err: { code?: number; message?: string }) => void,
  options: PositionOptions = { enableHighAccuracy: true, maximumAge: 4000, timeout: 12000 },
): () => void {
  const geo = getCap()?.Plugins?.Geolocation;
  if (isNativePlatform() && geo?.watchPosition) {
    let cancelled = false;
    let watchId: string | null = null;
    void (async () => {
      await geo.requestPermissions?.().catch(() => undefined);
      if (cancelled) return;
      const id = await geo.watchPosition?.(
        {
          enableHighAccuracy: options.enableHighAccuracy ?? true,
          maximumAge: options.maximumAge ?? 4000,
          timeout: options.timeout ?? 12000,
        },
        (pos, err) => {
          if (cancelled) return;
          if (err) {
            onError(err);
            return;
          }
          if (pos) onSuccess(pos);
        },
      );
      if (id) {
        if (cancelled) {
          void geo.clearWatch?.({ id });
        } else {
          watchId = id;
        }
      }
    })();
    return () => {
      cancelled = true;
      if (watchId) {
        void geo.clearWatch?.({ id: watchId });
        watchId = null;
      }
    };
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return () => undefined;
  }

  const webWatchId = navigator.geolocation.watchPosition(
    (pos) =>
      onSuccess({
        coords: {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          altitude: pos.coords.altitude,
          speed: pos.coords.speed,
          heading: pos.coords.heading,
          accuracy: pos.coords.accuracy,
        },
        timestamp: pos.timestamp || Date.now(),
      }),
    (err) =>
      onError({
        code: err.code === err.PERMISSION_DENIED ? 1 : 2,
        message: err.message,
      }),
    options,
  );

  return () => {
    navigator.geolocation.clearWatch(webWatchId);
  };
}
