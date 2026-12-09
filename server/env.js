/**
 * Load settings from .env files in the project folder. Earlier files win:
 *   .env.local              your own overrides (optional)
 *   .env.development.local  created by "vercel env pull .env.development.local" (Vercel's Turso database)
 *   .env                    your own settings (PORT, JWT_SECRET, or a Turso database you created yourself)
 * Variables already set in the environment (e.g. on Vercel itself) always win.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({
  path: ['.env.local', '.env.development.local', '.env'].map((f) => path.join(root, f)),
  quiet: true,
});
