/**
 * SQLite storage (better-sqlite3). One file: server/data/lineage.db
 *
 * Tables
 *   users     – accounts (email is unique, case-insensitive)
 *   trees     – one row per user: tree title, home person, last saved
 *   people    – every person in every tree, keyed by (user_id, id)
 *   settings  – per-user appearance: theme, background photo URL, overlay, extended-family switch
 *   photos    – portrait photo files each user uploaded (server/data/photos/)
 *
 * Family links (father_id, mother_id, spouse_id) point at other people in the same user's tree.
 * The rest of the server only uses the functions exported here.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
export const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, 'lineage.db');

fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });

const db = new Database(DB_FILE);
db.pragma('journal_mode = WAL'); // fast, safe concurrent reads
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

// ── Schema (versioned with PRAGMA user_version) ────────
const MIGRATIONS = [
  `
  CREATE TABLE users (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL
  );

  CREATE TABLE trees (
    user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    title      TEXT NOT NULL DEFAULT '',
    root_id    TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE people (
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
    extra       TEXT,                          -- JSON for any future fields
    PRIMARY KEY (user_id, id)
  );
  CREATE INDEX people_father ON people(user_id, father_id);
  CREATE INDEX people_mother ON people(user_id, mother_id);

  CREATE TABLE settings (
    user_id       TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    theme         TEXT NOT NULL DEFAULT 'classic',
    background    TEXT,
    overlay       REAL NOT NULL DEFAULT 0.35,
    show_extended INTEGER NOT NULL DEFAULT 1
  );
  `,
  // v2: who uploaded each portrait photo (for cleanup of photos no longer used)
  `
  CREATE TABLE photos (
    url        TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL
  );
  CREATE INDEX photos_user ON photos(user_id);
  `,
];

function migrate() {
  const version = db.pragma('user_version', { simple: true });
  for (let v = version; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[v]);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
}
migrate();

// ── Prepared statements ────────────────────────────────
const q = {
  userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
  userById: db.prepare('SELECT * FROM users WHERE id = ?'),
  insertUser: db.prepare(
    'INSERT INTO users (id, name, email, password_hash, created_at) VALUES (@id, @name, @email, @password_hash, @created_at)'
  ),
  updateUserName: db.prepare('UPDATE users SET name = ? WHERE id = ?'),
  updateUserPassword: db.prepare('UPDATE users SET password_hash = ? WHERE id = ?'),

  treeByUser: db.prepare('SELECT * FROM trees WHERE user_id = ?'),
  peopleByUser: db.prepare('SELECT * FROM people WHERE user_id = ?'),
  upsertTree: db.prepare(`
    INSERT INTO trees (user_id, title, root_id, updated_at) VALUES (@user_id, @title, @root_id, @updated_at)
    ON CONFLICT(user_id) DO UPDATE SET title = excluded.title, root_id = excluded.root_id, updated_at = excluded.updated_at
  `),
  upsertPerson: db.prepare(`
    INSERT INTO people (user_id, id, name, gender, birth, death, living, birth_place, notes, photo,
                        father_id, mother_id, spouse_id, placeholder, extra)
    VALUES (@user_id, @id, @name, @gender, @birth, @death, @living, @birth_place, @notes, @photo,
            @father_id, @mother_id, @spouse_id, @placeholder, @extra)
    ON CONFLICT(user_id, id) DO UPDATE SET
      name = excluded.name, gender = excluded.gender, birth = excluded.birth, death = excluded.death,
      living = excluded.living, birth_place = excluded.birth_place, notes = excluded.notes,
      photo = excluded.photo, father_id = excluded.father_id, mother_id = excluded.mother_id,
      spouse_id = excluded.spouse_id, placeholder = excluded.placeholder, extra = excluded.extra
  `),
  personIds: db.prepare('SELECT id FROM people WHERE user_id = ?'),
  deletePerson: db.prepare('DELETE FROM people WHERE user_id = ? AND id = ?'),

  settingsByUser: db.prepare('SELECT * FROM settings WHERE user_id = ?'),
  upsertSettings: db.prepare(`
    INSERT INTO settings (user_id, theme, background, overlay, show_extended)
    VALUES (@user_id, @theme, @background, @overlay, @show_extended)
    ON CONFLICT(user_id) DO UPDATE SET theme = excluded.theme, background = excluded.background,
      overlay = excluded.overlay, show_extended = excluded.show_extended
  `),
};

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

function toPersonRow(userId, p) {
  const extra = Object.fromEntries(Object.entries(p).filter(([k]) => !PERSON_FIELDS.has(k)));
  return {
    user_id: userId,
    id: String(p.id),
    name: str(p.name, 200),
    gender: p.gender === 'male' ? 'male' : 'female',
    birth: year(p.birth),
    death: year(p.death),
    living: p.living ? 1 : 0,
    birth_place: str(p.birthPlace, 200),
    notes: str(p.notes, 5000),
    photo: typeof p.photo === 'string' && (p.photo.startsWith('/media/photos/') || p.photo.startsWith('data:image/')) ? p.photo : null,
    father_id: ref(p.fatherId),
    mother_id: ref(p.motherId),
    spouse_id: ref(p.spouseId),
    placeholder: p.placeholder ? 1 : 0,
    extra: Object.keys(extra).length ? JSON.stringify(extra) : null,
  };
}

function fromPersonRow(r) {
  return {
    ...(r.extra ? JSON.parse(r.extra) : {}),
    id: r.id,
    name: r.name,
    gender: r.gender,
    birth: r.birth,
    death: r.death,
    living: Boolean(r.living),
    birthPlace: r.birth_place,
    notes: r.notes,
    photo: r.photo,
    fatherId: r.father_id,
    motherId: r.mother_id,
    spouseId: r.spouse_id,
    ...(r.placeholder ? { placeholder: true } : {}),
  };
}

/** JWT signing secret: env var, or a random one generated once and kept in data/. */
export function getSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const file = path.join(DATA_DIR, '.secret');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8').trim();
}

