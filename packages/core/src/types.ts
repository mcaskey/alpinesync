export type PisteDifficulty = 'green' | 'blue' | 'red' | 'black' | 'double_black' | 'yellow';

export type LiftType = 'gondola' | 'funicular' | 'cog_rail' | 'cable_car' | 'chairlift' | 't_bar' | 'magic_carpet';

export type OpsStatus = 'open' | 'wind_hold' | 'closed' | 'grooming';

export type DietaryTag = 'vegan' | 'vegetarian' | 'gluten_free' | 'walk_in_friendly';

export type WaitBadge = '<5m' | '10m' | '20m+';

export interface GeoPoint {
  lng: number;
  lat: number;
  elevationM: number;
}

export interface ResortSummary {
  id: string;
  name: string;
  region: string;
  country: string;
  continent: 'NA' | 'EU';
  center: [number, number];
  bounds: [number, number, number, number];
  baseElevationM: number;
  summitElevationM: number;
  patrolPhone: string;
  airRescuePhone?: string;
  timezone: string;
  isCrossBorder?: boolean;
  crossBorderLabel?: string;
  liftCount: number;
  pisteCount: number;
  packSizeKb: number;
}

export interface MountainNode {
  id: string;
  name: string;
  kind: 'lift_base' | 'lift_top' | 'junction' | 'hut' | 'village' | 'summit';
  sector: string;
  lng: number;
  lat: number;
  elevationM: number;
  isCrossBorder?: boolean;
}

export interface MountainEdge {
  id: string;
  kind: 'lift' | 'piste';
  name: string;
  number?: string;
  fromNodeId: string;
  toNodeId: string;
  sector: string;
  difficulty?: PisteDifficulty;
  liftType?: LiftType;
  status: OpsStatus;
  lengthM: number;
  durationSec: number;
  baseWaitMin?: number;
  closesAt?: string; // HH:MM 24h local
  isCrossBorderReturn?: boolean;
  crossBorderPair?: string;
  coordinates: [number, number][];
}

export interface LiftWaitSample {
  liftId: string;
  dwellSec: number;
  recordedAtMs: number;
}

export interface LiftWaitEstimate {
  liftId: string;
  liftName: string;
  waitMinutes: number;
  badge: WaitBadge;
  sampleCount: number;
  updatedAtMs: number;
}

export interface MountainPoi {
  id: string;
  name: string;
  kind: 'restaurant' | 'restroom' | 'patrol' | 'viewpoint';
  sector: string;
  nodeId: string;
  lng: number;
  lat: number;
  elevationM: number;
  hours: string;
  isOpenNow: boolean;
  phone?: string;
  dietaryTags: DietaryTag[];
  summary: string;
  pedestrianAccessible?: boolean;
  specialtyDish?: string;
}

export interface WebcamFeed {
  id: string;
  name: string;
  sector: string;
  elevationM: number;
  visibility: 'Clear' | 'Partly Cloudy' | 'Low Visibility' | 'Snowing';
  windKmh: number;
  tempC: number;
  updatedAt: string;
  skyHue: string;
}

export interface WeatherSector {
  sector: string;
  summitTempC: number;
  baseTempC: number;
  windKmh: number;
  windDirection: string;
  visibilityKm: number;
  snowDepthCm: number;
  newSnow24hCm: number;
  avalancheLevel: number;
}

export interface ResortGraph {
  summary: ResortSummary;
  nodes: MountainNode[];
  edges: MountainEdge[];
  pois: MountainPoi[];
  webcams: WebcamFeed[];
  weather: WeatherSector[];
  peaks: Array<{ name: string; lng: number; lat: number; elevationM: number }>;
}

export interface RoutePreferences {
  avoidBlack: boolean;
  avoidDoubleBlack: boolean;
  avoidDragLifts: boolean;
  pisteOnly: boolean;
  maxDifficulty?: PisteDifficulty;
}

export interface RouteRequest {
  resortId: string;
  fromNodeId: string;
  toNodeId: string;
  preferences: RoutePreferences;
  waitEstimates?: Record<string, number>;
  opsOverrides?: Record<string, OpsStatus>;
}

export interface RouteStep {
  edgeId: string;
  kind: 'lift' | 'piste';
  name: string;
  number?: string;
  fromNodeId: string;
  fromName: string;
  toNodeId: string;
  toName: string;
  instruction: string;
  difficulty?: PisteDifficulty;
  liftType?: LiftType;
  distanceM: number;
  durationSec: number;
  waitMin: number;
  elevationDeltaM: number;
  coordinates: [number, number][];
  pisteMarkerRange?: string;
  nextHint?: string;
}

