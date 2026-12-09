const TOKEN_KEY = 'lineage_token';

export const getToken = () => {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
};
export const setToken = (t) => {
  try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
};

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const WRONG_SERVER =
  "The Family Lineage server isn't answering — another program replied instead. "
  + 'Start the app with "npm run dev" in the lineagetreeapp folder, and check nothing else is using its port (3001).';
const NO_SERVER = 'Cannot reach the Family Lineage server. Start the app with "npm run dev" in the lineagetreeapp folder.';

/** Turn a fetch Response into data, or a clear ApiError. */
async function handle(res, token, fallback) {
  if (!res.headers.get('X-Lineage-Api')) {
    // not our API: the proxy couldn't reach it (5xx) or a different program answered (e.g. 404)
    throw new ApiError(res.status >= 500 ? NO_SERVER : WRONG_SERVER, res.status);
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) window.dispatchEvent(new Event('lineage:unauthorized'));
  if (!res.ok) throw new ApiError(data.error || `${fallback} (${res.status})`, res.status);
  return data;
}

export async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError(NO_SERVER, 0);
  }
  return handle(res, token, 'Request failed');
}

/** Upload a file/blob as the raw request body (used for background photos). */
export async function apiUpload(path, blob, { method = 'POST' } = {}) {
  const headers = { 'Content-Type': blob.type || 'application/octet-stream' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: blob });
  } catch {
    throw new ApiError(NO_SERVER, 0);
  }
  return handle(res, token, 'Upload failed');
}
