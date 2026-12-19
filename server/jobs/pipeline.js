// Corrida completa de búsqueda de empleos: traer avisos de cada fuente, guardar los nuevos,
// descartar los que piden seniority alta y analizar el resto con IA.
import { db, getSettings, now, startRun, finishRun } from '../db.js';
import { getProfile } from '../profile.js';
import { dedupeKey } from '../util.js';
import { analyzeJob } from './analyze.js';
import { hasAI } from '../config.js';
import * as getonboard from './sources/getonboard.js';
import * as remotive from './sources/remotive.js';
import * as remoteok from './sources/remoteok.js';
import * as computrabajo from './sources/computrabajo.js';

const SOURCES = { getonboard, remotive, remoteok, computrabajo };
export const state = { running: false, step: '', lastError: null };

const insertJob = db.prepare(`INSERT OR IGNORE INTO jobs
  (id, source, title, company, location, remote, url, description, published_at, fetched_at, dedupe_key)
  VALUES (@id, @source, @title, @company, @location, @remote, @url, @description, @published_at, @fetched_at, @dedupe_key)`);
const saveAnalysis = db.prepare('UPDATE jobs SET score = ?, analysis = ?, scored_at = ? WHERE id = ?');

export async function runJobSearch() {
  if (state.running) throw new Error('Ya hay una búsqueda en curso.');
  state.running = true; state.lastError = null;
  const runId = startRun('empleos');
  const summary = { porFuente: {}, nuevos: 0, descartadosPorSeniority: 0, analizados: 0, errores: [] };
  try {
    const settings = getSettings();
    const knownIds = new Set(db.prepare('SELECT id FROM jobs').all().map((r) => r.id));
    const knownKeys = new Set(db.prepare('SELECT dedupe_key FROM jobs').all().map((r) => r.dedupe_key));
    const exclude = new RegExp(settings.excludeTitle, 'i');

    for (const [name, src] of Object.entries(SOURCES)) {
      if (!settings.sources?.[name]) continue;
      state.step = `Buscando en ${name}…`;
      try {
        const jobs = await src.fetchJobs({ ...settings, knownIds });
        let nuevos = 0;
        for (const j of jobs) {
          if (!j.title || knownIds.has(j.id)) continue;
          const key = dedupeKey(j.title, j.company);
          if (knownKeys.has(key)) continue; // mismo aviso publicado en otra fuente
          const tooSenior = exclude.test(j.title);
          insertJob.run({ company: '', location: '', remote: 0, url: '', description: '', published_at: null, ...j, fetched_at: now(), dedupe_key: key });
          if (tooSenior) {
            db.prepare("UPDATE jobs SET status = 'descartado', score = 0, analysis = ? WHERE id = ?")
              .run(JSON.stringify({ resumen: 'Descartado automáticamente: el título pide seniority alta.', metodo: 'filtro' }), j.id);
            summary.descartadosPorSeniority += 1;
          }
          knownIds.add(j.id); knownKeys.add(key); nuevos += 1;
        }
        summary.porFuente[name] = { encontrados: jobs.length, nuevos };
        summary.nuevos += nuevos;
      } catch (e) {
        summary.errores.push(`${name}: ${e.message}`);
      }
    }

    state.step = 'Analizando avisos con IA…';
    summary.analizados = await analyzePending(settings.maxAnalyzePerRun, summary.errores);
    return summary;
  } catch (e) {
    state.lastError = e.message; summary.errores.push(e.message);
    throw e;
  } finally {
    finishRun(runId, summary);
    state.running = false; state.step = '';
  }
}

export async function analyzePending(limit = 40, errores = []) {
  const profile = getProfile();
  const max = hasAI() ? limit : 100000; // sin IA no hay costo
  const pending = db.prepare("SELECT * FROM jobs WHERE scored_at IS NULL AND status != 'descartado' ORDER BY fetched_at DESC LIMIT ?").all(max);
  let n = 0;
  for (const job of pending) {
    try {
      await analyzeOne(job, profile);
      n += 1;
    } catch (e) {
      errores.push(`Análisis de "${job.title}": ${e.message}`);
      if (/api key|authentication|401|credit/i.test(e.message)) break; // no seguir gastando intentos
    }
  }
  return n;
}

export async function analyzeOne(job, profile = getProfile()) {
  const a = await analyzeJob(job, profile);
  saveAnalysis.run(a.score, JSON.stringify(a), now(), job.id);
  return a;
}
