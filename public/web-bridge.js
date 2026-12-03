(() => {
  "use strict";

  // Only install Web Bridge when not inside Android WebView
  if (window.AndroidNative) return;

  const DATA_KEY = "fininsights_data_v1";
  const CLIENT_ID_KEY = "fininsights_web_google_client_id";
  const LAST_BACKUP_KEY = "fininsights_last_backup_time";
  const LAST_EMAIL_SYNC_KEY = "fininsights_last_email_sync_time";
  const LAST_STMT_SYNC_KEY = "fininsights_last_card_sync_time";
  const REMINDERS_KEY = "fininsights_web_reminders_v1";
  const WEBAUTHN_CRED_KEY = "fininsights_webauthn_cred_id";
  const D1_SYNC_KEY = "fininsights_d1_sync_key";
  const D1_LAST_SYNC_KEY = "fininsights_d1_last_sync_time";
  const GMAIL_TOKEN_SS_KEY = "fininsights_web_gmail_token";

  const DB_NAME = "FinInsightsWebDB";
  const DB_VERSION = 1;
  const STORE_STATE = "appState";
  const STORE_BACKUPS = "cloudBackups";

  let gdriveToken = "";
  let gmailToken = sessionStorage.getItem(GMAIL_TOKEN_SS_KEY) || "";
  let oauthParentDialog = "backupRestoreDialog";
  let pendingGmailConnectAfterOAuth = false;
  let pendingSyncModeAfterOAuth = ""; // "", "bank", "card"
  let pendingSyncArgsAfterOAuth = null;
  let d1Available = false;
  let d1SyncTimer = null;
  let d1Hydrating = false;

  // ---------------------------------------------------------------------------
  // Cloudflare D1 Free-Tier Sync Client
  // ---------------------------------------------------------------------------
  function generateD1SyncKey() {
    const bytes = new Uint8Array(16);
    if (window.crypto && typeof window.crypto.getRandomValues === "function") {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    return "fi_" + Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  }

  function getOrCreateD1SyncKey() {
    let key = (localStorage.getItem(D1_SYNC_KEY) || "").trim();
    if (key.length < 12) {
      key = generateD1SyncKey();
      localStorage.setItem(D1_SYNC_KEY, key);
    }
    return key;
  }

  function setD1SyncKey(key) {
    const clean = String(key || "").trim();
    if (clean.length < 12) throw new Error("Sync Key must be at least 12 characters.");
    localStorage.setItem(D1_SYNC_KEY, clean);
    return clean;
  }

  async function d1Fetch(path, options = {}) {
    const headers = new Headers(options.headers || {});
    headers.set("X-Sync-Key", getOrCreateD1SyncKey());
    if (options.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    const res = await fetch(path, { ...options, headers, cache: "no-store" });
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) {
      throw new Error(data?.error || `Cloudflare D1 error (${res.status})`);
    }
    return data;
  }

  function updateD1StatusUI(overrideMsg) {
    const sub = document.getElementById("d1SyncStatusSub");
    const badge = document.getElementById("d1ModalStatusBadge");
    const lastSync = localStorage.getItem(D1_LAST_SYNC_KEY);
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
      const res = await fetch("/api/health", { cache: "no-store" });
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
    const raw = jsonPayload || localStorage.getItem(DATA_KEY) || "";
    if (!raw || !raw.trim().startsWith("{")) return null;
    let parsedObj;
    try { parsedObj = JSON.parse(raw); } catch (_) { return null; }
    const res = await d1Fetch("/api/ledger", {
      method: "PUT",
      body: JSON.stringify({ data: parsedObj })
    });
    const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    localStorage.setItem(D1_LAST_SYNC_KEY, `Today at ${nowStr}`);
    updateD1StatusUI();
    return res;
  }

  function scheduleD1Push(jsonPayload) {
    if (!d1Available || d1Hydrating) return;
    if (d1SyncTimer) clearTimeout(d1SyncTimer);
    d1SyncTimer = setTimeout(() => {
      d1PushLedger(jsonPayload).catch(err => console.warn("D1 background sync skipped:", err.message));
    }, 1400);
  }

  function applyCloudLedgerToBrowser(dataObj) {
    if (!dataObj || typeof dataObj !== "object") return false;
    d1Hydrating = true;
    try {
      const jsonStr = JSON.stringify(dataObj);
      localStorage.setItem(DATA_KEY, jsonStr);
      idbPut(STORE_STATE, "latest", jsonStr);
      if (typeof window.onNativeBackupRestored === "function") {
        window.onNativeBackupRestored(jsonStr);
      } else if (typeof window.renderAll === "function") {
        window.renderAll();
      }
      const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      localStorage.setItem(D1_LAST_SYNC_KEY, `Today at ${nowStr}`);
      updateD1StatusUI();
      return true;
    } finally {
      setTimeout(() => { d1Hydrating = false; }, 300);
    }
  }

  async function d1PullLedger() {
    const res = await d1Fetch("/api/ledger", { method: "GET" });
    if (res && res.exists && res.data) {
      applyCloudLedgerToBrowser(res.data);
      return { ok: true, restored: true, version: res.version };
    }
    return { ok: true, restored: false };
  }

  async function d1CreateSnapshot(label) {
    const raw = localStorage.getItem(DATA_KEY) || "{}";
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

  // Hydrate localStorage from IndexedDB on boot if localStorage was cleared
  (async () => {
    try {
      if (!localStorage.getItem(DATA_KEY)) {
        const cached = await idbGet(STORE_STATE, "latest");
        if (typeof cached === "string" && cached.trim().startsWith("{")) {
          localStorage.setItem(DATA_KEY, cached);
          if (typeof window.renderAll === "function") {
            window.location.reload();
          }
        }
      }
    } catch (_) {}
  })();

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
      return {
        commentsNote: splits[0],
        refNo: splits.length >= 2 ? splits[1] : "",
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
  // Google Identity Services (Drive + Gmail) when Client ID is configured
  // ---------------------------------------------------------------------------
  function getGoogleClientId() {
    return (localStorage.getItem(CLIENT_ID_KEY) || window.FININSIGHTS_GOOGLE_CLIENT_ID || "").trim();
  }

  function requestGoogleAccessToken(scope, options = {}) {
    return new Promise((resolve, reject) => {
      const clientId = getGoogleClientId();
      if (!clientId) return reject(new Error("NO_CLIENT_ID"));
      if (!window.google?.accounts?.oauth2) {
        return reject(new Error("Google Sign-In script is still loading or blocked offline."));
      }
      const promptMode = options.selectAccount ? "select_account consent" : (options.prompt || "consent");
      const tokenClientConfig = {
        client_id: clientId,
        scope,
        callback: resp => {
          if (resp && resp.access_token) resolve(resp.access_token);
          else reject(new Error(resp?.error_description || resp?.error || "OAuth sign-in cancelled"));
        }
      };
      if (options.loginHint) {
        tokenClientConfig.hint = options.loginHint;
      }
      const tokenClient = window.google.accounts.oauth2.initTokenClient(tokenClientConfig);
      tokenClient.requestAccessToken({ prompt: promptMode });
    });
  }

  async function ensureGmailToken(selectAccount = false) {
    if (!selectAccount && gmailToken) return gmailToken;
    let loginHint = "";
    try {
      const st = JSON.parse(localStorage.getItem(DATA_KEY) || "{}");
      loginHint = st?.settings?.connectedEmail || "";
    } catch (_) {}
    const token = await requestGoogleAccessToken(
      "https://www.googleapis.com/auth/gmail.readonly email profile",
      { selectAccount, loginHint: selectAccount ? "" : loginHint }
    );
    gmailToken = token;
    try { sessionStorage.setItem(GMAIL_TOKEN_SS_KEY, token); } catch (_) {}
    return token;
  }

  function clearGmailToken() {
    gmailToken = "";
    try { sessionStorage.removeItem(GMAIL_TOKEN_SS_KEY); } catch (_) {}
  }

  function updateOAuthDialogContext(parentId, pendingMode = "") {
    oauthParentDialog = parentId || "backupRestoreDialog";
    const originEl = document.getElementById("webOAuthOriginText");
    if (originEl) originEl.textContent = window.location.origin;
    const saveBtn = document.getElementById("saveWebGoogleClientIdBtn");
    if (saveBtn) {
      saveBtn.textContent = (pendingGmailConnectAfterOAuth || oauthParentDialog === "emailIntegrationDialog")
        ? "Save & Pick Gmail"
        : "Save Client ID";
    }
    const fallbackBtn = document.getElementById("webOAuthFallbackImportBtn");
    if (fallbackBtn) {
      fallbackBtn.style.display = (oauthParentDialog === "emailIntegrationDialog" || pendingMode) ? "inline-flex" : "none";
    }
    const input = document.getElementById("webGoogleClientIdInput");
    if (input) input.value = getGoogleClientId();
  }

  async function fetchGoogleUserInfo(token) {
    const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error("Failed to fetch Google account info");
    return res.json();
  }

  async function driveUploadAppData(token, jsonString) {
    const listRes = await fetch(
      "https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name%3D'fininsights_backup.json'%20and%20trashed%3Dfalse&fields=files(id,name)",
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const listData = await listRes.json();
    for (const f of listData.files || []) {
      await fetch(`https://www.googleapis.com/drive/v3/files/${f.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` }
      });
    }

    const boundary = "fininsights_boundary_" + Date.now();
    const metadata = JSON.stringify({ name: "fininsights_backup.json", parents: ["appDataFolder"] });
    const body =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${jsonString}\r\n` +
      `--${boundary}--`;

    const uploadRes = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/related; boundary=${boundary}`
      },
      body
    });
    if (!uploadRes.ok) throw new Error("Google Drive upload failed (" + uploadRes.status + ")");
  }

  async function driveDownloadAppData(token) {
    const listRes = await fetch(
      "https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name%3D'fininsights_backup.json'%20and%20trashed%3Dfalse&fields=files(id,name,modifiedTime)",
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const listData = await listRes.json();
    const file = (listData.files || [])[0];
    if (!file) throw new Error("No backup file found in Google Drive appDataFolder.");
    const fileRes = await fetch(`https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!fileRes.ok) throw new Error("Failed to download backup from Google Drive.");
    return fileRes.text();
  }

  function decodeBase64Url(str) {
    try {
      const b64 = str.replace(/-/g, "+").replace(/_/g, "/");
      const bin = atob(b64);
      const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
      return new TextDecoder("utf-8").decode(bytes);
    } catch (_) {
      return "";
    }
  }

  function extractGmailPayloadText(payload) {
    if (!payload) return "";
    let out = "";
    if (payload.body?.data) out += decodeBase64Url(payload.body.data) + "\n";
    if (Array.isArray(payload.parts)) {
      for (const part of payload.parts) out += extractGmailPayloadText(part);
    }
    return out;
  }

  function extractHeader(payload, headerName) {
    const headers = payload?.headers || [];
    const target = headerName.toLowerCase();
    const match = headers.find(h => (h.name || "").toLowerCase() === target);
    return match ? (match.value || "") : "";
  }

  function extractSenderEmail(fromHeader) {
    const m = String(fromHeader || "").match(/<([^>]+)>/);
    const raw = (m ? m[1] : String(fromHeader || "")).trim().toLowerCase();
    return raw;
  }

  function shiftDateSlash(yyyyMmDd, deltaDays) {
    if (!yyyyMmDd) return "";
    const parts = yyyyMmDd.split("-").map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return yyyyMmDd.replace(/-/g, "/");
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    dt.setDate(dt.getDate() + deltaDays);
    return `${dt.getFullYear()}/${String(dt.getMonth() + 1).padStart(2, "0")}/${String(dt.getDate()).padStart(2, "0")}`;
  }

  async function syncGmailMessages(token, query, maxResults = 100) {
    const url = `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(query)}&maxResults=${maxResults}`;
    const listRes = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (listRes.status === 401) {
      const err = new Error("GMAIL_TOKEN_EXPIRED");
      err.code = 401;
      throw err;
    }
    if (!listRes.ok) throw new Error("Gmail API error (" + listRes.status + ")");
    const listData = await listRes.json();
    const messages = listData.messages || [];
    const detailed = [];
    const BATCH = 6;
    for (let i = 0; i < messages.length; i += BATCH) {
      const slice = messages.slice(i, i + BATCH);
      const batchRes = await Promise.all(
        slice.map(async m => {
          try {
            const msgRes = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=full`, {
              headers: { Authorization: `Bearer ${token}` }
            });
            return msgRes.ok ? await msgRes.json() : null;
          } catch (_) {
            return null;
          }
        })
      );
      batchRes.forEach(item => { if (item) detailed.push(item); });
    }
    return detailed;
  }

  // ---------------------------------------------------------------------------
  // WebAuthn Biometric Support + PIN Fallback
  // ---------------------------------------------------------------------------
  async function tryWebAuthnVerify() {
    if (!window.PublicKeyCredential || !navigator.credentials) return false;
    const savedCredId = localStorage.getItem(WEBAUTHN_CRED_KEY);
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
    try {
      const challenge = new Uint8Array(32);
      const userId = new Uint8Array(16);
      crypto.getRandomValues(challenge);
      crypto.getRandomValues(userId);
      const cred = await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: "FinInsights Web" },
          user: { id: userId, name: "fininsights-user", displayName: "FinInsights User" },
          pubKeyCredParams: [{ alg: -7, type: "public-key" }, { alg: -257, type: "public-key" }],
          authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "preferred" },
          timeout: 30000
        }
      });
      if (cred?.rawId) {
        const b64 = btoa(String.fromCharCode(...new Uint8Array(cred.rawId)));
        localStorage.setItem(WEBAUTHN_CRED_KEY, b64);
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
      parsedState = JSON.parse(localStorage.getItem(DATA_KEY) || "{}");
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
      localStorage.setItem(DATA_KEY, updatedJson);
      idbPut(STORE_STATE, "latest", updatedJson);
      scheduleD1Push(updatedJson);
    }

    const nowFormatted = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    localStorage.setItem(LAST_EMAIL_SYNC_KEY, `Today at ${nowFormatted}`);
    if (typeof window.updateLastEmailSyncUI === "function") window.updateLastEmailSyncUI(`Today at ${nowFormatted}`);
    if (typeof window.onNativeEmailSyncCompleted === "function") {
      window.onNativeEmailSyncCompleted(inserted, affectedBanks.size || (inserted > 0 ? 1 : 0));
    }
  }

  function processImportedCardStatementText(rawText, customCards = []) {
    const result = parseCardStatementText(rawText, customCards);
    const nowFormatted = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    localStorage.setItem(LAST_STMT_SYNC_KEY, `Today at ${nowFormatted}`);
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
    isSystemNightMode() {
      return !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    },

    setStatusBarTheme(isDark) {
      const meta = document.getElementById("themeColorMeta");
      if (meta) meta.setAttribute("content", isDark ? "#0f172a" : "#f5f6fa");
    },

    getLatestJsonData() {
      return localStorage.getItem(DATA_KEY) || "";
    },

    saveLatestJsonData(jsonPayload) {
      if (typeof jsonPayload === "string" && jsonPayload.trim().startsWith("{")) {
        localStorage.setItem(DATA_KEY, jsonPayload);
        idbPut(STORE_STATE, "latest", jsonPayload);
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

    async launchGoogleDriveSignIn() {
      const clientId = getGoogleClientId();
      if (clientId) {
        try {
          gdriveToken = await requestGoogleAccessToken("https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/drive.file email profile");
          const info = await fetchGoogleUserInfo(gdriveToken);
          if (typeof window.onNativeGoogleDriveConnected === "function") {
            window.onNativeGoogleDriveConnected(info.email || "Google Account", info.name || "");
          }
          return;
        } catch (err) {
          console.warn("GIS Drive Sign-In fallback:", err);
        }
      }
      if (typeof window.openDialog === "function") window.openDialog("googleChooseAccountModal");
    },

    async launchGmailSignIn() {
      const clientId = getGoogleClientId();
      if (!clientId) {
        pendingGmailConnectAfterOAuth = true;
        updateOAuthDialogContext("emailIntegrationDialog");
        if (typeof window.openDialog === "function") window.openDialog("webGoogleOAuthDialog");
        return;
      }
      try {
        const token = await ensureGmailToken(true);
        const info = await fetchGoogleUserInfo(token);
        if (typeof window.onNativeGmailConnected === "function") {
          window.onNativeGmailConnected(info.email || "Gmail Connected", "gis_oauth");
        }
      } catch (err) {
        console.warn("GIS Gmail Sign-In error:", err);
        if (typeof window.onNativeGmailError === "function") {
          window.onNativeGmailError(err.message || "Google Sign-In cancelled.");
        }
      }
    },

    async performGoogleDriveBackup(jsonPayload) {
      const payload = jsonPayload || localStorage.getItem(DATA_KEY) || "{}";
      if (getGoogleClientId()) {
        try {
          if (!gdriveToken) {
            gdriveToken = await requestGoogleAccessToken("https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/drive.file");
          }
          await driveUploadAppData(gdriveToken, payload);
          const nowStr = new Date().toLocaleString([], { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
          localStorage.setItem(LAST_BACKUP_KEY, nowStr);
          if (typeof window.onNativeBackupCompleted === "function") window.onNativeBackupCompleted();
          return;
        } catch (err) {
          console.warn("Google Drive API backup fallback to IndexedDB:", err);
        }
      }
      await idbPut(STORE_BACKUPS, "latest_backup", {
        json: payload,
        savedAt: Date.now()
      });
      const nowStr = new Date().toLocaleString([], { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
      localStorage.setItem(LAST_BACKUP_KEY, nowStr);
      setTimeout(() => {
        if (typeof window.onNativeBackupCompleted === "function") window.onNativeBackupCompleted();
      }, 450);
    },

    async performGoogleDriveRestore() {
      if (getGoogleClientId()) {
        try {
          if (!gdriveToken) {
            gdriveToken = await requestGoogleAccessToken("https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/drive.file");
          }
          const jsonStr = await driveDownloadAppData(gdriveToken);
          if (typeof window.onNativeBackupRestored === "function") window.onNativeBackupRestored(jsonStr);
          return;
        } catch (err) {
          console.warn("Google Drive API restore fallback to IndexedDB:", err);
        }
      }
      const snap = await idbGet(STORE_BACKUPS, "latest_backup");
      if (snap?.json && typeof window.onNativeBackupRestored === "function") {
        window.onNativeBackupRestored(snap.json);
        return;
      }
      // If no IndexedDB backup snapshot exists yet, open JSON file picker
      if (typeof window.closeDialog === "function") window.closeDialog("backupProgressModal", "backupRestoreDialog");
      const fileInput = document.getElementById("importJsonFileInput");
      if (fileInput) fileInput.click();
    },

    async triggerEmailSyncWithDatesAndBanks(fromDateStr, toDateStr, customBanksJson) {
      let banks = [];
      try { banks = JSON.parse(customBanksJson || "[]"); } catch (_) {}
      let stateObj = {};
      try { stateObj = JSON.parse(localStorage.getItem(DATA_KEY) || "{}"); } catch (_) {}
      if (!banks.length && Array.isArray(stateObj.customBanks)) {
        banks = stateObj.customBanks;
      }

      if (!getGoogleClientId()) {
        if (typeof window.closeDialog === "function") window.closeDialog("emailSyncLoadingModal", "emailIntegrationDialog");
        pendingSyncModeAfterOAuth = "bank";
        pendingSyncArgsAfterOAuth = { fromDateStr, toDateStr, customBanksJson };
        pendingGmailConnectAfterOAuth = true;
        updateOAuthDialogContext("emailIntegrationDialog", "bank");
        if (typeof window.openDialog === "function") window.openDialog("webGoogleOAuthDialog");
        return;
      }

      try {
        let token = await ensureGmailToken(false);
        const allSenders = [...new Set(
          banks.flatMap(b => String(b.email || "").split(/[,;\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean))
        )];
        const fromPart = allSenders.length
          ? `(${allSenders.map(s => `from:${s}`).join(" OR ")})`
          : "(from:hdfcbank.net OR from:icicibank.com OR from:sbi.co.in OR from:axisbank.com OR from:kotak.com)";
        // Mirror Android GmailQueryBuilder.buildManualQuery (-1 day / +1 day exclusive bounds)
        const afterStr = fromDateStr ? shiftDateSlash(fromDateStr, -1) : "";
        const beforeStr = toDateStr ? shiftDateSlash(toDateStr, 1) : "";
        const q = `${fromPart}${afterStr ? ` after:${afterStr}` : ""}${beforeStr ? ` before:${beforeStr}` : ""}`.trim();

        let msgs;
        try {
          msgs = await syncGmailMessages(token, q, 100);
        } catch (apiErr) {
          if (apiErr.code === 401) {
            clearGmailToken();
            token = await ensureGmailToken(false);
            msgs = await syncGmailMessages(token, q, 100);
          } else {
            throw apiErr;
          }
        }

        const fromStartMs = fromDateStr ? new Date(`${fromDateStr}T00:00:00`).getTime() : 0;
        const toEndMs = toDateStr ? new Date(`${toDateStr}T23:59:59.999`).getTime() : Infinity;

        stateObj.bankTransactions = Array.isArray(stateObj.bankTransactions) ? stateObj.bankTransactions : [];
        const deletedSet = new Set((stateObj.deletedReferenceNumbers || []).map(x => String(x).trim()));
        const existingIdSet = new Set();
        const vendorCategoryMap = new Map();
        stateObj.bankTransactions.forEach(t => {
          if (t.id) existingIdSet.add(String(t.id));
          if (t.messageId) existingIdSet.add(String(t.messageId));
          if (t.referenceNumber) existingIdSet.add(String(t.referenceNumber));
          if (t.vendor && t.category && t.category.toLowerCase() !== "general") {
            const vk = String(t.vendor).trim().toLowerCase();
            if (!vendorCategoryMap.has(vk)) vendorCategoryMap.set(vk, new Set());
            vendorCategoryMap.get(vk).add(t.category);
          }
        });

        let inserted = 0;
        const affectedBanks = new Set();

        for (const msg of msgs) {
          const senderHdr = extractHeader(msg.payload, "From");
          const senderEmail = extractSenderEmail(senderHdr);
          if (allSenders.length && senderEmail) {
            const senderMatches = allSenders.some(s => senderEmail.includes(s) || s.includes(senderEmail));
            if (!senderMatches) continue;
          }

          const internalTs = msg.internalDate ? Number(msg.internalDate) : 0;
          const snippetText = msg.snippet || "";
          const bodyText = extractGmailPayloadText(msg.payload);

          let tx = snippetText ? parseBankAlertText(snippetText, "", "", msg.id) : null;
          if ((!tx || !tx.referenceNumber || tx.vendor === "Bank Merchant") && bodyText) {
            const bodyTx = parseBankAlertText(bodyText, "", "", msg.id);
            if (bodyTx && (bodyTx.referenceNumber || !tx)) tx = bodyTx;
          }
          if (!tx) continue;

          const effectiveTs = internalTs > 0 ? internalTs : tx.dateTime;
          if (effectiveTs < fromStartMs || effectiveTs > toEndMs) continue;
          tx.dateTime = effectiveTs;

          // Match supported bank by last4 or sender email
          const cleanLast4 = String(tx.accountOrCardLast4 || "").replace(/\D/g, "").slice(-4);
          let matchedBank = banks.find(b => cleanLast4 && String(b.last4 || "").replace(/\D/g, "").slice(-4) === cleanLast4);
          if (!matchedBank && senderEmail) {
            matchedBank = banks.find(b => String(b.email || "").toLowerCase().split(/[,;\s]+/).some(s => s && (senderEmail.includes(s) || s.includes(senderEmail))));
          }
          if (banks.length && !matchedBank) continue;

          if (matchedBank) {
            tx.bankName = matchedBank.name || matchedBank.bank || tx.bankName;
            tx.accountOrCardLast4 = matchedBank.last4 || tx.accountOrCardLast4;
          }

          const refStr = String(tx.referenceNumber || "").trim();
          const msgIdStr = String(msg.id || refStr);
          if (deletedSet.has(msgIdStr) || (refStr && deletedSet.has(refStr))) continue;
          if (existingIdSet.has(msgIdStr) || (refStr && existingIdSet.has(refStr))) continue;

          const vk = String(tx.vendor || "").trim().toLowerCase();
          const assignedCats = vendorCategoryMap.get(vk);
          tx.category = (assignedCats && assignedCats.size === 1) ? Array.from(assignedCats)[0] : "General";
          tx.isNew = true;

          existingIdSet.add(msgIdStr);
          if (refStr) existingIdSet.add(refStr);
          stateObj.bankTransactions.unshift(tx);
          affectedBanks.add(tx.bankName);
          inserted++;
        }

        if (inserted > 0) {
          const updatedJson = JSON.stringify(stateObj);
          localStorage.setItem(DATA_KEY, updatedJson);
          idbPut(STORE_STATE, "latest", updatedJson);
          scheduleD1Push(updatedJson);
        }

        const nowFormatted = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        localStorage.setItem(LAST_EMAIL_SYNC_KEY, `Today at ${nowFormatted}`);
        if (typeof window.updateLastEmailSyncUI === "function") window.updateLastEmailSyncUI(`Today at ${nowFormatted}`);
        if (typeof window.closeDialog === "function") window.closeDialog("emailSyncLoadingModal", "emailIntegrationDialog");
        if (typeof window.onNativeEmailSyncCompleted === "function") {
          window.onNativeEmailSyncCompleted(inserted, affectedBanks.size || (inserted > 0 ? 1 : 0));
        }
      } catch (err) {
        console.warn("Gmail API sync error:", err);
        if (typeof window.onNativeEmailSyncError === "function") {
          window.onNativeEmailSyncError(err.message);
        }
      }
    },

    triggerEmailSyncWithDates(fromDateStr, toDateStr) {
      this.triggerEmailSyncWithDatesAndBanks(fromDateStr, toDateStr, "[]");
    },

    triggerEmailSyncWithBanks(_fromMs, _toMs, customBanksJson) {
      this.triggerEmailSyncWithDatesAndBanks("", "", customBanksJson);
    },

    triggerEmailSync() {
      this.triggerEmailSyncWithDatesAndBanks("", "", "[]");
    },

    async triggerCardStatementSync(customCardsJson) {
      let cards = [];
      try { cards = JSON.parse(customCardsJson || "[]"); } catch (_) {}

      if (!getGoogleClientId()) {
        if (typeof window.closeDialog === "function") window.closeDialog("emailSyncLoadingModal", "emailIntegrationDialog");
        pendingSyncModeAfterOAuth = "card";
        pendingSyncArgsAfterOAuth = { customCardsJson };
        pendingGmailConnectAfterOAuth = true;
        updateOAuthDialogContext("emailIntegrationDialog", "card");
        if (typeof window.openDialog === "function") window.openDialog("webGoogleOAuthDialog");
        return;
      }

      try {
        let token = await ensureGmailToken(false);
        const senders = [...new Set(
          cards.flatMap(c => String(c.email || "").split(/[,;\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean))
        )];
        const q = senders.length ? `(${senders.map(s => `from:${s}`).join(" OR ")})` : "credit card statement";
        let msgs;
        try {
          msgs = await syncGmailMessages(token, q, 15);
        } catch (apiErr) {
          if (apiErr.code === 401) {
            clearGmailToken();
            token = await ensureGmailToken(false);
            msgs = await syncGmailMessages(token, q, 15);
          } else {
            throw apiErr;
          }
        }
        const combined = msgs.map(m => (m.snippet || "") + "\n" + extractGmailPayloadText(m.payload)).join("\n\n");
        if (typeof window.closeDialog === "function") window.closeDialog("emailSyncLoadingModal", "emailIntegrationDialog");
        if (combined.trim()) {
          processImportedCardStatementText(combined, cards);
        } else if (typeof window.onNativeCardStatementSyncError === "function") {
          window.onNativeCardStatementSyncError("No matching statement emails found.");
        }
      } catch (err) {
        console.warn("Gmail card sync error:", err);
        if (typeof window.onNativeCardStatementSyncError === "function") {
          window.onNativeCardStatementSyncError(err.message);
        }
      }
    },

    getLastBackupTime() {
      return localStorage.getItem(LAST_BACKUP_KEY) || "Never";
    },

    getLastEmailSyncTime() {
      return localStorage.getItem(LAST_EMAIL_SYNC_KEY) || "Never";
    },

    getLastStatementSyncTime() {
      return localStorage.getItem(LAST_STMT_SYNC_KEY) || "Never";
    },

    toggleAutoBackup() {},
    toggleAutoEmailScan() {},
    toggleAutoStatementScan() {},
    updateAutoSyncSchedule() {},

    forceRunAutoBackupNow() {
      this.performGoogleDriveBackup(localStorage.getItem(DATA_KEY) || "{}");
    },

    forceRunAutoEmailScanNow() {
      const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      localStorage.setItem(LAST_EMAIL_SYNC_KEY, `Today at ${nowStr}`);
      if (typeof window.onNativeAutoEmailScanCompleted === "function") window.onNativeAutoEmailScanCompleted(`Today at ${nowStr}`);
    },

    forceRunAutoStatementScanNow() {
      const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      localStorage.setItem(LAST_STMT_SYNC_KEY, `Today at ${nowStr}`);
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
      localStorage.setItem(REMINDERS_KEY, JSON.stringify(payload));
    },

    saveReminderSettingsWithLeadDays(masterEnabled, reminderTime, debtOverdue, debtLeadDays, autoBank, autoCard, autoBackup, cardDue, cardLeadDays) {
      this.saveReminderSettingsFull(masterEnabled, debtOverdue, debtLeadDays, reminderTime, cardDue, cardLeadDays, "10:00 AM", true, 1, "09:00 AM", autoBank, autoCard, autoBackup);
    },

    saveReminderSettings(masterEnabled, reminderTime, debtOverdue, autoBank, autoCard, autoBackup, cardDue) {
      this.saveReminderSettingsFull(masterEnabled, debtOverdue, 1, reminderTime, cardDue, 3, "10:00 AM", true, 1, "09:00 AM", autoBank, autoCard, autoBackup);
    },

    getReminderSettingsJson() {
      return localStorage.getItem(REMINDERS_KEY) || "{}";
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

    // Optional Google OAuth Client ID config handler (shared by Backup & Email Integration)
    const oauthConfigBtn = document.getElementById("webGoogleClientIdBtn");
    const emailOAuthConfigBtn = document.getElementById("emailGoogleClientIdRow");
    const oauthInput = document.getElementById("webGoogleClientIdInput");
    const oauthSaveBtn = document.getElementById("saveWebGoogleClientIdBtn");
    const oauthClearBtn = document.getElementById("clearWebGoogleClientIdBtn");
    const oauthCloseBtn = document.getElementById("closeWebGoogleOAuthBtn");
    const copyOriginBtn = document.getElementById("copyWebOAuthOriginBtn");
    const fallbackImportBtn = document.getElementById("webOAuthFallbackImportBtn");

    function updateOAuthSubtitle() {
      const cid = getGoogleClientId();
      const sub = document.getElementById("webGoogleClientIdSub");
      if (sub) sub.textContent = cid ? `Configured (${cid.slice(0, 18)}…)` : "Optional: connect real Google Drive & Gmail";
      const emailSub = document.getElementById("emailGoogleClientIdSub");
      if (emailSub) emailSub.textContent = cid ? `Configured (${cid.slice(0, 18)}…) · Ready for Gmail picker` : "Set Web Client ID to pick Gmail & fetch alerts";
    }
    updateOAuthSubtitle();

    if (oauthConfigBtn) {
      oauthConfigBtn.onclick = () => {
        pendingGmailConnectAfterOAuth = false;
        pendingSyncModeAfterOAuth = "";
        updateOAuthDialogContext("backupRestoreDialog");
        if (typeof window.openDialog === "function") window.openDialog("webGoogleOAuthDialog");
      };
    }
    if (emailOAuthConfigBtn) {
      emailOAuthConfigBtn.onclick = () => {
        pendingGmailConnectAfterOAuth = true;
        pendingSyncModeAfterOAuth = "";
        updateOAuthDialogContext("emailIntegrationDialog");
        if (typeof window.openDialog === "function") window.openDialog("webGoogleOAuthDialog");
      };
    }
    if (oauthCloseBtn) {
      oauthCloseBtn.onclick = () => {
        pendingGmailConnectAfterOAuth = false;
        pendingSyncModeAfterOAuth = "";
        if (typeof window.closeDialog === "function") window.closeDialog("webGoogleOAuthDialog", oauthParentDialog);
      };
    }
    if (copyOriginBtn) {
      copyOriginBtn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(window.location.origin);
          copyOriginBtn.textContent = "Copied!";
          setTimeout(() => { copyOriginBtn.textContent = "Copy"; }, 1600);
        } catch (_) {}
      };
    }
    if (fallbackImportBtn) {
      fallbackImportBtn.onclick = () => {
        const mode = pendingSyncModeAfterOAuth === "card" ? "card" : "bank";
        pendingGmailConnectAfterOAuth = false;
        pendingSyncModeAfterOAuth = "";
        if (typeof window.closeDialog === "function") window.closeDialog("webGoogleOAuthDialog", "emailIntegrationDialog");
        openWebImportModal(mode);
      };
    }
    if (oauthSaveBtn) {
      oauthSaveBtn.onclick = async () => {
        const val = (oauthInput?.value || "").trim();
        if (val) localStorage.setItem(CLIENT_ID_KEY, val);
        else localStorage.removeItem(CLIENT_ID_KEY);
        updateOAuthSubtitle();

        const shouldPickGmail = Boolean(val && pendingGmailConnectAfterOAuth);
        const resumeMode = pendingSyncModeAfterOAuth;
        const resumeArgs = pendingSyncArgsAfterOAuth;
        const parentTarget = oauthParentDialog;
        pendingGmailConnectAfterOAuth = false;
        pendingSyncModeAfterOAuth = "";
        pendingSyncArgsAfterOAuth = null;

        if (typeof window.closeDialog === "function") window.closeDialog("webGoogleOAuthDialog", parentTarget);

        if (shouldPickGmail) {
          await window.AndroidNative.launchGmailSignIn();
          if (resumeMode === "bank" && resumeArgs && gmailToken) {
            if (typeof window.openDialog === "function") window.openDialog("emailSyncLoadingModal");
            await window.AndroidNative.triggerEmailSyncWithDatesAndBanks(
              resumeArgs.fromDateStr, resumeArgs.toDateStr, resumeArgs.customBanksJson
            );
          } else if (resumeMode === "card" && resumeArgs && gmailToken) {
            if (typeof window.openDialog === "function") window.openDialog("emailSyncLoadingModal");
            await window.AndroidNative.triggerCardStatementSync(resumeArgs.customCardsJson);
          }
        }
      };
    }
    if (oauthClearBtn) {
      oauthClearBtn.onclick = () => {
        localStorage.removeItem(CLIENT_ID_KEY);
        clearGmailToken();
        if (oauthInput) oauthInput.value = "";
        updateOAuthSubtitle();
        pendingGmailConnectAfterOAuth = false;
        pendingSyncModeAfterOAuth = "";
        if (typeof window.closeDialog === "function") window.closeDialog("webGoogleOAuthDialog", oauthParentDialog);
      };
    }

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
        try { stateObj = JSON.parse(localStorage.getItem(DATA_KEY) || "{}"); } catch (_) {}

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
      const keyInput = document.getElementById("webD1SyncKeyInput");
      if (keyInput) keyInput.value = getOrCreateD1SyncKey();
      updateD1StatusUI();
      if (typeof window.openDialog === "function") window.openDialog("webD1SyncDialog");
      refreshD1BackupsListUI();
    }

    const d1SyncNowBtn = document.getElementById("d1SyncNowBtn");
    const d1SnapshotBackupBtn = document.getElementById("d1SnapshotBackupBtn");
    const d1RestoreBtn = document.getElementById("d1RestoreBtn");
    const d1SyncKeyBtn = document.getElementById("d1SyncKeyBtn");
    const copyWebD1SyncKeyBtn = document.getElementById("copyWebD1SyncKeyBtn");
    const genWebD1SyncKeyBtn = document.getElementById("genWebD1SyncKeyBtn");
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

    if (copyWebD1SyncKeyBtn) {
      copyWebD1SyncKeyBtn.onclick = async () => {
        const val = document.getElementById("webD1SyncKeyInput")?.value || getOrCreateD1SyncKey();
        try {
          await navigator.clipboard.writeText(val);
          copyWebD1SyncKeyBtn.textContent = "Copied!";
          setTimeout(() => { copyWebD1SyncKeyBtn.textContent = "Copy"; }, 1600);
        } catch (_) {}
      };
    }

    if (genWebD1SyncKeyBtn) {
      genWebD1SyncKeyBtn.onclick = () => {
        const key = generateD1SyncKey();
        localStorage.setItem(D1_SYNC_KEY, key);
        const keyInput = document.getElementById("webD1SyncKeyInput");
        if (keyInput) keyInput.value = key;
        refreshD1BackupsListUI();
      };
    }

    if (savePullWebD1SyncKeyBtn) {
      savePullWebD1SyncKeyBtn.onclick = async () => {
        try {
          const val = document.getElementById("webD1SyncKeyInput")?.value || "";
          setD1SyncKey(val);
          if (!d1Available && !(await checkD1Health())) {
            showD1Notice("Sync Key Saved Locally", "Deploy to Cloudflare Workers + D1 to pull cloud data.", true);
            return;
          }
          const res = await d1PullLedger();
          await refreshD1BackupsListUI();
          if (res.restored) {
            if (typeof window.closeDialog === "function") window.closeDialog("webD1SyncDialog", "backupRestoreDialog");
            showD1Notice("Synced from D1!", "Ledger loaded from Cloudflare D1 for this Sync Key.", true);
          } else {
            showD1Notice("No D1 Data Found", "No ledger is saved under this Sync Key yet. Click 'Push & Snapshot' to upload.");
          }
        } catch (err) {
          showD1Notice("Sync Error", err.message);
        }
      };
    }

    if (pushWebD1NowBtn) {
      pushWebD1NowBtn.onclick = async () => {
        try {
          const val = document.getElementById("webD1SyncKeyInput")?.value || "";
          setD1SyncKey(val);
          if (!d1Available && !(await checkD1Health())) {
            showD1Notice("Local Mode Active", "Deploy to Cloudflare Workers + D1 to push data to D1.");
            return;
          }
          await d1PushLedger();
          await d1CreateSnapshot(`Manual sync ${new Date().toLocaleDateString()}`);
          await refreshD1BackupsListUI();
          showD1Notice("Uploaded to D1!", "Local ledger and snapshot saved to Cloudflare D1.", true);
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

    // Detect Cloudflare Worker + D1 on startup; hydrate only if browser has no local records yet
    checkD1Health().then(async available => {
      if (!available) return;
      try {
        const localRaw = localStorage.getItem(DATA_KEY);
        let isEmpty = !localRaw;
        if (localRaw) {
          const parsed = JSON.parse(localRaw);
          isEmpty = !(parsed.debts?.length || parsed.assets?.length || parsed.cards?.length || parsed.bankTransactions?.length);
        }
        if (isEmpty) {
          await d1PullLedger();
        }
      } catch (_) {}
    });
  });
})();
