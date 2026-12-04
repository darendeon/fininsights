const MAX_PAYLOAD_BYTES = 1_800_000; // Stay safely under D1 2MB row limit
const MAX_BACKUPS_PER_WORKSPACE = 10;
const SESSION_COOKIE_NAME = "fi_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const PBKDF2_ITERATIONS = 100_000;

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    password_hash TEXT,
    google_sub TEXT UNIQUE,
    auth_providers TEXT NOT NULL DEFAULT 'email',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user
    ON sessions (user_id, expires_at DESC)`,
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

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...SECURITY_HEADERS, ...extraHeaders }
  });
}

function bytesToHex(bytes) {
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex) {
  if (typeof hex !== "string" || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    const val = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(val)) return null;
    out[i] = val;
  }
  return out;
}

function constantTimeEqual(aBytes, bBytes) {
  if (!aBytes || !bBytes || aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) {
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
}

async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(String(value || ""));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return bytesToHex(new Uint8Array(digest));
}

async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    keyMaterial,
    256
  );
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`;
}

async function verifyPassword(password, storedHash) {
  if (typeof storedHash !== "string" || !storedHash) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2_sha256") return false;
  const iterations = Number(parts[1]);
  const salt = hexToBytes(parts[2]);
  const expected = hexToBytes(parts[3]);
  if (!Number.isFinite(iterations) || iterations < 10_000 || !salt || !expected) return false;

  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    keyMaterial,
    expected.length * 8
  );
  return constantTimeEqual(new Uint8Array(bits), expected);
}

function generateSessionToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

function readSessionToken(request) {
  const authHeader = request.headers.get("Authorization") || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token.length >= 24) return token;
  }
  const cookies = parseCookies(request.headers.get("Cookie") || "");
  const cookieToken = (cookies[SESSION_COOKIE_NAME] || "").trim();
  return cookieToken.length >= 24 ? cookieToken : null;
}

function buildSessionCookie(token, isHttps, maxAgeSeconds) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`
  ];
  if (isHttps) parts.push("Secure");
  return parts.join("; ");
}

function formatUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name || row.email.split("@")[0],
    avatarUrl: row.avatar_url || "",
    providers: String(row.auth_providers || "email").split(",").filter(Boolean)
  };
}

function normalizeEmail(raw) {
  return String(raw || "").trim().toLowerCase();
}

function isValidEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function readJsonBody(request, maxBytes = 32_768) {
  const declaredLen = Number(request.headers.get("Content-Length") || 0);
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    return { error: "Request body is too large.", status: 413 };
  }
  const text = await request.text();
  if (!text) return { error: "Request body is required.", status: 400 };
  if (new TextEncoder().encode(text).length > maxBytes) {
    return { error: "Request body is too large.", status: 413 };
  }
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { error: "JSON object body is required.", status: 400 };
    }
    return { data: parsed };
  } catch {
    return { error: "Invalid JSON body.", status: 400 };
  }
}

async function createUserSession(db, userId, isHttps) {
  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;

  await db.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)"
  ).bind(tokenHash, userId, expiresAt, now).run();

  // Prune expired sessions opportunistically
  await db.prepare(
    "DELETE FROM sessions WHERE user_id = ? AND expires_at < ?"
  ).bind(userId, now).run();

  return buildSessionCookie(token, isHttps, Math.floor(SESSION_TTL_MS / 1000));
}

async function getAuthenticatedUser(request, db) {
  const token = readSessionToken(request);
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const now = Date.now();

  const row = await db.prepare(
    `SELECT u.id, u.email, u.name, u.avatar_url, u.auth_providers, s.expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`
  ).bind(tokenHash).first();

  if (!row) return null;
  if (Number(row.expires_at || 0) <= now) {
    await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
    return null;
  }
  return formatUser(row);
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
    const isHttps = url.protocol === "https:";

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

    try {
      // ---------------------------------------------------------------------
      // Authentication Routes (Strict Per-User Isolation)
      // ---------------------------------------------------------------------
      if (pathname === "/api/auth/me" && request.method === "GET") {
        const user = await getAuthenticatedUser(request, db);
        return jsonResponse({
          ok: true,
          authenticated: Boolean(user),
          user
        });
      }

      if (pathname === "/api/auth/register" && request.method === "POST") {
        const body = await readJsonBody(request);
        if (body.error) return jsonResponse({ ok: false, error: body.error }, body.status);

        const email = normalizeEmail(body.data.email);
        const password = String(body.data.password || "");
        const name = String(body.data.name || "").trim().slice(0, 80);

        if (!isValidEmail(email)) {
          return jsonResponse({ ok: false, error: "Please enter a valid email address." }, 400);
        }
        if (password.length < 8 || password.length > 128) {
          return jsonResponse({ ok: false, error: "Password must be between 8 and 128 characters." }, 400);
        }

        const existing = await db.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
        if (existing) {
          return jsonResponse({ ok: false, error: "An account with this email already exists. Please sign in." }, 409);
        }

        const userId = crypto.randomUUID();
        const passwordHash = await hashPassword(password);
        const now = Date.now();
        const displayName = name || email.split("@")[0];

        await db.prepare(
          `INSERT INTO users (id, email, name, avatar_url, password_hash, google_sub, auth_providers, created_at, updated_at)
           VALUES (?, ?, ?, '', ?, NULL, 'email', ?, ?)`
        ).bind(userId, email, displayName, passwordHash, now, now).run();

        const setCookie = await createUserSession(db, userId, isHttps);
        return jsonResponse(
          {
            ok: true,
            authenticated: true,
            user: { id: userId, email, name: displayName, avatarUrl: "", providers: ["email"] }
          },
          201,
          { "Set-Cookie": setCookie }
        );
      }

      if (pathname === "/api/auth/login" && request.method === "POST") {
        const body = await readJsonBody(request);
        if (body.error) return jsonResponse({ ok: false, error: body.error }, body.status);

        const email = normalizeEmail(body.data.email);
        const password = String(body.data.password || "");

        if (!isValidEmail(email) || !password) {
          return jsonResponse({ ok: false, error: "Email and password are required." }, 400);
        }

        const userRow = await db.prepare(
          "SELECT id, email, name, avatar_url, password_hash, auth_providers FROM users WHERE email = ?"
        ).bind(email).first();

        if (!userRow || !userRow.password_hash) {
          return jsonResponse({ ok: false, error: "Invalid email or password." }, 401);
        }

        const valid = await verifyPassword(password, userRow.password_hash);
        if (!valid) {
          return jsonResponse({ ok: false, error: "Invalid email or password." }, 401);
        }

        const setCookie = await createUserSession(db, userRow.id, isHttps);
        return jsonResponse(
          { ok: true, authenticated: true, user: formatUser(userRow) },
          200,
          { "Set-Cookie": setCookie }
        );
      }

      if (pathname === "/api/auth/logout" && request.method === "POST") {
        const token = readSessionToken(request);
        if (token) {
          const tokenHash = await sha256Hex(token);
          await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
        }
        return jsonResponse(
          { ok: true },
          200,
          { "Set-Cookie": buildSessionCookie("", isHttps, 0) }
        );
      }

      // ---------------------------------------------------------------------
      // Strict Per-User Ledger & Snapshot Routes
      // ---------------------------------------------------------------------
      const authUser = await getAuthenticatedUser(request, db);
      if (!authUser) {
        return jsonResponse({ ok: false, error: "Authentication required. Please sign in." }, 401);
      }
      const workspaceHash = `usr_${authUser.id}`;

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

        // Keep only latest 10 snapshots per user to stay lean on D1 Free Tier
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
