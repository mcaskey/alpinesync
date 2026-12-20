import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Crosshair,
  Globe,
  Lock,
  MapPin,
  MessageSquare,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  ASPECT_OPTIONS,
  ATTRACTION_CATEGORY_META,
  KICKER_SIZE_OPTIONS,
  LANDING_OPTIONS,
  SNOW_CONDITION_OPTIONS,
  type AttractionCategory,
  type AttractionVisibility,
  type MountainAttraction,
} from '../lib/communityService';
import type { AlpineGroup } from '../lib/socialService';

export interface AddAttractionSaveInput {
  id?: string;
  mountainArea: string;
  title: string;
  category: AttractionCategory;
  visibility: AttractionVisibility;
  groupId: string | null;
  lat: number;
  lng: number;
  elevationM: number;
  difficulty: string;
  description: string;
  kickerSize: string;
  landingSteepness: string;
  snowCondition: string;
  aspect: string;
  bestTime: string;
  accessHint: string;
  hazards: string;
  chatEnabled: boolean;
}

export interface AddAttractionDialogProps {
  open: boolean;
  mountainName: string;
  initialCoords: { lat: number; lng: number; elevationM: number };
  groups: AlpineGroup[];
  activeGroupId: string | null;
  editingAttraction?: MountainAttraction | null;
  onUseMyGps?: () => Promise<{ lat: number; lng: number; elevationM: number } | null>;
  onPickOnMap?: () => void;
  onSave: (input: AddAttractionSaveInput) => Promise<void>;
  onClose: () => void;
}

const CATEGORY_ORDER: AttractionCategory[] = [
  'powder_stash',
  'resort_kicker',
  'private_kicker',
  'rail_park',
  'cliff_drop',
  'scenic_spot',
  'apres_food',
  'other',
];

const VISIBILITY_OPTIONS: Array<{
  value: AttractionVisibility;
  label: string;
  hint: string;
  icon: typeof Globe;
}> = [
  { value: 'public', label: 'Public', hint: 'Visible to all riders', icon: Globe },
  { value: 'group', label: 'Squad', hint: 'Only selected squad', icon: Users },
  { value: 'private', label: 'Private', hint: 'Only you', icon: Lock },
];

const DIFFICULTY_OPTIONS = [
  { value: '', label: 'Any / Unrated' },
  { value: 'green', label: 'Green (Novice)' },
  { value: 'blue', label: 'Blue (Intermediate)' },
  { value: 'red', label: 'Red (Strong Interm.)' },
  { value: 'black', label: 'Black (Advanced)' },
  { value: 'double_black', label: 'Double Black (Expert)' },
  { value: 'freeride', label: 'Backcountry / Freeride' },
];

const INPUT_CLASS =
  'min-h-[44px] w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 text-base text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] sm:text-xs';

