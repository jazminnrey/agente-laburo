import Anthropic from '@anthropic-ai/sdk';
import { config, hasAI } from './config.js';

let client = null;
const getClient = () => {
  if (!hasAI()) throw new Error('Falta ANTHROPIC_API_KEY en el archivo .env');
  client ??= new Anthropic({ apiKey: config.anthropicKey });
  return client;
};

// Pide a Claude una respuesta JSON que cumple el esquema dado (structured outputs).
export async function askJSON({ model, system, prompt, schema, maxTokens = 2000 }) {
  const res = await getClient().messages.create({
    model,
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content: prompt }],
    output_config: { format: { type: 'json_schema', schema } },
  });
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`La IA devolvió algo que no es JSON: ${text.slice(0, 200)}`);
  }
}

// Recorta textos largos para no gastar de más.
export const clip = (s = '', n = 6000) => (s.length > n ? s.slice(0, n) + '\n[...recortado]' : s);
