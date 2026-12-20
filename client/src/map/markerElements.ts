import type {
  GroupMember,
  InterceptResult,
  LiftWaitEstimate,
  MeetupPin,
  MountainPoi,
  TrackPoint,
  WaitBadge,
} from '@alpinesync/core';

export type MarkerUnitSystem = 'metric' | 'imperial';

const WAIT_DOT_COLORS: Record<WaitBadge, string> = {
  '<5m': '#1F7A4C',
  '10m': '#B4690E',
  '20m+': '#B91C1C',
};

const POI_DOT_COLORS: Record<MountainPoi['kind'], string> = {
  restaurant: '#1F7A4C',
  patrol: '#B91C1C',
  restroom: '#4A525C',
  viewpoint: '#1D5FA8',
};

const FONT_SANS = '"Plus Jakarta Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const FONT_MONO = '"Chivo Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

export function formatMarkerElevation(
  elevationM: number,
  unitSystem: MarkerUnitSystem = 'metric',
): string {
  if (unitSystem === 'imperial') {
    return `${Math.round(elevationM * 3.28084)}ft`;
  }
  return `${Math.round(elevationM)}m`;
}

export function formatMarkerSpeed(
  speedKmh: number,
  unitSystem: MarkerUnitSystem = 'metric',
): string {
  if (unitSystem === 'imperial') {
    return `${Math.round(speedKmh * 0.621371)} mph`;
  }
  return `${Math.round(speedKmh)} km/h`;
}

