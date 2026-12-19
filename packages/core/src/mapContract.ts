import type {
  GroupMember,
  InterceptResult,
  LiftWaitEstimate,
  MeetupPin,
  MountainPoi,
  OpsStatus,
  ResortGraph,
  RouteResult,
  TrackPoint,
} from './types.js';

export interface AlpineMapStageProps {
  graph: ResortGraph;
  theme: 'light' | 'dark';
  basemapMode?: 'topo' | 'satellite' | 'night';
  is3D: boolean;
  showOnlineTerrain?: boolean;
  showSlopeAngle?: boolean;
  offlineMode?: boolean;
  mapPadding?: { top: number; right: number; bottom: number; left: number };
  members: GroupMember[];
  meetupPins: MeetupPin[];
  waitEstimates: Record<string, LiftWaitEstimate>;
  opsOverrides: Record<string, OpsStatus>;
  activeRoute: RouteResult | null;
  activeStepIndex: number;
  interceptResult: InterceptResult | null;
  replayTrack: TrackPoint[] | null;
  replayIndex: number;
  userPosition: { lng: number; lat: number; elevationM: number; bearingDeg: number } | null;
  focusTarget: { lng: number; lat: number; zoom?: number } | null;
  selectedPoiId?: string | null;
  selectedEdgeId?: string | null;
  selectedNodeId?: string | null;
  topHudOffsetPx?: number;
  unitSystem?: 'metric' | 'imperial';
  onSelectNode?: (nodeId: string) => void;
  onInspectNode?: (nodeId: string) => void;
  onSelectEdge?: (edgeId: string) => void;
  onSelectMember?: (memberId: string) => void;
  onSelectPoi?: (poi: MountainPoi) => void;
  onMapReady?: () => void;
}
