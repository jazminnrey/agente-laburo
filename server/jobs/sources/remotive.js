// Remotive: API pública de trabajos remotos (internacionales). Sin clave.
// Sus términos piden no republicar los avisos en otros sitios: acá solo se usan para tu búsqueda personal.
// Docs: https://github.com/remotive-com/remote-jobs-api
import { getJSON, htmlToText, sleep, openToArgentina } from '../../util.js';

export const name = 'remotive';

export async function fetchJobs({ keywords }) {
  const out = [];
  for (const kw of keywords) {
    const res = await getJSON(`https://remotive.com/api/remote-jobs?search=${encodeURIComponent(kw)}&limit=50`);
    for (const j of res.jobs || []) {
      if (!openToArgentina(j.candidate_required_location)) continue;
      out.push({
        id: `remotive:${j.id}`,
        source: name,
        title: j.title,
        company: j.company_name,
        location: `Remoto (${j.candidate_required_location || 'worldwide'})${j.job_type ? ' · ' + j.job_type : ''}`,
        remote: 1,
        url: j.url,
        description: htmlToText(j.description) + (j.salary ? `\n\nSalario: ${j.salary}` : ''),
        published_at: j.publication_date ? new Date(j.publication_date).toISOString() : null,
      });
    }
    await sleep(1000);
  }
  return out;
}