export function createMemberMarkerElement(
  member: GroupMember,
  theme: 'light' | 'dark',
  onSelect?: (memberId: string) => void,
): HTMLElement {
  const isDark = theme === 'dark';
  const root = document.createElement('button');
  root.type = 'button';
  root.setAttribute('aria-label', `${member.name} · ${member.runOrLiftLabel}`);
  root.style.cssText = [
    'position: relative',
    'min-width: 44px',
    'min-height: 44px',
    'display: flex',
    'flex-direction: column',
    'align-items: center',
    'justify-content: center',
    'background: transparent',
    'border: none',
    'padding: 0',
    'cursor: pointer',
    `font-family: ${FONT_SANS}`,
    `opacity: ${member.sharingActive ? '1' : '0.48'}`,
  ].join(';');

  // Subtle neutral directional heading cone (60-30-10 monochrome restraint)
  const coneFill = isDark ? 'rgba(244, 246, 249, 0.22)' : 'rgba(16, 20, 24, 0.18)';
  const cone = document.createElement('div');
  cone.style.cssText = [
    'position: absolute',
    'top: -11px',
    'left: 50%',
    'width: 32px',
    'height: 32px',
    'pointer-events: none',
    `transform: translate(-50%, 0) rotate(${member.heading.bearingDeg}deg)`,
    'transform-origin: 50% 23px',
  ].join(';');
  cone.innerHTML = `<svg width="32" height="32" viewBox="0 0 32 32" fill="none"><path d="M16 2L23.5 21H8.5L16 2Z" fill="${coneFill}"/></svg>`;

  // High-contrast monochrome avatar medallion
  const avatar = document.createElement('div');
  avatar.style.cssText = [
    'position: relative',
    'z-index: 2',
    'width: 28px',
    'height: 28px',
    'border-radius: 9999px',
    `background: ${isDark ? '#F4F6F9' : '#101418'}`,
    `border: 2px solid ${isDark ? '#101418' : '#FFFFFF'}`,
    'box-shadow: 0 3px 10px rgba(16, 20, 24, 0.26)',
    'display: flex',
    'align-items: center',
    'justify-content: center',
    `color: ${isDark ? '#101418' : '#F9FAFB'}`,
    'font-size: 10px',
    'font-weight: 700',
    'letter-spacing: 0.02em',
  ].join(';');
  avatar.textContent = member.initials;

  // Frosted Wayfind status chip with tiny 6px semantic dot
  const chip = document.createElement('div');
  chip.style.cssText = [
    'margin-top: 3px',
    'display: inline-flex',
    'align-items: center',
    'gap: 5px',
    'padding: 2px 7px',
    'border-radius: 9999px',
    `background: ${isDark ? 'rgba(23, 28, 35, 0.94)' : 'rgba(255, 255, 255, 0.95)'}`,
    `color: ${isDark ? '#F4F6F9' : '#101418'}`,
    `border: 1px solid ${isDark ? 'rgba(244, 246, 249, 0.16)' : 'rgba(16, 20, 24, 0.12)'}`,
    'box-shadow: 0 2px 6px rgba(16, 20, 24, 0.16)',
    'font-size: 10px',
    'font-weight: 600',
    'white-space: nowrap',
    'line-height: 1.2',
  ].join(';');

  const dot = document.createElement('span');
  dot.style.cssText = [
    'width: 6px',
    'height: 6px',
    'border-radius: 9999px',
    `background: ${member.color}`,
    'flex-shrink: 0',
  ].join(';');

  const label = document.createElement('span');
  const firstName = member.name.split(' ')[0];
  const stateShort =
    member.heading.state === 'riding_lift'
      ? 'Lift'
      : member.heading.state === 'descending'
        ? 'Skiing'
        : 'Stop';
  const etaSuffix = member.heading.etaMin > 0 ? ` · ${member.heading.etaMin}m` : ` · ${stateShort}`;
  label.textContent = `${firstName}${etaSuffix}`;

  chip.appendChild(dot);
  chip.appendChild(label);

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
  const dotColor = WAIT_DOT_COLORS[estimate.badge];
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
    `background: ${isDark ? 'rgba(23, 28, 35, 0.94)' : 'rgba(255, 255, 255, 0.95)'}`,
    `color: ${isDark ? '#F4F6F9' : '#101418'}`,
    `border: 1px solid ${isDark ? 'rgba(244, 246, 249, 0.16)' : 'rgba(16, 20, 24, 0.12)'}`,
    'box-shadow: 0 2px 6px rgba(16, 20, 24, 0.16)',
    `font-family: ${FONT_MONO}`,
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
    `background: ${dotColor}`,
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
  const dotColor = POI_DOT_COLORS[poi.kind] ?? '#4A525C';

  const pillBg = isSelected
    ? isDark
      ? '#F4F6F9'
      : '#101418'
    : isDark
      ? 'rgba(23, 28, 35, 0.94)'
      : 'rgba(255, 255, 255, 0.95)';

  const pillFg = isSelected
    ? isDark
      ? '#101418'
      : '#F4F6F9'
    : isDark
      ? '#F4F6F9'
      : '#101418';

  const pillBorder = isSelected
    ? isDark
      ? 'rgba(16, 20, 24, 0.25)'
      : 'rgba(244, 246, 249, 0.28)'
    : isDark
      ? 'rgba(244, 246, 249, 0.16)'
      : 'rgba(16, 20, 24, 0.12)';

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
    `opacity: ${poi.isOpenNow ? '1' : '0.68'}`,
  ].join(';');

  const pill = document.createElement('span');
  pill.style.cssText = [
    'display: inline-flex',
    'align-items: center',
    'gap: 5px',
    'padding: 3px 8px',
    'border-radius: 9999px',
    `background: ${pillBg}`,
    `color: ${pillFg}`,
    `border: 1px solid ${pillBorder}`,
    'box-shadow: 0 2px 8px rgba(16, 20, 24, 0.18)',
    `font-family: ${FONT_SANS}`,
    'font-size: 10px',
    'font-weight: 600',
    'white-space: nowrap',
    'line-height: 1.2',
  ].join(';');

  const dot = document.createElement('span');
  const needsSubtleHalo = poi.kind === 'restroom' && ((isDark && !isSelected) || (!isDark && isSelected));
  dot.style.cssText = [
    'width: 7px',
    'height: 7px',
    'border-radius: 9999px',
    `background: ${dotColor}`,
    needsSubtleHalo ? 'box-shadow: 0 0 0 1px rgba(244, 246, 249, 0.45)' : '',
    'flex-shrink: 0',
  ]
    .filter(Boolean)
    .join(';');

  const label = document.createElement('span');
  label.textContent = poi.kind === 'restroom' ? `WC · ${poi.name}` : poi.name;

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
  const plateBg = isDark ? '#F4F6F9' : '#101418';
  const plateFg = isDark ? '#101418' : '#F4F6F9';
  const plateBorder = isDark ? '#101418' : '#FFFFFF';

  const el = document.createElement('button');
  el.type = 'button';
  el.setAttribute('aria-label', `Meetup: ${pin.label}`);
  el.style.cssText = [
    'min-width: 44px',
    'min-height: 44px',
    'display: flex',
    'flex-direction: column',
    'align-items: center',
    'justify-content: flex-end',
    'background: transparent',
    'border: none',
    'padding: 0',
    'cursor: pointer',
    `font-family: ${FONT_SANS}`,
  ].join(';');

  const badge = document.createElement('div');
  badge.style.cssText = [
    'display: inline-flex',
    'align-items: center',
    'gap: 5px',
    'padding: 3px 8px',
    'border-radius: 9999px',
    `background: ${plateBg}`,
    `color: ${plateFg}`,
    `border: 1.5px solid ${plateBorder}`,
    'box-shadow: 0 3px 10px rgba(16, 20, 24, 0.26)',
    'font-size: 10px',
    'font-weight: 700',
    'white-space: nowrap',
    'line-height: 1.2',
  ].join(';');

  const indicatorDot = document.createElement('span');
  indicatorDot.style.cssText = [
    'width: 7px',
    'height: 7px',
    'border-radius: 9999px',
    'background: #B4690E',
    'flex-shrink: 0',
  ].join(';');

  const text = document.createElement('span');
  text.textContent = `Meet · ${pin.label}`;

  badge.appendChild(indicatorDot);
  badge.appendChild(text);

  const stem = document.createElement('div');
  stem.style.cssText = [
    'width: 2px',
    'height: 7px',
    `background: ${plateBg}`,
  ].join(';');

  const anchorDot = document.createElement('div');
  anchorDot.style.cssText = [
    'width: 7px',
    'height: 7px',
    'border-radius: 9999px',
    `background: ${plateBg}`,
    `border: 1.5px solid ${plateBorder}`,
  ].join(';');

  el.appendChild(badge);
  el.appendChild(stem);
  el.appendChild(anchorDot);

  if (onSelectNode) {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      onSelectNode(pin.nodeId);
    });
  }
  return el;
}

