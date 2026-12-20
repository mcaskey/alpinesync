import type {
  GroupMember,
  InterceptRequest,
  InterceptResult,
  LastLiftAlert,
  LiftWaitEstimate,
  MeetupPin,
  OfflinePackManifest,
  OpsStatus,
  ResortGraph,
  ResortSummary,
  RouteRequest,
  RouteResult,
  RunLog,
  ShareSession,
  SosPayload,
} from '@alpinesync/core';
import { packStore } from '../offline/packStore';

export const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export interface HealthResponse {
  ok: boolean;
  service?: string;
  realtimeMode?: 'ws' | 'poll';
  simulatorEnabled?: boolean;
  timestampMs?: number;
}

export interface DownloadAssetInfo {
  version: string;
  url: string;
  filename: string;
  sizeBytes: number | null;
  sha256: string | null;
  available?: boolean;
}

export interface DownloadManifest {
  version: string;
  android: DownloadAssetInfo;
  ios: DownloadAssetInfo & {
    mobileconfigUrl: string;
  };
}

const FALLBACK_ANDROID_URL =
  'https://github.com/mcaskey/alpinesync/releases/latest/download/AlpineSync-android.apk';
const FALLBACK_IOS_IPA_URL =
  'https://github.com/mcaskey/alpinesync/releases/latest/download/AlpineSync-ios.ipa';
const FALLBACK_IOS_PROFILE_PATH = '/downloads/AlpineSync-iOS.mobileconfig';

export const RELEASE_VERSION = '1.8.0';

export function getFallbackDownloadManifest(): DownloadManifest {
  return {
    version: RELEASE_VERSION,
    android: {
      version: RELEASE_VERSION,
      url: FALLBACK_ANDROID_URL,
      filename: 'AlpineSync-android.apk',
      sizeBytes: null,
      sha256: null,
    },
    ios: {
      version: RELEASE_VERSION,
      url: FALLBACK_IOS_IPA_URL,
      filename: 'AlpineSync-ios.ipa',
      sizeBytes: null,
      sha256: null,
      mobileconfigUrl: `${API_BASE}${FALLBACK_IOS_PROFILE_PATH}`,
    },
  };
}

export interface GroupPollSnapshot {
  groupCode: string;
  members: GroupMember[];
  meetupPins: MeetupPin[];
  waitEstimates: LiftWaitEstimate[];
  opsOverrides: Record<string, OpsStatus>;
  lastLiftAlerts: LastLiftAlert[];
}

