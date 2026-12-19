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
  const pistes = graph.edges.filter((e) => e.kind === 'piste').slice(0, 2);
  const points: TrackPoint[] = [];
  const start = Date.now() - 1000 * 60 * 18;
  let ts = start;
  let elev = graph.summary.summitElevationM;
  for (const piste of pistes) {
    for (let i = 0; i < piste.coordinates.length; i++) {
      const [lng, lat] = piste.coordinates[i];
      elev = Math.max(graph.summary.baseElevationM, elev - 45);
      points.push({
        lng,
        lat,
        elevationM: Math.round(elev),
        speedKmh: 38 + ((i * 7) % 24),
        bearingDeg: 180 + ((i * 15) % 90),
        state: 'descending',
        timestampMs: ts,
      });
      ts += 15000;
    }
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

export function useRunRecorder(graph: ResortGraph | null, offlineMode: boolean) {
  const [isRecording, setIsRecording] = useState(false);
  const [liveTrack, setLiveTrack] = useState<TrackPoint[]>([]);
  const [savedRuns, setSavedRuns] = useState<RunLog[]>([]);
  const [activityState, setActivityState] = useState<ActivityState>('stationary');

  const [replayRun, setReplayRun] = useState<RunLog | null>(null);
  const [replayIndex, setReplayIndex] = useState(0);
  const [isReplaying, setIsReplaying] = useState(false);

  const stepCounterRef = useRef(0);

  useEffect(() => {
    if (offlineMode) return;
    fetchRuns().then((runs) => {
      if (runs.length > 0) setSavedRuns(runs);
    });
  }, [offlineMode]);

  useEffect(() => {
    if (!isRecording || !graph) return;
    const sampleSource = buildSampleTrack(graph);

    const timer = window.setInterval(() => {
      const idx = stepCounterRef.current % sampleSource.length;
      stepCounterRef.current += 1;
      const pt = sampleSource[idx];
      const nextState = classifyActivityState(pt.speedKmh, -28, false);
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
    }, 600);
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
    const trackToSave = liveTrack.length > 1 ? liveTrack : buildSampleTrack(graph);
    const summary = summarizeRunTrack(trackToSave);
    const run: RunLog = {
      id: `run-${Date.now()}`,
      resortId: graph.summary.id,
      startedAtMs: trackToSave[0]?.timestampMs ?? Date.now() - 600000,
      endedAtMs: trackToSave[trackToSave.length - 1]?.timestampMs ?? Date.now(),
      verticalM: summary.verticalM,
      distanceM: summary.distanceM,
      topSpeedKmh: summary.topSpeedKmh,
      runsCount: Math.max(1, summary.runsCount),
      liftsCount: summary.liftsCount,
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
      if (!offlineMode && navigator.onLine) {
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
