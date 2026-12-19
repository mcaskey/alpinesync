import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..', '..', '..');
const dbPath =
  process.env.ALPINESYNC_DB_PATH ??
  path.resolve(repoRoot, 'data', 'alpinesync.db');
const schemaPath = path.resolve(scriptDir, '..', 'schema.sql');
const backupsDir = path.resolve(repoRoot, '.backups', 'db');
const schemasDir = path.resolve(backupsDir, 'schemas');

fs.mkdirSync(path.dirname(dbPath), { recursive: true });
fs.mkdirSync(schemasDir, { recursive: true });

const db = new DatabaseSync(dbPath);
if (fs.existsSync(schemaPath)) {
  db.exec(fs.readFileSync(schemaPath, 'utf8'));
}

const ddlRows = db
  .prepare(
    `SELECT sql FROM sqlite_master
     WHERE sql IS NOT NULL AND type IN ('table', 'index', 'trigger', 'view')
     ORDER BY CASE type WHEN 'table' THEN 0 ELSE 1 END, name ASC`,
  )
  .all() as Array<{ sql: string }>;

const ddlOutput = ddlRows.map((r) => `${r.sql.trim()};`).join('\n\n') + '\n';
const ddlFile = path.join(schemasDir, 'alpinesync.sql');
fs.writeFileSync(ddlFile, ddlOutput, 'utf8');

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupFile = path.join(backupsDir, `alpinesync-${stamp}.db`);
const escapedBackupFile = backupFile.replace(/'/g, "''");
db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
db.exec(`VACUUM INTO '${escapedBackupFile}'`);

const tables = [
  'groups',
  'group_members',
  'telemetry_packets',
  'meetup_pins',
  'share_sessions',
  'lift_ops_overrides',
  'lift_wait_samples',
  'run_logs',
  'run_track_points',
];

const counts: Record<string, number> = {};
for (const table of tables) {
  const row = db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as {
    count: number;
  };
  counts[table] = row.count;
}

db.close();

console.log(
  JSON.stringify(
    {
      status: 'ok',
      dbPath,
      ddlFile,
      backupFile,
      counts,
    },
    null,
    2,
  ),
);
