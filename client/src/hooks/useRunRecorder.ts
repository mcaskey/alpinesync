import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  classifyActivityState,
  estimateAdaptiveBattery,
  summarizeRunTrack,
  type ActivityState,
  type BatteryEstimate,
  type ResortGraph,
  type RunLog,
  type TrackPoint,
} from '@alpinesync/core';
import { fetchRuns, removeRunLog, saveRunLog } from '../lib/api';

function buildSampleTrack(graph: ResortGraph): TrackPoint[] {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const pistes = graph.edges.filter((e) => e.kind === 'piste').slice(0, 2);
  const lift = graph.edges.find((e) => e.kind === 'lift');
  const points: TrackPoint[] = [];
  const start = Date.now() - 1000 * 60 * 24;
  let ts = start;

  const appendEdgePoints = (
    coords: [number, number][],
    startElev: number,
    endElev: number,
    mode: 'riding_lift' | 'descending',
  ) => {
    const count = Math.max(1, coords.length);
    for (let i = 0; i < count; i++) {
      const [lng, lat] = coords[i];
      const t = count > 1 ? i / (count - 1) : 0;
      const elev = Math.round(startElev + (endElev - startElev) * t);
      const speedKmh =
        mode === 'riding_lift'
          ? 16 + (i % 4)
          : Math.round(36 + Math.sin(t * Math.PI) * 26 + ((i * 5) % 9));
      points.push({
        lng,
        lat,
        elevationM: elev,
        speedKmh,
        bearingDeg: 175 + ((i * 14) % 95),
        state: mode,
        timestampMs: ts,
      });
      ts += 15000;
    }
  };

  if (pistes[0]) {
    const fromElev = nodeMap.get(pistes[0].fromNodeId)?.elevationM ?? graph.summary.summitElevationM;
    const toElev = nodeMap.get(pistes[0].toNodeId)?.elevationM ?? graph.summary.baseElevationM;
    appendEdgePoints(pistes[0].coordinates, fromElev, toElev, 'descending');
  }

  if (lift) {
    const fromElev = nodeMap.get(lift.fromNodeId)?.elevationM ?? graph.summary.baseElevationM;
    const toElev = nodeMap.get(lift.toNodeId)?.elevationM ?? graph.summary.summitElevationM;
    appendEdgePoints(lift.coordinates, fromElev, toElev, 'riding_lift');
  }

  if (pistes[1]) {
    const fromElev = nodeMap.get(pistes[1].fromNodeId)?.elevationM ?? graph.summary.summitElevationM;
    const toElev = nodeMap.get(pistes[1].toNodeId)?.elevationM ?? graph.summary.baseElevationM;
    appendEdgePoints(pistes[1].coordinates, fromElev, toElev, 'descending');
  }

  if (points.length === 0) {
    points.push({
      lng: graph.summary.center[0],
      lat: graph.summary.center[1],
      elevationM: graph.summary.summitElevationM,
      speedKmh: 42,
      bearingDeg: 190,
      state: 'descending',
      timestampMs: start,
    });
  }
  return points;
}

function buildSeededRunLog(graph: ResortGraph): RunLog {
  const track = buildSampleTrack(graph);
  const summary = summarizeRunTrack(track);
  return {
    id: `seed-${graph.summary.id}`,
    resortId: graph.summary.id,
    startedAtMs: track[0]?.timestampMs ?? Date.now() - 1_440_000,
    endedAtMs: track[track.length - 1]?.timestampMs ?? Date.now() - 120_000,
    verticalM: Math.max(420, summary.verticalM),
    distanceM: Math.max(3200, summary.distanceM),
    topSpeedKmh: Math.max(54, summary.topSpeedKmh),
    runsCount: Math.max(2, summary.runsCount),
    liftsCount: Math.max(1, summary.liftsCount),
    track,
  };
}

