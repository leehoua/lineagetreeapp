/**
 * Database layer (libSQL / Turso).
 *
 * Where the data lives is chosen in .env:
 *   TURSO_DATABASE_URL=libsql://<db>-<org>.turso.io   + TURSO_AUTH_TOKEN=…   → Turso cloud database
 *   (not set)                                                                → local file server/data/lineage.db
 *
 * Tables
 *   users     – accounts (email is unique, case-insensitive)
 *   trees     – one row per user: tree title, home person, last saved
 *   people    – every person in every tree, keyed by (user_id, id)
 *   settings  – per-user appearance: theme, background photo URL, overlay, extended-family switch
 *   images        – every uploaded image (people's photos, backgrounds): owner, type, size
 *   image_chunks  – the image bytes, split into 256 KB pieces so no row or request gets large
 *
 * Every function here is async. The rest of the server only uses these exports.
 */
import { databaseUrlSource, envWarnings } from './env.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createClient } from '@libsql/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/** Running as a Vercel Function? (Read-only project folder, no long-running process.) */
export const ON_VERCEL = Boolean(process.env.VERCEL);

// On Vercel only the temporary folder is writable; nothing there is kept between requests.
export const DATA_DIR = process.env.DATA_DIR
  || (ON_VERCEL ? path.join(os.tmpdir(), 'lineage-data') : path.join(__dirname, 'data'));
export const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, 'lineage.db');

try {
  fs.mkdirSync(DATA_DIR, { recursive: true });
} catch {
  /* read-only location: only needed for the local-file database */
}

/** Connection settings from the environment (Turso if configured, otherwise the local file). */
export function connectionConfig() {
  const url = process.env.TURSO_DATABASE_URL?.trim();
  if (url) return { url, authToken: process.env.TURSO_AUTH_TOKEN?.trim() || undefined };
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  return { url: pathToFileURL(DB_FILE).href };
}

/** Error message including the underlying network reason (e.g. "fetch failed (ENOTFOUND)"). */
export function explainError(err) {
  const cause = err?.cause;
  const detail = cause ? cause.code || cause.message : err?.code;
  const hint = /\b(401|403)\b|unauthori[sz]ed|forbidden|invalid (auth )?token|token (is )?(invalid|expired)/i.test(`${err?.message} ${detail}`)
    ? ' — the auth token was rejected; create a new one with "turso db tokens create <db>"'
    : /ENOTFOUND|EAI_AGAIN/.test(String(detail)) ? ' — the database address could not be found; check TURSO_DATABASE_URL' : '';
  return `${err?.message || err}${detail && !String(err?.message).includes(detail) ? ` (${detail})` : ''}${hint}`;
}

/** Human-readable description of where the data is (never includes the token). */
export function describeTarget(config = connectionConfig()) {
  if (config.url.startsWith('file:')) return `local SQLite file ${fileURLToPath(config.url)}`;
  const from = databaseUrlSource && config.url === process.env.TURSO_DATABASE_URL?.trim() ? ` (from ${databaseUrlSource})` : '';
  return `Turso cloud database ${config.url.replace(/\?.*$/, '')}${from}`;
}

/** Print setup warnings (once). */
let warned = false;
export function printEnvWarnings() {
  if (warned) return;
  warned = true;
  envWarnings.forEach((w) => console.warn(`Warning: ${w}`));
}

