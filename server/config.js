import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.resolve(root, process.env.DATA_DIR || 'data');
fs.mkdirSync(path.join(dataDir, 'cvs'), { recursive: true });

export const config = {
  root,
  dataDir,
  port: Number(process.env.PORT || 3001),
  anthropicKey: process.env.ANTHROPIC_API_KEY || '',
  // Modelo rápido y barato para puntuar avisos; modelo más fuerte para CVs y propuestas.
  modelFast: process.env.MODEL_FAST || 'claude-haiku-5-5',
  modelSmart: process.env.MODEL_SMART || 'claude-sonnet-5-5',
  googleKey: process.env.GOOGLE_API_KEY || '',
  pagespeedKey: process.env.PAGESPEED_API_KEY || process.env.GOOGLE_API_KEY || '',
  // Por defecto: todos los días a las 8:00 (hora de tu compu).
  cron: process.env.CRON_SCHEDULE || '0 8 * * *',
  userAgent: 'laburo-agent/1.0 (busqueda personal de empleo)',
};

export const hasAI = () => Boolean(config.anthropicKey);
export const hasPlaces = () => Boolean(config.googleKey);
