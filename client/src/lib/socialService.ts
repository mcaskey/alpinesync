import { getStoredSessionToken, getSupabase, rpc } from './supabase';

export interface UserSearchHit {
  id: string;
  handle: string;
  display_name: string;
  avatar_color: string;
  skill_level: string;
  last_mountain_name: string | null;
}

export interface FriendEntry {
  friendship_id: string;
  status: 'pending' | 'accepted';
  direction: 'incoming' | 'outgoing';
  created_at: string;
  friend: {
    id: string;
    handle: string;
    display_name: string;
    avatar_color: string;
    avatar_url: string | null;
    skill_level: string;
    last_mountain_name: string | null;
    sharing_active: boolean;
    last_seen_at: string | null;
  };
}

export interface AlpineGroup {
  id: string;
  code: string;
  name: string;
  created_by: string | null;
  active_mountain_name: string | null;
  center_lng: number | null;
  center_lat: number | null;
  created_at: string;
  role?: string;
  sharing_location?: boolean;
  member_count?: number;
}

export interface GroupMemberRow {
  group_id: string;
  user_id: string;
  role: string;
  radio_channel_enabled: boolean;
  sharing_location: boolean;
  lat: number | null;
  lng: number | null;
  elevation_m: number | null;
  speed_kmh: number;
  bearing_deg: number;
  activity_label: string | null;
  updated_at: string;
  display_name?: string;
  handle?: string;
  avatar_color?: string;
  skill_level?: string;
}

