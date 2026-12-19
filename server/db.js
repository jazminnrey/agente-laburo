import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { config } from './config.js';
import { DEFAULT_SETTINGS } from './defaults.js';

// Dos formas de guardar los datos, con la misma interfaz (todo con await):
// - En tu compu: un archivo SQLite en data/laburo.db (SQLite incorporado en Node).
// - En internet (Render): una base Turso, que es SQLite en la nube y no se borra cuando la app se duerme.
export const usingTurso = Boolean(process.env.TURSO_DATABASE_URL);

const clean = (args) => args.map((a) => {
  if (a === undefined) return null;
  if (a && typeof a === 'object' && !(a instanceof Uint8Array) && !Buffer.isBuffer(a)) {
    return Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v === undefined ? null : v]));
  }
  return a;
});

function localBackend() {
  const sqlite = new DatabaseSync(path.join(config.dataDir, 'laburo.db'));
  sqlite.exec('PRAGMA journal_mode = WAL');
  const cache = new Map();
  const stmt = (sql) => { if (!cache.has(sql)) cache.set(sql, sqlite.prepare(sql)); return cache.get(sql); };
  return {
    all: async (sql, ...a) => stmt(sql).all(...clean(a)),
    get: async (sql, ...a) => stmt(sql).get(...clean(a)),
    run: async (sql, ...a) => {
      const r = stmt(sql).run(...clean(a));
      return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
    },
    exec: async (sql) => sqlite.exec(sql),
  };
}

async function tursoBackend() {
  // Para Turso alcanza el cliente web (sin partes nativas). Con una URL file: (para probar) se usa el completo.
  const local = process.env.TURSO_DATABASE_URL.startsWith('file:');
  const { createClient } = await import(local ? '@libsql/client' : '@libsql/client/web');
  const client = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
  const args = (a) => { const c = clean(a); return c.length === 1 && c[0] && typeof c[0] === 'object' && !(c[0] instanceof Uint8Array) ? c[0] : c; };
  const rows = (r) => r.rows.map((row) => Object.fromEntries(r.columns.map((col, i) => [col, row[i]])));
  return {
    all: async (sql, ...a) => rows(await client.execute({ sql, args: args(a) })),
    get: async (sql, ...a) => rows(await client.execute({ sql, args: args(a) }))[0],
    run: async (sql, ...a) => {
      const r = await client.execute({ sql, args: args(a) });
      return { changes: r.rowsAffected, lastInsertRowid: Number(r.lastInsertRowid ?? 0) };
    },
    exec: async (sql) => client.executeMultiple(sql),
  };
}

export const db = usingTurso ? await tursoBackend() : localBackend();

await db.exec(`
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

CREATE TABLE IF NOT EXISTS cvs (
  file TEXT PRIMARY KEY,
  pdf BLOB NOT NULL,
  created_at TEXT NOT NULL
);
`);

export const now = () => new Date().toISOString();

export async function getSettings() {
  const row = await db.get('SELECT value FROM settings WHERE key = ?', 'main');
  const saved = row ? JSON.parse(row.value) : {};
  return { ...DEFAULT_SETTINGS, ...saved };
}

export async function saveSettings(settings) {
  const merged = { ...(await getSettings()), ...settings };
  await db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', 'main', JSON.stringify(merged));
  return merged;
}

export async function startRun(kind) {
  return (await db.run('INSERT INTO runs (kind, started_at) VALUES (?, ?)', kind, now())).lastInsertRowid;
}

export async function finishRun(id, summary) {
  await db.run('UPDATE runs SET finished_at = ?, summary = ? WHERE id = ?', now(), JSON.stringify(summary), id);
}

export const parseJSON = (s, fallback = null) => {
  if (!s) return fallback;
  try { return JSON.parse(s); } catch { return fallback; }
};
