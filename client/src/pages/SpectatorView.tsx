import { useEffect, useMemo, useState } from 'react';
import { Clock, MapPin, Moon, Sun, Users, Utensils } from 'lucide-react';
import type { LiftWaitEstimate } from '@alpinesync/core';
import { AlpineMapStage } from '../map/AlpineMapStage';
import { fetchShareSnapshot, type ShareSnapshot } from '../lib/api';

interface SpectatorViewProps {
  token: string;
}

export function SpectatorView({ token }: SpectatorViewProps) {
  const [snapshot, setSnapshot] = useState<ShareSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [is3D, setIs3D] = useState(true);
  const [focusTarget, setFocusTarget] = useState<{ lng: number; lat: number; zoom?: number } | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const data = await fetchShareSnapshot(token);
        if (!active) return;
        setSnapshot(data);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Share link unavailable or expired.');
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    const timer = window.setInterval(load, 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [token]);

  const waitMap = useMemo<Record<string, LiftWaitEstimate>>(() => {
    const map: Record<string, LiftWaitEstimate> = {};
    if (!snapshot) return map;
    for (const item of snapshot.waitEstimates) {
      map[item.liftId] = item;
    }
    return map;
  }, [snapshot]);

  if (loading) {
    return (
      <main className="flex h-full w-full items-center justify-center bg-[var(--color-bg-canvas)] p-6 text-center">
        <div className="rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] p-6 shadow-lg">
          <h1 className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink-primary)]">
            Loading Live Spectator View
          </h1>
          <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
            Connecting to mountain group positions...
          </p>
        </div>
      </main>
    );
  }

  if (error || !snapshot) {
    return (
      <main className="flex h-full w-full items-center justify-center bg-[var(--color-bg-canvas)] p-6 text-center">
        <div className="max-w-sm rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] p-6 shadow-lg">
          <h1 className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink-primary)]">
            Spectator Link Expired
          </h1>
          <p className="mt-2 text-sm text-[var(--color-ink-muted)]">
            {error || 'This live mountain share session is no longer active.'}
          </p>
          <a
            href="/"
            className="touch-target mt-4 inline-flex items-center justify-center rounded-xl bg-[var(--color-action-primary-bg)] px-5 text-sm font-semibold text-[var(--color-action-primary-fg)]"
          >
            Open AlpineSync
          </a>
        </div>
      </main>
    );
  }

  const { session, graph, members, meetupPins, opsOverrides } = snapshot;
  const expiresInMin = Math.max(0, Math.round((session.expiresAtMs - Date.now()) / 60000));
  const primaryPin = meetupPins[0] ?? null;
  const meetupPoi = primaryPin
    ? graph.pois.find((p) => p.nodeId === primaryPin.nodeId) ?? graph.pois[0]
    : graph.pois[0];

  return (
    <div className="relative h-full w-full overflow-hidden bg-[var(--color-bg-canvas)]">
      {/* Full-bleed read-only map */}
      <div className="absolute inset-0">
        <AlpineMapStage
          graph={graph}
          theme={theme}
          is3D={is3D}
          members={members}
          meetupPins={meetupPins}
          waitEstimates={waitMap}
          opsOverrides={opsOverrides}
          activeRoute={null}
          activeStepIndex={0}
          interceptResult={null}
          replayTrack={null}
          replayIndex={0}
          userPosition={null}
          focusTarget={focusTarget}
        />
      </div>

      {/* Top Spectator Header */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="pointer-events-auto mx-auto flex max-w-xl items-center justify-between gap-2 rounded-2xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/95 px-3 py-2 shadow-lg backdrop-blur-md">
          <div className="min-w-0">
            <h1 className="truncate font-[var(--font-display)] text-xl font-bold text-[var(--color-ink-primary)]">
              {graph.summary.name}
            </h1>
            <div className="flex items-center gap-2 text-xs text-[var(--color-ink-muted)]">
              <span>Group {session.groupCode}</span>
              <span className="tabular-nums inline-flex items-center gap-1 rounded-md bg-[var(--color-bg-surface)] px-1.5 py-0.5 font-medium text-[var(--color-ink-primary)]">
                <Clock className="h-3 w-3" />
                Expires in {expiresInMin}m
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIs3D((v) => !v)}
              aria-label={is3D ? 'Switch to 2D map' : 'Switch to 3D terrain'}
              className="touch-target rounded-xl bg-[var(--color-bg-surface)] px-3 font-[var(--font-mono)] text-xs font-bold text-[var(--color-ink-primary)]"
            >
              {is3D ? '3D' : '2D'}
            </button>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              aria-label={theme === 'light' ? 'Switch to Storm Dark' : 'Switch to Daylight'}
              className="touch-target flex items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
            >
              {theme === 'light' ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Bottom Read-Only Spectator Sheet */}
      <section
        aria-label="Live group and meetup summary"
        className="pointer-events-auto fixed inset-x-0 bottom-0 z-20 mx-auto max-h-[54vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border-t border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)]/96 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-2xl backdrop-blur-md"
      >
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[var(--color-action-primary-bg)]" />
            <h2 className="font-[var(--font-display)] text-lg font-bold text-[var(--color-ink-primary)]">
              Live Riders
            </h2>
          </div>
          <span className="text-xs text-[var(--color-ink-muted)]">Read-only view</span>
        </div>

        <div className="space-y-1">
          {members.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setFocusTarget({ lng: m.lng, lat: m.lat, zoom: 15 })}
              className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl bg-[var(--color-bg-surface)] px-2.5 py-1.5 text-left"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--color-border-whisper)] bg-[var(--color-bg-elevated)] text-xs font-bold text-[var(--color-ink-primary)]">
                  {m.initials}
                  <span
                    className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-[var(--color-bg-elevated)]"
                    style={{ backgroundColor: m.color || '#1D5FA8' }}
                  />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="break-words text-xs font-semibold leading-tight text-[var(--color-ink-primary)] sm:text-sm">
                    {m.name}
                  </div>
                  <div className="break-words text-[11px] leading-tight text-[var(--color-ink-muted)] sm:text-xs">
                    {m.heading.summary}
                  </div>
                </div>
              </div>
              <span className="tabular-nums shrink-0 text-xs font-medium text-[var(--color-ink-muted)]">
                {m.elevationM}m
              </span>
            </button>
          ))}
        </div>

        {primaryPin && (
          <div className="mt-2 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[var(--color-action-primary-bg)]" />
                <span className="text-xs font-semibold text-[var(--color-ink-primary)] sm:text-sm">
                  {primaryPin.label}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFocusTarget({ lng: primaryPin.lng, lat: primaryPin.lat, zoom: 15 })}
                className="text-xs font-semibold text-[var(--color-action-primary-bg)]"
              >
                Center
              </button>
            </div>
            {primaryPin.note && (
              <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">{primaryPin.note}</p>
            )}
          </div>
        )}

        {meetupPoi && (
          <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-[var(--color-bg-surface)] px-2.5 py-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ink-primary)]">
                <Utensils className="h-3.5 w-3.5 shrink-0 text-[var(--color-action-primary-bg)]" />
                <span className="break-words">{meetupPoi.name}</span>
              </div>
              <div className="break-words text-[11px] leading-tight text-[var(--color-ink-muted)] sm:text-xs">
                {meetupPoi.hours} · {meetupPoi.dietaryTags.map((t) => t.replace('_', ' ')).join(', ')}
              </div>
            </div>
            <span className="tabular-nums shrink-0 text-xs text-[var(--color-ink-muted)]">
              {meetupPoi.elevationM}m
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
