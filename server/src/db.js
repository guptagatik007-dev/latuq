import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '../data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'focus.db');
const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function createId() {
  return crypto.randomUUID();
}

export function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      goal_tag TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'done')),
      estimated_mins INTEGER NOT NULL DEFAULT 25,
      user_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS task_segments (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      title TEXT NOT NULL,
      duration_mins INTEGER NOT NULL DEFAULT 25,
      order_index INTEGER NOT NULL DEFAULT 0,
      is_done INTEGER NOT NULL DEFAULT 0 CHECK (is_done IN (0, 1)),
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS schedules (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      user_id TEXT,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS focus_sessions (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      segment_id TEXT,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      paused_secs INTEGER NOT NULL DEFAULT 0,
      paused_at TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed', 'aborted')),
      user_id TEXT,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
      FOREIGN KEY (segment_id) REFERENCES task_segments(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_segments_task_order ON task_segments(task_id, order_index);
    CREATE INDEX IF NOT EXISTS idx_schedules_date ON schedules(date, start_time);
    CREATE INDEX IF NOT EXISTS idx_sessions_started ON focus_sessions(started_at);
  `);

  // Safe migration if focus_sessions was created in Phase 1 without paused_at
  const sessionCols = db.prepare('PRAGMA table_info(focus_sessions)').all().map((c) => c.name);
  if (!sessionCols.includes('paused_at')) {
    db.exec('ALTER TABLE focus_sessions ADD COLUMN paused_at TEXT');
  }
}

export default db;
