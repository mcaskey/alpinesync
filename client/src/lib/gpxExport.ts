import type { TrackPoint } from '@alpinesync/core';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildGpxXml(runName: string, track: TrackPoint[]): string {
  const safeName = escapeXml(runName.trim() || 'AlpineSync Track');
  const firstTime = track[0]?.timestampMs ?? Date.now();
  const metadataTime = new Date(firstTime).toISOString();

  const trkpts = track
    .map((pt) => {
      const lat = pt.lat.toFixed(6);
      const lon = pt.lng.toFixed(6);
      const ele = Number.isFinite(pt.elevationM) ? pt.elevationM.toFixed(1) : '0.0';
      const time = new Date(pt.timestampMs).toISOString();
      return `      <trkpt lat="${lat}" lon="${lon}"><ele>${ele}</ele><time>${time}</time></trkpt>`;
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="AlpineSync" xmlns="http://www.topografix.com/GPX/1/1">',
    '  <metadata>',
    `    <name>${safeName}</name>`,
    `    <time>${metadataTime}</time>`,
    '  </metadata>',
    '  <trk>',
    `    <name>${safeName}</name>`,
    '    <trkseg>',
    trkpts,
    '    </trkseg>',
    '  </trk>',
    '</gpx>',
  ].join('\n');
}

export function downloadGpxFile(
  runName: string,
  track: TrackPoint[],
  filename?: string,
): void {
  const xml = buildGpxXml(runName, track);
  const slug = (runName.trim() || 'alpinesync-track')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const targetName = filename || `${slug || 'alpinesync-track'}.gpx`;

  const blob = new Blob([xml], { type: 'application/gpx+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = targetName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
