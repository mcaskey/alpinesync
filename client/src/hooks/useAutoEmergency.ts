import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildSosPayload, type SosPayload } from '@alpinesync/core';
import type { ActiveMountainInfo } from '../components/TopBar';
import type { UserGpsPosition } from './useUserLocation';
import {
  countArmedSafetyGuards,
  detectSquadEmergencies,
  evaluateBatteryEmergency,
  evaluateImpactEvent,
  evaluateLastLiftReturn,
  evaluateSlopeImmobility,
  findNearestOsmTrailName,
  haversineMeters,
  loadAutoSafetySettings,
  saveAutoSafetySettings,
  shouldConfirmFallAfterImmobility,
  type AutoEmergencyAlert,
  type AutoSafetySettings,
} from '../lib/emergencyEngine';
import { hapticNotification, hapticSelection } from '../lib/nativeBridge';
import type { RenderQualityProfile } from '../lib/renderProfile';
import {
  acquireScreenWakeLock,
  playCheckInChirp,
  releaseScreenWakeLock,
  startRescueWhistle,
  stopRescueWhistle,
} from '../lib/rescueAudio';
import type { GroupStateSnapshot } from '../lib/socialService';
import type { OsmTopologyGraph } from '../map/liveOsmRouter';

export type MotionPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';

export interface ActiveSafetyCheckIn {
  kind: 'crash' | 'immobility' | 'test_crash';
  reasonLabel: string;
  remainingSec: number;
  totalSec: number;
  isTest: boolean;
  lat: number;
  lng: number;
  elevationM: number;
}

export interface BatteryTelemetry {
  levelPct: number;
  charging: boolean;
}

interface UseAutoEmergencyOptions {
  activeMountain: ActiveMountainInfo;
  userPosition: UserGpsPosition | null;
  osmGraph: OsmTopologyGraph;
  squadGroupState: GroupStateSnapshot | null;
  selfUserId: string | null;
  hasActiveSquad: boolean;
  renderProfile: RenderQualityProfile;
  onChangeRenderProfile: (profile: RenderQualityProfile) => void;
  onOpenSosWithPayload: (payload: SosPayload) => void;
  onShareSosPinToSquad: (payload: SosPayload) => void;
  onShareLowBatteryPinToSquad: (lat: number, lng: number, elev: number, levelPct: number) => void;
}

