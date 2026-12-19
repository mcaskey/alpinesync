import { describe, expect, it } from 'vitest';
import {
  aggregateLiftWaitTimes,
  aggregateSeasonStats,
  buildSosPayload,
  classifyActivityState,
  createDemoMembersForResort,
  estimateAdaptiveBattery,
  evaluateLastLiftGuardrails,
  findNearestNode,
  formatDmsCoords,
  getResortGraph,
  getResortLocalMinutesOfDay,
  predictHeadingIntent,
  resolveInternationalEmergency,
  summarizeRunTrack,
  type RunLog,
  type TrackPoint,
} from '../src/index.js';

describe('Ops Guardrails, Timezones, Wait Times, Telemetry, Season Stats, Battery & SOS', () => {
  it('triggers cross-border last-lift guardrail warnings for Cervinia to Zermatt return', () => {
    const zermatt = getResortGraph('zermatt-cervinia');
    // At 15:05 (905 min), Plan Maison - Plateau Rosa Cable closes at 15:20 (15m remaining)
    const alerts = evaluateLastLiftGuardrails(zermatt, 'cervinia-plan-maison', 15 * 60 + 5);
    expect(alerts.length).toBeGreaterThanOrEqual(1);
    const crossBorderAlert = alerts.find((a) => a.liftId === 'lift-plan-maison-plateau');
    expect(crossBorderAlert).toBeDefined();
    expect(crossBorderAlert?.severity).toBe('urgent');
    expect(crossBorderAlert?.minutesRemaining).toBe(15);
    expect(crossBorderAlert?.message).toContain('Cervinia to Zermatt');
    expect(crossBorderAlert?.message).not.toMatch(/->|<->/);
  });

  it('computes resort-local minutes of day accurately across timezones with getResortLocalMinutesOfDay', () => {
    // 2026-01-15T13:45:00Z -> Zurich (UTC+1) = 14:45 (885m), Denver (UTC-7) = 06:45 (405m), Vancouver (UTC-8) = 05:45 (345m)
    const fixedUtcMs = Date.UTC(2026, 0, 15, 13, 45, 0);
    expect(getResortLocalMinutesOfDay('Europe/Zurich', fixedUtcMs)).toBe(14 * 60 + 45);
    expect(getResortLocalMinutesOfDay('America/Denver', fixedUtcMs)).toBe(6 * 60 + 45);
    expect(getResortLocalMinutesOfDay('America/Vancouver', fixedUtcMs)).toBe(5 * 60 + 45);

    const fallbackMin = getResortLocalMinutesOfDay('Invalid/Timezone_Name', fixedUtcMs);
    expect(fallbackMin).toBeGreaterThanOrEqual(0);
    expect(fallbackMin).toBeLessThan(24 * 60);
  });

  it('aggregates lift wait times with time-decayed trimmed mean and <5m / 10m / 20m+ badges', () => {
    const zermatt = getResortGraph('zermatt-cervinia');
    const now = 1_700_000_000_000;
    const estimates = aggregateLiftWaitTimes(
      zermatt,
      [
        { liftId: 'lift-sunnegga-funicular', dwellSec: 160, recordedAtMs: now - 60_000 },
        { liftId: 'lift-sunnegga-funicular', dwellSec: 180, recordedAtMs: now - 120_000 },
        { liftId: 'lift-sunnegga-funicular', dwellSec: 190, recordedAtMs: now - 180_000 },
        { liftId: 'lift-sunnegga-funicular', dwellSec: 170, recordedAtMs: now - 240_000 },
        { liftId: 'lift-sunnegga-funicular', dwellSec: 2700, recordedAtMs: now - 300_000 },
        { liftId: 'lift-gant-blauherd-gondola', dwellSec: 600, recordedAtMs: now - 60_000 },
        { liftId: 'lift-mgp-cable', dwellSec: 1320, recordedAtMs: now - 60_000 },
      ],
      now,
    );

    expect(estimates['lift-sunnegga-funicular'].badge).toBe('<5m');
    expect(estimates['lift-sunnegga-funicular'].waitMinutes).toBeLessThan(5);
    expect(estimates['lift-gant-blauherd-gondola'].badge).toBe('10m');
    expect(estimates['lift-mgp-cable'].badge).toBe('20m+');
  });

  it('predicts heading intent for riding lift and returns zero fake demo members', () => {
    const zermatt = getResortGraph('zermatt-cervinia');
    const gant = zermatt.nodes.find((n) => n.id === 'gant')!;
    const blauherd = zermatt.nodes.find((n) => n.id === 'blauherd')!;

    const midLng = (gant.lng + blauherd.lng) / 2;
    const midLat = (gant.lat + blauherd.lat) / 2;
    const intent = predictHeadingIntent(zermatt, midLng, midLat, 18, 15);
    expect(intent.state).toBe('riding_lift');
    expect(intent.edgeName).toBe('Gant-Blauherd Gondola');
    expect(intent.summary).toContain('Riding Gant-Blauherd Gondola - Arriving Blauherd in ~');

    expect(createDemoMembersForResort('zermatt-cervinia')).toEqual([]);
    expect(createDemoMembersForResort('breckenridge')).toEqual([]);
  });

  it('classifies activity states, proves <15% 6h battery drain, summarizes run tracks, and aggregates season stats', () => {
    expect(classifyActivityState(0.4, 0, false)).toBe('indoor');
    expect(classifyActivityState(1.2, 0, true)).toBe('lift_queue');
    expect(classifyActivityState(16, 45, false)).toBe('riding_lift');
    expect(classifyActivityState(38, -120, false)).toBe('descending');

    const states = ['stationary', 'indoor', 'lift_queue', 'riding_lift', 'descending'] as const;
    for (const s of states) {
      const bat = estimateAdaptiveBattery(s);
      expect(bat.sixHourDrainPct).toBeLessThan(15);
      expect(bat.withinBudget).toBe(true);
      expect([1, 15, 60]).toContain(bat.currentPollingSec);
    }

    const track: TrackPoint[] = [
      { lng: 7.7815, lat: 46.0298, elevationM: 2571, speedKmh: 35, bearingDeg: 210, state: 'descending', timestampMs: 1000 },
      { lng: 7.7712, lat: 46.0241, elevationM: 2288, speedKmh: 48, bearingDeg: 210, state: 'descending', timestampMs: 61000 },
      { lng: 7.7745, lat: 46.0110, elevationM: 2223, speedKmh: 16, bearingDeg: 15, state: 'riding_lift', timestampMs: 121000 },
    ];
    const summary = summarizeRunTrack(track);
    expect(summary.verticalM).toBe(2571 - 2223);
    expect(summary.topSpeedKmh).toBe(48);
    expect(summary.runsCount).toBe(1);
    expect(summary.liftsCount).toBe(1);
    expect(summary.distanceM).toBeGreaterThan(1000);

    expect(aggregateSeasonStats([])).toEqual({
      totalVerticalM: 0,
      totalDistanceM: 0,
      topSpeedKmh: 0,
      totalRuns: 0,
      totalLifts: 0,
      daysCount: 0,
      resortsCount: 0,
    });

    const day1Ms = Date.UTC(2026, 0, 10, 10, 0, 0);
    const day1AfternoonMs = Date.UTC(2026, 0, 10, 14, 0, 0);
    const day2Ms = Date.UTC(2026, 0, 18, 9, 30, 0);
    const runs: RunLog[] = [
      {
        id: 'r1',
        resortId: 'zermatt-cervinia',
        startedAtMs: day1Ms,
        endedAtMs: day1Ms + 3600_000,
        verticalM: 4200,
        distanceM: 18500,
        topSpeedKmh: 68.4,
        runsCount: 6,
        liftsCount: 6,
        track,
      },
      {
        id: 'r2',
        resortId: 'zermatt-cervinia',
        startedAtMs: day1AfternoonMs,
        endedAtMs: day1AfternoonMs + 3600_000,
        verticalM: 3100,
        distanceM: 14200,
        topSpeedKmh: 74.2,
        runsCount: 4,
        liftsCount: 4,
        track,
      },
      {
        id: 'r3',
        resortId: 'jackson-hole',
        startedAtMs: day2Ms,
        endedAtMs: day2Ms + 7200_000,
        verticalM: 6400,
        distanceM: 25100,
        topSpeedKmh: 81.6,
        runsCount: 8,
        liftsCount: 7,
        track,
      },
    ];

    const season = aggregateSeasonStats(runs);
    expect(season).toEqual({
      totalVerticalM: 13700,
      totalDistanceM: 57800,
      topSpeedKmh: 81.6,
      totalRuns: 18,
      totalLifts: 17,
      daysCount: 2,
      resortsCount: 2,
    });
  });

  it('builds SOS payload and finds nearest node accurately', () => {
    const zermatt = getResortGraph('zermatt-cervinia');
    const nearest = findNearestNode(zermatt, 7.7662, 46.0176);
    expect(nearest.nodeId).toBe('findlerhof');
    expect(nearest.distanceM).toBeLessThan(50);

    const sos = buildSosPayload(zermatt, 7.7662, 46.0176, 2051);
    expect(sos.patrolPhone).toBe('+41 27 966 86 86');
    expect(sos.nearestNodeName).toBe('Findlerhof');
    expect(sos.formattedCoords).toContain('2051m');
    expect(sos.dmsCoords).toContain('46°01');
  });

  it('resolves international emergency numbers and global SOS anywhere on Planet Earth', () => {
    expect(resolveInternationalEmergency(46.02, 7.75, 'CH')).toMatchObject({
      countryCode: 'CH',
      medicalPhone: '144',
      mountainRescuePhone: '1414',
      displayLabel: 'CH: 144 / Rega 1414',
    });
    expect(resolveInternationalEmergency(45.92, 6.87, 'FR').medicalPhone).toBe('112');
    expect(resolveInternationalEmergency(46.54, 12.13, 'IT').medicalPhone).toBe('112');
    expect(resolveInternationalEmergency(47.13, 10.26, 'AT').medicalPhone).toBe('112');
    expect(resolveInternationalEmergency(47.49, 11.09, 'DE').medicalPhone).toBe('112');
    expect(resolveInternationalEmergency(42.7, 0.8, 'ES').medicalPhone).toBe('112');
    expect(resolveInternationalEmergency(63.4, 13.08, 'SE').medicalPhone).toBe('112');
    expect(resolveInternationalEmergency(61.1, 10.45, 'NO').medicalPhone).toBe('112');
    expect(resolveInternationalEmergency(42.48, 44.48, 'GE').medicalPhone).toBe('112');
    expect(resolveInternationalEmergency(39.64, -106.37, 'US').medicalPhone).toBe('911');
    expect(resolveInternationalEmergency(50.11, -122.95, 'CA').medicalPhone).toBe('911');
    expect(resolveInternationalEmergency(42.86, 140.65, 'JP')).toMatchObject({
      medicalPhone: '119',
      mountainRescuePhone: '110',
    });
    expect(resolveInternationalEmergency(-44.87, 168.94, 'NZ').medicalPhone).toBe('111');
    expect(resolveInternationalEmergency(-36.4, 148.41, 'AU').medicalPhone).toBe('000');
    expect(resolveInternationalEmergency(-33.35, -70.25, 'CL').medicalPhone).toBe('131');
    expect(resolveInternationalEmergency(-41.16, -71.44, 'AR').medicalPhone).toBe('911');
    expect(resolveInternationalEmergency(0, 0).displayLabel).toBe('112 / 911');

    // Lat/lng inference without explicit country code
    expect(resolveInternationalEmergency(42.8622, 140.6547).countryCode).toBe('JP');
    expect(resolveInternationalEmergency(-44.8725, 168.9486).countryCode).toBe('NZ');
    expect(resolveInternationalEmergency(46.0207, 7.7491).countryCode).toBe('CH');

    const dms = formatDmsCoords(46.0176, 7.7662, 2051);
    expect(dms).toContain('46°01');
    expect(dms).toContain('7°45');
    expect(dms).toContain('@ 2051m');

    const globalSos = buildSosPayload(null, 140.6547, 42.8622, 1180, {
      nearestTrailName: 'Super Ridge',
      stationName: 'Hirafu Gondola Top',
    });
    expect(globalSos.countryCode).toBe('JP');
    expect(globalSos.patrolPhone).toBe('119');
    expect(globalSos.airRescuePhone).toBe('110');
    expect(globalSos.nearestPisteMarker).toBe('Super Ridge');
    expect(globalSos.nearestNodeName).toBe('Hirafu Gondola Top');
    expect(globalSos.formattedCoords).toContain('1180m');
    expect(globalSos.dmsCoords).toContain('140°39');
  });
});
