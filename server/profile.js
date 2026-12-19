import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { db, usingTurso } from './db.js';

// En tu compu el perfil vive en data/profile.json. En internet (Turso) se guarda en la base.
// La primera vez se usa el de data/profile.json si existe, o el de ejemplo.
const userFile = path.join(config.dataDir, 'profile.json');
const seedFile = path.join(config.root, 'server', 'profile.example.json');

const readSeed = () => JSON.parse(fs.readFileSync(fs.existsSync(userFile) ? userFile : seedFile, 'utf8'));

export async function getProfile() {
  if (usingTurso) {
    const row = await db.get('SELECT value FROM settings WHERE key = ?', 'profile');
    if (row) return JSON.parse(row.value);
    const seed = readSeed();
    await db.run('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', 'profile', JSON.stringify(seed));
    return seed;
  }
  if (!fs.existsSync(userFile)) fs.copyFileSync(seedFile, userFile);
  return JSON.parse(fs.readFileSync(userFile, 'utf8'));
}

export async function saveProfile(profile) {
  if (!profile || typeof profile !== 'object' || !profile.nombre || !profile.habilidades) {
    throw new Error('El perfil necesita al menos "nombre" y "habilidades".');
  }
  if (usingTurso) {
    await db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', 'profile', JSON.stringify(profile));
  } else {
    fs.writeFileSync(userFile, JSON.stringify(profile, null, 2));
  }
  return profile;
}

// Todas las habilidades en una lista plana, para controlar que la IA no invente ninguna.
export function allSkills(profile) {
  const fromGroups = Object.values(profile.habilidades || {}).flat();
  const fromProjects = (profile.proyectos || []).flatMap((p) => p.stack || []);
  return [...new Set([...fromGroups, ...fromProjects])];
}
