// Busca negocios con la API de Google Places (Text Search, versión nueva).
// Necesita GOOGLE_API_KEY con "Places API (New)" habilitada. Google da crédito mensual gratis,
// pero cobra por búsqueda: por eso no corre sola, se dispara desde el dashboard.
import { config } from '../config.js';
import { fetchWithTimeout } from '../util.js';

const FIELDS = [
  'places.id', 'places.displayName', 'places.formattedAddress', 'places.websiteUri',
  'places.nationalPhoneNumber', 'places.rating', 'places.userRatingCount', 'places.googleMapsUri', 'places.businessStatus',
].join(',');

export async function searchPlaces(textQuery, max = 20) {
  if (!config.googleKey) throw new Error('Falta GOOGLE_API_KEY en el archivo .env');
  const res = await fetchWithTimeout('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': config.googleKey, 'X-Goog-FieldMask': FIELDS },
    body: JSON.stringify({ textQuery, languageCode: 'es', pageSize: Math.min(max, 20) }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Google Places: ${data.error?.message || res.status}`);
  return (data.places || [])
    .filter((p) => p.businessStatus !== 'CLOSED_PERMANENTLY')
    .map((p) => ({
      id: `place:${p.id}`,
      name: p.displayName?.text || 'Sin nombre',
      address: p.formattedAddress || '',
      phone: p.nationalPhoneNumber || '',
      website: p.websiteUri || '',
      maps_url: p.googleMapsUri || '',
      rating: p.rating ?? null,
      reviews: p.userRatingCount ?? null,
    }));
}
