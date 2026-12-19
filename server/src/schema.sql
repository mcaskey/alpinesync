PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS groups (
  code TEXT PRIMARY KEY,
  resort_id TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS group_members (
  id TEXT PRIMARY KEY,
  group_code TEXT NOT NULL REFERENCES groups(code) ON DELETE CASCADE,
  name TEXT NOT NULL,
  initials TEXT NOT NULL,
  color TEXT NOT NULL,
  resort_id TEXT NOT NULL,
  lng REAL NOT NULL,
  lat REAL NOT NULL,
  elevation_m REAL NOT NULL,
  nearest_node_id TEXT NOT NULL,
  run_or_lift_label TEXT NOT NULL,
  battery_pct INTEGER NOT NULL DEFAULT 100,
  sharing_active INTEGER NOT NULL DEFAULT 1,
  updated_at_ms INTEGER NOT NULL,
  heading_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS telemetry_packets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_code TEXT NOT NULL,
  member_id TEXT NOT NULL,
  lng REAL NOT NULL,
  lat REAL NOT NULL,
  elevation_m REAL NOT NULL,
  speed_kmh REAL NOT NULL,
  bearing_deg REAL NOT NULL,
  recorded_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_telemetry_group_time
  ON telemetry_packets(group_code, recorded_at_ms DESC);

CREATE TABLE IF NOT EXISTS meetup_pins (
  id TEXT PRIMARY KEY,
  group_code TEXT NOT NULL REFERENCES groups(code) ON DELETE CASCADE,
  resort_id TEXT NOT NULL,
  node_id TEXT NOT NULL,
  label TEXT NOT NULL,
  note TEXT,
  created_by TEXT NOT NULL,
  lng REAL NOT NULL,
  lat REAL NOT NULL,
  elevation_m REAL NOT NULL,
  created_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_meetup_group_time
  ON meetup_pins(group_code, created_at_ms DESC);

CREATE TABLE IF NOT EXISTS share_sessions (
  token TEXT PRIMARY KEY,
  group_code TEXT NOT NULL REFERENCES groups(code) ON DELETE CASCADE,
  resort_id TEXT NOT NULL,
  created_by TEXT NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  url_path TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS lift_ops_overrides (
  resort_id TEXT NOT NULL,
  edge_id TEXT NOT NULL,
  status TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (resort_id, edge_id)
);

CREATE TABLE IF NOT EXISTS lift_wait_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  resort_id TEXT NOT NULL,
  lift_id TEXT NOT NULL,
  dwell_sec INTEGER NOT NULL,
  recorded_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_wait_samples_resort_time
  ON lift_wait_samples(resort_id, recorded_at_ms DESC);

CREATE TABLE IF NOT EXISTS run_logs (
  id TEXT PRIMARY KEY,
  resort_id TEXT NOT NULL,
  started_at_ms INTEGER NOT NULL,
  ended_at_ms INTEGER NOT NULL,
  vertical_m REAL NOT NULL,
  distance_m REAL NOT NULL,
  top_speed_kmh REAL NOT NULL,
  runs_count INTEGER NOT NULL,
  lifts_count INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS run_track_points (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL REFERENCES run_logs(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  lng REAL NOT NULL,
  lat REAL NOT NULL,
  elevation_m REAL NOT NULL,
  speed_kmh REAL NOT NULL,
  bearing_deg REAL NOT NULL,
  state TEXT NOT NULL,
  timestamp_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_track_points_run_seq
  ON run_track_points(run_id, seq ASC);
