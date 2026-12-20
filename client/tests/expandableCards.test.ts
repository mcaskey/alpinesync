import { describe, expect, it } from 'vitest';
import {
  computeSheetMapPadding,
  getSheetContainerClasses,
  resolveSwipeDirection,
  stepSheetSize,
} from '../src/lib/sheetDetents';

describe('sheetDetents', () => {
  it('steps smoothly through compact, default, and expanded detents', () => {
    expect(stepSheetSize('compact', 'expand')).toBe('default');
    expect(stepSheetSize('default', 'expand')).toBe('expanded');
    expect(stepSheetSize('expanded', 'expand')).toBe('expanded');

    expect(stepSheetSize('expanded', 'contract')).toBe('default');
    expect(stepSheetSize('default', 'contract')).toBe('compact');
    expect(stepSheetSize('compact', 'contract')).toBe('compact');
  });

  it('resolves touch swipe direction only past threshold', () => {
    expect(resolveSwipeDirection(-35)).toBe('expand');
    expect(resolveSwipeDirection(35)).toBe('contract');
    expect(resolveSwipeDirection(-12)).toBeNull();
    expect(resolveSwipeDirection(15)).toBeNull();
  });

  it('returns distinct height/width classes per detent and adjusts map padding', () => {
    const compactCls = getSheetContainerClasses('compact');
    const defaultCls = getSheetContainerClasses('default');
    const expandedCls = getSheetContainerClasses('expanded');

    expect(compactCls).toContain('max-h-[84px]');
    expect(compactCls).toContain('bottom-[var(--dock-clearance)]');
    expect(defaultCls).toContain('min(46dvh,calc(100dvh-var(--hud-top-clearance)-var(--dock-clearance)-0.5rem))');
    expect(expandedCls).toContain('max-h-[calc(100dvh-var(--hud-top-clearance)-var(--dock-clearance)-0.5rem)]');
    expect(expandedCls).toContain('lg:w-[460px]');

    expect(computeSheetMapPadding(true, true, false, 'compact').left).toBe(24);
    expect(computeSheetMapPadding(true, true, false, 'default').left).toBe(404);
    expect(computeSheetMapPadding(true, true, false, 'expanded').left).toBe(488);

    expect(computeSheetMapPadding(false, true, false, 'compact').bottom).toBe(156);
    expect(computeSheetMapPadding(false, true, false, 'default').bottom).toBe(320);
    expect(computeSheetMapPadding(false, true, false, 'expanded').bottom).toBe(420);
  });
});
