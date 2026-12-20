import type { RenderQualityProfile } from './renderProfile';

export interface FrameSmoothnessOptions {
  profile: RenderQualityProfile;
  basePixelRatio: number;
  minPixelRatio?: number;
  stepSize?: number;
  slowFrameMs?: number;
  fastFrameMs?: number;
  slowStreakThreshold?: number;
  fastStreakThreshold?: number;
  onStepDownDpr: (nextDpr: number) => void;
  onRestoreDpr?: (nextDpr: number) => void;
}

/**
 * Yields to the main thread between heavy non-urgent work chunks using
 * `scheduler.yield()` when available, falling back to `setTimeout(r, 0)`.
 */
export function yieldToMain(): Promise<void> {
  if (typeof window !== 'undefined') {
    const win = window as unknown as {
      scheduler?: { yield?: () => Promise<void> };
    };
    if (typeof win.scheduler?.yield === 'function') {
      return win.scheduler.yield();
    }
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Monitors requestAnimationFrame frame deltas during active map gestures.
 * In `'auto'` render profile, smoothly steps down DPR when 6+ consecutive frames
 * drop below 45fps (> 22.5ms) and restores toward `basePixelRatio` when sustained >= 55fps.
 */
export class FrameSmoothnessMonitor {
  private profile: RenderQualityProfile;
  private basePixelRatio: number;
  private currentPixelRatio: number;
  private readonly minPixelRatio: number;
  private readonly stepSize: number;
  private readonly slowFrameMs: number;
  private readonly fastFrameMs: number;
  private readonly slowStreakThreshold: number;
  private readonly fastStreakThreshold: number;
  private readonly onStepDownDpr: (nextDpr: number) => void;
  private readonly onRestoreDpr?: (nextDpr: number) => void;

  private rafId: number | null = null;
  private lastTs: number | null = null;
  private slowStreak = 0;
  private fastStreak = 0;

  constructor(options: FrameSmoothnessOptions) {
    this.profile = options.profile;
    this.basePixelRatio = options.basePixelRatio;
    this.currentPixelRatio = options.basePixelRatio;
    this.minPixelRatio = options.minPixelRatio ?? 1.5;
    this.stepSize = options.stepSize ?? 0.25;
    this.slowFrameMs = options.slowFrameMs ?? 22.5;
    this.fastFrameMs = options.fastFrameMs ?? 18.2; // >= 55fps
    this.slowStreakThreshold = options.slowStreakThreshold ?? 6;
    this.fastStreakThreshold = options.fastStreakThreshold ?? 18;
    this.onStepDownDpr = options.onStepDownDpr;
    this.onRestoreDpr = options.onRestoreDpr;
  }

  public setProfile(profile: RenderQualityProfile, basePixelRatio: number): void {
    this.profile = profile;
    this.basePixelRatio = basePixelRatio;
    this.currentPixelRatio = basePixelRatio;
    this.slowStreak = 0;
    this.fastStreak = 0;
    if (profile !== 'auto') {
      this.stop();
    }
  }

  public getCurrentPixelRatio(): number {
    return this.currentPixelRatio;
  }

  public start(): void {
    if (this.profile !== 'auto') return;
    if (this.rafId !== null) return;
    if (typeof requestAnimationFrame === 'undefined') return;
    this.lastTs = null;
    this.slowStreak = 0;
    this.fastStreak = 0;
    const tick = (ts: number) => {
      if (this.rafId === null) return;
      if (this.lastTs !== null) {
        this.recordFrameDelta(ts - this.lastTs);
      }
      this.lastTs = ts;
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public stop(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
    this.lastTs = null;
    this.slowStreak = 0;
    this.fastStreak = 0;
  }

  /**
   * Feeds a frame duration in milliseconds. Exposed for deterministic unit testing
   * as well as internal rAF loop measurement.
   */
  public recordFrameDelta(deltaMs: number): void {
    if (this.profile !== 'auto' || !Number.isFinite(deltaMs) || deltaMs <= 0) return;

    // Ignore huge background-tab jumps (> 250ms) so switching tabs doesn't trigger DPR drops
    if (deltaMs > 250) {
      this.slowStreak = 0;
      this.fastStreak = 0;
      return;
    }

    if (deltaMs > this.slowFrameMs) {
      this.slowStreak += 1;
      this.fastStreak = 0;
      if (this.slowStreak >= this.slowStreakThreshold) {
        this.slowStreak = 0;
        const nextDpr = Math.max(
          this.minPixelRatio,
          Number((this.currentPixelRatio - this.stepSize).toFixed(2)),
        );
        if (nextDpr < this.currentPixelRatio) {
          this.currentPixelRatio = nextDpr;
          this.onStepDownDpr(nextDpr);
        }
      }
      return;
    }

    this.slowStreak = 0;
    if (deltaMs <= this.fastFrameMs && this.currentPixelRatio < this.basePixelRatio) {
      this.fastStreak += 1;
      if (this.fastStreak >= this.fastStreakThreshold) {
        this.fastStreak = 0;
        const nextDpr = Math.min(
          this.basePixelRatio,
          Number((this.currentPixelRatio + this.stepSize).toFixed(2)),
        );
        if (nextDpr > this.currentPixelRatio) {
          this.currentPixelRatio = nextDpr;
          (this.onRestoreDpr ?? this.onStepDownDpr)(nextDpr);
        }
      }
    } else {
      this.fastStreak = 0;
    }
  }
}
