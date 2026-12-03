-- FinInsights Cloudflare D1 Schema (Free Tier)
-- Stores isolated per-workspace ledgers and rolling point-in-time snapshots.

CREATE TABLE IF NOT EXISTS ledgers (
  workspace_hash TEXT PRIMARY KEY,
  data_json TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ledger_backups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_hash TEXT NOT NULL,
  label TEXT NOT NULL,
  data_json TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ledger_backups_ws_created
  ON ledger_backups (workspace_hash, created_at DESC, id DESC);
