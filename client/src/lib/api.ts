import {
  buildSosPayload,
  findInterceptRoute,
  findRoute,
  getResortGraph,
  listResortSummaries,
  type GroupMember,
  type InterceptRequest,
  type InterceptResult,
  type LastLiftAlert,
  type LiftWaitEstimate,
  type MeetupPin,
  type OfflinePackManifest,
  type OpsStatus,
  type ResortGraph,
  type ResortSummary,
  type RouteRequest,
  type RouteResult,
  type RunLog,
  type ShareSession,
  type SosPayload,
} from '@alpinesync/core';
import { packStore } from '../offline/packStore';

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
      const data = await fetchJson<{ resorts: ResortSummary[] } | ResortSummary[]>('/api/resorts');
      return Array.isArray(data) ? data : data.resorts;
    } catch {
      // Fallback to local core catalog
    }
  }
  return listResortSummaries();
}

export async function fetchResortPack(resortId: string, offlineMode: boolean): Promise<OfflinePackManifest> {
  const cached = await packStore.getPack(resortId).catch(() => null);
  if (offlineMode || !navigator.onLine) {
    if (cached) return cached;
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
    const pack = await fetchJson<OfflinePackManifest>(`/api/resorts/${encodeURIComponent(resortId)}/pack`);
    return pack;
  } catch {
    if (cached) return cached;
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
      return await fetchJson<RouteResult>('/api/route', {
        method: 'POST',
        body: JSON.stringify(req),
      });
    } catch {
      // Fall back to deterministic offline A* engine
    }
  }
  return findRoute(graph, req);
}

export async function computeIntercept(
  graph: ResortGraph,
  req: InterceptRequest,
  offlineMode: boolean,
): Promise<InterceptResult> {
  if (!offlineMode && navigator.onLine) {
    try {
      return await fetchJson<InterceptResult>('/api/route/intercept', {
        method: 'POST',
        body: JSON.stringify(req),
      });
    } catch {
      // Fall back to offline intercept solver
    }
  }
  return findInterceptRoute(graph, req);
}

export async function pollGroupSnapshot(groupCode: string, resortId: string): Promise<GroupPollSnapshot> {
  try {
    return await fetchJson<GroupPollSnapshot>(
      `/api/groups/${encodeURIComponent(groupCode)}/poll?resortId=${encodeURIComponent(resortId)}`,
    );
  } catch {
    return await fetchJson<GroupPollSnapshot>(
      `/api/groups/${encodeURIComponent(groupCode)}?resortId=${encodeURIComponent(resortId)}`,
    );
  }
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
    `/api/groups/${encodeURIComponent(groupCode)}/meetup`,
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
  const res = await fetchJson<{ session: ShareSession } | ShareSession>('/api/share', {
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
  const raw = await fetchJson<RawShareResponse>(`/api/share/${encodeURIComponent(token)}`);
  const snap = raw.snapshot ?? raw;
  const graph =
    raw.graph ??
    (await fetchResortPack(raw.session.resortId, false)
      .then((p) => p.graph)
      .catch(() => getResortGraph(raw.session.resortId)));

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
  await fetchJson('/api/ops/status', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitWaitSample(payload: {
  resortId: string;
  liftId: string;
  dwellSec: number;
}): Promise<void> {
  await fetchJson('/api/ops/wait-sample', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchRuns(): Promise<RunLog[]> {
  try {
    const res = await fetchJson<{ runs: RunLog[] } | RunLog[]>('/api/runs');
    return Array.isArray(res) ? res : res.runs;
  } catch {
    return [];
  }
}

export async function saveRunLog(run: RunLog): Promise<RunLog> {
  const res = await fetchJson<{ run: RunLog } | RunLog>('/api/runs', {
    method: 'POST',
    body: JSON.stringify(run),
  });
  return 'run' in res ? res.run : res;
}

export async function removeRunLog(id: string): Promise<void> {
  await fetchJson(`/api/runs/${encodeURIComponent(id)}`, { method: 'DELETE' });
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
      return await fetchJson<SosPayload>('/api/sos', {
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
  return buildSosPayload(graph, lng, lat, elevationM);
}