// ── Schema ─────────────────────────────────────────────
// Each migration is a list of statements, applied once and recorded in schema_migrations.
export const MIGRATIONS = [
  [
    `CREATE TABLE IF NOT EXISTS users (
      id            TEXT PRIMARY KEY,
      name          TEXT NOT NULL,
      email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      created_at    TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS trees (
      user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      title      TEXT NOT NULL DEFAULT '',
      root_id    TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS people (
      user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      id          TEXT NOT NULL,
      name        TEXT NOT NULL DEFAULT '',
      gender      TEXT NOT NULL DEFAULT 'female' CHECK (gender IN ('male', 'female')),
      birth       INTEGER,
      death       INTEGER,
      living      INTEGER NOT NULL DEFAULT 0,
      birth_place TEXT NOT NULL DEFAULT '',
      notes       TEXT NOT NULL DEFAULT '',
      photo       TEXT,
      father_id   TEXT,
      mother_id   TEXT,
      spouse_id   TEXT,
      placeholder INTEGER NOT NULL DEFAULT 0,
      extra       TEXT,
      PRIMARY KEY (user_id, id)
    )`,
    'CREATE INDEX IF NOT EXISTS people_father ON people(user_id, father_id)',
    'CREATE INDEX IF NOT EXISTS people_mother ON people(user_id, mother_id)',
    `CREATE TABLE IF NOT EXISTS settings (
      user_id       TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      theme         TEXT NOT NULL DEFAULT 'classic',
      background    TEXT,
      overlay       REAL NOT NULL DEFAULT 0.35,
      show_extended INTEGER NOT NULL DEFAULT 1
    )`,
  ],
  [
    `CREATE TABLE IF NOT EXISTS photos (
      url        TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL
    )`,
    'CREATE INDEX IF NOT EXISTS photos_user ON photos(user_id)',
  ],
  // v3: images live in the database (they used to be files in server/data/)
  [
    `CREATE TABLE IF NOT EXISTS images (
      id         TEXT PRIMARY KEY,                 -- "<uuid>.jpg", the last part of its /media/… URL
      user_id    TEXT REFERENCES users(id) ON DELETE CASCADE,
      kind       TEXT NOT NULL CHECK (kind IN ('photos', 'backgrounds')),
      mime       TEXT NOT NULL,
      size       INTEGER NOT NULL,
      chunks     INTEGER NOT NULL,
      created_at TEXT NOT NULL
    )`,
    'CREATE INDEX IF NOT EXISTS images_user ON images(user_id, kind)',
    `CREATE TABLE IF NOT EXISTS image_chunks (
      image_id TEXT NOT NULL,
      seq      INTEGER NOT NULL,
      data     BLOB NOT NULL,
      PRIMARY KEY (image_id, seq)
    )`,
    'DROP TABLE IF EXISTS photos', // replaced by images (ownership + upload time)
  ],
];

/** Data tables in dependency order (used by backup / copy scripts). */
export const TABLES = ['users', 'trees', 'people', 'settings', 'images', 'image_chunks'];

/** Bring any database (local or Turso) up to the latest schema. Returns the version. */
export async function migrate(client) {
  await client.execute(
    'CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)'
  );
  let { rows } = await client.execute('SELECT COALESCE(MAX(version), 0) AS v FROM schema_migrations');
  let version = Number(rows[0].v);

  // databases created by the earlier better-sqlite3 version tracked this with PRAGMA user_version
  if (version === 0) {
    const tables = new Set((await client.execute("SELECT name FROM sqlite_master WHERE type = 'table'")).rows.map((r) => r.name));
    const already = tables.has('photos') ? 2 : tables.has('users') ? 1 : 0;
    for (let v = 1; v <= already; v++) {
      await client.execute({ sql: 'INSERT INTO schema_migrations VALUES (?, ?)', args: [v, new Date().toISOString()] });
    }
    version = already;
  }

  for (let v = version; v < MIGRATIONS.length; v++) {
    await client.batch(
      [...MIGRATIONS[v], { sql: 'INSERT INTO schema_migrations VALUES (?, ?)', args: [v + 1, new Date().toISOString()] }],
      'write'
    );
  }
  ({ rows } = await client.execute('SELECT MAX(version) AS v FROM schema_migrations'));
  return Number(rows[0].v);
}

// ── Connection ─────────────────────────────────────────
let client = null;

/** Connect and migrate. Call once before handling requests. */
export async function init() {
  printEnvWarnings();
  const config = connectionConfig();
  if (ON_VERCEL && !process.env.TURSO_DATABASE_URL?.trim()) {
    // a file in Vercel's temporary folder would silently lose everyone's data
    throw new Error(
      'No Turso database is configured for this Vercel deployment. Connect the Turso database to this project '
      + '(it adds TURSO_DATABASE_URL and TURSO_AUTH_TOKEN), then redeploy.'
    );
  }
  if (!config.url.startsWith('file:') && !config.authToken) {
    console.warn('TURSO_DATABASE_URL is set but TURSO_AUTH_TOKEN is empty — the connection will probably be refused.');
  }
  client = createClient(config);
  if (config.url.startsWith('file:')) {
    await client.execute('PRAGMA journal_mode = WAL');
    await client.execute('PRAGMA busy_timeout = 5000');
  }
  await client.execute('PRAGMA foreign_keys = ON').catch(() => {}); // not every host allows PRAGMAs
  const version = await migrate(client);
  if (!ON_VERCEL) await importLegacyJson(); // old local db.json (never present on Vercel)
  await deleteOrphanChunks();
  return { target: describeTarget(config), version };
}

