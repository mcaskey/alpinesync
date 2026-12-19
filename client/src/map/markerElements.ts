import type {
  GroupMember,
  InterceptResult,
  LiftWaitEstimate,
  MeetupPin,
  MountainPoi,
  TrackPoint,
  WaitBadge,
} from '@alpinesync/core';

const WAIT_STYLES: Record<WaitBadge, { bg: string; border: string; fg: string }> = {
  '<5m': { bg: '#1F7A4C', border: '#A7F3D0', fg: '#FFFFFF' },
  '10m': { bg: '#D97706', border: '#FDE68A', fg: '#FFFFFF' },
  '20m+': { bg: '#C8352B', border: '#FECACA', fg: '#FFFFFF' },
};

const FONT_STACK = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

export function createMemberMarkerElement(
  member: GroupMember,
  theme: 'light' | 'dark',
  onSelect?: (memberId: string) => void,
): HTMLElement {
  const isDark = theme === 'dark';
  const root = document.createElement('button');
  root.type = 'button';
  root.setAttribute('aria-label', `${member.name} — ${member.runOrLiftLabel}`);
  root.style.cssText = [
    'position: relative',
    'display: flex',
    'flex-direction: column',
    'align-items: center',
    'background: transparent',
    'border: none',
    'padding: 0',
    'cursor: pointer',
    `font-family: ${FONT_STACK}`,
    `opacity: ${member.sharingActive ? '1' : '0.48'}`,
  ].join(';');

  // Directional heading cone
  const cone = document.createElement('div');
  cone.style.cssText = [
    'position: absolute',
    'top: -12px',
    'left: 50%',
    'width: 34px',
    'height: 34px',
    'pointer-events: none',
    `transform: translate(-50%, 0) rotate(${member.heading.bearingDeg}deg)`,
    'transform-origin: 50% 24px',
  ].join(';');
  cone.innerHTML = `<svg width="34" height="34" viewBox="0 0 34 34" fill="none"><path d="M17 2L25 22H9L17 2Z" fill="${member.color}" fill-opacity="0.34"/></svg>`;

  // Avatar circle
  const avatar = document.createElement('div');
  avatar.style.cssText = [
    'position: relative',
    'z-index: 2',
    'width: 28px',
    'height: 28px',
    'border-radius: 9999px',
    `background: ${member.color}`,
    'border: 2.5px solid #FFFFFF',
    'box-shadow: 0 3px 10px rgba(15, 23, 42, 0.32)',
    'display: flex',
    'align-items: center',
    'justify-content: center',
    'color: #FFFFFF',
    'font-size: 10px',
    'font-weight: 700',
    'letter-spacing: 0.02em',
  ].join(';');
  avatar.textContent = member.initials;

  // Status chip
  const chip = document.createElement('div');
  chip.style.cssText = [
    'margin-top: 3px',
    'padding: 2px 6px',
    'border-radius: 9999px',
    `background: ${isDark ? 'rgba(15, 23, 42, 0.92)' : 'rgba(255, 255, 255, 0.94)'}`,
    `color: ${isDark ? '#F1F5F9' : '#0F172A'}`,
    `border: 1px solid ${isDark ? 'rgba(148, 163, 184, 0.28)' : 'rgba(15, 23, 42, 0.12)'}`,
    'box-shadow: 0 2px 6px rgba(15, 23, 42, 0.16)',
    'font-size: 10px',
    'font-weight: 600',
    'white-space: nowrap',
    'line-height: 1.2',
  ].join(';');
  const etaSuffix = member.heading.etaMin > 0 ? ` · ${member.heading.etaMin}m` : '';
  chip.textContent = `${member.name.split(' ')[0]} · ${member.runOrLiftLabel}${etaSuffix}`;

  root.appendChild(cone);
  root.appendChild(avatar);
  root.appendChild(chip);

  if (onSelect) {
    root.addEventListener('click', (e) => {
      e.stopPropagation();
      onSelect(member.id);
    });
  }

  return root;
}

export function createWaitBadgeElement(
  estimate: LiftWaitEstimate,
  theme: 'light' | 'dark',
  onSelectNode?: (nodeId: string) => void,
  fromNodeId?: string,
): HTMLElement {
  const isDark = theme === 'dark';
  const style = WAIT_STYLES[estimate.badge];
  const el = document.createElement('button');
  el.type = 'button';
  el.setAttribute('aria-label', `${estimate.liftName} wait ${estimate.badge}`);
  el.style.cssText = [
    'min-width: 44px',
    'min-height: 44px',
    'display: inline-flex',
    'align-items: center',
    'justify-content: center',
    'background: transparent',
    'border: none',
    'padding: 0',
    'cursor: pointer',
  ].join(';');

  const pill = document.createElement('span');
  pill.style.cssText = [
    'display: inline-flex',
    'align-items: center',
    'gap: 4px',
    'padding: 2px 7px',
    'border-radius: 9999px',
    `background: ${isDark ? 'rgba(15, 23, 42, 0.92)' : 'rgba(255, 255, 255, 0.94)'}`,
    `color: ${isDark ? '#F1F5F9' : '#0F172A'}`,
    `border: 1px solid ${isDark ? 'rgba(148, 163, 184, 0.28)' : 'rgba(15, 23, 42, 0.14)'}`,
    'box-shadow: 0 2px 6px rgba(15, 23, 42, 0.18)',
    `font-family: ${FONT_STACK}`,
    'font-size: 10px',
    'font-weight: 700',
    'font-variant-numeric: tabular-nums',
    'white-space: nowrap',
    'line-height: 1.2',
  ].join(';');

  const dot = document.createElement('span');
  dot.style.cssText = [
    'width: 7px',
    'height: 7px',
    'border-radius: 9999px',
    `background: ${style.bg}`,
    'flex-shrink: 0',
  ].join(';');

  const text = document.createElement('span');
  text.textContent = estimate.badge;

  pill.appendChild(dot);
  pill.appendChild(text);
  el.appendChild(pill);

  if (onSelectNode && fromNodeId) {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      onSelectNode(fromNodeId);
    });
  }
  return el;
}

