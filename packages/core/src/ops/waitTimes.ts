import type { LiftWaitEstimate, LiftWaitSample, ResortGraph, WaitBadge } from '../types.js';

const HALF_LIFE_MS = 15 * 60 * 1000;
const MAX_AGE_MS = 60 * 60 * 1000;

function toWaitBadge(waitMinutes: number): WaitBadge {
  if (waitMinutes < 5) return '<5m';
  if (waitMinutes < 15) return '10m';
  return '20m+';
}

export function aggregateLiftWaitTimes(
  graph: ResortGraph,
  samples: LiftWaitSample[],
  nowMs: number = Date.now(),
): Record<string, LiftWaitEstimate> {
  const grouped = new Map<string, LiftWaitSample[]>();
  for (const sample of samples) {
    if (sample.dwellSec < 0) continue;
    const age = nowMs - sample.recordedAtMs;
    if (age > MAX_AGE_MS || age < -60_000) continue;
    const list = grouped.get(sample.liftId) ?? [];
    list.push(sample);
    grouped.set(sample.liftId, list);
  }

  const estimates: Record<string, LiftWaitEstimate> = {};

  for (const edge of graph.edges) {
    if (edge.kind !== 'lift') continue;
    const liftSamples = grouped.get(edge.id) ?? [];

    if (liftSamples.length === 0) {
      const fallbackMin = edge.baseWaitMin ?? 3;
      estimates[edge.id] = {
        liftId: edge.id,
        liftName: edge.name,
        waitMinutes: fallbackMin,
        badge: toWaitBadge(fallbackMin),
        sampleCount: 0,
        updatedAtMs: nowMs,
      };
      continue;
    }

    const sorted = [...liftSamples].sort((a, b) => a.dwellSec - b.dwellSec);
    const trimCount = sorted.length >= 5 ? Math.max(1, Math.floor(sorted.length * 0.15)) : 0;
    const trimmed = trimCount > 0 ? sorted.slice(trimCount, sorted.length - trimCount) : sorted;

    let weightedSum = 0;
    let totalWeight = 0;
    let latestMs = 0;

    for (const s of trimmed) {
      const ageMs = Math.max(0, nowMs - s.recordedAtMs);
      const weight = Math.exp((-Math.LN2 * ageMs) / HALF_LIFE_MS);
      weightedSum += s.dwellSec * weight;
      totalWeight += weight;
      if (s.recordedAtMs > latestMs) latestMs = s.recordedAtMs;
    }

    const meanSec = totalWeight > 0 ? weightedSum / totalWeight : 0;
    const waitMinutes = Number((meanSec / 60).toFixed(1));

    estimates[edge.id] = {
      liftId: edge.id,
      liftName: edge.name,
      waitMinutes,
      badge: toWaitBadge(waitMinutes),
      sampleCount: liftSamples.length,
      updatedAtMs: latestMs || nowMs,
    };
  }

  return estimates;
}
