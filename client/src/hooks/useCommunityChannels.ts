import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createChannel,
  listChannelMessages,
  listChannels,
  sendChannelMessage,
  subscribeToChannelMessages,
  type ChannelMessage,
  type MountainChannel,
} from '../lib/communityService';

export interface UseCommunityChannelsOptions {
  enabled?: boolean;
  sessionToken?: string | null;
}

export function useCommunityChannels(
  mountainArea: string,
  options: UseCommunityChannelsOptions = {},
) {
  const enabled = options.enabled ?? false;
  const sessionToken = options.sessionToken ?? null;

  const [channels, setChannels] = useState<MountainChannel[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChannelMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const areaRef = useRef(mountainArea);
  areaRef.current = mountainArea;
  const activeIdRef = useRef(activeChannelId);
  activeIdRef.current = activeChannelId;

  const refreshChannels = useCallback(async () => {
    const area = areaRef.current.trim();
    if (!area) {
      setChannels([]);
      setActiveChannelId(null);
      return;
    }
    setLoading(true);
    try {
      const rows = await listChannels(area);
      if (areaRef.current.trim() !== area) return;
      setChannels(rows);
      setError(null);
      const currentId = activeIdRef.current;
      if (!currentId || !rows.some((c) => c.id === currentId)) {
        const general = rows.find((c) => c.slug === 'general' && c.kind === 'public');
        setActiveChannelId(general?.id ?? rows[0]?.id ?? null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load mountain channels.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled || !mountainArea.trim()) {
      return;
    }
    void refreshChannels();
  }, [enabled, mountainArea, sessionToken, refreshChannels]);

  useEffect(() => {
    if (!enabled || !activeChannelId) {
      if (!activeChannelId) setMessages([]);
      return;
    }

    let cancelled = false;
    setMessagesLoading(true);
    void listChannelMessages(activeChannelId)
      .then((rows) => {
        if (!cancelled && activeIdRef.current === activeChannelId) {
          setMessages(rows);
        }
      })
      .catch(() => {
        if (!cancelled && activeIdRef.current === activeChannelId) {
          setMessages([]);
        }
      })
      .finally(() => {
        if (!cancelled) setMessagesLoading(false);
      });

    const unsubscribe = subscribeToChannelMessages(activeChannelId, (incoming) => {
      setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
      setChannels((prev) =>
        prev.map((c) =>
          c.id === activeChannelId ? { ...c, message_count: c.message_count + 1 } : c,
        ),
      );
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [enabled, activeChannelId, sessionToken]);

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === activeChannelId) ?? null,
    [channels, activeChannelId],
  );

  const addChannel = useCallback(
    async (params: {
      name: string;
      topic?: string;
      kind: 'public' | 'group';
      groupId?: string | null;
    }) => {
      const created = await createChannel({
        mountainArea: areaRef.current,
        name: params.name,
        topic: params.topic,
        kind: params.kind,
        groupId: params.groupId,
      });
      setChannels((prev) => [...prev.filter((c) => c.id !== created.id), created]);
      setActiveChannelId(created.id);
      return created;
    },
    [],
  );

  const sendMessage = useCallback(
    async (channelId: string, body: string, payload: Record<string, unknown> = {}) => {
      const created = await sendChannelMessage(channelId, body, payload);
      setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
      setChannels((prev) =>
        prev.map((c) => (c.id === channelId ? { ...c, message_count: c.message_count + 1 } : c)),
      );
      return created;
    },
    [],
  );

  return {
    channels,
    activeChannelId,
    setActiveChannelId,
    activeChannel,
    messages,
    loading,
    messagesLoading,
    error,
    refreshChannels,
    addChannel,
    sendMessage,
  };
}
