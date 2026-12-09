import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as db from './db.js';
import {
  BACKGROUND_DIR, BACKGROUND_URL, MAX_BACKGROUND_BYTES, MAX_PHOTO_BYTES, PHOTO_DIR, PHOTO_URL,
  dataUrlToFile, deleteBackgroundFile, deleteImageFile, saveBackgroundFile, saveImageFile, sniffImage,
} from './media.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3001;
const SECRET = db.getSecret();
const THEMES = ['classic', 'midnight', 'heritage', 'forest', 'ocean'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const app = express();
app.use(express.json({ limit: '15mb' })); // generous: older clients may still send inline photos

// ── Helpers ────────────────────────────────────────────
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, createdAt: u.createdAt });
const signToken = (u) => jwt.sign({ sub: u.id }, SECRET, { expiresIn: '7d' });
const fail = (res, status, error) => res.status(status).json({ error });

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return fail(res, 401, 'Not signed in');
  try {
    const { sub } = jwt.verify(token, SECRET);
    const user = db.findUserById(sub);
    if (!user) return fail(res, 401, 'Account not found');
    req.user = user;
    next();
  } catch {
    fail(res, 401, 'Session expired, please sign in again');
  }
}

function starterTree(name, gender) {
  const rootId = crypto.randomUUID();
  return {
    title: `${name.split(' ')[0]}'s Family`,
    rootId,
    people: {
      [rootId]: {
        id: rootId, name, gender: gender === 'male' ? 'male' : 'female',
        birth: null, death: null, living: true, birthPlace: '', notes: '', photo: null,
        fatherId: null, motherId: null, spouseId: null,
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

// ── Auth ───────────────────────────────────────────────
app.post('/api/auth/register', async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const gender = req.body?.gender;
  if (!name) return fail(res, 400, 'Please enter your name');
  if (!EMAIL_RE.test(email)) return fail(res, 400, 'Please enter a valid email');
  if (password.length < 8) return fail(res, 400, 'Password must be at least 8 characters');
  if (db.findUserByEmail(email)) return fail(res, 409, 'An account with that email already exists');

  const user = await db.createUser({ name, email, passwordHash: await bcrypt.hash(password, 10) });
  await db.saveTree(user.id, starterTree(name, gender));
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

app.post('/api/auth/login', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const user = db.findUserByEmail(email);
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
app.get('/api/tree', requireAuth, (req, res) => {
  let tree = db.getTree(req.user.id);
  if (!tree) tree = starterTree(req.user.name, 'female');
  res.json({ tree });
});

app.put('/api/tree', requireAuth, async (req, res) => {
  const { tree } = req.body || {};
  if (!validTree(tree)) return fail(res, 400, 'Invalid tree data');
  // older clients sent photos inline: store those as files instead
  for (const p of Object.values(tree.people)) {
    if (typeof p.photo === 'string' && p.photo.startsWith('data:')) {
      p.photo = dataUrlToFile('photos', p.photo);
      if (p.photo) db.recordPhoto(req.user.id, p.photo);
    }
  }
  const saved = await db.saveTree(req.user.id, tree);
  cleanUpPhotos(req.user.id);
  res.json({ updatedAt: saved.updatedAt });
});

// ── Appearance settings ────────────────────────────────
app.get('/api/settings', requireAuth, (req, res) => res.json({ settings: db.getSettings(req.user.id) }));

app.put('/api/settings', requireAuth, async (req, res) => {
  const body = req.body || {};
  const patch = {};
  if ('theme' in body) {
    if (!THEMES.includes(body.theme)) return fail(res, 400, 'Unknown theme');
    patch.theme = body.theme;
  }
  // background photos are uploaded as files (POST /api/settings/background); only removal is allowed here
  if ('background' in body && body.background === null) {
    deleteBackgroundFile(db.getSettings(req.user.id).background);
    patch.background = null;
  }
  if ('showExtended' in body) patch.showExtended = Boolean(body.showExtended);
  if ('overlay' in body) patch.overlay = Math.min(0.95, Math.max(0, Number(body.overlay) || 0));
  res.json({ settings: await db.saveSettings(req.user.id, patch) });
});

// Upload a person's photo: raw image bytes, saved to server/data/photos/; returns its URL
app.post('/api/photos', requireAuth, express.raw({ type: () => true, limit: MAX_PHOTO_BYTES }), (req, res) => {
  const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!buf.length) return fail(res, 400, 'No photo received');
  const ext = sniffImage(buf);
  if (!ext) return fail(res, 415, 'Please upload a JPEG, PNG, WebP or GIF image');
  const url = saveImageFile('photos', buf, ext);
  db.recordPhoto(req.user.id, url);
  res.status(201).json({ url });
});

function cleanUpPhotos(userId) {
  for (const url of db.unusedPhotos(userId)) {
    deleteImageFile('photos', url);
    db.forgetPhoto(url);
  }
}

// Upload a background photo: raw image bytes in the body, saved to server/data/backgrounds/
app.post(
  '/api/settings/background',
  requireAuth,
  express.raw({ type: () => true, limit: MAX_BACKGROUND_BYTES }),
  async (req, res) => {
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!buf.length) return fail(res, 400, 'No photo received');
    const ext = sniffImage(buf);
    if (!ext) return fail(res, 415, 'Please upload a JPEG, PNG, WebP or GIF image');
    const previous = db.getSettings(req.user.id).background;
    const url = saveBackgroundFile(buf, ext);
    const settings = db.saveSettings(req.user.id, { background: url });
    deleteBackgroundFile(previous);
    res.status(201).json({ settings });
  }
);

app.delete('/api/settings/background', requireAuth, (req, res) => {
  deleteBackgroundFile(db.getSettings(req.user.id).background);
  res.json({ settings: db.saveSettings(req.user.id, { background: null }) });
});

app.use('/api', (req, res) => fail(res, 404, 'Not found'));

// Photo files (random, unguessable names)
app.use(BACKGROUND_URL, express.static(BACKGROUND_DIR, { maxAge: '30d', immutable: true, fallthrough: false }));
app.use(PHOTO_URL, express.static(PHOTO_DIR, { maxAge: '30d', immutable: true, fallthrough: false }));

// One-time: move portrait photos stored inside the database (older versions) out to files
for (const { userId, id, photo } of db.listInlinePhotos()) {
  const url = dataUrlToFile('photos', photo);
  if (url) db.recordPhoto(userId, url);
  db.setPersonPhoto(userId, id, url);
}

// One-time: move any photos stored inside the database (older versions) out to files
for (const { userId, background } of db.listInlineBackgrounds()) {
  const url = dataUrlToFile('backgrounds', background);
  db.saveSettings(userId, { background: url });
  console.log(url ? `Moved background photo for ${userId} to ${url}` : `Dropped unreadable background for ${userId}`);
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
  fail(res, err.status || 500, 'Server error');
});

const server = app.listen(PORT, () => {
  console.log(`Lineage API listening on http://localhost:${PORT}`);
  console.log(`SQLite database: ${db.DB_FILE}`);
});

// close the database cleanly on Ctrl+C / container stop
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close();
    db.close();
    process.exit(0);
  });
}
