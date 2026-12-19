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

export const INSERT_JOB = `INSERT OR IGNORE INTO jobs
  (id, source, title, company, location, remote, url, description, published_at, fetched_at, dedupe_key)
  VALUES (:id, :source, :title, :company, :location, :remote, :url, :description, :published_at, :fetched_at, :dedupe_key)`;
const insertFields = (j) => ({
  id: j.id, source: j.source, title: j.title, company: j.company, location: j.location, remote: j.remote,
  url: j.url, description: j.description, published_at: j.published_at, fetched_at: j.fetched_at, dedupe_key: j.dedupe_key,
});
export const insertJob = (j) => db.run(INSERT_JOB, insertFields(j));

export async function runJobSearch() {
  if (state.running) throw new Error('Ya hay una búsqueda en curso.');
  state.running = true; state.lastError = null;
  let runId = null;
  const summary = { porFuente: {}, nuevos: 0, descartadosPorSeniority: 0, analizados: 0, errores: [] };
  try {
    runId = await startRun('empleos');
    const settings = await getSettings();
    const knownIds = new Set((await db.all('SELECT id FROM jobs')).map((r) => r.id));
    const knownKeys = new Set((await db.all('SELECT dedupe_key FROM jobs')).map((r) => r.dedupe_key));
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
          await insertJob({ company: '', location: '', remote: 0, url: '', description: '', published_at: null, ...j, fetched_at: now(), dedupe_key: key });
          if (tooSenior) {
            await db.run("UPDATE jobs SET status = 'descartado', score = 0, analysis = ? WHERE id = ?",
              JSON.stringify({ resumen: 'Descartado automáticamente: el título pide seniority alta.', metodo: 'filtro' }), j.id);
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
    if (runId) await finishRun(runId, summary).catch((e) => console.error('[empleos]', e.message));
    state.running = false; state.step = '';
  }
}

export async function analyzePending(limit = 40, errores = []) {
  const profile = await getProfile();
  const max = hasAI() ? limit : 100000; // sin IA no hay costo
  const pending = await db.all("SELECT * FROM jobs WHERE scored_at IS NULL AND status != 'descartado' ORDER BY fetched_at DESC LIMIT ?", max);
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

export async function analyzeOne(job, profile) {
  const a = await analyzeJob(job, profile || (await getProfile()));
  await db.run('UPDATE jobs SET score = ?, analysis = ?, scored_at = ? WHERE id = ?', a.score, JSON.stringify(a), now(), job.id);
  return a;
}
