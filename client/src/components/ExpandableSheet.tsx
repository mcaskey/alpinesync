import { memo, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { hapticSelection } from '../lib/nativeBridge';
import {
  getSheetContainerClasses,
  resolveSwipeDirection,
  stepSheetSize,
  type SheetSize,
} from '../lib/sheetDetents';

interface ExpandableSheetProps {
  ariaLabel: string;
  title: string;
  subtitle?: string;
  icon: ReactNode;
  size: SheetSize;
  variant?: 'standard' | 'tall';
  pinnedLayout?: boolean;
  headerExtra?: ReactNode;
  onChangeSize: (next: SheetSize) => void;
  onClose: () => void;
  closeAriaLabel: string;
  sheetTestId: string;
  children: ReactNode;
}

function applyRubberBand(deltaY: number, size: SheetSize): number {
  const pastTopLimit = size === 'expanded' && deltaY < 0;
  const pastBottomLimit = size === 'compact' && deltaY > 0;
  if (pastTopLimit || pastBottomLimit) {
    return Math.round(deltaY * 0.25);
  }
  const maxTravel = 140;
  if (Math.abs(deltaY) <= maxTravel) {
    return Math.round(deltaY);
  }
  const sign = deltaY < 0 ? -1 : 1;
  const extra = Math.abs(deltaY) - maxTravel;
  return Math.round(sign * (maxTravel + extra * 0.25));
}

export const ExpandableSheet = memo(function ExpandableSheet({
  ariaLabel,
  title,
  subtitle,
  icon,
  size,
  variant = 'standard',
  pinnedLayout = false,
  headerExtra,
  onChangeSize,
  onClose,
  closeAriaLabel,
  sheetTestId,
  children,
}: ExpandableSheetProps) {
  const dragStartYRef = useRef<number | null>(null);
  const lastYRef = useRef<number>(0);
  const lastTimeRef = useRef<number>(0);
  const velocityYRef = useRef<number>(0);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const applySize = (next: SheetSize) => {
    if (next === size) return;
    hapticSelection();
    onChangeSize(next);
  };

  const resetDrag = () => {
    dragStartYRef.current = null;
    velocityYRef.current = 0;
    setIsDragging(false);
    setDragOffsetPx(0);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Synthetic pointer events in tests may not support pointer capture.
    }
    const now = performance.now();
    dragStartYRef.current = e.clientY;
    lastYRef.current = e.clientY;
    lastTimeRef.current = now;
    velocityYRef.current = 0;
    setIsDragging(true);
    setDragOffsetPx(0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const now = performance.now();
    const dt = Math.max(1, now - lastTimeRef.current);
    const instVelocity = (e.clientY - lastYRef.current) / dt;
    velocityYRef.current = velocityYRef.current * 0.4 + instVelocity * 0.6;
    lastYRef.current = e.clientY;
    lastTimeRef.current = now;

    const rawDelta = e.clientY - dragStartYRef.current;
    setDragOffsetPx(applyRubberBand(rawDelta, size));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const totalDelta = e.clientY - dragStartYRef.current;
    const velocity = velocityYRef.current;
    resetDrag();

    const isTap = Math.abs(totalDelta) < 6 && Math.abs(velocity) < 0.25;
    if (isTap) {
      const next: SheetSize =
        size === 'compact' ? 'default' : size === 'expanded' ? 'default' : 'compact';
      applySize(next);
      return;
    }

    let dir: 'expand' | 'contract' | null = null;
    if (velocity <= -0.45 && totalDelta < -10) {
      dir = 'expand';
    } else if (velocity >= 0.45 && totalDelta > 10) {
      dir = 'contract';
    } else {
      dir = resolveSwipeDirection(totalDelta);
    }

    if (dir) {
      const isFastFullFlick = Math.abs(velocity) >= 1.15 || Math.abs(totalDelta) >= 140;
      const firstStep = stepSheetSize(size, dir);
      const next = isFastFullFlick ? stepSheetSize(firstStep, dir) : firstStep;
      applySize(next);
    }
  };

  const baseSheetClasses = getSheetContainerClasses(size, variant);
  const resolvedSheetClasses = pinnedLayout
    ? baseSheetClasses.replace('overflow-y-auto', 'flex flex-col overflow-hidden')
    : baseSheetClasses;

  return (
    <aside
      aria-label={ariaLabel}
      data-testid={sheetTestId}
      data-sheet-size={size}
      className={`hud-glass ${resolvedSheetClasses}`}
      style={{
        transform: `translate3d(0, ${dragOffsetPx}px, 0)`,
        transition: isDragging
          ? 'none'
          : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), max-height 200ms ease-out, width 200ms ease-out',
        willChange: isDragging ? 'transform' : undefined,
      }}
    >
      {/* Glove-friendly Swipe / Tap Detent Handle */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={`Resize ${title} panel`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={resetDrag}
        className="flex shrink-0 cursor-ns-resize touch-none items-center justify-center pb-1.5 pt-0.5"
      >
        <span className="h-1 w-9 rounded-full bg-[var(--color-border-whisper)]" />
      </div>

      {/* Header Row with Contract / Expand / Close */}
      <div className="flex shrink-0 items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            if (size === 'compact') applySize('default');
          }}
          className={`hud-press flex min-w-0 flex-1 items-center gap-2 text-left ${
            size === 'compact' ? 'cursor-pointer' : 'cursor-default'
          }`}
        >
          <span className="shrink-0">{icon}</span>
          <div className="min-w-0 flex-1">
            <h2
              className={`truncate font-[var(--font-display)] font-bold text-[var(--color-ink-primary)] ${
                pinnedLayout ? 'text-xl leading-tight' : 'text-2xl leading-none'
              }`}
            >
              {title}
            </h2>
            {subtitle && (
              <p className="tabular-nums mt-0.5 truncate text-[11px] text-[var(--color-ink-muted)]">
                {subtitle}
              </p>
            )}
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {size !== 'compact' && headerExtra}
          <button
            type="button"
            data-testid="sheet-contract-btn"
            onClick={() => applySize(stepSheetSize(size, 'contract'))}
            disabled={size === 'compact'}
            aria-label={`Contract ${title}`}
            title={`Contract ${title}`}
            className="hud-press flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)] disabled:opacity-35"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
          <button
            type="button"
            data-testid="sheet-expand-btn"
            onClick={() => applySize(stepSheetSize(size, 'expand'))}
            disabled={size === 'expanded'}
            aria-label={`Expand ${title}`}
            title={`Expand ${title}`}
            className="hud-press flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)] disabled:opacity-35"
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeAriaLabel}
            className="hud-press flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {size !== 'compact' && (
        <div
          className={
            pinnedLayout ? 'mt-2.5 flex min-h-0 flex-1 flex-col overflow-hidden' : 'mt-3'
          }
        >
          {children}
        </div>
      )}
    </aside>
  );
});