export function useRunRecorder(graph: ResortGraph | null, offlineMode: boolean) {
  const [isRecording, setIsRecording] = useState(false);
  const [liveTrack, setLiveTrack] = useState<TrackPoint[]>([]);
  const [savedRuns, setSavedRuns] = useState<RunLog[]>(() =>
    graph ? [buildSeededRunLog(graph)] : [],
  );
  const [activityState, setActivityState] = useState<ActivityState>('stationary');

  const [replayRun, setReplayRun] = useState<RunLog | null>(null);
  const [replayIndex, setReplayIndex] = useState(0);
  const [isReplaying, setIsReplaying] = useState(false);

  const stepCounterRef = useRef(0);

  useEffect(() => {
    if (offlineMode) return;
    fetchRuns().then((runs) => {
      if (runs.length > 0) {
        setSavedRuns(runs);
      } else if (graph) {
        setSavedRuns((prev) => (prev.length > 0 ? prev : [buildSeededRunLog(graph)]));
      }
    });
  }, [offlineMode, graph]);

  useEffect(() => {
    if (!isRecording || !graph) return;
    const sampleSource = buildSampleTrack(graph);

    const timer = window.setInterval(() => {
      const idx = stepCounterRef.current % sampleSource.length;
      stepCounterRef.current += 1;
      const pt = sampleSource[idx];
      const nextState = classifyActivityState(pt.speedKmh, pt.state === 'riding_lift' ? 18 : -28, false);
      setActivityState(nextState);
      setLiveTrack((prev) => [
        ...prev,
        {
          ...pt,
          state: nextState,
          timestampMs: Date.now(),
        },
      ]);
    }, 1500);

    return () => window.clearInterval(timer);
  }, [isRecording, graph]);

  useEffect(() => {
    if (!isReplaying || !replayRun) return;
    const timer = window.setInterval(() => {
      setReplayIndex((prev) => {
        if (prev + 1 >= replayRun.track.length) {
          setIsReplaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 550);
    return () => window.clearInterval(timer);
  }, [isReplaying, replayRun]);

  const startRecording = useCallback(() => {
    stepCounterRef.current = 0;
    setLiveTrack([]);
    setActivityState('descending');
    setIsRecording(true);
  }, []);

  const stopAndSave = useCallback(async () => {
    setIsRecording(false);
    setActivityState('stationary');
    if (!graph) return;
    const trackToSave = liveTrack.length > 3 ? liveTrack : buildSampleTrack(graph);
    const summary = summarizeRunTrack(trackToSave);
    const run: RunLog = {
      id: `run-${Date.now()}`,
      resortId: graph.summary.id,
      startedAtMs: trackToSave[0]?.timestampMs ?? Date.now() - 600000,
      endedAtMs: trackToSave[trackToSave.length - 1]?.timestampMs ?? Date.now(),
      verticalM: Math.max(180, summary.verticalM),
      distanceM: Math.max(1200, summary.distanceM),
      topSpeedKmh: Math.max(38, summary.topSpeedKmh),
      runsCount: Math.max(1, summary.runsCount),
      liftsCount: Math.max(1, summary.liftsCount),
      track: trackToSave,
    };
    setSavedRuns((prev) => [run, ...prev]);
    setReplayRun(run);
    setReplayIndex(0);
    if (!offlineMode && navigator.onLine) {
      try {
        await saveRunLog(run);
      } catch {
        // Keep local copy
      }
    }
  }, [graph, liveTrack, offlineMode]);

  const deleteRun = useCallback(
    async (id: string) => {
      setSavedRuns((prev) => prev.filter((r) => r.id !== id));
      if (replayRun?.id === id) {
        setReplayRun(null);
        setReplayIndex(0);
        setIsReplaying(false);
      }
      if (!offlineMode && navigator.onLine && !id.startsWith('seed-')) {
        try {
          await removeRunLog(id);
        } catch {
          // Ignore network error
        }
      }
    },
    [offlineMode, replayRun],
  );

  const batteryEstimate = useMemo<BatteryEstimate>(() => {
    return estimateAdaptiveBattery(activityState);
  }, [activityState]);

  const liveSummary = useMemo(() => {
    return summarizeRunTrack(liveTrack);
  }, [liveTrack]);

  return {
    isRecording,
    liveTrack,
    liveSummary,
    savedRuns,
    activityState,
    batteryEstimate,
    replayRun,
    replayIndex,
    isReplaying,
    startRecording,
    stopAndSave,
    deleteRun,
    setReplayRun,
    setReplayIndex,
    setIsReplaying,
  };
}
