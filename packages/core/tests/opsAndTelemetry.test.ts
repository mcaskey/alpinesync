import { describe, expect, it } from 'vitest';
import {
  aggregateLiftWaitTimes,
  buildSosPayload,
  classifyActivityState,
  createDemoMembersForResort,
  estimateAdaptiveBattery,
  evaluateLastLiftGuardrails,
  findNearestNode,
  getResortGraph,
  predictHeadingIntent,
  summarizeRunTrack,
  type TrackPoint,
} from '../src/index.js';

describe('Ops Guardrails, Wait Times, Telemetry, Battery & SOS', () => {
  it('triggers cross-border last-lift guardrail warnings for Cervinia -> Zermatt return', () => {
    const zermatt = getResortGraph('zermatt-cervinia');
    // At 15:05 (905 min), Plan Maison - Plateau Rosa Cable closes at 15:20 (15m remaining)
    const alerts = evaluateLastLiftGuardrails(zermatt, 'cervinia-plan-maison', 15 * 60 + 5);
    expect(alerts.length).toBeGreaterThanOrEqual(1);
    const crossBorderAlert = alerts.find((a) => a.liftId === 'lift-plan-maison-plateau');
    expect(crossBorderAlert).toBeDefined();
    expect(crossBorderAlert?.severity).toBe('urgent');
    expect(crossBorderAlert?.minutesRemaining).toBe(15);
  });

  it('aggregates lift wait times with time-decayed trimmed mean and <5m / 10m / 20m+ badges', () => {
    const zermatt = getResortGraph('zermatt-cervinia');
    const now = 1_700_000_000_000;
    const estimates = aggregateLiftWaitTimes(
      zermatt,
      [
        // Sunnegga Funicular: ~3 min with one huge 45m outlier that should be trimmed
        { liftId: 'lift-sunnegga-funicular', dwellSec: 160, recordedAtMs: now - 60_000 },
        { liftId: 'lift-sunnegga-funicular', dwellSec: 180, recordedAtMs: now - 120_000 },
        { liftId: 'lift-sunnegga-funicular', dwellSec: 190, recordedAtMs: now - 180_000 },
        { liftId: 'lift-sunnegga-funicular', dwellSec: 170, recordedAtMs: now - 240_000 },
        { liftId: 'lift-sunnegga-funicular', dwellSec: 2700, recordedAtMs: now - 300_000 },
        // Gant-Blauherd Gondola: ~10 min
        { liftId: 'lift-gant-blauherd-gondola', dwellSec: 600, recordedAtMs: now - 60_000 },
        // MGP: ~22 min
        { liftId: 'lift-mgp-cable', dwellSec: 1320, recordedAtMs: now - 60_000 },
      ],
      now,
    );

    expect(estimates['lift-sunnegga-funicular'].badge).toBe('<5m');
    expect(estimates['lift-sunnegga-funicular'].waitMinutes).toBeLessThan(5);
    expect(estimates['lift-gant-blauherd-gondola'].badge).toBe('10m');
    expect(estimates['lift-mgp-cable'].badge).toBe('20m+');
  });

  it('predicts heading intent for riding lift and descending piste, and creates demo members', () => {
    const zermatt = getResortGraph('zermatt-cervinia');
    const gant = zermatt.nodes.find((n) => n.id === 'gant')!;
    const blauherd = zermatt.nodes.find((n) => n.id === 'blauherd')!;

    // Midpoint along Gant-Blauherd Gondola moving north-northeast (~14 deg) at 18 km/h
    const midLng = (gant.lng + blauherd.lng) / 2;
    const midLat = (gant.lat + blauherd.lat) / 2;
    const intent = predictHeadingIntent(zermatt, midLng, midLat, 18, 15);
    expect(intent.state).toBe('riding_lift');
    expect(intent.edgeName).toBe('Gant-Blauherd Gondola');
    expect(intent.summary).toContain('Riding Gant-Blauherd Gondola - Arriving Blauherd in ~');

    const members = createDemoMembersForResort('zermatt-cervinia');
    expect(members.length).toBe(4);
    expect(members[0].heading.summary).toContain('Riding');
  });

  it('classifies activity states, proves <15% 6h battery drain, and summarizes run tracks', () => {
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
  });
});
