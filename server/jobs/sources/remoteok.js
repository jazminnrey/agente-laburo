// RemoteOK: API pública de trabajos remotos. Devuelve los avisos recientes; filtramos por palabras clave acá.
// Sus términos piden linkear al aviso original (lo hacemos con la URL de cada aviso).
import { getJSON, htmlToText, normalize, openToArgentina } from '../../util.js';

export const name = 'remoteok';

export async function fetchJobs({ keywords }) {
  const res = await getJSON('https://remoteok.com/api');
  const kws = keywords.map(normalize);
  const out = [];
  for (const j of Array.isArray(res) ? res : []) {
    if (!j.id || !j.position) continue; // el primer elemento es el aviso legal
    const hay = normalize(`${j.position} ${(j.tags || []).join(' ')}`);
    if (!kws.some((k) => hay.includes(k))) continue;
    if (!openToArgentina(j.location)) continue;
    out.push({
      id: `remoteok:${j.id}`,
      source: name,
      title: j.position,
      company: j.company,
      location: `Remoto (${j.location || 'worldwide'})`,
      remote: 1,
      url: j.url || `https://remoteok.com/remote-jobs/${j.id}`,
      description: htmlToText(j.description) + (j.salary_min ? `\n\nSalario: USD ${j.salary_min}-${j.salary_max}` : ''),
      published_at: j.date || null,
    });
  }
  return out;
}