export function useAutoEmergency({
  activeMountain,
  userPosition,
  osmGraph,
  squadGroupState,
  selfUserId,
  hasActiveSquad,
  renderProfile,
  onChangeRenderProfile,
  onOpenSosWithPayload,
  onShareSosPinToSquad,
  onShareLowBatteryPinToSquad,
}: UseAutoEmergencyOptions) {
  const [settings, setSettings] = useState<AutoSafetySettings>(() => loadAutoSafetySettings());
  const [motionPermission, setMotionPermission] = useState<MotionPermissionState>(() => {
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) return 'unsupported';
    const dm = window.DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    return typeof dm?.requestPermission === 'function' ? 'prompt' : 'granted';
  });
  const [batteryState, setBatteryState] = useState<BatteryTelemetry | null>(null);
  const [activeCheckIn, setActiveCheckIn] = useState<ActiveSafetyCheckIn | null>(null);
  const [dismissedAlertIds, setDismissedAlertIds] = useState<Record<string, number>>({});
  const [whistleActive, setWhistleActive] = useState(false);
  const [strobeActive, setStrobeActive] = useState(false);
  const [testCompletedNotice, setTestCompletedNotice] = useState<string | null>(null);
  const [clockTickMs, setClockTickMs] = useState(() => Date.now());

  const prevSpeedSampleRef = useRef<{ speedKmh: number; atMs: number } | null>(null);
  const pendingImpactRef = useRef<{
    atMs: number;
    lat: number;
    lng: number;
    elev: number;
    reasonLabel: string;
  } | null>(null);
  const anchorPosRef = useRef<{
    lng: number;
    lat: number;
    atMs: number;
    recentMaxSpeedKmh: number;
  } | null>(null);
  const immobilitySnoozeUntilRef = useRef<number>(0);
  const autoBatterySwitchedRef = useRef(false);
  const lowBatteryPinSentRef = useRef(false);

  const userPosRef = useRef(userPosition);
  userPosRef.current = userPosition;
  const activeMountainRef = useRef(activeMountain);
  activeMountainRef.current = activeMountain;
  const osmGraphRef = useRef(osmGraph);
  osmGraphRef.current = osmGraph;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const hasActiveSquadRef = useRef(hasActiveSquad);
  hasActiveSquadRef.current = hasActiveSquad;

  const updateSettings = useCallback((patch: Partial<AutoSafetySettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveAutoSafetySettings(next);
      return next;
    });
  }, []);

  const buildCurrentSosPayload = useCallback(
    (overrideCoords?: { lat: number; lng: number; elevationM: number }): SosPayload => {
      const mtn = activeMountainRef.current;
      const pos = userPosRef.current;
      const lat = overrideCoords?.lat ?? pos?.lat ?? mtn.center[1];
      const lng = overrideCoords?.lng ?? pos?.lng ?? mtn.center[0];
      const elev = overrideCoords?.elevationM ?? pos?.elevationM ?? mtn.baseElevationM;
      const nearestTrailName = findNearestOsmTrailName(osmGraphRef.current, lng, lat);
      const payload = buildSosPayload(null, lng, lat, elev, {
        countryCode: mtn.countryCode,
        stationName: mtn.name,
        nearestTrailName,
      });
      return { ...payload, resortName: mtn.name };
    },
    [],
  );

  const beginCheckIn = useCallback(
    (kind: ActiveSafetyCheckIn['kind'], reasonLabel: string, totalSec: number, isTest = false) => {
      const mtn = activeMountainRef.current;
      const pos = userPosRef.current;
      setTestCompletedNotice(null);
      setActiveCheckIn({
        kind,
        reasonLabel,
        remainingSec: totalSec,
        totalSec,
        isTest,
        lat: pos?.lat ?? mtn.center[1],
        lng: pos?.lng ?? mtn.center[0],
        elevationM: pos?.elevationM ?? mtn.baseElevationM,
      });
      hapticNotification('error');
      playCheckInChirp();
    },
    [],
  );

  const escalateNow = useCallback(() => {
    setActiveCheckIn((current) => {
      if (!current) return null;
      if (current.isTest) {
        setTestCompletedNotice(
          'Dry-run completed: SOS countdown reached 0. No real emergency alert or message was sent.',
        );
        return null;
      }
      const payload = buildCurrentSosPayload({
        lat: current.lat,
        lng: current.lng,
        elevationM: current.elevationM,
      });
      const text = `AUTO SOS ${payload.resortName} | ${payload.formattedCoords} | ${payload.nearestPisteMarker}`;
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        void navigator.clipboard.writeText(text).catch(() => undefined);
      }
      if (settingsRef.current.autoShareSosToSquad && hasActiveSquadRef.current) {
        onShareSosPinToSquad(payload);
      }
      onOpenSosWithPayload(payload);
      return null;
    });
  }, [buildCurrentSosPayload, onOpenSosWithPayload, onShareSosPinToSquad]);

  const acknowledgeOk = useCallback(() => {
    hapticSelection();
    pendingImpactRef.current = null;
    setActiveCheckIn(null);
  }, []);

  const snoozeImmobility = useCallback(() => {
    hapticSelection();
    immobilitySnoozeUntilRef.current = Date.now() + 15 * 60_000;
    setActiveCheckIn(null);
  }, []);

  const triggerTestFallCheckIn = useCallback(() => {
    beginCheckIn(
      'test_crash',
      'Simulated High-G Alpine Impact + 15s Stationary (Dry-Run Test)',
      10,
      true,
    );
  }, [beginCheckIn]);

  // Request iOS 13+ Motion Sensor permission when explicitly tapped
  const requestMotionAccess = useCallback(async () => {
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      setMotionPermission('unsupported');
      return;
    }
    const dm = window.DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof dm?.requestPermission !== 'function') {
      setMotionPermission('granted');
      return;
    }
    try {
      const res = await dm.requestPermission();
      setMotionPermission(res === 'granted' ? 'granted' : 'denied');
    } catch {
      setMotionPermission('denied');
    }
  }, []);

  // Countdown tick for active check-in
  useEffect(() => {
    if (!activeCheckIn) return;
    if (activeCheckIn.remainingSec <= 0) {
      escalateNow();
      return;
    }
    const timer = window.setTimeout(() => {
      setActiveCheckIn((prev) =>
        prev ? { ...prev, remainingSec: Math.max(0, prev.remainingSec - 1) } : null,
      );
      if (activeCheckIn.remainingSec <= 6) {
        playCheckInChirp();
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [activeCheckIn, escalateNow]);

  // Subscribe to real DeviceMotion (G-force impact detector)
  useEffect(() => {
    if (!settings.crashDetection || motionPermission !== 'granted' || typeof window === 'undefined') {
      return;
    }
    const onMotion = (ev: DeviceMotionEvent) => {
      if (activeCheckIn || pendingImpactRef.current) return;
      const acc = ev.accelerationIncludingGravity ?? ev.acceleration;
      if (!acc) return;
      const x = acc.x ?? 0;
      const y = acc.y ?? 0;
      const z = acc.z ?? 0;
      const magMs2 = Math.sqrt(x * x + y * y + z * z);
      const accelG = magMs2 / 9.80665;
      const impact = evaluateImpactEvent({ accelG });
      if (impact.detected) {
        const pos = userPosRef.current;
        const mtn = activeMountainRef.current;
        pendingImpactRef.current = {
          atMs: Date.now(),
          lat: pos?.lat ?? mtn.center[1],
          lng: pos?.lng ?? mtn.center[0],
          elev: pos?.elevationM ?? mtn.baseElevationM,
          reasonLabel: `High-G impact (${impact.peakG}G) followed by immobility`,
        };
      }
    };
    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
  }, [settings.crashDetection, motionPermission, activeCheckIn]);

  // GPS sudden-stop impact + pending-impact immobility confirmation + slope immobility check-in
  useEffect(() => {
    if (!userPosition) return;
    const now = Date.now();
    const prevSample = prevSpeedSampleRef.current;
    prevSpeedSampleRef.current = { speedKmh: userPosition.speedKmh, atMs: now };

    if (settings.crashDetection && prevSample && !pendingImpactRef.current && !activeCheckIn) {
      const elapsedSec = (now - prevSample.atMs) / 1000;
      const impact = evaluateImpactEvent({
        prevSpeedKmh: prevSample.speedKmh,
        currSpeedKmh: userPosition.speedKmh,
        elapsedSec,
      });
      if (impact.detected) {
        pendingImpactRef.current = {
          atMs: now,
          lat: userPosition.lat,
          lng: userPosition.lng,
          elev: userPosition.elevationM,
          reasonLabel: `Sudden deceleration (${impact.speedDropKmh} km/h drop) with immobility`,
        };
      }
    }

    if (pendingImpactRef.current && !activeCheckIn) {
      const pending = pendingImpactRef.current;
      const displacementM = haversineMeters(
        pending.lng,
        pending.lat,
        userPosition.lng,
        userPosition.lat,
      );
      const status = shouldConfirmFallAfterImmobility({
        elapsedSinceImpactSec: (now - pending.atMs) / 1000,
        displacementM,
        currentSpeedKmh: userPosition.speedKmh,
      });
      if (status === 'cancelled') {
        pendingImpactRef.current = null;
      } else if (status === 'confirmed') {
        const reason = pending.reasonLabel;
        pendingImpactRef.current = null;
        beginCheckIn('crash', reason, settings.checkInCountdownSec, false);
      }
    }

    // Track stationary anchor for slope immobility check-in
    const anchor = anchorPosRef.current;
    if (!anchor) {
      anchorPosRef.current = {
        lng: userPosition.lng,
        lat: userPosition.lat,
        atMs: now,
        recentMaxSpeedKmh: userPosition.speedKmh,
      };
      return;
    }

    const disp = haversineMeters(anchor.lng, anchor.lat, userPosition.lng, userPosition.lat);
    if (disp >= 10 || userPosition.speedKmh >= 4) {
      anchorPosRef.current = {
        lng: userPosition.lng,
        lat: userPosition.lat,
        atMs: now,
        recentMaxSpeedKmh: Math.max(anchor.recentMaxSpeedKmh, userPosition.speedKmh),
      };
      return;
    }

    if (
      settings.immobilityCheckIn &&
      !activeCheckIn &&
      now >= immobilitySnoozeUntilRef.current
    ) {
      const res = evaluateSlopeImmobility({
        stoppedDurationMs: now - anchor.atMs,
        displacementM: disp,
        currentSpeedKmh: userPosition.speedKmh,
        recentMaxSpeedKmh: anchor.recentMaxSpeedKmh,
        userElevM: userPosition.elevationM,
        baseElevM: activeMountain.baseElevationM,
        thresholdMinutes: settings.immobilityMinutes,
      });
      if (res.triggered) {
        beginCheckIn(
          'immobility',
          `Stationary on mountain for ${res.stoppedMinutes} min after downhill run`,
          settings.checkInCountdownSec,
          false,
        );
      }
    }
  }, [
    userPosition,
    settings.crashDetection,
    settings.immobilityCheckIn,
    settings.immobilityMinutes,
    settings.checkInCountdownSec,
    activeMountain.baseElevationM,
    activeCheckIn,
    beginCheckIn,
  ]);

  // Confirm pending G-force impact after 15s even if no new GPS tick arrived
  useEffect(() => {
    const timer = window.setInterval(() => {
      const pending = pendingImpactRef.current;
      if (!pending || activeCheckIn) return;
      const pos = userPosRef.current;
      const displacementM = pos
        ? haversineMeters(pending.lng, pending.lat, pos.lng, pos.lat)
        : 0;
      const status = shouldConfirmFallAfterImmobility({
        elapsedSinceImpactSec: (Date.now() - pending.atMs) / 1000,
        displacementM,
        currentSpeedKmh: pos?.speedKmh ?? 0,
      });
      if (status === 'cancelled') {
        pendingImpactRef.current = null;
      } else if (status === 'confirmed') {
        const reason = pending.reasonLabel;
        pendingImpactRef.current = null;
        beginCheckIn('crash', reason, settingsRef.current.checkInCountdownSec, false);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeCheckIn, beginCheckIn]);

  // Battery telemetry listener (when supported by browser/device)
  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    const navWithBattery = navigator as unknown as {
      getBattery?: () => Promise<{
        level: number;
        charging: boolean;
        addEventListener: (ev: string, fn: () => void) => void;
        removeEventListener: (ev: string, fn: () => void) => void;
      }>;
    };
    if (typeof navWithBattery.getBattery !== 'function') return;

    let batteryObj: Awaited<ReturnType<NonNullable<typeof navWithBattery.getBattery>>> | null =
      null;
    let active = true;

    const sync = () => {
      if (!active || !batteryObj) return;
      setBatteryState({
        levelPct: Math.round(batteryObj.level * 100),
        charging: batteryObj.charging,
      });
    };

    void navWithBattery
      .getBattery()
      .then((bat) => {
        if (!active) return;
        batteryObj = bat;
        sync();
        bat.addEventListener('levelchange', sync);
        bat.addEventListener('chargingchange', sync);
      })
      .catch(() => undefined);

    return () => {
      active = false;
      if (batteryObj) {
        batteryObj.removeEventListener('levelchange', sync);
        batteryObj.removeEventListener('chargingchange', sync);
      }
    };
  }, []);

  // Auto-switch RenderProfile & broadcast last-known position on critical battery
  useEffect(() => {
    if (!settings.lowBatteryBeacon || !batteryState) return;
    const evalBat = evaluateBatteryEmergency(batteryState);
    if (!evalBat) return;
    if (evalBat.shouldSwitchBatteryProfile && renderProfile !== 'battery' && !autoBatterySwitchedRef.current) {
      autoBatterySwitchedRef.current = true;
      onChangeRenderProfile('battery');
    }
    if (
      evalBat.shouldSendLastPosBeacon &&
      !lowBatteryPinSentRef.current &&
      settings.autoShareSosToSquad &&
      hasActiveSquad &&
      userPosition
    ) {
      lowBatteryPinSentRef.current = true;
      onShareLowBatteryPinToSquad(
        userPosition.lat,
        userPosition.lng,
        userPosition.elevationM,
        batteryState.levelPct,
      );
    }
  }, [
    settings.lowBatteryBeacon,
    settings.autoShareSosToSquad,
    batteryState,
    renderProfile,
    onChangeRenderProfile,
    hasActiveSquad,
    userPosition,
    onShareLowBatteryPinToSquad,
  ]);

  // 30-second clock tick for Last-Lift return check
  useEffect(() => {
    const timer = window.setInterval(() => setClockTickMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Rescue whistle & screen strobe lifecycle
  const toggleWhistle = useCallback(() => {
    hapticSelection();
    setWhistleActive((prev) => {
      if (prev) {
        stopRescueWhistle();
        return false;
      }
      const started = startRescueWhistle();
      return started || true;
    });
  }, []);

  const stopWhistle = useCallback(() => {
    stopRescueWhistle();
    setWhistleActive(false);
  }, []);

  const toggleStrobe = useCallback(() => {
    hapticSelection();
    setStrobeActive((prev) => {
      const next = !prev;
      if (next) void acquireScreenWakeLock();
      else releaseScreenWakeLock();
      return next;
    });
  }, []);

  const stopStrobe = useCallback(() => {
    releaseScreenWakeLock();
    setStrobeActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopRescueWhistle();
      releaseScreenWakeLock();
    };
  }, []);

  const bannerAlert = useMemo<AutoEmergencyAlert | null>(() => {
    const candidates: AutoEmergencyAlert[] = [];

    if (settings.squadSosWatch && squadGroupState) {
      const squadAlert = detectSquadEmergencies({
        groupState: squadGroupState,
        selfUserId,
        baseElevM: activeMountain.baseElevationM,
        nowMs: clockTickMs,
      });
      if (squadAlert) candidates.push(squadAlert);
    }

    if (settings.lastLiftGuard && userPosition) {
      const liftAlert = evaluateLastLiftReturn({
        nowMs: clockTickMs,
        timezone: activeMountain.timezone,
        userElevM: userPosition.elevationM,
        baseElevM: activeMountain.baseElevationM,
        closingHourLocal: settings.closingHourLocal,
        hasUserGps: true,
      });
      if (liftAlert) candidates.push(liftAlert);
    }

    if (settings.lowBatteryBeacon && batteryState) {
      const bat = evaluateBatteryEmergency(batteryState);
      if (bat) {
        candidates.push({
          id: `low-battery-${bat.severity}`,
          kind: 'low_battery',
          severity: bat.severity,
          title: bat.title,
          detail: bat.detail,
          actionLabel: 'Open SOS',
        });
      }
    }

    return candidates.find((c) => !dismissedAlertIds[c.id]) ?? null;
  }, [
    settings.squadSosWatch,
    settings.lastLiftGuard,
    settings.closingHourLocal,
    settings.lowBatteryBeacon,
    squadGroupState,
    selfUserId,
    activeMountain.baseElevationM,
    activeMountain.timezone,
    userPosition,
    clockTickMs,
    batteryState,
    dismissedAlertIds,
  ]);

  const dismissBannerAlert = useCallback((id: string) => {
    setDismissedAlertIds((prev) => ({ ...prev, [id]: Date.now() }));
  }, []);

  return {
    settings,
    updateSettings,
    armedCount: countArmedSafetyGuards(settings),
    motionPermission,
    requestMotionAccess,
    batteryState,
    activeCheckIn,
    bannerAlert,
    whistleActive,
    strobeActive,
    testCompletedNotice,
    clearTestCompletedNotice: () => setTestCompletedNotice(null),
    triggerTestFallCheckIn,
    acknowledgeOk,
    snoozeImmobility,
    escalateNow,
    dismissBannerAlert,
    toggleWhistle,
    stopWhistle,
    toggleStrobe,
    stopStrobe,
  };
}
