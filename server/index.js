import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import cron from 'node-cron';
import { config, hasAI, hasPlaces } from './config.js';
import { db, usingTurso, getSettings, saveSettings, parseJSON, now } from './db.js';
import { getProfile, saveProfile } from './profile.js';
import { runJobSearch, analyzeOne, state } from './jobs/pipeline.js';
import { tailorCV, renderPDF } from './jobs/cv.js';
import { runLeadSearch, auditOne, proposalFor, leadState } from './leads/pipeline.js';
import { dedupeKey } from './util.js';
import { checkInbox, inboxDir, receiveItems } from './jobs/inbox.js';
import { cloud, publicUrl, mobileEnabled, listenHost, allowedHost, allowedOrigin, isAuthed, isLocal, login, logout, mobileInfo, printMobileHelp } from './mobile.js';

const app = express();
// En internet, Render pasa la dirección real del visitante en X-Forwarded-For (confiamos solo en su salto).
if (cloud) app.set('trust proxy', 1);
const wrap = (fn) => (req, res) => Promise.resolve().then(() => fn(req, res)).catch((e) => res.status(400).json({ error: e.message }));
app.use(express.json({ limit: '3mb' }));

// Solo se responde a los nombres de tu compu (bloquea páginas web que intenten hacerse pasar por ella).
app.use((req, res, next) => {
  if (!allowedHost(req.get('host'))) return res.status(403).json({ error: 'Pedido rechazado: dirección desconocida.' });
  next();
});

// Solo el propio dashboard puede cambiar datos: si un pedido viene desde otra página web abierta en tu navegador, se rechaza.
app.use((req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin && !allowedOrigin(origin, req.get('host'))) {
    return res.status(403).json({ error: 'Pedido rechazado: viene de otro sitio.' });
  }
  next();
});

// ---------- Acceso desde el celular ----------
app.get('/api/health', (req, res) => res.json({ ok: true }));
app.get('/api/session', (req, res) => res.json({ ok: isAuthed(req), local: isLocal(req), mobile: mobileEnabled, cloud }));
app.post('/api/login', login);
app.post('/api/logout', logout);
// Desde tu compu, sin código. Desde cualquier otro aparato, solo con la cookie del código.
app.use('/api', (req, res, next) => (isAuthed(req) ? next() : res.status(401).json({ error: 'Falta el código de acceso.' })));
// El código y el QR solo se muestran en la compu.
app.get('/api/mobile', wrap(async (req, res) => {
  if (!isLocal(req)) return res.status(403).json({ error: 'Esto solo se ve desde la compu.' });
  res.json(await mobileInfo());
}));

const JOB_STATUSES = ['nuevo', 'me interesa', 'postulada', 'entrevista', 'descartado'];
const LEAD_STATUSES = ['nuevo', 'contactado', 'respondió', 'cliente', 'descartado'];

const jobOut = (j) => j && ({ ...j, analysis: parseJSON(j.analysis) });
const leadOut = (l) => l && ({ ...l, audit: parseJSON(l.audit), proposal: parseJSON(l.proposal) });

const getJob = (id) => db.get('SELECT * FROM jobs WHERE id = ?', id);
const getLead = (id) => db.get('SELECT * FROM leads WHERE id = ?', id);

// ---------- Estado ----------
app.get('/api/status', wrap(async (req, res) => {
  const lastRuns = (await db.all('SELECT * FROM runs ORDER BY id DESC LIMIT 10')).map((r) => ({ ...r, summary: parseJSON(r.summary) }));
  const counts = Object.fromEntries((await db.all('SELECT status, COUNT(*) n FROM jobs GROUP BY status')).map((r) => [r.status, r.n]));
  res.json({
    ai: hasAI(), places: hasPlaces(), leadsSource: hasPlaces() ? 'Google Maps' : 'OpenStreetMap', cron: cloud ? 'todos los días a las 8 (la dispara GitHub)' : config.cron,
    jobs: { running: state.running, step: state.step, lastError: state.lastError, counts },
    leads: { running: leadState.running, step: leadState.step },
    lastRuns,
  });
}));

// ---------- Empleos ----------
app.get('/api/jobs', wrap(async (req, res) => {
  const { status, minScore = 0, q = '', source } = req.query;
  let sql = 'SELECT id, source, title, company, location, remote, url, published_at, fetched_at, status, score, analysis, cv_file, notes FROM jobs WHERE COALESCE(score, 0) >= ?';
  const args = [Number(minScore) || 0];
  if (status) { sql += ' AND status = ?'; args.push(String(status)); } else { sql += " AND status != 'descartado'"; }
  if (source) { sql += ' AND source = ?'; args.push(String(source)); }
  if (q) { sql += ' AND (title LIKE ? OR company LIKE ?)'; args.push(`%${q}%`, `%${q}%`); }
  sql += ' ORDER BY score IS NULL, score DESC, fetched_at DESC LIMIT 300';
  res.json((await db.all(sql, ...args)).map(jobOut));
}));

app.get('/api/jobs/:id', wrap(async (req, res) => {
  const j = await getJob(req.params.id);
  if (!j) return res.status(404).json({ error: 'No existe ese aviso' });
  res.json(jobOut(j));
}));

