# Family Lineage (React + Vite + Express + Turso/SQLite)

An interactive ancestor tree where every user signs in and maps out their own family.

## Quick start
```bash
npm install
npm run dev        # API on :3001 + Vite on http://localhost:5173
```
Open http://localhost:5173, create an account, and start adding people.
To try it with data, open the user menu → **Load sample family**.

### Production
```bash
npm run build
npm start          # serves the API and the built app on http://localhost:3001
```
Settings go in `.env` (copy `.env.example`). Set `JWT_SECRET` (and optionally `PORT`, `DATA_DIR`, `DB_FILE`) in production. Without
`JWT_SECRET`, a random secret is generated once and kept in `server/data/.secret`.

## Deploy to Vercel
The website is built by Vite and served by Vercel; the Express API runs as one Vercel Function
(`api/index.js` → `server/index.js`). `vercel.json` sends `/api/*` and `/media/*` to that function.

1. **Give the project a Turso database** (Production environment). Either:
   - a Turso database through Vercel: `vercel integration list --all`, then
     `vercel integration resource connect <name>` (or `vercel install tursocloud` to create one), or
   - your own Turso database: `vercel env add TURSO_DATABASE_URL production` and
     `vercel env add TURSO_AUTH_TOKEN production`, pasting the values from your `.env`.
