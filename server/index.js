import './env.js';
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as db from './db.js';
import {
  MAX_BACKGROUND_BYTES, MAX_PHOTO_BYTES, dataUrlToImage, deleteImage, importImageFiles, saveImage, serveImage, sniffImage,
} from './media.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3001;
// login-session secret, read on first use (on Vercel it may come from the Turso token)
let SECRET;
const secret = () => (SECRET ??= db.getSecret());
const THEMES = ['classic', 'midnight', 'heritage', 'forest', 'ocean'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const app = express();
// lets the browser tell this app's API apart from some other program answering on the same port
app.use('/api', (req, res, next) => {
  res.set('X-Lineage-Api', '1');
  next();
});
// Connect to the database before handling any request. Locally this already happened at startup;
// on Vercel the function starts on demand, so the first request waits for it (once per instance).
let ready = null;
function ensureReady() {
  ready ??= startup().catch((err) => {
    ready = null; // try again on the next request
    throw err;
  });
  return ready;
}
app.use(['/api', '/media'], async (req, res, next) => {
  try {
    await ensureReady();
    next();
  } catch (err) {
    console.error('Startup failed:', db.explainError(err));
    res.set('X-Lineage-Api', '1');
    fail(res, 503, `The server can't reach its database: ${db.explainError(err)}`);
  }
});

app.use(express.json({ limit: '15mb' })); // generous: older clients may still send inline photos

// ── Helpers ────────────────────────────────────────────
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, createdAt: u.createdAt });
const signToken = (u) => jwt.sign({ sub: u.id }, secret(), { expiresIn: '7d' });
const fail = (res, status, error) => res.status(status).json({ error });

async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return fail(res, 401, 'Not signed in');
  let sub;
  try {
    ({ sub } = jwt.verify(token, secret()));
  } catch {
    return fail(res, 401, 'Session expired, please sign in again');
  }
  const user = await db.findUserById(sub); // database errors go to the error handler (500), not "signed out"
  if (!user) return fail(res, 401, 'Account not found');
  req.user = user;
  next();
}

/**
 * Optional "About you" details from sign-up. Returns { profile } or { error }.
 * birthDate "YYYY-MM-DD" (not in the future), short texts trimmed and capped.
 */
function cleanProfile(body = {}) {
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const profile = {
    birthDate: text(body.birthDate, 10),
    birthPlace: text(body.birthPlace, 120),
    notes: text(body.notes, 2000),
    familyName: text(body.familyName, 60),
    residenceCountry: text(body.residenceCountry, 10).toUpperCase(),
    residenceState: text(body.residenceState, 80),
  };
  if (profile.birthDate) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(profile.birthDate);
    const d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (!d || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3] || +m[1] < 1800) {
      return { error: 'Please enter a valid birthday' };
    }
    if (d.getTime() > Date.now()) return { error: 'Your birthday cannot be in the future' };
  }
  if (profile.residenceCountry && !/^[A-Z]{2}$/.test(profile.residenceCountry)) {
    return { error: 'Please choose a country from the list' };
  }
  if (!profile.residenceCountry) profile.residenceState = '';
  return { profile };
}

/** "Stevens" → "The Stevens Family"; "Stevens Family" stays as typed. */
const treeTitle = (familyName, name) => {
  if (!familyName) return `${name.split(' ')[0]}'s Family`;
  return /family$/i.test(familyName) ? familyName : `The ${familyName} Family`;
};

function starterTree(name, gender, profile = {}) {
  const rootId = crypto.randomUUID();
  return {
    title: treeTitle(profile.familyName, name),
    rootId,
    people: {
      [rootId]: {
        id: rootId, name, gender: gender === 'male' ? 'male' : 'female',
        birth: profile.birthDate ? Number(profile.birthDate.slice(0, 4)) : null,
        death: null, living: true,
        birthPlace: profile.birthPlace || '', notes: profile.notes || '', photo: null,
        fatherId: null, motherId: null, spouseId: null,
        ...(profile.birthDate ? { birthDate: profile.birthDate } : {}),
        ...(profile.residenceCountry
          ? { residenceCountry: profile.residenceCountry, residenceState: profile.residenceState }
          : {}),
      },
    },
  };
}

const MAX_PEOPLE = 5000;
function validTree(tree) {
  if (!tree || typeof tree !== 'object' || !tree.people || typeof tree.people !== 'object') return false;
  const entries = Object.entries(tree.people);
  if (entries.length > MAX_PEOPLE) return false;
  if (typeof tree.rootId !== 'string' || !tree.people[tree.rootId]) return false;
  return entries.every(([id, p]) => p && typeof p === 'object' && p.id === id && id.length <= 100);
}

