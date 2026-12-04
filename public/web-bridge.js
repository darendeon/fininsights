(() => {
  "use strict";

  // Only install Web Bridge when not inside Android WebView
  if (window.AndroidNative) return;

  const DATA_KEY = "fininsights_data_v1";
  const LAST_BACKUP_KEY = "fininsights_last_backup_time";
  const LAST_EMAIL_SYNC_KEY = "fininsights_last_email_sync_time";
  const LAST_STMT_SYNC_KEY = "fininsights_last_card_sync_time";
  const REMINDERS_KEY = "fininsights_web_reminders_v1";
  const WEBAUTHN_CRED_KEY = "fininsights_webauthn_cred_id";
  const D1_LAST_SYNC_KEY = "fininsights_d1_last_sync_time";
  const LOCAL_ACCOUNTS_KEY = "fininsights_local_accounts_v1";
  const LOCAL_SESSION_KEY = "fininsights_local_session_v1";

  const DB_NAME = "FinInsightsWebDB";
  const DB_VERSION = 1;
  const STORE_STATE = "appState";
  const STORE_BACKUPS = "cloudBackups";

  let d1Available = false;
  let d1SyncTimer = null;
  let d1Hydrating = false;
  let currentUser = null;
  let currentAuthMode = "login";

  function scopedKey(base) {
    return currentUser && currentUser.id ? `${base}__u_${currentUser.id}` : "";
  }
  function getDataStorageKey() {
    return scopedKey(DATA_KEY);
  }
  function getIdbStateKey() {
    return currentUser && currentUser.id ? `latest__u_${currentUser.id}` : "";
  }
  function getEmailSyncKey() {
    return scopedKey(LAST_EMAIL_SYNC_KEY);
  }
  function getStmtSyncKey() {
    return scopedKey(LAST_STMT_SYNC_KEY);
  }
  function getLastBackupKey() {
    return scopedKey(LAST_BACKUP_KEY);
  }
  function getD1LastSyncKey() {
    return scopedKey(D1_LAST_SYNC_KEY);
  }
  function getWebAuthnCredKey() {
    return scopedKey(WEBAUTHN_CRED_KEY);
  }
  function getRemindersStorageKey() {
    return scopedKey(REMINDERS_KEY);
  }
  function readUserDataRaw() {
    const k = getDataStorageKey();
    return k ? (localStorage.getItem(k) || "") : "";
  }
  function writeUserDataRaw(jsonStr) {
    const k = getDataStorageKey();
    const idbK = getIdbStateKey();
    if (!k || typeof jsonStr !== "string") return false;
    localStorage.setItem(k, jsonStr);
    if (idbK) idbPut(STORE_STATE, idbK, jsonStr);
    return true;
  }

  // ---------------------------------------------------------------------------
  // Cloudflare D1 Free-Tier Sync Client
  // ---------------------------------------------------------------------------
  async function d1Fetch(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (options.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    const res = await fetch(path, {
      ...options,
      headers,
      credentials: "same-origin",
      cache: "no-store"
    });
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) {
      if (res.status === 401 && currentUser && path !== "/api/auth/login" && path !== "/api/auth/register") {
        currentUser = null;
        if (typeof window.resetFinInsightsSessionState === "function") {
          window.resetFinInsightsSessionState();
        }
        if (typeof window.__showFinInsightsAuthScreen === "function") {
          window.__showFinInsightsAuthScreen("Session expired. Please sign in again.");
        }
      }
      throw new Error(data?.error || `Cloudflare D1 error (${res.status})`);
    }
    return data;
  }

  function updateD1StatusUI(overrideMsg) {
    const sub = document.getElementById("d1SyncStatusSub");
    const badge = document.getElementById("d1ModalStatusBadge");
    const acctEl = document.getElementById("webD1WorkspaceAccountText");
    const lastSyncKey = getD1LastSyncKey();
    const lastSync = lastSyncKey ? localStorage.getItem(lastSyncKey) : "";
    if (acctEl) {
      acctEl.textContent = currentUser?.email ? `${currentUser.email} (Isolated Workspace)` : "Not signed in";
    }
    if (sub) {
      if (overrideMsg) sub.textContent = overrideMsg;
      else if (d1Available) sub.textContent = lastSync ? `Connected · Last synced ${lastSync}` : "Connected · Free Tier ready";
      else sub.textContent = "Local mode (deploy to Cloudflare Workers + D1 to enable)";
    }
    if (badge) {
      badge.textContent = d1Available ? "Connected · Cloudflare D1 (Free Tier)" : "Local Mode (No Worker /api/health detected)";
      badge.style.color = d1Available ? "var(--green, #059669)" : "var(--muted)";
    }
  }

  async function checkD1Health() {
    try {
      const res = await fetch("/api/health", { cache: "no-store", credentials: "same-origin" });
      if (!res.ok) {
        d1Available = false;
        updateD1StatusUI();
        return false;
      }
      const data = await res.json();
      d1Available = Boolean(data && data.ok && data.d1Bound);
    } catch (_) {
      d1Available = false;
    }
    updateD1StatusUI();
    return d1Available;
  }

  async function d1PushLedger(jsonPayload) {
    if (!currentUser || !d1Available) return null;
    const raw = jsonPayload || readUserDataRaw();
    if (!raw || !raw.trim().startsWith("{")) return null;
    let parsedObj;
    try { parsedObj = JSON.parse(raw); } catch (_) { return null; }
    const res = await d1Fetch("/api/ledger", {
      method: "PUT",
      body: JSON.stringify({ data: parsedObj })
    });
    const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const k = getD1LastSyncKey();
    if (k) localStorage.setItem(k, `Today at ${nowStr}`);
    updateD1StatusUI();
    return res;
  }

  function scheduleD1Push(jsonPayload) {
    if (!d1Available || d1Hydrating || !currentUser) return;
    if (d1SyncTimer) clearTimeout(d1SyncTimer);
    d1SyncTimer = setTimeout(() => {
      d1PushLedger(jsonPayload).catch(err => console.warn("D1 background sync skipped:", err.message));
    }, 1400);
  }

  function applyCloudLedgerToBrowser(dataObj, skipRender = false) {
    if (!dataObj || typeof dataObj !== "object" || !currentUser) return false;
    d1Hydrating = true;
    try {
      const jsonStr = JSON.stringify(dataObj);
      writeUserDataRaw(jsonStr);
      if (!skipRender) {
        if (typeof window.onNativeBackupRestored === "function") {
          window.onNativeBackupRestored(jsonStr);
        } else if (typeof window.renderAll === "function") {
          window.renderAll();
        }
      }
      const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const k = getD1LastSyncKey();
      if (k) localStorage.setItem(k, `Today at ${nowStr}`);
      updateD1StatusUI();
      return true;
    } finally {
      setTimeout(() => { d1Hydrating = false; }, 300);
    }
  }

  async function d1PullLedger(skipRender = false) {
    const res = await d1Fetch("/api/ledger", { method: "GET" });
    if (res && res.exists && res.data) {
      applyCloudLedgerToBrowser(res.data, skipRender);
      return { ok: true, restored: true, version: res.version };
    }
    return { ok: true, restored: false };
  }

  async function d1CreateSnapshot(label) {
    const raw = readUserDataRaw() || "{}";
    const parsedObj = JSON.parse(raw);
    return d1Fetch("/api/backups", {
      method: "POST",
      body: JSON.stringify({ label: label || "", data: parsedObj })
    });
  }

  async function d1ListBackups() {
    const res = await d1Fetch("/api/backups", { method: "GET" });
    return res?.backups || [];
  }

  async function d1RestoreSnapshot(id) {
    const res = await d1Fetch(`/api/backups/${id}`, { method: "GET" });
    if (res && res.data) {
      applyCloudLedgerToBrowser(res.data);
      return true;
    }
    return false;
  }

  async function d1DeleteSnapshot(id) {
    return d1Fetch(`/api/backups/${id}`, { method: "DELETE" });
  }

  // ---------------------------------------------------------------------------
  // IndexedDB Durable Storage Mirror
  // ---------------------------------------------------------------------------
  function openDb() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error("IndexedDB unavailable"));
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_STATE)) db.createObjectStore(STORE_STATE);
        if (!db.objectStoreNames.contains(STORE_BACKUPS)) db.createObjectStore(STORE_BACKUPS);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbPut(storeName, key, value) {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, "readwrite");
        tx.objectStore(storeName).put(value, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {
      return false;
    }
  }

  async function idbGet(storeName, key) {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, "readonly");
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    } catch (_) {
      return null;
    }
  }

  async function idbDelete(storeName, key) {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, "readwrite");
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // Bank Email & Credit Card Statement Parsers (JS port of Android Kotlin logic)
  // ---------------------------------------------------------------------------
  function cleanHtmlToPlainText(htmlOrText) {
    if (!htmlOrText) return "";
    return String(htmlOrText)
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:div|p|tr|td|li|h[1-6])>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(Boolean)
      .join("\n");
  }

  function extractTransactionDate(text) {
    const m =
      text.match(/BANNER\s+IMAGE\s+(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/i) ||
      text.match(/\b(\d{2})[-/](\d{2})[-/](\d{4})\b/) ||
      text.match(/Date\s*&\s*Time:\s*(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/i) ||
      text.match(/\bon\s+(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/i);

    if (m) {
      const dd = m[1].padStart(2, "0");
      const mm = m[2].padStart(2, "0");
      const yyyy = m[3].length === 2 ? `20${m[3]}` : m[3];
      const dt = new Date(`${yyyy}-${mm}-${dd}T12:00:00`);
      return {
        dateStr: `${dd}-${mm}-${yyyy}`,
        timestamp: Number.isNaN(dt.getTime()) ? Date.now() : dt.getTime()
      };
    }
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, "0");
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    return { dateStr: `${dd}-${mm}-${now.getFullYear()}`, timestamp: Date.now() };
  }

  function extractAccountLast4(text) {
    const m =
      text.match(/(?:Account Number:|A\/c\s*no\.?)\s*[Xx*]*(\d{4})/i) ||
      text.match(/[Xx*]{2,}(\d{4})/);
    return m ? m[1] : "";
  }

  function cleanTxnInfoValue(raw) {
    return String(raw || "")
      .replace(/\s*(?:If this transaction|To block|Call us|Please note|Regards|Copyright|\*\*\*\*).*/i, "")
      .trim()
      .replace(/[.;,]+$/, "");
  }

  function sanitizeVendor(vendor) {
    if (!vendor) return "";
    const lower = vendor.toLowerCase().trim();
    if (["upi", "imps", "p2m", "p2a", "neft", "rtgs"].includes(lower)) return "";
    const blocked = ["dear", "customer", "summary", "transaction", "amount", "debited", "credited", "account", "number", "banner", "untitled", "here's", "inr"];
    if (blocked.some(w => lower.includes(w))) return "";
    return vendor.trim();
  }

  function splitTransactionInfo(txInfoStr, scenarioIndex) {
    const splits = cleanTxnInfoValue(txInfoStr)
      .split("/")
      .map(s => s.trim().replace(/[.;,]+$/, ""))
      .filter(Boolean);
    if (!splits.length) return { refNo: "", personOrVendor: "", commentsNote: "" };

    if (scenarioIndex >= 1 && scenarioIndex <= 4) {
      return {
        commentsNote: splits[0],
        refNo: splits.length >= 3 ? splits[2] : "",
        personOrVendor: sanitizeVendor(splits.length >= 4 ? splits[3] : splits.length === 3 ? splits[2] : "")
      };
    }
    if (scenarioIndex === 5 || scenarioIndex === 6) {
      const rawRef = splits.length >= 2 ? splits[1] : "";
      const refNo = rawRef.replace(/^UTIBDE/i, "");
      return {
        commentsNote: splits[0],
        refNo,
        personOrVendor: sanitizeVendor(splits[0])
      };
    }
    return {
      commentsNote: splits[0],
      refNo: splits.length >= 3 ? splits[2] : splits.length >= 2 ? splits[1] : "",
      personOrVendor: sanitizeVendor(splits.length >= 4 ? splits[3] : splits[splits.length - 1])
    };
  }

  function extractFieldLine(text, regexes) {
    for (const rx of regexes) {
      const m = text.match(rx);
      if (m && m[1]) return cleanTxnInfoValue(m[1]);
    }
    return "";
  }

  function parseBankAlertText(rawBody, fallbackBankName = "", fallbackLast4 = "", msgId = "") {
    const text = cleanHtmlToPlainText(rawBody);
    if (!text) return null;

    const { timestamp } = extractTransactionDate(text);
    const accountLast4 = extractAccountLast4(text) || fallbackLast4 || "0000";

    const scenarios = [
      { idx: 1, type: "DEBIT", rx: /Amount\s+Debited:\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i, infoRx: [/Transaction\s+Info:?\s*[\r\n\s]*([A-Za-z0-9]+\/[^\r\n]+)/i, /Transaction\s+Info:?\s*([^\r\n]+)/i] },
      { idx: 2, type: "CREDIT", rx: /Amount\s+Credited:\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i, infoRx: [/Transaction\s+Info:?\s*[\r\n\s]*([A-Za-z0-9]+\/[^\r\n]+)/i, /Transaction\s+Info:?\s*([^\r\n]+)/i] },
      { idx: 3, type: "CREDIT", rx: /(?:INR|Rs\.?|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+has\s+been\s+credited/i, infoRx: [/Reference\s+no\.?\s*[-:]?\s*[\r\n\s]*([A-Za-z0-9]+\/[^\r\n]+)/i, /Reference\s+no\.?\s*[-:]?\s*([^\r\n]+)/i] },
      { idx: 4, type: "DEBIT", rx: /(?:INR|Rs\.?|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+has\s+been\s+debited/i, infoRx: [/Reference\s+no\.?\s*[-:]?\s*[\r\n\s]*([A-Za-z0-9]+\/[^\r\n]+)/i, /Reference\s+no\.?\s*[-:]?\s*([^\r\n]+)/i] },
      { idx: 5, type: "DEBIT", rx: /has\s+been\s+debited\s+with\s+(?:INR|Rs\.?|₹)\s*([\d,]+(?:\.\d{1,2})?)/i, infoRx: [/\bby\s+([A-Za-z0-9]+\/[A-Za-z0-9_./-]+)/i] },
      { idx: 6, type: "CREDIT", rx: /has\s+been\s+credited\s+with\s+(?:INR|Rs\.?|₹)\s*([\d,]+(?:\.\d{1,2})?)/i, infoRx: [/\bby\s+([A-Za-z0-9]+\/[A-Za-z0-9_./-]+)/i] }
    ];

    for (const sc of scenarios) {
      const m = text.match(sc.rx);
      if (m) {
        const amount = parseFloat(m[1].replace(/,/g, ""));
        if (amount > 0) {
          const info = extractFieldLine(text, sc.infoRx);
          const splits = splitTransactionInfo(info, sc.idx);
          const refNo = splits.refNo || msgId || `WEB_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
          return {
            id: msgId || refNo,
            messageId: msgId || refNo,
            amount,
            vendor: splits.personOrVendor || "Bank Merchant",
            dateTime: timestamp,
            type: sc.type,
            accountOrCardLast4: accountLast4,
            referenceNumber: refNo,
            bankName: fallbackBankName || detectBankName(text) || "Bank",
            notes: splits.commentsNote || "Email Import"
          };
        }
      }
    }

    // Fallback generic Indian bank alert parser
    const lower = text.toLowerCase();
    const isDebit = /\b(debited|debit|spent|paid|withdrawn)\b/.test(lower);
    const isCredit = /\b(credited|credit|received|deposit|deposited)\b/.test(lower);
    if (!isDebit && !isCredit) return null;

    const amtMatch = text.match(/(?:INR|Rs\.?|₹|\$|€|£)\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/i);
    const amount = amtMatch ? parseFloat(amtMatch[1].replace(/,/g, "")) : 0;
    if (!(amount > 0)) return null;

    const info = extractFieldLine(text, [
      /(?:Transaction Info|Txn Info|Ref No|UPI Ref No|Reference No|Merchant Name|VPA)\s*[:=-]\s*([^\r\n]+)/i,
      /\b(?:at|to|from)\s+([A-Za-z0-9 &._-]{2,40})/i
    ]);
    const splits = splitTransactionInfo(info, 0);
    const refNo = splits.refNo || msgId || `WEB_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

    return {
      id: msgId || refNo,
      messageId: msgId || refNo,
      amount,
      vendor: splits.personOrVendor || "Bank Merchant",
      dateTime: timestamp,
      type: isCredit && !isDebit ? "CREDIT" : "DEBIT",
      accountOrCardLast4: accountLast4,
      referenceNumber: refNo,
      bankName: fallbackBankName || detectBankName(text) || "Bank",
      notes: splits.commentsNote || "Email Import"
    };
  }

  function detectBankName(text) {
    const t = text.toLowerCase();
    if (t.includes("hdfc")) return "HDFC Bank";
    if (t.includes("icici")) return "ICICI Bank";
    if (t.includes("axis")) return "Axis Bank";
    if (t.includes("sbi") || t.includes("state bank")) return "SBI";
    if (t.includes("kotak")) return "Kotak Bank";
    if (t.includes("hsbc")) return "HSBC";
    if (t.includes("amex") || t.includes("american express")) return "Amex";
    return "";
  }

  function formatDayOrdinal(dayNum) {
    const d = parseInt(dayNum, 10);
    if (!d || d < 1 || d > 31) return "";
    if (d >= 11 && d <= 13) return `${d}th`;
    if (d % 10 === 1) return `${d}st`;
    if (d % 10 === 2) return `${d}nd`;
    if (d % 10 === 3) return `${d}rd`;
    return `${d}th`;
  }

  function parseCardStatementText(rawText, customCards = []) {
    const text = cleanHtmlToPlainText(rawText);
    const last4Match = text.match(/(?:card|ending|no\.?)\s*(?:[Xx*]{2,}|\s)*(\d{4})/i);
    const last4 = last4Match ? last4Match[1] : (customCards[0]?.last4 || "0000");

    const grabAmt = patterns => {
      for (const p of patterns) {
        const m = text.match(p);
        if (m && m[1]) {
          const v = parseFloat(m[1].replace(/,/g, ""));
          if (!Number.isNaN(v)) return v;
        }
      }
      return 0;
    };

    const creditLimit = grabAmt([
      /(?:total\s+credit\s+limit|credit\s+limit)\s*[:=-]?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i
    ]);
    const totalPaymentDue = grabAmt([
      /(?:total\s+amount\s+due|total\s+payment\s+due|total\s+due|closing\s+balance)\s*[:=-]?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i
    ]);
    const minimumPaymentDue = grabAmt([
      /(?:minimum\s+amount\s+due|minimum\s+payment\s+due|min\.?\s*due)\s*[:=-]?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i
    ]);
    let availableCreditLimit = grabAmt([
      /(?:available\s+credit\s+limit|available\s+credit)\s*[:=-]?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i
    ]);
    if (!availableCreditLimit && creditLimit > 0) {
      availableCreditLimit = Math.max(0, creditLimit - totalPaymentDue);
    }

    const dueDateMatch = text.match(/(?:payment\s+due\s+date|due\s+date)\s*[:=-]?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{2,4}|\d{1,2}(?:st|nd|rd|th))/i);
    const stmtDateMatch = text.match(/(?:statement\s+(?:generation\s+)?date)\s*[:=-]?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{2,4}|\d{1,2}(?:st|nd|rd|th))/i);

    const matchedCard = customCards.find(c => last4 && String(c.last4 || "").endsWith(last4)) || customCards[0] || {};
    const bankIdentifier = detectBankName(text) || matchedCard.name || "Credit Card";

    const dueStr = dueDateMatch ? dueDateMatch[1] : "";
    const stmtStr = stmtDateMatch ? stmtDateMatch[1] : "";
    const dueDayNum = dueStr.match(/^(\d{1,2})/)?.[1];
    const stmtDayNum = stmtStr.match(/^(\d{1,2})/)?.[1];

    return {
      success: true,
      cardId: matchedCard.id,
      bankIdentifier,
      cardName: matchedCard.name || bankIdentifier,
      last4,
      last2: last4.slice(-2),
      creditLimit,
      totalLimit: creditLimit,
      totalPaymentDue,
      balance: totalPaymentDue,
      minimumPaymentDue,
      minDue: minimumPaymentDue,
      availableCreditLimit,
      availableCredit: availableCreditLimit,
      paymentDueDate: dueStr || (dueDayNum ? formatDayOrdinal(dueDayNum) : ""),
      dueDate: dueStr || (dueDayNum ? formatDayOrdinal(dueDayNum) : ""),
      statementGenerationDate: stmtStr || (stmtDayNum ? formatDayOrdinal(stmtDayNum) : ""),
      statementDate: stmtStr || (stmtDayNum ? formatDayOrdinal(stmtDayNum) : "")
    };
  }

  // ---------------------------------------------------------------------------
  // WebAuthn Biometric Support + PIN Fallback
  // ---------------------------------------------------------------------------
  async function tryWebAuthnVerify() {
    if (!window.PublicKeyCredential || !navigator.credentials) return false;
    const credKey = getWebAuthnCredKey();
    const savedCredId = credKey ? localStorage.getItem(credKey) : null;
    if (!savedCredId) return false;
    try {
      const credBytes = Uint8Array.from(atob(savedCredId), c => c.charCodeAt(0));
      const challenge = new Uint8Array(32);
      crypto.getRandomValues(challenge);
      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge,
          allowCredentials: [{ id: credBytes, type: "public-key" }],
          userVerification: "preferred",
          timeout: 30000
        }
      });
      return !!assertion;
    } catch (_) {
      return false;
    }
  }

  async function registerWebPasskey() {
    if (!window.PublicKeyCredential || !navigator.credentials) {
      if (typeof window.showWarningModal === "function") {
        window.showWarningModal("Passkey Unavailable", "WebAuthn requires HTTPS or localhost on a supported browser. Your 4-digit PIN lock remains active.");
      }
      return false;
    }
    const credKey = getWebAuthnCredKey();
    if (!credKey) return false;
    try {
      const challenge = new Uint8Array(32);
      const userId = new Uint8Array(16);
      crypto.getRandomValues(challenge);
      crypto.getRandomValues(userId);
      const cred = await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: "FinInsights Web" },
          user: { id: userId, name: currentUser?.email || "fininsights-user", displayName: currentUser?.name || "FinInsights User" },
          pubKeyCredParams: [{ alg: -7, type: "public-key" }, { alg: -257, type: "public-key" }],
          authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "preferred" },
          timeout: 30000
        }
      });
      if (cred?.rawId) {
        const b64 = btoa(String.fromCharCode(...new Uint8Array(cred.rawId)));
        localStorage.setItem(credKey, b64);
        return true;
      }
    } catch (_) {}
    return false;
  }

  // ---------------------------------------------------------------------------
  // Web Email & Statement Importer Modal Helpers
  // ---------------------------------------------------------------------------
  let currentWebImportMode = "bank"; // "bank" or "card"

  function openWebImportModal(mode = "bank") {
    currentWebImportMode = mode;
    const modal = document.getElementById("webEmailImportModal");
    if (!modal) return;
    const title = document.getElementById("webEmailImportTitle");
    const sub = document.getElementById("webEmailImportSub");
    const textarea = document.getElementById("webEmailImportText");
    if (title) title.textContent = mode === "card" ? "Import Credit Card Statement" : "Import Bank Alert / Email";
    if (sub) {
      sub.textContent = mode === "card"
        ? "Paste your credit card statement summary text or upload a .txt / .eml file."
        : "Paste one or more bank alert emails (separated by ---) or upload .eml / .txt files.";
    }
    if (textarea) textarea.value = "";
    if (typeof window.openDialog === "function") window.openDialog("webEmailImportModal");
    else modal.classList.add("show");
  }

  function processImportedBankTexts(rawTexts, customBanks = []) {
    let parsedState = {};
    try {
      parsedState = JSON.parse(readUserDataRaw() || "{}");
    } catch (_) {}
    parsedState.bankTransactions = Array.isArray(parsedState.bankTransactions) ? parsedState.bankTransactions : [];
    const existingRefs = new Set(parsedState.bankTransactions.map(t => t.referenceNumber || t.id));
    const affectedBanks = new Set();
    let inserted = 0;

    rawTexts.forEach(chunk => {
      const trimmed = chunk.trim();
      if (!trimmed) return;
      const fallbackBank = customBanks[0]?.name || customBanks[0]?.bank || "";
      const fallbackLast4 = customBanks[0]?.last4 || "";
      const tx = parseBankAlertText(trimmed, fallbackBank, fallbackLast4);
      if (!tx) return;

      const matchedBank = customBanks.find(b =>
        (b.last4 && tx.accountOrCardLast4 && String(b.last4).endsWith(tx.accountOrCardLast4)) ||
        (b.name && tx.bankName && b.name.toLowerCase().includes(tx.bankName.toLowerCase()))
      );
      if (matchedBank) {
        tx.bankName = matchedBank.name || matchedBank.bank || tx.bankName;
        tx.accountOrCardLast4 = matchedBank.last4 || tx.accountOrCardLast4;
      }

      if (!existingRefs.has(tx.referenceNumber)) {
        existingRefs.add(tx.referenceNumber);
        parsedState.bankTransactions.unshift(tx);
        affectedBanks.add(tx.bankName);
        inserted++;
      }
    });

    if (inserted > 0) {
      const updatedJson = JSON.stringify(parsedState);
      writeUserDataRaw(updatedJson);
      scheduleD1Push(updatedJson);
    }

    const nowFormatted = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const kEmail = getEmailSyncKey();
    if (kEmail) localStorage.setItem(kEmail, `Today at ${nowFormatted}`);
    if (typeof window.updateLastEmailSyncUI === "function") window.updateLastEmailSyncUI(`Today at ${nowFormatted}`);
    if (typeof window.onNativeEmailSyncCompleted === "function") {
      window.onNativeEmailSyncCompleted(inserted, affectedBanks.size || (inserted > 0 ? 1 : 0));
    }
  }

  function processImportedCardStatementText(rawText, customCards = []) {
    const result = parseCardStatementText(rawText, customCards);
    const nowFormatted = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const kStmt = getStmtSyncKey();
    if (kStmt) localStorage.setItem(kStmt, `Today at ${nowFormatted}`);
    if (typeof window.updateLastCardEmailSyncUI === "function") window.updateLastCardEmailSyncUI(`Today at ${nowFormatted}`);
    if (typeof window.onNativeCardStatementSyncCompleted === "function") {
      window.onNativeCardStatementSyncCompleted(JSON.stringify(result));
    }
  }

  // ---------------------------------------------------------------------------
  // Web Browser Notifications Helper
  // ---------------------------------------------------------------------------
  async function showWebNotification(title, body) {
    if ("Notification" in window) {
      let perm = Notification.permission;
      if (perm === "default") {
        try { perm = await Notification.requestPermission(); } catch (_) {}
      }
      if (perm === "granted") {
        try {
          new Notification(title, { body, icon: "logo.png" });
          return true;
        } catch (_) {}
      }
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // Polyfill window.AndroidNative for Browser Execution
  // ---------------------------------------------------------------------------
  window.AndroidNative = {
    __isWebBridge: true,

    isSystemNightMode() {
      return !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    },

    setStatusBarTheme(isDark) {
      const meta = document.getElementById("themeColorMeta");
      if (meta) meta.setAttribute("content", isDark ? "#0f172a" : "#f5f6fa");
    },

    getLatestJsonData() {
      return readUserDataRaw();
    },

    saveLatestJsonData(jsonPayload) {
      if (!currentUser) return;
      if (typeof jsonPayload === "string" && jsonPayload.trim().startsWith("{")) {
        writeUserDataRaw(jsonPayload);
        scheduleD1Push(jsonPayload);
      }
    },

    saveSupportedBanks() {},
    saveSupportedCards() {},

    async requestBiometricPrompt() {
      const ok = await tryWebAuthnVerify();
      if (ok && typeof window.unlockAppWithBiometrics === "function") {
        window.unlockAppWithBiometrics();
      } else if (typeof window.onBiometricFailed === "function") {
        window.onBiometricFailed();
      }
    },

    async requestStatementPasswordAuth() {
      const ok = await tryWebAuthnVerify();
      if (ok && typeof window.onStatementPasswordAuthSuccess === "function") {
        window.onStatementPasswordAuthSuccess();
      } else if (typeof window.onStatementPasswordAuthFailed === "function") {
        window.onStatementPasswordAuthFailed();
      }
    },

    launchCameraDirectly() {
      const camInput = document.getElementById("avatarCameraInput") || document.getElementById("avatarFileInput");
      if (camInput) camInput.click();
    },

    sharePdfFile(base64Data, filename) {
      try {
        const bin = atob(base64Data);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const blob = new Blob([bytes], { type: "application/pdf" });
        const file = new File([blob], filename || "FinInsights-Report.pdf", { type: "application/pdf" });
        if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], title: "FinInsights PDF Report" }).catch(() => {});
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename || "FinInsights-Report.pdf";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      } catch (err) {
        console.error("Web PDF download/share error:", err);
      }
    },

    saveCsvFile() {
      // Handled directly by <a download> in app.js
    },

    async performGoogleDriveBackup(jsonPayload) {
      const payload = jsonPayload || readUserDataRaw() || "{}";
      const kBackup = getLastBackupKey();
      const kIdbBackup = scopedKey("latest_backup");
      if (kIdbBackup) {
        await idbPut(STORE_BACKUPS, kIdbBackup, {
          json: payload,
          savedAt: Date.now()
        });
      }
      if (d1Available && currentUser) {
        try {
          await d1PushLedger(payload);
        } catch (err) {
          console.warn("D1 backup push warning:", err.message);
        }
      }
      const nowStr = new Date().toLocaleString([], { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
      if (kBackup) localStorage.setItem(kBackup, nowStr);
      setTimeout(() => {
        if (typeof window.onNativeBackupCompleted === "function") window.onNativeBackupCompleted();
      }, 250);
    },

    async performGoogleDriveRestore() {
      const kIdbBackup = scopedKey("latest_backup");
      if (d1Available && currentUser) {
        try {
          const res = await d1PullLedger();
          if (res?.restored) return;
        } catch (err) {
          console.warn("D1 restore warning:", err.message);
        }
      }
      const snap = kIdbBackup ? await idbGet(STORE_BACKUPS, kIdbBackup) : null;
      if (snap?.json && typeof window.onNativeBackupRestored === "function") {
        window.onNativeBackupRestored(snap.json);
        return;
      }
      if (typeof window.closeDialog === "function") window.closeDialog("backupProgressModal", "backupRestoreDialog");
      const fileInput = document.getElementById("importJsonFileInput");
      if (fileInput) fileInput.click();
    },

    triggerEmailSyncWithDatesAndBanks() {
      if (typeof window.closeDialog === "function") window.closeDialog("emailSyncLoadingModal", "emailIntegrationDialog");
      openWebImportModal("bank");
    },

    triggerEmailSyncWithDates() {
      this.triggerEmailSyncWithDatesAndBanks();
    },

    triggerEmailSyncWithBanks() {
      this.triggerEmailSyncWithDatesAndBanks();
    },

    triggerEmailSync() {
      this.triggerEmailSyncWithDatesAndBanks();
    },

    triggerCardStatementSync() {
      if (typeof window.closeDialog === "function") window.closeDialog("emailSyncLoadingModal", "emailIntegrationDialog");
      openWebImportModal("card");
    },

    getLastBackupTime() {
      const k = getLastBackupKey();
      return (k && localStorage.getItem(k)) || "Never";
    },

    getLastEmailSyncTime() {
      const k = getEmailSyncKey();
      return (k && localStorage.getItem(k)) || "Never";
    },

    getLastStatementSyncTime() {
      const k = getStmtSyncKey();
      return (k && localStorage.getItem(k)) || "Never";
    },

    toggleAutoBackup() {},
    toggleAutoEmailScan() {},
    toggleAutoStatementScan() {},
    updateAutoSyncSchedule() {},

    forceRunAutoBackupNow() {
      this.performGoogleDriveBackup(readUserDataRaw() || "{}");
    },

    forceRunAutoEmailScanNow() {
      const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const k = getEmailSyncKey();
      if (k) localStorage.setItem(k, `Today at ${nowStr}`);
      if (typeof window.onNativeAutoEmailScanCompleted === "function") window.onNativeAutoEmailScanCompleted(`Today at ${nowStr}`);
    },

    forceRunAutoStatementScanNow() {
      const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const k = getStmtSyncKey();
      if (k) localStorage.setItem(k, `Today at ${nowStr}`);
      if (typeof window.onNativeAutoStatementScanCompleted === "function") window.onNativeAutoStatementScanCompleted(`Today at ${nowStr}`);
    },

    saveReminderSettingsFull(masterEnabled, debtOverdue, debtLeadDays, debtTime, cardDue, cardLeadDays, cardTime, recurringDue, recurringLeadDays, recurringTime, autoBank, autoCard, autoBackup) {
      const payload = {
        masterEnabled,
        debtLeadDays,
        debtReminderTime: debtTime,
        cardLeadDays,
        cardReminderTime: cardTime,
        recurringLeadDays,
        recurringReminderTime: recurringTime,
        reminderTypes: { debtOverdue, cardDue, recurringDue, autoBank, autoCard, autoBackup }
      };
      const remKey = getRemindersStorageKey();
      if (remKey) localStorage.setItem(remKey, JSON.stringify(payload));
    },

    saveReminderSettingsWithLeadDays(masterEnabled, reminderTime, debtOverdue, debtLeadDays, autoBank, autoCard, autoBackup, cardDue, cardLeadDays) {
      this.saveReminderSettingsFull(masterEnabled, debtOverdue, debtLeadDays, reminderTime, cardDue, cardLeadDays, "10:00 AM", true, 1, "09:00 AM", autoBank, autoCard, autoBackup);
    },

    saveReminderSettings(masterEnabled, reminderTime, debtOverdue, autoBank, autoCard, autoBackup, cardDue) {
      this.saveReminderSettingsFull(masterEnabled, debtOverdue, 1, reminderTime, cardDue, 3, "10:00 AM", true, 1, "09:00 AM", autoBank, autoCard, autoBackup);
    },

    getReminderSettingsJson() {
      const remKey = getRemindersStorageKey();
      return (remKey && localStorage.getItem(remKey)) || "{}";
    },

    async sendTestRemindersNow() {
      const shown = await showWebNotification(
        "FinInsights Reminder",
        "Test reminder active! You will receive payment & due alerts while FinInsights Web is open."
      );
      if (!shown && typeof window.showSuccessModal === "function") {
        window.showSuccessModal("Reminder Ready", "Browser notifications are configured. Allow notifications in browser permissions for system popups.");
      }
    }
  };

  // ---------------------------------------------------------------------------
  // Wire Web-Specific UI & PWA Service Worker After DOM Ready
  // ---------------------------------------------------------------------------
  document.addEventListener("DOMContentLoaded", () => {
    // Register PWA Service Worker when served over HTTP/HTTPS
    if ("serviceWorker" in navigator && (location.protocol === "http:" || location.protocol === "https:")) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }

    // Keyboard Escape closes top dialog
    document.addEventListener("keydown", e => {
      if (e.key === "Escape") {
        const openModals = Array.from(document.querySelectorAll(".dialog-modal.show"));
        const top = openModals[openModals.length - 1];
        if (top && typeof window.closeDialog === "function") {
          window.closeDialog(top.id);
        }
      }
    });

    // Web Email & Statement Importer Modal Handlers
    const openImportBankBtn = document.getElementById("webImportBankEmailsBtn");
    const openImportCardBtn = document.getElementById("webImportCardStmtBtn");
    const importFileInput = document.getElementById("webEmailImportFileInput");
    const importSubmitBtn = document.getElementById("webEmailImportSubmitBtn");
    const importSampleBtn = document.getElementById("webEmailImportSampleBtn");

    if (openImportBankBtn) openImportBankBtn.onclick = () => openWebImportModal("bank");
    if (openImportCardBtn) openImportCardBtn.onclick = () => openWebImportModal("card");

    if (importFileInput) {
      importFileInput.onchange = e => {
        const files = Array.from(e.target.files || []);
        if (!files.length) return;
        Promise.all(files.map(f => f.text())).then(contents => {
          const textarea = document.getElementById("webEmailImportText");
          if (textarea) textarea.value = contents.join("\n---\n");
        });
      };
    }

    if (importSampleBtn) {
      importSampleBtn.onclick = () => {
        const textarea = document.getElementById("webEmailImportText");
        if (!textarea) return;
        if (currentWebImportMode === "card") {
          textarea.value = "Credit Card Statement Summary\nCard ending XX4092\nTotal Credit Limit: INR 200,000.00\nTotal Payment Due: INR 18,500.00\nAvailable Credit Limit: INR 181,500.00\nMinimum Amount Due: INR 925.00\nStatement Date: 15/11/2026\nPayment Due Date: 05/12/2026";
        } else {
          textarea.value = "Amount Debited: INR 450.00 Account Number: XX1234 Date & Time: 29-11-26, 10:15:00 IST Transaction Info: UPI/P2M/912950923116/Coffee Roasters\n---\nAmount Credited: INR 15000.00 Account Number: XX1234 Date & Time: 28-11-26, 18:00:00 IST Transaction Info: IMPS/P2A/631320551456/Client Retainer";
        }
      };
    }

    if (importSubmitBtn) {
      importSubmitBtn.onclick = () => {
        const raw = document.getElementById("webEmailImportText")?.value || "";
        if (!raw.trim()) return;
        let stateObj = {};
        try { stateObj = JSON.parse(readUserDataRaw() || "{}"); } catch (_) {}

        if (typeof window.closeDialog === "function") {
          window.closeDialog("webEmailImportModal", "emailIntegrationDialog");
        }
        if (currentWebImportMode === "card") {
          processImportedCardStatementText(raw, stateObj.customCards || []);
        } else {
          const chunks = raw.split(/\n-{3,}\n/);
          processImportedBankTexts(chunks, stateObj.customBanks || []);
        }
      };
    }

    // Hook Passkey registration button if present
    const passkeyBtn = document.getElementById("webRegisterPasskeyBtn");
    if (passkeyBtn) {
      passkeyBtn.onclick = async () => {
        const ok = await registerWebPasskey();
        if (ok && typeof window.showSuccessModal === "function") {
          window.showSuccessModal("Passkey Registered!", "Browser biometric unlock is now linked on this device.");
        }
      };
    }

    // Cloudflare D1 Cloud Sync UI Handlers
    function escapeSafe(str) {
      return String(str || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    }

    async function refreshD1BackupsListUI() {
      const container = document.getElementById("webD1BackupsList");
      if (!container) return;
      if (!d1Available) {
        container.innerHTML = `<div style="padding:12px; border:1px dashed var(--line); border-radius:6px; font-size:12px; color:var(--muted); text-align:center">Deploy with Cloudflare Workers + D1 (<code>npx wrangler deploy</code>) to list cloud snapshots.</div>`;
        return;
      }
      container.innerHTML = `<div style="padding:10px; font-size:12px; color:var(--muted); text-align:center">Loading D1 snapshots…</div>`;
      try {
        const list = await d1ListBackups();
        if (!list.length) {
          container.innerHTML = `<div style="padding:12px; border:1px dashed var(--line); border-radius:6px; font-size:12px; color:var(--muted); text-align:center">No D1 snapshots saved yet.</div>`;
          return;
        }
        container.innerHTML = list.map(b => {
          const kb = Math.max(1, Math.round((b.sizeBytes || 0) / 1024));
          const dt = b.createdAt ? new Date(b.createdAt).toLocaleString([], { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
          return `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:10px 12px; background:var(--surface2); border:1px solid var(--line); border-radius:6px;">
              <div style="min-width:0; flex:1;">
                <strong style="display:block; font-size:12px; color:var(--text); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeSafe(b.label)}</strong>
                <small style="font-size:11px; color:var(--muted);">${escapeSafe(dt)} · ${kb} KB</small>
              </div>
              <div style="display:flex; gap:6px; flex-shrink:0;">
                <button type="button" class="btn-pill-edit" data-d1-restore-id="${b.id}">Restore</button>
                <button type="button" class="btn-pill-delete" data-d1-delete-id="${b.id}">Delete</button>
              </div>
            </div>
          `;
        }).join("");
      } catch (err) {
        container.innerHTML = `<div style="padding:10px; font-size:12px; color:var(--red);">${escapeSafe(err.message)}</div>`;
      }
    }

    function openD1SyncModal() {
      updateD1StatusUI();
      if (typeof window.openDialog === "function") window.openDialog("webD1SyncDialog");
      refreshD1BackupsListUI();
    }

    const d1SyncNowBtn = document.getElementById("d1SyncNowBtn");
    const d1SnapshotBackupBtn = document.getElementById("d1SnapshotBackupBtn");
    const d1RestoreBtn = document.getElementById("d1RestoreBtn");
    const d1SyncKeyBtn = document.getElementById("d1SyncKeyBtn");
    const savePullWebD1SyncKeyBtn = document.getElementById("savePullWebD1SyncKeyBtn");
    const pushWebD1NowBtn = document.getElementById("pushWebD1NowBtn");
    const webD1BackupsList = document.getElementById("webD1BackupsList");

    if (d1SyncNowBtn) {
      d1SyncNowBtn.onclick = async () => {
        if (!d1Available && !(await checkD1Health())) {
          openD1SyncModal();
          return;
        }
        try {
          updateD1StatusUI("Syncing to Cloudflare D1…");
          await d1PushLedger();
          if (typeof window.showSuccessModal === "function") {
            window.showSuccessModal("Synced to Cloudflare D1", "Your ledger is safely stored in Cloudflare D1.");
          }
        } catch (err) {
          updateD1StatusUI(`Sync failed: ${err.message}`);
        }
      };
    }

    function showD1Notice(title, msg, isSuccess = false) {
      if (isSuccess && typeof window.showSuccessModal === "function") {
        window.showSuccessModal(title, msg);
      } else if (!isSuccess && typeof window.showWarningModal === "function") {
        window.showWarningModal(title, msg);
      } else {
        alert(`${title}: ${msg}`);
      }
    }

    if (d1SnapshotBackupBtn) {
      d1SnapshotBackupBtn.onclick = async () => {
        if (!d1Available && !(await checkD1Health())) {
          openD1SyncModal();
          return;
        }
        try {
          await d1CreateSnapshot();
          showD1Notice("D1 Snapshot Saved", "Point-in-time snapshot added to Cloudflare D1.", true);
        } catch (err) {
          showD1Notice("D1 Snapshot Failed", err.message);
        }
      };
    }

    if (d1RestoreBtn) d1RestoreBtn.onclick = openD1SyncModal;
    if (d1SyncKeyBtn) d1SyncKeyBtn.onclick = openD1SyncModal;

    if (savePullWebD1SyncKeyBtn) {
      savePullWebD1SyncKeyBtn.onclick = async () => {
        try {
          if (!currentUser) throw new Error("Please sign in first.");
          if (!d1Available && !(await checkD1Health())) {
            showD1Notice("Local Mode Active", "Deploy to Cloudflare Workers + D1 to pull cloud data.");
            return;
          }
          const res = await d1PullLedger();
          await refreshD1BackupsListUI();
          if (res.restored) {
            if (typeof window.closeDialog === "function") window.closeDialog("webD1SyncDialog", "backupRestoreDialog");
            showD1Notice("Synced from D1!", "Latest ledger loaded from your Cloudflare D1 account.", true);
          } else {
            showD1Notice("No D1 Data Found", "No ledger is saved for your account yet. Click 'Push & Snapshot' to upload.");
          }
        } catch (err) {
          showD1Notice("Sync Error", err.message);
        }
      };
    }

    if (pushWebD1NowBtn) {
      pushWebD1NowBtn.onclick = async () => {
        try {
          if (!currentUser) throw new Error("Please sign in first.");
          if (!d1Available && !(await checkD1Health())) {
            showD1Notice("Local Mode Active", "Deploy to Cloudflare Workers + D1 to push data to D1.");
            return;
          }
          await d1PushLedger();
          await d1CreateSnapshot(`Manual sync ${new Date().toLocaleDateString()}`);
          await refreshD1BackupsListUI();
          showD1Notice("Uploaded to D1!", "Account ledger and snapshot saved to Cloudflare D1.", true);
        } catch (err) {
          showD1Notice("Upload Failed", err.message);
        }
      };
    }

    if (webD1BackupsList) {
      webD1BackupsList.addEventListener("click", async e => {
        const restoreBtn = e.target.closest("[data-d1-restore-id]");
        if (restoreBtn) {
          const id = restoreBtn.getAttribute("data-d1-restore-id");
          try {
            const ok = await d1RestoreSnapshot(id);
            if (ok && typeof window.closeDialog === "function") {
              window.closeDialog("webD1SyncDialog", "backupRestoreDialog");
            }
          } catch (err) {
            showD1Notice("Restore Failed", err.message);
          }
          return;
        }
        const delBtn = e.target.closest("[data-d1-delete-id]");
        if (delBtn) {
          const id = delBtn.getAttribute("data-d1-delete-id");
          try {
            await d1DeleteSnapshot(id);
            await refreshD1BackupsListUI();
          } catch (err) {
            showD1Notice("Delete Failed", err.message);
          }
        }
      });
    }

    // -----------------------------------------------------------------------
    // Multi-User Authentication & Per-User Isolation (D1 + Local Fallback)
    // -----------------------------------------------------------------------
    const authScreen = document.getElementById("authScreen");
    const authScreenTitle = document.getElementById("authScreenTitle");
    const authScreenSub = document.getElementById("authScreenSub");
    const authModeLoginBtn = document.getElementById("authModeLoginBtn");
    const authModeRegisterBtn = document.getElementById("authModeRegisterBtn");
    const authForm = document.getElementById("authForm");
    const authNameField = document.getElementById("authNameField");
    const authNameInput = document.getElementById("authNameInput");
    const authEmailInput = document.getElementById("authEmailInput");
    const authPasswordInput = document.getElementById("authPasswordInput");
    const authTogglePassBtn = document.getElementById("authTogglePassBtn");
    const authErrorBox = document.getElementById("authErrorBox");
    const authSubmitBtn = document.getElementById("authSubmitBtn");
    const prefSignOutBtn = document.getElementById("prefSignOutBtn");

    function setAuthError(msg) {
      if (!authErrorBox) return;
      if (msg) {
        authErrorBox.textContent = msg;
        authErrorBox.classList.remove("hidden");
      } else {
        authErrorBox.textContent = "";
        authErrorBox.classList.add("hidden");
      }
    }

    function setAuthBusy(busy) {
      if (authSubmitBtn) {
        authSubmitBtn.disabled = busy;
        authSubmitBtn.textContent = busy
          ? (currentAuthMode === "register" ? "Creating Account..." : "Signing In...")
          : (currentAuthMode === "register" ? "Create Account" : "Sign In");
      }
    }

    function setAuthMode(mode) {
      currentAuthMode = mode === "register" ? "register" : "login";
      setAuthError("");
      if (authModeLoginBtn) authModeLoginBtn.classList.toggle("active", currentAuthMode === "login");
      if (authModeRegisterBtn) authModeRegisterBtn.classList.toggle("active", currentAuthMode === "register");
      if (authNameField) authNameField.classList.toggle("hidden", currentAuthMode === "login");
      if (authScreenTitle) {
        authScreenTitle.textContent = currentAuthMode === "register" ? "Create FinInsights Account" : "Sign in to FinInsights";
      }
      if (authScreenSub) {
        authScreenSub.textContent = currentAuthMode === "register"
          ? "Keep your personal ledger isolated and synced only to your account"
          : "Your personal financial ledger stays private to your account";
      }
      if (authPasswordInput) {
        authPasswordInput.setAttribute("autocomplete", currentAuthMode === "register" ? "new-password" : "current-password");
      }
      if (authSubmitBtn) {
        authSubmitBtn.textContent = currentAuthMode === "register" ? "Create Account" : "Sign In";
      }
    }

    function showAuthScreen(errMsg = "") {
      document.documentElement.classList.remove("auth-checking");
      document.body.classList.add("auth-required");
      if (authScreen) authScreen.classList.remove("hidden");
      setAuthError(errMsg);
      setAuthBusy(false);
    }
    window.__showFinInsightsAuthScreen = showAuthScreen;

    function hideAuthScreen() {
      document.documentElement.classList.remove("auth-checking");
      document.body.classList.remove("auth-required");
      if (authScreen) authScreen.classList.add("hidden");
      setAuthError("");
      setAuthBusy(false);
    }

    // Local-dev Web Crypto fallback when Worker /api/* is not running (e.g. serve.ps1)
    async function localHashPassword(password, saltHexOverride) {
      let salt;
      if (saltHexOverride) {
        salt = new Uint8Array(saltHexOverride.match(/.{2}/g).map(h => parseInt(h, 16)));
      } else {
        salt = window.crypto.getRandomValues(new Uint8Array(16));
      }
      const key = await window.crypto.subtle.importKey(
        "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]
      );
      const bits = await window.crypto.subtle.deriveBits(
        { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, key, 256
      );
      const toHex = arr => Array.from(arr, b => b.toString(16).padStart(2, "0")).join("");
      return `pbkdf2_sha256$100000$${toHex(salt)}$${toHex(new Uint8Array(bits))}`;
    }

    async function localVerifyPassword(password, storedHash) {
      const parts = String(storedHash || "").split("$");
      if (parts.length !== 4 || parts[0] !== "pbkdf2_sha256") return false;
      const candidate = await localHashPassword(password, parts[2]);
      return candidate === storedHash;
    }

    function readLocalAccounts() {
      try {
        const list = JSON.parse(localStorage.getItem(LOCAL_ACCOUNTS_KEY) || "[]");
        return Array.isArray(list) ? list : [];
      } catch (_) {
        return [];
      }
    }

    function saveLocalAccounts(list) {
      localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(list));
    }

    function setLocalSessionUser(user) {
      if (user) {
        localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify({ userId: user.id }));
      } else {
        localStorage.removeItem(LOCAL_SESSION_KEY);
      }
    }

    async function localRegister(email, password, name) {
      const norm = String(email || "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(norm)) throw new Error("Please enter a valid email address.");
      if (password.length < 8) throw new Error("Password must be at least 8 characters.");
      const accounts = readLocalAccounts();
      if (accounts.some(a => a.email === norm)) {
        throw new Error("An account with this email already exists. Please sign in.");
      }
      const userId = (window.crypto?.randomUUID ? window.crypto.randomUUID() : `loc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
      const passwordHash = await localHashPassword(password);
      const account = {
        id: userId,
        email: norm,
        name: String(name || "").trim() || norm.split("@")[0],
        avatarUrl: "",
        providers: ["email"],
        passwordHash
      };
      accounts.push(account);
      saveLocalAccounts(accounts);
      const user = { id: account.id, email: account.email, name: account.name, avatarUrl: "", providers: ["email"] };
      setLocalSessionUser(user);
      return user;
    }

    async function localLogin(email, password) {
      const norm = String(email || "").trim().toLowerCase();
      const accounts = readLocalAccounts();
      const acc = accounts.find(a => a.email === norm);
      if (!acc || !acc.passwordHash) throw new Error("Invalid email or password.");
      const ok = await localVerifyPassword(password, acc.passwordHash);
      if (!ok) throw new Error("Invalid email or password.");
      const user = { id: acc.id, email: acc.email, name: acc.name, avatarUrl: acc.avatarUrl || "", providers: acc.providers || ["email"] };
      setLocalSessionUser(user);
      return user;
    }

    async function completeUserSignIn(user) {
      currentUser = user;
      if (d1Available) {
        try {
          const pulled = await d1PullLedger(true);
          if (!pulled.restored) {
            // New user in D1: never inherit another user's cached local key
            const dk = getDataStorageKey();
            const idbK = getIdbStateKey();
            if (dk && !localStorage.getItem(dk)) {
              localStorage.removeItem(dk);
              if (idbK) await idbDelete(STORE_STATE, idbK);
            }
          }
        } catch (err) {
          console.warn("D1 initial pull error:", err.message);
        }
      }
      hideAuthScreen();
      if (typeof window.reloadFinInsightsForUser === "function") {
        window.reloadFinInsightsForUser(user);
      }
      updateD1StatusUI();
    }

    function clearScopedUserLocalStorage(uid) {
      if (!uid) return;
      const suffix = `__u_${uid}`;
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.endsWith(suffix)) toRemove.push(k);
      }
      toRemove.forEach(k => localStorage.removeItem(k));
    }

    async function handleSignOut() {
      if (d1SyncTimer) {
        clearTimeout(d1SyncTimer);
        d1SyncTimer = null;
        if (d1Available && currentUser) {
          try { await d1PushLedger(); } catch (_) {}
        }
      }
      const prevUserId = currentUser?.id || "";
      const prevIdbKey = getIdbStateKey();
      const prevIdbBackup = scopedKey("latest_backup");
      if (d1Available) {
        try { await d1Fetch("/api/auth/logout", { method: "POST" }); } catch (_) {}
        clearScopedUserLocalStorage(prevUserId);
        if (prevIdbKey) await idbDelete(STORE_STATE, prevIdbKey);
        if (prevIdbBackup) await idbDelete(STORE_BACKUPS, prevIdbBackup);
      } else {
        setLocalSessionUser(null);
      }
      currentUser = null;
      if (typeof window.resetFinInsightsSessionState === "function") {
        window.resetFinInsightsSessionState();
      }
      if (authPasswordInput) authPasswordInput.value = "";
      setAuthMode("login");
      showAuthScreen();
    }

    if (authModeLoginBtn) authModeLoginBtn.onclick = () => setAuthMode("login");
    if (authModeRegisterBtn) authModeRegisterBtn.onclick = () => setAuthMode("register");
    if (authTogglePassBtn && authPasswordInput) {
      authTogglePassBtn.onclick = () => {
        const show = authPasswordInput.type === "password";
        authPasswordInput.type = show ? "text" : "password";
        authTogglePassBtn.textContent = show ? "Hide" : "Show";
      };
    }
    if (prefSignOutBtn) {
      prefSignOutBtn.onclick = handleSignOut;
    }

    if (authForm) {
      authForm.addEventListener("submit", async e => {
        e.preventDefault();
        setAuthError("");
        const email = (authEmailInput?.value || "").trim().toLowerCase();
        const password = authPasswordInput?.value || "";
        const name = (authNameInput?.value || "").trim();

        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          setAuthError("Please enter a valid email address.");
          return;
        }
        if (password.length < 8) {
          setAuthError("Password must be at least 8 characters.");
          return;
        }

        setAuthBusy(true);
        try {
          let user;
          if (d1Available) {
            const endpoint = currentAuthMode === "register" ? "/api/auth/register" : "/api/auth/login";
            const res = await d1Fetch(endpoint, {
              method: "POST",
              body: JSON.stringify({ email, password, name })
            });
            user = res.user;
          } else {
            user = currentAuthMode === "register"
              ? await localRegister(email, password, name)
              : await localLogin(email, password);
          }
          await completeUserSignIn(user);
        } catch (err) {
          setAuthError(err?.message || "Authentication failed.");
          setAuthBusy(false);
        }
      });
    }

    // Boot: detect Worker + D1, verify existing session, isolate/load active user only
    (async () => {
      const available = await checkD1Health();
      if (available) {
        try {
          const authRes = await d1Fetch("/api/auth/me", { method: "GET" });
          if (authRes && authRes.authenticated && authRes.user) {
            await completeUserSignIn(authRes.user);
            return;
          }
        } catch (_) {}
        if (typeof window.resetFinInsightsSessionState === "function") {
          window.resetFinInsightsSessionState();
        }
        showAuthScreen();
        return;
      }

      // Local dev fallback (serve.ps1)
      try {
        const sessRaw = localStorage.getItem(LOCAL_SESSION_KEY);
        if (sessRaw) {
          const sess = JSON.parse(sessRaw);
          const acc = readLocalAccounts().find(a => a.id === sess?.userId);
          if (acc) {
            await completeUserSignIn({
              id: acc.id,
              email: acc.email,
              name: acc.name,
              avatarUrl: acc.avatarUrl || "",
              providers: acc.providers || ["email"]
            });
            return;
          }
        }
      } catch (_) {}
      if (typeof window.resetFinInsightsSessionState === "function") {
        window.resetFinInsightsSessionState();
      }
      showAuthScreen();
    })();
  });
})();
