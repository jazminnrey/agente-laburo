import { db, getSettings, saveSettings, now, startRun, finishRun, parseJSON } from '../db.js';
import { searchPlaces } from './places.js';
import { searchOSM } from './osm.js';
import { hasPlaces } from '../config.js';
import { sleep } from '../util.js';
import { auditSite } from './audit.js';
import { draftProposal } from './proposal.js';

export const leadState = { running: false, step: '' };

const INSERT_LEAD = `INSERT OR IGNORE INTO leads
  (id, name, address, phone, website, maps_url, rating, reviews, search_query, created_at)
  VALUES (:id, :name, :address, :phone, :website, :maps_url, :rating, :reviews, :search_query, :created_at)`;
const insertLead = (l) => db.run(INSERT_LEAD, {
  id: l.id, name: l.name, address: l.address, phone: l.phone, website: l.website, maps_url: l.maps_url,
  rating: l.rating, reviews: l.reviews, search_query: l.search_query, created_at: l.created_at,
});

export async function runLeadSearch(queries) {
  if (leadState.running) throw new Error('Ya hay una búsqueda de clientes en curso.');
  leadState.running = true;
  let runId = null;
  const summary = { consultas: [], encontrados: 0, nuevos: 0, auditados: 0, errores: [] };
  try {
    const settings = await getSettings();
    const list = queries?.length ? queries : settings.leadQueries;
    summary.consultas = list;
    // Lo que escribiste queda guardado: la próxima vez el cuadro aparece con tu última búsqueda.
    if (queries?.length) await saveSettings({ leadQueries: list });
    runId = await startRun('clientes');
    for (const q of list) {
      leadState.step = `Buscando "${q}"…`;
      try {
        // Con clave de Google se usa Google Maps; sin clave, OpenStreetMap (gratis).
        const places = hasPlaces() ? await searchPlaces(q, settings.leadsPerQuery) : await searchOSM(q, settings.leadsPerQuery);
        if (!hasPlaces()) await sleep(1500); // no saturar los servidores gratis de OpenStreetMap
        summary.encontrados += places.length;
        console.log(`[clientes] "${q}": ${places.length} negocios`);
        for (const p of places) {
          const r = await insertLead({ ...p, search_query: q, created_at: now() });
          if (r.changes) summary.nuevos += 1;
        }
      } catch (e) {
        console.error('[clientes]', q, e.message);
        summary.errores.push(`${q}: ${e.message}`);
      }
    }
    const pending = await db.all('SELECT * FROM leads WHERE audited_at IS NULL');
    for (const lead of pending) {
      leadState.step = `Auditando ${lead.name}…`;
      try { await auditOne(lead); summary.auditados += 1; } catch (e) { summary.errores.push(`${lead.name}: ${e.message}`); }
    }
    return summary;
  } finally {
    if (runId) await finishRun(runId, summary).catch((e) => console.error('[clientes]', e.message));
    leadState.running = false; leadState.step = '';
  }
}

export async function auditOne(lead) {
  const audit = await auditSite(lead.website);
  await db.run('UPDATE leads SET audit = ?, opportunity = ?, audited_at = ? WHERE id = ?',
    JSON.stringify(audit), audit.opportunity, now(), lead.id);
  return audit;
}

export async function proposalFor(lead) {
  const audit = parseJSON(lead.audit) || (await auditOne(lead));
  const proposal = await draftProposal(lead, audit);
  await db.run('UPDATE leads SET proposal = ? WHERE id = ?', JSON.stringify(proposal), lead.id);
  return proposal;
}