// ── Health check (no sign-in): which database is in use, never any secrets ──
app.get('/api/health', async (req, res) => {
  const target = db.describeTarget();
  res.json({
    ok: true,
    database: target.startsWith('Turso') ? 'turso' : 'local file',
    host: target.startsWith('Turso') ? target.replace(/^Turso cloud database (\S+).*$/, '$1').replace(/^libsql:\/\//, '') : undefined,
    vercel: db.ON_VERCEL,
    images: await db.imageStats(),
  });
});

// ── Auth ───────────────────────────────────────────────
app.post('/api/auth/register', async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const gender = req.body?.gender;
  if (!name) return fail(res, 400, 'Please enter your name');
  if (!EMAIL_RE.test(email)) return fail(res, 400, 'Please enter a valid email');
  if (password.length < 8) return fail(res, 400, 'Password must be at least 8 characters');
  const { profile, error } = cleanProfile(req.body);
  if (error) return fail(res, 400, error);
  if (await db.findUserByEmail(email)) return fail(res, 409, 'An account with that email already exists');

  let user;
  try {
    user = await db.createUser({ name, email, passwordHash: await bcrypt.hash(password, 10) });
  } catch (err) {
    if (/UNIQUE/i.test(String(err?.message))) return fail(res, 409, 'An account with that email already exists');
    throw err;
  }
  await db.saveTree(user.id, starterTree(name, gender, profile));
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

app.post('/api/auth/login', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const user = await db.findUserByEmail(email);
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return fail(res, 401, 'Incorrect email or password');
  }
  res.json({ token: signToken(user), user: publicUser(user) });
});

// ── Profile ────────────────────────────────────────────
app.get('/api/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

app.put('/api/me', requireAuth, async (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return fail(res, 400, 'Name cannot be empty');
  const user = await db.updateUser(req.user.id, { name });
  res.json({ user: publicUser(user) });
});

app.put('/api/me/password', requireAuth, async (req, res) => {
  const { currentPassword = '', newPassword = '' } = req.body || {};
  if (!(await bcrypt.compare(String(currentPassword), req.user.passwordHash))) {
    return fail(res, 400, 'Current password is incorrect');
  }
  if (String(newPassword).length < 8) return fail(res, 400, 'New password must be at least 8 characters');
  await db.updateUser(req.user.id, { passwordHash: await bcrypt.hash(String(newPassword), 10) });
  res.json({ ok: true });
});

// ── Tree ───────────────────────────────────────────────
app.get('/api/tree', requireAuth, async (req, res) => {
  let tree = await db.getTree(req.user.id);
  if (!tree) tree = starterTree(req.user.name, 'female');
  res.json({ tree });
});

app.put('/api/tree', requireAuth, async (req, res) => {
  const { tree } = req.body || {};
  if (!validTree(tree)) return fail(res, 400, 'Invalid tree data');
  // older clients sent photos inline: store those as images instead
  for (const p of Object.values(tree.people)) {
    if (typeof p.photo === 'string' && p.photo.startsWith('data:')) {
      p.photo = await dataUrlToImage('photos', req.user.id, p.photo);
    }
  }
  const saved = await db.saveTree(req.user.id, tree);
  cleanUpPhotos(req.user.id).catch((err) => console.error('Photo cleanup failed:', err.message));
  res.json({ updatedAt: saved.updatedAt });
});

// ── Appearance settings ────────────────────────────────
app.get('/api/settings', requireAuth, async (req, res) => res.json({ settings: await db.getSettings(req.user.id) }));

app.put('/api/settings', requireAuth, async (req, res) => {
  const body = req.body || {};
  const patch = {};
  if ('theme' in body) {
    if (!THEMES.includes(body.theme)) return fail(res, 400, 'Unknown theme');
    patch.theme = body.theme;
  }
  // background photos are uploaded as files (POST /api/settings/background); only removal is allowed here
  if ('background' in body && body.background === null) {
    await deleteImage((await db.getSettings(req.user.id)).background);
    patch.background = null;
  }
  if ('showExtended' in body) patch.showExtended = Boolean(body.showExtended);
  if ('overlay' in body) patch.overlay = Math.min(0.95, Math.max(0, Number(body.overlay) || 0));
  res.json({ settings: await db.saveSettings(req.user.id, patch) });
});

// Upload a person's photo: raw image bytes, stored in the database; returns its URL
app.post('/api/photos', requireAuth, express.raw({ type: () => true, limit: MAX_PHOTO_BYTES }), async (req, res) => {
  const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!buf.length) return fail(res, 400, 'No photo received');
  const ext = sniffImage(buf);
  if (!ext) return fail(res, 415, 'Please upload a JPEG, PNG, WebP or GIF image');
  const url = await saveImage('photos', req.user.id, buf, ext);
  res.status(201).json({ url });
});

