const MAX_PAYLOAD_BYTES = 1_800_000; // Stay safely under D1 2MB row limit
const MAX_BACKUPS_PER_WORKSPACE = 10;

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS ledgers (
    workspace_hash TEXT PRIMARY KEY,
    data_json TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ledger_backups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_hash TEXT NOT NULL,
    label TEXT NOT NULL,
    data_json TEXT NOT NULL,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ledger_backups_ws_created
    ON ledger_backups (workspace_hash, created_at DESC, id DESC)`
];

let schemaReadyPromise = null;

async function ensureSchema(db) {
  if (!schemaReadyPromise) {
    schemaReadyPromise = db
      .batch(SCHEMA_STATEMENTS.map(sql => db.prepare(sql)))
      .catch(err => {
        schemaReadyPromise = null;
        throw err;
      });
  }
  return schemaReadyPromise;
}

const SECURITY_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff"
};

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: SECURITY_HEADERS
  });
}

async function hashSyncKey(syncKey) {
  const bytes = new TextEncoder().encode(syncKey);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

function readSyncKey(request) {
  const raw = request.headers.get("X-Sync-Key") || "";
  const trimmed = raw.trim();
  if (trimmed.length < 12 || trimmed.length > 256) return null;
  return trimmed;
}

async function parseLedgerPayload(request) {
  const declaredLen = Number(request.headers.get("Content-Length") || 0);
  if (Number.isFinite(declaredLen) && declaredLen > MAX_PAYLOAD_BYTES) {
    return { error: "Ledger payload exceeds 1.8 MB D1 row limit.", status: 413 };
  }
  const text = await request.text();
  if (!text) return { error: "Request body is required.", status: 400 };
  const byteLength = new TextEncoder().encode(text).length;
  if (byteLength > MAX_PAYLOAD_BYTES) {
    return { error: "Ledger payload exceeds 1.8 MB D1 row limit.", status: 413 };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: "Invalid JSON payload.", status: 400 };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { error: "Payload must be a JSON object.", status: 400 };
  }
  const ledgerObj = parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)
    ? parsed.data
    : parsed;
  const serialized = JSON.stringify(ledgerObj);
  const serializedBytes = new TextEncoder().encode(serialized).length;
  if (serializedBytes > MAX_PAYLOAD_BYTES) {
    return { error: "Ledger JSON exceeds 1.8 MB D1 row limit.", status: 413 };
  }
  return {
    serialized,
    sizeBytes: serializedBytes,
    label: typeof parsed.label === "string" ? parsed.label.trim().slice(0, 80) : ""
  };
}

function getD1Binding(env) {
  return env && (env.DB || env.MY_DB) ? (env.DB || env.MY_DB) : null;
}

async function ensureDbReady(env) {
  const db = getD1Binding(env);
  if (!db) {
    return { ok: false, response: jsonResponse({ ok: false, error: "D1 binding 'DB' is not configured." }, 503) };
  }
  await ensureSchema(db);
  return { ok: true, db };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (!pathname.startsWith("/api/")) {
      if (env && env.ASSETS) {
        return env.ASSETS.fetch(request);
      }
      return new Response("Not Found", { status: 404 });
    }

    if (pathname === "/api/health" && request.method === "GET") {
      const db = getD1Binding(env);
      if (!db) {
        return jsonResponse({ ok: false, runtime: "cloudflare-workers", database: "d1", d1Bound: false }, 200);
      }
      try {
        await ensureSchema(db);
        await db.prepare("SELECT 1 AS ok").first();
        return jsonResponse({ ok: true, runtime: "cloudflare-workers", database: "d1", d1Bound: true });
      } catch (err) {
        console.error(JSON.stringify({ event: "health_check_failed", error: err?.message || String(err) }));
        return jsonResponse({ ok: false, runtime: "cloudflare-workers", database: "d1", d1Bound: true, error: err.message }, 500);
      }
    }

    let db;
    try {
      const dbCheck = await ensureDbReady(env);
      if (!dbCheck.ok) return dbCheck.response;
      db = dbCheck.db;
    } catch (err) {
      console.error(JSON.stringify({ event: "d1_schema_init_failed", error: err?.message || String(err) }));
      return jsonResponse({ ok: false, error: err?.message || "Failed to initialize D1 schema." }, 500);
    }

    const syncKey = readSyncKey(request);
    if (!syncKey) {
      return jsonResponse({ ok: false, error: "Missing or invalid X-Sync-Key header (min 12 chars)." }, 401);
    }
    const workspaceHash = await hashSyncKey(syncKey);

    try {
      // GET /api/ledger
      if (pathname === "/api/ledger" && request.method === "GET") {
        const row = await db.prepare(
          "SELECT data_json, version, size_bytes, updated_at FROM ledgers WHERE workspace_hash = ?"
        ).bind(workspaceHash).first();

        if (!row) {
          return jsonResponse({ ok: true, exists: false, version: 0, sizeBytes: 0, updatedAt: null, data: null });
        }
        return jsonResponse({
          ok: true,
          exists: true,
          version: row.version,
          sizeBytes: row.size_bytes,
          updatedAt: row.updated_at,
          data: JSON.parse(row.data_json)
        });
      }

      // PUT /api/ledger
      if (pathname === "/api/ledger" && request.method === "PUT") {
        const parsed = await parseLedgerPayload(request);
        if (parsed.error) return jsonResponse({ ok: false, error: parsed.error }, parsed.status);

        const now = Date.now();
        await db.prepare(
          `INSERT INTO ledgers (workspace_hash, data_json, version, size_bytes, updated_at)
           VALUES (?, ?, 1, ?, ?)
           ON CONFLICT(workspace_hash) DO UPDATE SET
             data_json = excluded.data_json,
             version = ledgers.version + 1,
             size_bytes = excluded.size_bytes,
             updated_at = excluded.updated_at`
        ).bind(workspaceHash, parsed.serialized, parsed.sizeBytes, now).run();

        const updated = await db.prepare(
          "SELECT version, size_bytes, updated_at FROM ledgers WHERE workspace_hash = ?"
        ).bind(workspaceHash).first();

        return jsonResponse({
          ok: true,
          version: updated?.version || 1,
          sizeBytes: updated?.size_bytes || parsed.sizeBytes,
          updatedAt: updated?.updated_at || now
        });
      }

      // GET /api/backups
      if (pathname === "/api/backups" && request.method === "GET") {
        const res = await db.prepare(
          "SELECT id, label, size_bytes, created_at FROM ledger_backups WHERE workspace_hash = ? ORDER BY created_at DESC, id DESC LIMIT ?"
        ).bind(workspaceHash, MAX_BACKUPS_PER_WORKSPACE).all();

        const backups = (res.results || []).map(r => ({
          id: r.id,
          label: r.label,
          sizeBytes: r.size_bytes,
          createdAt: r.created_at
        }));
        return jsonResponse({ ok: true, backups });
      }

      // POST /api/backups
      if (pathname === "/api/backups" && request.method === "POST") {
        const parsed = await parseLedgerPayload(request);
        if (parsed.error) return jsonResponse({ ok: false, error: parsed.error }, parsed.status);

        const now = Date.now();
        const label = parsed.label || `Snapshot ${new Date(now).toISOString().slice(0, 16).replace("T", " ")} UTC`;
        const insertRes = await db.prepare(
          "INSERT INTO ledger_backups (workspace_hash, label, data_json, size_bytes, created_at) VALUES (?, ?, ?, ?, ?)"
        ).bind(workspaceHash, label, parsed.serialized, parsed.sizeBytes, now).run();

        // Keep only latest 10 snapshots per workspace to stay lean on D1 Free Tier
        await db.prepare(
          `DELETE FROM ledger_backups
           WHERE workspace_hash = ?
             AND id NOT IN (
               SELECT id FROM ledger_backups
               WHERE workspace_hash = ?
               ORDER BY created_at DESC, id DESC
               LIMIT ?
             )`
        ).bind(workspaceHash, workspaceHash, MAX_BACKUPS_PER_WORKSPACE).run();

        return jsonResponse({
          ok: true,
          id: insertRes.meta?.last_row_id || null,
          label,
          sizeBytes: parsed.sizeBytes,
          createdAt: now
        }, 201);
      }

      // GET/DELETE /api/backups/:id
      const backupIdMatch = pathname.match(/^\/api\/backups\/(\d+)$/);
      if (backupIdMatch) {
        const backupId = Number(backupIdMatch[1]);
        if (request.method === "GET") {
          const row = await db.prepare(
            "SELECT id, label, data_json, size_bytes, created_at FROM ledger_backups WHERE id = ? AND workspace_hash = ?"
          ).bind(backupId, workspaceHash).first();
          if (!row) return jsonResponse({ ok: false, error: "Snapshot not found." }, 404);
          return jsonResponse({
            ok: true,
            id: row.id,
            label: row.label,
            sizeBytes: row.size_bytes,
            createdAt: row.created_at,
            data: JSON.parse(row.data_json)
          });
        }
        if (request.method === "DELETE") {
          const del = await db.prepare(
            "DELETE FROM ledger_backups WHERE id = ? AND workspace_hash = ?"
          ).bind(backupId, workspaceHash).run();
          return jsonResponse({ ok: true, deleted: (del.meta?.changes || 0) > 0 });
        }
      }

      return jsonResponse({ ok: false, error: "API route not found." }, 404);
    } catch (err) {
      console.error(JSON.stringify({ event: "d1_request_failed", method: request.method, path: pathname, error: err?.message || String(err) }));
      return jsonResponse({ ok: false, error: err?.message || "Internal D1 error." }, 500);
    }
  }
};
