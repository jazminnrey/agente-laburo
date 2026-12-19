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
      const countries = a.countries || [];
      // "fully_remote" = remoto desde cualquier país. "remote_local", "hybrid" y "no_remote" = solo desde los países listados.
      const anywhere = a.remote_modality === 'fully_remote';
      const inArgentina = countries.some((c) => /argentina/i.test(c));
      if (!anywhere && !inArgentina) continue;
      const company = a.company?.data?.attributes?.name || '';
      const MODALITY = { fully_remote: 'Remoto desde cualquier país', remote_local: 'Remoto desde Argentina', hybrid: 'Híbrido', no_remote: 'Presencial' };
      out.push({
        id: `getonboard:${item.id}`,
        source: name,
        title: a.title,
        company,
        location: [MODALITY[a.remote_modality] || '', anywhere ? '' : 'Argentina'].filter(Boolean).join(', '),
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