export interface GroupMessage {
  id: string;
  group_id: string;
  sender_id: string;
  sender_name: string;
  sender_handle: string;
  kind: string;
  body: string;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface MeetupPinRow {
  id: string;
  group_id: string;
  created_by_name: string;
  label: string;
  note: string | null;
  lng: number;
  lat: number;
  elevation_m: number;
  created_at: string;
}

export interface TrackCrumbRow {
  id: number;
  user_id: string;
  lat: number;
  lng: number;
  elevation_m: number | null;
  speed_kmh: number;
  recorded_at: string;
}

export interface GroupStateSnapshot {
  group: AlpineGroup;
  members: GroupMemberRow[];
  messages: GroupMessage[];
  meetup_pins: MeetupPinRow[];
  track_crumbs?: TrackCrumbRow[];
}

export interface SavedRunRow {
  id: string;
  user_id: string;
  mountain_name: string;
  started_at: string | null;
  ended_at: string | null;
  vertical_m: number | null;
  distance_m: number | null;
  top_speed_kmh: number | null;
  runs_count: number | null;
  lifts_count: number | null;
  track_json: unknown[];
  created_at: string;
}

export interface LiftReportRow {
  id: string;
  mountain_area: string;
  feature_id: string;
  feature_name: string;
  status: string;
  wait_minutes: number | null;
  reporter_id: string | null;
  reporter_handle: string | null;
  created_at: string;
}

function requireToken(): string {
  const token = getStoredSessionToken();
  if (!token) {
    throw new Error('Sign in required');
  }
  return token;
}

export async function searchUsers(query: string): Promise<UserSearchHit[]> {
  return rpc<UserSearchHit[]>('alpinesync_search_users', {
    p_token: requireToken(),
    p_query: query,
  });
}

export async function requestFriend(targetUserId: string): Promise<Record<string, unknown>> {
  return rpc<Record<string, unknown>>('alpinesync_request_friend', {
    p_token: requireToken(),
    p_target_user_id: targetUserId,
  });
}

export async function respondFriend(
  friendshipId: string,
  accept: boolean,
): Promise<Record<string, unknown>> {
  return rpc<Record<string, unknown>>('alpinesync_respond_friend', {
    p_token: requireToken(),
    p_friendship_id: friendshipId,
    p_accept: accept,
  });
}

export async function listFriends(): Promise<FriendEntry[]> {
  return rpc<FriendEntry[]>('alpinesync_list_friends', {
    p_token: requireToken(),
  });
}

export async function createGroup(params: {
  name: string;
  mountainName?: string | null;
  lng?: number | null;
  lat?: number | null;
}): Promise<AlpineGroup> {
  return rpc<AlpineGroup>('alpinesync_create_group', {
    p_token: requireToken(),
    p_name: params.name,
    p_mountain_name: params.mountainName ?? null,
    p_lng: params.lng ?? null,
    p_lat: params.lat ?? null,
  });
}

export async function joinGroup(code: string): Promise<AlpineGroup> {
  return rpc<AlpineGroup>('alpinesync_join_group', {
    p_token: requireToken(),
    p_code: code,
  });
}

export async function listMyGroups(): Promise<AlpineGroup[]> {
  return rpc<AlpineGroup[]>('alpinesync_list_my_groups', {
    p_token: requireToken(),
  });
}

export async function getGroupState(groupId: string): Promise<GroupStateSnapshot> {
  return rpc<GroupStateSnapshot>('alpinesync_get_group_state', {
    p_token: requireToken(),
    p_group_id: groupId,
  });
}

export async function updateMemberLocation(params: {
  groupId: string;
  sharing: boolean;
  lat?: number | null;
  lng?: number | null;
  elev?: number | null;
  speed?: number;
  bearing?: number;
  activity?: string | null;
  radioEnabled?: boolean;
}): Promise<GroupMemberRow> {
  return rpc<GroupMemberRow>('alpinesync_update_member_location', {
    p_token: requireToken(),
    p_group_id: params.groupId,
    p_sharing: params.sharing,
    p_lat: params.lat ?? null,
    p_lng: params.lng ?? null,
    p_elev: params.elev ?? null,
    p_speed: params.speed ?? 0,
    p_bearing: params.bearing ?? 0,
    p_activity: params.activity ?? null,
    p_radio_enabled: params.radioEnabled ?? true,
  });
}

export async function sendMessage(
  groupId: string,
  kind: string,
  body: string,
  payload: Record<string, unknown> = {},
): Promise<GroupMessage> {
  return rpc<GroupMessage>('alpinesync_send_message', {
    p_token: requireToken(),
    p_group_id: groupId,
    p_kind: kind,
    p_body: body,
    p_payload: payload,
  });
}

export async function createMeetupPin(params: {
  groupId: string;
  label: string;
  note?: string | null;
  lng: number;
  lat: number;
  elev?: number;
}): Promise<MeetupPinRow> {
  return rpc<MeetupPinRow>('alpinesync_create_meetup_pin', {
    p_token: requireToken(),
    p_group_id: params.groupId,
    p_label: params.label,
    p_note: params.note ?? null,
    p_lng: params.lng,
    p_lat: params.lat,
    p_elev: params.elev ?? 0,
  });
}

export async function deleteMeetupPin(pinId: string): Promise<boolean> {
  return rpc<boolean>('alpinesync_delete_meetup_pin', {
    p_token: requireToken(),
    p_pin_id: pinId,
  });
}

export async function saveRun(params: {
  mountainName: string;
  startedAt?: string | null;
  endedAt?: string | null;
  verticalM?: number | null;
  distanceM?: number | null;
  topSpeedKmh?: number | null;
  runsCount?: number | null;
  liftsCount?: number | null;
  trackJson?: unknown[];
}): Promise<SavedRunRow> {
  return rpc<SavedRunRow>('alpinesync_save_run', {
    p_token: requireToken(),
    p_mountain_name: params.mountainName,
    p_started_at: params.startedAt ?? null,
    p_ended_at: params.endedAt ?? null,
    p_vertical_m: params.verticalM ?? null,
    p_distance_m: params.distanceM ?? null,
    p_top_speed_kmh: params.topSpeedKmh ?? null,
    p_runs_count: params.runsCount ?? null,
    p_lifts_count: params.liftsCount ?? null,
    p_track_json: params.trackJson ?? [],
  });
}

export async function listRuns(): Promise<SavedRunRow[]> {
  return rpc<SavedRunRow[]>('alpinesync_list_runs', {
    p_token: requireToken(),
  });
}

export async function deleteRun(runId: string): Promise<boolean> {
  return rpc<boolean>('alpinesync_delete_run', {
    p_token: requireToken(),
    p_run_id: runId,
  });
}

export async function postLiftReport(params: {
  mountainArea: string;
  featureId: string;
  featureName: string;
  status: string;
  waitMinutes?: number | null;
}): Promise<LiftReportRow> {
  return rpc<LiftReportRow>('alpinesync_post_lift_report', {
    p_token: requireToken(),
    p_mountain_area: params.mountainArea,
    p_feature_id: params.featureId,
    p_feature_name: params.featureName,
    p_status: params.status,
    p_wait_minutes: params.waitMinutes ?? null,
  });
}

export async function listLiftReports(mountainArea: string): Promise<LiftReportRow[]> {
  return rpc<LiftReportRow[]>('alpinesync_list_lift_reports', {
    p_mountain_area: mountainArea,
  });
}

export async function getSpectatorGroupByCode(
  code: string,
): Promise<GroupStateSnapshot | null> {
  return rpc<GroupStateSnapshot | null>('alpinesync_get_spectator_group', {
    p_code: code,
  });
}

export async function createSpectatorPinByCode(params: {
  code: string;
  createdByName: string;
  label: string;
  note?: string | null;
  lng: number;
  lat: number;
  elev?: number | null;
}): Promise<MeetupPinRow | null> {
  return rpc<MeetupPinRow | null>('alpinesync_create_spectator_pin', {
    p_code: params.code,
    p_created_by_name: params.createdByName,
    p_label: params.label,
    p_note: params.note ?? null,
    p_lng: params.lng,
    p_lat: params.lat,
    p_elevation_m: params.elev ?? 0,
  });
}

export function subscribeToGroup(groupId: string, onChange: () => void): () => void {
  let cancelled = false;
  let activeChannel: { unsubscribe: () => Promise<unknown> } | null = null;
  let clientRef: Awaited<ReturnType<typeof getSupabase>> | null = null;

  void getSupabase()
    .then((sb) => {
      if (cancelled) return;
      clientRef = sb;
      const channel = sb
        .channel(`alpinesync-group-${groupId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'alpinesync_messages',
            filter: `group_id=eq.${groupId}`,
          },
          onChange,
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'alpinesync_group_members',
            filter: `group_id=eq.${groupId}`,
          },
          onChange,
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'alpinesync_meetup_pins',
            filter: `group_id=eq.${groupId}`,
          },
          onChange,
        )
        .subscribe();
      activeChannel = channel;
    })
    .catch(() => undefined);

  return () => {
    cancelled = true;
    if (activeChannel && clientRef) {
      void clientRef.removeChannel(activeChannel as never);
      activeChannel = null;
    }
  };
}

export function subscribeToLiftReports(
  mountainArea: string,
  onReport: (report: LiftReportRow) => void,
): () => void {
  let cancelled = false;
  let activeChannel: { unsubscribe: () => Promise<unknown> } | null = null;
  let clientRef: Awaited<ReturnType<typeof getSupabase>> | null = null;

  void getSupabase()
    .then((sb) => {
      if (cancelled) return;
      clientRef = sb;
      const channel = sb
        .channel(`alpinesync-lifts-${mountainArea}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'alpinesync_lift_reports',
            filter: `mountain_area=eq.${mountainArea}`,
          },
          (payload) => {
            if (payload.new) {
              onReport(payload.new as LiftReportRow);
            }
          },
        )
        .subscribe();
      activeChannel = channel;
    })
    .catch(() => undefined);

  return () => {
    cancelled = true;
    if (activeChannel && clientRef) {
      void clientRef.removeChannel(activeChannel as never);
      activeChannel = null;
    }
  };
}
