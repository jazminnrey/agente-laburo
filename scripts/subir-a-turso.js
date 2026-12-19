// Copia los datos de tu compu (data/laburo.db, data/profile.json y data/cvs) a la base Turso.
// Uso: poné TURSO_DATABASE_URL y TURSO_AUTH_TOKEN en el .env y corré  npm run subir-a-turso
// No borra nada: lo que ya esté en Turso con el mismo id se deja como está.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

if (!process.env.TURSO_DATABASE_URL) {
  console.error('Falta TURSO_DATABASE_URL (y TURSO_AUTH_TOKEN) en el .env.');
  process.exit(1);
}

const { config } = await import('../server/config.js');
const { db } = await import('../server/db.js'); // con TURSO_DATABASE_URL, esto es Turso (y crea las tablas)

const file = path.join(config.dataDir, 'laburo.db');
if (fs.existsSync(file)) {
  const local = new DatabaseSync(file, { readOnly: true });
  for (const table of ['jobs', 'leads', 'runs', 'settings']) {
    const rows = local.prepare(`SELECT * FROM ${table}`).all();
    let n = 0;
    for (const row of rows) {
      const cols = Object.keys(row);
      const sql = `INSERT OR IGNORE INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
      n += (await db.run(sql, ...cols.map((c) => row[c]))).changes;
    }
    console.log(`${table}: ${n} de ${rows.length} copiados`);
  }
} else {
  console.log('No hay data/laburo.db: no hay avisos ni clientes para copiar.');
}

const profileFile = path.join(config.dataDir, 'profile.json');
if (fs.existsSync(profileFile)) {
  const profile = fs.readFileSync(profileFile, 'utf8');
  JSON.parse(profile); // que sea JSON válido
  await db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', 'profile', profile);
  console.log('Perfil copiado.');
}

const cvDir = path.join(config.dataDir, 'cvs');
const pdfs = fs.existsSync(cvDir) ? fs.readdirSync(cvDir).filter((f) => f.endsWith('.pdf')) : [];
for (const f of pdfs) {
  await db.run('INSERT OR IGNORE INTO cvs (file, pdf, created_at) VALUES (?, ?, ?)', f, fs.readFileSync(path.join(cvDir, f)), new Date().toISOString());
}
console.log(`CVs: ${pdfs.length} copiados.`);
console.log('Listo. Acordate de sacar TURSO_DATABASE_URL del .env si querés seguir usando la base de tu compu.');
