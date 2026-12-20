import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeHeadingDeg } from '../lib/compassService';
import {
  getCurrentNativePosition,
  watchNativePosition,
  type NativePositionSample,
} from '../lib/nativeBridge';

export interface UserGpsPosition {
  lng: number;
  lat: number;
  elevationM: number;
  bearingDeg: number;
  accuracyM: number;
  speedKmh: number;
  timestampMs: number;
}

export type UserLocationStatus = 'idle' | 'locating' | 'active' | 'denied' | 'unavailable';

interface UseUserLocationOptions {
  fallbackElevationM: number;
  compassHeadingDeg?: number | null;
  onLocateFocus?: (pos: UserGpsPosition) => void;
}

export interface UseUserLocationResult {
  position: UserGpsPosition | null;
  status: UserLocationStatus;
  following: boolean;
  locateMe: () => void;
  stopFollowing: () => void;
}

export function useUserLocation({
  fallbackElevationM,
  compassHeadingDeg = null,
  onLocateFocus,
}: UseUserLocationOptions): UseUserLocationResult {
  const [rawPos, setRawPos] = useState<Omit<UserGpsPosition, 'bearingDeg'> & { gpsHeadingDeg: number | null } | null>(null);
  const [status, setStatus] = useState<UserLocationStatus>(() =>
    typeof navigator !== 'undefined' && 'geolocation' in navigator ? 'idle' : 'unavailable',
  );
  const [following, setFollowing] = useState(false);

  const fallbackElevRef = useRef(fallbackElevationM);
  fallbackElevRef.current = fallbackElevationM;
  const compassHeadingRef = useRef(compassHeadingDeg);
  compassHeadingRef.current = compassHeadingDeg;
  const onLocateFocusRef = useRef(onLocateFocus);
  onLocateFocusRef.current = onLocateFocus;
  const watchStopRef = useRef<(() => void) | null>(null);

  const toUserPosition = useCallback(
    (
      pos: NativePositionSample,
    ): Omit<UserGpsPosition, 'bearingDeg'> & { gpsHeadingDeg: number | null } => {
      const elev =
        typeof pos.coords.altitude === 'number' && Number.isFinite(pos.coords.altitude)
          ? Math.round(pos.coords.altitude)
          : fallbackElevRef.current;
      const speedMs =
        typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed)
          ? Math.max(0, pos.coords.speed)
          : 0;
      const gpsHeading =
        speedMs >= 1 &&
        typeof pos.coords.heading === 'number' &&
        Number.isFinite(pos.coords.heading)
          ? Math.round(normalizeHeadingDeg(pos.coords.heading))
          : null;
      const accuracyM =
        typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)
          ? Math.max(5, Math.round(pos.coords.accuracy))
          : 25;

      return {
        lng: pos.coords.longitude,
        lat: pos.coords.latitude,
        elevationM: elev,
        accuracyM,
        speedKmh: Math.round(speedMs * 3.6),
        gpsHeadingDeg: gpsHeading,
        timestampMs: pos.timestamp || Date.now(),
      };
    },
    [],
  );

  const startWatch = useCallback(() => {
    if (typeof navigator === 'undefined') {
      setStatus('unavailable');
      return;
    }
    if (watchStopRef.current !== null) return;

    watchStopRef.current = watchNativePosition(
      (geo) => {
        setRawPos(toUserPosition(geo));
        setStatus('active');
      },
      (err) => {
        if (err.code === 1) {
          setStatus('denied');
          setFollowing(false);
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 4000,
        timeout: 12000,
      },
    );
  }, [toUserPosition]);

  useEffect(() => {
    startWatch();
    return () => {
      if (watchStopRef.current) {
        watchStopRef.current();
        watchStopRef.current = null;
      }
    };
  }, [startWatch]);

  const fusedBearing =
    rawPos?.gpsHeadingDeg ??
    (typeof compassHeadingDeg === 'number' && Number.isFinite(compassHeadingDeg)
      ? Math.round(normalizeHeadingDeg(compassHeadingDeg))
      : 0);

  const position: UserGpsPosition | null = rawPos
    ? {
        lng: rawPos.lng,
        lat: rawPos.lat,
        elevationM: rawPos.elevationM,
        bearingDeg: fusedBearing,
        accuracyM: rawPos.accuracyM,
        speedKmh: rawPos.speedKmh,
        timestampMs: rawPos.timestampMs,
      }
    : null;

  const locateMe = useCallback(() => {
    if (typeof navigator === 'undefined') {
      setStatus('unavailable');
      return;
    }

    setFollowing(true);
    if (position) {
      onLocateFocusRef.current?.(position);
    } else {
      setStatus('locating');
    }

    startWatch();
    void getCurrentNativePosition({
      enableHighAccuracy: true,
      maximumAge: 4000,
      timeout: 10000,
    })
      .then((geo) => {
        const nextRaw = toUserPosition(geo);
        setRawPos(nextRaw);
        setStatus('active');
        const bearingDeg =
          nextRaw.gpsHeadingDeg ??
          (typeof compassHeadingRef.current === 'number' &&
          Number.isFinite(compassHeadingRef.current)
            ? Math.round(normalizeHeadingDeg(compassHeadingRef.current))
            : 0);
        onLocateFocusRef.current?.({
          lng: nextRaw.lng,
          lat: nextRaw.lat,
          elevationM: nextRaw.elevationM,
          bearingDeg,
          accuracyM: nextRaw.accuracyM,
          speedKmh: nextRaw.speedKmh,
          timestampMs: nextRaw.timestampMs,
        });
      })
      .catch((err) => {
        const code = typeof err === 'object' && err !== null && 'code' in err ? Number((err as { code?: unknown }).code) : 0;
        if (code === 1) {
          setStatus('denied');
          setFollowing(false);
        }
      });
  }, [position, startWatch, toUserPosition]);

  const stopFollowing = useCallback(() => {
    setFollowing(false);
  }, []);

  return {
    position,
    status,
    following,
    locateMe,
    stopFollowing,
  };
}
