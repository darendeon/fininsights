# Deploying FinInsights on Cloudflare Workers + Cloudflare D1 (Free Tier)

Everything in this folder is pre-configured for **Cloudflare Workers with Static Assets** (`wrangler.jsonc`, `src/worker.js`, `.assetsignore`) and **Cloudflare D1** (`migrations/0001_init.sql`) — using the exact same GitHub + Cloudflare Dashboard workflow as BRC Inventory.

## 1. Upload to GitHub
1. Create a new repository on GitHub (for example, `fininsights-web`).
2. Upload/push the files from `c:\Android Studio\FinInsights Web Application` to the root of your repository *(exclude `serve.ps1` if you want, though `.assetsignore` already keeps non-public files out of the deployed static bundle)*.
   - Make sure there is **no `wrangler.toml`** file in the repository so Cloudflare uses `wrangler.jsonc`.

## 2. Create the Worker from GitHub in Cloudflare Dashboard
1. Open the [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create**.
2. Choose **Continue with GitHub** and select your `fininsights-web` repository.
3. Leave the **Build command** empty *(no build step is needed)* and set **Deploy command** to `npx wrangler deploy`.
4. Click **Save and Deploy** — Cloudflare deploys `fininsights-web` with all static assets and `src/worker.js`.

## 3. Create & Bind the D1 Database (Free Tier)
1. In Cloudflare Dashboard, go to **Storage & Databases → D1 SQL Database** → **Create**.
2. Name the database **`fininsights-db`** and click **Create**.
   - *(Optional)* Open the database **Console** tab and run `migrations/0001_init.sql` — `src/worker.js` also auto-creates `ledgers`, `ledger_backups`, and the index on the very first `/api/*` request.
3. Go to **Workers & Pages → `fininsights-web` → Settings → Bindings → Add → D1 database**:
   - **Variable name**: **`DB`** *(or **`MY_DB`** — `src/worker.js` supports both)*
   - **D1 database**: **`fininsights-db`**
   - Click **Save** and trigger a **Deploy** (or push any change to GitHub).

## 4. Verify Live Deployment
Visit:
```
https://fininsights-web.<your-subdomain>.workers.dev/api/health
```
You should see:
```json
{"ok":true,"runtime":"cloudflare-workers","database":"d1","d1Bound":true}
```
Then open `https://fininsights-web.<your-subdomain>.workers.dev/` to use FinInsights live with Cloudflare D1 syncing automatically.