export function AddAttractionDialog({
  open,
  mountainName,
  initialCoords,
  groups,
  activeGroupId,
  editingAttraction = null,
  onUseMyGps,
  onPickOnMap,
  onSave,
  onClose,
}: AddAttractionDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<AttractionCategory>('powder_stash');
  const [visibility, setVisibility] = useState<AttractionVisibility>('public');
  const [groupId, setGroupId] = useState<string | null>(activeGroupId);
  const [coords, setCoords] = useState(initialCoords);
  const [difficulty, setDifficulty] = useState('');
  const [kickerSize, setKickerSize] = useState('');
  const [landingSteepness, setLandingSteepness] = useState('');
  const [snowCondition, setSnowCondition] = useState('');
  const [aspect, setAspect] = useState('');
  const [bestTime, setBestTime] = useState('');
  const [accessHint, setAccessHint] = useState('');
  const [hazards, setHazards] = useState('');
  const [description, setDescription] = useState('');
  const [chatEnabled, setChatEnabled] = useState(true);

  const [locatingGps, setLocatingGps] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setError(null);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const wasOpenRef = useRef(false);
  const lastEditingIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      lastEditingIdRef.current = null;
      return;
    }
    const editingId = editingAttraction?.id ?? null;
    if (wasOpenRef.current && lastEditingIdRef.current === editingId) {
      return;
    }
    wasOpenRef.current = true;
    lastEditingIdRef.current = editingId;

    setError(null);
    if (editingAttraction) {
      setTitle(editingAttraction.title ?? '');
      setCategory(editingAttraction.category ?? 'other');
      setVisibility(editingAttraction.visibility ?? 'public');
      setGroupId(editingAttraction.group_id ?? activeGroupId ?? groups[0]?.id ?? null);
      setCoords({
        lat: editingAttraction.lat,
        lng: editingAttraction.lng,
        elevationM: editingAttraction.elevation_m ?? initialCoords.elevationM,
      });
      setDifficulty(editingAttraction.difficulty ?? '');
      setKickerSize(editingAttraction.kicker_size ?? '');
      setLandingSteepness(editingAttraction.landing_steepness ?? '');
      setSnowCondition(editingAttraction.snow_condition ?? '');
      setAspect(editingAttraction.aspect ?? '');
      setBestTime(editingAttraction.best_time ?? '');
      setAccessHint(editingAttraction.access_hint ?? '');
      setHazards(editingAttraction.hazards ?? '');
      setDescription(editingAttraction.description ?? '');
      setChatEnabled(editingAttraction.chat_enabled ?? true);
    } else {
      setTitle('');
      setCategory('powder_stash');
      setVisibility('public');
      setGroupId(activeGroupId ?? groups[0]?.id ?? null);
      setCoords(initialCoords);
      setDifficulty('');
      setKickerSize('');
      setLandingSteepness('');
      setSnowCondition('');
      setAspect('');
      setBestTime('');
      setAccessHint('');
      setHazards('');
      setDescription('');
      setChatEnabled(true);
    }
  }, [open, editingAttraction, initialCoords, activeGroupId, groups]);

  const handleUseMyGps = async () => {
    if (!onUseMyGps) return;
    setError(null);
    setLocatingGps(true);
    try {
      const next = await onUseMyGps();
      if (next) {
        setCoords(next);
      } else {
        setError('Unable to lock GPS coordinates right now.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read GPS coordinates.');
    } finally {
      setLocatingGps(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Give this spot a short, clear title.');
      return;
    }
    if (visibility === 'group' && !groupId) {
      setError('Select a squad to share this squad-only spot with.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSave({
        id: editingAttraction?.id,
        mountainArea: editingAttraction?.mountain_area ?? mountainName,
        title: cleanTitle,
        category,
        visibility,
        groupId: visibility === 'group' ? groupId : null,
        lat: coords.lat,
        lng: coords.lng,
        elevationM: coords.elevationM,
        difficulty: difficulty.trim(),
        description: description.trim(),
        kickerSize: kickerSize.trim(),
        landingSteepness: landingSteepness.trim(),
        snowCondition: snowCondition.trim(),
        aspect: aspect.trim(),
        bestTime: bestTime.trim(),
        accessHint: accessHint.trim(),
        hazards: hazards.trim(),
        chatEnabled,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save mountain spot.');
    } finally {
      setSaving(false);
    }
  };

  const isEdit = Boolean(editingAttraction);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      aria-labelledby="add-attraction-dialog-title"
      className="overscroll-contain text-[var(--color-ink-primary)]"
    >
      <div className="max-h-[88dvh] overflow-y-auto p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]">
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="add-attraction-dialog-title"
                className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink-primary)]"
              >
                {isEdit ? 'Edit Mountain Spot' : 'Add Mountain Spot'}
              </h2>
              <p className="text-xs text-[var(--color-ink-muted)]">
                {mountainName} · Pin kickers, powder stashes, cliffs & huts
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close spot dialog"
            className="touch-target flex items-center justify-center rounded-xl bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-xl border border-[#B91C1C]/30 bg-[#B91C1C]/10 px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {/* Title */}
          <div>
            <label
              htmlFor="attraction-title"
              className="mb-1 block text-xs font-semibold text-[var(--color-ink-primary)]"
            >
              Spot Title
            </label>
            <input
              id="attraction-title"
              type="text"
              required
              maxLength={80}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. North Bowl Pillows or Secret Tree Kicker"
              className={INPUT_CLASS}
            />
          </div>

          {/* Category */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[var(--color-ink-primary)]">
              Category
            </span>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {CATEGORY_ORDER.map((cat) => {
                const meta = ATTRACTION_CATEGORY_META[cat];
                const selected = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`hud-press flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2 py-1.5 text-xs font-semibold transition-colors ${
                      selected
                        ? 'border-transparent bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                        : 'border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
                    }`}
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="truncate">{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Visibility & Squad */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[var(--color-ink-primary)]">
              Visibility
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {VISIBILITY_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const selected = visibility === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setVisibility(opt.value)}
                    className={`hud-press flex min-h-[44px] flex-col items-center justify-center rounded-xl border px-2 py-1.5 text-center transition-colors ${
                      selected
                        ? 'border-transparent bg-[var(--color-control-selected-bg)] text-[var(--color-control-selected-fg)]'
                        : 'border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] text-[var(--color-ink-primary)]'
                    }`}
                  >
                    <span className="flex items-center gap-1 text-xs font-semibold">
                      <Icon className="h-3.5 w-3.5" />
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {visibility === 'group' && (
              <div className="mt-2">
                {groups.length > 0 ? (
                  <select
                    aria-label="Select squad for this spot"
                    value={groupId ?? ''}
                    onChange={(e) => setGroupId(e.target.value || null)}
                    className={INPUT_CLASS}
                  >
                    <option value="">Choose a squad...</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.code})
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 py-2 text-xs text-[var(--color-ink-muted)]">
                    Join or create a squad first to share a squad-only spot.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Coordinates */}
          <div className="rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-ink-muted)]">
                  Coordinates
                </div>
                <div className="tabular-nums text-xs font-semibold text-[var(--color-ink-primary)]">
                  {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)} · {Math.round(coords.elevationM)} m
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {onUseMyGps && (
                  <button
                    type="button"
                    disabled={locatingGps}
                    onClick={() => void handleUseMyGps()}
                    className="hud-press flex min-h-[44px] items-center gap-1 rounded-xl bg-[var(--color-bg-elevated)] px-3 text-xs font-semibold text-[var(--color-ink-primary)] disabled:opacity-50"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    <span>{locatingGps ? 'Locking...' : 'My GPS'}</span>
                  </button>
                )}
                {onPickOnMap && (
                  <button
                    type="button"
                    onClick={onPickOnMap}
                    className="hud-press flex min-h-[44px] items-center gap-1 rounded-xl bg-[var(--color-bg-elevated)] px-3 text-xs font-semibold text-[var(--color-ink-primary)]"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    <span>Pick on Map</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Technical Details Grid */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="attraction-difficulty"
                className="mb-1 block text-xs font-semibold text-[var(--color-ink-primary)]"
              >
                Difficulty
              </label>
              <select
                id="attraction-difficulty"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className={INPUT_CLASS}
              >
                {DIFFICULTY_OPTIONS.map((opt) => (
                  <option key={opt.value || 'none'} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="attraction-aspect"
                className="mb-1 block text-xs font-semibold text-[var(--color-ink-primary)]"
              >
                Aspect
              </label>
              <select
                id="attraction-aspect"
                value={aspect}
                onChange={(e) => setAspect(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">Any Aspect</option>
                {ASPECT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="attraction-kicker-size"
                className="mb-1 block text-xs font-semibold text-[var(--color-ink-primary)]"
              >
                Kicker Size
              </label>
              <select
                id="attraction-kicker-size"
                value={kickerSize}
                onChange={(e) => setKickerSize(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">Not specified</option>
                {KICKER_SIZE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="attraction-landing"
                className="mb-1 block text-xs font-semibold text-[var(--color-ink-primary)]"
              >
                Landing Steepness
              </label>
              <select
                id="attraction-landing"
                value={landingSteepness}
                onChange={(e) => setLandingSteepness(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">Not specified</option>
                {LANDING_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="attraction-snow-condition"
                className="mb-1 block text-xs font-semibold text-[var(--color-ink-primary)]"
              >
                Snow Condition
              </label>
              <select
                id="attraction-snow-condition"
                value={snowCondition}
                onChange={(e) => setSnowCondition(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">Not specified</option>
                {SNOW_CONDITION_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Best Time, Access Hint, Hazards */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="attraction-best-time"
                className="mb-1 block text-xs font-semibold text-[var(--color-ink-primary)]"
              >
                Best Time
              </label>
              <input
                id="attraction-best-time"
                type="text"
                maxLength={100}
                value={bestTime}
                onChange={(e) => setBestTime(e.target.value)}
                placeholder="e.g. Morning before 11am"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="attraction-access-hint"
                className="mb-1 block text-xs font-semibold text-[var(--color-ink-primary)]"
              >
                Access Hint
              </label>
              <input
                id="attraction-access-hint"
                type="text"
                maxLength={140}
                value={accessHint}
                onChange={(e) => setAccessHint(e.target.value)}
                placeholder="e.g. Traverse left off Ridge Gate"
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="attraction-hazards"
              className="mb-1 block text-xs font-semibold text-[var(--color-ink-primary)]"
            >
              Hazards
            </label>
            <input
              id="attraction-hazards"
              type="text"
              maxLength={160}
              value={hazards}
              onChange={(e) => setHazards(e.target.value)}
              placeholder="e.g. Shark fins near landing, wind slab"
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label
              htmlFor="attraction-description"
              className="mb-1 block text-xs font-semibold text-[var(--color-ink-primary)]"
            >
              Description
            </label>
            <textarea
              id="attraction-description"
              rows={2}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Line notes, take-off speed, or stash details..."
              className="w-full rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 py-2 text-base text-[var(--color-ink-primary)] placeholder:text-[var(--color-ink-muted)] sm:text-xs"
            />
          </div>

          {/* Enable Comments & Spot Chat Toggle */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--color-border-whisper)] bg-[var(--color-bg-surface)] px-3 py-2.5">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 shrink-0 text-[var(--color-ink-muted)]" />
              <div>
                <div className="text-xs font-semibold text-[var(--color-ink-primary)]">
                  Enable Comments & Spot Chat
                </div>
                <div className="text-[11px] text-[var(--color-ink-muted)]">
                  Let riders post live condition tags and replies
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={chatEnabled}
              aria-label="Enable Comments & Spot Chat"
              data-testid="attraction-chat-toggle"
              onClick={() => setChatEnabled((prev) => !prev)}
              className={`relative inline-flex min-h-[44px] min-w-[52px] shrink-0 items-center rounded-full px-1 transition-colors ${
                chatEnabled
                  ? 'bg-[var(--color-action-primary-bg)]'
                  : 'bg-[var(--color-border-whisper)]'
              }`}
            >
              <span
                className={`inline-block h-6 w-6 rounded-full bg-white shadow-sm transition-transform ${
                  chatEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="hud-press min-h-[44px] rounded-xl bg-[var(--color-bg-surface)] px-4 text-xs font-semibold text-[var(--color-ink-primary)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="hud-press min-h-[44px] rounded-xl bg-[var(--color-action-primary-bg)] px-5 text-xs font-semibold text-[var(--color-action-primary-fg)] disabled:opacity-50"
            >
              {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Save Spot'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
