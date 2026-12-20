import { describe, expect, it } from 'vitest';
import { resolveInternationalEmergency } from '@alpinesync/core';
import {
  buildRescueSmsUri,
  countArmedSafetyGuards,
  DEFAULT_AUTO_SAFETY_SETTINGS,
  detectSquadEmergencies,
  evaluateBatteryEmergency,
  evaluateImpactEvent,
  evaluateLastLiftReturn,
  evaluateSlopeImmobility,
  findNearestOsmTrailName,
  shouldConfirmFallAfterImmobility,
} from '../src/lib/emergencyEngine';
import type { GroupStateSnapshot } from '../src/lib/socialService';
import type { OsmTopologyGraph } from '../src/map/liveOsmRouter';

describe('emergencyEngine', () => {
  it('detects high-G impact and violent GPS deceleration', () => {
    expect(evaluateImpactEvent({ accelG: 4.5 })).toEqual({
      detected: true,
      reason: 'impact_g',
      peakG: 4.5,
    });
    expect(evaluateImpactEvent({ accelG: 2.1 }).detected).toBe(false);

    expect(
      evaluateImpactEvent({ prevSpeedKmh: 48, currSpeedKmh: 1, elapsedSec: 2.5 }),
    ).toEqual({
      detected: true,
      reason: 'sudden_stop',
      speedDropKmh: 47,
    });
    expect(
      evaluateImpactEvent({ prevSpeedKmh: 18, currSpeedKmh: 0, elapsedSec: 2.0 }).detected,
    ).toBe(false);
  });

  it('confirms fall after 15s stationary and cancels when rider moves away', () => {
    expect(
      shouldConfirmFallAfterImmobility({
        elapsedSinceImpactSec: 10,
        displacementM: 1,
        currentSpeedKmh: 0,
      }),
    ).toBe('pending');

    expect(
      shouldConfirmFallAfterImmobility({
        elapsedSinceImpactSec: 16,
        displacementM: 2,
        currentSpeedKmh: 0,
      }),
    ).toBe('confirmed');

    expect(
      shouldConfirmFallAfterImmobility({
        elapsedSinceImpactSec: 8,
        displacementM: 9,
        currentSpeedKmh: 6,
      }),
    ).toBe('cancelled');
  });

  it('triggers mid-run immobility only after recent skiing above valley base', () => {
    const triggered = evaluateSlopeImmobility({
      stoppedDurationMs: 11 * 60_000,
      displacementM: 2,
      currentSpeedKmh: 0,
      recentMaxSpeedKmh: 34,
      userElevM: 2650,
      baseElevM: 1620,
      thresholdMinutes: 10,
    });
    expect(triggered.triggered).toBe(true);
    expect(triggered.stoppedMinutes).toBe(11);

    const atBase = evaluateSlopeImmobility({
      stoppedDurationMs: 15 * 60_000,
      displacementM: 1,
      currentSpeedKmh: 0,
      recentMaxSpeedKmh: 34,
      userElevM: 1650,
      baseElevM: 1620,
      thresholdMinutes: 10,
    });
    expect(atBase.triggered).toBe(false);
  });

  it('evaluates last-lift return alerts by resort local time and elevation', () => {
    // 15:30 Europe/Zurich (UTC+1 in winter => 14:30 UTC)
    const nowMs = Date.UTC(2026, 11, 20, 14, 30, 0);
    const alert = evaluateLastLiftReturn({
      nowMs,
      timezone: 'Europe/Zurich',
      userElevM: 2950,
      baseElevM: 1620,
      closingHourLocal: 16,
      hasUserGps: true,
    });
    expect(alert?.kind).toBe('last_lift');
    expect(alert?.severity).toBe('warning');

    // Too early (12:30 Zurich)
    const noonAlert = evaluateLastLiftReturn({
      nowMs: Date.UTC(2026, 11, 20, 11, 30, 0),
      timezone: 'Europe/Zurich',
      userElevM: 2950,
      baseElevM: 1620,
      closingHourLocal: 16,
      hasUserGps: true,
    });
    expect(noonAlert).toBeNull();
  });

  it('evaluates battery tiers and counts armed safety guards', () => {
    expect(countArmedSafetyGuards(DEFAULT_AUTO_SAFETY_SETTINGS)).toBe(5);
    expect(evaluateBatteryEmergency({ levelPct: 42, charging: false })).toBeNull();
    expect(evaluateBatteryEmergency({ levelPct: 8, charging: true })).toBeNull();

    const warn = evaluateBatteryEmergency({ levelPct: 14, charging: false });
    expect(warn?.severity).toBe('warning');
    expect(warn?.shouldSwitchBatteryProfile).toBe(true);
    expect(warn?.shouldSendLastPosBeacon).toBe(false);

    const crit = evaluateBatteryEmergency({ levelPct: 9, charging: false });
    expect(crit?.severity).toBe('urgent');
    expect(crit?.shouldSendLastPosBeacon).toBe(true);
  });

  it('detects incoming teammate SOS pins and stale on-mountain riders', () => {
    const nowMs = Date.UTC(2026, 11, 20, 13, 0, 0);
    const baseSnap: GroupStateSnapshot = {
      group: {
        id: 'g1',
        code: 'CASKEYS',
        name: 'Caskeys',
        created_by: 'u1',
        active_mountain_name: 'Zermatt-Cervinia',
        center_lng: 7.75,
        center_lat: 46.02,
        created_at: new Date(nowMs - 3600_000).toISOString(),
      },
      members: [
        {
          group_id: 'g1',
          user_id: 'u2',
          role: 'member',
          radio_channel_enabled: true,
          sharing_location: true,
          lat: 45.98,
          lng: 7.74,
          elevation_m: 2800,
          speed_kmh: 0,
          bearing_deg: 0,
          activity_label: 'Riding',
          updated_at: new Date(nowMs - 45 * 60_000).toISOString(),
          display_name: 'Alex',
        },
      ],
      messages: [],
      meetup_pins: [
        {
          id: 'p1',
          group_id: 'g1',
          created_by_name: 'Alex',
          label: 'SOS: Zermatt-Cervinia',
          note: 'Needs patrol',
          lng: 7.74,
          lat: 45.98,
          elevation_m: 2800,
          created_at: new Date(nowMs - 2 * 60_000).toISOString(),
        },
      ],
    };

    const sosAlert = detectSquadEmergencies({
      groupState: baseSnap,
      selfUserId: 'u1',
      baseElevM: 1620,
      nowMs,
    });
    expect(sosAlert?.kind).toBe('teammate_sos');
    expect(sosAlert?.severity).toBe('urgent');

    const staleSnap: GroupStateSnapshot = { ...baseSnap, meetup_pins: [] };
    const staleAlert = detectSquadEmergencies({
      groupState: staleSnap,
      selfUserId: 'u1',
      baseElevM: 1620,
      nowMs,
    });
    expect(staleAlert?.kind).toBe('stale_teammate');
    expect(staleAlert?.severity).toBe('warning');
  });

  it('finds nearest OSM trail and builds valid offline rescue sms: URI', () => {
    const graph: OsmTopologyGraph = {
      nodes: [],
      edges: [
        {
          id: 'e1',
          name: 'Findeln Piste 6',
          kind: 'piste',
          fromNodeId: 'a',
          toNodeId: 'b',
          coordinates: [
            [7.75, 46.02],
            [7.751, 46.021],
          ],
          distanceM: 140,
          elevationDeltaM: -30,
          durationSec: 40,
          waitMin: 0,
        },
      ],
    };
    const nearest = findNearestOsmTrailName(graph, 7.7503, 46.0203);
    expect(nearest).toContain('Findeln Piste 6');

    const intl = resolveInternationalEmergency(46.02, 7.75, 'CH');
    const sms = buildRescueSmsUri(
      {
        resortId: 'zermatt',
        resortName: 'Zermatt-Cervinia',
        patrolPhone: '144',
        airRescuePhone: '1414',
        emergencyLabel: intl.displayLabel,
        countryCode: 'CH',
        lat: 46.02,
        lng: 7.75,
        elevationM: 2588,
        nearestPisteMarker: 'Findeln Piste 6 (25m)',
        nearestNodeName: 'Zermatt-Cervinia',
        formattedCoords: '46.02000°N, 7.75000°E @ 2588m',
      },
      intl,
      'metric',
    );
    expect(sms.startsWith('sms:1414?body=')).toBe(true);
    expect(decodeURIComponent(sms)).toContain('Zermatt-Cervinia');
    expect(decodeURIComponent(sms)).toContain('2,588 m');
  });
});
