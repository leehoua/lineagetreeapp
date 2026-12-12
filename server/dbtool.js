/**
 * Database tools — work with the local file and with Turso.
 *
 *   npm run db:check              Connect using .env, apply migrations, show row counts
 *   npm run db:push               Copy the local file (server/data/lineage.db) UP to Turso
 *   npm run db:push -- <file>     Copy another database file up instead (e.g. one made by db:pull)
 *   npm run db:push -- --force    …even if the Turso database already has accounts (merges, keeps existing rows)
 *   npm run db:pull               Copy Turso DOWN into a new local file (server/data/lineage-from-turso-<time>.db)
 *   npm run db:backup [-- dir]    Snapshot of the current database (local or Turso), images included
 */
import './env.js';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '@libsql/client';
import { DATA_DIR, DB_FILE, TABLES, connectionConfig, describeTarget, explainError, migrate, printEnvWarnings } from './db.js';

const [command = 'check', ...rest] = process.argv.slice(2);
const force = rest.includes('--force');
const arg = rest.find((a) => !a.startsWith('--'));
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
const localConfig = (file = DB_FILE) => ({ url: pathToFileURL(file).href });

function tursoConfig() {
  const url = process.env.TURSO_DATABASE_URL?.trim();
  if (!url) {
    console.error('TURSO_DATABASE_URL is not set. Run "vercel env pull .env.development.local", or copy .env.example to .env and fill in your Turso URL and token.');
    process.exit(1);
  }
  return { url, authToken: process.env.TURSO_AUTH_TOKEN?.trim() || undefined };
}

async function counts(client) {
  const out = {};
  for (const t of TABLES) out[t] = Number((await client.execute(`SELECT COUNT(*) AS n FROM ${t}`)).rows[0].n);
  return out;
}

const valueBytes = (v) => (v instanceof ArrayBuffer ? v.byteLength : typeof v === 'string' ? v.length : 8);
const toArg = (v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v);

/**
 * Copy every row of every table from one database to another (existing rows in the target are kept).
 * Rows are sent in batches of at most ~768 KB, so large image pieces never make one huge request.
 */
async function copyAll(source, target) {
  await migrate(target);
  const copied = {};
  for (const table of TABLES) {
    copied[table] = 0;
    const pageSize = table === 'image_chunks' ? 8 : 500;
    for (let offset = 0; ; offset += pageSize) {
      const { rows, columns } = await source.execute(`SELECT * FROM ${table} ORDER BY rowid LIMIT ${pageSize} OFFSET ${offset}`);
      if (!rows.length) break;
      const sql = `INSERT OR IGNORE INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`;
      let batch = [];
      let bytes = 0;
      for (const r of rows) {
        const args = columns.map((c) => toArg(r[c]));
        batch.push({ sql, args });
        bytes += columns.reduce((n, c) => n + valueBytes(r[c]), 0);
        if (bytes >= 768 * 1024) {
          await target.batch(batch, 'write');
          batch = [];
          bytes = 0;
        }
      }
      if (batch.length) await target.batch(batch, 'write');
      copied[table] += rows.length;
      if (rows.length < pageSize) break;
    }
  }
  return copied;
}

const print = (label, obj) => console.log(`${label}: ${Object.entries(obj).map(([k, v]) => `${k} ${v}`).join(', ')}`);

async function main() {
  printEnvWarnings();
  switch (command) {
    case 'check': {
      const config = connectionConfig();
      const client = createClient(config);
      const t0 = Date.now();
      const version = await migrate(client);
      console.log(`Connected to ${describeTarget(config)} in ${Date.now() - t0} ms (schema v${version})`);
      print('Rows', await counts(client));
      client.close();
      break;
    }

    case 'push': {
      const sourceFile = arg ? path.resolve(arg) : DB_FILE;
      if (!fs.existsSync(sourceFile)) throw new Error(`No database file at ${sourceFile}`);
      const source = createClient(localConfig(sourceFile));
      const target = createClient(tursoConfig());
      await migrate(source);
      await migrate(target);
      const existing = await counts(target);
      if (existing.users > 0 && !force) {
        console.error(`Turso already has ${existing.users} account(s). Nothing was copied.`);
        console.error('Run "npm run db:push -- --force" to merge your local data in anyway (existing rows are kept).');
        process.exit(1);
      }
      console.log(`Copying ${describeTarget(localConfig(sourceFile))}\n     → ${describeTarget(tursoConfig())}`);
      print('Copied', await copyAll(source, target));
      print('Turso now has', await counts(target));
      console.log('Image files from older versions are copied into the database the next time the server starts.');
      source.close();
      target.close();
      break;
    }

    case 'pull': {
      const file = arg || path.join(DATA_DIR, `lineage-from-turso-${stamp()}.db`);
      if (fs.existsSync(file)) throw new Error(`${file} already exists — choose another name`);
      const source = createClient(tursoConfig());
      const target = createClient(localConfig(file));
      print('Copied', await copyAll(source, target));
      console.log(`Saved to ${file}\nTo use it locally: remove TURSO_DATABASE_URL from .env and set DB_FILE=${file}`);
      source.close();
      target.close();
      break;
    }

    case 'backup': {
      const dest = arg || path.join(DATA_DIR, 'backups', stamp());
      fs.mkdirSync(dest, { recursive: true });
      const config = connectionConfig();
      const source = createClient(config);
      const target = createClient(localConfig(path.join(dest, 'lineage.db')));
      await migrate(source);
      const copied = await copyAll(source, target);
      source.close();
      target.close();
      console.log(`Backed up ${describeTarget(config)} (images included) → ${path.join(dest, 'lineage.db')}`);
      print('Rows', copied);
      break;
    }

    default:
      console.error(`Unknown command "${command}". Use: check, push, pull, backup`);
      process.exit(1);
  }
}

main().catch((err) => {
  console.error(`\n${command} failed: ${explainError(err)}`);
  process.exit(1);
});
