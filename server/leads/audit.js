// Auditoría rápida de la web de un negocio: chequeos propios + PageSpeed Insights (Google).
// Devuelve hallazgos y un "puntaje de oportunidad" de 0 a 100: cuanto más alto, más le sirve un rediseño.
import * as cheerio from 'cheerio';
import { config } from '../config.js';
import { fetchWithTimeout } from '../util.js';

const PLATFORMS = [
  ['Tiendanube', /tiendanube|nuvemshop|d26lpennugtm8s\.cloudfront/i],
  ['Shopify', /cdn\.shopify\.com|shopify/i],
  ['WooCommerce', /woocommerce/i],
  ['Empretienda', /empretienda/i],
  ['Mercado Shops', /mercadoshops/i],
  ['Wix', /wix\.com|wixstatic/i],
  ['WordPress', /wp-content|wordpress/i],
  ['Squarespace', /squarespace/i],
  ['Linktree / Instagram (sin web propia)', /linktr\.ee|instagram\.com\/[^/]+\/?$/i],
];

export async function auditSite(url) {
  const findings = [];
  const facts = { url, reachable: false };
  let opportunity = 0;

  if (!url) {
    return { facts: { url: null }, findings: ['No encontré web cargada en el mapa: puede ser una oportunidad de crear una desde cero (antes de escribirle, fijate en Google o Instagram si tiene).'], opportunity: 90 };
  }

  // Solo webs públicas: nada de direcciones locales o de red privada.
  let parsed;
  try { parsed = new URL(url); } catch { return { facts: { url }, findings: ['La dirección de la web no es válida.'], opportunity: 60 }; }
  if (!/^https?:$/.test(parsed.protocol) || /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1\]?$|169\.254\.)/i.test(parsed.hostname)) {
    return { facts: { url }, findings: ['La dirección no es una web pública; no se auditó.'], opportunity: 0 };
  }

  if (/instagram\.com|facebook\.com|linktr\.ee|wa\.me|whatsapp/i.test(url)) {
    findings.push('Su "web" es una red social o un link de WhatsApp: no tiene sitio ni tienda propia.');
    opportunity += 70;
  }

  try {
    const t0 = Date.now();
    const res = await fetchWithTimeout(url, { redirect: 'follow' }, 20000);
    const html = await res.text();
    facts.reachable = res.ok;
    facts.status = res.status;
    facts.finalUrl = res.url;
    facts.loadMs = Date.now() - t0;
    facts.htmlKb = Math.round(html.length / 1024);

    const $ = cheerio.load(html);
    facts.title = $('title').first().text().trim();
    facts.description = $('meta[name="description"]').attr('content') || '';
    facts.viewport = Boolean($('meta[name="viewport"]').length);
    facts.https = res.url.startsWith('https://');
    facts.platform = (PLATFORMS.find(([, re]) => re.test(html) || re.test(res.url)) || [null])[0];
    facts.hasCart = /carrito|add[-_ ]to[-_ ]cart|agregar al carrito|checkout|comprar ahora/i.test(html);
    facts.whatsapp = /wa\.me|api\.whatsapp\.com/i.test(html);
    facts.instagram = /instagram\.com\//i.test(html);
    const years = [...html.matchAll(/(?:©|&copy;|copyright)\s*(?:\d{4}\s*[-–]\s*)?(20\d{2})/gi)].map((m) => Number(m[1]));
    facts.copyrightYear = years.length ? Math.max(...years) : null;

    if (!res.ok) { findings.push(`La web responde con error ${res.status}.`); opportunity += 40; }
    if (!facts.https) { findings.push('No usa HTTPS: el navegador la marca como "no segura".'); opportunity += 15; }
    if (!facts.viewport) { findings.push('No está adaptada a celulares (falta la etiqueta viewport).'); opportunity += 20; }
    if (!facts.hasCart) { findings.push('No tiene tienda online ni carrito: los clientes no pueden comprar desde la web.'); opportunity += 20; }
    if (!facts.description) { findings.push('No tiene meta descripción: aparece peor en Google.'); opportunity += 5; }
    if (facts.copyrightYear && facts.copyrightYear < new Date().getFullYear() - 2) {
      findings.push(`El pie de página dice ${facts.copyrightYear}: parece sin actualizar.`); opportunity += 10;
    }
    if (facts.platform === 'Wix') { findings.push('Está hecha en Wix: suele ser lenta y difícil de escalar como tienda.'); opportunity += 5; }
    if (['Shopify', 'Tiendanube'].includes(facts.platform)) {
      findings.push(`Ya usa ${facts.platform}: la propuesta tendría que ser diseño a medida, menor costo mensual o mejores funciones.`);
      opportunity -= 15;
    }
  } catch (e) {
    findings.push(`No se pudo abrir la web (${e.name === 'AbortError' ? 'tardó más de 20 segundos' : e.message}).`);
    opportunity += 40;
  }

  // PageSpeed Insights (funciona sin clave con poco cupo; con clave, más estable).
  try {
    const ps = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
    ps.searchParams.set('url', facts.finalUrl || url);
    ps.searchParams.set('strategy', 'mobile');
    for (const c of ['PERFORMANCE', 'SEO', 'ACCESSIBILITY', 'BEST_PRACTICES']) ps.searchParams.append('category', c);
    if (config.pagespeedKey) ps.searchParams.set('key', config.pagespeedKey);
    const res = await fetchWithTimeout(ps.toString(), {}, 90000);
    const data = await res.json();
    const cats = data.lighthouseResult?.categories;
    if (cats) {
      const pct = (c) => (c?.score == null ? null : Math.round(c.score * 100));
      facts.pagespeed = {
        performance: pct(cats.performance), seo: pct(cats.seo),
        accessibility: pct(cats.accessibility), bestPractices: pct(cats['best-practices']),
        lcp: data.lighthouseResult.audits?.['largest-contentful-paint']?.displayValue || null,
      };
      const p = facts.pagespeed.performance;
      if (p != null && p < 50) { findings.push(`En celular carga lento: rendimiento ${p}/100 en PageSpeed (LCP ${facts.pagespeed.lcp}).`); opportunity += 20; }
      else if (p != null && p < 75) { findings.push(`Rendimiento mejorable en celular: ${p}/100 en PageSpeed.`); opportunity += 10; }
      if (facts.pagespeed.seo != null && facts.pagespeed.seo < 80) { findings.push(`SEO básico flojo: ${facts.pagespeed.seo}/100.`); opportunity += 5; }
    } else if (data.error) {
      facts.pagespeedError = data.error.message;
    }
  } catch (e) {
    facts.pagespeedError = e.message;
  }

  return { facts, findings, opportunity: Math.max(0, Math.min(100, opportunity)) };
}