const db = () => {
  if (!client) throw new Error('Database not initialised: call init() first');
  return client;
};
const one = async (sql, args = []) => (await db().execute({ sql, args })).rows[0] ?? null;
const all = async (sql, args = []) => (await db().execute({ sql, args })).rows;
const run = (sql, args = []) => db().execute({ sql, args });

// ── Row ↔ object mapping ───────────────────────────────
const toUser = (r) => r && ({
  id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash, createdAt: r.created_at,
});

const PERSON_FIELDS = new Set([
  'id', 'name', 'gender', 'birth', 'death', 'living', 'birthPlace', 'notes', 'photo',
  'fatherId', 'motherId', 'spouseId', 'placeholder',
]);
const year = (v) => (Number.isInteger(v) ? v : Number.isInteger(Number(v)) && v !== null && v !== '' ? Number(v) : null);
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const ref = (v) => (typeof v === 'string' && v ? v : null);
const num = (v) => (v === null || v === undefined ? null : Number(v));

function personArgs(userId, p) {
  const extra = Object.fromEntries(Object.entries(p).filter(([k]) => !PERSON_FIELDS.has(k)));
  return [
    userId,
    String(p.id),
    str(p.name, 200),
    p.gender === 'male' ? 'male' : 'female',
    year(p.birth),
    year(p.death),
    p.living ? 1 : 0,
    str(p.birthPlace, 200),
    str(p.notes, 5000),
    typeof p.photo === 'string' && (p.photo.startsWith('/media/photos/') || p.photo.startsWith('data:image/')) ? p.photo : null,
    ref(p.fatherId),
    ref(p.motherId),
    ref(p.spouseId),
    p.placeholder ? 1 : 0,
    Object.keys(extra).length ? JSON.stringify(extra) : null,
  ];
}

function fromPersonRow(r) {
  return {
    ...(r.extra ? JSON.parse(r.extra) : {}),
    id: r.id,
    name: r.name,
    gender: r.gender,
    birth: num(r.birth),
    death: num(r.death),
    living: Boolean(Number(r.living)),
    birthPlace: r.birth_place,
    notes: r.notes,
    photo: r.photo,
    fatherId: r.father_id,
    motherId: r.mother_id,
    spouseId: r.spouse_id,
    ...(Number(r.placeholder) ? { placeholder: true } : {}),
  };
}

/**
 * JWT signing secret (signs login sessions):
 *   JWT_SECRET if set (recommended everywhere, required for production);
 *   on Vercel without it: derived from the Turso token, so every server instance agrees;
 *   locally without it: a random one generated once and kept in server/data/.secret.
 */
export function getSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (ON_VERCEL) {
    const base = process.env.TURSO_AUTH_TOKEN?.trim();
    if (!base) throw new Error('JWT_SECRET is not set for this Vercel deployment');
    console.warn('JWT_SECRET is not set; using a secret derived from TURSO_AUTH_TOKEN. Set JWT_SECRET in Vercel for stable logins.');
    return crypto.createHmac('sha256', base).update('lineage-login-sessions').digest('hex');
  }
  const file = path.join(DATA_DIR, '.secret');
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8').trim();
}

// ── Users ──────────────────────────────────────────────
export const findUserByEmail = async (email) =>
  toUser(await one('SELECT * FROM users WHERE email = ?', [String(email).toLowerCase()]));
export const findUserById = async (id) => toUser(await one('SELECT * FROM users WHERE id = ?', [id]));

export async function createUser({ name, email, passwordHash }) {
  const row = {
    id: crypto.randomUUID(), name, email: email.toLowerCase(),
    password_hash: passwordHash, created_at: new Date().toISOString(),
  };
  await run('INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
    [row.id, row.name, row.email, row.password_hash, row.created_at]);
  return toUser(row);
}

