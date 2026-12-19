import { haversineMeters } from '../geo.js';
import type { ResortGraph, SosPayload } from '../types.js';

export interface InternationalEmergencyInfo {
  countryCode: string;
  countryName: string;
  medicalPhone: string;
  mountainRescuePhone: string;
  policePhone: string;
  displayLabel: string;
}

const COUNTRY_NAME_TO_CODE: Record<string, string> = {
  SWITZERLAND: 'CH',
  FRANCE: 'FR',
  ITALY: 'IT',
  AUSTRIA: 'AT',
  GERMANY: 'DE',
  SPAIN: 'ES',
  SWEDEN: 'SE',
  NORWAY: 'NO',
  FINLAND: 'FI',
  ANDORRA: 'AD',
  GEORGIA: 'GE',
  'UNITED STATES': 'US',
  USA: 'US',
  CANADA: 'CA',
  JAPAN: 'JP',
  'NEW ZEALAND': 'NZ',
  AUSTRALIA: 'AU',
  CHILE: 'CL',
  ARGENTINA: 'AR',
  LESOTHO: 'LS',
  'SOUTH AFRICA': 'ZA',
};

function normalizeCountryCode(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().toUpperCase();
  if (trimmed.length === 2) return trimmed;
  return COUNTRY_NAME_TO_CODE[trimmed] ?? undefined;
}

function inferCountryCodeFromLatLng(lat: number, lng: number): string {
  // Japan
  if (lat >= 30 && lat <= 46 && lng >= 129 && lng <= 146) return 'JP';
  // New Zealand
  if (lat >= -47.5 && lat <= -34 && lng >= 166 && lng <= 179) return 'NZ';
  // Australia
  if (lat >= -44 && lat <= -10 && lng >= 112 && lng <= 154) return 'AU';
  // Chile / Argentina (Andes)
  if (lat >= -56 && lat <= -17 && lng >= -76 && lng <= -53) {
    if (lat <= -38 && lng >= -71.5) return 'AR';
    if (lng < -69.5) return 'CL';
    return 'AR';
  }
  // Lesotho / South Africa
  if (lat >= -35 && lat <= -22 && lng >= 16 && lng <= 33) return 'ZA';
  // Georgia (Caucasus)
  if (lat >= 41.0 && lat <= 43.6 && lng >= 40.0 && lng <= 46.8) return 'GE';
  // Norway & Sweden
  if (lat >= 55 && lat <= 71.5 && lng >= 4.5 && lng <= 25) {
    return lng < 12.5 ? 'NO' : 'SE';
  }
  // North America (US & Canada)
  if (lat >= 24 && lat <= 72 && lng >= -170 && lng <= -52) {
    if (lat >= 49.01 && lat <= 72 && lng >= -141 && lng <= -52) return 'CA';
    return 'US';
  }
  // European Alps & Pyrenees
  if (lat >= 42.3 && lat <= 42.7 && lng >= 1.4 && lng <= 1.8) return 'AD';
  if (lat >= 36 && lat <= 43.8 && lng >= -9.5 && lng <= 3.5) return 'ES';
  // Switzerland core (checked before FR/IT/AT overlap)
  if (lat >= 45.95 && lat <= 47.81 && lng >= 6.98 && lng <= 10.49) {
    if (lat >= 46.95 && lng >= 9.6) return 'AT';
    return 'CH';
  }
  // France
  if (lat >= 42.3 && lat <= 51.1 && lng >= -5.0 && lng <= 7.2) return 'FR';
  // Austria
  if (lat >= 46.37 && lat <= 49.02 && lng >= 9.53 && lng <= 17.16) return 'AT';
  // Italy
  if (lat >= 36.6 && lat <= 47.1 && lng >= 6.6 && lng <= 18.5) return 'IT';
  // Germany
  if (lat >= 47.27 && lat <= 55.1 && lng >= 5.86 && lng <= 15.05) return 'DE';

  return 'INTL';
}

