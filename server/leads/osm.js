// Busca negocios en OpenStreetMap, gratis y sin clave: Nominatim encuentra la ciudad y Overpass
// trae los negocios de ese rubro dentro de ella. Se usa cuando no hay GOOGLE_API_KEY.
// Tiene menos negocios que Google Maps y casi nunca teléfono o reseñas, pero no cuesta nada.
// Reglas de uso: identificarse con un User-Agent y no hacer más de un pedido por segundo a Nominatim.
import { fetchWithTimeout, normalize, sleep } from '../util.js';

// Rubro (en palabras de una persona) → etiquetas de OpenStreetMap.
const RUBROS = [
  [/ropa|indumentaria|boutique|moda/, ['shop=clothes', 'shop=boutique', 'shop=fashion']],
  [/zapat|calzado/, ['shop=shoes']],
  [/peluquer|barber/, ['shop=hairdresser']],
  [/estetica|belleza|spa|unas|manicur/, ['shop=beauty', 'shop=cosmetics']],
  [/restaurant|resto\b|parrilla|comida/, ['amenity=restaurant', 'amenity=fast_food']],
  [/cafe|cafeteria|bar\b/, ['amenity=cafe', 'amenity=bar']],
  [/panader|confiter/, ['shop=bakery', 'shop=pastry', 'shop=confectionery']],
  [/heladeria|helado/, ['amenity=ice_cream']],
  [/gimnasio|gym|fitness/, ['leisure=fitness_centre', 'leisure=sports_centre']],
  [/veterinari/, ['amenity=veterinary']],
  [/mascota|pet ?shop/, ['shop=pet']],
  [/ferreter/, ['shop=hardware', 'shop=doityourself']],
  [/farmacia/, ['amenity=pharmacy']],
  [/libreria|libro/, ['shop=books', 'shop=stationery']],
  [/joyer|bijou/, ['shop=jewelry']],
  [/optica/, ['shop=optician']],
  [/florer|vivero/, ['shop=florist', 'shop=garden_centre']],
  [/mueble|deco/, ['shop=furniture', 'shop=interior_decoration']],
  [/inmobiliar/, ['office=estate_agent']],
  [/dentist|odontolog/, ['amenity=dentist']],
  [/abogad|estudio juridico/, ['office=lawyer']],
  [/contador|contable/, ['office=accountant']],
  [/taller|mecanic/, ['shop=car_repair']],
  [/hotel|hostel|alojamiento|cabaña/, ['tourism=hotel', 'tourism=hostel', 'tourism=guest_house']],
  [/almacen|despensa|kiosco|supermercado/, ['shop=convenience', 'shop=supermarket', 'shop=kiosk']],
  [/carniceria/, ['shop=butcher']],
  [/verduleria/, ['shop=greengrocer']],
  [/electro|celular|computacion|informatica/, ['shop=electronics', 'shop=mobile_phone', 'shop=computer']],
  [/juguet/, ['shop=toys']],
  [/deporte/, ['shop=sports']],
  [/lenceria/, ['shop=clothes']],
];

const UA = 'laburo-agent/1.0 (agente personal; busqueda de clientes, pocas consultas)';
// Servidores gratis de Overpass: si uno está lleno se prueba el siguiente.
const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

// "tienda de ropa en Córdoba, Argentina" → { rubro: 'tienda de ropa', lugar: 'Córdoba, Argentina' }
export function parseQuery(q) {
  const m = q.match(/^(.*?)\s+en\s+(.+)$/i);
  return m ? { rubro: m[1].trim(), lugar: m[2].trim() } : { rubro: q.trim(), lugar: 'Córdoba, Argentina' };
}

export function tagsFor(rubro) {
  const n = normalize(rubro);
  return RUBROS.find(([re]) => re.test(n))?.[1] || null;
}