2. **Set a login secret:** `vercel env add JWT_SECRET production` and paste a long random value
   (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`).
   Without it, a secret derived from the Turso token is used.
3. **Deploy:** push to GitHub (if the project is connected to Git) or run `vercel --prod`.
4. **Check:** open `https://<your-site>/api/health` — it should say `"database":"turso"`.

On Vercel the server never uses a local database file (it would be wiped); without Turso settings every
request answers with a clear "No Turso database is configured" message. Uploads are limited to 4.5 MB
per request by Vercel; photos are shrunk in the browser well below that.

## Database (Turso / libSQL)
The server uses [`@libsql/client`](https://docs.turso.tech/sdk/ts/reference), so the same code runs on either:

| `.env` | Where the data lives |
| --- | --- |
| `TURSO_DATABASE_URL` empty | local SQLite file **`server/data/lineage.db`** (default, no account needed) |
| `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` set | your **Turso cloud database** |

### Connect to Turso
1. Install the Turso CLI and sign in (`brew install tursodatabase/tap/turso`, then `turso auth signup` / `turso auth login`;
   other platforms: https://docs.turso.tech/cli/installation).
2. Create the database and get its credentials:
   ```bash
   turso db create lineage
   turso db show lineage --url        # → libsql://lineage-<you>.turso.io
   turso db tokens create lineage     # → long token
   ```
3. `cp .env.example .env` and paste the two values into `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.
4. Check the link: `npm run db:check` → *Connected to Turso cloud database … (schema v2)*.
   Tables are created automatically on first connect.
5. **Already have data in the local file?** Copy it up once: `npm run db:push`
   (it refuses if Turso already has accounts; `npm run db:push -- --force` merges instead).
6. Start the app as usual (`npm run dev` / `npm start`). The server log shows which database it is using.

Never commit `.env` (it's git-ignored) — the token gives full access to the database.

### Use a Turso database created through Vercel
Vercel's Turso integration (Storage → Turso Cloud) provides the same two settings,
`TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`, so no code changes are needed:
1. In the Vercel dashboard: **Storage → Create Database → Turso Cloud**, then **Connect** it to your project.
2. In this folder: `npm i -g vercel`, `vercel login`, `vercel link` (choose that project), then
   `vercel env pull .env.development.local`.
   The server reads `.env.development.local` automatically, and it takes priority over `.env`.
3. `npm run db:check` should now show the Vercel database (empty, tables created automatically).
4. **Moving your existing data across:** before step 2, run `npm run db:pull` to download a copy from your
   current database (`server/data/lineage-from-turso-<time>.db`); after step 3, upload it with
   `npm run db:push -- server/data/lineage-from-turso-<time>.db`. Images are included.
5. `npm run dev` — the log shows which database is in use.

Settings files (earlier ones win): `.env.local` → `.env.development.local` → `.env`.

### Database commands
| Command | What it does |
| --- | --- |
| `npm run db:check` | Connect with the current `.env`, apply migrations, print row counts |
| `npm run db:push` | Copy the local file up to Turso (`npm run db:push -- <file>` copies another file, e.g. one from `db:pull`) |
| `npm run db:pull` | Copy Turso down into a new local file (`server/data/lineage-from-turso-<time>.db`) |
| `npm run db:backup` | Snapshot of the current database (local or Turso), images included → `server/data/backups/<time>/lineage.db` |

### Tables
| Table | Contents |
| --- | --- |
| `users` | accounts — name, email (unique, case-insensitive), bcrypt password hash |
| `trees` | one row per user — tree name, home person, last saved |
| `people` | every person, keyed by `(user_id, id)` — name, gender, years, living, birthplace, notes, photo, `father_id` / `mother_id` / `spouse_id` |
| `settings` | per-user theme, background photo **URL**, photo fade, extended-family switch |
| `images` | every uploaded image — people's photos and backgrounds: owner, type, size, upload time |
| `image_chunks` | the image bytes, in 256 KB pieces (keeps every row and request to Turso small) |
| `schema_migrations` | which schema versions have been applied |

- Saving a tree is one atomic batch (one round trip to Turso): people added, updated and removed together.
- Schema changes live in `MIGRATIONS` in `server/db.js` and are applied automatically on start (local or Turso).
- **Images are stored in the database** (Turso or the local file), so everything is in the cloud.
  They're served from `/media/photos/<random>.jpg` and `/media/backgrounds/<random>.jpg`; names are random
  UUIDs, so they can't be guessed. The server keeps recently used images in memory (64 MB) and browsers cache
  them, so each image is fetched from Turso only once.
- Photos are shrunk in the browser before upload (portraits 480 px square, backgrounds max 2400 px JPEG);
  uploads up to 5 MB (photos) / 10 MB (backgrounds) are accepted and checked to really be images.
- Replacing or removing a photo deletes the old image; photos no longer used by anyone in the tree are deleted
  automatically (after an hour, so unsaved edits are never affected).
- **Upgrading:** image files from earlier versions (`server/data/photos/`, `server/data/backgrounds/`) that are
  still in use are copied into the database automatically on start — the server log says how many. The files
  are left in place; delete those folders once you've checked the app. An old `server/data/db.json` and photos
  stored as text by the oldest versions are converted automatically too.
- Inspect the data with `turso db shell lineage` (cloud) or any SQLite tool on `server/data/lineage.db` (local).

## Features
- **Accounts** – register / sign in, private tree per user, profile (name, tree name, password change)
- **Editing** – click anyone to view details → *Edit details* (name, gender, birth/death year,
  living, birthplace, notes, photo).
- **Photos for everyone** – click the camera button on a person's photo in their panel (or use
  *Edit details*). Photos are shrunk in the browser (480 px square),
  stored in the database (Turso), and you confirm before a photo is applied.
- **Card labels** – your card is marked **YOU**; every other card shows the person's title
  (e.g. *Paternal grandmother*, *First cousin*) and a generation marker on the photo
  (↑2 = two generations above you, ↓1 = one below).
- **Panels close when you click away** (or press Esc). If the editor has unsaved changes you're
  asked whether to discard them; panning the tree or clicking another person doesn't close it.
- **Extended family** – click anyone (or **+ Add relative** in the header for yourself) and add a
  father, mother, brother, sister, son, daughter, spouse, or paternal/maternal uncle or aunt.
  Cousins, nieces, nephews and grandchildren are added from their parent's card. Missing
  in-between people are created as "Unknown father/mother" cards you can fill in later.
  Each person's panel shows their relationship to you (e.g. *Maternal first cousin, once removed*).
- **Extended family switch** – show or hide siblings, aunts, uncles and cousins to see just the direct line.
- **Confirmations** – saving edits shows a before → after review of every changed field; adding a
  person shows who they'll be; deleting lists everyone who would be removed with them. Nothing changes
  until you confirm (Esc or Cancel backs out; for deletes, Enter defaults to Cancel).
- **Show / hide any branch** – small buttons on the lines: above a person hides their ancestors,
  under a parent couple hides that person's brothers & sisters, under any couple hides their children
  and descendants. Hidden branches show a **+N** badge with how many people are tucked away.
  **Collapse** hides everything beyond grandparents; **Expand all** shows everything.
- Scrolling inside the detail or appearance panel scrolls the panel only — it never zooms the tree.
- **Auto-save** – changes save to the server automatically; status shows in the footer
- **Themes** – Classic, Midnight, Heritage, Forest, Ocean (Appearance panel)
- **Background photo** – upload your own, with a fade slider so the tree stays readable
- **Layout** – Paternal / Maternal labels, drag to pan, scroll to zoom
- **Header & footer** – tree name + stats, tools, user menu; legend, hints and save status

## Project structure
```
server/
  index.js     Express API (auth, profile, tree, settings) + serves dist/ in production
  db.js        schema, migrations and queries (@libsql/client: local file or Turso)
  media.js     images: upload checks, storing in / serving from the database, file import
  dbtool.js    npm run db:check / db:push / db:pull / db:backup
src/
  pages/       AuthPage (sign in / register), TreePage (main app)
  components/  Header, Footer, TreeView, ConfirmDialog, PersonCard, PersonPanel, AppearancePanel, ProfileModal
  context/     AuthContext (session + token)
  utils/       tree.js (data model + add/edit/delete relatives)
               layout.js (positions every card; contour packing so branches never overlap)
               relationships.js (names like "paternal aunt", "second cousin")
               image.js (client-side photo resizing)
  themes.js    Theme definitions (CSS variables)
  data/        sampleFamily.js (the Stevens–Sanders sample tree)
  styles/      base, tree, panels, auth CSS
```

## API
| Method | Path | Purpose |
| --- | --- | --- |
| POST | /api/auth/register | Create account `{name, email, password, gender}` |
| POST | /api/auth/login | Sign in `{email, password}` |
| GET / PUT | /api/me | Get / update profile `{name}` |
| PUT | /api/me/password | `{currentPassword, newPassword}` |
| GET / PUT | /api/tree | Load / save the user's tree |
| GET / PUT | /api/settings | Theme, background photo, overlay, extended-family switch |

All routes except register/login need `Authorization: Bearer <token>`.

## Notes
- `server/data/` holds the local database file (when Turso isn't used) and the login secret; it's git-ignored.
- Needs Node.js 18 or newer (`@libsql/client` requirement).