export async function updateUser(id, patch) {
  if ('name' in patch) await run('UPDATE users SET name = ? WHERE id = ?', [patch.name, id]);
  if ('passwordHash' in patch) await run('UPDATE users SET password_hash = ? WHERE id = ?', [patch.passwordHash, id]);
  return findUserById(id);
}

// ── Trees ──────────────────────────────────────────────
export async function getTree(userId) {
  const t = await one('SELECT * FROM trees WHERE user_id = ?', [userId]);
  if (!t) return null;
  const people = {};
  for (const r of await all('SELECT * FROM people WHERE user_id = ?', [userId])) people[r.id] = fromPersonRow(r);
  return { title: t.title, rootId: t.root_id, updatedAt: t.updated_at, people };
}

const UPSERT_PERSON = `
  INSERT INTO people (user_id, id, name, gender, birth, death, living, birth_place, notes, photo,
                      father_id, mother_id, spouse_id, placeholder, extra)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(user_id, id) DO UPDATE SET
    name = excluded.name, gender = excluded.gender, birth = excluded.birth, death = excluded.death,
    living = excluded.living, birth_place = excluded.birth_place, notes = excluded.notes,
    photo = excluded.photo, father_id = excluded.father_id, mother_id = excluded.mother_id,
    spouse_id = excluded.spouse_id, placeholder = excluded.placeholder, extra = excluded.extra`;

/**
 * Replace a user's tree atomically (one batch = one transaction, a single round trip to Turso):
 * upsert everyone sent, delete anyone no longer in it.
 */
export async function saveTree(userId, tree) {
  const updatedAt = new Date().toISOString();
  const people = Object.values(tree.people);
  await db().batch([
    {
      sql: `INSERT INTO trees (user_id, title, root_id, updated_at) VALUES (?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET title = excluded.title, root_id = excluded.root_id, updated_at = excluded.updated_at`,
      args: [userId, str(tree.title, 200), tree.rootId, updatedAt],
    },
    ...people.map((p) => ({ sql: UPSERT_PERSON, args: personArgs(userId, p) })),
    {
      sql: 'DELETE FROM people WHERE user_id = ? AND id NOT IN (SELECT value FROM json_each(?))',
      args: [userId, JSON.stringify(people.map((p) => String(p.id)))],
    },
  ], 'write');
  return { updatedAt };
}

// ── Settings ───────────────────────────────────────────
export const DEFAULT_SETTINGS = { theme: 'classic', background: null, overlay: 0.35, showExtended: true };

export async function getSettings(userId) {
  const r = await one('SELECT * FROM settings WHERE user_id = ?', [userId]);
  if (!r) return { ...DEFAULT_SETTINGS };
  return { theme: r.theme, background: r.background, overlay: Number(r.overlay), showExtended: Boolean(Number(r.show_extended)) };
}

export async function saveSettings(userId, patch) {
  const next = { ...(await getSettings(userId)), ...patch };
  await run(`
    INSERT INTO settings (user_id, theme, background, overlay, show_extended) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET theme = excluded.theme, background = excluded.background,
      overlay = excluded.overlay, show_extended = excluded.show_extended`,
  [userId, next.theme, next.background, next.overlay, next.showExtended ? 1 : 0]);
  return next;
}

// ── Images (photos & backgrounds) ──────────────────────
export const CHUNK_BYTES = 256 * 1024;
const BATCH_BYTES = 768 * 1024; // keep each request to Turso well under a megabyte

/**
 * Store an image. Pieces are written first and the `images` row last, so an image only becomes
 * visible once it is complete; leftovers from an interrupted upload are removed on the next start.
 */