export interface RouteResult {
  found: boolean;
  reason?: string;
  totalDurationSec: number;
  totalWaitMin: number;
  totalDistanceM: number;
  verticalDropM: number;
  steps: RouteStep[];
  reroutedAroundClosed?: string[];
}

export interface InterceptRequest {
  resortId: string;
  selfNodeId: string;
  friendId: string;
  friendNodeId: string;
  friendTargetNodeId?: string;
  friendEtaSec?: number;
  preferences: RoutePreferences;
  waitEstimates?: Record<string, number>;
  opsOverrides?: Record<string, OpsStatus>;
}

export interface InterceptResult {
  found: boolean;
  reason?: string;
  rendezvousNodeId: string;
  rendezvousName: string;
  selfEtaMin: number;
  friendEtaMin: number;
  waitBufferMin: number;
  route: RouteResult;
}

export interface LastLiftAlert {
  id: string;
  liftId: string;
  liftName: string;
  fromSector: string;
  toSector: string;
  closesAt: string;
  minutesRemaining: number;
  estimatedReturnMin: number;
  severity: 'info' | 'warning' | 'urgent';
  message: string;
  returnNodeId: string;
}

export interface HeadingIntent {
  state: 'riding_lift' | 'descending' | 'at_hut' | 'lift_queue' | 'stationary';
  edgeId?: string;
  edgeName: string;
  targetNodeId?: string;
  targetName: string;
  etaMin: number;
  bearingDeg: number;
  speedKmh: number;
  summary: string;
}

export interface GroupMember {
  id: string;
  name: string;
  initials: string;
  color: string;
  resortId: string;
  lng: number;
  lat: number;
  elevationM: number;
  nearestNodeId: string;
  runOrLiftLabel: string;
  batteryPct: number;
  sharingActive: boolean;
  updatedAtMs: number;
  heading: HeadingIntent;
}

export interface MeetupPin {
  id: string;
  groupCode: string;
  resortId: string;
  nodeId: string;
  label: string;
  note?: string;
  createdBy: string;
  lng: number;
  lat: number;
  elevationM: number;
  createdAtMs: number;
}

export interface ShareSession {
  token: string;
  groupCode: string;
  resortId: string;
  createdBy: string;
  expiresAtMs: number;
  urlPath: string;
}

export type ActivityState = 'stationary' | 'indoor' | 'lift_queue' | 'riding_lift' | 'descending';

export interface TrackPoint {
  lng: number;
  lat: number;
  elevationM: number;
  speedKmh: number;
  bearingDeg: number;
  state: ActivityState;
  timestampMs: number;
}

export interface BatteryEstimate {
  sixHourDrainPct: number;
  currentPollingSec: number;
  state: ActivityState;
  withinBudget: boolean;
}

export interface RunLog {
  id: string;
  resortId: string;
  startedAtMs: number;
  endedAtMs: number;
  verticalM: number;
  distanceM: number;
  topSpeedKmh: number;
  runsCount: number;
  liftsCount: number;
  track: TrackPoint[];
}

export interface SeasonStats {
  totalVerticalM: number;
  totalDistanceM: number;
  topSpeedKmh: number;
  totalRuns: number;
  totalLifts: number;
  daysCount: number;
  resortsCount: number;
}

export interface OfflinePackManifest {
  resortId: string;
  resortName: string;
  version: string;
  downloadedAtMs: number;
  sizeBytes: number;
  graph: ResortGraph;
}

export interface SosPayload {
  resortId: string;
  resortName: string;
  patrolPhone: string;
  airRescuePhone?: string;
  emergencyLabel?: string;
  countryCode?: string;
  lat: number;
  lng: number;
  elevationM: number;
  nearestPisteMarker: string;
  nearestNodeName: string;
  formattedCoords: string;
  dmsCoords?: string;
}

export type WsServerEvent =
  | { type: 'group_snapshot'; groupCode: string; members: GroupMember[]; meetupPins: MeetupPin[]; waitEstimates: LiftWaitEstimate[]; opsOverrides: Record<string, OpsStatus>; lastLiftAlerts: LastLiftAlert[] }
  | { type: 'member_update'; member: GroupMember }
  | { type: 'meetup_pin'; pin: MeetupPin }
  | { type: 'ops_update'; resortId: string; edgeId: string; status: OpsStatus }
  | { type: 'wait_update'; estimate: LiftWaitEstimate };

export type WsClientEvent =
  | { type: 'subscribe'; groupCode: string; resortId: string }
  | { type: 'telemetry'; groupCode: string; memberId: string; lng: number; lat: number; elevationM: number; speedKmh: number; bearingDeg: number };
