import { getStoredSessionToken, getSupabase, SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase';

async function rpcRest<T>(
  fnName: string,
  params: Record<string, unknown> = {},
): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) {
    const msg =
      data && typeof data === 'object' && 'message' in data && typeof (data as { message?: unknown }).message === 'string'
        ? (data as { message: string }).message
        : `Supabase RPC ${fnName} failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export type AttractionCategory =
  | 'powder_stash'
  | 'resort_kicker'
  | 'private_kicker'
  | 'rail_park'
  | 'cliff_drop'
  | 'scenic_spot'
  | 'apres_food'
  | 'other';

export type AttractionVisibility = 'public' | 'group' | 'private';

export interface MountainAttraction {
  id: string;
  creator_id: string;
  creator_name: string;
  creator_handle: string;
  mountain_area: string;
  title: string;
  category: AttractionCategory;
  visibility: AttractionVisibility;
  group_id: string | null;
  lat: number;
  lng: number;
  elevation_m: number | null;
  difficulty: string | null;
  description: string | null;
  kicker_size: string | null;
  landing_steepness: string | null;
  snow_condition: string | null;
  aspect: string | null;
  best_time: string | null;
  access_hint: string | null;
  hazards: string | null;
  chat_enabled: boolean;
  upvotes: number;
  comment_count: number;
  created_at: string;
  updated_at: string;
}

export interface AttractionComment {
  id: string;
  attraction_id: string;
  sender_id: string;
  sender_name: string;
  sender_handle: string;
  avatar_color: string;
  body: string;
  condition_tag: string | null;
  created_at: string;
}

export interface MountainChannel {
  id: string;
  slug: string;
  mountain_area: string;
  name: string;
  topic: string;
  kind: 'public' | 'group';
  group_id: string | null;
  created_by: string | null;
  message_count: number;
  created_at: string;
}

export interface ChannelMessage {
  id: string;
  channel_id: string;
  sender_id: string;
  sender_name: string;
  sender_handle: string;
  avatar_color: string;
  body: string;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface AttractionCategoryMeta {
  label: string;
  shortLabel: string;
  color: string;
  bg: string;
}

export const ATTRACTION_CATEGORY_META: Record<AttractionCategory, AttractionCategoryMeta> = {
  powder_stash: {
    label: 'Powder Stash',
    shortLabel: 'Powder',
    color: '#0284C7',
    bg: '#E0F2FE',
  },
  resort_kicker: {
    label: 'Resort Kicker',
    shortLabel: 'Kicker',
    color: '#D97706',
    bg: '#FEF3C7',
  },
  private_kicker: {
    label: 'Backcountry Kicker',
    shortLabel: 'BC Kicker',
    color: '#EA580C',
    bg: '#FFEDD5',
  },
  rail_park: {
    label: 'Rail & Jib Park',
    shortLabel: 'Rails',
    color: '#7C3AED',
    bg: '#EDE9FE',
  },
  cliff_drop: {
    label: 'Cliff / Chute',
    shortLabel: 'Cliff',
    color: '#DC2626',
    bg: '#FEE2E2',
  },
  scenic_spot: {
    label: 'Scenic Overlook',
    shortLabel: 'Scenic',
    color: '#0D9488',
    bg: '#CCFBF1',
  },
  apres_food: {
    label: 'Apres & Food',
    shortLabel: 'Food',
    color: '#B45309',
    bg: '#FEF3C7',
  },
  other: {
    label: 'Other Spot',
    shortLabel: 'Spot',
    color: '#475569',
    bg: '#F1F5F9',
  },
};

export const CONDITION_TAG_OPTIONS = ['Fresh', 'Tracked', 'Icy', 'Send It', 'Hazard'] as const;

export const SNOW_CONDITION_OPTIONS = [
  'Deep Powder',
  'Packed Powder',
  'Wind Buff',
  'Corn / Spring',
  'Firm / Icy',
  'Tracked Out',
] as const;

export const KICKER_SIZE_OPTIONS = [
  'Small (5-15 ft)',
  'Medium (15-30 ft)',
  'Large (30-50 ft)',
  'XL / Pro (50+ ft)',
  'Natural Lip',
] as const;

export const LANDING_OPTIONS = [
  'Mellow (< 20 deg)',
  'Moderate (20-30 deg)',
  'Steep (30-40 deg)',
  'Very Steep (40+ deg)',
  'Flat / Runout',
] as const;

export const ASPECT_OPTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export interface CreateAttractionInput {
  mountainArea: string;
  title: string;
  category: AttractionCategory;
  visibility: AttractionVisibility;
  groupId?: string | null;
  lat: number;
  lng: number;
  elevationM?: number | null;
  difficulty?: string | null;
  description?: string | null;
  kickerSize?: string | null;
  landingSteepness?: string | null;
  snowCondition?: string | null;
  aspect?: string | null;
  bestTime?: string | null;
  accessHint?: string | null;
  hazards?: string | null;
  chatEnabled?: boolean;
}

export interface UpdateAttractionPatch {
  title?: string;
  category?: AttractionCategory;
  visibility?: AttractionVisibility;
  group_id?: string | null;
  lat?: number;
  lng?: number;
  elevation_m?: number | null;
  difficulty?: string | null;
  description?: string | null;
  kicker_size?: string | null;
  landing_steepness?: string | null;
  snow_condition?: string | null;
  aspect?: string | null;
  best_time?: string | null;
  access_hint?: string | null;
  hazards?: string | null;
  chat_enabled?: boolean;
}

function requireToken(): string {
  const token = getStoredSessionToken();
  if (!token) {
    throw new Error('Sign in required');
  }
  return token;
}

export async function listAttractions(mountainArea: string): Promise<MountainAttraction[]> {
  const rows = await rpcRest<MountainAttraction[] | null>('alpinesync_list_attractions', {
    p_mountain_area: mountainArea,
    p_token: getStoredSessionToken(),
  });
  return Array.isArray(rows) ? rows : [];
}

export async function createAttraction(input: CreateAttractionInput): Promise<MountainAttraction> {
  return rpcRest<MountainAttraction>('alpinesync_create_attraction', {
    p_token: requireToken(),
    p_mountain_area: input.mountainArea,
    p_title: input.title,
    p_category: input.category,
    p_visibility: input.visibility,
    p_group_id: input.visibility === 'group' ? (input.groupId ?? null) : null,
    p_lat: input.lat,
    p_lng: input.lng,
    p_elevation_m: input.elevationM ?? null,
    p_difficulty: input.difficulty ?? null,
    p_description: input.description ?? null,
    p_kicker_size: input.kickerSize ?? null,
    p_landing_steepness: input.landingSteepness ?? null,
    p_snow_condition: input.snowCondition ?? null,
    p_aspect: input.aspect ?? null,
    p_best_time: input.bestTime ?? null,
    p_access_hint: input.accessHint ?? null,
    p_hazards: input.hazards ?? null,
    p_chat_enabled: input.chatEnabled ?? true,
  });
}

export async function updateAttraction(
  attractionId: string,
  patch: UpdateAttractionPatch,
): Promise<MountainAttraction> {
  return rpcRest<MountainAttraction>('alpinesync_update_attraction', {
    p_token: requireToken(),
    p_attraction_id: attractionId,
    p_patch: patch,
  });
}

export async function deleteAttraction(
  attractionId: string,
): Promise<{ deleted: boolean; id: string }> {
  return rpcRest<{ deleted: boolean; id: string }>('alpinesync_delete_attraction', {
    p_token: requireToken(),
    p_attraction_id: attractionId,
  });
}

export async function listAttractionComments(attractionId: string): Promise<AttractionComment[]> {
  const rows = await rpcRest<AttractionComment[] | null>('alpinesync_list_attraction_comments', {
    p_attraction_id: attractionId,
    p_token: getStoredSessionToken(),
  });
  return Array.isArray(rows) ? rows : [];
}

export async function postAttractionComment(
  attractionId: string,
  body: string,
  conditionTag?: string | null,
): Promise<AttractionComment> {
  return rpcRest<AttractionComment>('alpinesync_post_attraction_comment', {
    p_token: requireToken(),
    p_attraction_id: attractionId,
    p_body: body,
    p_condition_tag: conditionTag ?? null,
  });
}

export async function listChannels(mountainArea: string): Promise<MountainChannel[]> {
  const rows = await rpcRest<MountainChannel[] | null>('alpinesync_list_channels', {
    p_mountain_area: mountainArea,
    p_token: getStoredSessionToken(),
  });
  return Array.isArray(rows) ? rows : [];
}

export async function createChannel(params: {
  mountainArea: string;
  name: string;
  topic?: string;
  kind: 'public' | 'group';
  groupId?: string | null;
}): Promise<MountainChannel> {
  return rpcRest<MountainChannel>('alpinesync_create_channel', {
    p_token: requireToken(),
    p_mountain_area: params.mountainArea,
    p_name: params.name,
    p_topic: params.topic ?? '',
    p_kind: params.kind,
    p_group_id: params.kind === 'group' ? (params.groupId ?? null) : null,
  });
}

export async function listChannelMessages(
  channelId: string,
  limit = 60,
): Promise<ChannelMessage[]> {
  const rows = await rpcRest<ChannelMessage[] | null>('alpinesync_list_channel_messages', {
    p_channel_id: channelId,
    p_token: getStoredSessionToken(),
    p_limit: limit,
  });
  return Array.isArray(rows) ? rows : [];
}

export async function sendChannelMessage(
  channelId: string,
  body: string,
  payload: Record<string, unknown> = {},
): Promise<ChannelMessage> {
  return rpcRest<ChannelMessage>('alpinesync_send_channel_message', {
    p_token: requireToken(),
    p_channel_id: channelId,
    p_body: body,
    p_payload: payload,
  });
}

export function subscribeToAttractions(
  mountainArea: string,
  onChange: () => void,
): () => void {
  let cancelled = false;
  let activeChannel: { unsubscribe: () => Promise<unknown> } | null = null;
  let clientRef: Awaited<ReturnType<typeof getSupabase>> | null = null;

  void getSupabase()
    .then((sb) => {
      if (cancelled) return;
      clientRef = sb;
      const channel = sb
        .channel(`alpinesync-attractions-${mountainArea.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'alpinesync_attractions',
            filter: `mountain_area=eq.${mountainArea}`,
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

export function subscribeToAttractionComments(
  attractionId: string,
  onComment: (comment: AttractionComment) => void,
): () => void {
  let cancelled = false;
  let activeChannel: { unsubscribe: () => Promise<unknown> } | null = null;
  let clientRef: Awaited<ReturnType<typeof getSupabase>> | null = null;

  void getSupabase()
    .then((sb) => {
      if (cancelled) return;
      clientRef = sb;
      const channel = sb
        .channel(`alpinesync-attr-comments-${attractionId}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'alpinesync_attraction_comments',
            filter: `attraction_id=eq.${attractionId}`,
          },
          (payload) => {
            if (payload.new) {
              onComment(payload.new as AttractionComment);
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

export function subscribeToChannelMessages(
  channelId: string,
  onMessage: (message: ChannelMessage) => void,
): () => void {
  let cancelled = false;
  let activeChannel: { unsubscribe: () => Promise<unknown> } | null = null;
  let clientRef: Awaited<ReturnType<typeof getSupabase>> | null = null;

  void getSupabase()
    .then((sb) => {
      if (cancelled) return;
      clientRef = sb;
      const channel = sb
        .channel(`alpinesync-chan-msgs-${channelId}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'alpinesync_channel_messages',
            filter: `channel_id=eq.${channelId}`,
          },
          (payload) => {
            if (payload.new) {
              onMessage(payload.new as ChannelMessage);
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