export function resolveInternationalEmergency(
  lat: number,
  lng: number,
  countryCode?: string,
): InternationalEmergencyInfo {
  const code = normalizeCountryCode(countryCode) ?? inferCountryCodeFromLatLng(lat, lng);

  switch (code) {
    case 'CH':
      return {
        countryCode: 'CH',
        countryName: 'Switzerland',
        medicalPhone: '144',
        mountainRescuePhone: '1414',
        policePhone: '117',
        displayLabel: 'CH: 144 / Rega 1414',
      };
    case 'FR':
      return {
        countryCode: 'FR',
        countryName: 'France',
        medicalPhone: '112',
        mountainRescuePhone: '112',
        policePhone: '112',
        displayLabel: 'FR: 112',
      };
    case 'IT':
      return {
        countryCode: 'IT',
        countryName: 'Italy',
        medicalPhone: '112',
        mountainRescuePhone: '112',
        policePhone: '112',
        displayLabel: 'IT: 112',
      };
    case 'AT':
      return {
        countryCode: 'AT',
        countryName: 'Austria',
        medicalPhone: '112',
        mountainRescuePhone: '112',
        policePhone: '112',
        displayLabel: 'AT: 112',
      };
    case 'DE':
      return {
        countryCode: 'DE',
        countryName: 'Germany',
        medicalPhone: '112',
        mountainRescuePhone: '112',
        policePhone: '112',
        displayLabel: 'DE: 112',
      };
    case 'ES':
      return {
        countryCode: 'ES',
        countryName: 'Spain',
        medicalPhone: '112',
        mountainRescuePhone: '112',
        policePhone: '112',
        displayLabel: 'ES: 112',
      };
    case 'SE':
      return {
        countryCode: 'SE',
        countryName: 'Sweden',
        medicalPhone: '112',
        mountainRescuePhone: '112',
        policePhone: '112',
        displayLabel: 'SE: 112',
      };
    case 'NO':
      return {
        countryCode: 'NO',
        countryName: 'Norway',
        medicalPhone: '112',
        mountainRescuePhone: '112',
        policePhone: '112',
        displayLabel: 'NO: 112',
      };
    case 'FI':
    case 'AD':
      return {
        countryCode: code,
        countryName: code === 'AD' ? 'Andorra' : 'Finland',
        medicalPhone: '112',
        mountainRescuePhone: '112',
        policePhone: '112',
        displayLabel: `${code}: 112`,
      };
    case 'GE':
      return {
        countryCode: 'GE',
        countryName: 'Georgia',
        medicalPhone: '112',
        mountainRescuePhone: '112',
        policePhone: '112',
        displayLabel: 'GE: 112',
      };
    case 'US':
      return {
        countryCode: 'US',
        countryName: 'United States',
        medicalPhone: '911',
        mountainRescuePhone: '911',
        policePhone: '911',
        displayLabel: 'US: 911',
      };
    case 'CA':
      return {
        countryCode: 'CA',
        countryName: 'Canada',
        medicalPhone: '911',
        mountainRescuePhone: '911',
        policePhone: '911',
        displayLabel: 'CA: 911',
      };
    case 'JP':
      return {
        countryCode: 'JP',
        countryName: 'Japan',
        medicalPhone: '119',
        mountainRescuePhone: '110',
        policePhone: '110',
        displayLabel: 'JP: 110 / 119',
      };
    case 'NZ':
      return {
        countryCode: 'NZ',
        countryName: 'New Zealand',
        medicalPhone: '111',
        mountainRescuePhone: '111',
        policePhone: '111',
        displayLabel: 'NZ: 111',
      };
    case 'AU':
      return {
        countryCode: 'AU',
        countryName: 'Australia',
        medicalPhone: '000',
        mountainRescuePhone: '000',
        policePhone: '000',
        displayLabel: 'AU: 000',
      };
    case 'CL':
      return {
        countryCode: 'CL',
        countryName: 'Chile',
        medicalPhone: '131',
        mountainRescuePhone: '133',
        policePhone: '133',
        displayLabel: 'CL: 131',
      };
    case 'AR':
      return {
        countryCode: 'AR',
        countryName: 'Argentina',
        medicalPhone: '911',
        mountainRescuePhone: '911',
        policePhone: '911',
        displayLabel: 'AR: 911',
      };
    case 'LS':
    case 'ZA':
      return {
        countryCode: code,
        countryName: code === 'LS' ? 'Lesotho' : 'South Africa',
        medicalPhone: '112',
        mountainRescuePhone: '112',
        policePhone: '112',
        displayLabel: `${code}: 112`,
      };
    default:
      return {
        countryCode: 'INTL',
        countryName: 'International',
        medicalPhone: '112',
        mountainRescuePhone: '911',
        policePhone: '112',
        displayLabel: '112 / 911',
      };
  }
}

