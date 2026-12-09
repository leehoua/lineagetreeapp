/**
 * Images (people's photos and tree backgrounds) are stored IN THE DATABASE (Turso or the local
 * file), in the `images` + `image_chunks` tables, and served from:
 *   /media/photos/<random>.jpg        people's portrait photos
 *   /media/backgrounds/<random>.jpg   tree background photos
 *
 * Names are random UUIDs, so a photo's URL can't be guessed. The rest of the data
 * (people.photo, settings.background) stores only that URL.
 *
 * Older versions kept image files in server/data/photos and server/data/backgrounds;
 * importImageFiles() copies the ones still in use into the database on start.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as db from './db.js';

export const KINDS = ['photos', 'backgrounds'];
export const MAX_BACKGROUND_BYTES = 10 * 1024 * 1024;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

const NAME_RE = /^[0-9a-f-]{36}\.(jpg|png|webp|gif)$/;
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
const LEGACY_DIR = (kind) => path.join(db.DATA_DIR, kind);

/** Detect the image type from its first bytes (never trust the client's content-type). */
export function sniffImage(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf.length > 6 && ['GIF87a', 'GIF89a'].includes(buf.toString('ascii', 0, 6))) return 'gif';
  return null;
}

/** Parse "/media/<kind>/<name>" → { kind, name }, or null if it isn't one of ours. */
export function parseMediaUrl(url) {
  const m = /^\/media\/(photos|backgrounds)\/([^/]+)$/.exec(typeof url === 'string' ? url : '');
  return m && NAME_RE.test(m[2]) ? { kind: m[1], name: m[2] } : null;
}

/** Store image bytes in the database; returns its public URL. */
export async function saveImage(kind, userId, buf, ext) {
  const name = `${crypto.randomUUID()}.${ext}`;
  await db.saveImage({ id: name, userId, kind, mime: MIME[ext], data: buf });
  return `/media/${kind}/${name}`;
}

/** Delete an image by URL (ignores anything that isn't one of ours). */
export async function deleteImage(url) {
  const parsed = parseMediaUrl(url);
  if (!parsed) return;
  cache.delete(parsed.name);
  await db.deleteImage(parsed.name);
}

/** Convert a data: URL (how the oldest versions stored images) into a stored image. */
export async function dataUrlToImage(kind, userId, dataUrl) {
  const m = /^data:image\/[a-z+]+;base64,(.+)$/s.exec(dataUrl || '');
  if (!m) return null;
  const buf = Buffer.from(m[1], 'base64');
  const ext = sniffImage(buf);
  return ext ? saveImage(kind, userId, buf, ext) : null;
}

// ── Serving, with a small in-memory cache (images never change once stored) ──
const CACHE_LIMIT = 64 * 1024 * 1024;
const cache = new Map(); // name → { mime, data }, oldest first
let cacheBytes = 0;

function remember(name, img) {
  cache.delete(name);
  cache.set(name, img);
  cacheBytes += img.data.length;
  for (const [key, old] of cache) {
    if (cacheBytes <= CACHE_LIMIT) break;
    cache.delete(key);
    cacheBytes -= old.data.length;
  }
}

/** Express handler for GET /media/:kind/:name */
export async function serveImage(req, res, next) {
  const { kind, name } = req.params;
  if (!KINDS.includes(kind) || !NAME_RE.test(name)) return next();
  let img = cache.get(name);
  if (!img) {
    img = await db.getImage(kind, name);
    if (!img) return res.status(404).json({ error: 'Not found' });
    remember(name, img);
  }
  res.set({
    'Content-Type': img.mime,
    'Content-Length': img.data.length,
    'Cache-Control': 'public, max-age=31536000, immutable',
    ETag: `"${name}"`,
  });
  if (req.headers['if-none-match'] === `"${name}"`) return res.status(304).end();
  res.end(img.data);
}

/**
 * One-time move: copy image files from server/data/photos and server/data/backgrounds into the
 * database — only the ones still used by someone's tree or background. Files are left on disk.
 */
export async function importImageFiles() {
  let imported = 0;
  let missing = 0;
  for (const { userId, url } of await db.listImageReferences()) {
    const parsed = parseMediaUrl(url);
    if (!parsed || (await db.imageExists(parsed.name))) continue;
    const file = path.join(LEGACY_DIR(parsed.kind), parsed.name);
    if (!fs.existsSync(file)) {
      missing += 1;
      continue;
    }
    const buf = fs.readFileSync(file);
    const ext = sniffImage(buf);
    if (!ext) continue;
    await db.saveImage({ id: parsed.name, userId, kind: parsed.kind, mime: MIME[ext], data: buf });
    imported += 1;
  }
  if (imported) {
    console.log(`Copied ${imported} image file(s) from ${db.DATA_DIR} into the database.`);
    console.log('  The files were left in place; once you have checked the app you can delete');
    console.log(`  ${LEGACY_DIR('photos')} and ${LEGACY_DIR('backgrounds')}.`);
  }
  if (missing) console.warn(`${missing} image(s) referenced in the database were not found on disk.`);
  return { imported, missing };
}
