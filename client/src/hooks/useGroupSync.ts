import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createDemoMembersForResort,
  evaluateLastLiftGuardrails,
  type GroupMember,
  type LastLiftAlert,
  type LiftWaitEstimate,
  type MeetupPin,
  type OpsStatus,
  type ResortGraph,
  type WsServerEvent,
} from '@alpinesync/core';
import { pollGroupSnapshot } from '../lib/api';

export function useGroupSync(
  groupCode: string,
  resortId: string,
  graph: ResortGraph | null,
  offlineMode: boolean,
  currentNodeId: string,
) {
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [meetupPins, setMeetupPins] = useState<MeetupPin[]>([]);
  const [waitEstimatesList, setWaitEstimatesList] = useState<LiftWaitEstimate[]>([]);
  const [opsOverrides, setOpsOverrides] = useState<Record<string, OpsStatus>>({});
  const [serverAlerts, setServerAlerts] = useState<LastLiftAlert[]>([]);
  const [wsConnected, setWsConnected] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);

  const applyPoll = useCallback(async () => {
    if (offlineMode || !navigator.onLine) return;
    try {
      const snap = await pollGroupSnapshot(groupCode, resortId);
      setMembers(snap.members);
      setMeetupPins(snap.meetupPins);
      setWaitEstimatesList(snap.waitEstimates);
      setOpsOverrides(snap.opsOverrides);
      setServerAlerts(snap.lastLiftAlerts ?? []);
    } catch {
      // Keep existing state or demo fallback
    }
  }, [groupCode, resortId, offlineMode]);

  useEffect(() => {
    if (offlineMode || !navigator.onLine) {
      setWsConnected(false);
      setMembers((prev) => (prev.length > 0 ? prev : createDemoMembersForResort(resortId)));
      return;
    }

    let cancelled = false;
    applyPoll();

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    let reconnectTimer: number | null = null;
    const connect = () => {
      if (cancelled) return;
      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (cancelled) {
            ws.close();
            return;
          }
          setWsConnected(true);
          ws.send(JSON.stringify({ type: 'subscribe', groupCode, resortId }));
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data) as WsServerEvent;
            if (msg.type === 'group_snapshot') {
              setMembers(msg.members);
              setMeetupPins(msg.meetupPins);
              setWaitEstimatesList(msg.waitEstimates);
              setOpsOverrides(msg.opsOverrides);
              setServerAlerts(msg.lastLiftAlerts ?? []);
            } else if (msg.type === 'member_update') {
              setMembers((prev) => {
                const idx = prev.findIndex((m) => m.id === msg.member.id);
                if (idx === -1) return [...prev, msg.member];
                const next = [...prev];
                next[idx] = msg.member;
                return next;
              });
            } else if (msg.type === 'meetup_pin') {
              setMeetupPins((prev) => {
                const idx = prev.findIndex((p) => p.id === msg.pin.id);
                if (idx === -1) return [msg.pin, ...prev];
                const next = [...prev];
                next[idx] = msg.pin;
                return next;
              });
            } else if (msg.type === 'ops_update') {
              if (msg.resortId === resortId) {
                setOpsOverrides((prev) => ({ ...prev, [msg.edgeId]: msg.status }));
              }
            } else if (msg.type === 'wait_update') {
              setWaitEstimatesList((prev) => {
                const idx = prev.findIndex((w) => w.liftId === msg.estimate.liftId);
                if (idx === -1) return [...prev, msg.estimate];
                const next = [...prev];
                next[idx] = msg.estimate;
                return next;
              });
            }
          } catch {
            // Ignore malformed message
          }
        };

        ws.onclose = () => {
          setWsConnected(false);
          if (!cancelled) {
            reconnectTimer = window.setTimeout(connect, 4000);
          }
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch {
        setWsConnected(false);
      }
    };

    connect();

    const pollInterval = window.setInterval(() => {
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        applyPoll();
      }
    }, 10000);

    return () => {
      cancelled = true;
      window.clearInterval(pollInterval);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [groupCode, resortId, offlineMode, applyPoll]);

  const waitEstimates = useMemo<Record<string, LiftWaitEstimate>>(() => {
    const map: Record<string, LiftWaitEstimate> = {};
    for (const item of waitEstimatesList) {
      map[item.liftId] = item;
    }
    return map;
  }, [waitEstimatesList]);

  const waitMinutesByLift = useMemo<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    for (const item of waitEstimatesList) {
      map[item.liftId] = item.waitMinutes;
    }
    return map;
  }, [waitEstimatesList]);

  const lastLiftAlerts = useMemo<LastLiftAlert[]>(() => {
    if (!graph) return serverAlerts;
    try {
      // Evaluate around late afternoon cross-border window if on a cross-border resort, or current time
      const now = new Date();
      const minutesOfDay = now.getHours() * 60 + now.getMinutes();
      const localAlerts = evaluateLastLiftGuardrails(
        graph,
        currentNodeId,
        minutesOfDay,
        waitMinutesByLift,
        opsOverrides,
      );
      return localAlerts.length > 0 ? localAlerts : serverAlerts;
    } catch {
      return serverAlerts;
    }
  }, [graph, currentNodeId, waitMinutesByLift, opsOverrides, serverAlerts]);

  return {
    members,
    meetupPins,
    waitEstimates,
    waitMinutesByLift,
    opsOverrides,
    lastLiftAlerts,
    wsConnected,
    refresh: applyPoll,
    setOpsOverrides,
    setMeetupPins,
  };
}