app.patch('/api/jobs/:id', wrap(async (req, res) => {
  const { status, notes } = req.body;
  if (status && !JOB_STATUSES.includes(status)) throw new Error('Estado inválido');
  const r = await db.run('UPDATE jobs SET status = COALESCE(?, status), notes = COALESCE(?, notes) WHERE id = ?', status ?? null, notes ?? null, req.params.id);
  if (!r.changes) return res.status(404).json({ error: 'No existe ese aviso' });
  res.json(jobOut(await getJob(req.params.id)));
}));

app.post('/api/jobs/run', (req, res) => {
  if (state.running) return res.status(409).json({ error: 'Ya hay una búsqueda en curso' });
  runJobSearch().catch((e) => console.error('[empleos]', e.message));
  res.json({ started: true });
});

// Cargar a mano un aviso de LinkedIn, Bumeran, Indeed, etc. (pegando el texto).
app.post('/api/jobs/manual', wrap(async (req, res) => {
  const { title, company = '', url = '', location = '', description } = req.body;
  if (!title || !description) throw new Error('Necesito al menos el título y el texto del aviso.');
  if (url && !/^https?:\/\//i.test(url)) throw new Error('El link tiene que empezar con http:// o https://');
  const id = `manual:${Date.now()}`;
  await db.run(`INSERT INTO jobs (id, source, title, company, location, remote, url, description, fetched_at, dedupe_key)
    VALUES (?, 'manual', ?, ?, ?, ?, ?, ?, ?, ?)`,
  id, title, company, location, /remot/i.test(location) ? 1 : 0, url, description, now(), dedupeKey(title, company));
  await analyzeOne(await getJob(id));
  res.json(jobOut(await getJob(id)));
}));

app.post('/api/jobs/:id/analyze', wrap(async (req, res) => {
  const job = await getJob(req.params.id);
  if (!job) return res.status(404).json({ error: 'No existe ese aviso' });
  await analyzeOne(job);
  res.json(jobOut(await getJob(job.id)));
}));

app.post('/api/jobs/:id/cv', wrap(async (req, res) => {
  const job = jobOut(await getJob(req.params.id));
  if (!job) return res.status(404).json({ error: 'No existe ese aviso' });
  const profile = await getProfile();
  const cv = await tailorCV(job, job.analysis, profile);
  const file = await renderPDF(cv, profile, `CV ${profile.nombre} ${job.company || ''} ${job.title}`);
  await db.run('UPDATE jobs SET cv_file = ? WHERE id = ?', file, job.id);
  res.json({ file, descartadas: cv.descartadas, cv });
}));

app.get('/api/cvs/:file', wrap(async (req, res) => {
  const file = path.basename(req.params.file); // evita salir de la carpeta
  if (!file.endsWith('.pdf')) return res.status(404).json({ error: 'No existe ese CV' });
  const row = await db.get('SELECT pdf FROM cvs WHERE file = ?', file);
  if (row) {
    res.set('Content-Type', 'application/pdf');
    res.attachment(file);
    return res.send(Buffer.from(row.pdf));
  }
  // CVs armados antes de esta versión: quedaron solo en data/cvs.
  const full = path.join(config.dataDir, 'cvs', file);
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'No existe ese CV' });
  res.download(full);
}));

// ---------- Clientes (agencia) ----------
app.get('/api/leads', wrap(async (req, res) => {
  const { status, search } = req.query;
  let sql = 'SELECT * FROM leads WHERE ';
  const args = [];
  if (status) { sql += 'status = ?'; args.push(String(status)); } else sql += "status != 'descartado'";
  if (search) { sql += ' AND search_query = ?'; args.push(String(search)); }
  sql += ' ORDER BY opportunity IS NULL, opportunity DESC, created_at DESC';
  res.json((await db.all(sql, ...args)).map(leadOut));
}));

// Búsquedas hechas (para filtrar la lista por "peluquerías en Córdoba", etc.), la más nueva primero.
app.get('/api/leads/searches', wrap(async (req, res) => {
  res.json(await db.all(`SELECT search_query AS query, COUNT(*) AS n, MAX(created_at) AS last FROM leads
    WHERE search_query IS NOT NULL AND search_query != '' GROUP BY search_query ORDER BY last DESC`));
}));

app.post('/api/leads/run', (req, res) => {
  if (leadState.running) return res.status(409).json({ error: 'Ya hay una búsqueda de clientes en curso' });
  const queries = Array.isArray(req.body?.queries) ? req.body.queries.filter((q) => typeof q === 'string' && q.trim()) : null;
  runLeadSearch(queries).catch((e) => console.error('[clientes]', e.message));
  res.json({ started: true });
});

