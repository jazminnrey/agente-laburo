// Genera un CV adaptado a un aviso: la IA reordena y reescribe usando SOLO datos del perfil,
// después un control descarta cualquier habilidad que no esté en el perfil, y se arma un PDF de una columna (apto ATS).
import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { askJSON, clip } from '../ai.js';
import { config, hasAI } from '../config.js';
import { allSkills } from '../profile.js';
import { db, now, usingTurso } from '../db.js';
import { normalize, slugify } from '../util.js';

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['idioma', 'titular', 'resumen', 'habilidades', 'proyectos', 'educacion', 'formacion', 'blandas', 'idiomas'],
  properties: {
    idioma: { type: 'string', enum: ['es', 'en'] },
    titular: { type: 'string', description: 'Una línea: rol buscado | 3-4 áreas clave del aviso' },
    resumen: { type: 'string', description: '4-6 oraciones, en el idioma del aviso, usando sus palabras clave cuando sean ciertas' },
    habilidades: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['grupo', 'items'],
        properties: { grupo: { type: 'string' }, items: { type: 'array', items: { type: 'string' } } },
      },
    },
    proyectos: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['nombre', 'contexto', 'bullets'],
        properties: { nombre: { type: 'string' }, contexto: { type: 'string' }, bullets: { type: 'array', items: { type: 'string' } } },
      },
    },
    educacion: {
      type: 'array', description: 'Los mismos estudios del perfil, en el mismo orden, traducidos al idioma del CV',
      items: { type: 'object', additionalProperties: false, required: ['titulo', 'detalle'], properties: { titulo: { type: 'string' }, detalle: { type: 'string' } } },
    },
    formacion: { type: 'array', items: { type: 'string' }, description: 'La formación complementaria del perfil, traducida' },
    blandas: { type: 'string' },
    idiomas: { type: 'string', description: 'Los idiomas del perfil con su nivel exacto, traducidos (ej. "Spanish: native | English: intermediate")' },
  },
};

const SYSTEM = `Adaptás CVs para que pasen filtros ATS sin mentir. Reglas estrictas:
- Usá SOLO hechos, habilidades, proyectos y estudios que estén en el perfil. No inventes experiencia, años, empresas, herramientas ni niveles de idioma.
- Podés reordenar, priorizar y reformular con las palabras del aviso cuando describan lo mismo que el perfil.
- En "habilidades", cada item debe ser una habilidad que figura en el perfil (podés traducirla al idioma del aviso).
- Escribí en el idioma del aviso (español o inglés). Si el aviso está en portugués, usá inglés.
- El CV tiene que entrar en una página: máximo 6 grupos de habilidades y 3 proyectos con 1 a 3 bullets cada uno.`;

export async function tailorCV(job, analysis, profile) {
  if (!hasAI()) throw new Error('Para adaptar el CV hace falta la API key de Claude.');
  const prompt = `PERFIL (única fuente de verdad):\n${JSON.stringify(profile)}\n\nAVISO:\nTítulo: ${job.title}\nEmpresa: ${job.company || '-'}\nPalabras clave detectadas: ${(analysis?.palabras_clave || []).join(', ')}\nDescripción:\n${clip(job.description, 6000)}`;
  const cv = await askJSON({ model: config.modelSmart, system: SYSTEM, prompt, schema: SCHEMA, maxTokens: 3000 });
  return guardAgainstInvention(cv, profile);
}

// Control: si la IA agregó una habilidad que no está en el perfil, se descarta.
// Acepta traducciones comunes comparando contra una lista de equivalencias.
const EQUIV = {
  'requirements gathering': 'relevamiento de requerimientos', 'functional specification': 'especificacion funcional',
  'user stories': 'historias de usuario', 'acceptance criteria': 'criterios de aceptacion', 'use cases': 'casos de uso',
  'flowcharts': 'diagramas de flujo', 'business rules': 'reglas de negocio', 'documentation': 'documentacion',
  'functional testing': 'pruebas funcionales', 'unit testing': 'pruebas unitarias', 'relational modeling': 'modelado relacional',
  'relational data modeling': 'modelado relacional', 'data modeling': 'modelado relacional', 'rest apis': 'apis rest',
  'microservices': 'microservicios', 'backlog refinement': 'refinamiento de backlog', 'prioritization': 'gestion de prioridades',
  'progress tracking': 'seguimiento de avances', 'api testing': 'testing de apis con postman',
};

