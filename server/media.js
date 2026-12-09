/**
 * Image files live in the data folder and are served from /media:
 *   server/data/backgrounds/  →  /media/backgrounds/<random>.jpg   (tree background photos)
 *   server/data/photos/       →  /media/photos/<random>.jpg        (people's portrait photos)
 *
 * File names are random UUIDs, so a photo's URL can't be guessed. The database stores only
 * the URL, never the image itself.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR } from './db.js';

export const MEDIA = {
  backgrounds: { dir: path.join(DATA_DIR, 'backgrounds'), url: '/media/backgrounds' },
  photos: { dir: path.join(DATA_DIR, 'photos'), url: '/media/photos' },
};
export const BACKGROUND_DIR = MEDIA.backgrounds.dir;
export const BACKGROUND_URL = MEDIA.backgrounds.url;
export const PHOTO_DIR = MEDIA.photos.dir;
export const PHOTO_URL = MEDIA.photos.url;
export const MAX_BACKGROUND_BYTES = 10 * 1024 * 1024;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

Object.values(MEDIA).forEach(({ dir }) => fs.mkdirSync(dir, { recursive: true }));

const NAME_RE = /^[0-9a-f-]{36}\.(jpg|png|webp|gif)$/;

/** Detect the image type from its first bytes (never trust the client's content-type). */
export function sniffImage(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf.length > 6 && ['GIF87a', 'GIF89a'].includes(buf.toString('ascii', 0, 6))) return 'gif';
  return null;
}

/** Write image bytes into the data folder; returns the public URL. */
export function saveImageFile(kind, buf, ext) {
  const { dir, url } = MEDIA[kind];
  const name = `${crypto.randomUUID()}.${ext}`;
  const file = path.join(dir, name);
  fs.writeFileSync(`${file}.tmp`, buf);
  fs.renameSync(`${file}.tmp`, file); // atomic: never leaves a half-written photo
  return `${url}/${name}`;
}

/** Is this one of our media URLs of the given kind? */
export function isMediaUrl(kind, url) {
  return typeof url === 'string' && url.startsWith(`${MEDIA[kind].url}/`) && NAME_RE.test(path.basename(url));
}

/** Delete a saved image (ignores anything that isn't one of ours). */
export function deleteImageFile(kind, url) {
  if (!isMediaUrl(kind, url)) return;
  fs.rm(path.join(MEDIA[kind].dir, path.basename(url)), { force: true }, () => {});
}

/** Convert a data: URL (how older versions stored images) into a file. */
export function dataUrlToFile(kind, dataUrl) {
  const m = /^data:image\/[a-z+]+;base64,(.+)$/s.exec(dataUrl || '');
  if (!m) return null;
  const buf = Buffer.from(m[1], 'base64');
  const ext = sniffImage(buf);
  return ext ? saveImageFile(kind, buf, ext) : null;
}

// backwards-compatible names used for backgrounds
export const saveBackgroundFile = (buf, ext) => saveImageFile('backgrounds', buf, ext);
export const deleteBackgroundFile = (url) => deleteImageFile('backgrounds', url);