export function createUserPuckElement(
  bearingDeg: number,
  theme: 'light' | 'dark' = 'light',
): HTMLElement {
  const isDark = theme === 'dark';
  const blueCore = isDark ? '#3B82F6' : '#1D5FA8';
  const root = document.createElement('div');
  root.setAttribute('aria-label', 'Your live GPS position');
  root.setAttribute('data-testid', 'user-gps-puck');
  root.style.cssText = [
    'position: relative',
    'width: 44px',
    'height: 44px',
    'display: flex',
    'align-items: center',
    'justify-content: center',
    'pointer-events: none',
  ].join(';');

  const cone = document.createElement('div');
  cone.style.cssText = [
    'position: absolute',
    'inset: -3px',
    `transform: rotate(${bearingDeg}deg)`,
    'display: flex',
    'align-items: flex-start',
    'justify-content: center',
  ].join(';');
  const coneColor = isDark ? 'rgba(59, 130, 246, 0.34)' : 'rgba(29, 95, 168, 0.28)';
  cone.innerHTML = `<svg width="28" height="28" viewBox="0 0 28 28" fill="none"><path d="M14 1L21 16H7L14 1Z" fill="${coneColor}"/></svg>`;

  const haloRing = document.createElement('div');
  haloRing.style.cssText = [
    'position: absolute',
    'width: 28px',
    'height: 28px',
    'border-radius: 9999px',
    `background: ${isDark ? 'rgba(59, 130, 246, 0.22)' : 'rgba(29, 95, 168, 0.18)'}`,
  ].join(';');

  const puck = document.createElement('div');
  puck.style.cssText = [
    'position: relative',
    'width: 18px',
    'height: 18px',
    'border-radius: 9999px',
    `background: ${blueCore}`,
    'border: 2.5px solid #FFFFFF',
    'box-shadow: 0 2px 8px rgba(16, 20, 24, 0.38)',
  ].join(';');

  root.appendChild(cone);
  root.appendChild(haloRing);
  root.appendChild(puck);
  return root;
}

