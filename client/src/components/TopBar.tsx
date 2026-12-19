import { useMemo, useState } from 'react';
import { ChevronDown, MapPin, Moon, Search, ShieldAlert, Smartphone, Sun, X } from 'lucide-react';
import type { GroupMember, MountainEdge, MountainPoi, ResortGraph, ResortSummary } from '@alpinesync/core';
import { formatElevation, type UnitSystem } from '../lib/units';

interface TopBarProps {
  resorts: ResortSummary[];
  activeResort: ResortSummary;
  graph: ResortGraph | null;
  members: GroupMember[];
  theme: 'light' | 'dark';
  is3D: boolean;
  unitSystem?: UnitSystem;
  onSelectResort: (resortId: string) => void;
  onToggleTheme: () => void;
  onToggle3D: () => void;
  onOpenSos: () => void;
  onOpenDownloads: () => void;
  onFocusLocation: (lng: number, lat: number, zoom?: number) => void;
  onRouteToNode: (nodeId: string) => void;
  onSelectPoi: (poi: MountainPoi) => void;
  onSelectEdge?: (edgeId: string) => void;
  onSelectMember?: (memberId: string) => void;
}

export function TopBar({
  resorts,
  activeResort,
  graph,
  members,
  theme,
  is3D,
  unitSystem = 'metric',
  onSelectResort,
  onToggleTheme,
  onToggle3D,
  onOpenSos,
  onOpenDownloads,
  onFocusLocation,
  onRouteToNode,
  onSelectPoi,
  onSelectEdge,
  onSelectMember,
}: TopBarProps) {
  const [resortMenuOpen, setResortMenuOpen] = useState(false);
  const [resortFilter, setResortFilter] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const filteredResorts = useMemo(() => {
    const q = resortFilter.trim().toLowerCase();
    if (!q) return resorts;
    return resorts.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.region.toLowerCase().includes(q) ||
        r.country.toLowerCase().includes(q),
    );
  }, [resorts, resortFilter]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !graph) return { edges: [], pois: [], members: [] };
    const edges = graph.edges
      .filter((e) => e.name.toLowerCase().includes(q) || (e.number && e.number.toLowerCase().includes(q)))
      .slice(0, 5);
    const pois = graph.pois
      .filter((p) => p.name.toLowerCase().includes(q) || p.sector.toLowerCase().includes(q) || p.kind.toLowerCase().includes(q))
      .slice(0, 5);
    const matchedMembers = members
      .filter((m) => m.name.toLowerCase().includes(q) || m.heading.edgeName.toLowerCase().includes(q))
      .slice(0, 3);
    return { edges, pois, members: matchedMembers };
  }, [searchQuery, graph, members]);

  const handleEdgeClick = (edge: MountainEdge) => {
    const mid = edge.coordinates[Math.floor(edge.coordinates.length / 2)] ?? edge.coordinates[0];
    if (mid) onFocusLocation(mid[0], mid[1], 14.5);
    onSelectEdge?.(edge.id);
    setSearchOpen(false);
    setSearchQuery('');
  };

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex flex-col gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <div className="pointer-events-auto mx-auto flex w-full max-w-5xl items-center justify-between gap-1.5 rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/95 px-2 py-1.5 shadow-md backdrop-blur-md sm:gap-2">
        {/* Resort Selector */}
        <div className="relative min-w-0 flex-1 sm:flex-initial">
          <button
            type="button"
            onClick={() => {
              setResortMenuOpen((v) => !v);
              setSearchOpen(false);
            }}
            aria-label="Select ski resort"
            aria-expanded={resortMenuOpen}
            className="touch-target flex w-full min-w-0 items-center gap-1 rounded-xl px-1.5 text-left transition-colors duration-150 hover:bg-[var(--color-bg-surface)] sm:gap-2 sm:px-3"
          >
            <MapPin className="hidden h-4 w-4 shrink-0 text-[var(--color-ink-muted)] sm:block" />
            <span
              title={activeResort.name}
              className="min-w-0 flex-1 font-[var(--font-display)] text-[13px] font-bold leading-tight tracking-normal text-[var(--color-ink-primary)] min-[380px]:text-base sm:text-lg sm:tracking-wide"
            >
              {activeResort.name}
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--color-ink-muted)] sm:h-4 sm:w-4" />
          </button>

          {resortMenuOpen && (
            <div className="absolute left-0 top-full mt-2 w-[min(92vw,340px)] rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] p-2 shadow-xl">
              <div className="mb-2 flex items-center gap-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 py-1.5">
                <Search className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" />
                <input
                  type="search"
                  value={resortFilter}
                  onChange={(e) => setResortFilter(e.target.value)}
                  placeholder="Filter 50 resorts..."
                  aria-label="Filter 50 resorts"
                  className="w-full bg-transparent text-base text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] focus:outline-none sm:text-sm"
                />
              </div>
              <div className="max-h-72 overflow-y-auto">
                {filteredResorts.map((r) => {
                  const selected = r.id === activeResort.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        onSelectResort(r.id);
                        setResortMenuOpen(false);
                        setResortFilter('');
                      }}
                      className={`flex min-h-[48px] w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition-colors duration-150 ${
                        selected
                          ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                          : 'text-[var(--color-ink-primary)] hover:bg-[var(--color-bg-surface)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{r.name}</div>
                        <div className="truncate text-xs opacity-75">
                          {r.region}, {r.country}
                        </div>
                      </div>
                      <span className="tabular-nums ml-2 shrink-0 text-xs opacity-80">
                        {formatElevation(r.summitElevationM, unitSystem)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex shrink-0 items-center gap-0.5 min-[380px]:gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSearchOpen((v) => !v);
              setResortMenuOpen(false);
            }}
            aria-label="Search lifts, pistes, friends, or huts"
            aria-expanded={searchOpen}
            className={`flex min-h-[44px] min-w-[36px] items-center justify-center rounded-xl px-1.5 transition-colors duration-150 min-[380px]:min-w-[40px] min-[380px]:px-2 sm:min-h-[48px] sm:min-w-[48px] sm:px-3 ${
              searchOpen
                ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                : 'text-[var(--color-ink-primary)] hover:bg-[var(--color-bg-surface)]'
            }`}
          >
            <Search className="h-4 w-4 sm:h-5 sm:w-5" />
          </button>

          <button
            type="button"
            onClick={onToggle3D}
            aria-label={is3D ? 'Switch to 2D map' : 'Switch to 3D terrain'}
            className={`flex min-h-[44px] min-w-[36px] items-center justify-center rounded-xl px-1.5 font-[var(--font-mono)] text-xs font-bold transition-colors duration-150 min-[380px]:min-w-[40px] min-[380px]:px-2 sm:min-h-[48px] sm:min-w-[48px] sm:px-3 ${
              is3D
                ? 'bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                : 'bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
            }`}
          >
            {is3D ? '3D' : '2D'}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Enable Storm Night mode' : 'Enable Daylight Glare mode'}
            className="flex min-h-[44px] min-w-[36px] items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)] transition-colors duration-150 hover:opacity-90 min-[380px]:min-w-[40px] sm:min-h-[48px] sm:min-w-[48px]"
          >
            {theme === 'light' ? <Moon className="h-4 w-4 sm:h-5 sm:w-5" /> : <Sun className="h-4 w-4 sm:h-5 sm:w-5" />}
          </button>

          <button
            type="button"
            onClick={onOpenDownloads}
            aria-label="Get Android and iOS apps"
            title="Get Apps"
            className="hidden min-[380px]:flex min-h-[44px] min-w-[40px] items-center justify-center gap-1.5 rounded-xl bg-[var(--color-bg-surface)] px-2 text-xs font-semibold text-[var(--color-ink-primary)] transition-colors duration-150 hover:opacity-90 sm:min-h-[48px] sm:min-w-[48px] sm:px-3"
          >
            <Smartphone className="h-4 w-4 sm:h-5 sm:w-5" />
            <span className="hidden md:inline">Get Apps</span>
          </button>

          <button
            type="button"
            onClick={onOpenSos}
            aria-label="Emergency SOS"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-2 font-[var(--font-display)] text-xs font-bold tracking-wider text-[var(--color-ink-primary)] transition-colors duration-150 hover:bg-[var(--color-bg-canvas)] sm:min-h-[48px] sm:min-w-[48px] sm:gap-1.5 sm:px-3 sm:text-sm"
          >
            <span className="hidden h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-ops-alert)] min-[380px]:block" />
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[var(--color-ink-primary)] min-[380px]:h-4 min-[380px]:w-4" />
            <span>SOS</span>
          </button>
        </div>
      </div>

      {/* Global Search Popover */}
      {searchOpen && (
        <div className="pointer-events-auto mx-auto w-full max-w-xl rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] p-3 shadow-xl">
          <div className="flex items-center gap-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 py-2">
            <Search className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" />
            <input
              type="search"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search lifts, pistes, friends, or mountain places..."
              aria-label="Search lifts, pistes, friends, or mountain places"
              className="w-full bg-transparent text-base text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] focus:outline-none sm:text-sm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--color-ink-muted)] hover:bg-[var(--color-bg-elevated)]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {searchQuery.trim().length > 0 && (
            <div className="mt-2 max-h-72 space-y-1 overflow-y-auto">
              {searchResults.members.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    onFocusLocation(m.lng, m.lat, 15);
                    onSelectMember?.(m.id);
                    setSearchOpen(false);
                  }}
                  className="flex min-h-[48px] w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-[var(--color-bg-surface)]"
                >
                  <div>
                    <div className="font-semibold text-[var(--color-ink-primary)]">{m.name}</div>
                    <div className="text-xs text-[var(--color-ink-muted)]">{m.heading.summary}</div>
                  </div>
                  <span className="tabular-nums text-xs text-[var(--color-ink-muted)]">Rider</span>
                </button>
              ))}

              {searchResults.pois.map((poi) => (
                <button
                  key={poi.id}
                  type="button"
                  onClick={() => {
                    onSelectPoi(poi);
                    onFocusLocation(poi.lng, poi.lat, 15);
                    onRouteToNode(poi.nodeId);
                    setSearchOpen(false);
                  }}
                  className="flex min-h-[48px] w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-[var(--color-bg-surface)]"
                >
                  <div>
                    <div className="font-semibold text-[var(--color-ink-primary)]">{poi.name}</div>
                    <div className="text-xs text-[var(--color-ink-muted)]">
                      {poi.sector} · {formatElevation(poi.elevationM, unitSystem)}
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[var(--color-ink-primary)]">Route</span>
                </button>
              ))}

              {searchResults.edges.map((edge) => (
                <button
                  key={edge.id}
                  type="button"
                  onClick={() => handleEdgeClick(edge)}
                  className="flex min-h-[48px] w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-[var(--color-bg-surface)]"
                >
                  <div>
                    <div className="font-semibold text-[var(--color-ink-primary)]">
                      {edge.number ? `${edge.name} (#${edge.number})` : edge.name}
                    </div>
                    <div className="text-xs text-[var(--color-ink-muted)]">
                      {edge.kind === 'lift' ? 'Lift' : 'Piste'} · {edge.sector}
                    </div>
                  </div>
                  <span className="text-xs capitalize text-[var(--color-ink-muted)]">
                    {edge.status.replace('_', ' ')}
                  </span>
                </button>
              ))}

              {searchResults.edges.length === 0 &&
                searchResults.pois.length === 0 &&
                searchResults.members.length === 0 && (
                  <p className="px-3 py-4 text-center text-sm text-[var(--color-ink-muted)]">
                    No matching lifts, pistes, riders, or places found.
                  </p>
                )}
            </div>
          )}
        </div>
      )}
    </header>
  );
}
