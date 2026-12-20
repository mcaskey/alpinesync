import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createAttraction,
  deleteAttraction,
  listAttractionComments,
  listAttractions,
  postAttractionComment,
  subscribeToAttractionComments,
  subscribeToAttractions,
  updateAttraction,
  type AttractionComment,
  type CreateAttractionInput,
  type MountainAttraction,
  type UpdateAttractionPatch,
} from '../lib/communityService';

export interface UseAttractionsOptions {
  enabled?: boolean;
  realtimeEnabled?: boolean;
  selectedAttractionId?: string | null;
  sessionToken?: string | null;
}

export function useAttractions(
  mountainArea: string,
  options: UseAttractionsOptions = {},
) {
  const enabled = options.enabled ?? false;
  const realtimeEnabled = options.realtimeEnabled ?? false;
  const selectedAttractionId = options.selectedAttractionId ?? null;
  const sessionToken = options.sessionToken ?? null;

  const [attractions, setAttractions] = useState<MountainAttraction[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comments, setComments] = useState<AttractionComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);

  const areaRef = useRef(mountainArea);
  areaRef.current = mountainArea;
  const selectedIdRef = useRef(selectedAttractionId);
  selectedIdRef.current = selectedAttractionId;

  const refreshAttractions = useCallback(async () => {
    const area = areaRef.current.trim();
    if (!area) {
      setAttractions([]);
      return;
    }
    setLoading(true);
    try {
      const rows = await listAttractions(area);
      if (areaRef.current.trim() === area) {
        setAttractions(rows);
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load mountain attractions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled || !mountainArea.trim()) {
      return;
    }
    void refreshAttractions();
  }, [enabled, mountainArea, sessionToken, refreshAttractions]);

  useEffect(() => {
    if (!enabled || !realtimeEnabled || !mountainArea.trim()) {
      return;
    }
    const unsubscribe = subscribeToAttractions(mountainArea.trim(), () => {
      void refreshAttractions();
    });
    return unsubscribe;
  }, [enabled, realtimeEnabled, mountainArea, refreshAttractions]);

  const selectedAttraction = selectedAttractionId
    ? attractions.find((a) => a.id === selectedAttractionId) ?? null
    : null;
  const selectedChatEnabled = selectedAttraction ? selectedAttraction.chat_enabled : true;

  const refreshComments = useCallback(async (targetId?: string | null) => {
    const id = targetId ?? selectedIdRef.current;
    if (!id) {
      setComments([]);
      return;
    }
    setCommentsLoading(true);
    try {
      const rows = await listAttractionComments(id);
      if (selectedIdRef.current === id) {
        setComments(rows);
      }
    } catch {
      if (selectedIdRef.current === id) {
        setComments([]);
      }
    } finally {
      setCommentsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedAttractionId || !selectedChatEnabled) {
      setComments([]);
      setCommentsLoading(false);
      return;
    }
    void refreshComments(selectedAttractionId);
    const unsubscribe = subscribeToAttractionComments(selectedAttractionId, (incoming) => {
      setComments((prev) => (prev.some((c) => c.id === incoming.id) ? prev : [...prev, incoming]));
      setAttractions((prev) =>
        prev.map((a) =>
          a.id === selectedAttractionId ? { ...a, comment_count: a.comment_count + 1 } : a,
        ),
      );
    });
    return unsubscribe;
  }, [selectedAttractionId, selectedChatEnabled, sessionToken, refreshComments]);

  const addAttraction = useCallback(
    async (input: Omit<CreateAttractionInput, 'mountainArea'> & { mountainArea?: string }) => {
      const created = await createAttraction({
        ...input,
        mountainArea: input.mountainArea ?? areaRef.current,
      });
      setAttractions((prev) => [created, ...prev.filter((a) => a.id !== created.id)]);
      return created;
    },
    [],
  );

  const editAttraction = useCallback(
    async (attractionId: string, patch: UpdateAttractionPatch) => {
      const updated = await updateAttraction(attractionId, patch);
      setAttractions((prev) => prev.map((a) => (a.id === attractionId ? updated : a)));
      return updated;
    },
    [],
  );

  const removeAttraction = useCallback(async (attractionId: string) => {
    await deleteAttraction(attractionId);
    setAttractions((prev) => prev.filter((a) => a.id !== attractionId));
  }, []);

  const toggleChatEnabled = useCallback(
    async (attractionId: string, nextEnabled: boolean) => {
      return editAttraction(attractionId, { chat_enabled: nextEnabled });
    },
    [editAttraction],
  );

  const postComment = useCallback(
    async (attractionId: string, body: string, conditionTag?: string | null) => {
      const created = await postAttractionComment(attractionId, body, conditionTag);
      setComments((prev) => (prev.some((c) => c.id === created.id) ? prev : [...prev, created]));
      setAttractions((prev) =>
        prev.map((a) =>
          a.id === attractionId ? { ...a, comment_count: a.comment_count + 1 } : a,
        ),
      );
      return created;
    },
    [],
  );

  return {
    attractions,
    loading,
    error,
    comments,
    commentsLoading,
    refreshAttractions,
    refreshComments,
    addAttraction,
    editAttraction,
    removeAttraction,
    toggleChatEnabled,
    postComment,
  };
}
