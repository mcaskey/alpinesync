import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeLiveRouteProgress } from '../src/lib/routeProgress';
import {
  buildTrailDifficultyOpacityExpr,
  computeSnowLineMetrics,
} from '../src/lib/alpineEnhancements';

describe('AlpineSync v3.1.0 On-Slope Engines', () => {
  it('computes live route progress, auto-advances near next step, and flags off-route > 140m', () => {
    const route = {
      totalDistanceM: 1000,
      totalDurationSec: 200,
      steps: [
        {
          coordinates: [
            [7.75, 46.0],
            [7.75, 46.0045], // ~500m north
          ] as [number, number][],
          distanceM: 500,
          durationSec: 100,
        },
        {
          coordinates: [
            [7.75, 46.0045],
            [7.75, 46.009], // ~500m north
          ] as [number, number][],
          distanceM: 500,
          durationSec: 100,
        },
      ],
    };

    // Midpoint of step 0 -> ~750m remaining, no advance, not off-route
    const mid = computeLiveRouteProgress(route, 0, [7.75, 46.00225]);
    expect(mid.nearestDistanceM).toBeLessThan(5);
    expect(mid.isOffRoute).toBe(false);
    expect(mid.shouldAdvanceToStep).toBeNull();
    expect(mid.remainingDistanceM).toBeGreaterThan(700);
    expect(mid.remainingDistanceM).toBeLessThan(800);
    expect(mid.progressRatio).toBeGreaterThan(0.2);

    // Within 30m of step 1 start -> auto-advance to step 1
    const nearNext = computeLiveRouteProgress(route, 0, [7.75, 46.0044]);
    expect(nearNext.shouldAdvanceToStep).toBe(1);

    // > 200m east -> flagged off-route
    const offRoute = computeLiveRouteProgress(route, 0, [7.754, 46.002]);
    expect(offRoute.isOffRoute).toBe(true);
    expect(offRoute.nearestDistanceM).toBeGreaterThan(140);

    // Clamping on final step never returns shouldAdvanceToStep
    const finalStep = computeLiveRouteProgress(route, 1, [7.75, 46.009]);
    expect(finalStep.shouldAdvanceToStep).toBeNull();
    expect(finalStep.remainingDistanceM).toBe(0);
  });

  it('builds trail difficulty opacity expressions without splitting RTT stacks', () => {
    expect(buildTrailDifficultyOpacityExpr('all', 0.98)).toBe(0.98);

    const easyExpr = JSON.stringify(buildTrailDifficultyOpacityExpr('easy', 0.98));
    expect(easyExpr).toContain('novice');
    expect(easyExpr).toContain('easy');
    expect(easyExpr).toContain('0.18');

    const redExpr = JSON.stringify(buildTrailDifficultyOpacityExpr('intermediate', 0.98));
    expect(redExpr).toContain('intermediate');
    expect(redExpr).toContain('0.18');

    const blackExpr = JSON.stringify(buildTrailDifficultyOpacityExpr('advanced', 0.98));
    expect(blackExpr).toContain('advanced');
    expect(blackExpr).toContain('expert');
    expect(blackExpr).toContain('freeride');
    expect(blackExpr).toContain('0.18');
  });

  it('computes snow-line elevation ruler ratios and zone labels accurately', () => {
    const below = computeSnowLineMetrics(1600, 3800, 1200, 'metric');
    expect(below.clampedRatio).toBe(0);
    expect(below.drySnowSharePct).toBe(100);
    expect(below.zoneLabel).toBe('All-Mountain Dry Snow');

    const mid = computeSnowLineMetrics(1600, 3600, 2600, 'metric');
    expect(mid.clampedRatio).toBe(0.5);
    expect(mid.drySnowSharePct).toBe(50);
    expect(mid.zoneLabel).toBe('Dry Above 2,600 m');

    const above = computeSnowLineMetrics(1600, 3600, 4000, 'metric');
    expect(above.clampedRatio).toBe(1);
    expect(above.drySnowSharePct).toBe(0);
    expect(above.zoneLabel).toBe('Spring Conditions Below Summit');

    const unknown = computeSnowLineMetrics(1600, 3600, null, 'metric');
    expect(unknown.zoneLabel).toBe('Freezing level unavailable');
  });

  it('keeps bottom-left HUD pills in one unified non-overlapping stack above BottomDock', () => {
    const appSrc = fs.readFileSync(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    const walkieSrc = fs.readFileSync(path.resolve(__dirname, '../src/components/WalkieTalkieBar.tsx'), 'utf8');
    const cockpitSrc = fs.readFileSync(path.resolve(__dirname, '../src/components/LiveSkiCockpitPill.tsx'), 'utf8');
    const dockSrc = fs.readFileSync(path.resolve(__dirname, '../src/components/BottomDock.tsx'), 'utf8');

    expect(appSrc).toContain('data-testid="hud-bottom-left-stack"');
    expect(walkieSrc).not.toContain('fixed bottom-');
    expect(cockpitSrc).not.toContain('fixed bottom-');
    expect(dockSrc).toContain('Math.max(Math.ceil(h + 12), 78)');
  });
});
