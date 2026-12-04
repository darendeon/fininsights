# FinInsights Web Application

Standalone web & PWA version of the **FinInsights** app from `C:\Android Studio\Debt Manager\debtflow_android_project`.

## Features Included
- **Exact FinInsights UI & Flows**: Debts (`Owe Me` / `I Owe` / Net Balance), Savings & Investments, Credit Cards, Bank Accounts & Recurring Transactions Calendar, Analytics & Reports charts, Settings & Preferences, Light/Dark/System themes, 4-digit PIN lock, custom categories & icons, and circular profile avatar cropper.
- **Standalone Web Bridge (`web-bridge.js`)**:
  - **Authentication & Isolation**: Per-user Email + Password login (`src/worker.js` PBKDF2-SHA256 + `HttpOnly` cookie sessions in D1, plus PBKDF2 local fallback), isolating each user's transactions, settings, and snapshots (`usr_<userId>` in D1 and `__u_<userId>` in browser storage).
  - **Storage**: Per-user scoped `localStorage` + IndexedDB (`FinInsightsWebDB`) mirror + Cloudflare D1 cloud sync.
  - **Backup & Restore**: Local `.json` backup export/import, IndexedDB backup snapshots, and Cloudflare D1 cloud sync & point-in-time snapshots.
  - **Bank Email & Card Statement Parsing**: Browser-side parser supporting `.eml` / `.txt` uploads or pasted bank alert emails & card statements.
  - **PDF & CSV Exports**: Client-side PDF report generation via `html2pdf.bundle.min.js` and formatted UTF-8 BOM CSV ledger export.
  - **WebAuthn & Notifications**: Browser Passkey/Biometric verification fallback and Web Notifications API support.
  - **PWA Ready**: `manifest.json` and `sw.js` service worker for offline caching and desktop/mobile installation.

## Deploy on Cloudflare Workers + Cloudflare D1 (Free Tier)

This project is ready for a single-command **Cloudflare Workers + Static Assets + D1** deployment on Cloudflare's Free Tier (5 GB D1 storage, 5M reads/day, 100K writes/day, unlimited static asset requests).

### Prerequisites
- Install [Node.js LTS](https://nodejs.org/) (includes `npm` and `npx`)
- A free [Cloudflare](https://dash.cloudflare.com/) account

### Step-by-Step Deployment

1. **Install Wrangler & log in**
   ```powershell
   npm install
   npx wrangler login
   ```

2. **Create the Free-Tier D1 Database**
   ```powershell
   npx wrangler d1 create fininsights-db
   ```
   Copy the `database_id` printed in the terminal and paste it into `wrangler.jsonc` replacing `REPLACE_WITH_YOUR_D1_DATABASE_ID`.

3. **Apply the D1 Database Schema**
   ```powershell
   npm run d1:migrate:remote
   ```

4. **Deploy Worker + Static Frontend + D1**
   ```powershell
   npm run deploy
   ```

5. **Test Locally with Cloudflare D1 Emulator (optional)**
   ```powershell
   npm run d1:migrate:local
   npm run dev
   ```

### How Sync Works
- Every user signs in with their Email & Password; all changes are saved under user-scoped browser keys and synced automatically (debounced) to that user's isolated Cloudflare D1 workspace.
- Open **Settings → Data → Backup & Restore → D1 Cloud Snapshots** to push or pull your latest ledger across devices when signed into the same account, or save/restore point-in-time snapshots (retains latest 10).

## Run Locally (Zero-Dependency PowerShell Server)
If Node.js is not installed, run the included PowerShell static server (uses `localStorage` + IndexedDB + JSON export/import):

```powershell
powershell -ExecutionPolicy Bypass -File .\serve.ps1 -Port 8080
```

Then open `http://localhost:8080` in your browser.