app.post('/api/leads/manual', wrap(async (req, res) => {
  const { name, website = '', address = '' } = req.body;
  if (!name) throw new Error('Falta el nombre del negocio.');
  if (website && !/^https?:\/\//i.test(website)) throw new Error('La web tiene que empezar con http:// o https://');
  const id = `manual:${Date.now()}`;
  await db.run('INSERT INTO leads (id, name, address, website, created_at) VALUES (?, ?, ?, ?, ?)', id, name, address, website, now());
  await auditOne(await getLead(id));
  res.json(leadOut(await getLead(id)));
}));

app.post('/api/leads/:id/audit', wrap(async (req, res) => {
  const lead = await getLead(req.params.id);
  if (!lead) return res.status(404).json({ error: 'No existe ese negocio' });
  await auditOne(lead);
  res.json(leadOut(await getLead(lead.id)));
}));

app.post('/api/leads/:id/proposal', wrap(async (req, res) => {
  const lead = await getLead(req.params.id);
  if (!lead) return res.status(404).json({ error: 'No existe ese negocio' });
  await proposalFor(lead);
  res.json(leadOut(await getLead(lead.id)));
}));

app.patch('/api/leads/:id', wrap(async (req, res) => {
  const { status, notes } = req.body;
  if (status && !LEAD_STATUSES.includes(status)) throw new Error('Estado inválido');
  const r = await db.run('UPDATE leads SET status = COALESCE(?, status), notes = COALESCE(?, notes) WHERE id = ?', status ?? null, notes ?? null, req.params.id);
  if (!r.changes) return res.status(404).json({ error: 'No existe ese negocio' });
  res.json(leadOut(await getLead(req.params.id)));
}));

// Borra los avisos que nunca tocaste (estado "nuevo" o "descartado" y sin notas). Los que marcaste se conservan.
app.post('/api/jobs/clear-untouched', wrap(async (req, res) => {
  if (state.running) throw new Error('Esperá a que termine la búsqueda en curso.');
  const r = await db.run("DELETE FROM jobs WHERE status IN ('nuevo', 'descartado') AND (notes IS NULL OR notes = '') AND cv_file IS NULL");
  res.json({ borrados: Number(r.changes) });
}));

// ---------- Configuración y perfil ----------
app.get('/api/settings', wrap(async (req, res) => res.json(await getSettings())));
app.put('/api/settings', wrap(async (req, res) => {
  const s = req.body || {};
  if (s.excludeTitle) new RegExp(s.excludeTitle); // valida la expresión
  res.json(await saveSettings(s));
}));
app.get('/api/profile', wrap(async (req, res) => res.json(await getProfile())));
app.put('/api/profile', wrap(async (req, res) => res.json(await saveProfile(req.body))));

// La tarea programada de Claude manda acá los avisos que encontró (mismo formato que los archivos de la bandeja).
app.post('/api/inbox', wrap(async (req, res) => res.json(await receiveItems(req.body?.avisos ?? req.body?.jobs))));
app.post('/api/inbox/check', wrap(async (req, res) => res.json((await checkInbox()) || { archivos: [] })));

// ---------- Dashboard ----------
const dist = path.join(config.root, 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// Errores no previstos: respuesta JSON sin detalles internos.
app.use((err, req, res, next) => {
  console.error('[error]', err.message);
  res.status(err.status || 500).json({ error: err.status === 400 ? 'Pedido inválido' : 'Error interno' });
});

if (!cloud) {
  // Bandeja de entrada: revisa cada minuto si llegaron avisos nuevos (por ejemplo, de la tarea programada de Claude).
  const inboxTick = () => checkInbox().then((s) => s && console.log('[bandeja]', JSON.stringify(s))).catch((e) => console.error('[bandeja]', e.message));
  setTimeout(inboxTick, 3000);
  setInterval(inboxTick, 60 * 1000);

  // Búsqueda automática diaria mientras el servidor esté prendido.
  // En internet no sirve (la app se duerme): ahí la dispara GitHub (.github/workflows/busqueda-diaria.yml).
  if (cron.validate(config.cron)) {
    cron.schedule(config.cron, () => {
      if (!state.running) runJobSearch().then((s) => console.log('[cron] búsqueda lista', s)).catch((e) => console.error('[cron]', e.message));
    });
  }
}

// Sin ACCESO_CELULAR solo escucha en tu compu (127.0.0.1): nadie de tu red puede entrar.
app.listen(config.port, listenHost, () => {
  console.log(cloud ? `\n  Laburo Agent corriendo en ${publicUrl()}` : `\n  Laburo Agent corriendo en http://localhost:${config.port}`);
  console.log(`  Datos: ${usingTurso ? 'Turso (en la nube)' : 'data/laburo.db (en esta compu)'}`);
  if (cloud && !usingTurso) console.warn('  ¡OJO! Estás en internet sin TURSO_DATABASE_URL: los datos se borran cada vez que la app se duerme.');
  console.log(`  IA: ${hasAI() ? 'activada' : 'sin API key (puntaje por palabras clave)'} · Google Places: ${hasPlaces() ? 'activado' : 'sin clave'}`);
  if (cloud) {
    console.log('  Búsqueda automática: la dispara GitHub todos los días a las 8 (.github/workflows/busqueda-diaria.yml)\n');
  } else {
    console.log(`  Búsqueda automática: "${config.cron}"`);
    console.log(`  Bandeja de entrada: ${inboxDir}\n`);
  }
  printMobileHelp().catch(() => {});
});
