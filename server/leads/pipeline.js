import { db, getSettings, now, startRun, finishRun, parseJSON } from '../db.js';
import { searchPlaces } from './places.js';
import { auditSite } from './audit.js';
import { draftProposal } from './proposal.js';

export const leadState = { running: false, step: '' };

const insertLead = db.prepare(`INSERT OR IGNORE INTO leads
  (id, name, address, phone, website, maps_url, rating, reviews, search_query, created_at)
  VALUES (@id, @name, @address, @phone, @website, @maps_url, @rating, @reviews, @search_query, @created_at)`);

export async function runLeadSearch(queries) {
  if (leadState.running) throw new Error('Ya hay una búsqueda de clientes en curso.');
  leadState.running = true;
  const settings = getSettings();
  const list = queries?.length ? queries : settings.leadQueries;
  const runId = startRun('clientes');
  const summary = { consultas: list, nuevos: 0, auditados: 0, errores: [] };
  try {
    for (const q of list) {
      leadState.step = `Buscando "${q}"…`;
      try {
        const places = await searchPlaces(q, settings.leadsPerQuery);
        for (const p of places) {
          const r = insertLead.run({ ...p, search_query: q, created_at: now() });
          if (r.changes) summary.nuevos += 1;
        }
      } catch (e) {
        summary.errores.push(`${q}: ${e.message}`);
      }
    }
    const pending = db.prepare('SELECT * FROM leads WHERE audited_at IS NULL').all();
    for (const lead of pending) {
      leadState.step = `Auditando ${lead.name}…`;
      try { await auditOne(lead); summary.auditados += 1; } catch (e) { summary.errores.push(`${lead.name}: ${e.message}`); }
    }
    return summary;
  } finally {
    finishRun(runId, summary);
    leadState.running = false; leadState.step = '';
  }
}

export async function auditOne(lead) {
  const audit = await auditSite(lead.website);
  db.prepare('UPDATE leads SET audit = ?, opportunity = ?, audited_at = ? WHERE id = ?')
    .run(JSON.stringify(audit), audit.opportunity, now(), lead.id);
  return audit;
}

export async function proposalFor(lead) {
  const audit = parseJSON(lead.audit) || (await auditOne(lead));
  const proposal = await draftProposal(lead, audit);
  db.prepare('UPDATE leads SET proposal = ? WHERE id = ?').run(JSON.stringify(proposal), lead.id);
  return proposal;
}