async function nominatim(lugar, extra = '') {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=es${extra}&q=${encodeURIComponent(lugar)}`;
  const res = await fetchWithTimeout(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`OpenStreetMap no encontró la ciudad (error ${res.status}).`);
  return res.json();
}

async function findArea(lugar) {
  // Primero en Argentina (si no, "Córdoba" puede ser la de España); si no aparece, en todo el mundo.
  let list = await nominatim(lugar, '&countrycodes=ar');
  if (!list.length) { await sleep(1100); list = await nominatim(lugar); }
  // Preferimos ciudades o partidos (relaciones), que tienen límites para buscar adentro.
  const hit = list.find((p) => p.osm_type === 'relation' && /city|town|village|administrative|municipality/.test(`${p.addresstype} ${p.type}`))
    || list.find((p) => p.osm_type === 'relation');
  if (!hit) throw new Error(`No encontré "${lugar}" en OpenStreetMap. Probá con "ciudad, provincia".`);
  const [s, n, w, e] = hit.boundingbox.map(Number);
  return { areaId: 3600000000 + Number(hit.osm_id), nombre: hit.display_name, viewbox: `${w},${n},${e},${s}` };
}

const esc = (s) => s.replace(/[\\"]/g, '\\$&');

function buildQuery(areaId, rubro, tags, max) {
  const filters = tags
    ? tags.map((t) => { const [k, v] = t.split('='); return `nwr["${k}"="${v}"]["name"](area.a);`; })
    // Rubro sin traducción: negocios cuyo nombre lo contenga.
    : ['shop', 'amenity', 'office', 'craft'].map((k) => `nwr["${k}"]["name"~"${esc(rubro)}",i](area.a);`);
  return `[out:json][timeout:25];area(${areaId})->.a;(${filters.join('')});out center tags ${Math.max(max * 3, 60)};`;
}

// El servidor gratis de Overpass a veces está lleno (responde 429 o 5xx): se reintenta esperando cada vez más.
async function overpass(query) {
  let last = 0;
  const waits = [0, 0, 0, 6000];
  for (let i = 0; i < waits.length; i++) {
    if (waits[i]) await sleep(waits[i]);
    const res = await fetchWithTimeout(OVERPASS[i % OVERPASS.length], {
      method: 'POST',
      headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(query)}`,
    }, 30000).catch(() => null);
    // Ojo: cuando está lleno a veces responde 200 con una página de error en vez de datos.
    const text = res?.ok ? await res.text().catch(() => '') : '';
    try { if (text) return JSON.parse(text); } catch { /* página de error: probar otro */ }
    last = res ? (res.ok ? 'servidor lleno' : res.status) : 'sin respuesta';
    if (res && ![429, 502, 503, 504].includes(res.status) && i % OVERPASS.length === OVERPASS.length - 1) break;
  }
  throw new Error(`Los servidores de mapas están ocupados (${last}).`);
}

const street = (t) => [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ');

// Plan B cuando Overpass está lleno: el buscador de Nominatim también encuentra negocios por rubro
// dentro del recuadro de la ciudad (hasta 40 por rubro). Trae menos datos, pero casi siempre responde.
async function nominatimPlaces(area, rubro, tags) {
  const terms = tags ? tags.map((t) => `[${t}]`) : [rubro];
  const out = [];
  for (const q of terms) {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=40&bounded=1&extratags=1&addressdetails=1&accept-language=es&viewbox=${area.viewbox}&q=${encodeURIComponent(q)}`;
    const res = await fetchWithTimeout(url, { headers: { 'User-Agent': UA } });
    if (res.ok) {
      for (const p of await res.json()) {
        const a = p.address || {};
        out.push({
          type: p.osm_type, id: p.osm_id,
          tags: { ...(p.extratags || {}), name: p.name, 'addr:street': a.road, 'addr:housenumber': a.house_number, 'addr:city': a.city || a.town || a.village },
        });
      }
    }
    await sleep(1100); // límite de Nominatim: un pedido por segundo
  }
  return out;
}

export async function searchOSM(query, max = 20) {
  const { rubro, lugar } = parseQuery(query);
  const area = await findArea(lugar);
  await sleep(1100); // respetar el límite de Nominatim antes de seguir
  const tags = tagsFor(rubro);
  let elements;
  try {
    elements = (await overpass(buildQuery(area.areaId, rubro, tags, max))).elements || [];
  } catch (e) {
    console.warn('[clientes] Overpass no respondió, uso el buscador de Nominatim:', e.message);
    elements = await nominatimPlaces(area, rubro, tags);
    if (!elements.length) throw new Error(`${e.message} Probá de nuevo en un rato.`);
  }
  const lugarCorto = lugar.split(',')[0];

  const seen = new Set();
  const items = elements
    .filter((e) => e.tags?.name && !e.tags['disused:shop'])
    .filter((e) => !seen.has(`${e.type}/${e.id}`) && seen.add(`${e.type}/${e.id}`))
    .map((e) => {
      const t = e.tags;
      const ig = t['contact:instagram'] ? `instagram.com/${t['contact:instagram'].replace(/^@|^https?:\/\/(www\.)?instagram\.com\//i, '')}` : '';
      const raw = (t.website || t['contact:website'] || t.url || ig || '').trim();
      const website = !raw || /^https?:\/\//i.test(raw) ? raw : raw.includes('.') ? `https://${raw}` : '';
      return {
        id: `osm:${e.type}/${e.id}`,
        name: t.name,
        address: [street(t), t['addr:city'] || lugarCorto].filter(Boolean).join(', '),
        phone: t.phone || t['contact:phone'] || t['contact:whatsapp'] || t['contact:mobile'] || '',
        website,
        maps_url: `https://www.openstreetmap.org/${e.type}/${e.id}`,
        rating: null,
        reviews: null,
      };
    });
  // Primero los que no tienen web (más oportunidad), sin pasar del máximo.
  items.sort((a, b) => Number(Boolean(a.website)) - Number(Boolean(b.website)));
  return items.slice(0, max);
}
