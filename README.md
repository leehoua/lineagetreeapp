# Family Lineage (React + Vite + Express + SQLite)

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
Set `JWT_SECRET` (and optionally `PORT`, `DATA_DIR`, `DB_FILE`) in production. Without
`JWT_SECRET`, a random secret is generated once and kept in `server/data/.secret`.

## Database (SQLite)
All data lives in one file: **`server/data/lineage.db`** (created automatically on first start).

| Table | Contents |
| --- | --- |
| `users` | accounts — name, email (unique, case-insensitive), bcrypt password hash |
| `trees` | one row per user — tree name, home person, last saved |
| `people` | every person, keyed by `(user_id, id)` — name, gender, years, living, birthplace, notes, photo, `father_id` / `mother_id` / `spouse_id` |
| `settings` | per-user theme, background photo **URL**, photo fade, extended-family switch |
| `photos` | portrait photo files each user uploaded (for automatic cleanup) |

- Saves run in a single transaction (people added, updated or removed together); WAL mode keeps reads fast.
- Schema changes are versioned with `PRAGMA user_version` in `server/db.js` — add a new entry to `MIGRATIONS`.
- **People's photos** are saved as files in **`server/data/photos/`** (served from `/media/photos/…`);
  the `photos` table records who uploaded each one, and photos no longer used by anyone in the
  tree are deleted automatically (after an hour, so unsaved edits are never affected).
- **Background photos** are saved as image files in **`server/data/backgrounds/`** (resized in the
  browser to max 2400 px JPEG, up to 10 MB accepted) and served from `/media/backgrounds/<random-name>.jpg`.
  The database stores only that URL. Replacing or removing a photo deletes the old file.
  File names are random UUIDs, so they can't be guessed.
- **Backup** (safe while running): `npm run db:backup` → `server/data/backups/<time>/` with the
  database, `backgrounds/` and `photos/`.
- **Upgrading:** photos and backgrounds stored inside the database by earlier versions are moved out
  to files automatically on start.
- **Upgrading from the JSON version:** an existing `server/data/db.json` is imported automatically on
  first start and renamed to `db.json.imported`.
- Inspect it with any SQLite tool, e.g. `sqlite3 server/data/lineage.db "select name, birth from people"`
  or DB Browser for SQLite.

## Features
- **Accounts** – register / sign in, private tree per user, profile (name, tree name, password change)
- **Editing** – click anyone to view details → *Edit details* (name, gender, birth/death year,
  living, birthplace, notes, photo).
- **Photos for everyone** – click the camera button on a person's photo in their panel (or use
  *Edit details*). Photos are shrunk in the browser (480 px square), saved as files in
  `server/data/photos/`, and you confirm before a photo is applied.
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
  db.js        SQLite schema, migrations and queries (better-sqlite3)
  media.js     photo & background files (save, delete, type check)
  backup.js    npm run db:backup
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
- `server/data/` holds the database and secret; it's git-ignored. Back it up if you deploy.
- `better-sqlite3` ships prebuilt binaries for Windows, macOS and Linux on current Node LTS versions,
  so `npm install` normally needs no compiler.