function toDmsPart(value: number, posHemisphere: string, negHemisphere: string): string {
  const hemisphere = value >= 0 ? posHemisphere : negHemisphere;
  const abs = Math.abs(value);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = (minFloat - min) * 60;
  return `${deg}°${String(min).padStart(2, '0')}'${sec.toFixed(1).padStart(4, '0')}"${hemisphere}`;
}

export function formatDmsCoords(lat: number, lng: number, elevationM?: number): string {
  const base = `${toDmsPart(lat, 'N', 'S')}, ${toDmsPart(lng, 'E', 'W')}`;
  if (typeof elevationM === 'number' && Number.isFinite(elevationM)) {
    return `${base} @ ${Math.round(elevationM)}m`;
  }
  return base;
}

export function findNearestNode(
  graph: ResortGraph,
  lng: number,
  lat: number,
): { nodeId: string; name: string; distanceM: number } {
  let bestId = graph.nodes[0]?.id ?? '';
  let bestName = graph.nodes[0]?.name ?? '';
  let bestDist = Infinity;

  for (const node of graph.nodes) {
    const d = haversineMeters(lng, lat, node.lng, node.lat);
    if (d < bestDist) {
      bestDist = d;
      bestId = node.id;
      bestName = node.name;
    }
  }

  return {
    nodeId: bestId,
    name: bestName,
    distanceM: Math.round(bestDist),
  };
}

function findNearestPisteMarker(graph: ResortGraph, lng: number, lat: number): string {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  let bestLabel = '';
  let bestDist = Infinity;

  for (const edge of graph.edges) {
    if (edge.kind !== 'piste') continue;
    const from = nodeMap.get(edge.fromNodeId);
    const to = nodeMap.get(edge.toNodeId);
    if (!from || !to) continue;

    let d = Math.min(
      haversineMeters(lng, lat, from.lng, from.lat),
      haversineMeters(lng, lat, to.lng, to.lat),
    );
    for (const [cLng, cLat] of edge.coordinates) {
      const wpDist = haversineMeters(lng, lat, cLng, cLat);
      if (wpDist < d) d = wpDist;
    }

    if (d < bestDist) {
      bestDist = d;
      bestLabel = edge.number ? `${edge.name} (#${edge.number})` : edge.name;
    }
  }

  return bestLabel || 'Off-Piste Sector';
}

export interface BuildSosOptions {
  countryCode?: string;
  nearestTrailName?: string;
  stationName?: string;
}

export function buildSosPayload(
  graph: ResortGraph | null,
  lng: number,
  lat: number,
  elevationM: number,
  options: BuildSosOptions = {},
): SosPayload {
  const emergency = resolveInternationalEmergency(
    lat,
    lng,
    options.countryCode ?? graph?.summary.country,
  );
  const roundedElev = Math.round(elevationM);
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  const formattedCoords = `${Math.abs(lat).toFixed(5)}°${latDir}, ${Math.abs(lng).toFixed(5)}°${lngDir} @ ${roundedElev}m`;
  const dmsCoords = formatDmsCoords(lat, lng, roundedElev);

  if (!graph) {
    return {
      resortId: 'global-gps',
      resortName: options.stationName || 'Global Alpine GPS',
      patrolPhone: emergency.medicalPhone,
      airRescuePhone: emergency.mountainRescuePhone,
      emergencyLabel: emergency.displayLabel,
      countryCode: emergency.countryCode,
      lat,
      lng,
      elevationM: roundedElev,
      nearestPisteMarker: options.nearestTrailName || 'Off-Piste / Backcountry',
      nearestNodeName: options.stationName || 'Open Terrain',
      formattedCoords,
      dmsCoords,
    };
  }

  const nearest = findNearestNode(graph, lng, lat);
  const nearestPisteMarker = options.nearestTrailName || findNearestPisteMarker(graph, lng, lat);

  return {
    resortId: graph.summary.id,
    resortName: graph.summary.name,
    patrolPhone: graph.summary.patrolPhone || emergency.medicalPhone,
    airRescuePhone: graph.summary.airRescuePhone || emergency.mountainRescuePhone,
    emergencyLabel: emergency.displayLabel,
    countryCode: emergency.countryCode,
    lat,
    lng,
    elevationM: roundedElev,
    nearestPisteMarker,
    nearestNodeName: options.stationName || nearest.name,
    formattedCoords,
    dmsCoords,
  };
}
