import { Compass, Map as MapIcon, Mountain, Users } from 'lucide-react';

export type NavTab = 'map' | 'route' | 'group' | 'mountain';

interface BottomDockProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

const TABS: Array<{ id: NavTab; label: string; Icon: typeof MapIcon }> = [
  { id: 'map', label: 'Map', Icon: MapIcon },
  { id: 'route', label: 'Route', Icon: Compass },
  { id: 'group', label: 'Group', Icon: Users },
  { id: 'mountain', label: 'Mountain', Icon: Mountain },
];

export function BottomDock({ activeTab, onSelectTab }: BottomDockProps) {
  return (
    <nav
      aria-label="Primary navigation"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <div className="pointer-events-auto mx-auto grid w-full max-w-md grid-cols-4 gap-1.5 rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/95 p-1.5 shadow-xl backdrop-blur-md">
        {TABS.map(({ id, label, Icon }) => {
          const selected = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={selected ? 'page' : undefined}
              className={`touch-target flex flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 text-xs font-semibold transition-colors duration-150 ${
                selected
                  ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                  : 'text-[var(--color-ink-muted)] hover:bg-[var(--color-bg-surface)] hover:text-[var(--color-ink-primary)]'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
