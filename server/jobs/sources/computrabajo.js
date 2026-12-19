// Computrabajo Argentina: no tiene API, así que se leen las páginas públicas de resultados.
// Va despacio a propósito (una página por vez, con pausas) y abre pocos detalles por corrida.
// Si Computrabajo cambia su HTML, puede dejar de encontrar avisos: revisá los selectores de abajo.
import * as cheerio from 'cheerio';
import { getText, sleep, slugify } from '../../util.js';

export const name = 'computrabajo';
const BASE = 'https://ar.computrabajo.com';

export async function fetchJobs({ computrabajo = [], maxComputrabajoDetails = 25, knownIds = new Set() }) {
  const found = new Map();
  for (const { termino, ciudad } of computrabajo) {
    const path = `/trabajo-de-${slugify(termino)}${ciudad ? `-en-${slugify(ciudad)}` : ''}`;
    let html;
    try {
      html = await getText(BASE + path);
    } catch (e) {
      if (/\b403\b/.test(e.message)) {
        throw new Error('Computrabajo bloquea las búsquedas automáticas (error 403). Apagalo en Configuración: sus avisos pueden llegar por la bandeja de entrada.');
      }
      throw e;
    }
    const $ = cheerio.load(html);
    $('article').each((_, el) => {
      const a = $(el).find('h2 a').first();
      const href = a.attr('href');
      if (!href) return;
      const url = BASE + href.split('#')[0].split('?')[0];
      const code = url.split('-').pop();
      const id = `computrabajo:${code}`;
      if (found.has(id)) return;
      const ps = $(el).find('p').map((__, p) => $(p).text().replace(/\s+/g, ' ').trim()).get();
      found.set(id, { id, source: name, title: a.text().trim(), company: ps[0] || '', location: ps[1] || '', url });
    });
    await sleep(1500);
  }

  // Abrir el detalle solo de los avisos que todavía no están en la base.
  const out = [];
  let opened = 0;
  for (const job of found.values()) {
    if (knownIds.has(job.id)) continue;
    if (opened >= maxComputrabajoDetails) break;
    try {
      const $ = cheerio.load(await getText(job.url));
      const main = $('main').text().replace(/\s+/g, ' ');
      const i = main.search(/Descripción de la oferta/i);
      const description = i >= 0 ? main.slice(i, i + 5000) : main.slice(0, 5000);
      out.push({
        ...job,
        remote: /\bremoto\b/i.test(description.slice(0, 300)) ? 1 : 0,
        description,
        published_at: null,
      });
    } catch (e) {
      out.push({ ...job, description: '', published_at: null });
    }
    opened += 1;
    await sleep(1500);
  }
  return out;
}