export function guardAgainstInvention(cv, profile) {
  const known = allSkills(profile).map(normalize);
  const ok = (item) => {
    const n = normalize(item);
    const mapped = EQUIV[n] || n;
    return known.some((k) => k === mapped || k.includes(mapped) || mapped.includes(k));
  };
  const removed = [];
  cv.habilidades = cv.habilidades
    .map((g) => ({ ...g, items: g.items.filter((i) => (ok(i) ? true : (removed.push(i), false))) }))
    .filter((g) => g.items.length);
  cv.descartadas = removed;
  return cv;
}

const T = {
  es: { perfil: 'PERFIL PROFESIONAL', hab: 'HABILIDADES', proy: 'PROYECTOS', edu: 'EDUCACIÓN', form: 'FORMACIÓN COMPLEMENTARIA', bl: 'HABILIDADES BLANDAS E IDIOMAS', idi: 'Idiomas' },
  en: { perfil: 'PROFESSIONAL SUMMARY', hab: 'SKILLS', proy: 'PROJECTS', edu: 'EDUCATION', form: 'ADDITIONAL TRAINING', bl: 'SOFT SKILLS AND LANGUAGES', idi: 'Languages' },
};

// Arma el PDF, lo guarda en la base (así se puede bajar también desde internet) y, en tu compu, en data/cvs.
export async function renderPDF(cv, profile, fileBase) {
  const t = T[cv.idioma] || T.es;
  const name = `${slugify(fileBase)}.pdf`;
  const doc = new PDFDocument({ size: 'A4', margins: { top: 40, bottom: 36, left: 48, right: 48 }, info: { Title: `CV ${profile.nombre}`, Author: profile.nombre } });
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve, reject) => { doc.on('end', resolve); doc.on('error', reject); });
  const ACCENT = '#1f3a5f';
  const W = doc.page.width - 96;
  const c = profile.contacto || {};

  doc.font('Helvetica-Bold').fontSize(17).fillColor('#1a1a1a').text(profile.nombre.toUpperCase());
  doc.font('Helvetica').fontSize(10.5).fillColor(ACCENT).text(cv.titular);
  doc.fontSize(9.5).fillColor('#1a1a1a')
    .text([c.ubicacion, c.telefono, c.email].filter(Boolean).join(' | '))
    .text([c.linkedin, c.github].filter(Boolean).join(' | '));
  doc.moveDown(0.3).moveTo(48, doc.y).lineTo(48 + W, doc.y).strokeColor(ACCENT).lineWidth(0.7).stroke().moveDown(0.3);

  const head = (s) => doc.moveDown(0.45).font('Helvetica-Bold').fontSize(10.5).fillColor(ACCENT).text(s).fillColor('#1a1a1a');
  const body = (s) => doc.font('Helvetica').fontSize(10).text(s, { width: W, lineGap: 1 });
  const bullet = (s) => doc.font('Helvetica').fontSize(10).text(`•  ${s}`, { width: W - 10, indent: 0, lineGap: 1 });

  head(t.perfil); body(cv.resumen);
  head(t.hab);
  for (const g of cv.habilidades) {
    doc.font('Helvetica-Bold').fontSize(10).text(`${g.grupo}: `, { continued: true }).font('Helvetica').text(g.items.join(', '), { width: W });
  }
  head(t.proy);
  for (const p of cv.proyectos) {
    doc.moveDown(0.15).font('Helvetica-Bold').fontSize(10).text(p.nombre);
    if (p.contexto) doc.font('Helvetica-Oblique').fontSize(9.5).text(p.contexto);
    p.bullets.forEach(bullet);
  }
  head(t.edu);
  const edu = cv.educacion?.length === (profile.educacion || []).length ? cv.educacion : profile.educacion || [];
  for (const e of edu) {
    doc.moveDown(0.1).font('Helvetica-Bold').fontSize(10).text(e.titulo);
    doc.font('Helvetica-Oblique').fontSize(9.5).text(e.detalle);
  }
  const form = cv.formacion?.length === (profile.formacion || []).length ? cv.formacion : profile.formacion || [];
  if (form.length) { head(t.form); form.forEach(bullet); }
  head(t.bl); body(cv.blandas);
  doc.font('Helvetica-Bold').fontSize(10).text(`${t.idi}: `, { continued: true })
    .font('Helvetica').text(cv.idiomas || Object.entries(profile.idiomas || {}).map(([k, v]) => `${k} ${v}`).join(' | '));
  doc.end();
  await done;
  const pdf = Buffer.concat(chunks);
  await db.run('INSERT INTO cvs (file, pdf, created_at) VALUES (?, ?, ?) ON CONFLICT(file) DO UPDATE SET pdf = excluded.pdf, created_at = excluded.created_at', name, pdf, now());
  if (!usingTurso) fs.writeFileSync(path.join(config.dataDir, 'cvs', name), pdf);
  return name;
}