export async function saveImage({ id, userId, kind, mime, data }) {
  const buf = Buffer.from(data);
  const chunks = Math.max(1, Math.ceil(buf.length / CHUNK_BYTES));
  let batch = [];
  let batchBytes = 0;
  for (let seq = 0; seq < chunks; seq++) {
    const piece = buf.subarray(seq * CHUNK_BYTES, (seq + 1) * CHUNK_BYTES);
    batch.push({ sql: 'INSERT OR REPLACE INTO image_chunks (image_id, seq, data) VALUES (?, ?, ?)', args: [id, seq, new Uint8Array(piece)] }); // own copy: Buffers can share memory
    batchBytes += piece.length;
    if (batchBytes >= BATCH_BYTES && seq < chunks - 1) {
      await db().batch(batch, 'write');
      batch = [];
      batchBytes = 0;
    }
  }
  batch.push({
    sql: `INSERT OR REPLACE INTO images (id, user_id, kind, mime, size, chunks, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [id, userId ?? null, kind, mime, buf.length, chunks, new Date().toISOString()],
  });
  await db().batch(batch, 'write');
}

/** Read an image back: { mime, data: Buffer } or null. */
export async function getImage(kind, id) {
  const img = await one('SELECT mime, size, chunks FROM images WHERE id = ? AND kind = ?', [id, kind]);
  if (!img) return null;
  const rows = await all('SELECT data FROM image_chunks WHERE image_id = ? ORDER BY seq', [id]);
  if (rows.length !== Number(img.chunks)) return null; // incomplete
  const data = Buffer.concat(rows.map((r) => Buffer.from(r.data)));
  return { mime: img.mime, data };
}

export const imageExists = async (id) => Boolean(await one('SELECT 1 AS ok FROM images WHERE id = ?', [id]));

export async function deleteImage(id) {
  await db().batch([
    { sql: 'DELETE FROM images WHERE id = ?', args: [id] },
    { sql: 'DELETE FROM image_chunks WHERE image_id = ?', args: [id] },
  ], 'write');
}

/** Remove pieces of images whose upload never finished. */
export const deleteOrphanChunks = () =>
  run('DELETE FROM image_chunks WHERE image_id NOT IN (SELECT id FROM images)');

/**
 * Photos a user uploaded that no person in their tree uses any more.
 * Recent uploads are kept for a while: they may belong to an edit that hasn't been saved yet.
 */
export async function unusedPhotos(userId, graceMinutes = 60) {
  const cutoff = new Date(Date.now() - graceMinutes * 60_000).toISOString();
  const rows = await all(`
    SELECT i.id FROM images i
    WHERE i.user_id = ? AND i.kind = 'photos' AND i.created_at < ?
      AND NOT EXISTS (SELECT 1 FROM people p WHERE p.user_id = i.user_id AND p.photo = '/media/photos/' || i.id)`,
  [userId, cutoff]);
  return rows.map((r) => `/media/photos/${r.id}`);
}

/** Every image URL in use (people's photos and backgrounds), with its owner. */
export const listImageReferences = () => all(`
  SELECT user_id AS userId, photo AS url FROM people WHERE photo LIKE '/media/photos/%'
  UNION
  SELECT user_id AS userId, background AS url FROM settings WHERE background LIKE '/media/backgrounds/%'`);

/** Storage used by images: { count, bytes }. */
export async function imageStats() {
  const r = await one('SELECT COUNT(*) AS count, COALESCE(SUM(size), 0) AS bytes FROM images');
  return { count: Number(r.count), bytes: Number(r.bytes) };
}

/** People whose photo is still an inline data: URL (from older versions). */
export const listInlinePhotos = () =>
  all("SELECT user_id AS userId, id, photo FROM people WHERE photo LIKE 'data:%'");
export const setPersonPhoto = (userId, id, url) =>
  run('UPDATE people SET photo = ? WHERE user_id = ? AND id = ?', [url, userId, id]);

/** Users whose background is still an inline data: URL (from older versions). */
export const listInlineBackgrounds = () =>
  all("SELECT user_id AS userId, background FROM settings WHERE background LIKE 'data:%'");

// ── One-time import from the old JSON file ─────────────
async function importLegacyJson() {
  const legacy = path.join(DATA_DIR, 'db.json');
  if (!fs.existsSync(legacy)) return;
  const data = JSON.parse(fs.readFileSync(legacy, 'utf8'));
  for (const u of data.users || []) {
    if ((await findUserById(u.id)) || (await findUserByEmail(u.email))) continue;
    await run('INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
      [u.id, u.name, u.email.toLowerCase(), u.passwordHash, u.createdAt]);
    if (data.trees?.[u.id]) await saveTree(u.id, data.trees[u.id]);
    if (data.settings?.[u.id]) await saveSettings(u.id, data.settings[u.id]);
  }
  fs.renameSync(legacy, `${legacy}.imported`);
  console.log(`Imported ${data.users?.length || 0} account(s) from db.json`);
}

export function close() {
  client?.close();
  client = null;
}