export function createReplayCursorElement(
  point: TrackPoint,
  unitSystem: MarkerUnitSystem = 'metric',
  theme: 'light' | 'dark' = 'light',
): HTMLElement {
  const isDark = theme === 'dark';
  const speedText = formatMarkerSpeed(point.speedKmh, unitSystem);
  const elevText = formatMarkerElevation(point.elevationM, unitSystem);

  const root = document.createElement('div');
  root.setAttribute('aria-label', `Replay skier ${speedText}`);
  root.style.cssText = [
    'display: flex',
    'flex-direction: column',
    'align-items: center',
    'pointer-events: none',
    `font-family: ${FONT_MONO}`,
  ].join(';');

  const arrow = document.createElement('div');
  arrow.style.cssText = `transform: rotate(${point.bearingDeg}deg);`;
  arrow.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M12 2L19 19L12 15.5L5 19L12 2Z" fill="${isDark ? '#F4F6F9' : '#101418'}" stroke="${isDark ? '#101418' : '#FFFFFF'}" stroke-width="1.8"/></svg>`;

  const tag = document.createElement('div');
  tag.style.cssText = [
    'margin-top: 2px',
    'display: inline-flex',
    'align-items: center',
    'gap: 5px',
    'padding: 2px 7px',
    'border-radius: 9999px',
    `background: ${isDark ? '#F4F6F9' : '#101418'}`,
    `color: ${isDark ? '#101418' : '#F4F6F9'}`,
    `border: 1px solid ${isDark ? 'rgba(16, 20, 24, 0.2)' : 'rgba(255, 255, 255, 0.22)'}`,
    'box-shadow: 0 2px 6px rgba(16, 20, 24, 0.22)',
    'font-size: 10px',
    'font-weight: 700',
    'font-variant-numeric: tabular-nums',
    'white-space: nowrap',
  ].join(';');

  const dot = document.createElement('span');
  dot.style.cssText = [
    'width: 6px',
    'height: 6px',
    'border-radius: 9999px',
    `background: ${isDark ? '#4A8FE7' : '#1D5FA8'}`,
    'flex-shrink: 0',
  ].join(';');

  const label = document.createElement('span');
  label.textContent = `${speedText} · ${elevText}`;

  tag.appendChild(dot);
  tag.appendChild(label);

  root.appendChild(arrow);
  root.appendChild(tag);
  return root;
}

export function createPeakLabelElement(
  peak: { name: string; elevationM: number },
  theme: 'light' | 'dark',
  unitSystem: MarkerUnitSystem = 'metric',
): HTMLElement {
  const isDark = theme === 'dark';
  const el = document.createElement('div');
  el.style.cssText = [
    'pointer-events: none',
    `font-family: ${FONT_SANS}`,
    'font-size: 10px',
    'font-weight: 700',
    'letter-spacing: 0.01em',
    'font-variant-numeric: tabular-nums',
    `color: ${isDark ? '#CBD5E1' : '#334155'}`,
    `text-shadow: ${isDark ? '0 1px 3px rgba(0,0,0,0.85)' : '0 1px 2px rgba(255,255,255,0.92)'}`,
    'white-space: nowrap',
  ].join(';');
  el.textContent = `▲ ${peak.name} ${formatMarkerElevation(peak.elevationM, unitSystem)}`;
  return el;
}

export function createInterceptRendezvousElement(
  interceptResult: InterceptResult,
  onSelectNode?: (nodeId: string) => void,
  theme: 'light' | 'dark' = 'light',
): HTMLElement {
  const isDark = theme === 'dark';
  const plateBg = isDark ? '#F4F6F9' : '#101418';
  const plateFg = isDark ? '#101418' : '#F4F6F9';
  const plateBorder = isDark ? '#101418' : '#FFFFFF';

  const el = document.createElement('button');
  el.type = 'button';
  el.setAttribute(
    'aria-label',
    `Intercept at ${interceptResult.rendezvousName} in ${interceptResult.selfEtaMin} minutes`,
  );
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
    'gap: 5px',
    'padding: 3px 8px',
    'border-radius: 9999px',
    `background: ${plateBg}`,
    `color: ${plateFg}`,
    `border: 1.5px solid ${plateBorder}`,
    'box-shadow: 0 3px 10px rgba(16, 20, 24, 0.26)',
    `font-family: ${FONT_SANS}`,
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
    'background: #1F7A4C',
    'flex-shrink: 0',
  ].join(';');

  const text = document.createElement('span');
  text.textContent = `Intercept · ${interceptResult.rendezvousName} (${interceptResult.selfEtaMin}m)`;

  pill.appendChild(dot);
  pill.appendChild(text);
  el.appendChild(pill);

  if (onSelectNode) {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      onSelectNode(interceptResult.rendezvousNodeId);
    });
  }
  return el;
}
