import { useCallback, useEffect, useRef, useState } from 'react';
import {
  extractDeviceCompassHeading,
  normalizeHeadingDeg,
  shortestAngleDeltaDeg,
  smoothHeadingDeg,
} from '../lib/compassService';

export type CompassPermissionState = 'idle' | 'granted' | 'denied' | 'unsupported';
export type CompassSensorSource = 'magnetometer' | 'gps' | 'route' | 'none';

interface UseDeviceCompassOptions {
  enabled: boolean;
  gpsHeadingDeg?: number | null;
  fallbackBearingDeg?: number | null;
}

export interface UseDeviceCompassResult {
  effectiveHeadingDeg: number | null;
  magnetometerHeadingDeg: number | null;
  sensorSource: CompassSensorSource;
  permissionState: CompassPermissionState;
  requestCompassAccess: () => Promise<boolean>;
}

interface OrientationEventWithCompass extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
}

interface DeviceOrientationConstructorWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

function getScreenOrientationAngle(): number {
  if (typeof window === 'undefined') return 0;
  const angle = window.screen?.orientation?.angle;
  return typeof angle === 'number' && Number.isFinite(angle) ? angle : 0;
}

export function useDeviceCompass({
  enabled,
  gpsHeadingDeg = null,
  fallbackBearingDeg = null,
}: UseDeviceCompassOptions): UseDeviceCompassResult {
  const [magnetometerHeadingDeg, setMagnetometerHeadingDeg] = useState<number | null>(null);
  const [permissionState, setPermissionState] = useState<CompassPermissionState>('idle');
  const lastSmoothedRef = useRef<number | null>(null);
  const lastStateHeadingRef = useRef<number | null>(null);
  const lastStateUpdateAtRef = useRef<number>(0);
  const lastCssHeadingRef = useRef<number | null>(null);
  const rafIdRef = useRef<number | null>(null);

  const requestCompassAccess = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || typeof window.DeviceOrientationEvent === 'undefined') {
      setPermissionState('unsupported');
      return false;
    }

    const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationConstructorWithPermission;
    if (typeof ctor.requestPermission === 'function') {
      try {
        const result = await ctor.requestPermission();
        if (result === 'granted') {
          setPermissionState('granted');
          return true;
        }
        setPermissionState('denied');
        return false;
      } catch {
        setPermissionState('denied');
        return false;
      }
    }

    setPermissionState('granted');
    return true;
  }, []);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    if (typeof window === 'undefined' || typeof window.DeviceOrientationEvent === 'undefined') {
      setPermissionState((prev) => (prev === 'idle' ? 'unsupported' : prev));
      return;
    }

    const handleOrientation = (ev: Event) => {
      const orient = ev as OrientationEventWithCompass;
      const rawHeading = extractDeviceCompassHeading(
        {
          webkitCompassHeading: orient.webkitCompassHeading,
          alpha: orient.alpha,
          absolute: orient.absolute,
        },
        getScreenOrientationAngle(),
      );
      if (rawHeading === null) return;

      const smoothed = smoothHeadingDeg(lastSmoothedRef.current, rawHeading, 0.22);
      if (
        lastSmoothedRef.current !== null &&
        Math.abs(shortestAngleDeltaDeg(lastSmoothedRef.current, smoothed)) < 0.5
      ) {
        return;
      }
      lastSmoothedRef.current = smoothed;
      const rounded = Math.round(smoothed);

      if (lastCssHeadingRef.current !== rounded && typeof document !== 'undefined') {
        lastCssHeadingRef.current = rounded;
        if (rafIdRef.current !== null) {
          window.cancelAnimationFrame(rafIdRef.current);
        }
        rafIdRef.current = window.requestAnimationFrame(() => {
          rafIdRef.current = null;
          document.documentElement.style.setProperty('--alpine-compass-heading', `${-rounded}deg`);
        });
      }

      const now = performance.now();
      const isFirst = lastStateHeadingRef.current === null;
      const deltaOk =
        isFirst || Math.abs(shortestAngleDeltaDeg(lastStateHeadingRef.current!, smoothed)) >= 3.0;
      const intervalOk = isFirst || now - lastStateUpdateAtRef.current >= 160;

      if (deltaOk && intervalOk) {
        lastStateHeadingRef.current = smoothed;
        lastStateUpdateAtRef.current = now;
        setMagnetometerHeadingDeg(rounded);
      }
      setPermissionState((prev) => (prev === 'idle' ? 'granted' : prev));
    };

    window.addEventListener('deviceorientationabsolute', handleOrientation);
    window.addEventListener('deviceorientation', handleOrientation);

    return () => {
      window.removeEventListener('deviceorientationabsolute', handleOrientation);
      window.removeEventListener('deviceorientation', handleOrientation);
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [enabled]);

  let effectiveHeadingDeg: number | null = null;
  let sensorSource: CompassSensorSource = 'none';

  if (typeof magnetometerHeadingDeg === 'number' && Number.isFinite(magnetometerHeadingDeg)) {
    effectiveHeadingDeg = normalizeHeadingDeg(magnetometerHeadingDeg);
    sensorSource = 'magnetometer';
  } else if (typeof gpsHeadingDeg === 'number' && Number.isFinite(gpsHeadingDeg)) {
    effectiveHeadingDeg = normalizeHeadingDeg(gpsHeadingDeg);
    sensorSource = 'gps';
  } else if (typeof fallbackBearingDeg === 'number' && Number.isFinite(fallbackBearingDeg)) {
    effectiveHeadingDeg = normalizeHeadingDeg(fallbackBearingDeg);
    sensorSource = 'route';
  }

  return {
    effectiveHeadingDeg,
    magnetometerHeadingDeg,
    sensorSource,
    permissionState,
    requestCompassAccess,
  };
}