// ── Users ──────────────────────────────────────────────
export const findUserByEmail = (email) => toUser(q.userByEmail.get(String(email).toLowerCase()));
export const findUserById = (id) => toUser(q.userById.get(id));

export function createUser({ name, email, passwordHash }) {
  const row = {
    id: crypto.randomUUID(), name, email: email.toLowerCase(),
    password_hash: passwordHash, created_at: new Date().toISOString(),
  };
  q.insertUser.run(row);
  return toUser(row);
}

export function updateUser(id, patch) {
  if ('name' in patch) q.updateUserName.run(patch.name, id);
  if ('passwordHash' in patch) q.updateUserPassword.run(patch.passwordHash, id);
  return findUserById(id);
}

// ── Trees ──────────────────────────────────────────────
export function getTree(userId) {
  const t = q.treeByUser.get(userId);
  if (!t) return null;
  const people = {};
  for (const r of q.peopleByUser.all(userId)) people[r.id] = fromPersonRow(r);
  return { title: t.title, rootId: t.root_id, updatedAt: t.updated_at, people };
}

/** Replace a user's tree in one transaction: upsert everyone sent, delete anyone no longer in it. */
export const saveTree = db.transaction((userId, tree) => {
  const updatedAt = new Date().toISOString();
  q.upsertTree.run({ user_id: userId, title: str(tree.title, 200), root_id: tree.rootId, updated_at: updatedAt });
  const keep = new Set();
  for (const p of Object.values(tree.people)) {
    q.upsertPerson.run(toPersonRow(userId, p));
    keep.add(String(p.id));
  }
  for (const { id } of q.personIds.all(userId)) {
    if (!keep.has(id)) q.deletePerson.run(userId, id);
  }
  return { updatedAt };
});

// ── Settings ───────────────────────────────────────────
export const DEFAULT_SETTINGS = { theme: 'classic', background: null, overlay: 0.35, showExtended: true };

export function getSettings(userId) {
  const r = q.settingsByUser.get(userId);
  if (!r) return { ...DEFAULT_SETTINGS };
  return { theme: r.theme, background: r.background, overlay: r.overlay, showExtended: Boolean(r.show_extended) };
}

export function saveSettings(userId, patch) {
  const next = { ...getSettings(userId), ...patch };
  q.upsertSettings.run({
    user_id: userId, theme: next.theme, background: next.background,
    overlay: next.overlay, show_extended: next.showExtended ? 1 : 0,
  });
  return next;
}

// ── Portrait photos ────────────────────────────────────
export function recordPhoto(userId, url) {
  db.prepare('INSERT OR IGNORE INTO photos (url, user_id, created_at) VALUES (?, ?, ?)').run(url, userId, new Date().toISOString());
}

/**
 * Photo files a user uploaded that no person in their tree uses any more.
 * Recent uploads are kept for a while: they may belong to an edit that hasn't been saved yet.
 */
export function unusedPhotos(userId, graceMinutes = 60) {
  const cutoff = new Date(Date.now() - graceMinutes * 60_000).toISOString();
  return db.prepare(`
    SELECT ph.url FROM photos ph
    WHERE ph.user_id = ? AND ph.created_at < ?
      AND NOT EXISTS (SELECT 1 FROM people p WHERE p.user_id = ph.user_id AND p.photo = ph.url)
  `).all(userId, cutoff).map((r) => r.url);
}
export const forgetPhoto = (url) => db.prepare('DELETE FROM photos WHERE url = ?').run(url);

/** People whose photo is still an inline data: URL (from older versions). */
export function listInlinePhotos() {
  return db.prepare("SELECT user_id AS userId, id, photo FROM people WHERE photo LIKE 'data:%'").all();
}
export const setPersonPhoto = (userId, id, url) =>
  db.prepare('UPDATE people SET photo = ? WHERE user_id = ? AND id = ?').run(url, userId, id);

/** Users whose background is still an inline data: URL (from older versions). */
export function listInlineBackgrounds() {
  return db.prepare("SELECT user_id AS userId, background FROM settings WHERE background LIKE 'data:%'").all();
}

// ── One-time import from the old JSON file ─────────────
function importLegacyJson() {
  const legacy = path.join(DATA_DIR, 'db.json');
  if (!fs.existsSync(legacy)) return;
  const data = JSON.parse(fs.readFileSync(legacy, 'utf8'));
  db.transaction(() => {
    for (const u of data.users || []) {
      if (findUserById(u.id) || findUserByEmail(u.email)) continue;
      q.insertUser.run({ id: u.id, name: u.name, email: u.email.toLowerCase(), password_hash: u.passwordHash, created_at: u.createdAt });
      if (data.trees?.[u.id]) saveTree(u.id, data.trees[u.id]);
      if (data.settings?.[u.id]) saveSettings(u.id, data.settings[u.id]);
    }
  })();
  fs.renameSync(legacy, `${legacy}.imported`);
  console.log(`Imported ${data.users?.length || 0} account(s) from db.json into SQLite`);
}
importLegacyJson();

export function close() {
  db.close();
}