export function createPoiMarkerElement(
  poi: MountainPoi,
  isSelected: boolean,
  theme: 'light' | 'dark',
  onSelect?: (poi: MountainPoi) => void,
): HTMLElement {
  const isDark = theme === 'dark';
  const bg =
    poi.kind === 'patrol'
      ? '#C8352B'
      : poi.kind === 'restaurant'
        ? '#0F766E'
        : poi.kind === 'viewpoint'
          ? '#1D5FA8'
          : '#475569';

  const el = document.createElement('button');
  el.type = 'button';
  el.setAttribute('aria-label', `${poi.name} (${poi.kind})`);
  el.style.cssText = [
    'min-width: 44px',
    'min-height: 44px',
    'display: inline-flex',
    'align-items: center',
    'justify-content: center',
    'background: transparent',
    'border: none',
    'padding: 0',
    'cursor: pointer',
    `opacity: ${poi.isOpenNow ? '1' : '0.65'}`,
  ].join(';');

  const pill = document.createElement('span');
  pill.style.cssText = [
    'display: inline-flex',
    'align-items: center',
    'gap: 4px',
    'padding: 3px 7px 3px 4px',
    'border-radius: 9999px',
    `background: ${isSelected ? '#1D5FA8' : isDark ? 'rgba(15, 23, 42, 0.9)' : 'rgba(255, 255, 255, 0.94)'}`,
    `color: ${isSelected ? '#FFFFFF' : isDark ? '#E2E8F0' : '#0F172A'}`,
    `border: 1.5px solid ${isSelected ? '#93C5FD' : isDark ? 'rgba(148, 163, 184, 0.3)' : 'rgba(15, 23, 42, 0.14)'}`,
    'box-shadow: 0 2px 8px rgba(15, 23, 42, 0.2)',
    `font-family: ${FONT_STACK}`,
    'font-size: 10px',
    'font-weight: 600',
    'white-space: nowrap',
  ].join(';');

  const dot = document.createElement('span');
  dot.style.cssText = [
    'width: 16px',
    'height: 16px',
    'border-radius: 9999px',
    `background: ${bg}`,
    'color: #FFFFFF',
    'display: inline-flex',
    'align-items: center',
    'justify-content: center',
    'font-size: 9px',
    'font-weight: 800',
  ].join(';');
  dot.textContent =
    poi.kind === 'patrol' ? '+' : poi.kind === 'restaurant' ? 'H' : poi.kind === 'viewpoint' ? 'V' : 'R';

  const label = document.createElement('span');
  label.textContent = poi.name;

  pill.appendChild(dot);
  pill.appendChild(label);
  el.appendChild(pill);

  if (onSelect) {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      onSelect(poi);
    });
  }
  return el;
}

export function createMeetupMarkerElement(
  pin: MeetupPin,
  theme: 'light' | 'dark',
  onSelectNode?: (nodeId: string) => void,
): HTMLElement {
  const isDark = theme === 'dark';
  const el = document.createElement('button');
  el.type = 'button';
  el.setAttribute('aria-label', `Meetup: ${pin.label}`);
  el.style.cssText = [
    'display: flex',
    'flex-direction: column',
    'align-items: center',
    'background: transparent',
    'border: none',
    'padding: 0',
    'cursor: pointer',
    `font-family: ${FONT_STACK}`,
  ].join(';');

  const badge = document.createElement('div');
  badge.style.cssText = [
    'padding: 3px 8px',
    'border-radius: 9999px',
    'background: #F59E0B',
    'color: #111827',
    'border: 2px solid #FFFFFF',
    'box-shadow: 0 3px 10px rgba(245, 158, 11, 0.45)',
    'font-size: 10px',
    'font-weight: 800',
    'white-space: nowrap',
  ].join(';');
  badge.textContent = `MEET · ${pin.label}`;

  const stem = document.createElement('div');
  stem.style.cssText = [
    'width: 2px',
    'height: 8px',
    `background: ${isDark ? '#FCD34D' : '#B45309'}`,
  ].join(';');

  const dot = document.createElement('div');
  dot.style.cssText = [
    'width: 10px',
    'height: 10px',
    'border-radius: 9999px',
    'background: #F59E0B',
    'border: 2px solid #FFFFFF',
  ].join(';');

  el.appendChild(badge);
  el.appendChild(stem);
  el.appendChild(dot);

  if (onSelectNode) {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      onSelectNode(pin.nodeId);
    });
  }
  return el;
}

