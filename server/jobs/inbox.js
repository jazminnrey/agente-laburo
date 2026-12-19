// Bandeja de entrada: cualquier archivo .json que aparezca en data/inbox se importa como avisos.
// La usa la tarea programada de Claude (que busca en LinkedIn, Bumeran, Indeed, etc.) para pasarle
// los avisos al agente sin que el agente entre a esos sitios. También podés dejar archivos a mano.
//
// Formato del archivo:
// {
//   "avisos": [
//     { "fuente": "linkedin", "titulo": "...", "empresa": "...", "ubicacion": "...",
//       "link": "https://...", "descripcion": "texto completo del aviso" }
//   ]
// }
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { db, now, getSettings, startRun, finishRun } from '../db.js';
import { dedupeKey } from '../util.js';
import { analyzePending, state } from './pipeline.js';

export const inboxDir = path.join(config.dataDir, 'inbox');
const doneDir = path.join(inboxDir, 'procesados');
const errDir = path.join(inboxDir, 'con-errores');
for (const d of [inboxDir, doneDir, errDir]) fs.mkdirSync(d, { recursive: true });

const SOURCES = ['linkedin', 'bumeran', 'zonajobs', 'indeed', 'computrabajo', 'getonboard', 'glassdoor', 'otra'];
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_ITEMS = 200;

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function normalizeItem(raw) {
  const titulo = str(raw.titulo ?? raw.title, 300);
  const descripcion = str(raw.descripcion ?? raw.description, 20000);
  if (!titulo || !descripcion) return null;
  let link = str(raw.link ?? raw.url, 1000);
  if (link && !/^https?:\/\//i.test(link)) link = '';
  let fuente = str(raw.fuente ?? raw.source, 40).toLowerCase();
  if (!SOURCES.includes(fuente)) fuente = 'otra';
  const empresa = str(raw.empresa ?? raw.company, 200);
  const ubicacion = str(raw.ubicacion ?? raw.location, 200);
  const hash = crypto.createHash('sha1').update(link || `${titulo}|${empresa}`).digest('hex').slice(0, 16);
  return {
    id: `${fuente}:${hash}`, source: fuente, title: titulo, company: empresa, location: ubicacion,
    remote: /remot/i.test(`${ubicacion} ${descripcion.slice(0, 500)}`) ? 1 : 0,
    url: link, description: descripcion, published_at: null,
  };
}

const insertJob = db.prepare(`INSERT OR IGNORE INTO jobs
  (id, source, title, company, location, remote, url, description, published_at, fetched_at, dedupe_key)
  VALUES (@id, @source, @title, @company, @location, @remote, @url, @description, @published_at, @fetched_at, @dedupe_key)`);

// Guarda una lista de avisos (del formato de arriba) y cuenta nuevos, repetidos e inválidos en `summary`.
export function importItems(items, summary, exclude = new RegExp(getSettings().excludeTitle, 'i')) {
  for (const raw of items.slice(0, MAX_ITEMS)) {
    const job = raw && typeof raw === 'object' ? normalizeItem(raw) : null;
    if (!job) { summary.invalidos += 1; continue; }
    const key = dedupeKey(job.title, job.company);
    const dup = db.prepare('SELECT 1 FROM jobs WHERE id = ? OR dedupe_key = ?').get(job.id, key);
    if (dup) { summary.repetidos += 1; continue; }
    insertJob.run({ ...job, fetched_at: now(), dedupe_key: key });
    if (exclude.test(job.title)) {
      db.prepare("UPDATE jobs SET status = 'descartado', score = 0, analysis = ? WHERE id = ?")
        .run(JSON.stringify({ resumen: 'Descartado automáticamente: el título pide seniority alta.', metodo: 'filtro' }), job.id);
    }
    summary.nuevos += 1;
  }
  return summary;
}

// Lo mismo que un archivo de la bandeja, pero recibido directo por la API (POST /api/inbox).
export async function receiveItems(items) {
  if (!Array.isArray(items)) throw new Error('Mandá {"avisos": [...]}');
  const runId = startRun('bandeja');
  const summary = { archivos: ['(recibido por la API)'], nuevos: 0, repetidos: 0, invalidos: 0, analizados: 0, errores: [] };
  try {
    importItems(items, summary);
    summary.analizados = await analyzePending(getSettings().maxAnalyzePerRun, summary.errores);
    return summary;
  } finally {
    finishRun(runId, summary);
  }
}

let checking = false;

export async function checkInbox() {
  if (checking || state.running) return null;
  const files = fs.readdirSync(inboxDir).filter((f) => f.toLowerCase().endsWith('.json'));
  if (!files.length) return null;
  checking = true;
  const runId = startRun('bandeja');
  const summary = { archivos: files, nuevos: 0, repetidos: 0, invalidos: 0, analizados: 0, errores: [] };
  try {
    const exclude = new RegExp(getSettings().excludeTitle, 'i');
    for (const file of files) {
      const full = path.join(inboxDir, file);
      try {
        if (fs.statSync(full).size > MAX_BYTES) throw new Error('El archivo pesa más de 2 MB.');
        const data = JSON.parse(fs.readFileSync(full, 'utf8'));
        const items = Array.isArray(data) ? data : data.avisos || data.jobs || [];
        if (!Array.isArray(items)) throw new Error('No encontré la lista "avisos".');
        importItems(items, summary, exclude);
        fs.renameSync(full, path.join(doneDir, `${Date.now()}-${file}`));
      } catch (e) {
        summary.errores.push(`${file}: ${e.message}`);
        fs.renameSync(full, path.join(errDir, `${Date.now()}-${file}`));
      }
    }
    summary.analizados = await analyzePending(getSettings().maxAnalyzePerRun, summary.errores);
    return summary;
  } finally {
    finishRun(runId, summary);
    checking = false;
  }
}
