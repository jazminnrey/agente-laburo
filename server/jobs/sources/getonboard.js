// GetOnBoard: API pública y gratuita (no requiere clave). Avisos tech de Latinoamérica.
// Docs: https://www.getonbrd.com/api/v0/search/jobs
import { getJSON, htmlToText, sleep } from '../../util.js';

export const name = 'getonboard';

export async function fetchJobs({ keywords }) {
  const out = [];
  for (const kw of keywords) {
    const url = `https://www.getonbrd.com/api/v0/search/jobs?query=${encodeURIComponent(kw)}&per_page=50&page=1&expand[]=company`;
    const res = await getJSON(url);
    for (const item of res.data || []) {
      const a = item.attributes || {};
      const company = a.company?.data?.attributes?.name || '';
      const cities = (a.location_cities?.data || []).map((c) => c.attributes?.name || c.id).filter(Boolean);
      out.push({
        id: `getonboard:${item.id}`,
        source: name,
        title: a.title,
        company,
        location: [a.remote ? `Remoto (${a.remote_modality || 'remoto'})` : '', ...cities, ...(a.countries || [])].filter(Boolean).join(', '),
        remote: a.remote ? 1 : 0,
        url: item.links?.public_url || `https://www.getonbrd.com/jobs/${item.id}`,
        description: htmlToText([a.description, a.projects, a.functions, a.desirable].filter(Boolean).join('\n')),
        published_at: a.published_at ? new Date(a.published_at * 1000).toISOString() : null,
      });
    }
    await sleep(600);
  }
  return out;
}
