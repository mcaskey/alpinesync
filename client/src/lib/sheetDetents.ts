export type SheetSize = 'compact' | 'default' | 'expanded';

export function stepSheetSize(
  current: SheetSize,
  direction: 'expand' | 'contract',
): SheetSize {
  if (direction === 'expand') {
    if (current === 'compact') return 'default';
    return 'expanded';
  }
  if (current === 'expanded') return 'default';
  return 'compact';
}

export function resolveSwipeDirection(
  deltaY: number,
  thresholdPx = 28,
): 'expand' | 'contract' | null {
  if (deltaY <= -thresholdPx) return 'expand';
  if (deltaY >= thresholdPx) return 'contract';
  return null;
}

export function getSheetContainerClasses(
  size: SheetSize,
  variant: 'standard' | 'tall' = 'standard',
): string {
  const base =
    'alpine-contain-panel pointer-events-auto fixed inset-x-2 bottom-[4.55rem] z-30 mx-auto max-w-lg rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/96 shadow-xl backdrop-blur-md transition-[max-height,width] duration-200 ease-out lg:inset-x-auto lg:left-4 lg:top-[4.5rem] lg:mx-0';

  if (size === 'compact') {
    return `${base} max-h-[84px] overflow-hidden px-3.5 py-2 lg:bottom-auto lg:w-[372px]`;
  }
  if (size === 'expanded') {
    return `${base} max-h-[82vh] overflow-y-auto px-3.5 pb-3.5 pt-2 lg:bottom-[4.75rem] lg:max-h-none lg:w-[460px]`;
  }
  const defaultMaxH = variant === 'tall' ? 'max-h-[48vh]' : 'max-h-[46vh]';
  return `${base} ${defaultMaxH} overflow-y-auto px-3.5 pb-3.5 pt-2 lg:bottom-[4.75rem] lg:max-h-none lg:w-[372px]`;
}

export function computeSheetMapPadding(
  isDesktop: boolean,
  hasDrawer: boolean,
  hasInspect: boolean,
  sheetSize: SheetSize,
): { top: number; right: number; bottom: number; left: number } {
  if (isDesktop) {
    const left = hasDrawer
      ? sheetSize === 'compact'
        ? 24
        : sheetSize === 'expanded'
          ? 488
          : 404
      : hasInspect
        ? 404
        : 24;
    return {
      top: 72,
      right: 24,
      bottom: 84,
      left,
    };
  }

  const bottom = hasDrawer
    ? sheetSize === 'compact'
      ? 156
      : sheetSize === 'expanded'
        ? 420
        : 320
    : 88;
  return {
    top: 68,
    right: 16,
    bottom,
    left: 16,
  };
}
