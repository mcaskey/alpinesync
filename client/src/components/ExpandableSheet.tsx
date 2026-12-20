import { useRef, type ReactNode } from 'react';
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
  headerExtra?: ReactNode;
  onChangeSize: (next: SheetSize) => void;
  onClose: () => void;
  closeAriaLabel: string;
  sheetTestId: string;
  children: ReactNode;
}

export function ExpandableSheet({
  ariaLabel,
  title,
  subtitle,
  icon,
  size,
  variant = 'standard',
  headerExtra,
  onChangeSize,
  onClose,
  closeAriaLabel,
  sheetTestId,
  children,
}: ExpandableSheetProps) {
  const dragStartYRef = useRef<number | null>(null);
  const swipedRef = useRef(false);

  const applySize = (next: SheetSize) => {
    if (next === size) return;
    hapticSelection();
    onChangeSize(next);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartYRef.current = e.clientY;
    swipedRef.current = false;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null || swipedRef.current) return;
    const dir = resolveSwipeDirection(e.clientY - dragStartYRef.current);
    if (dir) {
      swipedRef.current = true;
      dragStartYRef.current = null;
      applySize(stepSheetSize(size, dir));
    }
  };

  const handlePointerUp = () => {
    if (dragStartYRef.current !== null && !swipedRef.current) {
      const next: SheetSize =
        size === 'compact' ? 'default' : size === 'expanded' ? 'default' : 'compact';
      applySize(next);
    }
    dragStartYRef.current = null;
    swipedRef.current = false;
  };

  return (
    <aside
      aria-label={ariaLabel}
      data-testid={sheetTestId}
      data-sheet-size={size}
      className={getSheetContainerClasses(size, variant)}
    >
      {/* Glove-friendly Swipe / Tap Detent Handle */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={`Resize ${title} panel`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          dragStartYRef.current = null;
          swipedRef.current = false;
        }}
        className="flex cursor-ns-resize touch-none items-center justify-center pb-1.5 pt-0.5"
      >
        <span className="h-1 w-9 rounded-full bg-[var(--color-border-whisper)]" />
      </div>

      {/* Header Row with Contract / Expand / Close */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            if (size === 'compact') applySize('default');
          }}
          className={`flex min-w-0 flex-1 items-center gap-2 text-left ${
            size === 'compact' ? 'cursor-pointer' : 'cursor-default'
          }`}
        >
          <span className="shrink-0">{icon}</span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-[var(--font-display)] text-2xl font-bold leading-none text-[var(--color-ink-primary)]">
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
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)] transition-opacity duration-150 disabled:opacity-35"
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
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)] transition-opacity duration-150 disabled:opacity-35"
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeAriaLabel}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {size !== 'compact' && <div className="mt-3">{children}</div>}
    </aside>
  );
}
