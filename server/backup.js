/**
 * Backup of everything in the data folder (safe while the server is running):
 *   npm run db:backup             → server/data/backups/<timestamp>/{lineage.db, backgrounds/, photos/}
 *   npm run db:backup -- my-dir   → custom folder
 */
import path from 'node:path';
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { DATA_DIR, DB_FILE } from './db.js';
import { MEDIA } from './media.js';

const dest = process.argv[2]
  || path.join(DATA_DIR, 'backups', new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(dest, { recursive: true });

// consistent snapshot of the database, even mid-write
const db = new Database(DB_FILE, { readonly: true });
await db.backup(path.join(dest, 'lineage.db'));
db.close();

// photo files (backgrounds/ and photos/)
let photos = 0;
for (const [name, { dir }] of Object.entries(MEDIA)) {
  fs.cpSync(dir, path.join(dest, name), { recursive: true, filter: (f) => !f.endsWith('.tmp') });
  photos += fs.readdirSync(dir).filter((f) => !f.endsWith('.tmp')).length;
}

console.log(`Backed up database + ${photos} photo file(s) → ${dest}`);
process.exit(0);
