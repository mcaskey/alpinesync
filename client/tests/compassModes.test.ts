import { describe, expect, it } from 'vitest';
import {
  COMPASS_MODE_ORDER,
  cycleCompassMode,
  extractDeviceCompassHeading,
  formatHeadingReadout,
  loadCompassMode,
  normalizeHeadingDeg,
  saveCompassMode,
  shortestAngleDeltaDeg,
  smoothHeadingDeg,
} from '../src/lib/compassService';

describe('compassService', () => {
  it('cycles through all 4 compass modes in order and wraps around', () => {
    let mode = COMPASS_MODE_ORDER[0];
    expect(mode).toBe('up-mountain');

    mode = cycleCompassMode(mode);
    expect(mode).toBe('north-up');

    mode = cycleCompassMode(mode);
    expect(mode).toBe('heading-up');

    mode = cycleCompassMode(mode);
    expect(mode).toBe('free');

    mode = cycleCompassMode(mode);
    expect(mode).toBe('up-mountain');
  });

  it('normalizes bearings, computes shortest signed delta, and smooths across 359°/0° wraparound', () => {
    expect(normalizeHeadingDeg(-45)).toBe(315);
    expect(normalizeHeadingDeg(725)).toBe(5);
    expect(normalizeHeadingDeg(Number.NaN)).toBe(0);

    expect(shortestAngleDeltaDeg(350, 10)).toBe(20);
    expect(shortestAngleDeltaDeg(10, 350)).toBe(-20);

    const smoothedCw = smoothHeadingDeg(355, 5, 0.5);
    expect(smoothedCw).toBe(0);

    const smoothedCcw = smoothHeadingDeg(5, 355, 0.5);
    expect(smoothedCcw).toBe(0);
  });

  it('extracts compass heading from iOS webkitCompassHeading and Android alpha events', () => {
    expect(extractDeviceCompassHeading({ webkitCompassHeading: 142.4 })).toBeCloseTo(142.4, 5);
    expect(extractDeviceCompassHeading({ alpha: 90, absolute: true }, 0)).toBe(270);
    expect(extractDeviceCompassHeading({ alpha: 90, absolute: true }, 90)).toBe(0);
    expect(extractDeviceCompassHeading({ alpha: null })).toBeNull();
    expect(extractDeviceCompassHeading({ webkitCompassHeading: -1, alpha: Number.NaN })).toBeNull();
  });

  it('formats zero-padded heading and cardinal direction', () => {
    expect(formatHeadingReadout(0)).toEqual({ degrees: 0, padded: '000', cardinal: 'N' });
    expect(formatHeadingReadout(142.2)).toEqual({ degrees: 142, padded: '142', cardinal: 'SE' });
    expect(formatHeadingReadout(359.7)).toEqual({ degrees: 0, padded: '000', cardinal: 'N' });
  });

  it('persists and restores compass mode cleanly when localStorage is mocked or absent', () => {
    expect(loadCompassMode()).toBe('up-mountain');

    const store = new Map<string, string>();
    const prevWindow = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    };
    try {
      saveCompassMode('heading-up');
      expect(loadCompassMode()).toBe('heading-up');

      store.set('alpinesync:compass_mode_v1', 'invalid-mode');
      expect(loadCompassMode()).toBe('up-mountain');
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
    }
  });
});
