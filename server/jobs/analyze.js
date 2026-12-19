import { askJSON, clip } from '../ai.js';
import { config, hasAI } from '../config.js';
import { normalize, openToArgentina } from '../util.js';
import { allSkills } from '../profile.js';

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['score', 'recomendacion', 'resumen', 'jornada', 'modalidad', 'seniority', 'ubicacion_compatible',
    'cumple', 'faltan', 'excluyentes_no_cumplidos', 'palabras_clave', 'idioma'],
  properties: {
    score: { type: 'integer', description: 'Encaje de 0 a 100 entre el aviso y la candidata' },
    recomendacion: { type: 'string', enum: ['postularme', 'quizas', 'no'] },
    resumen: { type: 'string', description: 'De qué va el puesto, en 2 o 3 oraciones en español rioplatense' },
    jornada: { type: 'string', enum: ['part time', 'full time', 'por proyecto', 'no especifica'] },
    modalidad: { type: 'string', enum: ['remoto', 'híbrido', 'presencial', 'no especifica'] },
    seniority: { type: 'string', enum: ['pasantía/trainee', 'junior', 'semi senior', 'senior', 'no especifica'] },
    ubicacion_compatible: { type: 'boolean', description: 'true si puede trabajar desde Córdoba (presencial/híbrido en Córdoba o remoto que acepte Argentina)' },
    cumple: { type: 'array', items: { type: 'string' }, description: 'Requisitos del aviso que la candidata cumple' },
    faltan: { type: 'array', items: { type: 'string' }, description: 'Requisitos que no cumple o no se pueden confirmar' },
    excluyentes_no_cumplidos: { type: 'array', items: { type: 'string' }, description: 'Requisitos marcados como excluyentes que no cumple' },
    palabras_clave: { type: 'array', items: { type: 'string' }, description: 'Palabras clave del aviso que un ATS buscaría (máx. 15)' },
    idioma: { type: 'string', enum: ['es', 'en', 'pt'] },
  },
};

const SYSTEM = `Sos un asistente de búsqueda laboral. Evaluás avisos de empleo para una candidata concreta y sos honesto:
no inflás el puntaje. Bajá mucho el puntaje si el aviso pide seniority alta, años de experiencia que no tiene,
un stack que no figura en su perfil, o una ubicación incompatible. Subí el puntaje si es part time, junior/trainee,
y encaja con análisis funcional, QA, desarrollo junior, soporte IT o project management junior.`;

export async function analyzeJob(job, profile) {
  if (!hasAI()) return keywordAnalysis(job, profile);
  const prompt = `PERFIL DE LA CANDIDATA (JSON):\n${JSON.stringify(profile)}\n\nAVISO:\nTítulo: ${job.title}\nEmpresa: ${job.company || '-'}\nUbicación: ${job.location || '-'}\nFuente: ${job.source}\nDescripción:\n${clip(job.description, 7000)}`;
  const r = await askJSON({ model: config.modelFast, system: SYSTEM, prompt, schema: SCHEMA, maxTokens: 1500 });
  r.score = Math.max(0, Math.min(100, Math.round(r.score)));
  r.metodo = 'ia';
  return r;
}

// Plan B sin API key: puntaje simple por palabras clave.
export function keywordAnalysis(job, profile) {
  const text = normalize(`${job.title} ${job.description}`);
  const skills = allSkills(profile);
  const cumple = skills.filter((s) => text.includes(normalize(s)));
  let score = Math.min(60, cumple.length * 6);
  const partTime = /part time|medio tiempo|media jornada|20 ?h/.test(text);
  const junior = /junior|jr|trainee|pasant|sin experiencia|estudiante/.test(text);
  const senior = /senior|sr|semi senior|ssr|[3-9] (anos|years)/.test(text);
  if (partTime) score += 20;
  if (junior) score += 15;
  if (senior) score -= 30;
  if (/cordoba|remot|argentina/.test(normalize(job.location || ''))) score += 5;
  if (/(analista|analyst|qa|tester|test|soporte|support|help ?desk|junior|trainee|pasant|intern|desarrollador|developer|full ?stack|scrum|project)/.test(normalize(job.title))) score += 10;
  const ubicacionOk = openToArgentina(job.location) && !/\b(chile|peru|colombia|mexico|uruguay|espana|spain)\b/.test(normalize(job.location || ''));
  if (!ubicacionOk) score -= 40;
  score = Math.max(0, Math.min(100, score));
  return {
    score,
    recomendacion: score >= 65 ? 'postularme' : score >= 45 ? 'quizas' : 'no',
    resumen: (job.description || '').slice(0, 280),
    jornada: partTime ? 'part time' : 'no especifica',
    modalidad: /remot/.test(text) ? 'remoto' : 'no especifica',
    seniority: junior ? 'junior' : senior ? 'senior' : 'no especifica',
    ubicacion_compatible: ubicacionOk,
    cumple,
    faltan: [],
    excluyentes_no_cumplidos: [],
    palabras_clave: cumple.slice(0, 15),
    idioma: /\b(the|and|with|you)\b/.test(text) ? 'en' : 'es',
    metodo: 'palabras clave (sin IA)',
  };
}
