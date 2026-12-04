# Deploying FinInsights on Cloudflare Workers + Cloudflare D1 (Free Tier)

Everything in this folder is pre-configured for **Cloudflare Workers with Static Assets** (`wrangler.jsonc`, `src/worker.js`, `public/`) and **Cloudflare D1** (`migrations/0001_init.sql`, `migrations/0002_users_auth.sql`) with strict **per-user Email + Password authentication & data isolation** (no external Google OAuth required).

## 1. Upload to GitHub
Upload/push the contents of `c:\Android Studio\FinInsights Web Application` to the root of your GitHub repository:
- `public/` (all frontend HTML/JS/CSS/SVG/PNG/manifest/SW files)
- `src/` (`src/worker.js`)
- `migrations/` (`migrations/0001_init.sql`, `migrations/0002_users_auth.sql`)
- `wrangler.jsonc`
- `package.json`

Make sure there is **no `wrangler.toml`** file in the repository so Cloudflare uses `wrangler.jsonc`.

## 2. Authentication & Per-User Data Isolation
- Every user signs up or signs in with **Email + Password** (`/api/auth/register`, `/api/auth/login`), hashed with PBKDF2-SHA256 in Cloudflare Workers and authenticated via an `HttpOnly` session cookie (`fi_session`).
- All ledger rows and snapshots in Cloudflare D1 are strictly partitioned by `usr_<userId>` derived from the authenticated session, and browser storage (`localStorage` / IndexedDB / in-memory UI state) is strictly scoped per user and wiped on sign-out.
- Works immediately out of the box with zero third-party OAuth keys.

## 3. Deploy via Cloudflare Workers Builds
1. Open the [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **`fininsights`**.
2. In **Settings → Build**:
   - **Build command**: *(leave blank)*
   - **Deploy command**: `npx wrangler deploy`
3. Trigger a **Deploy** (or push to GitHub).
   - `wrangler.jsonc` already points static assets to **`./public`** and preserves the **`DB`** D1 binding (`98727d23-28cf-4d63-8da9-e857c68703a5`).
   - `src/worker.js` automatically ensures `users`, `sessions`, `ledgers`, and `ledger_backups` exist on the first `/api/*` request.

## 4. Verify Live Deployment
Visit:
```
https://fininsights.<your-subdomain>.workers.dev/api/health
```
It should return:
```json
{"ok":true,"runtime":"cloudflare-workers","database":"d1","d1Bound":true}
```
Then open `https://fininsights.<your-subdomain>.workers.dev/` — every user gets an isolated account via **Email + Password**.
