import { createClient } from '@libsql/client';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '../data');
const tursoUrl = process.env.TURSO_DATABASE_URL?.trim();
const tursoAuthToken = process.env.TURSO_AUTH_TOKEN?.trim();

let dbUrl = tursoUrl;
if (!dbUrl) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  dbUrl = `file:${path.join(DATA_DIR, 'latuq.db')}`;
}

export const isTurso = Boolean(tursoUrl);
export const db = createClient(
  tursoUrl
    ? { url: dbUrl, authToken: tursoAuthToken || undefined }
    : { url: dbUrl }
);

export const PASTEL_PALETTE = ['#F4B6B0', '#F6D6A0', '#BFD8B8', '#B5CDE6', '#CFC1E6'];

export function createId() {
  return crypto.randomUUID();
}

export async function queryAll(sql, args = []) {
  const result = await db.execute({ sql, args });
  return result.rows;
}

export async function queryGet(sql, args = []) {
  const result = await db.execute({ sql, args });
  return result.rows[0] ?? null;
}

export async function execute(sql, args = []) {
  return db.execute({ sql, args });
}

export async function runInTransaction(fn) {
  const tx = await db.transaction('write');
  try {
    const result = await fn(tx);
    await tx.commit();
    return result;
  } catch (err) {
    await tx.rollback();
    throw err;
  }
}

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

async function ensureColumns(tableName, columns) {
  const info = await queryAll(`PRAGMA table_info(${tableName})`);
  const existing = new Set(info.map((col) => col.name));
  for (const [colName, colDef] of columns) {
    if (!existing.has(colName)) {
      await db.execute(`ALTER TABLE ${tableName} ADD COLUMN ${colName} ${colDef}`);
    }
  }
}

export async function initDb() {
  await db.execute('PRAGMA foreign_keys = ON');

  await db.executeMultiple(`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      goal_tag TEXT DEFAULT '',
      color TEXT NOT NULL DEFAULT '#B5CDE6',
      status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'done')),
      estimated_mins INTEGER NOT NULL DEFAULT 25,
      user_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS task_segments (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      title TEXT NOT NULL,
      estimated_mins INTEGER NOT NULL DEFAULT 25,
      actual_mins INTEGER NOT NULL DEFAULT 0,
      target_date TEXT,
      order_index INTEGER NOT NULL DEFAULT 0,
      is_done INTEGER NOT NULL DEFAULT 0 CHECK (is_done IN (0, 1)),
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS schedules (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      segment_id TEXT,
      date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      planned_mins INTEGER NOT NULL DEFAULT 25,
      logged_mins INTEGER NOT NULL DEFAULT 0,
      gcal_event_id TEXT,
      gcal_calendar_id TEXT,
      user_id TEXT,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
      FOREIGN KEY (segment_id) REFERENCES task_segments(id) ON DELETE SET NULL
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

    CREATE TABLE IF NOT EXISTS oauth_tokens (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL DEFAULT 'google',
      access_token TEXT,
      refresh_token TEXT,
      expiry_date INTEGER,
      target_calendar_id TEXT,
      user_id TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_segments_task_order ON task_segments(task_id, order_index);
    CREATE INDEX IF NOT EXISTS idx_schedules_date ON schedules(date, start_time);
    CREATE INDEX IF NOT EXISTS idx_sessions_started ON focus_sessions(started_at);
    CREATE INDEX IF NOT EXISTS idx_oauth_provider_user ON oauth_tokens(provider, user_id);
  `);

  await ensureColumns('tasks', [
    ['color', "TEXT NOT NULL DEFAULT '#B5CDE6'"],
  ]);

  await ensureColumns('task_segments', [
    ['estimated_mins', 'INTEGER NOT NULL DEFAULT 25'],
    ['actual_mins', 'INTEGER NOT NULL DEFAULT 0'],
    ['target_date', 'TEXT'],
  ]);

  await ensureColumns('schedules', [
    ['segment_id', 'TEXT'],
    ['planned_mins', 'INTEGER NOT NULL DEFAULT 25'],
    ['logged_mins', 'INTEGER NOT NULL DEFAULT 0'],
    ['gcal_event_id', 'TEXT'],
    ['gcal_calendar_id', 'TEXT'],
  ]);

  await ensureColumns('focus_sessions', [
    ['paused_at', 'TEXT'],
  ]);
}

export default db;
