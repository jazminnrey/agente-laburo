import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

// El perfil editable vive en data/profile.json. La primera vez se copia el de ejemplo.
const userFile = path.join(config.dataDir, 'profile.json');
const seedFile = path.join(config.root, 'server', 'profile.example.json');

export function getProfile() {
  if (!fs.existsSync(userFile)) fs.copyFileSync(seedFile, userFile);
  return JSON.parse(fs.readFileSync(userFile, 'utf8'));
}

export function saveProfile(profile) {
  if (!profile || typeof profile !== 'object' || !profile.nombre || !profile.habilidades) {
    throw new Error('El perfil necesita al menos "nombre" y "habilidades".');
  }
  fs.writeFileSync(userFile, JSON.stringify(profile, null, 2));
  return profile;
}

// Todas las habilidades en una lista plana, para controlar que la IA no invente ninguna.
export function allSkills(profile) {
  const fromGroups = Object.values(profile.habilidades || {}).flat();
  const fromProjects = (profile.proyectos || []).flatMap((p) => p.stack || []);
  return [...new Set([...fromGroups, ...fromProjects])];
}