async function cleanUpPhotos(userId) {
  for (const url of await db.unusedPhotos(userId)) await deleteImage(url);
}

// Upload a background photo: raw image bytes in the body, stored in the database
app.post(
  '/api/settings/background',
  requireAuth,
  express.raw({ type: () => true, limit: MAX_BACKGROUND_BYTES }),
  async (req, res) => {
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!buf.length) return fail(res, 400, 'No photo received');
    const ext = sniffImage(buf);
    if (!ext) return fail(res, 415, 'Please upload a JPEG, PNG, WebP or GIF image');
    const previous = (await db.getSettings(req.user.id)).background;
    const url = await saveImage('backgrounds', req.user.id, buf, ext);
    const settings = await db.saveSettings(req.user.id, { background: url });
    await deleteImage(previous);
    res.status(201).json({ settings });
  }
);

app.delete('/api/settings/background', requireAuth, async (req, res) => {
  await deleteImage((await db.getSettings(req.user.id)).background);
  res.json({ settings: await db.saveSettings(req.user.id, { background: null }) });
});

app.use('/api', (req, res) => fail(res, 404, 'Not found'));

// Images, read from the database (random, unguessable names; cached in memory and by browsers)
app.get('/media/:kind/:name', serveImage);
app.use('/media', (req, res) => fail(res, 404, 'Not found'));

/** One-time: convert photos stored as text (data: URLs) by the oldest versions into images. */
async function convertInlinePhotos() {
  for (const { userId, id, photo } of await db.listInlinePhotos()) {
    await db.setPersonPhoto(userId, id, await dataUrlToImage('photos', userId, photo));
  }
  for (const { userId, background } of await db.listInlineBackgrounds()) {
    const url = await dataUrlToImage('backgrounds', userId, background);
    await db.saveSettings(userId, { background: url });
    console.log(url ? `Moved background photo for ${userId} to ${url}` : `Dropped unreadable background for ${userId}`);
  }
}

// ── Serve the built front end in production ────────────
const dist = path.join(__dirname, '..', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.use((req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use((err, req, res, _next) => {
  console.error(err);
  if (err.type === 'entity.too.large') return fail(res, 413, 'That photo is too large');
  if (err.status === 404) return fail(res, 404, 'Not found');
  if (err.code && /^(SERVER_ERROR|HRANA|ECONN|ENOTFOUND|ETIMEDOUT|UND_ERR)/.test(err.code)) {
    return fail(res, 503, 'The database is not reachable right now. Please try again in a moment.');
  }
  fail(res, err.status || 500, 'Server error');
});

// ── Start ──────────────────────────────────────────────
async function startup() {
  const { target, version } = await db.init();
  console.log(`Database: ${target} (schema v${version})`);
  await convertInlinePhotos();
  if (!db.ON_VERCEL) await importImageFiles(); // image files from older versions (server/data/…) → database
  const images = await db.imageStats();
  console.log(`Images in database: ${images.count} (${(images.bytes / 1024 / 1024).toFixed(1)} MB)`);
}

// On Vercel, api/index.js hands requests to this app; there is no listening server.
export default app;

if (!db.ON_VERCEL) {
  // Local: connect to the database first, then accept requests.
  let server;
  try {
    await ensureReady();
  } catch (err) {
    console.error(`\nCould not open the database: ${db.explainError(err)}`);
    if (process.env.TURSO_DATABASE_URL) {
      console.error('Check TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in your .env file (see .env.example).');
    }
    process.exit(1);
  }
  server = app.listen(PORT, (err) => {
    if (!err) console.log(`Lineage API listening on http://localhost:${PORT}`); // Express 5 also calls this on errors
  });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\nPort ${PORT} is already in use by another program (another project's server, perhaps).`);
      console.error('Stop that program, or choose a free port with PORT=... in .env (the website follows it automatically).');
    } else {
      console.error(`\nCould not start the server: ${err.message}`);
    }
    process.exit(1);
  });

  // close the database cleanly on Ctrl+C / container stop
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, () => {
      server?.close();
      db.close();
      process.exit(0);
    });
  }
}
