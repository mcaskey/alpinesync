import type { ActivityState, TrackPoint } from '@alpinesync/core';

export interface ParsedGpxTrack {
  name: string;
  track: TrackPoint[];
  verticalDropM: number;
  distanceM: number;
  topSpeedKmh: number;
  startedAtMs: number;
  endedAtMs: number;
}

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

export function buildRouteGpxXml(
  routeName: string,
  coordinates: [number, number][],
  elevationsM?: number[],
): string {
  const safeName = escapeXml(routeName.trim() || 'AlpineSync Route');
  const metadataTime = new Date().toISOString();

  const trkpts = coordinates
    .map((coord, idx) => {
      const lon = Number(coord[0]).toFixed(6);
      const lat = Number(coord[1]).toFixed(6);
      const rawEle = elevationsM?.[idx];
      const eleTag =
        typeof rawEle === 'number' && Number.isFinite(rawEle)
          ? `<ele>${rawEle.toFixed(1)}</ele>`
          : '';
      return `      <trkpt lat="${lat}" lon="${lon}">${eleTag}</trkpt>`;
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

export function downloadRouteGpxFile(
  routeName: string,
  coordinates: [number, number][],
  elevationsM?: number[],
): void {
  const xml = buildRouteGpxXml(routeName, coordinates, elevationsM);
  const slug = (routeName.trim() || 'alpinesync-route')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const targetName = `${slug || 'alpinesync-route'}.gpx`;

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

function haversineMeters(lng1: number, lat1: number, lng2: number, lat2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function computeBearingDeg(lng1: number, lat1: number, lng2: number, lat2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function unescapeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

interface RawGpxPoint {
  lat: number;
  lng: number;
  elevationM: number;
  timestampMs: number | null;
}

function extractRawPointsFromXml(xmlText: string): { name: string; points: RawGpxPoint[] } {
  const nameMatch = xmlText.match(/<(?:trk|rte|metadata)[\s\S]*?<name>([\s\S]*?)<\/name>/i)
    ?? xmlText.match(/<name>([\s\S]*?)<\/name>/i);
  const name = nameMatch ? unescapeXml(nameMatch[1].trim()) : 'Imported GPX Track';

  const points: RawGpxPoint[] = [];
  const ptRegex = /<(trkpt|rtept)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/gi;
  let match: RegExpExecArray | null;

  while ((match = ptRegex.exec(xmlText)) !== null) {
    const attrs = match[2] ?? '';
    const body = match[3] ?? '';

    const latMatch = attrs.match(/\blat\s*=\s*["']([^"']+)["']/i);
    const lonMatch = attrs.match(/\blon\s*=\s*["']([^"']+)["']/i);
    if (!latMatch || !lonMatch) continue;

    const lat = Number(latMatch[1]);
    const lng = Number(lonMatch[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      continue;
    }

    const eleMatch = body.match(/<ele>([^<]+)<\/ele>/i);
    const ele = eleMatch ? Number(eleMatch[1].trim()) : 0;
    const elevationM = Number.isFinite(ele) ? ele : 0;

    const timeMatch = body.match(/<time>([^<]+)<\/time>/i);
    const parsedTime = timeMatch ? Date.parse(timeMatch[1].trim()) : NaN;
    const timestampMs = Number.isFinite(parsedTime) ? parsedTime : null;

    points.push({ lat, lng, elevationM, timestampMs });
  }

  return { name: name || 'Imported GPX Track', points };
}

export function parseGpxXml(xmlText: string): ParsedGpxTrack {
  if (typeof xmlText !== 'string' || xmlText.trim().length === 0) {
    throw new Error('GPX content is empty.');
  }

  const { name, points } = extractRawPointsFromXml(xmlText);
  if (points.length < 2) {
    throw new Error('GPX file must contain at least 2 valid track or route points.');
  }

  const fallbackStartMs = Date.now();
  const track: TrackPoint[] = [];
  let distanceM = 0;
  let verticalDropM = 0;
  let topSpeedKmh = 0;

  for (let i = 0; i < points.length; i++) {
    const curr = points[i];
    const prev = i > 0 ? points[i - 1] : null;

    const prevTs = prev ? track[i - 1].timestampMs : fallbackStartMs;
    const timestampMs = curr.timestampMs ?? (i === 0 ? fallbackStartMs : prevTs + 1000);

    let speedKmh = 0;
    let bearingDeg = 0;
    let state: ActivityState = 'stationary';

    if (prev) {
      const segDistM = haversineMeters(prev.lng, prev.lat, curr.lng, curr.lat);
      distanceM += segDistM;
      bearingDeg = computeBearingDeg(prev.lng, prev.lat, curr.lng, curr.lat);

      const elevDiff = curr.elevationM - prev.elevationM;
      if (elevDiff < 0) {
        verticalDropM += Math.abs(elevDiff);
      }

      const dtSec = (timestampMs - prevTs) / 1000;
      if (dtSec > 0 && curr.timestampMs !== null && prev.timestampMs !== null) {
        const rawSpeedKmh = (segDistM / dtSec) * 3.6;
        speedKmh = Math.min(145, Math.max(0, Math.round(rawSpeedKmh * 10) / 10));
      }

      if (speedKmh > topSpeedKmh) {
        topSpeedKmh = speedKmh;
      }

      if (speedKmh >= 2) {
        state = elevDiff > 2 ? 'riding_lift' : 'descending';
      }
    }

    track.push({
      lng: curr.lng,
      lat: curr.lat,
      elevationM: Math.round(curr.elevationM * 10) / 10,
      speedKmh,
      bearingDeg: Math.round(bearingDeg),
      state,
      timestampMs,
    });
  }

  return {
    name,
    track,
    verticalDropM: Math.round(verticalDropM),
    distanceM: Math.round(distanceM),
    topSpeedKmh: Math.round(topSpeedKmh * 10) / 10,
    startedAtMs: track[0].timestampMs,
    endedAtMs: track[track.length - 1].timestampMs,
  };
}

export function densifyReplayTrack(track: TrackPoint[], targetFrames = 120): TrackPoint[] {
  if (track.length === 0) return [];
  if (track.length === 1) return [{ ...track[0] }];

  const count = Math.max(2, Math.round(targetFrames));
  if (track.length >= count) {
    return track.map((pt) => ({ ...pt }));
  }

  const cumDist: number[] = [0];
  for (let i = 1; i < track.length; i++) {
    const seg = haversineMeters(
      track[i - 1].lng,
      track[i - 1].lat,
      track[i].lng,
      track[i].lat,
    );
    cumDist.push(cumDist[i - 1] + seg);
  }

  const totalDist = cumDist[cumDist.length - 1];
  const result: TrackPoint[] = [];
  let segIdx = 0;

  for (let frame = 0; frame < count; frame++) {
    const tGlobal = frame / (count - 1);

    let a: TrackPoint;
    let b: TrackPoint;
    let alpha: number;

    if (totalDist <= 0) {
      const exactIdx = tGlobal * (track.length - 1);
      const lo = Math.min(track.length - 2, Math.floor(exactIdx));
      a = track[lo];
      b = track[lo + 1];
      alpha = exactIdx - lo;
    } else {
      const targetDist = tGlobal * totalDist;
      while (segIdx < cumDist.length - 2 && cumDist[segIdx + 1] < targetDist) {
        segIdx++;
      }
      a = track[segIdx];
      b = track[segIdx + 1];
      const segLen = cumDist[segIdx + 1] - cumDist[segIdx];
      alpha = segLen > 0 ? Math.min(1, Math.max(0, (targetDist - cumDist[segIdx]) / segLen)) : 0;
    }

    const bearingDiff = ((b.bearingDeg - a.bearingDeg + 540) % 360) - 180;
    const bearingDeg = Math.round((a.bearingDeg + bearingDiff * alpha + 360) % 360);

    result.push({
      lng: a.lng + (b.lng - a.lng) * alpha,
      lat: a.lat + (b.lat - a.lat) * alpha,
      elevationM: Math.round((a.elevationM + (b.elevationM - a.elevationM) * alpha) * 10) / 10,
      speedKmh: Math.round((a.speedKmh + (b.speedKmh - a.speedKmh) * alpha) * 10) / 10,
      bearingDeg,
      state: alpha < 0.5 ? a.state : b.state,
      timestampMs: Math.round(a.timestampMs + (b.timestampMs - a.timestampMs) * alpha),
    });
  }

  return result;
}

export function computeTrackFocusTarget(
  track: TrackPoint[],
): { lng: number; lat: number; zoom: number } | null {
  const valid = track.filter((pt) => Number.isFinite(pt.lng) && Number.isFinite(pt.lat));
  if (valid.length === 0) return null;

  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  for (const pt of valid) {
    if (pt.lng < minLng) minLng = pt.lng;
    if (pt.lng > maxLng) maxLng = pt.lng;
    if (pt.lat < minLat) minLat = pt.lat;
    if (pt.lat > maxLat) maxLat = pt.lat;
  }

  const lng = (minLng + maxLng) / 2;
  const lat = (minLat + maxLat) / 2;
  const spanM = haversineMeters(minLng, minLat, maxLng, maxLat);

  if (spanM < 50) {
    return { lng, lat, zoom: 16.5 };
  }

  const latRad = (lat * Math.PI) / 180;
  const rawZoom = Math.log2(
    (40_075_016.686 * Math.max(0.1, Math.cos(latRad))) / Math.max(100, spanM * 1.4),
  );
  const zoom = Math.round(Math.min(16.5, Math.max(11, rawZoom)) * 100) / 100;

  return { lng, lat, zoom };
}
