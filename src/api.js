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

// Running from "npm run dev" on this computer, or from a deployed site (e.g. Vercel)?
const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
const WRONG_SERVER = LOCAL
  ? "The Family Lineage server isn't answering — another program replied instead. "
    + 'Start the app with "npm run dev" in the lineagetreeapp folder, and check nothing else is using its port (3001).'
  : "The Family Lineage server isn't set up on this site yet (its /api address isn't answering). "
    + 'Check that the deployment includes api/index.js and vercel.json.';
const NO_SERVER = LOCAL
  ? 'Cannot reach the Family Lineage server. Start the app with "npm run dev" in the lineagetreeapp folder.'
  : "The Family Lineage server isn't responding right now. Please try again in a moment.";
const TOO_LARGE = 'That photo is too large to upload. Please choose a smaller image (under about 4 MB).';

/** Turn a fetch Response into data, or a clear ApiError. */
async function handle(res, token, fallback) {
  if (!res.headers.get('X-Lineage-Api')) {
    // not our API: the hosting platform refused the upload (413), the server couldn't be reached (5xx),
    // or a different program answered (e.g. 404)
    if (res.status === 413) throw new ApiError(TOO_LARGE, 413);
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
