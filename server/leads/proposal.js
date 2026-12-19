// Borrador de propuesta personalizada para un negocio. Es solo un borrador: el envío lo hacés vos, uno por uno.
import { askJSON } from '../ai.js';
import { config } from '../config.js';

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['idioma', 'asunto', 'mensaje', 'mensaje_whatsapp', 'mejoras', 'brief_rediseno'],
  properties: {
    idioma: { type: 'string', enum: ['es', 'en'] },
    asunto: { type: 'string' },
    mensaje: { type: 'string', description: 'Mail breve (máx. 150 palabras), cercano y concreto' },
    mensaje_whatsapp: { type: 'string', description: 'Versión corta para WhatsApp o Instagram (máx. 60 palabras)' },
    mejoras: { type: 'array', items: { type: 'string' }, description: '3 mejoras concretas basadas en la auditoría' },
    brief_rediseno: { type: 'array', items: { type: 'string' }, description: '5-7 puntos para el boceto del rediseño (estructura, secciones, estilo)' },
  },
};

const SYSTEM = `Ayudás a una desarrolladora web freelance de Córdoba, Argentina, que arma tiendas online y webs a medida
para tiendas de ropa (alternativa a Tiendanube: más personalizada y con gestión de stock).
Escribís borradores de primer contacto, uno por negocio, honestos y sin exagerar:
- Mencioná 1 o 2 hallazgos reales de la auditoría, con tacto (nunca "tu web es mala").
- Nada de promesas de ventas ni números inventados. Nada de urgencia falsa.
- Cerrá ofreciendo mostrar un boceto gratis, sin compromiso.
- Si el negocio está en Argentina, usá español rioplatense con "vos". Si está en otro país de habla hispana, español neutro. Si está en un país de habla inglesa, inglés.
- Firmá como "Jazmin".`;

export async function draftProposal(lead, audit) {
  const prompt = `NEGOCIO:\nNombre: ${lead.name}\nDirección: ${lead.address}\nWeb: ${lead.website || '(no tiene)'}\nRating Google: ${lead.rating ?? '-'} (${lead.reviews ?? 0} reseñas)\n\nAUDITORÍA:\nHallazgos: ${JSON.stringify(audit?.findings || [])}\nDatos: ${JSON.stringify(audit?.facts || {})}`;
  return askJSON({ model: config.modelSmart, system: SYSTEM, prompt, schema: SCHEMA, maxTokens: 1500 });
}
