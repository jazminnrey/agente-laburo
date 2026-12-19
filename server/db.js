import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { config } from './config.js';
import { DEFAULT_SETTINGS } from './defaults.js';

// Base SQLite incorporada en Node (no necesita compilar nada).
export const db = new DatabaseSync(path.join(config.dataDir, 'laburo.db'));
db.exec('PRAGMA journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  title TEXT NOT NULL,
  company TEXT,
  location TEXT,
  remote INTEGER DEFAULT 0,
  url TEXT,
  description TEXT,
  published_at TEXT,
  fetched_at TEXT NOT NULL,
  dedupe_key TEXT,
  status TEXT NOT NULL DEFAULT 'nuevo',
  score INTEGER,
  analysis TEXT,
  scored_at TEXT,
  cv_file TEXT,
  notes TEXT
);
CREATE INDEX IF NOT EXISTS jobs_dedupe ON jobs(dedupe_key);
CREATE INDEX IF NOT EXISTS jobs_score ON jobs(score);

CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  website TEXT,
  maps_url TEXT,
  rating REAL,
  reviews INTEGER,
  search_query TEXT,
  created_at TEXT NOT NULL,
  audit TEXT,
  opportunity INTEGER,
  audited_at TEXT,
  proposal TEXT,
  status TEXT NOT NULL DEFAULT 'nuevo',
  notes TEXT
);

CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  summary TEXT
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`);

export const now = () => new Date().toISOString();

export function getSettings() {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('main');
  const saved = row ? JSON.parse(row.value) : {};
  return { ...DEFAULT_SETTINGS, ...saved };
}

export function saveSettings(settings) {
  const merged = { ...getSettings(), ...settings };
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run('main', JSON.stringify(merged));
  return merged;
}

export function startRun(kind) {
  return db.prepare('INSERT INTO runs (kind, started_at) VALUES (?, ?)').run(kind, now()).lastInsertRowid;
}

export function finishRun(id, summary) {
  db.prepare('UPDATE runs SET finished_at = ?, summary = ? WHERE id = ?').run(now(), JSON.stringify(summary), id);
}

export const parseJSON = (s, fallback = null) => {
  if (!s) return fallback;
  try { return JSON.parse(s); } catch { return fallback; }
};
