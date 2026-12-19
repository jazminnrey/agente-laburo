import * as cheerio from 'cheerio';
import { config } from './config.js';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function htmlToText(html = '') {
  if (!html) return '';
  const $ = cheerio.load(`<div id="x">${html}</div>`);
  $('br').replaceWith('\n');
  $('p, li, div, h1, h2, h3, h4').each((_, el) => { $(el).append('\n'); });
  return $('#x').text().replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

export const normalize = (s = '') => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

export const dedupeKey = (title, company) => `${normalize(title)}|${normalize(company || '')}`;

export async function fetchWithTimeout(url, opts = {}, ms = 20000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, {
      ...opts,
      signal: ctrl.signal,
      headers: { 'User-Agent': config.userAgent, Accept: '*/*', ...(opts.headers || {}) },
    });
  } finally {
    clearTimeout(t);
  }
}

export async function getJSON(url, opts) {
  const res = await fetchWithTimeout(url, opts);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} en ${url}`);
  return res.json();
}

export async function getText(url, opts) {
  const res = await fetchWithTimeout(url, opts);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} en ${url}`);
  return res.text();
}

export const slugify = (s) => normalize(s).replace(/ /g, '-').slice(0, 60);

// ¿Un aviso remoto acepta gente que vive en Argentina? Vacío = no aclara, así que se deja pasar.
export function openToArgentina(location = '') {
  const l = normalize(location);
  if (!l) return true;
  if (l === 'remote' || l === 'remoto') return true;
  return /(worldwide|anywhere|global|latam|latin america|south america|americas|argentina|cualquier)/.test(l)
    && !/\b(only|solo)\b.*\b(us|usa|united states|uk|europe|eu|canada|india)\b/.test(l);
}
