import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AuthSession } from '../lib/authService';
import {
  createGroup,
  createMeetupPin,
  deleteMeetupPin,
  getGroupState,
  joinGroup,
  listFriends,
  listMyGroups,
  requestFriend,
  respondFriend,
  searchUsers,
  sendMessage,
  subscribeToGroup,
  updateMemberLocation,
  type AlpineGroup,
  type FriendEntry,
  type GroupMemberRow,
  type GroupMessage,
  type GroupStateSnapshot,
  type MeetupPinRow,
  type UserSearchHit,
} from '../lib/socialService';

export interface LocationPublishParams {
  lat: number;
  lng: number;
  elev?: number | null;
  speed?: number;
  bearing?: number;
  activity?: string | null;
  radioEnabled?: boolean;
}

export interface RunMessageSummary {
  mountainName: string;
  verticalM: number;
  distanceM: number;
  topSpeedKmh: number;
  runsCount: number;
}

export interface UseSquadRealtimeOptions {
  isActiveForeground?: boolean;
  isDrawerOpen?: boolean;
}

export function useSquadRealtime(
  session: AuthSession | null,
  options: UseSquadRealtimeOptions = {},
) {
  const isActiveForeground = options.isActiveForeground ?? true;
  const isDrawerOpen = options.isDrawerOpen ?? false;
  const [groups, setGroups] = useState<AlpineGroup[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [groupState, setGroupState] = useState<GroupStateSnapshot | null>(null);
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeGroupIdRef = useRef<string | null>(null);
  activeGroupIdRef.current = activeGroupId;

  const sessionToken = session?.token ?? null;
  const currentUserId = session?.profile.id ?? null;

  const refreshGroupState = useCallback(
    async (targetGroupId?: string | null) => {
      const id = targetGroupId ?? activeGroupIdRef.current;
      if (!sessionToken || !id) {
        setGroupState(null);
        return;
      }
      try {
        const snap = await getGroupState(id);
        if (activeGroupIdRef.current === id) {
          setGroupState(snap);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to sync squad state.');
      }
    },
    [sessionToken],
  );

  const refreshAll = useCallback(async () => {
    if (!sessionToken) {
      setGroups([]);
      setActiveGroupId(null);
      setGroupState(null);
      setFriends([]);
      return;
    }

    setLoading(true);
    try {
      const [myGroups, myFriends] = await Promise.all([listMyGroups(), listFriends()]);
      setGroups(myGroups);
      setFriends(myFriends);

      let nextGroupId = activeGroupIdRef.current;
      if (!nextGroupId || !myGroups.some((g) => g.id === nextGroupId)) {
        nextGroupId = myGroups[0]?.id ?? null;
        setActiveGroupId(nextGroupId);
      }

      if (nextGroupId) {
        const snap = await getGroupState(nextGroupId);
        setGroupState(snap);
      } else {
        setGroupState(null);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load squad data.');
    } finally {
      setLoading(false);
    }
  }, [sessionToken]);

  useEffect(() => {
    void refreshAll();
    if (!sessionToken || !isActiveForeground) return;

    const pollMs = isDrawerOpen ? 8000 : 15000;
    const interval = window.setInterval(() => {
      void listFriends()
        .then(setFriends)
        .catch(() => undefined);
      void listMyGroups()
        .then(setGroups)
        .catch(() => undefined);
    }, pollMs);

    return () => {
      window.clearInterval(interval);
    };
  }, [refreshAll, sessionToken, isActiveForeground, isDrawerOpen]);

  useEffect(() => {
    if (!sessionToken || !activeGroupId || !isActiveForeground) {
      if (!sessionToken || !activeGroupId) {
        setGroupState(null);
      }
      return;
    }

    void refreshGroupState(activeGroupId);

    const unsubscribe = subscribeToGroup(activeGroupId, () => {
      void refreshGroupState(activeGroupId);
    });

    const pollMs = isDrawerOpen ? 8000 : 15000;
    const interval = window.setInterval(() => {
      void refreshGroupState(activeGroupId);
    }, pollMs);

    return () => {
      unsubscribe();
      window.clearInterval(interval);
    };
  }, [sessionToken, activeGroupId, isActiveForeground, isDrawerOpen, refreshGroupState]);

  const sharingLocation = useMemo(() => {
    if (!currentUserId || !groupState) return false;
    const me = groupState.members.find((m) => m.user_id === currentUserId);
    return Boolean(me?.sharing_location);
  }, [currentUserId, groupState]);

  const createSquad = useCallback(
    async (params: {
      name: string;
      mountainName?: string | null;
      lng?: number | null;
      lat?: number | null;
    }): Promise<AlpineGroup> => {
      const created = await createGroup(params);
      setActiveGroupId(created.id);
      await refreshAll();
      return created;
    },
    [refreshAll],
  );

  const joinSquad = useCallback(
    async (code: string): Promise<AlpineGroup> => {
      const joined = await joinGroup(code.trim().toUpperCase());
      setActiveGroupId(joined.id);
      await refreshAll();
      return joined;
    },
    [refreshAll],
  );

  const sendTextMessage = useCallback(
    async (body: string): Promise<GroupMessage | null> => {
      const id = activeGroupIdRef.current;
      const trimmed = body.trim();
      if (!id || !trimmed) return null;
      const msg = await sendMessage(id, 'text', trimmed, {});
      await refreshGroupState(id);
      return msg;
    },
    [refreshGroupState],
  );

  const sendPinMessage = useCallback(
    async (params: {
      label: string;
      lat: number;
      lng: number;
      elev?: number | null;
      note?: string | null;
    }): Promise<GroupMessage | null> => {
      const id = activeGroupIdRef.current;
      if (!id) return null;
      const msg = await sendMessage(id, 'pin', params.label, {
        label: params.label,
        lat: params.lat,
        lng: params.lng,
        elev: params.elev ?? 0,
        note: params.note ?? null,
      });
      await refreshGroupState(id);
      return msg;
    },
    [refreshGroupState],
  );

  const sendRunMessage = useCallback(
    async (summary: RunMessageSummary): Promise<GroupMessage | null> => {
      const id = activeGroupIdRef.current;
      if (!id) return null;
      const body = `${summary.mountainName}: ${Math.round(summary.verticalM)}m vert across ${summary.runsCount} runs`;
      const msg = await sendMessage(id, 'run', body, { ...summary });
      await refreshGroupState(id);
      return msg;
    },
    [refreshGroupState],
  );

  const sendVoiceMessage = useCallback(
    async (params: {
      audioBase64: string;
      mimeType: string;
      durationSec: number;
    }): Promise<GroupMessage | null> => {
      const id = activeGroupIdRef.current;
      if (!id) return null;
      const rounded = Math.max(0.5, Number(params.durationSec.toFixed(1)));
      const msg = await sendMessage(id, 'voice', `Voice clip (${rounded.toFixed(1)}s)`, {
        audioBase64: params.audioBase64,
        mimeType: params.mimeType,
        durationSec: rounded,
      });
      await refreshGroupState(id);
      return msg;
    },
    [refreshGroupState],
  );

  const toggleSharingLocation = useCallback(
    async (
      sharing: boolean,
      coords?: Partial<LocationPublishParams>,
    ): Promise<GroupMemberRow | null> => {
      const id = activeGroupIdRef.current;
      if (!id) return null;
      const row = await updateMemberLocation({
        groupId: id,
        sharing,
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
        elev: coords?.elev ?? null,
        speed: coords?.speed ?? 0,
        bearing: coords?.bearing ?? 0,
        activity: coords?.activity ?? (sharing ? 'Riding' : 'Paused'),
        radioEnabled: coords?.radioEnabled ?? true,
      });
      await refreshGroupState(id);
      return row;
    },
    [refreshGroupState],
  );

  const publishLocation = useCallback(
    async (coords: LocationPublishParams): Promise<GroupMemberRow | null> => {
      const id = activeGroupIdRef.current;
      if (!id) return null;
      const row = await updateMemberLocation({
        groupId: id,
        sharing: true,
        lat: coords.lat,
        lng: coords.lng,
        elev: coords.elev ?? null,
        speed: coords.speed ?? 0,
        bearing: coords.bearing ?? 0,
        activity: coords.activity ?? 'Riding',
        radioEnabled: coords.radioEnabled ?? true,
      });
      await refreshGroupState(id);
      return row;
    },
    [refreshGroupState],
  );

  const dropMeetupPin = useCallback(
    async (params: {
      label: string;
      note?: string | null;
      lng: number;
      lat: number;
      elev?: number;
    }): Promise<MeetupPinRow | null> => {
      const id = activeGroupIdRef.current;
      if (!id) return null;
      const pin = await createMeetupPin({
        groupId: id,
        label: params.label,
        note: params.note ?? null,
        lng: params.lng,
        lat: params.lat,
        elev: params.elev ?? 0,
      });
      await refreshGroupState(id);
      return pin;
    },
    [refreshGroupState],
  );

  const removeMeetupPin = useCallback(
    async (pinId: string): Promise<boolean> => {
      const id = activeGroupIdRef.current;
      const ok = await deleteMeetupPin(pinId);
      if (id) await refreshGroupState(id);
      return ok;
    },
    [refreshGroupState],
  );

  const searchRiders = useCallback(async (query: string): Promise<UserSearchHit[]> => {
    const trimmed = query.trim();
    if (!trimmed) return [];
    return searchUsers(trimmed);
  }, []);

  const addFriend = useCallback(async (targetUserId: string): Promise<void> => {
    await requestFriend(targetUserId);
    const updated = await listFriends();
    setFriends(updated);
  }, []);

  const respondToFriend = useCallback(
    async (friendshipId: string, accept: boolean): Promise<void> => {
      await respondFriend(friendshipId, accept);
      const updated = await listFriends();
      setFriends(updated);
    },
    [],
  );

  return {
    groups,
    activeGroupId,
    setActiveGroupId,
    groupState,
    friends,
    loading,
    error,
    sharingLocation,
    refreshAll,
    refreshGroupState,
    createSquad,
    joinSquad,
    sendTextMessage,
    sendPinMessage,
    sendRunMessage,
    sendVoiceMessage,
    toggleSharingLocation,
    publishLocation,
    dropMeetupPin,
    removeMeetupPin,
    searchRiders,
    addFriend,
    respondToFriend,
  };
}
