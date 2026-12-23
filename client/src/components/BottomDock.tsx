import { memo, useEffect, useRef } from 'react';
import { Compass, Map as MapIcon, Mountain, Users } from 'lucide-react';

export type NavTab = 'map' | 'route' | 'group' | 'mountain';

interface BottomDockProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  unreadGroupCount?: number;
}

const TABS: Array<{ id: NavTab; label: string; Icon: typeof MapIcon }> = [
  { id: 'map', label: 'Map', Icon: MapIcon },
  { id: 'route', label: 'Route', Icon: Compass },
  { id: 'group', label: 'Group', Icon: Users },
  { id: 'mountain', label: 'Mountain', Icon: Mountain },
];

export const BottomDock = memo(function BottomDock({ activeTab, onSelectTab, unreadGroupCount }: BottomDockProps) {
  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const el = navRef.current;
    if (!el) return;

    let active = true;
    const updateClearance = () => {
      if (!active) return;
      const h = el.getBoundingClientRect().height;
      if (h > 0) {
        document.documentElement.style.setProperty(
          '--dock-clearance',
          `${Math.max(Math.ceil(h + 12), 78)}px`,
        );
      }
    };

    updateClearance();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateClearance) : null;
    ro?.observe(el);
    window.addEventListener('resize', updateClearance);
    window.visualViewport?.addEventListener('resize', updateClearance);
    if (typeof document.fonts?.ready?.then === 'function') {
      void document.fonts.ready.then(updateClearance);
    }

    return () => {
      active = false;
      ro?.disconnect();
      window.removeEventListener('resize', updateClearance);
      window.visualViewport?.removeEventListener('resize', updateClearance);
    };
  }, []);

  return (
    <nav
      ref={navRef}
      aria-label="Primary navigation"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:pb-3"
    >
      <div className="hud-glass pointer-events-auto mx-auto grid w-full max-w-md grid-cols-4 gap-1 rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/92 p-1 shadow-md">
        {TABS.map(({ id, label, Icon }) => {
          const selected = activeTab === id;
          const showUnreadBadge =
            id === 'group' &&
            typeof unreadGroupCount === 'number' &&
            unreadGroupCount > 0 &&
            activeTab !== 'group';
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(selected && id !== 'map' ? 'map' : id)}
              aria-current={selected ? 'page' : undefined}
              className={`hud-press touch-target flex flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-1 text-[11px] font-semibold sm:flex-row sm:gap-1.5 sm:px-2.5 sm:text-xs ${
                selected
                  ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                  : 'text-[var(--color-ink-muted)] hover:bg-[var(--color-bg-surface)] hover:text-[var(--color-ink-primary)]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
              {showUnreadBadge && (
                <span
                  aria-label={`${unreadGroupCount} unread group messages`}
                  className="tabular-nums inline-flex min-w-[18px] items-center justify-center rounded-full bg-[var(--color-control-selected-bg)] px-1.5 py-0.5 text-[10px] font-bold leading-none text-[var(--color-control-selected-fg)]"
                >
                  {unreadGroupCount > 99 ? '99+' : unreadGroupCount}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
});
