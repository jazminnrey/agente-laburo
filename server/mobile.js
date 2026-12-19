// Acceso desde el celular.
//
// Por defecto el agente solo escucha en tu compu (127.0.0.1). Con ACCESO_CELULAR=si en el .env también
// escucha en tu red de casa, y cualquier pedido que no venga de tu propia compu tiene que traer la cookie
// que se obtiene con el código secreto (o escaneando el QR que aparece en la consola y en Configuración).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { config } from './config.js';

// En internet (Render u otro hosting con URL_PUBLICA) siempre se pide el código, venga de donde venga.
const publicHost = process.env.RENDER_EXTERNAL_HOSTNAME
  || (process.env.URL_PUBLICA ? new URL(process.env.URL_PUBLICA).host : '');
export const cloud = Boolean(publicHost);
export const publicUrl = () => `https://${publicHost}`;
export const mobileEnabled = cloud || /^(1|si|sí|true|yes)$/i.test((process.env.ACCESO_CELULAR || '').trim());
export const listenHost = mobileEnabled ? '0.0.0.0' : '127.0.0.1';

const COOKIE = 'laburo_acceso';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sin letras que se confunden (I, L, O, 0, 1)
const codeFile = path.join(config.dataDir, 'codigo-celular.txt');

const normalizeCode = (c = '') => String(c).toUpperCase().replace(/[^A-Z0-9]/g, '');

function loadCode() {
  if (cloud) {
    const c = normalizeCode(process.env.CODIGO_CELULAR);
    if (c.length < 12) {
      throw new Error('En internet hace falta la variable CODIGO_CELULAR con al menos 12 letras o números (es la contraseña para entrar).');
    }
    return c;
  }
  if (process.env.CODIGO_CELULAR) return normalizeCode(process.env.CODIGO_CELULAR);
  if (fs.existsSync(codeFile)) {
    const c = normalizeCode(fs.readFileSync(codeFile, 'utf8'));
    if (c.length >= 8) return c;
  }
  const bytes = crypto.randomBytes(10);
  const c = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
  fs.writeFileSync(codeFile, `${c}\n`, { mode: 0o600 });
  return c;
}

const code = mobileEnabled ? loadCode() : '';
// Lo que guarda la cookie: derivado del código, así cambiar el código cierra la sesión en todos los celulares.
const token = code ? crypto.createHmac('sha256', code).update('laburo-agent celular').digest('hex') : '';
export const prettyCode = code.replace(/(.{5})(?=.)/g, '$1-');

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

export const isLocal = (req) => !cloud && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);

const PRIVATE_IP = /^(10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+)$/;
const hostName = (host = '') => host.replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase();

// Nombres con los que se puede llamar al agente. Cualquier otro (por ejemplo, una página web que intenta
// apuntar su dominio a tu compu) se rechaza.
export function allowedHost(host) {
  const h = hostName(host);
  if (['localhost', '127.0.0.1', '::1'].includes(h)) return true;
  if (cloud) return h === publicHost.toLowerCase();
  if (!mobileEnabled) return false;
  return PRIVATE_IP.test(h) || h.endsWith('.ts.net');
}

export function allowedOrigin(origin, host) {
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  if (cloud) return origin === publicUrl();
  try {
    const u = new URL(origin);
    return mobileEnabled && u.host === host && allowedHost(host);
  } catch { return false; }
}

const readCookie = (req, name) => {
  for (const part of (req.get('cookie') || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return '';
};

// También acepta "Authorization: Bearer <código>", para la búsqueda diaria de GitHub o la tarea programada de Claude.
const bearer = (req) => normalizeCode((req.get('authorization') || '').replace(/^Bearer\s+/i, ''));
export const isAuthed = (req) => isLocal(req)
  || (mobileEnabled && (safeEqual(readCookie(req, COOKIE), token) || (Boolean(req.get('authorization')) && safeEqual(bearer(req), code))));

// Pocos intentos por dirección: 8 errores seguidos bloquean esa dirección 15 minutos.
// Y en total: más de 40 errores en una hora (de cualquier lado) bloquean el ingreso una hora.
const attempts = new Map();
const LOCK_MS = 15 * 60 * 1000;
const allFails = { fails: 0, since: Date.now(), until: 0 };

export function login(req, res) {
  if (!mobileEnabled) return res.status(400).json({ error: 'El acceso desde el celular está apagado.' });
  const ip = req.ip || req.socket.remoteAddress;
  const a = attempts.get(ip) || { fails: 0, until: 0 };
  if (a.until > Date.now() || allFails.until > Date.now()) return res.status(429).json({ error: 'Demasiados intentos. Probá de nuevo más tarde.' });
  if (!safeEqual(normalizeCode(req.body?.codigo), code)) {
    if (Date.now() - allFails.since > 60 * 60 * 1000) { allFails.fails = 0; allFails.since = Date.now(); }
    allFails.fails += 1;
    if (allFails.fails > 40) allFails.until = Date.now() + 60 * 60 * 1000;
    if (attempts.size > 5000) attempts.clear();
    a.fails += 1;
    if (a.fails >= 8) { a.fails = 0; a.until = Date.now() + LOCK_MS; }
    attempts.set(ip, a);
    return res.status(401).json({ error: cloud ? 'Ese código no es.' : 'Ese código no es. Fijate en Configuración, en la compu.' });
  }
  attempts.delete(ip);
  const secure = req.get('x-forwarded-proto') === 'https' || req.secure ? '; Secure' : '';
  res.set('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${60 * 60 * 24 * 365}${secure}`);
  res.json({ ok: true });
}

export function logout(req, res) {
  res.set('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
  res.json({ ok: true });
}

// Direcciones de la compu en la red de casa (Wi-Fi o cable), para abrir desde el celular.
export function lanUrls() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) {
      if (i.family === 'IPv4' && !i.internal && PRIVATE_IP.test(i.address)) out.push(`http://${i.address}:${config.port}`);
    }
  }
  // Primero las de casa típicas (192.168.x.x), después el resto.
  return out.sort((a, b) => Number(!a.includes('//192.168.')) - Number(!b.includes('//192.168.')));
}

const linkWithCode = (base) => `${base}/?codigo=${code}`;

export async function mobileInfo() {
  if (!mobileEnabled) return { enabled: false };
  const urls = lanUrls();
  const main = urls[0];
  return {
    enabled: true,
    code: prettyCode,
    urls,
    qr: main ? await QRCode.toString(linkWithCode(main), { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }) : null,
  };
}

export async function printMobileHelp() {
  if (!mobileEnabled || cloud) return;
  const urls = lanUrls();
  if (!urls.length) {
    console.log('  Celular: no encontré tu compu en una red de casa. ¿Está conectada al Wi-Fi?\n');
    return;
  }
  console.log('  Desde el celular (mismo Wi-Fi): escaneá este QR con la cámara');
  console.log(await QRCode.toString(linkWithCode(urls[0]), { type: 'terminal', small: true }));
  console.log(`  o abrí ${urls[0]} y escribí el código ${prettyCode}`);
  console.log('  (el código y el QR también están en Configuración, en la compu)\n');
}
