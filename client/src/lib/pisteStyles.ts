import type { MountainPoi, OpsStatus, PisteDifficulty, WaitBadge } from '@alpinesync/core';

export function getPisteColor(difficulty?: PisteDifficulty): string {
  switch (difficulty) {
    case 'green':
      return '#1F7A4C';
    case 'blue':
      return '#1D5FA8';
    case 'red':
      return '#C8352B';
    case 'black':
    case 'double_black':
      return '#141618';
    case 'yellow':
      return '#B8860B';
    default:
      return '#1D5FA8';
  }
}

export function getPisteDotClass(difficulty?: PisteDifficulty): string {
  switch (difficulty) {
    case 'green':
      return 'bg-[var(--color-piste-green)]';
    case 'blue':
      return 'bg-[var(--color-piste-blue)]';
    case 'red':
      return 'bg-[var(--color-piste-red)]';
    case 'black':
    case 'double_black':
      return 'bg-[var(--color-piste-black)]';
    case 'yellow':
      return 'bg-[var(--color-piste-yellow)]';
    default:
      return 'bg-[var(--color-piste-blue)]';
  }
}

export function getPisteLabel(difficulty?: PisteDifficulty): string {
  switch (difficulty) {
    case 'green':
      return 'Green · Easy';
    case 'blue':
      return 'Blue · Intermediate';
    case 'red':
      return 'Red · Advanced';
    case 'black':
      return 'Black · Expert';
    case 'double_black':
      return 'Double Black';
    case 'yellow':
      return 'Yellow · Itinerary';
    default:
      return 'Lift';
  }
}

export function getOpsColor(status: OpsStatus): string {
  switch (status) {
    case 'open':
      return '#1F7A4C';
    case 'grooming':
      return '#B4690E';
    case 'wind_hold':
    case 'closed':
      return '#B91C1C';
  }
}

export function getOpsDotClass(status: OpsStatus): string {
  switch (status) {
    case 'open':
      return 'bg-[var(--color-ops-open)]';
    case 'grooming':
      return 'bg-[var(--color-ops-caution)]';
    case 'wind_hold':
    case 'closed':
      return 'bg-[var(--color-ops-alert)]';
  }
}

export function getOpsLabel(status: OpsStatus): string {
  switch (status) {
    case 'open':
      return 'Open';
    case 'grooming':
      return 'Grooming';
    case 'wind_hold':
      return 'Wind Hold';
    case 'closed':
      return 'Closed';
  }
}

export function getWaitBadgeColor(badge: WaitBadge): string {
  switch (badge) {
    case '<5m':
      return '#1F7A4C';
    case '10m':
      return '#B4690E';
    case '20m+':
      return '#B91C1C';
  }
}

export function getWaitDotClass(badge: WaitBadge): string {
  switch (badge) {
    case '<5m':
      return 'bg-[var(--color-ops-open)]';
    case '10m':
      return 'bg-[var(--color-ops-caution)]';
    case '20m+':
      return 'bg-[var(--color-ops-alert)]';
  }
}

export function getPoiKindLabel(kind: MountainPoi['kind']): string {
  switch (kind) {
    case 'restaurant':
      return 'Restaurant';
    case 'restroom':
      return 'Restroom';
    case 'patrol':
      return 'Ski Patrol';
    case 'viewpoint':
      return 'Viewpoint';
  }
}

export function formatDurationMin(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  return `${mins} min`;
}