export interface ShareSnapshot extends GroupPollSnapshot {
  session: ShareSession;
  graph: ResortGraph;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export async function fetchResorts(offlineMode: boolean): Promise<ResortSummary[]> {
  if (!offlineMode && navigator.onLine) {
    try {
      const data = await fetchJson<{ resorts: ResortSummary[] } | ResortSummary[]>(apiUrl('/api/resorts'));
      return Array.isArray(data) ? data : data.resorts;
    } catch {
      // Fallback to local core catalog
    }
  }
  const { listResortSummaries } = await import('@alpinesync/core');
  return listResortSummaries();
}

export async function fetchResortPack(resortId: string, offlineMode: boolean): Promise<OfflinePackManifest> {
  const cached = await packStore.getPack(resortId).catch(() => null);
  if (offlineMode || !navigator.onLine) {
    if (cached) return cached;
    const { getResortGraph } = await import('@alpinesync/core');
    const graph = getResortGraph(resortId);
    return {
      resortId: graph.summary.id,
      resortName: graph.summary.name,
      version: '1.0.0',
      downloadedAtMs: Date.now(),
      sizeBytes: graph.summary.packSizeKb * 1024,
      graph,
    };
  }

  try {
    const pack = await fetchJson<OfflinePackManifest>(
      apiUrl(`/api/resorts/${encodeURIComponent(resortId)}/pack`),
    );
    return pack;
  } catch {
    if (cached) return cached;
    const { getResortGraph } = await import('@alpinesync/core');
    const graph = getResortGraph(resortId);
    return {
      resortId: graph.summary.id,
      resortName: graph.summary.name,
      version: '1.0.0',
      downloadedAtMs: Date.now(),
      sizeBytes: graph.summary.packSizeKb * 1024,
      graph,
    };
  }
}

export async function computeRoute(
  graph: ResortGraph,
  req: RouteRequest,
  offlineMode: boolean,
): Promise<RouteResult> {
  if (!offlineMode && navigator.onLine) {
    try {
      return await fetchJson<RouteResult>(apiUrl('/api/route'), {
        method: 'POST',
        body: JSON.stringify(req),
      });
    } catch {
      // Fall back to deterministic offline A* engine
    }
  }
  const { findRoute } = await import('@alpinesync/core');
  return findRoute(graph, req);
}

export async function computeIntercept(
  graph: ResortGraph,
  req: InterceptRequest,
  offlineMode: boolean,
): Promise<InterceptResult> {
  if (!offlineMode && navigator.onLine) {
    try {
      return await fetchJson<InterceptResult>(apiUrl('/api/route/intercept'), {
        method: 'POST',
        body: JSON.stringify(req),
      });
    } catch {
      // Fall back to offline intercept solver
    }
  }
  const { findInterceptRoute } = await import('@alpinesync/core');
  return findInterceptRoute(graph, req);
}

export async function pollGroupSnapshot(
  groupCode: string,
  resortId: string,
  clockMin?: number | null,
): Promise<GroupPollSnapshot> {
  const clockParam =
    typeof clockMin === 'number' && Number.isFinite(clockMin)
      ? `&clockMin=${Math.round(clockMin)}`
      : '';
  try {
    return await fetchJson<GroupPollSnapshot>(
      apiUrl(
        `/api/groups/${encodeURIComponent(groupCode)}/poll?resortId=${encodeURIComponent(resortId)}${clockParam}`,
      ),
    );
  } catch {
    return await fetchJson<GroupPollSnapshot>(
      apiUrl(`/api/groups/${encodeURIComponent(groupCode)}?resortId=${encodeURIComponent(resortId)}`),
    );
  }
}

export async function joinOrCreateGroup(payload: {
  groupCode: string;
  resortId: string;
  memberName?: string;
  memberId?: string;
  sharingActive?: boolean;
}): Promise<GroupPollSnapshot> {
  return fetchJson<GroupPollSnapshot>(apiUrl('/api/groups'), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface OptInResponse {
  ok: boolean;
  member?: GroupMember;
  sessionExpiresAtMs?: number;
}

export async function updateLocationOptIn(
  groupCode: string,
  payload: {
    memberId: string;
    memberName: string;
    resortId: string;
    sharingActive: boolean;
    lng?: number;
    lat?: number;
    elevationM?: number;
  },
): Promise<OptInResponse> {
  return fetchJson<OptInResponse>(
    apiUrl(`/api/groups/${encodeURIComponent(groupCode)}/opt-in`),
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export async function createMeetupPin(
  groupCode: string,
  payload: {
    resortId: string;
    nodeId: string;
    label: string;
    note?: string;
    createdBy: string;
  },
): Promise<MeetupPin> {
  const res = await fetchJson<{ pin: MeetupPin } | MeetupPin>(
    apiUrl(`/api/groups/${encodeURIComponent(groupCode)}/meetup`),
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
  return 'pin' in res ? res.pin : res;
}

export async function deleteMeetupPin(groupCode: string, pinId: string): Promise<void> {
  await fetchJson(
    apiUrl(`/api/groups/${encodeURIComponent(groupCode)}/meetup/${encodeURIComponent(pinId)}`),
    {
      method: 'DELETE',
    },
  );
}

export async function createSpectatorMeetup(
  token: string,
  payload: {
    nodeId: string;
    label: string;
    note?: string;
    createdBy?: string;
  },
): Promise<MeetupPin> {
  const res = await fetchJson<{ pin: MeetupPin } | MeetupPin>(
    apiUrl(`/api/share/${encodeURIComponent(token)}/meetup`),
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
  return 'pin' in res ? res.pin : res;
}

export async function createShareSession(payload: {
  groupCode: string;
  resortId: string;
  createdBy: string;
}): Promise<ShareSession> {
  const res = await fetchJson<{ session: ShareSession } | ShareSession>(apiUrl('/api/share'), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return 'session' in res ? res.session : res;
}

interface RawShareResponse {
  session: ShareSession;
  snapshot?: Partial<GroupPollSnapshot>;
  graph?: ResortGraph;
  groupCode?: string;
  members?: GroupMember[];
  meetupPins?: MeetupPin[];
  waitEstimates?: LiftWaitEstimate[];
  opsOverrides?: Record<string, OpsStatus>;
  lastLiftAlerts?: LastLiftAlert[];
}

export async function fetchShareSnapshot(token: string): Promise<ShareSnapshot> {
  const raw = await fetchJson<RawShareResponse>(apiUrl(`/api/share/${encodeURIComponent(token)}`));
  const snap = raw.snapshot ?? raw;
  const graph =
    raw.graph ??
    (await fetchResortPack(raw.session.resortId, false)
      .then((p) => p.graph)
      .catch(async () => {
        const { getResortGraph } = await import('@alpinesync/core');
        return getResortGraph(raw.session.resortId);
      }));

  return {
    session: raw.session,
    graph,
    groupCode: snap.groupCode ?? raw.session.groupCode,
    members: snap.members ?? [],
    meetupPins: snap.meetupPins ?? [],
    waitEstimates: snap.waitEstimates ?? [],
    opsOverrides: snap.opsOverrides ?? {},
    lastLiftAlerts: snap.lastLiftAlerts ?? [],
  };
}

export async function updateOpsStatus(payload: {
  resortId: string;
  edgeId: string;
  status: OpsStatus;
}): Promise<void> {
  await fetchJson(apiUrl('/api/ops/status'), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitWaitSample(payload: {
  resortId: string;
  liftId: string;
  dwellSec: number;
}): Promise<void> {
  await fetchJson(apiUrl('/api/ops/wait-sample'), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchRuns(): Promise<RunLog[]> {
  try {
    const res = await fetchJson<{ runs: RunLog[] } | RunLog[]>(apiUrl('/api/runs'));
    return Array.isArray(res) ? res : res.runs;
  } catch {
    return [];
  }
}

export async function saveRunLog(run: RunLog): Promise<RunLog> {
  const res = await fetchJson<{ run: RunLog } | RunLog>(apiUrl('/api/runs'), {
    method: 'POST',
    body: JSON.stringify(run),
  });
  return 'run' in res ? res.run : res;
}

export async function removeRunLog(id: string): Promise<void> {
  await fetchJson(apiUrl(`/api/runs/${encodeURIComponent(id)}`), { method: 'DELETE' });
}

export async function fetchSosPayload(
  graph: ResortGraph,
  lng: number,
  lat: number,
  elevationM: number,
  offlineMode: boolean,
): Promise<SosPayload> {
  if (!offlineMode && navigator.onLine) {
    try {
      return await fetchJson<SosPayload>(apiUrl('/api/sos'), {
        method: 'POST',
        body: JSON.stringify({
          resortId: graph.summary.id,
          lng,
          lat,
          elevationM,
        }),
      });
    } catch {
      // Offline SOS fallback
    }
  }
  const { buildSosPayload } = await import('@alpinesync/core');
  return buildSosPayload(graph, lng, lat, elevationM);
}

export async function fetchHealth(): Promise<HealthResponse> {
  return fetchJson<HealthResponse>(apiUrl('/api/health'));
}

interface RawDownloadAsset {
  version?: string;
  url?: string;
  ipaUrl?: string;
  filename?: string;
  sizeBytes?: number | null;
  sha256?: string | null;
  available?: boolean;
  mobileconfigUrl?: string;
  profileUrl?: string;
}

interface RawDownloadManifest {
  version?: string;
  android?: RawDownloadAsset;
  ios?: RawDownloadAsset;
  androidUrl?: string;
  iosIpaUrl?: string;
  mobileconfigUrl?: string;
}

export async function fetchDownloadManifest(): Promise<DownloadManifest> {
  const fallback = getFallbackDownloadManifest();
  if (!navigator.onLine) return fallback;
  try {
    const raw = await fetchJson<RawDownloadManifest>(apiUrl('/api/downloads'));
    const version = raw.version ?? fallback.version;
    const rawProfile =
      raw.ios?.mobileconfigUrl ??
      raw.ios?.profileUrl ??
      raw.mobileconfigUrl ??
      FALLBACK_IOS_PROFILE_PATH;
    const resolvedProfile =
      rawProfile.startsWith('http://') || rawProfile.startsWith('https://')
        ? rawProfile
        : `${API_BASE}${rawProfile.startsWith('/') ? '' : '/'}${rawProfile}`;

    return {
      version,
      android: {
        version: raw.android?.version ?? version,
        url: raw.android?.url ?? raw.androidUrl ?? fallback.android.url,
        filename: raw.android?.filename ?? fallback.android.filename,
        sizeBytes: typeof raw.android?.sizeBytes === 'number' ? raw.android.sizeBytes : null,
        sha256: raw.android?.sha256 ?? null,
        available: raw.android?.available,
      },
      ios: {
        version: raw.ios?.version ?? version,
        url: raw.ios?.ipaUrl ?? raw.ios?.url ?? raw.iosIpaUrl ?? fallback.ios.url,
        filename: raw.ios?.filename ?? fallback.ios.filename,
        sizeBytes: typeof raw.ios?.sizeBytes === 'number' ? raw.ios.sizeBytes : null,
        sha256: raw.ios?.sha256 ?? null,
        available: raw.ios?.available,
        mobileconfigUrl: resolvedProfile,
      },
    };
  } catch {
    return fallback;
  }
}
