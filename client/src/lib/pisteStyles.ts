import type { OpsStatus, PisteDifficulty, WaitBadge } from '@alpinesync/core';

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

export function getPisteLabel(difficulty?: PisteDifficulty): string {
  switch (difficulty) {
    case 'green':
      return 'Easy';
    case 'blue':
      return 'Intermediate';
    case 'red':
      return 'Advanced';
    case 'black':
      return 'Expert';
    case 'double_black':
      return 'Double Black';
    case 'yellow':
      return 'Itinerary';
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

export function formatDurationMin(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  return `${mins} min`;
}
