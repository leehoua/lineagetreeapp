/**
 * Load settings from .env files in the project folder. Earlier files win:
 *   .env.local              your own overrides (optional; also written by some Vercel commands)
 *   .env.development.local  created by "vercel env pull .env.development.local" (Vercel's Turso database)
 *   .env                    your own settings (PORT, JWT_SECRET, or a Turso database you created yourself)
 * Variables already set in the environment (e.g. on Vercel itself) always win.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['.env.local', '.env.development.local', '.env'];
const fromShell = Boolean(process.env.TURSO_DATABASE_URL);

const parsed = Object.fromEntries(
  FILES.map((f) => {
    const file = path.join(root, f);
    return [f, fs.existsSync(file) ? dotenv.parse(fs.readFileSync(file)) : null];
  })
);

dotenv.config({ path: FILES.map((f) => path.join(root, f)), quiet: true });

/** Where TURSO_DATABASE_URL came from: a file name, "environment", or null. */
export const databaseUrlSource = fromShell
  ? 'environment'
  : FILES.find((f) => parsed[f]?.TURSO_DATABASE_URL?.trim()) || null;

/** Warnings worth showing at startup (e.g. Vercel settings pulled without a database). */
export const envWarnings = FILES.filter((f) => f !== '.env' && parsed[f])
  .filter((f) => parsed[f].VERCEL_OIDC_TOKEN !== undefined && !parsed[f].TURSO_DATABASE_URL)
  .map((f) => `${f} came from Vercel but has no TURSO_DATABASE_URL — the Turso database isn't connected to `
    + 'the Development environment of the linked Vercel project. Connect it, then run "vercel env pull .env.development.local" again.');