export function createUserPuckElement(bearingDeg: number): HTMLElement {
  const root = document.createElement('div');
  root.setAttribute('aria-label', 'Your GPS position');
  root.style.cssText = [
    'position: relative',
    'width: 40px',
    'height: 40px',
    'display: flex',
    'align-items: center',
    'justify-content: center',
    'pointer-events: none',
  ].join(';');

  const cone = document.createElement('div');
  cone.style.cssText = [
    'position: absolute',
    'inset: -2px',
    `transform: rotate(${bearingDeg}deg)`,
    'display: flex',
    'align-items: flex-start',
    'justify-content: center',
  ].join(';');
  cone.innerHTML =
    '<svg width="26" height="26" viewBox="0 0 26 26" fill="none"><path d="M13 1L20 15H6L13 1Z" fill="#1D5FA8" fill-opacity="0.32"/></svg>';

  const halo = document.createElement('div');
  halo.style.cssText = [
    'position: absolute',
    'width: 24px',
    'height: 24px',
    'border-radius: 9999px',
    'background: rgba(29, 95, 168, 0.22)',
  ].join(';');

  const core = document.createElement('div');
  core.style.cssText = [
    'position: relative',
    'width: 13px',
    'height: 13px',
    'border-radius: 9999px',
    'background: #1D5FA8',
    'border: 2.5px solid #FFFFFF',
    'box-shadow: 0 2px 6px rgba(15, 23, 42, 0.35)',
  ].join(';');

  root.appendChild(cone);
  root.appendChild(halo);
  root.appendChild(core);
  return root;
}

export function createReplayCursorElement(point: TrackPoint): HTMLElement {
  const root = document.createElement('div');
  root.setAttribute('aria-label', `Replay skier ${Math.round(point.speedKmh)} km/h`);
  root.style.cssText = [
    'display: flex',
    'flex-direction: column',
    'align-items: center',
    'pointer-events: none',
    `font-family: ${FONT_STACK}`,
  ].join(';');

  const arrow = document.createElement('div');
  arrow.style.cssText = `transform: rotate(${point.bearingDeg}deg);`;
  arrow.innerHTML =
    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M12 2L19 19L12 15.5L5 19L12 2Z" fill="#38BDF8" stroke="#0F172A" stroke-width="1.8"/></svg>';

  const tag = document.createElement('div');
  tag.style.cssText = [
    'margin-top: 2px',
    'padding: 1px 6px',
    'border-radius: 9999px',
    'background: rgba(15, 23, 42, 0.9)',
    'color: #38BDF8',
    'font-size: 10px',
    'font-weight: 700',
    'font-variant-numeric: tabular-nums',
    'white-space: nowrap',
  ].join(';');
  tag.textContent = `${Math.round(point.speedKmh)} km/h · ${Math.round(point.elevationM)}m`;

  root.appendChild(arrow);
  root.appendChild(tag);
  return root;
}

export function createPeakLabelElement(
  peak: { name: string; elevationM: number },
  theme: 'light' | 'dark',
): HTMLElement {
  const isDark = theme === 'dark';
  const el = document.createElement('div');
  el.style.cssText = [
    'pointer-events: none',
    `font-family: ${FONT_STACK}`,
    'font-size: 10px',
    'font-weight: 700',
    'letter-spacing: 0.02em',
    `color: ${isDark ? '#CBD5E1' : '#334155'}`,
    `text-shadow: ${isDark ? '0 1px 3px rgba(0,0,0,0.85)' : '0 1px 2px rgba(255,255,255,0.9)'}`,
    'white-space: nowrap',
  ].join(';');
  el.textContent = `▲ ${peak.name} ${peak.elevationM}m`;
  return el;
}

export function createInterceptRendezvousElement(
  interceptResult: InterceptResult,
  onSelectNode?: (nodeId: string) => void,
): HTMLElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.style.cssText = [
    'min-width: 44px',
    'min-height: 44px',
    'display: inline-flex',
    'align-items: center',
    'justify-content: center',
    'background: transparent',
    'border: none',
    'padding: 0',
    'cursor: pointer',
  ].join(';');

  const pill = document.createElement('span');
  pill.style.cssText = [
    'padding: 3px 8px',
    'border-radius: 9999px',
    'background: #10B981',
    'color: #FFFFFF',
    'border: 2px solid #FFFFFF',
    'box-shadow: 0 3px 10px rgba(16, 185, 129, 0.4)',
    `font-family: ${FONT_STACK}`,
    'font-size: 10px',
    'font-weight: 700',
    'white-space: nowrap',
  ].join(';');
  pill.textContent = `INTERCEPT · ${interceptResult.rendezvousName} (${interceptResult.selfEtaMin}m)`;
  el.appendChild(pill);

  if (onSelectNode) {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      onSelectNode(interceptResult.rendezvousNodeId);
    });
  }
  return el;
}
