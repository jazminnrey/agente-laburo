async function call(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  // Desde el celular, si se perdió el acceso, la app vuelve a pedir el código.
  if (res.status === 401 && !url.startsWith('/api/login')) window.dispatchEvent(new Event('laburo:sin-acceso'));
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

export const api = {
  get: (u) => call('GET', u),
  post: (u, b) => call('POST', u, b || {}),
  patch: (u, b) => call('PATCH', u, b),
  put: (u, b) => call('PUT', u, b),
};

export const enc = encodeURIComponent;
