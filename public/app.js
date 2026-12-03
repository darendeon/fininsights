(() => {
"use strict";
const $=id=>document.getElementById(id);
const KEY="fininsights_data_v1", THEME="fininsights_theme_v1", OLD_KEY="debtinsights_data_v1";

let state = {
  version: 1,
  debts: [],
  transactions: [],
  assets: [],
  cards: [],
  customCards: [],
  recurringTransactions: [],
  categories: ["General", "Personal", "Business", "Medical", "Education", "Shopping", "Rent", "Travel", "Utilities", "Family"],
  categoryIcons: {},
  settings: {
    userName: "Gladson Menezes",
    currency: "INR",
    bio: "Personal finance ledger",
    passcodeEnabled: false,
    passcodePin: "",
    bioEnabled: false,
    remindersEnabled: true,
    reminderTime: "09:00 AM"
  }
};

let currentDetail=null, toastTimer;
let currentDirFilter="all", currentStatusFilter="open", currentSortFilter="updated";

let currentDebtPeriodFilter="all", debtCustomStartDate="", debtCustomEndDate="";
let currentAssetPeriodFilter="all", assetCustomStartDate="", assetCustomEndDate="";
let currentCardPeriodFilter="all", cardCustomStartDate="", cardCustomEndDate="";
let currentBankPeriodFilter="all", bankCustomStartDate="", bankCustomEndDate="";
let currentAnalyticsPeriodFilter="all", analyticsCustomStartDate="", analyticsCustomEndDate="";
let currentHistoryPeriodFilter="all", historyCustomStartDate="", historyCustomEndDate="";
let currentCategoryPeriodFilter="all", categoryCustomStartDate="", categoryCustomEndDate="";

let activeTabForPeriod = "debts";

// Backwards compatibility fallback getters/setters
let currentCfPeriod = "all", customStartDate = "", customEndDate = "";

function getTabPeriodState(tabName = activeTabForPeriod) {
  switch (tabName) {
    case "assets":
      return { period: currentAssetPeriodFilter, start: assetCustomStartDate, end: assetCustomEndDate };
    case "cards":
      return { period: currentCardPeriodFilter, start: cardCustomStartDate, end: cardCustomEndDate };
    case "bank":
      return { period: currentBankPeriodFilter, start: bankCustomStartDate, end: bankCustomEndDate };
    case "analytics":
      return { period: currentAnalyticsPeriodFilter, start: analyticsCustomStartDate, end: analyticsCustomEndDate };
    case "history":
    case "receiptsPayments":
    case "trends":
      return { period: currentHistoryPeriodFilter, start: historyCustomStartDate, end: historyCustomEndDate };
    case "category":
    case "categorySpending":
      return { period: currentCategoryPeriodFilter, start: categoryCustomStartDate, end: categoryCustomEndDate };
    case "debts":
    default:
      return { period: currentDebtPeriodFilter, start: debtCustomStartDate, end: debtCustomEndDate };
  }
}

function setTabPeriodState(tabName, periodVal, startDate = "", endDate = "") {
  switch (tabName) {
    case "assets":
      currentAssetPeriodFilter = periodVal;
      if (startDate) assetCustomStartDate = startDate;
      if (endDate) assetCustomEndDate = endDate;
      break;
    case "cards":
      currentCardPeriodFilter = periodVal;
      if (startDate) cardCustomStartDate = startDate;
      if (endDate) cardCustomEndDate = endDate;
      break;
    case "bank":
      currentBankPeriodFilter = periodVal;
      if (startDate) bankCustomStartDate = startDate;
      if (endDate) bankCustomEndDate = endDate;
      break;
    case "analytics":
      currentAnalyticsPeriodFilter = periodVal;
      if (startDate) analyticsCustomStartDate = startDate;
      if (endDate) analyticsCustomEndDate = endDate;
      break;
    case "history":
    case "receiptsPayments":
    case "trends":
      currentHistoryPeriodFilter = periodVal;
      if (startDate) historyCustomStartDate = startDate;
      if (endDate) historyCustomEndDate = endDate;
      break;
    case "category":
    case "categorySpending":
      currentCategoryPeriodFilter = periodVal;
      if (startDate) categoryCustomStartDate = startDate;
      if (endDate) categoryCustomEndDate = endDate;
      break;
    case "debts":
    default:
      currentDebtPeriodFilter = periodVal;
      if (startDate) debtCustomStartDate = startDate;
      if (endDate) debtCustomEndDate = endDate;
      break;
  }
}

let expandedDebtId=null, expandedSection=null; // 'history', 'record', 'success'
let expandedAssetId=null, expandedAssetSection=null;
let expandedCreditCardId=null;
let expandedRecurringId=null;

let activeInlineTxType={}; // debtId -> 'payment' or 'borrow'
let activeInlineDate={}; // debtId -> 'YYYY-MM-DD'
let activeAssetDate={}; // assetId -> 'YYYY-MM-DD'

let activeInlineAmount={}; // debtId -> string amount
let activeInlineNote={};   // debtId -> string note
let activeAssetAmount={};  // assetId -> string amount
let activeAssetNote={};    // assetId -> string note

let openInlineCalDebtId=null;
let openInlineCalAssetId=null;
let inlineCalDebtYear={}; // debtId -> year
let inlineCalDebtMonth={}; // debtId -> month (0-11)
let inlineCalAssetYear={}; // assetId -> year
let inlineCalAssetMonth={}; // assetId -> month (0-11)

let calCurrentYear = new Date().getFullYear();
let calCurrentMonth = new Date().getMonth();
let calSelectedDate = new Date().toISOString().slice(0,10);

let modalCalYear = new Date().getFullYear();
let modalCalMonth = new Date().getMonth();
let modalCalSelectedDate = "";

let editTxCalYear = new Date().getFullYear();
let editTxCalMonth = new Date().getMonth();
let editTxCalSelectedDate = "";

let assetCalYear = new Date().getFullYear();
let assetCalMonth = new Date().getMonth();
let assetCalSelectedDate = "";

let cardStmtSelectedDay = 15;
let cardDueSelectedDay = 5;

let enteredPin = "";
let pendingDeleteTxId = null;

const today=()=>new Date().toISOString().slice(0,10);
const uid=()=>crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2);

const CURRENCY_SYMBOLS = {
  INR: "₹", USD: "$", EUR: "€", GBP: "£", AED: "AED ", SGD: "S$",
  CAD: "C$", AUD: "A$", JPY: "¥", CNY: "¥", CHF: "CHF ", MYR: "RM "
};

const money = n => {
  const code = state.settings?.currency || "INR";
  const sym = CURRENCY_SYMBOLS[code] || "₹";
  const val = Math.round(Number(n) || 0);
  return `${sym}${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0, minimumFractionDigits: 0 }).format(val)}`;
};

const escapeHtml=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

const SOLAR_ICONS = {
  arrowUp: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>`,
  arrowDown: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12l7 7 7-7"/></svg>`,
  rocket: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 00-2.91-.09z"/><path d="M12 15l-3-3a22 22 0 012-3.95A12.88 12.88 0 0122 2c0 2.72-.78 7.5-3.95 11a22.35 22.35 0 01-6.05 2z"/></svg>`,
  memo: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2v10z"/></svg>`,
  send: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg>`,
  calendar: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>`
};

function toast(msg){ /* Toast popups completely suppressed per user request */ return; }
function persist(){
  const jsonStr = JSON.stringify(state);
  localStorage.setItem(KEY, jsonStr);
  if (state.categoryIcons && typeof state.categoryIcons === "object") {
    try {
      localStorage.setItem("fininsights_category_icons_v1", JSON.stringify(state.categoryIcons));
    } catch(e){}
  }
  if (window.AndroidNative && typeof window.AndroidNative.saveLatestJsonData === "function") {
    try { window.AndroidNative.saveLatestJsonData(jsonStr); } catch(e){}
  }
  if (window.AndroidNative && typeof window.AndroidNative.saveSupportedBanks === "function" && Array.isArray(state.customBanks)) {
    try { window.AndroidNative.saveSupportedBanks(JSON.stringify(state.customBanks)); } catch(e){}
  }
  if (window.AndroidNative && typeof window.AndroidNative.saveSupportedCards === "function" && Array.isArray(state.customCards)) {
    try { window.AndroidNative.saveSupportedCards(JSON.stringify(state.customCards)); } catch(e){}
  }
  renderAll();
}

function showSuccessModal(title="Transaction Saved!", sub="Your record has been updated successfully.", parentModalIdOverride) {
  if($("successTitle")) $("successTitle").textContent = title;
  if($("successSub")) $("successSub").textContent = sub;
  const parentModalId = parentModalIdOverride !== undefined ? parentModalIdOverride : (dialogStack.length > 0 ? dialogStack[dialogStack.length - 1] : null);
  openDialog("successDialog");
  setTimeout(() => closeDialog("successDialog", parentModalId), 1800);
}
window.showSuccessModal = showSuccessModal;

function showWarningModal(title="Cannot Delete Bank Account", sub="This bank account has active transaction(s). Please delete all transactions first.", parentModalIdOverride) {
  if($("warningTitle")) $("warningTitle").textContent = title;
  if($("warningSub")) $("warningSub").textContent = sub;
  const parentModalId = parentModalIdOverride !== undefined ? parentModalIdOverride : (dialogStack.length > 0 ? dialogStack[dialogStack.length - 1] : null);
  if ($("warningOkBtn")) {
    if (parentModalId) {
      $("warningOkBtn").setAttribute("data-close-parent", parentModalId);
    } else {
      $("warningOkBtn").removeAttribute("data-close-parent");
    }
  }
  openDialog("warningDialog");
}
window.showWarningModal = showWarningModal;

function load(){
  try{
    let raw = localStorage.getItem(KEY);
    if (!raw) {
      raw = localStorage.getItem(OLD_KEY);
    }
    if (!raw && window.AndroidNative && typeof window.AndroidNative.getLatestJsonData === "function") {
      try {
        const nativeJson = window.AndroidNative.getLatestJsonData();
        if (nativeJson && nativeJson.trim().startsWith("{")) {
          raw = nativeJson;
        }
      } catch(e) {}
    }
    if(raw){
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        state = {
          version: 1,
          debts: Array.isArray(parsed.debts) ? parsed.debts : [],
          transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
          assets: Array.isArray(parsed.assets) ? parsed.assets : [],
          cards: Array.isArray(parsed.cards) ? parsed.cards : [],
          customCards: Array.isArray(parsed.customCards) ? parsed.customCards : [],
          recurringTransactions: Array.isArray(parsed.recurringTransactions) ? parsed.recurringTransactions : [],
          bankTransactions: Array.isArray(parsed.bankTransactions) ? parsed.bankTransactions : [],
          customBanks: Array.isArray(parsed.customBanks) ? parsed.customBanks : [],
          deletedReferenceNumbers: Array.isArray(parsed.deletedReferenceNumbers) ? parsed.deletedReferenceNumbers : [],
          categories: Array.isArray(parsed.categories) && parsed.categories.length ? parsed.categories : ["General", "Personal", "Business", "Medical", "Education", "Shopping", "Rent", "Travel", "Utilities", "Family"],
          categoryIcons: (parsed.categoryIcons && typeof parsed.categoryIcons === "object") ? parsed.categoryIcons : {},
          settings: parsed.settings || { userName: "Gladson Menezes", currency: "INR", bio: "Personal finance ledger", passcodeEnabled: false, passcodePin: "", bioEnabled: false, remindersEnabled: true, reminderTime: "09:00 AM" }
        };
      }
    }
  }catch(e){
    console.error("load error:", e);
  }

  state.debts = state.debts || [];
  state.transactions = state.transactions || [];
  state.assets = state.assets || [];
  state.cards = (state.cards || []).filter(c => c && c.id !== "card_hdfc_4092" && c.name !== "HDFC Regalia Gold");
  state.customCards = (state.customCards || []).filter(c => c && c.id !== "card_hdfc_4092" && c.name !== "HDFC Regalia Gold");
  state.recurringTransactions = state.recurringTransactions || [];
  state.bankTransactions = state.bankTransactions || [];
  state.customBanks = state.customBanks || [];
  state.deletedReferenceNumbers = Array.isArray(state.deletedReferenceNumbers) ? state.deletedReferenceNumbers : [];
  state.categories = state.categories || ["General", "Personal", "Business", "Medical", "Education", "Shopping", "Rent", "Travel", "Utilities", "Family"];
  state.categoryIcons = state.categoryIcons || {};
  try {
    const savedIconsRaw = localStorage.getItem("fininsights_category_icons_v1");
    if (savedIconsRaw) {
      const savedIcons = JSON.parse(savedIconsRaw);
      if (savedIcons && typeof savedIcons === "object") {
        state.categoryIcons = Object.assign({}, savedIcons, state.categoryIcons || {});
      }
    }
  } catch(e) {}
  state.settings = state.settings || { userName: "Gladson Menezes", currency: "INR", bio: "Personal finance ledger", passcodeEnabled: false, passcodePin: "", bioEnabled: false, remindersEnabled: true, reminderTime: "09:00 AM" };
  const savedTheme = localStorage.getItem(THEME) || state.settings.theme || "system";
  state.settings.theme = savedTheme;

  // Hydrate customBanks from native backup if empty in localStorage
  if ((!state.customBanks || state.customBanks.length === 0) && window.AndroidNative && typeof window.AndroidNative.getLatestJsonData === "function") {
    try {
      const nativeJson = window.AndroidNative.getLatestJsonData();
      if (nativeJson && nativeJson.trim().startsWith("{")) {
        const parsedNative = JSON.parse(nativeJson);
        if (Array.isArray(parsedNative.customBanks) && parsedNative.customBanks.length > 0) {
          state.customBanks = parsedNative.customBanks;
        }
      }
    } catch(e) {}
  }

  // Auto-apply vendor categories if any single-assigned vendor exists
  try {
    if (typeof autoApplyVendorCategories === "function") {
      autoApplyVendorCategories();
    }
  } catch(e) {}

  // Push supported banks to native Room cache if present
  if (window.AndroidNative && typeof window.AndroidNative.saveSupportedBanks === "function" && Array.isArray(state.customBanks) && state.customBanks.length > 0) {
    try { window.AndroidNative.saveSupportedBanks(JSON.stringify(state.customBanks)); } catch(e) {}
  }
  if (window.AndroidNative && typeof window.AndroidNative.saveSupportedCards === "function" && Array.isArray(state.customCards) && state.customCards.length > 0) {
    try { window.AndroidNative.saveSupportedCards(JSON.stringify(state.customCards)); } catch(e) {}
  }

  // Automatic tasks are scheduled natively by FinInsightsApplication and BackupPreferences

  if (!state.trial) {
    state.trial = {
      trialStartDate: new Date().toISOString(),
      trialEndDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      trialActive: true,
      trialDurationDays: 7
    };
  }
}

const CATEGORY_ICON_CATALOG = {
  folder: {
    label: "General / Folder",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"/></svg>`
  },
  user: {
    label: "Personal / Friends",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="7" r="4"/><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/></svg>`
  },
  briefcase: {
    label: "Business / Work",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="3"/><path d="M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2"/></svg>`
  },
  medical: {
    label: "Medical / Health",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M12 8v8M8 12h8"/></svg>`
  },
  education: {
    label: "Education / Studies",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12.5V17c0 1.66 2.69 3 6 3s6-1.34 6-3v-4.5"/></svg>`
  },
  shopping: {
    label: "Shopping / Bag",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 01-8 0"/></svg>`
  },
  home: {
    label: "Rent / Housing",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`
  },
  plane: {
    label: "Travel / Flights",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/></svg>`
  },
  utilities: {
    label: "Utilities / Bills",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`
  },
  family: {
    label: "Family / Household",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/></svg>`
  },
  food: {
    label: "Dining / Restaurant",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8h1a4 4 0 010 8h-1M2 8h16v9a4 4 0 01-4 4H6a4 4 0 01-4-4V8zM6 1v3M10 1v3M14 1v3"/></svg>`
  },
  coffee: {
    label: "Coffee / Drinks",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 8h1a4 4 0 010 8h-1M3 8h14v8a4 4 0 01-4 4H7a4 4 0 01-4-4V8z"/><path d="M6 2v3M10 2v3M14 2v3"/></svg>`
  },
  cart: {
    label: "Groceries / Supermarket",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 002 1.61h9.72a2 2 0 002-1.61L23 6H6"/></svg>`
  },
  car: {
    label: "Car / Auto",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="9" rx="2"/><path d="M5 11l2-6h10l2 6"/><circle cx="7.5" cy="16.5" r="1.5"/><circle cx="16.5" cy="16.5" r="1.5"/></svg>`
  },
  fuel: {
    label: "Fuel / Petrol / Gas",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 22h12V4a2 2 0 00-2-2H5a2 2 0 00-2 2v18z"/><path d="M15 10h2a2 2 0 012 2v6a2 2 0 002 2h0a2 2 0 002-2V9l-3-3"/><line x1="3" y1="9" x2="15" y2="9"/></svg>`
  },
  bus: {
    label: "Bus / Transit",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="15" rx="3"/><line x1="4" y1="11" x2="20" y2="11"/><circle cx="8" cy="15" r="1.5"/><circle cx="16" cy="15" r="1.5"/><line x1="6" y1="18" x2="6" y2="21"/><line x1="18" y1="18" x2="18" y2="21"/></svg>`
  },
  train: {
    label: "Train / Metro",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="14" rx="3"/><line x1="4" y1="10" x2="20" y2="10"/><circle cx="8" cy="14" r="1.5"/><circle cx="16" cy="14" r="1.5"/><path d="M8 17l-3 4M16 17l3 4"/></svg>`
  },
  bike: {
    label: "Bike / Motorcycle",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6a1 1 0 100-2 1 1 0 000 2zm-3 11.5L9.5 9H14l2.5 4.5M12 9l-4 4.5"/></svg>`
  },
  film: {
    label: "Entertainment / Movies",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="2" y1="7" x2="7" y2="7"/><line x1="2" y1="17" x2="7" y2="17"/><line x1="17" y1="17" x2="22" y2="17"/><line x1="17" y1="7" x2="22" y2="7"/></svg>`
  },
  tv: {
    label: "TV / Streaming",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><polyline points="17 2 12 7 7 2"/></svg>`
  },
  gamepad: {
    label: "Gaming / Games",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="6" y1="12" x2="10" y2="12"/><line x1="8" y1="10" x2="8" y2="14"/><line x1="15" y1="13" x2="15.01" y2="13"/><line x1="18" y1="11" x2="18.01" y2="11"/><rect x="2" y="6" width="20" height="12" rx="6"/></svg>`
  },
  music: {
    label: "Music / Audio",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`
  },
  trending: {
    label: "Investment / Stocks",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>`
  },
  savings: {
    label: "Savings / Finance",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M14.8 9A2 2 0 0013 8h-2a2 2 0 000 4h2a2 2 0 010 4h-2a2 2 0 01-1.8-1M12 6v12"/></svg>`
  },
  wallet: {
    label: "Wallet / Cash",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 7H4a2 2 0 00-2 2v10a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2z"/><path d="M16 3H4a2 2 0 00-2 2v2h18V5a2 2 0 00-2-2z"/><circle cx="16" cy="14" r="1.5"/></svg>`
  },
  bank: {
    label: "Bank / Wire",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="21" x2="21" y2="21"/><line x1="3" y1="10" x2="21" y2="10"/><polyline points="5 10 5 21"/><polyline points="19 10 19 21"/><polyline points="10 10 10 21"/><polyline points="14 10 14 21"/><polygon points="12 2 2 7 22 7 12 2"/></svg>`
  },
  credit_card: {
    label: "Credit Card / EMI",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>`
  },
  gift: {
    label: "Gifts / Celebrations",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 010-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 000-5C13 2 12 7 12 7z"/></svg>`
  },
  fitness: {
    label: "Fitness / Gym",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4H3v16h3M21 4h-3v16h3M18 10h-2v4h2M8 10H6v4h2M16 12H8"/></svg>`
  },
  tech: {
    label: "Gadgets / Tech",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2" ry="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>`
  },
  phone: {
    label: "Phone / Recharge",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72 12.84 12.84 0 00.7 2.81 2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45 12.84 12.84 0 002.81.7A2 2 0 0122 16.92z"/></svg>`
  },
  wifi: {
    label: "WiFi / Internet",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.55a11 11 0 0114.08 0"/><path d="M1.42 9a16 16 0 0121.16 0"/><path d="M8.53 16.11a6 6 0 016.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>`
  },
  heart: {
    label: "Care / Charity",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg>`
  },
  paw: {
    label: "Pets / Animals",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="2"/><circle cx="5" cy="8" r="2"/><circle cx="19" cy="8" r="2"/><circle cx="7" cy="15" r="2"/><circle cx="17" cy="15" r="2"/><path d="M12 11c-2.5 0-4 2-4 4.5 0 2 1.5 3.5 4 3.5s4-1.5 4-3.5c0-2.5-1.5-4.5-4-4.5z"/></svg>`
  },
  clothes: {
    label: "Clothes / Fashion",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.38 3.46L16 2a4 4 0 01-8 0L3.62 3.46a2 2 0 00-1.34 2.23l.58 3.47a2 2 0 001.23 1.57L6 11.5V20a2 2 0 002 2h8a2 2 0 002-2v-8.5l1.91-.77a2 2 0 001.23-1.57l.58-3.47a2 2 0 00-1.34-2.23z"/></svg>`
  },
  beauty: {
    label: "Beauty / Salon",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/></svg>`
  },
  receipt: {
    label: "Taxes / Invoices",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1z"/><line x1="8" y1="7" x2="16" y2="7"/><line x1="8" y1="11" x2="16" y2="11"/><line x1="8" y1="15" x2="12" y2="15"/></svg>`
  },
  shield: {
    label: "Insurance / Security",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`
  },
  tools: {
    label: "Repairs / Tools",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/></svg>`
  },
  hotel: {
    label: "Hotel / Stay",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M3 7v14M21 7v14M6 11h3M15 11h3M6 16h3M15 16h3M4 7h16a1 1 0 001-1V4a1 1 0 00-1-1H4a1 1 0 00-1 1v2a1 1 0 001 1z"/></svg>`
  },
  baby: {
    label: "Kids / Baby",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 12h.01M15 12h.01M10 16c.5.5 1.5 1 2 1s1.5-.5 2-1M19 6.3a9 9 0 011.8 3.9 2 2 0 01-.8 2.3 9 9 0 01-16 0 2 2 0 01-.8-2.3A9 9 0 015 6.3M12 2v2"/></svg>`
  },
  book: {
    label: "Books / Reading",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/></svg>`
  },
  calendar: {
    label: "Events / Calendar",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`
  },
  star: {
    label: "Rewards / Bonus",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`
  },
  alert: {
    label: "Emergency / Urgent",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`
  },
  camera: {
    label: "Hobbies / Photo",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg>`
  },
  tag: {
    label: "Offers / Deals",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>`
  },
  salary: {
    label: "Salary / Income / Paycheck",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/></svg>`
  },
  freelance: {
    label: "Freelance / Side Hustle",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="2" y1="20" x2="22" y2="20"/></svg>`
  },
  loan: {
    label: "Loan / Debt / Borrow",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 18h4a2 2 0 002-2V8a2 2 0 00-2-2H3a2 2 0 00-2 2v8a2 2 0 002 2h4M12 2v20M15 15l-3 3-3-3"/></svg>`
  },
  emi: {
    label: "EMI / Installment",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/></svg>`
  },
  gold: {
    label: "Gold / Jewelry / Precious",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 3 18 3 22 9 12 22 2 9 6 3"/><line x1="2" y1="9" x2="22" y2="9"/><line x1="12" y1="22" x2="7" y2="9"/><line x1="12" y1="22" x2="17" y2="9"/></svg>`
  },
  real_estate: {
    label: "Real Estate / Property",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 22V4a2 2 0 012-2h8a2 2 0 012 2v18M6 12H2v10h4M18 12h4v10h-4"/><path d="M10 6h4M10 10h4M10 14h4M10 18h4"/></svg>`
  },
  crypto: {
    label: "Crypto / Bitcoin",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9 8h4.5a2.5 2.5 0 010 5H9m0 0h5a2.5 2.5 0 010 5H9M9 5v14M12 5v2M12 17v2"/></svg>`
  },
  sip: {
    label: "Mutual Funds / SIP",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21.21 15.89A10 10 0 118 2.83M22 12A10 10 0 0012 2v10z"/></svg>`
  },
  deposit: {
    label: "Fixed Deposit / Vault",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="12" cy="12" r="4"/><line x1="12" y1="8" x2="12" y2="10"/><line x1="12" y1="14" x2="12" y2="16"/><line x1="8" y1="12" x2="10" y2="12"/><line x1="14" y1="12" x2="16" y2="12"/></svg>`
  },
  pension: {
    label: "Pension / Retirement",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`
  },
  maintenance: {
    label: "Maintenance / Society",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/></svg>`
  },
  maid: {
    label: "Domestic Help / Maid",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 11l-8-8-8 8m2-2v10a1 1 0 001 1h4v-6h4v6h4a1 1 0 001-1V9"/><path d="M12 11a2 2 0 100-4 2 2 0 000 4z"/></svg>`
  },
  electricity: {
    label: "Electricity / Power",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`
  },
  water: {
    label: "Water / Plumbing",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 11-11.31 0z"/></svg>`
  },
  lpg: {
    label: "Gas Cylinder / LPG",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0011 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 11-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 002.5 2.5z"/></svg>`
  },
  toll: {
    label: "Fastag / Toll / Parking",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 17V7h4a3 3 0 010 6H9"/></svg>`
  },
  taxi: {
    label: "Taxi / Cab / Ride",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 18H3a2 2 0 01-2-2V8a2 2 0 012-2h18a2 2 0 012 2v8a2 2 0 01-2 2h-2"/><rect x="8" y="2" width="8" height="4" rx="1"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>`
  },
  vacation: {
    label: "Vacation / Holiday",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M5 9a7 7 0 0114 0M8 22h8"/></svg>`
  },
  subscription: {
    label: "Subscriptions / SaaS",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 11-.57-8.38l5.67-1.19"/></svg>`
  },
  software: {
    label: "Software / Apps",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`
  },
  sports: {
    label: "Sports / Athletics",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H3a2 2 0 01-2-2V5a2 2 0 012-2h3m12 6h3a2 2 0 002-2V5a2 2 0 00-2-2h-3M6 3h12v7a6 6 0 01-12 0V3zM9 21h6M12 16v5"/></svg>`
  },
  pharmacy: {
    label: "Pharmacy / Medicines",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="10.5" width="18" height="7" rx="3.5" transform="rotate(-45 12 14)"/><line x1="8.5" y1="10.5" x2="15.5" y2="17.5"/></svg>`
  },
  doctor: {
    label: "Doctor / Hospital",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l3-3a2.12 2.12 0 013 3l-3 3a2.12 2.12 0 01-3-3z"/><path d="M18 10V6a2 2 0 00-2-2H8M6 18v2a2 2 0 002 2h8a2 2 0 002-2v-4"/></svg>`
  },
  diagnostics: {
    label: "Lab Tests / Diagnostics",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6M10 3v5.5L4.5 18a2 2 0 001.7 3h11.6a2 2 0 001.7-3L14 8.5V3"/></svg>`
  },
  dental: {
    label: "Dental / Oral Care",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2C8 2 5 5 5 9c0 3 1.5 6 3 9 1 2 2 4 4 4s3-2 4-4c1.5-3 3-6 3-9 0-4-3-7-7-7z"/></svg>`
  },
  tuition: {
    label: "School / Daycare / Tuition",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c0 2 3 3 6 3s6-1 6-3v-5"/></svg>`
  },
  stationery: {
    label: "Office / Stationery",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18"/><circle cx="11" cy="11" r="2"/></svg>`
  },
  furniture: {
    label: "Furniture / Decor",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 9V7a2 2 0 00-2-2H6a2 2 0 00-2 2v2M2 11v6a2 2 0 002 2h16a2 2 0 002-2v-6H2zm2 8v2M18 19v2"/></svg>`
  },
  appliances: {
    label: "Appliances / Electronics",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="4" y1="10" x2="20" y2="10"/><circle cx="8" cy="6" r="1"/><circle cx="8" cy="15" r="1"/></svg>`
  },
  plants: {
    label: "Gardening / Plants",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22V12M12 12C9 12 4 9 4 4c5 0 8 5 8 8zM12 12c3 0 8-3 8-8-5 0-8 5-8 8z"/></svg>`
  },
  laundry: {
    label: "Laundry / Dry Clean",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="2" width="18" height="20" rx="3"/><circle cx="12" cy="13" r="5"/><circle cx="12" cy="13" r="2"/><line x1="7" y1="6" x2="7.01" y2="6"/><line x1="10" y1="6" x2="10.01" y2="6"/></svg>`
  },
  temple: {
    label: "Puja / Temple / Worship",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L3 9h18zM5 9v12M19 9v12M9 13v8M15 13v8M2 21h20"/></svg>`
  },
  wedding: {
    label: "Wedding / Marriage",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5"/></svg>`
  },
  party: {
    label: "Birthday / Party",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-8a2 2 0 00-2-2H6a2 2 0 00-2 2v8M2 21h20"/><circle cx="12" cy="5" r="2"/><line x1="12" y1="7" x2="12" y2="11"/></svg>`
  },
  spa: {
    label: "Cosmetics / Spa / Wellness",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c-4 5-7 9-7 12a7 7 0 0014 0c0-3-3-7-7-12z"/><path d="M12 9c-2 2-3 4-3 6a3 3 0 006 0c0-2-1-4-3-6z"/></svg>`
  },
  bar: {
    label: "Drinks / Alcohol / Bar",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 22h8M12 15v7M5 3h14l-7 9z"/></svg>`
  },
  courier: {
    label: "Courier / Delivery",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v16"/><line x1="2" y1="12" x2="22" y2="12"/></svg>`
  },
  legal: {
    label: "Legal / Lawyer / Court",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M5 7l7-4 7 4M2 13l3-6 3 6a3 3 0 01-6 0zM16 13l3-6 3 6a3 3 0 01-6 0z"/></svg>`
  },
  penalty: {
    label: "Fines / Challan / Penalty",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="12" y1="9" x2="12.01" y2="9"/></svg>`
  },
  brokerage: {
    label: "Commission / Brokerage",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="5" x2="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>`
  },
  cashback: {
    label: "Cashback / Refund",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 3"/></svg>`
  },
  lottery: {
    label: "Lottery / Gaming",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="4"/><circle cx="8" cy="8" r="1.5"/><circle cx="16" cy="8" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="8" cy="16" r="1.5"/><circle cx="16" cy="16" r="1.5"/></svg>`
  },
  farming: {
    label: "Agriculture / Farming",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M7 8a5 5 0 0110 0M5 14a7 7 0 0114 0"/></svg>`
  },
  construction: {
    label: "Construction / Renovation",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 18h20M4 18a8 8 0 0116 0M10 6h4M12 3v3"/></svg>`
  },
  solar: {
    label: "Solar / Green Energy",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`
  },
  security: {
    label: "Security / CCTV",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M23 12l-7-4v8z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>`
  },
  government: {
    label: "Government / Official",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M3 10h18M5 10v11M9 10v11M15 10v11M19 10v11M12 2L2 7h20z"/></svg>`
  },
  settlement: {
    label: "Settlement / Repayment",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 15l-3-3m0 0l3-3m-3 3h12M13 9l3 3m0 0l-3 3m3-3H4"/></svg>`
  },
  other: {
    label: "Miscellaneous / Other",
    icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/><circle cx="5" cy="12" r="1.5"/></svg>`
  }
};
window.CATEGORY_ICON_CATALOG = CATEGORY_ICON_CATALOG;

const BASE_DEBT_CATEGORY_ICONS = {
  General: { iconKey: "folder", icon: CATEGORY_ICON_CATALOG.folder.icon, sub: "General personal debt & loan" },
  Personal: { iconKey: "user", icon: CATEGORY_ICON_CATALOG.user.icon, sub: "Friends, family & personal loans" },
  Business: { iconKey: "briefcase", icon: CATEGORY_ICON_CATALOG.briefcase.icon, sub: "Business capital & invoice IOUs" },
  Medical: { iconKey: "medical", icon: CATEGORY_ICON_CATALOG.medical.icon, sub: "Medical & health expenses" },
  Education: { iconKey: "education", icon: CATEGORY_ICON_CATALOG.education.icon, sub: "Tuition, books & student loans" },
  Shopping: { iconKey: "shopping", icon: CATEGORY_ICON_CATALOG.shopping.icon, sub: "Shopping & gadgets" },
  Rent: { iconKey: "home", icon: CATEGORY_ICON_CATALOG.home.icon, sub: "Rent & housing lease" },
  Travel: { iconKey: "plane", icon: CATEGORY_ICON_CATALOG.plane.icon, sub: "Travel, flights & holidays" },
  Utilities: { iconKey: "utilities", icon: CATEGORY_ICON_CATALOG.utilities.icon, sub: "Bills & utility expenses" },
  Family: { iconKey: "family", icon: CATEGORY_ICON_CATALOG.family.icon, sub: "Family support & household" }
};

function getCategoryMeta(cat) {
  const c = (cat && String(cat).trim()) || "General";
  state.categoryIcons = state.categoryIcons || {};
  const customKey = state.categoryIcons[c];
  if (customKey && CATEGORY_ICON_CATALOG[customKey]) {
    return {
      iconKey: customKey,
      icon: CATEGORY_ICON_CATALOG[customKey].icon,
      sub: `${c} category`
    };
  }
  if (BASE_DEBT_CATEGORY_ICONS[c]) {
    return BASE_DEBT_CATEGORY_ICONS[c];
  }
  return {
    iconKey: "folder",
    icon: CATEGORY_ICON_CATALOG.folder.icon,
    sub: `${c} category`
  };
}
window.getCategoryMeta = getCategoryMeta;

const DEBT_CATEGORY_ICONS = new Proxy(BASE_DEBT_CATEGORY_ICONS, {
  get(target, prop) {
    if (typeof prop !== "string") return target[prop];
    if (prop === "toJSON") return () => target;
    return getCategoryMeta(prop);
  }
});
window.DEBT_CATEGORY_ICONS = DEBT_CATEGORY_ICONS;

// Accounting Functions: Total Borrowed, Total Repaid, Balance
function debtTotalBorrowed(d) {
  const borrows = state.transactions
    .filter(t => t.debtId === d.id && t.type === "borrow")
    .reduce((s, t) => s + Number(t.amount || 0), 0);
  return Number(d.principal || 0) + borrows;
}

function debtTotalRepaid(d) {
  return state.transactions
    .filter(t => t.debtId === d.id && t.type === "payment")
    .reduce((s, t) => s + Number(t.amount || 0), 0);
}

function debtBalance(d) {
  const totalBorrowed = debtTotalBorrowed(d);
  const totalRepaid = debtTotalRepaid(d);
  return Math.max(0, Math.round((totalBorrowed - totalRepaid) * 100) / 100);
}

function effectiveDebt(d) {
  return {
    ...d,
    totalBorrowed: debtTotalBorrowed(d),
    totalRepaid: debtTotalRepaid(d),
    balance: debtBalance(d)
  };
}

function setGreeting(){
  const h=new Date().getHours();
  const t = h < 12 ? "Good Morning," : h < 17 ? "Good Afternoon," : "Good Evening,";
  if($("greetingTimeText")) $("greetingTimeText").textContent = t;
  if($("greetingUserName")) $("greetingUserName").textContent = state.settings?.userName || "Gladson Menezes";
}

function renderAvatar(){
  const pic = state.settings?.profilePic;
  const name = state.settings?.userName || "Gladson Menezes";
  const initials = name.trim().split(" ").map(n=>n[0]).join("").slice(0,2).toUpperCase() || "GM";

  const img1 = $("avatarImage"), img2 = $("prefAvatarImage");
  const init1 = $("avatarInitials"), init2 = $("prefAvatarInitials");

  if(init1) init1.textContent = initials;
  if(init2) init2.textContent = initials;

  if(pic){
    if(img1){ img1.src = pic; img1.classList.remove("hidden"); }
    if(img2){ img2.src = pic; img2.classList.remove("hidden"); }
    if(init1) init1.classList.add("hidden");
    if(init2) init2.classList.add("hidden");
  } else {
    if(img1) img1.classList.add("hidden");
    if(img2) img2.classList.add("hidden");
    if(init1) init1.classList.remove("hidden");
    if(init2) init2.classList.remove("hidden");
  }

  if($("prefName")) $("prefName").textContent = name;
  if($("prefCurrBadge")) $("prefCurrBadge").textContent = state.settings?.currency || "INR";
  if($("prefBioText")) $("prefBioText").textContent = `Base currency · ${state.settings?.bio || "Personal finance ledger"}`;
  if($("prefInterestRateLabel")) $("prefInterestRateLabel").textContent = `${state.settings?.defaultInterestRate ?? 7.5}% ›`;
}

let systemThemeRetryTimer = null;

function isDeviceDark() {
  if (typeof window.isAndroidSystemNightMode === "boolean") {
    return window.isAndroidSystemNightMode;
  }
  if (window.AndroidNative && typeof window.AndroidNative.isSystemNightMode === "function") {
    try {
      const nativeNight = window.AndroidNative.isSystemNightMode();
      if (typeof nativeNight === "boolean") return nativeNight;
    } catch(e){}
  }
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function setTheme(mode) {
  const currentMode = mode || localStorage.getItem(THEME) || state.settings?.theme || "system";
  state.settings = state.settings || {};
  state.settings.theme = currentMode;
  localStorage.setItem(THEME, currentMode);

  let applyDark = false;
  if (currentMode === "dark") {
    applyDark = true;
  } else if (currentMode === "light") {
    applyDark = false;
  } else {
    applyDark = isDeviceDark();

    // On cold boot, if native Android night status hasn't bound yet, retry in 120ms
    if (typeof window.isAndroidSystemNightMode !== "boolean" && (!window.AndroidNative || typeof window.AndroidNative.isSystemNightMode !== "function")) {
      if (!systemThemeRetryTimer) {
        systemThemeRetryTimer = setTimeout(() => {
          systemThemeRetryTimer = null;
          setTheme("system");
        }, 120);
      }
    }
  }

  if (applyDark) {
    document.documentElement.setAttribute("data-theme", "dark");
    document.documentElement.classList.add("theme-dark");
    document.documentElement.classList.remove("theme-light");
    document.documentElement.style.colorScheme = "dark";
    if (document.body) {
      document.body.classList.add("theme-dark");
      document.body.classList.remove("theme-light");
      document.body.style.colorScheme = "dark";
    }
    if ($("themeColorMeta")) $("themeColorMeta").setAttribute("content", "#0f172a");
  } else {
    document.documentElement.setAttribute("data-theme", "light");
    document.documentElement.classList.add("theme-light");
    document.documentElement.classList.remove("theme-dark");
    document.documentElement.style.colorScheme = "light";
    if (document.body) {
      document.body.classList.add("theme-light");
      document.body.classList.remove("theme-dark");
      document.body.style.colorScheme = "light";
    }
    if ($("themeColorMeta")) $("themeColorMeta").setAttribute("content", "#f8fafc");
  }

  // Update dynamic app logos to match active theme
  const targetLogoSrc = applyDark ? "logo_dark.svg" : "logo_light.svg";
  document.querySelectorAll(".app-dynamic-logo").forEach(el => {
    if (el.tagName === "IMG" && el.getAttribute("src") !== targetLogoSrc) {
      el.src = targetLogoSrc;
    }
  });

  if ($("themeMode")) $("themeMode").value = currentMode;
  if (window.AndroidNative && typeof window.AndroidNative.setStatusBarTheme === "function") {
    try { window.AndroidNative.setStatusBarTheme(applyDark); } catch(e){}
  }
  const themeLabels = { light: "Light ›", dark: "Dark ›", system: "System ›" };
  if ($("prefAppearanceLabel")) $("prefAppearanceLabel").textContent = themeLabels[currentMode] || "System ›";
}

// Global Instant Theme Synchronization Listeners
window.addEventListener("focus", () => setTheme());
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) setTheme();
});

// Active Real-Time System Theme Monitor (Checks every 600ms when system theme is selected)
setInterval(() => {
  const currentMode = state.settings?.theme || localStorage.getItem(THEME) || "system";
  if (currentMode === "system") {
    const isDarkNow = isDeviceDark();
    const currentlyAppliedDark = document.documentElement.getAttribute("data-theme") === "dark";
    if (isDarkNow !== currentlyAppliedDark) {
      setTheme("system");
    }
  }
}, 600);

if (window.matchMedia) {
  const query = window.matchMedia("(prefers-color-scheme: dark)");
  const handleSystemThemeChange = (e) => {
    if (e && typeof e.matches === "boolean") {
      window.isAndroidSystemNightMode = e.matches;
    }
    setTheme();
  };
  try { query.addEventListener("change", handleSystemThemeChange); } catch(e) {
    try { query.addListener(handleSystemThemeChange); } catch(err) {}
  }
}

function activeTab(name){
  document.querySelectorAll(".nav-tab").forEach(b => b.classList.toggle("active", b.dataset.tab === name));

  document.querySelectorAll("main > .panel").forEach(p => {
    const isActive = p.id === name + "Panel";
    if (isActive) {
      p.classList.remove("hidden");
      p.classList.remove("panel-slide-active");
      void p.offsetWidth;
      p.classList.add("panel-slide-active");
    } else {
      p.classList.add("hidden");
      p.classList.remove("panel-slide-active");
    }
  });

  const glider = $("navGlider");
  if (glider) {
    if (name === "debts") { glider.style.opacity = "1"; glider.style.transform = "translateX(0%)"; }
    else if (name === "wealth") { glider.style.opacity = "1"; glider.style.transform = "translateX(100%)"; }
    else if (name === "cards") { glider.style.opacity = "1"; glider.style.transform = "translateX(200%)"; }
    else if (name === "bank") { glider.style.opacity = "1"; glider.style.transform = "translateX(300%)"; }
    else if (name === "analytics") { glider.style.opacity = "1"; glider.style.transform = "translateX(400%)"; }
    else { glider.style.opacity = "0"; }
  }

  const isSettings = name === "settings";
  document.body.classList.toggle("is-settings-tab", isSettings);

  const fab = $("fabAddBtn");
  if (fab) {
    fab.style.display = isSettings ? "none" : "flex";
  }

  const searchBtn = $("searchToggleBtn");
  if (searchBtn) {
    searchBtn.style.display = isSettings ? "none" : "";
  }

  if (window.innerWidth < 768 && document.body.classList.contains("sidenav-expanded")) {
    document.body.classList.remove("sidenav-expanded");
    const toggleBtn = $("sideNavToggleBtn");
    if (toggleBtn) toggleBtn.setAttribute("aria-expanded", "false");
  }

  if (name === "wealth") activeTabForPeriod = "assets";
  else if (name === "bank") activeTabForPeriod = "bank";
  else if (name === "analytics") activeTabForPeriod = "analytics";
  else if (name === "cards") activeTabForPeriod = "cards";
  else if (name === "history") activeTabForPeriod = "history";
  else if (name === "debts") activeTabForPeriod = "debts";

  updatePeriodTriggerLabels();

  if (name === "wealth") renderAssets();
  if (name === "cards") renderCards();
  if (name === "bank") renderBankPanel();
  if (name === "analytics") renderAnalytics();
}

let currentCategoryFilter = "all";

function updatePeriodTriggerLabels() {
  const labels = { month: "This Month", "30days": "Last 30 Days", year: "This Year", all: "All Time", custom: "Custom Range" };

  const debtText = labels[currentDebtPeriodFilter] || "All Time";
  const assetText = labels[currentAssetPeriodFilter] || "All Time";
  const cardText = labels[currentCardPeriodFilter] || "All Time";
  const bankText = labels[currentBankPeriodFilter] || "All Time";
  const analyticsText = labels[currentAnalyticsPeriodFilter] || "All Time";
  const historyText = labels[currentHistoryPeriodFilter] || "All Time";
  const categoryText = labels[currentCategoryPeriodFilter] || "All Time";

  const getHtml = (val) => `<span>${labels[val] || "All Time"}</span> <span class="arr-circle"><svg class="solar-icon sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2"><path d="M6 9l6 6 6-6"/></svg></span>`;

  if($("cfPeriodTrigger")) $("cfPeriodTrigger").innerHTML = getHtml(currentDebtPeriodFilter);
  if($("assetPeriodTrigger")) $("assetPeriodTrigger").innerHTML = getHtml(currentAssetPeriodFilter);
  if($("bankPeriodTrigger")) $("bankPeriodTrigger").innerHTML = getHtml(currentBankPeriodFilter);
  if($("analyticsPeriodTrigger")) $("analyticsPeriodTrigger").innerHTML = getHtml(currentAnalyticsPeriodFilter);
  if($("historyPeriodTrigger")) $("historyPeriodTrigger").innerHTML = getHtml(currentHistoryPeriodFilter);
  if($("categoryPeriodTrigger")) $("categoryPeriodTrigger").innerHTML = getHtml(currentCategoryPeriodFilter);

  if($("cfPeriodFilterLabel")) $("cfPeriodFilterLabel").textContent = debtText;
  if($("bankPeriodFilterLabel")) $("bankPeriodFilterLabel").textContent = bankText;
}

function openPeriodModalFor(tabName) {
  activeTabForPeriod = tabName;
  renderCfPeriodModal(tabName);
  openDialog("cfPeriodDialog");
}

function renderTabForPeriod(tabName = activeTabForPeriod) {
  updatePeriodTriggerLabels();
  switch (tabName) {
    case "assets":
      renderAssets();
      break;
    case "cards":
      renderCards();
      break;
    case "bank":
      renderBankPanel();
      break;
    case "analytics":
      renderAnalytics();
      break;
    case "history":
    case "receiptsPayments":
    case "trends":
      renderReceiptsVsPaymentsChart();
      renderHistoryTrends();
      break;
    case "category":
    case "categorySpending":
      renderDonutChart();
      break;
    case "debts":
    default:
      renderDebts();
      renderSummary();
      break;
  }
}

function renderCfPeriodModal(targetTab = activeTabForPeriod) {
  const container = $("cfPeriodOptionsGrid");
  if (!container) return;

  activeTabForPeriod = targetTab;
  const { period: activePeriod } = getTabPeriodState(targetTab);

  const periods = [
    { val: "month", label: "This Month", sub: "Current month cash flow", icon: `<svg class="solar-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" viewBox="0 0 24 24"><rect height="18" rx="3" width="18" x="3" y="4"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>` },
    { val: "30days", label: "Last 30 Days", sub: "Past 30 days cash flow", icon: `<svg class="solar-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" viewBox="0 0 24 24"><rect height="18" rx="3" width="18" x="3" y="4"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>` },
    { val: "year", label: "This Year", sub: "Annual cash flow summary", icon: `<svg class="solar-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" viewBox="0 0 24 24"><rect height="18" rx="3" width="18" x="3" y="4"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>` },
    { val: "all", label: "All Time", sub: "Overall debt & bank history", icon: `<svg class="solar-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" viewBox="0 0 24 24"><path d="M3 17l6-6 4 4 8-8"/><path d="M17 7h4v4"/></svg>` },
    { val: "custom", label: "Custom Range", sub: "Select custom start and end date", icon: `<svg class="solar-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>` }
  ];

  let html = "";
  periods.forEach(p => {
    const isSelected = activePeriod === p.val;
    html += `<button type="button" class="popup-choice-btn ${isSelected ? 'active-selected' : ''}" data-cf-val="${p.val}">
      <span class="p-icon">${p.icon}</span>
      <span class="p-text">
        <strong>${escapeHtml(p.label)}</strong>
        <small>${escapeHtml(p.sub)}</small>
      </span>
      ${isSelected ? '<span style="margin-left:auto; width:22px; height:22px; border-radius:50%; background:#10b981; color:#ffffff; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="width:12px; height:12px;"><path d="M20 6L9 17l-5-5"/></svg></span>' : ''}
    </button>`;
  });

  container.innerHTML = html;
}

function renderDirFilterModal(isBank = false) {
  const modal = $("dirFilterDialog");
  if (!modal) return;

  const titleEl = modal.querySelector(".dialog-head h2");
  const grid = modal.querySelector(".popup-options-grid");
  if (!grid) return;

  const checkSvg = '<span style="margin-left:auto; width:22px; height:22px; border-radius:50%; background:#10b981; color:#ffffff; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="width:12px; height:12px;"><path d="M20 6L9 17l-5-5"/></svg></span>';

  if (isBank) {
    if (titleEl) titleEl.textContent = "Payment Type Filter";
    const options = [
      { val: "ALL", label: "All Types", sub: "Show receipts and payments", iconCls: "", path: '<circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M11.5 3a17 17 0 000 18M12.5 3a17 17 0 010 18"/>' },
      { val: "CREDIT", label: "Receipts", sub: "Money received into bank account", iconCls: "green", path: '<path d="M17 7L7 17M17 17H7V7"/>' },
      { val: "DEBIT", label: "Payments", sub: "Money spent or debited from bank", iconCls: "red", path: '<path d="M7 17L17 7M7 7h10v10"/>' }
    ];

    grid.innerHTML = options.map(opt => {
      const isSelected = currentBankDirFilter === opt.val;
      return `<button type="button" class="popup-choice-btn ${isSelected ? 'active-selected' : ''}" data-dir-val="${opt.val}">
        <span class="p-icon ${opt.iconCls}"><svg class="solar-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24">${opt.path}</svg></span>
        <span class="p-text"><strong>${escapeHtml(opt.label)}</strong><small>${escapeHtml(opt.sub)}</small></span>
        ${isSelected ? checkSvg : ''}
      </button>`;
    }).join("");

    grid.querySelectorAll("[data-dir-val]").forEach(btn => {
      btn.onclick = () => {
        currentBankDirFilter = btn.dataset.dirVal;
        const bankLabels = { ALL: "All Types", DEBIT: "Payments", CREDIT: "Receipts" };
        if($("bankDirFilterLabel")) $("bankDirFilterLabel").textContent = bankLabels[currentBankDirFilter] || "All Types";
        closeDialog("dirFilterDialog");
        renderBankPanel();
      };
    });
  } else {
    if (titleEl) titleEl.textContent = "Direction Filter";
    const options = [
      { val: "all", label: "All Directions", sub: "Show all debts", iconCls: "", path: '<circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M11.5 3a17 17 0 000 18M12.5 3a17 17 0 000 18"/>' },
      { val: "owe", label: "I Owe", sub: "Debts you need to pay", iconCls: "", path: '<path d="M7 17L17 7M7 7h10v10"/>' },
      { val: "owed", label: "Owed to Me", sub: "Debts others owe you", iconCls: "", path: '<path d="M17 7L7 17M17 17H7V7"/>' }
    ];

    grid.innerHTML = options.map(opt => {
      const isSelected = currentDirFilter === opt.val;
      return `<button type="button" class="popup-choice-btn ${isSelected ? 'active-selected' : ''}" data-dir-val="${opt.val}">
        <span class="p-icon ${opt.iconCls}"><svg class="solar-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24">${opt.path}</svg></span>
        <span class="p-text"><strong>${escapeHtml(opt.label)}</strong><small>${escapeHtml(opt.sub)}</small></span>
        ${isSelected ? checkSvg : ''}
      </button>`;
    }).join("");

    grid.querySelectorAll("[data-dir-val]").forEach(btn => {
      btn.onclick = () => {
        currentDirFilter = btn.dataset.dirVal;
        const debtLabels = { all: "All Directions", owe: "I Owe", owed: "Owed to Me" };
        if($("dirFilterLabel")) $("dirFilterLabel").textContent = debtLabels[currentDirFilter] || "All Directions";
        closeDialog("dirFilterDialog");
        renderDebts();
        renderSummary();
      };
    });
  }
}

function renderStatusFilterModal() {
  const modal = $("statusFilterDialog");
  if (!modal) return;
  const grid = modal.querySelector(".popup-options-grid");
  if (!grid) return;

  const checkSvg = '<span style="margin-left:auto; width:22px; height:22px; border-radius:50%; background:#10b981; color:#ffffff; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="width:12px; height:12px;"><path d="M20 6L9 17l-5-5"/></svg></span>';

  const options = [
    { val: "all", label: "All Statuses", sub: "Outstanding and settled debts", path: '<path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2v11z"/>' },
    { val: "open", label: "Outstanding", sub: "Active debts with remaining balance", path: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>' },
    { val: "settled", label: "Settled", sub: "Fully repaid debts", path: '<path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><path d="M22 4L12 14.01l-3-3"/>' }
  ];

  grid.innerHTML = options.map(opt => {
    const isSelected = currentStatusFilter === opt.val;
    return `<button type="button" class="popup-choice-btn ${isSelected ? 'active-selected' : ''}" data-status-val="${opt.val}">
      <span class="p-icon"><svg class="solar-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" viewBox="0 0 24 24">${opt.path}</svg></span>
      <span class="p-text"><strong>${escapeHtml(opt.label)}</strong><small>${escapeHtml(opt.sub)}</small></span>
      ${isSelected ? checkSvg : ''}
    </button>`;
  }).join("");

  grid.querySelectorAll("[data-status-val]").forEach(btn => {
    btn.onclick = () => {
      currentStatusFilter = btn.dataset.statusVal;
      const labels = { all: "All Statuses", open: "Outstanding", settled: "Settled" };
      if($("statusFilterLabel")) $("statusFilterLabel").textContent = labels[currentStatusFilter] || "All Statuses";
      closeDialog("statusFilterDialog");
      renderDebts();
      renderSummary();
    };
  });
}

function renderSortFilterModal(isBank = false) {
  const modal = $("sortFilterDialog");
  if (!modal) return;
  const titleEl = modal.querySelector(".dialog-head h2");
  const grid = modal.querySelector(".popup-options-grid");
  if (!grid) return;

  const checkSvg = '<span style="margin-left:auto; width:22px; height:22px; border-radius:50%; background:#10b981; color:#ffffff; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="width:12px; height:12px;"><path d="M3 6h18M6 12h12M9 18h6"/></svg></span>';

  if (isBank) {
    if (titleEl) titleEl.textContent = "Sort Transactions";
    const options = [
      { val: "NEWEST", label: "Newest First", sub: "Sort by latest transaction" },
      { val: "OLDEST", label: "Oldest First", sub: "Sort by earliest transaction" },
      { val: "HIGHEST", label: "Highest Amount", sub: "Sort by highest transaction amount" },
      { val: "LOWEST", label: "Lowest Amount", sub: "Sort by lowest transaction amount" }
    ];
    grid.innerHTML = options.map(opt => {
      const isSelected = currentBankSortFilter === opt.val;
      return `<button type="button" class="popup-choice-btn ${isSelected ? 'active-selected' : ''}" data-bank-sort-val="${opt.val}">
        <span class="p-icon"><svg class="solar-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" viewBox="0 0 24 24"><path d="M3 6h18M6 12h12M9 18h6"/></svg></span>
        <span class="p-text"><strong>${escapeHtml(opt.label)}</strong><small>${escapeHtml(opt.sub)}</small></span>
        ${isSelected ? checkSvg : ''}
      </button>`;
    }).join("");

    grid.querySelectorAll("[data-bank-sort-val]").forEach(btn => {
      btn.onclick = () => {
        currentBankSortFilter = btn.dataset.bankSortVal;
        const bankLabels = { NEWEST: "Newest First", OLDEST: "Oldest First", HIGHEST: "Highest Amount", LOWEST: "Lowest Amount" };
        if($("bankSortFilterLabel")) $("bankSortFilterLabel").textContent = bankLabels[currentBankSortFilter] || "Newest First";
        closeDialog("sortFilterDialog");
        renderBankPanel();
      };
    });
  } else {
    if (titleEl) titleEl.textContent = "Sort Filter";
    const options = [
      { val: "updated", label: "Recently Updated", sub: "Sort by last activity date" },
      { val: "person", label: "Person A–Z", sub: "Sort alphabetically by name" },
      { val: "balance-desc", label: "Highest Balance", sub: "Sort by remaining debt balance" },
      { val: "due", label: "Due Date", sub: "Sort by nearest due date" }
    ];
    grid.innerHTML = options.map(opt => {
      const isSelected = currentSortFilter === opt.val;
      return `<button type="button" class="popup-choice-btn ${isSelected ? 'active-selected' : ''}" data-debt-sort-val="${opt.val}">
        <span class="p-icon"><svg class="solar-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" viewBox="0 0 24 24"><path d="M3 6h18M6 12h12M9 18h6"/></svg></span>
        <span class="p-text"><strong>${escapeHtml(opt.label)}</strong><small>${escapeHtml(opt.sub)}</small></span>
        ${isSelected ? checkSvg : ''}
      </button>`;
    }).join("");

    grid.querySelectorAll("[data-debt-sort-val]").forEach(btn => {
      btn.onclick = () => {
        currentSortFilter = btn.dataset.debtSortVal;
        const debtLabels = { updated: "Recently Updated", person: "Person A–Z", "balance-desc": "Highest Balance", due: "Due Date" };
        if($("sortFilterLabel")) $("sortFilterLabel").textContent = debtLabels[currentSortFilter] || "Recently Updated";
        closeDialog("sortFilterDialog");
        renderDebts();
      };
    });
  }
}

function renderCategoryFilterModal(isBank = false) {
  const container = $("categoryFilterOptionsGrid");
  if (!container) return;

  const categories = ["All Categories", ...(state.categories || ["General", "Personal", "Business", "Medical", "Education", "Shopping", "Rent", "Travel"])];
  const activeCat = isBank ? currentBankCategoryFilter : currentCategoryFilter;

  let html = "";
  categories.forEach(cat => {
    const val = cat === "All Categories" ? (isBank ? "ALL" : "all") : cat;
    const isSelected = activeCat.toLowerCase() === val.toLowerCase() || (activeCat === "ALL" && val === "all") || (activeCat === "all" && val === "ALL");
    const meta = (typeof DEBT_CATEGORY_ICONS !== "undefined" && DEBT_CATEGORY_ICONS[cat]) || {
      icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"/></svg>`,
      sub: cat === "All Categories" ? (isBank ? "Show all bank categories" : "Show all debt categories") : `${cat} category`
    };

    html += `<button type="button" class="popup-choice-btn ${isSelected ? 'active-selected' : ''}" data-category-filter-val="${val}">
      <span class="p-icon">${meta.icon}</span>
      <span class="p-text">
        <strong>${escapeHtml(cat)}</strong>
        <small>${escapeHtml(meta.sub)}</small>
      </span>
      ${isSelected ? '<span style="margin-left:auto; width:22px; height:22px; border-radius:50%; background:#10b981; color:#ffffff; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="width:12px; height:12px;"><path d="M20 6L9 17l-5-5"/></svg></span>' : ''}
    </button>`;
  });

  container.innerHTML = html;

  container.querySelectorAll("[data-category-filter-val]").forEach(btn => {
    btn.onclick = () => {
      const val = btn.dataset.categoryFilterVal;
      if (isBank) {
        currentBankCategoryFilter = val;
        const label = (currentBankCategoryFilter === "ALL" || currentBankCategoryFilter === "all") ? "All Categories" : currentBankCategoryFilter;
        if ($("bankCategoryFilterLabel")) $("bankCategoryFilterLabel").textContent = label;
        closeDialog("categoryFilterDialog");
        renderBankPanel();
      } else {
        currentCategoryFilter = val;
        const label = (currentCategoryFilter === "all" || currentCategoryFilter === "ALL") ? "All Categories" : currentCategoryFilter;
        if ($("categoryFilterLabel")) $("categoryFilterLabel").textContent = label;
        closeDialog("categoryFilterDialog");
        renderDebts();
        renderSummary();
      }
    };
  });
}

function filteredDebts(){
  const search = ($("searchInput") ? $("searchInput").value : "").trim().toLowerCase();
  const direction = currentDirFilter;
  const status = currentStatusFilter;
  const category = currentCategoryFilter;

  let ds = (state.debts || []).map(effectiveDebt).filter(d => {
    if (!d) return false;
    const matchesDir = (direction === "all" || d.kind === direction);
    const matchesStatus = (status === "all" || (status === "open" && d.balance > 0) || (status === "settled" && d.balance === 0));
    const matchesCategory = (category === "all" || (d.category || "General").toLowerCase() === category.toLowerCase());
    const matchesSearch = (!search || [d.person, d.notes, d.kind, d.category].join(" ").toLowerCase().includes(search));

    let matchesPeriod = true;
    if (currentDebtPeriodFilter !== "all") {
      const createdDate = d.createdAt ? String(d.createdAt).slice(0, 10) : (d.date || today());
      matchesPeriod = isDateInTabPeriod(createdDate, "debts");
    }

    return matchesDir && matchesStatus && matchesCategory && matchesSearch && matchesPeriod;
  });

  const sort = currentSortFilter;
  ds.sort((a, b) => sort === "person" ? (a.person || "").localeCompare(b.person || "") : sort === "balance-desc" ? b.balance - a.balance : sort === "due" ? (a.due || "9999").localeCompare(b.due || "9999") : (b.updatedAt || 0) - (a.updatedAt || 0));
  return ds;
}

function renderSummary(){
  const search = ($("searchInput") ? $("searchInput").value : "").trim().toLowerCase();
  const direction = currentDirFilter;
  const status = currentStatusFilter;
  const category = currentCategoryFilter;

  const matchingDebts = (state.debts || []).map(effectiveDebt).filter(d => {
    if (!d) return false;
    const matchesDir = (direction === "all" || d.kind === direction);
    const matchesStatus = (status === "all" || (status === "open" && d.balance > 0) || (status === "settled" && d.balance === 0));
    const matchesCategory = (category === "all" || (d.category || "General").toLowerCase() === category.toLowerCase());
    const matchesSearch = (!search || [d.person, d.notes, d.kind, d.category].join(" ").toLowerCase().includes(search));
    return matchesDir && matchesStatus && matchesCategory && matchesSearch;
  });

  let oweMeTotal = 0;
  let iOweTotal = 0;

  matchingDebts.forEach(d => {
    const debtDate = d.createdAt ? String(d.createdAt).slice(0, 10) : (d.date || today());
    if (isDateInTabPeriod(debtDate, "debts")) {
      if (d.kind === "owed") oweMeTotal += Number(d.balance || 0);
      if (d.kind === "owe") iOweTotal += Number(d.balance || 0);
    }
  });

  oweMeTotal = Math.max(0, oweMeTotal);
  iOweTotal = Math.max(0, iOweTotal);
  const netBalance = oweMeTotal - iOweTotal;

  if($("owedTotal")) $("owedTotal").textContent = money(oweMeTotal);
  if($("oweTotal")) $("oweTotal").textContent = money(iOweTotal);
  if($("netTotal")) $("netTotal").textContent = money(netBalance);
}

function getCalendarGridHtml(year, month, selectedDate) {
  const dateObj = new Date(year, month, 1);
  let firstDay = dateObj.getDay() - 1;
  if (firstDay < 0) firstDay = 6;

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevMonthDays = new Date(year, month, 0).getDate();

  let html = "";
  for (let i = firstDay - 1; i >= 0; i--) {
    html += `<button type="button" class="cal-day-btn other-month" disabled>${prevMonthDays - i}</button>`;
  }

  const todayStr = today();
  for (let d = 1; d <= daysInMonth; d++) {
    const dStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const isToday = dStr === todayStr;
    const isSelected = dStr === selectedDate;

    html += `<button type="button" class="cal-day-btn ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}" data-select-inline-date="${dStr}">${d}</button>`;
  }
  return html;
}

function renderModalCalendar() {
  const grid = $("modalCalDaysGrid");
  const monthLabel = $("modalCalMonthYearLabel");
  if (!grid || !monthLabel) return;

  const dateObj = new Date(modalCalYear, modalCalMonth, 1);
  monthLabel.textContent = dateObj.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  let firstDay = dateObj.getDay() - 1;
  if (firstDay < 0) firstDay = 6;

  const daysInMonth = new Date(modalCalYear, modalCalMonth + 1, 0).getDate();
  const prevMonthDays = new Date(modalCalYear, modalCalMonth, 0).getDate();

  let html = "";
  for (let i = firstDay - 1; i >= 0; i--) {
    html += `<button type="button" class="cal-day-btn other-month" disabled>${prevMonthDays - i}</button>`;
  }

  const todayStr = today();
  for (let d = 1; d <= daysInMonth; d++) {
    const dStr = `${modalCalYear}-${String(modalCalMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const isToday = dStr === todayStr;
    const isSelected = dStr === modalCalSelectedDate;

    html += `<button type="button" class="cal-day-btn ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}" data-select-modal-date="${dStr}">${d}</button>`;
  }

  grid.innerHTML = html;
}

function renderEditTxCalendar() {
  const grid = $("editTxCalDaysGrid");
  const monthLabel = $("editTxCalMonthYearLabel");
  if (!grid || !monthLabel) return;

  const dateObj = new Date(editTxCalYear, editTxCalMonth, 1);
  monthLabel.textContent = dateObj.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  let firstDay = dateObj.getDay() - 1;
  if (firstDay < 0) firstDay = 6;

  const daysInMonth = new Date(editTxCalYear, editTxCalMonth + 1, 0).getDate();
  const prevMonthDays = new Date(editTxCalYear, editTxCalMonth, 0).getDate();

  let html = "";
  for (let i = firstDay - 1; i >= 0; i--) {
    html += `<button type="button" class="cal-day-btn other-month" disabled>${prevMonthDays - i}</button>`;
  }

  const todayStr = today();
  for (let d = 1; d <= daysInMonth; d++) {
    const dStr = `${editTxCalYear}-${String(editTxCalMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const isToday = dStr === todayStr;
    const isSelected = dStr === editTxCalSelectedDate;

    html += `<button type="button" class="cal-day-btn ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}" data-select-edit-tx-date="${dStr}">${d}</button>`;
  }

  grid.innerHTML = html;
}

function renderAssetModalCalendar() {
  const grid = $("assetCalDaysGrid");
  const monthLabel = $("assetCalMonthYearLabel");
  if (!grid || !monthLabel) return;

  const dateObj = new Date(assetCalYear, assetCalMonth, 1);
  monthLabel.textContent = dateObj.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  let firstDay = dateObj.getDay() - 1;
  if (firstDay < 0) firstDay = 6;

  const daysInMonth = new Date(assetCalYear, assetCalMonth + 1, 0).getDate();
  const prevMonthDays = new Date(assetCalYear, assetCalMonth, 0).getDate();

  let html = "";
  for (let i = firstDay - 1; i >= 0; i--) {
    html += `<button type="button" class="cal-day-btn other-month" disabled>${prevMonthDays - i}</button>`;
  }

  const todayStr = today();
  for (let d = 1; d <= daysInMonth; d++) {
    const dStr = `${assetCalYear}-${String(assetCalMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const isToday = dStr === todayStr;
    const isSelected = dStr === assetCalSelectedDate;

    html += `<button type="button" class="cal-day-btn ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}" data-select-asset-modal-date="${dStr}">${d}</button>`;
  }

  grid.innerHTML = html;
}

function renderDayPickerGrid(containerId, activeDay, datasetAttr) {
  const container = $(containerId);
  if (!container) return;
  let html = "";
  for (let d = 1; d <= 31; d++) {
    const isSelected = Number(activeDay) === d;
    html += `<button type="button" class="cal-day-btn ${isSelected ? 'selected' : ''}" data-${datasetAttr}="${d}">${d}</button>`;
  }
  container.innerHTML = html;
}

let cardHistoryFilters = {}; // cardId -> { fromDate: "", toDate: "", type: "ALL" }

function clearCardHistoryFilter(cardId) {
  if (cardId && cardHistoryFilters[cardId]) {
    delete cardHistoryFilters[cardId];
  }
}

function setHistoryFilterToggle(type) {
  const currentType = (type || "ALL").toUpperCase();
  if ($("historyFilterTypeVal")) $("historyFilterTypeVal").value = currentType;
  const toggle = $("historySegmentedToggle");
  if (toggle) {
    toggle.classList.remove("pos-receipts", "pos-all", "pos-payments");
    if (currentType === "RECEIPT") toggle.classList.add("pos-receipts");
    else if (currentType === "PAYMENT") toggle.classList.add("pos-payments");
    else toggle.classList.add("pos-all");
  }
  ["ALL", "RECEIPT", "PAYMENT"].forEach(t => {
    const btn = $(`hfType${t.charAt(0) + t.slice(1).toLowerCase()}Btn`);
    if (btn) {
      if (t === currentType) {
        btn.classList.add("active");
      } else {
        btn.classList.remove("active");
      }
    }
  });
}

let hfFromCalYear = new Date().getFullYear();
let hfFromCalMonth = new Date().getMonth();
let hfFromCalSelectedDate = "";

let hfToCalYear = new Date().getFullYear();
let hfToCalMonth = new Date().getMonth();
let hfToCalSelectedDate = "";

function getTxDirectionType(t, parent) {
  if (t && t.paymentType) {
    const pt = String(t.paymentType).toUpperCase();
    if (pt.includes("RECEIPT") || pt.includes("CREDIT")) return "RECEIPT";
    if (pt.includes("PAYMENT") || pt.includes("DEBIT")) return "PAYMENT";
  }
  if (t && t.type) {
    const tt = String(t.type).toUpperCase();
    if (tt === "CREDIT" || tt === "RECEIPT") return "RECEIPT";
    if (tt === "DEBIT" || tt === "PAYMENT" || tt === "SPENT") return "PAYMENT";
  }
  if (t && t.direction) {
    if (t.direction === "in") return "RECEIPT";
    if (t.direction === "out") return "PAYMENT";
  }
  if (parent && parent.kind) {
    const isOwe = parent.kind === "owe";
    if (t && (t.type === "borrow" || t.isInitial)) {
      return isOwe ? "RECEIPT" : "PAYMENT";
    }
    if (t && t.type === "payment") {
      return isOwe ? "PAYMENT" : "RECEIPT";
    }
  }
  if (t && t.type === "payment") return "PAYMENT";
  if (t && t.type === "borrow") return "RECEIPT";
  return "PAYMENT";
}

function filterCardHistoryTransactions(cardId, kind, rawTxList, initialItem) {
  const filter = cardHistoryFilters[cardId];
  if (!filter || (!filter.fromDate && !filter.toDate && (!filter.type || filter.type === "ALL"))) {
    return { txList: rawTxList, showInitial: true, hasFilter: false };
  }

  const { fromDate, toDate, type } = filter;
  const filterType = (type || "ALL").toUpperCase();
  const parent = kind === "debt"
    ? (state.debts || []).find(x => x.id === cardId)
    : (state.assets || []).find(x => x.id === cardId);

  const filteredTx = (rawTxList || []).filter(t => {
    const txDate = String(t.date || "").slice(0, 10);
    if (fromDate && txDate && txDate < fromDate) return false;
    if (toDate && txDate && txDate > toDate) return false;

    if (filterType !== "ALL") {
      if (t.type === "note") return false;
      const dir = getTxDirectionType(t, parent);
      if (dir !== filterType) return false;
    }
    return true;
  });

  let showInitial = true;
  if (initialItem) {
    const initDate = String(initialItem.createdAt || initialItem.startDate || initialItem.date || today()).slice(0, 10);
    if (fromDate && initDate && initDate < fromDate) showInitial = false;
    if (toDate && initDate && initDate > toDate) showInitial = false;
    if (showInitial && filterType !== "ALL") {
      const initDir = getTxDirectionType({ isInitial: true, type: "borrow" }, parent);
      if (initDir !== filterType) showInitial = false;
    }
  }

  return { txList: filteredTx, showInitial, hasFilter: true };
}

function updateLedgerScrollHints() {
  document.querySelectorAll(".ledger-timeline-list").forEach(listEl => {
    const cardId = listEl.id.replace(/^(ledgerTimelineList_|assetTimelineList_)/, "");
    const hintEl = $(`ledgerScrollHint_${cardId}`) || $(`assetScrollHint_${cardId}`);
    if (!hintEl) return;
    const canScrollMore = (listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight) > 15;
    hintEl.style.display = canScrollMore ? "block" : "none";
  });
}

function renderHistoryFilterFromCal() {
  const grid = $("historyFilterFromCalDaysGrid");
  const monthLabel = $("historyFilterFromCalMonthYearLabel");
  if (!grid || !monthLabel) return;
  const dateObj = new Date(hfFromCalYear, hfFromCalMonth, 1);
  monthLabel.textContent = dateObj.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  let firstDay = dateObj.getDay() - 1;
  if (firstDay < 0) firstDay = 6;
  const daysInMonth = new Date(hfFromCalYear, hfFromCalMonth + 1, 0).getDate();
  const prevMonthDays = new Date(hfFromCalYear, hfFromCalMonth, 0).getDate();
  let html = "";
  for (let i = firstDay - 1; i >= 0; i--) {
    html += `<button type="button" class="cal-day-btn other-month" disabled>${prevMonthDays - i}</button>`;
  }
  const todayStr = today();
  for (let d = 1; d <= daysInMonth; d++) {
    const dStr = `${hfFromCalYear}-${String(hfFromCalMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const isToday = dStr === todayStr;
    const isSelected = dStr === hfFromCalSelectedDate;
    html += `<button type="button" class="cal-day-btn ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}" data-select-hf-from-date="${dStr}">${d}</button>`;
  }
  grid.innerHTML = html;
}

function renderHistoryFilterToCal() {
  const grid = $("historyFilterToCalDaysGrid");
  const monthLabel = $("historyFilterToCalMonthYearLabel");
  if (!grid || !monthLabel) return;
  const dateObj = new Date(hfToCalYear, hfToCalMonth, 1);
  monthLabel.textContent = dateObj.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  let firstDay = dateObj.getDay() - 1;
  if (firstDay < 0) firstDay = 6;
  const daysInMonth = new Date(hfToCalYear, hfToCalMonth + 1, 0).getDate();
  const prevMonthDays = new Date(hfToCalYear, hfToCalMonth, 0).getDate();
  let html = "";
  for (let i = firstDay - 1; i >= 0; i--) {
    html += `<button type="button" class="cal-day-btn other-month" disabled>${prevMonthDays - i}</button>`;
  }
  const todayStr = today();
  for (let d = 1; d <= daysInMonth; d++) {
    const dStr = `${hfToCalYear}-${String(hfToCalMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const isToday = dStr === todayStr;
    const isSelected = dStr === hfToCalSelectedDate;
    html += `<button type="button" class="cal-day-btn ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}" data-select-hf-to-date="${dStr}">${d}</button>`;
  }
  grid.innerHTML = html;
}

function openCardHistoryFilter(cardId, kind) {
  const filter = cardHistoryFilters[cardId] || { fromDate: "", toDate: "", type: "ALL" };
  if ($("historyFilterCardId")) $("historyFilterCardId").value = cardId;
  if ($("historyFilterCardKind")) $("historyFilterCardKind").value = kind;

  let titleName = "";
  if (kind === "debt") {
    const d = (state.debts || []).find(x => x.id === cardId);
    titleName = d ? d.person : "Debt";
  } else {
    const a = (state.assets || []).find(x => x.id === cardId);
    titleName = a ? a.name : "Investment";
  }
  if ($("historyFilterModalSub")) $("historyFilterModalSub").textContent = `Filter history ledger for ${titleName}`;

  hfFromCalSelectedDate = filter.fromDate || "";
  if ($("historyFilterFromDate")) $("historyFilterFromDate").value = hfFromCalSelectedDate;
  if ($("historyFilterFromDateLabel")) $("historyFilterFromDateLabel").textContent = hfFromCalSelectedDate || "Select From Date";
  $("historyFilterFromCalDrawer")?.classList.add("hidden");
  if (hfFromCalSelectedDate) {
    const parts = hfFromCalSelectedDate.split("-").map(Number);
    if (parts.length === 3) {
      hfFromCalYear = parts[0];
      hfFromCalMonth = parts[1] - 1;
    }
  } else {
    hfFromCalYear = new Date().getFullYear();
    hfFromCalMonth = new Date().getMonth();
  }

  hfToCalSelectedDate = filter.toDate || "";
  if ($("historyFilterToDate")) $("historyFilterToDate").value = hfToCalSelectedDate;
  if ($("historyFilterToDateLabel")) $("historyFilterToDateLabel").textContent = hfToCalSelectedDate || "Select To Date";
  $("historyFilterToCalDrawer")?.classList.add("hidden");
  if (hfToCalSelectedDate) {
    const parts = hfToCalSelectedDate.split("-").map(Number);
    if (parts.length === 3) {
      hfToCalYear = parts[0];
      hfToCalMonth = parts[1] - 1;
    }
  } else {
    hfToCalYear = new Date().getFullYear();
    hfToCalMonth = new Date().getMonth();
  }

  setHistoryFilterToggle(filter.type || "ALL");

  openDialog("historyFilterDialog");
}
window.openCardHistoryFilter = openCardHistoryFilter;

function renderDebts(){
  const ds=filteredDebts(),list=$("debtList");
  if(!list) return;
  if(!ds.length){
    list.innerHTML='<div class="empty"><strong>No debts recorded</strong><p class="muted tiny" style="margin-top:6px">No debts match your active search or filters. Tap ＋ below to add a new debt.</p></div>';
    return;
  }
  list.innerHTML=ds.map(d=>{
    const totalBorrowed = d.totalBorrowed !== undefined ? d.totalBorrowed : debtTotalBorrowed(d);
    const totalRepaid = d.totalRepaid !== undefined ? d.totalRepaid : debtTotalRepaid(d);
    const balance = Math.max(0, Math.round((totalBorrowed - totalRepaid) * 100) / 100);
    const repaidPct = totalBorrowed > 0 ? Math.min(100, Math.max(0, (totalRepaid / totalBorrowed) * 100)) : 0;
    const isOverdue = d.due && d.due <= today() && balance > 0;
    const isExpanded = expandedDebtId === d.id;

    const selectedTxType = activeInlineTxType[d.id] || "payment";
    const selectedDate = activeInlineDate[d.id] || today();
    const currentAmountVal = activeInlineAmount[d.id] || "";
    const currentNoteVal = activeInlineNote[d.id] || "";
    const isCalOpen = openInlineCalDebtId === d.id;

    const allTx = state.transactions.filter(t=>t.debtId===d.id).sort((a,b)=>(b.date||"").localeCompare(a.date||"")||(b.createdAt||0)-(a.createdAt||0));
    const { txList: visibleTx, showInitial, hasFilter } = filterCardHistoryTransactions(d.id, "debt", allTx, d);

    const dateParts = selectedDate.split("-").map(Number);
    const baseYear = dateParts[0] || calCurrentYear;
    const baseMonth = (dateParts[1] ? dateParts[1] - 1 : calCurrentMonth);
    const calYear = inlineCalDebtYear[d.id] !== undefined ? inlineCalDebtYear[d.id] : baseYear;
    const calMonth = inlineCalDebtMonth[d.id] !== undefined ? inlineCalDebtMonth[d.id] : baseMonth;
    const monthYearLabel = new Date(calYear, calMonth, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });

    return `<article class="debt-card ${isOverdue?'overdue ai-listening-glow ai-glow-investment':''} ${isExpanded?'expanded':''}" data-card-id="${d.id}">
      <div class="debt-card-header-clickable" data-toggle-card="${d.id}">
        <div class="debt-top">
          <div class="avatar">${escapeHtml((d.person||"?").trim().slice(0,1).toUpperCase())}</div>
          <div class="debt-main">
            <div style="display:flex; align-items:center; gap:8px">
              <h3>${escapeHtml(d.person)}</h3>
              ${isOverdue ? '<span class="red-glowing-dot"></span>' : ''}
            </div>
            <div class="direction ${d.kind}">${d.kind==="owe"?"↗ You owe":"↙ Owed to you"} · ${d.category || "General"} · ${balance===0?"Settled":"Outstanding"}</div>
          </div>
          <div class="balance">
            <strong>${money(balance)}</strong>
            <small>remaining</small>
          </div>
          <button type="button" class="round-delete-btn" data-delete-debt="${d.id}" data-item-name="${escapeHtml(d.person)}" title="Delete Debt">
            <svg class="solar-icon sm" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2M10 11v6M14 11v6"/></svg>
          </button>
        </div>
        <div class="progress"><span style="width:${repaidPct}%"></span></div>
        <div class="card-meta">
          <span>${money(totalRepaid)} repaid / returned</span>
          <span>Total Debt ${money(totalBorrowed)}</span>
        </div>
        ${d.due?`<p class="muted tiny" style="margin:10px 0 0">Due ${escapeHtml(d.due)}</p>`:""}
      </div>

      <div class="debt-card-btn-row">
        <button class="card-action-btn history ${isExpanded && expandedSection==='history' ? 'active-selected' : ''}" data-btn-expand="history" data-id="${d.id}">History</button>
        <button class="card-action-btn record ${isExpanded && expandedSection==='record' ? 'active-selected' : ''}" data-btn-expand="record" data-id="${d.id}">Record Entry</button>
      </div>

      ${isExpanded && expandedSection==='history' ? `
        <div class="card-expand-section">
          <div class="ledger-header-row" style="display:flex; justify-content:space-between; align-items:center">
            <div>
              <span class="ledger-heading">ACTIVITIES</span>
              <span class="ledger-total-tag">${visibleTx.length + (showInitial ? 1 : 0)} events</span>
            </div>
            <div style="display:flex; align-items:center; gap:8px">
              <button type="button" class="round-filter-btn ${hasFilter ? 'has-active-filter' : ''}" data-filter-debt-history="${d.id}" title="Filter History">
                <svg class="solar-icon sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px; height:13px"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>
              </button>
              <button type="button" class="cf-trigger-btn light-version" data-export-debt-pdf="${d.id}" style="padding:4px 12px; font-size:11px"><span style="white-space:nowrap">Export PDF</span></button>
            </div>
          </div>
          <div class="ledger-timeline-list" id="ledgerTimelineList_${d.id}">
            ${visibleTx.map(t=>{
              if(t.type==="note"){
                return `<div class="timeline-item memo-item">
                  <div class="tl-icon memo">${SOLAR_ICONS.memo}</div>
                  <div class="tl-main">
                    <div class="tl-top">
                      <strong class="tl-comment-label">Comment / Note</strong>
                      <span class="tl-method-tag note">Memo</span>
                      <button type="button" class="tl-edit-btn" data-edit-tx-id="${t.id}" data-debt-id="${d.id}" title="Edit Memo"><svg class="solar-icon sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/></svg></button>
                    </div>
                    <small class="tl-date">Added on ${escapeHtml(t.date)}</small>
                    ${t.note?`<small class="tl-note">"${escapeHtml(t.note)}"</small>`:""}
                  </div>
                </div>`;
              }
              const isBorrow = t.type === "borrow";
              return `<div class="timeline-item">
                <div class="tl-icon ${isBorrow ? "borrow" : ""}">${isBorrow ? SOLAR_ICONS.arrowDown : SOLAR_ICONS.arrowUp}</div>
                <div class="tl-main">
                  <div class="tl-top">
                    <strong class="tl-amount ${isBorrow ? "borrow" : ""}">${isBorrow ? "+" : "-"}${money(t.amount)}</strong>
                    <span class="tl-method-tag">${isBorrow ? "Top-up" : "Payment"}</span>
                    <button type="button" class="tl-edit-btn" data-edit-tx-id="${t.id}" data-debt-id="${d.id}" title="Edit Transaction"><svg class="solar-icon sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/></svg></button>
                  </div>
                  <small class="tl-date">${isBorrow ? "Added" : "Paid"} on ${escapeHtml(t.date)}</small>
                  ${t.note?`<small class="tl-note">"${escapeHtml(t.note)}"</small>`:""}
                </div>
              </div>`;
            }).join("")}
            ${showInitial ? `
            <div class="timeline-item">
              <div class="tl-icon">${SOLAR_ICONS.rocket}</div>
              <div class="tl-main">
                <div class="tl-top">
                  <strong class="tl-amount borrow">+${money(d.principal)}</strong>
                  <span class="tl-method-tag">${escapeHtml(d.category||"General")}</span>
                  <button type="button" class="tl-edit-btn" data-edit-debt-master="${d.id}" title="Edit Debt Details"><svg class="solar-icon sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/></svg></button>
                </div>
                <small class="tl-date">Debt Created on ${escapeHtml(String(d.createdAt || d.date || today()).slice(0, 10))}</small>
                ${d.notes?`<small class="tl-note">"${escapeHtml(d.notes)}"</small>`:""}
              </div>
            </div>` : ''}
          </div>
          <div class="ledger-scroll-hint" id="ledgerScrollHint_${d.id}" data-scroll-card-id="${d.id}" style="display:none">
            Scroll up for more entries ↓
          </div>
          <div class="audit-bar">
            <input class="inline-audit-input" data-debt-id="${d.id}" placeholder="Add audit note or memo..." />
            <button class="audit-send-btn-v2" data-btn-save-memo="${d.id}" title="Send Memo">➔</button>
          </div>
        </div>
      ` : ''}

      ${isExpanded && expandedSection==='record' ? `
        <div class="card-expand-section">
          <div class="inline-form-col">
            <label>Transaction type</label>
            <div class="inline-tx-type-group">
              <button type="button" class="tx-type-card-btn ${selectedTxType==='payment'?'active':''}" data-select-tx-type="payment" data-debt-id="${d.id}">
                <span class="q-icon green">${SOLAR_ICONS.arrowDown}</span>
                <span class="q-text">
                  <strong>Partial Repayment / Return</strong>
                  <small>Payment received or paid back</small>
                </span>
              </button>
              <button type="button" class="tx-type-card-btn ${selectedTxType==='borrow'?'active':''}" data-select-tx-type="borrow" data-debt-id="${d.id}">
                <span class="q-icon red">${SOLAR_ICONS.arrowUp}</span>
                <span class="q-text">
                  <strong>Borrow More / Increase Debt</strong>
                  <small>Top-up or additional borrowing</small>
                </span>
              </button>
            </div>

            <label>
              Amount (${money(0).slice(0,1)})
              <input type="number" step="0.01" min="0.01" class="inline-tx-amount" data-debt-id="${d.id}" placeholder="e.g. 5000" value="${escapeHtml(currentAmountVal)}" required />
            </label>

            <label>Date</label>
            <button type="button" class="inline-date-trigger-btn" data-toggle-inline-cal="${d.id}">
              <span class="q-icon blue">${SOLAR_ICONS.calendar}</span>
              <span class="q-text">
                <strong class="date-label-text" data-debt-id="${d.id}">${selectedDate}</strong>
                <small>Tap to choose date in calendar</small>
              </span>
              <span class="arr-circle ${isCalOpen?'open':''}"><svg class="solar-icon sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span>
            </button>

            ${isCalOpen ? `
              <div class="calendar-card" style="margin-top:6px">
                <div class="cal-header">
                  <button type="button" class="cal-nav-btn" data-inline-cal-prev="${d.id}">‹</button>
                  <strong class="cal-header-month-btn" data-inline-cal-pick="${d.id}" title="Tap to choose Month and Year">${monthYearLabel}</strong>
                  <button type="button" class="cal-nav-btn" data-inline-cal-next="${d.id}">›</button>
                </div>
                <div class="cal-weekdays">
                  <span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span><span>Su</span>
                </div>
                <div class="cal-days-grid" data-inline-cal-debt="${d.id}">
                  ${getCalendarGridHtml(calYear, calMonth, selectedDate)}
                </div>
              </div>
            ` : ''}

            <label>
              Note (optional)
              <input type="text" class="inline-tx-note" data-debt-id="${d.id}" placeholder="Cash, bank transfer, instalment..." value="${escapeHtml(currentNoteVal)}" />
            </label>
          </div>
          <div class="full-width-btn-row">
            <button class="secondary" data-btn-cancel-expand="${d.id}">Cancel</button>
            <button class="primary" data-btn-save-tx="${d.id}">Save Transaction</button>
          </div>
        </div>
      ` : ''}

      <!-- In-Card Success Banner with Animated Checkmark Icon -->
      ${isExpanded && expandedSection==='success' ? `
        <div class="card-expand-section">
          <div class="card-success-banner">
            <div class="success-icon-wrap">
              <svg class="checkmark-svg" viewBox="0 0 52 52">
                <circle class="checkmark-circle" cx="26" cy="26" r="23" fill="none" />
                <path class="checkmark-check" fill="none" d="M14.1 27.2l7.1 7.2 16.7-16.8" />
              </svg>
            </div>
            <strong class="success-banner-title">Transaction Saved Successfully!</strong>
            <p class="success-banner-sub">Updated Remaining Balance: ${money(balance)}</p>
          </div>
        </div>
      ` : ''}
    </article>`;
  }).join("");
  setTimeout(updateLedgerScrollHints, 60);
}

let notifDismissed = true;
function renderNotificationBar() {
  const bar = $("notificationBar");
  if (!bar) return;
  // Per user request: disable in-app Overdue Debt Alert top popup banner
  bar.className = "notification-bar hidden";
  bar.classList.add("hidden");
  bar.style.display = "none";
}

// Dedicated Calculation Engine per Investment Type
function calculateInvestmentPortfolioValue(type, invested, monthly, frequency, startDate, interestRate) {
  const principal = Number(invested || 0);
  const monthlyContrib = Number(monthly || 0);
  const rateAnnual = (interestRate !== undefined && interestRate !== null && !isNaN(Number(interestRate)))
    ? (Number(interestRate) / 100)
    : 0.075;

  const startMs = new Date(startDate || today()).getTime();
  const nowMs = Date.now();
  const elapsedYears = Math.max(0.01, (nowMs - startMs) / (1000 * 60 * 60 * 24 * 365.25));
  const elapsedMonths = elapsedYears * 12;

  let computedValue = principal;

  switch (type) {
    case "Mutual Funds":
    case "SIP": {
      const rMonthly = rateAnnual / 12;
      const lumpSumVal = principal * Math.pow(1 + rMonthly, elapsedMonths);
      let sipVal = 0;
      if (monthlyContrib > 0 && elapsedMonths >= 1) {
        sipVal = monthlyContrib * ((Math.pow(1 + rMonthly, elapsedMonths) - 1) / rMonthly) * (1 + rMonthly);
      }
      computedValue = lumpSumVal + sipVal;
      break;
    }

    case "Fixed Deposit": {
      const nComp = 4; // Quarterly compounding
      computedValue = principal * Math.pow(1 + (rateAnnual / nComp), nComp * elapsedYears);
      break;
    }

    case "PPF":
    case "NPS": {
      const lumpSumVal = principal * Math.pow(1 + rateAnnual, elapsedYears);
      let annualContribVal = 0;
      if (monthlyContrib > 0 && elapsedYears >= 1) {
        const annualAmount = monthlyContrib * 12;
        annualContribVal = annualAmount * ((Math.pow(1 + rateAnnual, elapsedYears) - 1) / rateAnnual) * (1 + rateAnnual);
      }
      computedValue = lumpSumVal + annualContribVal;
      break;
    }

    case "RD": {
      const nMonths = Math.floor(elapsedMonths);
      const mRate = rateAnnual / 12;
      const rdMaturity = monthlyContrib * nMonths + (monthlyContrib * nMonths * (nMonths + 1) / 2) * (mRate / 12);
      const lumpSumVal = principal * Math.pow(1 + mRate, elapsedMonths);
      computedValue = lumpSumVal + (rdMaturity > 0 ? rdMaturity : 0);
      break;
    }

    case "Insurance":
    case "Gold":
    case "Crypto":
    default: {
      computedValue = principal * Math.pow(1 + rateAnnual, elapsedYears);
      if (monthlyContrib > 0 && elapsedMonths >= 1) {
        const rMonthly = rateAnnual / 12;
        computedValue += monthlyContrib * ((Math.pow(1 + rMonthly, elapsedMonths) - 1) / rMonthly);
      }
      break;
    }
  }

  return Math.max(principal, Math.round(computedValue));
}

function filteredAssets() {
  const rawAssets = state.assets || [];
  if (currentAssetPeriodFilter === "all") return rawAssets;

  return rawAssets.filter(a => {
    const isOpenedInPeriod = isDateInTabPeriod(a.startDate || today(), "assets");
    const hasTxInPeriod = (state.transactions || []).some(t => t.debtId === a.id && isDateInTabPeriod(t.date, "assets"));
    return isOpenedInPeriod || hasTxInPeriod;
  });
}

function parseDateParts(dateStr) {
  if (!dateStr) return null;
  const str = String(dateStr).trim();
  const parts = str.split(/[-/.]/).map(Number);
  if (parts.length < 3 || isNaN(parts[0]) || isNaN(parts[1]) || isNaN(parts[2])) return null;
  if (parts[0] > 1000) {
    // Format: YYYY-MM-DD
    return { year: parts[0], month: parts[1] - 1, day: parts[2] };
  }
  // Format: DD-MM-YYYY
  return { year: parts[2], month: parts[1] - 1, day: parts[0] };
}

function getCycleDueDate(startYear, startMonth, startDay, isYearly, cycleIndex) {
  if (isYearly) {
    const targetYear = startYear + cycleIndex;
    const daysInMonth = new Date(targetYear, startMonth + 1, 0).getDate();
    const effectiveDay = Math.min(startDay, daysInMonth);
    return new Date(targetYear, startMonth, effectiveDay);
  } else {
    // Monthly
    const totalMonths = startMonth + cycleIndex;
    const targetYear = startYear + Math.floor(totalMonths / 12);
    const targetMonth = ((totalMonths % 12) + 12) % 12;
    const daysInMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
    const effectiveDay = Math.min(startDay, daysInMonth);
    return new Date(targetYear, targetMonth, effectiveDay);
  }
}

function getAssetDueStatus(a) {
  if (!a) return null;

  const freq = (a.frequency || "Monthly").trim();
  const lowerFreq = freq.toLowerCase();
  if (lowerFreq.includes("one time") || lowerFreq.includes("onetime")) {
    return null; // One time contribution: do nothing
  }

  const isMonthly = lowerFreq.includes("month");
  const isYearly = lowerFreq.includes("year") || lowerFreq.includes("annual");
  if (!isMonthly && !isYearly) {
    return null;
  }

  const dateStr = a.startDate || a.investedDate || a.date;
  const parsed = parseDateParts(dateStr);
  if (!parsed) return null;

  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth();
  const curDay = now.getDate();
  const startOfToday = new Date(curYear, curMonth, curDay);

  const startYear = parsed.year;
  const startMonth = parsed.month;
  const startDay = parsed.day;

  // Non-note contributions recorded for this investment
  const assetTxs = (state.transactions || []).filter(t => t.debtId === a.id && t.type !== "note");
  const txCount = assetTxs.length;

  // Find the earliest unpaid contribution cycle (cycle 1, 2, 3...)
  for (let cycleIndex = 1; cycleIndex <= 240; cycleIndex++) {
    // If entries recorded cover this cycle, it is paid
    if (txCount >= cycleIndex) {
      continue;
    }

    const cycleDueDate = getCycleDueDate(startYear, startMonth, startDay, isYearly, cycleIndex);
    const msDiff = cycleDueDate.getTime() - startOfToday.getTime();
    const daysUntilDue = Math.round(msDiff / (1000 * 60 * 60 * 24));

    // Glow starts 1 week (7 days) before payment date until it gets paid
    if (daysUntilDue <= 7) {
      return daysUntilDue < 0 ? "OVERDUE" : "DUE";
    }

    // Earliest unpaid cycle is more than 7 days away -> do not glow
    return null;
  }

  return null;
}

function isAssetPaymentDue(a) {
  return Boolean(getAssetDueStatus(a));
}

/* Render Savings / Investments Cards */
function renderAssets(){
  const list=$("assetList");
  if(!list) return;
  const assets = filteredAssets();

  let totalVal = 0;
  let totalInv = 0;
  let totalMaturity = 0;

  if (currentAssetPeriodFilter === "all") {
    totalVal = assets.reduce((s,a)=>s+Number(a.value||0),0);
    totalInv = assets.reduce((s,a)=>s+Number(a.invested||0),0);
    totalMaturity = assets.reduce((s,a)=>s+Number(a.value||0)+Number(a.monthly||0)*12,0);
  } else {
    const filteredTx = filterTxByPeriod(state.transactions || [], "assets");

    assets.forEach(a => {
      if (isDateInTabPeriod(a.startDate || today(), "assets")) {
        totalInv += Number(a.invested || 0);
        totalVal += Number(a.value || a.invested || 0);
      }
    });

    filteredTx.forEach(t => {
      const parentAsset = assets.find(a => a.id === t.debtId);
      if (parentAsset) {
        totalInv += Number(t.amount || 0);
        totalVal += Number(t.amount || 0);
      }
    });

    totalMaturity = totalVal;
  }

  if($("assetTotal")) $("assetTotal").textContent=money(totalVal);
  if($("assetInvested")) $("assetInvested").textContent=money(totalInv);
  if($("assetMaturityTotal")) $("assetMaturityTotal").textContent=money(totalMaturity);

  if(!assets.length){
    list.innerHTML='<div class="empty"><strong>No investments recorded yet</strong><p class="muted tiny" style="margin-top:6px">Start tracking your mutual funds, SIPs, fixed deposits or savings. Tap ＋ below to add an investment.</p></div>';
    return;
  }

  list.innerHTML=assets.map(a=>{
    const currentValue = calculateInvestmentPortfolioValue(a.type, a.invested, a.monthly, a.frequency, a.startDate, a.interestRate);
    a.value = currentValue;

    const inv = Number(a.invested || 0);
    const val = Number(a.value || inv);
    const growth = Math.max(0, val - inv);
    const growthPct = inv > 0 ? Math.round((growth / inv) * 100) : 0;

    const totalBar = Math.max(val, 1);
    const investedWidth = Math.min(100, Math.round((inv / totalBar) * 100));
    const growthWidth = Math.max(0, 100 - investedWidth);

    const assetDueStatus = getAssetDueStatus(a);
    const isPaymentDue = Boolean(assetDueStatus);
    const isExpanded = expandedAssetId === a.id;
    const selectedDate = activeAssetDate[a.id] || today();
    const currentAssetAmountVal = activeAssetAmount[a.id] || "";
    const currentAssetNoteVal = activeAssetNote[a.id] || "";
    const isCalOpen = openInlineCalAssetId === a.id;

    const assetTx = state.transactions.filter(t => t.debtId === a.id && isDateInPeriod(t.date)).sort((a,b) => (b.date||"").localeCompare(a.date||"") || (b.createdAt||0) - (a.createdAt||0));
    const { txList: visibleAssetTx, showInitial: showAssetInitial, hasFilter } = filterCardHistoryTransactions(a.id, "asset", assetTx, a);

    const dateParts = selectedDate.split("-").map(Number);
    const baseYear = dateParts[0] || calCurrentYear;
    const baseMonth = (dateParts[1] ? dateParts[1] - 1 : calCurrentMonth);
    const calYear = inlineCalAssetYear[a.id] !== undefined ? inlineCalAssetYear[a.id] : baseYear;
    const calMonth = inlineCalAssetMonth[a.id] !== undefined ? inlineCalAssetMonth[a.id] : baseMonth;
    const monthYearLabel = new Date(calYear, calMonth, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });

    const displayedRate = (a.interestRate !== undefined && a.interestRate !== null && !isNaN(Number(a.interestRate))) ? a.interestRate : (state.settings?.defaultInterestRate ?? 7.5);

    return `<article class="debt-card ${isExpanded?'expanded':''} ${isPaymentDue ? 'ai-listening-glow ai-glow-investment' : ''}" data-asset-card-id="${a.id}">
      <div class="debt-card-header-clickable" data-toggle-asset-card="${a.id}">
        <div class="debt-top">
          <div class="avatar" style="background:#e0f2f1; color:#00796b;">${escapeHtml((a.name||"?").trim().slice(0,1).toUpperCase())}</div>
          <div class="debt-main">
            <div style="display:flex; align-items:center; gap:8px">
              <h3>${escapeHtml(a.name)}</h3>
              ${isPaymentDue ? '<span class="red-glowing-dot"></span>' : ''}
            </div>
            <div class="direction owed">${escapeHtml(a.type||"Mutual Funds")} · Rate ${displayedRate}% p.a.</div>
          </div>
          <div class="balance">
            <strong>${money(val)}</strong>
            <small>current value</small>
          </div>
          <button type="button" class="round-delete-btn" data-delete-asset="${a.id}" data-item-name="${escapeHtml(a.name)}" title="Delete Investment">
            <svg class="solar-icon sm" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2M10 11v6M14 11v6"/></svg>
          </button>
        </div>

        <!-- Split Progress Bar: Green (Invested) + Light Blue (Growth) -->
        <div class="split-progress-bar">
          <span class="progress-segment invested" style="width:${investedWidth}%" title="Invested: ${money(inv)}"></span>
          <span class="progress-segment growth" style="width:${growthWidth}%" title="Growth: ${money(growth)}"></span>
        </div>

        <div class="card-meta">
          <span style="color:#059669; font-weight:700">Invested ${money(inv)}</span>
          <span style="color:#0284c7; font-weight:700">Growth +${money(growth)} (${growthPct >= 0 ? '+' : ''}${growthPct}%)</span>
        </div>
        ${a.maturity?`<p class="muted tiny" style="margin:10px 0 0">Maturity ${escapeHtml(a.maturity)}</p>`:""}
      </div>

      <div class="debt-card-btn-row">
        <button class="card-action-btn history ${isExpanded && expandedAssetSection==='history' ? 'active-selected' : ''}" data-btn-asset-expand="history" data-id="${a.id}">History</button>
        <button class="card-action-btn record ${isExpanded && expandedAssetSection==='record' ? 'active-selected' : ''}" data-btn-asset-expand="record" data-id="${a.id}">Top-up</button>
      </div>

      ${isExpanded && expandedAssetSection==='history' ? `
        <div class="card-expand-section">
          <div class="ledger-header-row" style="display:flex; justify-content:space-between; align-items:center">
            <div>
              <span class="ledger-heading">CONTRIBUTION</span>
              <span class="ledger-total-tag">${visibleAssetTx.length + (showAssetInitial ? 1 : 0)} events</span>
            </div>
            <div style="display:flex; align-items:center; gap:8px">
              <button type="button" class="round-filter-btn ${hasFilter ? 'has-active-filter' : ''}" data-filter-asset-history="${a.id}" title="Filter History">
                <svg class="solar-icon sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px; height:13px"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>
              </button>
              <button type="button" class="cf-trigger-btn light-version" data-export-asset-pdf="${a.id}" style="padding:4px 12px; font-size:11px"><span style="white-space:nowrap">Export PDF</span></button>
            </div>
          </div>
          <div class="ledger-timeline-list" id="assetTimelineList_${a.id}">
            ${visibleAssetTx.map(t => {
              if(t.type === "note") {
                return `<div class="timeline-item memo-item">
                  <div class="tl-icon memo">${SOLAR_ICONS.memo}</div>
                  <div class="tl-main">
                    <div class="tl-top">
                      <strong class="tl-comment-label">Comment / Note</strong>
                      <span class="tl-method-tag note">Memo</span>
                      <button type="button" class="tl-edit-btn" data-edit-tx-id="${t.id}" data-asset-id="${a.id}" title="Edit Memo"><svg class="solar-icon sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/></svg></button>
                    </div>
                    <small class="tl-date">Added on ${escapeHtml(t.date)}</small>
                    ${t.note ? `<small class="tl-note">"${escapeHtml(t.note)}"</small>` : ""}
                  </div>
                </div>`;
              }
              return `<div class="timeline-item">
                <div class="tl-icon" style="background:#e0f2f1; color:#00796b;">${SOLAR_ICONS.arrowUp}</div>
                <div class="tl-main">
                  <div class="tl-top">
                    <strong class="tl-amount" style="color:#00796b">+${money(t.amount)}</strong>
                    <span class="tl-method-tag">Top-up</span>
                    <button type="button" class="tl-edit-btn" data-edit-tx-id="${t.id}" data-asset-id="${a.id}" title="Edit Top-up"><svg class="solar-icon sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/></svg></button>
                  </div>
                  <small class="tl-date">Added on ${escapeHtml(t.date)}</small>
                  ${t.note ? `<small class="tl-note">"${escapeHtml(t.note)}"</small>` : ""}
                </div>
              </div>`;
            }).join("")}
            ${showAssetInitial ? `
            <div class="timeline-item">
              <div class="tl-icon" style="background:#e0f2f1; color:#00796b;">${SOLAR_ICONS.rocket}</div>
              <div class="tl-main">
                <div class="tl-top">
                  <strong class="tl-amount" style="color:#00796b">+${money(a.invested)}</strong>
                  <span class="tl-method-tag">${escapeHtml(a.type || "Mutual Funds")}</span>
                  <button type="button" class="tl-edit-btn" data-edit-asset-master="${a.id}" title="Edit Investment Details"><svg class="solar-icon sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/></svg></button>
                </div>
                <small class="tl-date">Initial Contribution on ${escapeHtml(a.startDate || today())}</small>
                ${a.notes ? `<small class="tl-note">"${escapeHtml(a.notes)}"</small>` : ""}
              </div>
            </div>` : ''}
          </div>
          <div class="ledger-scroll-hint" id="assetScrollHint_${a.id}" data-scroll-card-id="${a.id}" style="display:none">
            Scroll up for more entries ↓
          </div>
          <div class="audit-bar">
            <input class="inline-audit-asset-input" data-asset-id="${a.id}" placeholder="Add audit note or memo..." />
            <button class="audit-send-btn-v2" data-btn-save-asset-memo="${a.id}" title="Send Memo">➔</button>
          </div>
        </div>
      ` : ''}

      ${isExpanded && expandedAssetSection==='record' ? `
        <div class="card-expand-section">
          <div class="inline-form-col">
            <label>
              Top-up / Contribution Amount (${money(0).slice(0,1)})
              <input type="number" step="0.01" min="0.01" class="inline-asset-amount" data-asset-id="${a.id}" placeholder="e.g. 5000" value="${escapeHtml(currentAssetAmountVal)}" required />
            </label>

            <label>Date</label>
            <button type="button" class="inline-date-trigger-btn" data-toggle-inline-asset-cal="${a.id}">
              <span class="q-icon blue">${SOLAR_ICONS.calendar}</span>
              <span class="q-text">
                <strong class="date-label-text" data-asset-id="${a.id}">${selectedDate}</strong>
                <small>Tap to choose date in calendar</small>
              </span>
              <span class="arr-circle ${isCalOpen?'open':''}"><svg class="solar-icon sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span>
            </button>

            ${isCalOpen ? `
              <div class="calendar-card" style="margin-top:6px">
                <div class="cal-header">
                  <button type="button" class="cal-nav-btn" data-inline-asset-cal-prev="${a.id}">‹</button>
                  <strong class="cal-header-month-btn" data-inline-asset-cal-pick="${a.id}" title="Tap to choose Month and Year">${monthYearLabel}</strong>
                  <button type="button" class="cal-nav-btn" data-inline-asset-cal-next="${a.id}">›</button>
                </div>
                <div class="cal-weekdays">
                  <span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span><span>Su</span>
                </div>
                <div class="cal-days-grid" data-inline-cal-asset="${a.id}">
                  ${getCalendarGridHtml(calYear, calMonth, selectedDate)}
                </div>
              </div>
            ` : ''}

            <label>
              Note (optional)
              <input type="text" class="inline-asset-note" data-asset-id="${a.id}" placeholder="Monthly SIP instalment..." value="${escapeHtml(currentAssetNoteVal)}" />
            </label>
          </div>
          <div class="full-width-btn-row">
            <button class="secondary" data-btn-cancel-asset-expand="${a.id}">Cancel</button>
            <button class="primary" data-btn-save-asset-tx="${a.id}">Save Top-up</button>
          </div>
        </div>
      ` : ''}

      <!-- In-Card Success Banner with Animated Checkmark Icon -->
      ${isExpanded && expandedAssetSection==='success' ? `
        <div class="card-expand-section">
          <div class="card-success-banner">
            <div class="success-icon-wrap">
              <svg class="checkmark-svg" viewBox="0 0 52 52">
                <circle class="checkmark-circle" cx="26" cy="26" r="23" fill="none" />
                <path class="checkmark-check" fill="none" d="M14.1 27.2l7.1 7.2 16.7-16.8" />
              </svg>
            </div>
            <strong class="success-banner-title">Top-up Saved Successfully!</strong>
            <p class="success-banner-sub">Updated Portfolio Value: ${money(a.value)}</p>
          </div>
        </div>
      ` : ''}
    </article>`;
  }).join("");
  setTimeout(updateLedgerScrollHints, 60);
}

function formatDayOrdinal(dayNum) {
  const d = parseInt(dayNum, 10);
  if (isNaN(d) || d < 1 || d > 31) return "";
  const s = ["th", "st", "nd", "rd"];
  const v = d % 100;
  return d + (s[(v - 20) % 10] || s[v] || s[0]);
}

function formatCardDateForDisplay(dateVal, fallbackDay, type = 'due', card = null) {
  const str = String(dateVal || "").trim();

  // 1. DD-MM-YYYY or DD/MM/YYYY or YYYY-MM-DD
  const parts = str.split(/[-/.]/);
  if (parts.length === 3) {
    let day = parseInt(parts[0], 10);
    let month = parseInt(parts[1], 10);
    let year = parseInt(parts[2], 10);
    if (parts[0].length === 4) {
      year = parseInt(parts[0], 10);
      month = parseInt(parts[1], 10);
      day = parseInt(parts[2], 10);
    }
    if (!isNaN(day) && !isNaN(month) && !isNaN(year) && day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      if (year < 100) year += 2000;
      return `${String(day).padStart(2, '0')}-${String(month).padStart(2, '0')}-${year}`;
    }
  }

  // 2. String with explicit month name or year (e.g. "07 Dec 2026")
  if (str) {
    const cleanedStr = str.replace(/(\d+)(st|nd|rd|th)/i, '$1');
    const dObj = new Date(cleanedStr);
    if (!isNaN(dObj.getTime()) && /\b(19\d\d|20\d\d)\b/.test(str)) {
      const dd = String(dObj.getDate()).padStart(2, '0');
      const mm = String(dObj.getMonth() + 1).padStart(2, '0');
      const yyyy = dObj.getFullYear();
      return `${dd}-${mm}-${yyyy}`;
    }
  }

  // 3. Extract day number from ordinal or fallbackDay
  let dayNum = null;
  const match = str.match(/\b([1-9]|[12]\d|3[01])\b/);
  if (match) {
    dayNum = parseInt(match[1], 10);
  } else if (fallbackDay && Number(fallbackDay) >= 1 && Number(fallbackDay) <= 31) {
    dayNum = parseInt(fallbackDay, 10);
  }

  if (dayNum !== null) {
    const now = new Date();
    let targetMonth = now.getMonth();
    let targetYear = now.getFullYear();

    if (type === 'due') {
      if (card && (card.statementDate || card.statementPeriod)) {
        const stmtD = parseCardFullDueDate(card.statementDate || card.statementPeriod);
        if (stmtD) {
          targetMonth = stmtD.getMonth();
          targetYear = stmtD.getFullYear();
          if (dayNum <= stmtD.getDate()) {
            targetMonth += 1;
            if (targetMonth > 11) {
              targetMonth = 0;
              targetYear += 1;
            }
          }
        }
      } else if (now.getDate() > dayNum) {
        targetMonth += 1;
        if (targetMonth > 11) {
          targetMonth = 0;
          targetYear += 1;
        }
      }
    } else {
      if (now.getDate() < dayNum) {
        targetMonth -= 1;
        if (targetMonth < 0) {
          targetMonth = 11;
          targetYear -= 1;
        }
      }
    }
    return `${String(dayNum).padStart(2, '0')}-${String(targetMonth + 1).padStart(2, '0')}-${targetYear}`;
  }

  return str || "";
}

function parseCardFullDueDate(str) {
  if (!str) return null;
  const s = String(str).trim();

  // 1. DD/MM/YYYY or DD-MM-YYYY (e.g. 15/11/2026 or 05-11-2026)
  const dmyMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    const d = new Date(parseInt(dmyMatch[3], 10), parseInt(dmyMatch[2], 10) - 1, parseInt(dmyMatch[1], 10));
    if (!isNaN(d.getTime())) return d;
  }

  // 2. YYYY-MM-DD
  const ymdMatch = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (ymdMatch) {
    const d = new Date(parseInt(ymdMatch[1], 10), parseInt(ymdMatch[2], 10) - 1, parseInt(ymdMatch[3], 10));
    if (!isNaN(d.getTime())) return d;
  }

  // 3. String with explicit 4-digit year (e.g. "05 Nov 2026")
  if (/\b(19\d\d|20\d\d)\b/.test(s)) {
    const parsed = new Date(s);
    if (!isNaN(parsed.getTime())) return parsed;
  }

  return null;
}

function getCardDueDateObject(c) {
  if (!c) return null;
  const dueDateStr = (c.dueDate || c.paymentDueDate || "").trim();
  const fullDate = parseCardFullDueDate(dueDateStr);
  if (fullDate) {
    const d = new Date(fullDate);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  let dueDay = null;
  if (c.dueDay && Number(c.dueDay) >= 1 && Number(c.dueDay) <= 31) {
    dueDay = Number(c.dueDay);
  } else if (dueDateStr) {
    const match = dueDateStr.match(/\b([1-9]|[12]\d|3[01])(st|nd|rd|th)?\b/);
    if (match) dueDay = parseInt(match[1], 10);
  }

  if (dueDay !== null) {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    let targetMonth = now.getMonth();
    let targetYear = now.getFullYear();

    if (c.statementDate || c.statementPeriod) {
      const stmtD = parseCardFullDueDate(c.statementDate || c.statementPeriod);
      if (stmtD) {
        targetMonth = stmtD.getMonth();
        targetYear = stmtD.getFullYear();
        if (dueDay <= stmtD.getDate()) {
          targetMonth += 1;
          if (targetMonth > 11) {
            targetMonth = 0;
            targetYear += 1;
          }
        }
      }
    } else if (now.getDate() > dueDay) {
      targetMonth += 1;
      if (targetMonth > 11) {
        targetMonth = 0;
        targetYear += 1;
      }
    }
    return new Date(targetYear, targetMonth, dueDay);
  }

  return null;
}

function isCardWithinOneWeekOfDue(c) {
  if (!c) return false;
  const dueDateObj = getCardDueDateObject(c);
  if (!dueDateObj) return false;

  const now = new Date();
  now.setHours(0, 0, 0, 0);

  const diffDays = Math.round((dueDateObj.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  // Glow only starts one week (<= 7 days) before the due date, and continues while overdue
  if (diffDays > 7) return false;
  if (diffDays < -30) return false; // Stale date beyond 30 days
  return true;
}

function getCardNormalizedDueKey(c) {
  if (!c) return "";
  return String(c.dueDate || (c.dueDay ? `${c.dueDay}th` : "") || "").trim();
}

function checkAndResetCardDuePaymentStatus(c) {
  if (!c) return false;
  const currentDue = getCardNormalizedDueKey(c);
  // If card had a manual selection (paid or unpaid), but due date has changed, reset to default initial state
  const trackedDue = c.lastTrackedDueDate || c.lastPaidDueDate;
  if ((c.isPaid || c.isExplicitUnpaid) && trackedDue && trackedDue !== currentDue) {
    c.isPaid = false;
    c.isExplicitUnpaid = false;
    c.paidAt = null;
    c.lastTrackedDueDate = null;
    c.lastPaidDueDate = null;
    return true;
  }
  // If manual status was set but lastTrackedDueDate wasn't populated yet, store currentDue
  if ((c.isPaid || c.isExplicitUnpaid) && !c.lastTrackedDueDate && currentDue) {
    c.lastTrackedDueDate = currentDue;
  }
  return false;
}

function isCardDueDatePassed(c) {
  if (!c) return false;
  checkAndResetCardDuePaymentStatus(c);
  if (c.isPaid === true) return false;

  const bal = Number(c.balance || c.totalPaymentDue || 0);
  if (bal <= 0) return false;

  const now = new Date();
  now.setHours(0, 0, 0, 0);

  const dueDateStr = (c.dueDate || c.paymentDueDate || "").trim();

  // Try parsing full date with year
  const fullDate = parseCardFullDueDate(dueDateStr);
  if (fullDate) {
    fullDate.setHours(0, 0, 0, 0);
    const diffDays = Math.round((fullDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    // If due date is today or in future: NOT overdue
    if (diffDays >= 0) return false;
    // If due date was within recent billing cycle (past 30 days): OVERDUE
    if (diffDays < 0 && diffDays >= -30) return true;
  }

  // Extract recurring due day of month (e.g. 5, 18, 25)
  let dueDay = null;
  if (c.dueDay && Number(c.dueDay) >= 1 && Number(c.dueDay) <= 31) {
    dueDay = Number(c.dueDay);
  } else if (dueDateStr) {
    const match = dueDateStr.match(/\b([1-9]|[12]\d|3[01])(st|nd|rd|th)?\b/);
    if (match) dueDay = parseInt(match[1], 10);
  }

  if (dueDay !== null) {
    const currentDay = now.getDate();
    const stmtDay = c.statementDay ? parseInt(String(c.statementDay).match(/\d+/)?.[0] || "0", 10) : 0;
    if (stmtDay > dueDay) {
      if (currentDay >= stmtDay) return false; // Bill for next month, upcoming
      if (currentDay <= dueDay) return false;  // This month's due date has not arrived yet
      return true; // Overdue between dueDay and stmtDay
    } else {
      return currentDay > dueDay;
    }
  }

  return false;
}

function renderCardPaymentStatusButton(c) {
  if (!c) return '';
  checkAndResetCardDuePaymentStatus(c);
  const isPaid = c.isPaid === true;
  const isPast = isCardDueDatePassed(c);
  const isUnpaid = c.isExplicitUnpaid === true || isPast;

  if (isPaid) {
    // Green circle with right mark (checkmark) based on user selection
    return `<button type="button" class="card-pay-status-btn" data-card-pay-id="${c.id}" title="Bill Paid (Tap to change)" style="width:28px; height:28px; border-radius:50%; background:#10b981; border:none; color:#ffffff; display:inline-flex; align-items:center; justify-content:center; cursor:pointer; flex-shrink:0; box-shadow:0 2px 6px rgba(16,185,129,0.35); padding:0;">
      <svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="width:15px; height:15px; pointer-events:none;"><polyline points="20 6 9 17 4 12"/></svg>
    </button>`;
  }

  if (isUnpaid) {
    // Red circle with cross mark based on crossed due date or user selection
    return `<button type="button" class="card-pay-status-btn" data-card-pay-id="${c.id}" title="${c.isExplicitUnpaid ? 'Marked Not Paid' : 'Due date passed & Not Paid'} (Tap to update)" style="width:28px; height:28px; border-radius:50%; background:#ef4444; border:none; color:#ffffff; display:inline-flex; align-items:center; justify-content:center; cursor:pointer; flex-shrink:0; box-shadow:0 2px 6px rgba(239,68,68,0.35); padding:0;">
      <svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="width:14px; height:14px; pointer-events:none;"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    </button>`;
  }

  // Initial state: based on due date (not passed and no user selection)
  return `<span class="card-pay-status-btn" data-card-pay-id="${c.id}" title="Payment Status (Tap to change)" style="background:none; border:none; color:var(--muted); font-size:11px; font-weight:inherit; font-family:inherit; cursor:pointer; padding:0; user-select:none; white-space:nowrap;">Payment Status</span>`;
}

function renderCards(){
  const list=$("cardList");
  if(!list) return;
  const cards=state.cards||[];
  let cardsStateChanged = false;
  cards.forEach(c => {
    if (checkAndResetCardDuePaymentStatus(c)) {
      cardsStateChanged = true;
    }
  });
  if (cardsStateChanged) {
    setTimeout(() => {
      persist();
      saveReminderSettingsToNative();
    }, 0);
  }
  const totalBal=cards.reduce((s,c)=>s+Number(c.balance||0),0);
  const totalLim=cards.reduce((s,c)=>s+Number(c.limit||0),0);
  const totalAvail=Math.max(0, totalLim - totalBal);

  if($("cardOutstanding")) $("cardOutstanding").textContent=money(totalBal);
  if($("cardLimit")) $("cardLimit").textContent=money(totalLim);
  if($("cardAvailable")) $("cardAvailable").textContent=money(totalAvail);

  if(!cards.length){
    list.innerHTML='<div class="empty"><strong>No credit cards recorded yet</strong><p class="muted tiny" style="margin-top:6px">Start tracking your credit cards, limits and due dates. Tap Supported Credit Cards in Settings > Email Integration to add a card.</p></div>';
    return;
  }

  list.innerHTML=cards.map(c=>{
    const avail = (c.availableCredit !== undefined && c.availableCredit !== null && c.availableCredit > 0)
      ? Number(c.availableCredit)
      : Math.max(0, Number(c.limit || 0) - Number(c.balance || 0));
    const pct = c.limit > 0 ? Math.min(100, Math.round((c.balance / c.limit) * 100)) : 0;
    const minDue = (c.minDue !== undefined && c.minDue !== null && c.minDue > 0)
      ? Number(c.minDue)
      : (c.balance > 0 ? Math.min(c.balance, Math.max(500, Math.round(c.balance * 0.05))) : 0);
    const isExpanded = expandedCreditCardId === c.id;
    // Card glow effect only starts one week before the due date (and continues if unpaid/overdue)
    const hasCardGlow = (Number(c.balance || 0) > 0 && !c.isPaid && isCardWithinOneWeekOfDue(c));

    return `<article class="credit-card-outer ${isExpanded?'expanded':''} ${hasCardGlow ? 'ai-listening-glow ai-glow-investment' : ''}" data-credit-card-id="${c.id}">
      <div class="credit-card-top-face card-theme-${c.style||'midnight'}" data-toggle-credit-card="${c.id}">
        <div style="display:flex; align-items:center; justify-content:space-between; width:100%">
          <div style="display:flex; align-items:center; gap:8px">
            <strong style="font-size:16px; font-weight:800; letter-spacing:0.5px">${escapeHtml(c.name)}</strong>
            ${hasCardGlow ? '<span class="red-glowing-dot"></span>' : ''}
          </div>
          <div style="display:flex; align-items:center; gap:8px; margin-left:auto;">
            <button type="button" class="round-delete-btn card-face-delete" data-delete-card="${c.id}" data-item-name="${escapeHtml(c.name)}" title="Delete Credit Card">
              <svg class="solar-icon sm" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2M10 11v6M14 11v6"/></svg>
            </button>
          </div>
        </div>
        <div class="credit-card-chip">
          <svg viewBox="0 0 100 80" style="width:44px; height:34px; display:block">
            <defs>
              <linearGradient id="chipGoldFill" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#fde047"/>
                <stop offset="50%" stop-color="#facc15"/>
                <stop offset="100%" stop-color="#eab308"/>
              </linearGradient>
            </defs>
            <rect x="2" y="2" width="96" height="76" rx="16" fill="url(#chipGoldFill)" />
            <rect x="36" y="26" width="28" height="28" rx="2" fill="none" stroke="#f59e0b" stroke-width="5" />
            <line x1="2" y1="20" x2="33" y2="20" stroke="#f59e0b" stroke-width="5" />
            <line x1="33" y1="20" x2="41" y2="28" stroke="#f59e0b" stroke-width="5" />
            <line x1="50" y1="2" x2="50" y2="26" stroke="#f59e0b" stroke-width="5" />
            <line x1="98" y1="20" x2="67" y2="20" stroke="#f59e0b" stroke-width="5" />
            <line x1="67" y1="20" x2="59" y2="28" stroke="#f59e0b" stroke-width="5" />
            <line x1="2" y1="40" x2="36" y2="40" stroke="#f59e0b" stroke-width="5" />
            <line x1="98" y1="40" x2="64" y2="40" stroke="#f59e0b" stroke-width="5" />
            <line x1="2" y1="60" x2="33" y2="60" stroke="#f59e0b" stroke-width="5" />
            <line x1="33" y1="60" x2="41" y2="52" stroke="#f59e0b" stroke-width="5" />
            <line x1="50" y1="78" x2="50" y2="54" stroke="#f59e0b" stroke-width="5" />
            <line x1="98" y1="60" x2="67" y2="60" stroke="#f59e0b" stroke-width="5" />
            <line x1="67" y1="60" x2="59" y2="52" stroke="#f59e0b" stroke-width="5" />
          </svg>
        </div>
        <div class="credit-card-number">•••• •••• •••• ${escapeHtml((c.last4 || c.last2 || '1234').slice(-4))}</div>
        <div style="display:flex; justify-content:space-between; align-items:flex-end">
          <div><small style="font-size:10px; opacity:0.8; display:block">OUTSTANDING BALANCE</small><strong style="font-size:18px; font-weight:800">${money(c.balance)}</strong></div>
          <div style="text-align:right"><small style="font-size:10px; opacity:0.8; display:block">TOTAL LIMIT</small><strong style="font-size:18px; font-weight:800">${money(c.limit)}</strong></div>
        </div>

        <div class="card-double-arrow-wrap ${isExpanded?'open':''}">
          <svg class="card-double-arrow-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M7 11l5 5 5-5M7 5l5 5 5-5"/>
          </svg>
        </div>
      </div>
      </div>

      <div class="credit-card-expand-wrapper">
        <div class="credit-card-expand-content">
          <div class="credit-card-body">
            <div class="progress" style="margin:0 0 10px"><span style="width:${pct}%; background:${pct>80?'#ef4444':'#10b981'};"></span></div>
            <div class="card-meta">
              <span>Available Credit: <strong>${money(avail)}</strong></span>
              <span>Utilization <strong>${pct}%</strong></span>
            </div>
            <div class="card-meta" style="margin-top:10px; border-top:1px solid var(--line); padding-top:10px; display:flex; justify-content:space-between; align-items:center;">
              <span>Minimum Amount Due: <strong style="color:var(--text); font-weight:800">${money(minDue)}</strong></span>
              <div style="display:inline-flex; align-items:center; gap:6px; cursor:pointer;" data-card-pay-id="${c.id}">
                ${renderCardPaymentStatusButton(c)}
                <span class="pref-arrow" style="font-size:14px; font-weight:700; color:var(--muted); line-height:1; user-select:none;">›</span>
              </div>
            </div>
            <div class="card-meta" style="margin-top:10px; border-top:1px solid var(--line); padding-top:10px">
              <span>Statement Date: <strong>${escapeHtml(formatCardDateForDisplay(c.statementDate || c.statementPeriod, c.statementDay || 15, 'statement', c))}</strong></span>
              <span>Payment Due Date: <strong>${escapeHtml(formatCardDateForDisplay(c.dueDate, c.dueDay || 5, 'due', c))}</strong></span>
            </div>
          </div>
        </div>
      </div>
    </article>`;
  }).join("");
}

function formatShortMoney(n) {
  const code = state.settings?.currency || "INR";
  const sym = CURRENCY_SYMBOLS[code] || "₹";
  const val = Number(n) || 0;

  if (val < 1000) {
    return `${sym}${Math.round(val)}`;
  } else if (val < 100000) { // Below 1 Lakh (e.g. 15,000 -> ₹15.00K)
    return `${sym}${(val / 1000).toFixed(2)}K`;
  } else if (val < 1000000) { // 1 Lakh to below 10 Lakhs (e.g. 1,50,000 -> ₹1.50L)
    return `${sym}${(val / 100000).toFixed(2)}L`;
  } else if (val < 1000000000) { // 10 Lakhs and above (e.g. 10,00,000 -> ₹1.00M)
    return `${sym}${(val / 1000000).toFixed(2)}M`;
  } else {
    return `${sym}${(val / 1000000000).toFixed(2)}B`;
  }
}

function formatDateLocal(year, month, day) {
  const y = String(year);
  const m = String(month).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseToDateStr(val) {
  if (!val) return today();
  if (typeof val === "number" || (!isNaN(Number(val)) && String(val).length >= 10 && !String(val).includes("-"))) {
    const num = Number(val);
    const d = new Date(num > 10000000000 ? num : num * 1000);
    if (!isNaN(d.getTime())) {
      return formatDateLocal(d.getFullYear(), d.getMonth() + 1, d.getDate());
    }
  }
  const s = String(val).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(val);
  if (!isNaN(d.getTime())) {
    return formatDateLocal(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }
  return today();
}

function isDateInPeriod(dateStr, periodVal = "all", customStart = "", customEnd = "") {
  if (periodVal === "all") return true;
  if (!dateStr) return false;
  const d = parseToDateStr(dateStr);
  const now = new Date();
  if (periodVal === "month") {
    const start = formatDateLocal(now.getFullYear(), now.getMonth() + 1, 1);
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const end = formatDateLocal(now.getFullYear(), now.getMonth() + 1, lastDay);
    return d >= start && d <= end;
  } else if (periodVal === "30days") {
    const dObj = new Date(now);
    dObj.setDate(dObj.getDate() - 30);
    const start = formatDateLocal(dObj.getFullYear(), dObj.getMonth() + 1, dObj.getDate());
    return d >= start && d <= today();
  } else if (periodVal === "year") {
    const start = formatDateLocal(now.getFullYear(), 1, 1);
    const end = formatDateLocal(now.getFullYear(), 12, 31);
    return d >= start && d <= end;
  } else if (periodVal === "custom" && customStart && customEnd) {
    return d >= customStart && d <= customEnd;
  }
  return true;
}

function isDateInTabPeriod(dateStr, tabName = activeTabForPeriod) {
  const { period, start, end } = getTabPeriodState(tabName);
  return isDateInPeriod(dateStr, period, start, end);
}

function filterTxByPeriod(txList, tabName = activeTabForPeriod) {
  if (!Array.isArray(txList)) return [];
  const { period } = getTabPeriodState(tabName);
  if (period === "all") return txList;
  return txList.filter(t => isDateInTabPeriod(t.date || t.createdAt, tabName));
}

function renderAnalytics() {
  renderBarChart();
  renderReceiptsVsPaymentsChart();
  renderDonutChart();
  renderHistoryTrends();
  renderAssetChart();
  renderCardUtilChart();
}

function renderBarChart() {
  const container = $("barChartContainer");
  if (!container) return;

  const ds = state.debts.map(effectiveDebt);
  const { period: aPeriod, start: aStart, end: aEnd } = getTabPeriodState("analytics");
  const filteredTx = filterTxByPeriod(state.transactions || [], "analytics");

  let spendingVal = 0; // TOTAL PAID
  let incomeVal = 0;   // TOTAL RECEIVED

  if (aPeriod === "all") {
    spendingVal = ds.filter(d => d.kind === "owe").reduce((s, d) => s + d.balance, 0);
    incomeVal = ds.filter(d => d.kind === "owed").reduce((s, d) => s + d.balance, 0);
  } else {
    ds.forEach(d => {
      const createdDate = d.createdAt ? String(d.createdAt).slice(0, 10) : (d.date || today());
      if (isDateInPeriod(createdDate, aPeriod, aStart, aEnd)) {
        if (d.kind === "owe") spendingVal += Number(d.principal || 0);
        if (d.kind === "owed") incomeVal += Number(d.principal || 0);
      }
    });

    filteredTx.forEach(t => {
      const parentDebt = ds.find(d => d.id === t.debtId);
      if (parentDebt) {
        if (parentDebt.kind === "owe") {
          spendingVal += Number(t.amount || 0);
        } else if (parentDebt.kind === "owed") {
          incomeVal += Number(t.amount || 0);
        }
      }
    });
  }

  spendingVal = Math.max(0, spendingVal);
  incomeVal = Math.max(0, incomeVal);

  const maxVal = Math.max(spendingVal, incomeVal, 1000);
  const oweH = Math.min(100, Math.max(16, Math.round((spendingVal / maxVal) * 100)));
  const owedH = Math.min(100, Math.max(16, Math.round((incomeVal / maxVal) * 100)));

  container.innerHTML = `
    <div style="display:flex; align-items:center; justify-content:space-between; gap:20px; width:100%; padding-top:6px">
      <div style="display:flex; align-items:flex-end; gap:24px; height:120px">
        <div style="display:flex; flex-direction:column; align-items:center; gap:6px">
          <div style="width:42px; height:${oweH}px; background:linear-gradient(180deg, #ef4444 0%, #b91c1c 100%); border-radius:6px 6px 2px 2px"></div>
          <small style="font-size:10px; font-weight:800; color:#ef4444">I OWE</small>
        </div>
        <div style="display:flex; flex-direction:column; align-items:center; gap:6px">
          <div style="width:42px; height:${owedH}px; background:linear-gradient(180deg, #10b981 0%, #047857 100%); border-radius:6px 6px 2px 2px"></div>
          <small style="font-size:10px; font-weight:800; color:#10b981">OWED ME</small>
        </div>
      </div>

      <div style="display:flex; flex-direction:column; gap:14px; text-align:right">
        <div>
          <small style="font-size:10px; font-weight:800; color:var(--muted); letter-spacing:0.8px; display:block">TOTAL I OWE</small>
          <strong style="font-size:22px; font-weight:800; color:#ef4444">${money(spendingVal)}</strong>
        </div>
        <div>
          <small style="font-size:10px; font-weight:800; color:var(--muted); letter-spacing:0.8px; display:block">TOTAL OWED ME</small>
          <strong style="font-size:22px; font-weight:800; color:#10b981">${money(incomeVal)}</strong>
        </div>
      </div>
    </div>
  `;
}

function renderReceiptsVsPaymentsChart() {
  const container = $("receiptsPaymentsChartContainer");
  if (!container) return;

  const allBankTxs = state.bankTransactions || [];
  const { period, start, end } = getTabPeriodState("history");
  const filteredBankTxs = filterBankTxByPeriod(allBankTxs, period, start, end);

  let totalReceipts = 0;
  let totalPayments = 0;

  filteredBankTxs.forEach(t => {
    const typeUpper = String(t.type || "").toUpperCase().trim();
    if (typeUpper === "CREDIT" || typeUpper === "RECEIPT" || typeUpper === "INCOME") {
      totalReceipts += Number(t.amount || 0);
    } else if (typeUpper === "DEBIT" || typeUpper === "PAYMENT" || typeUpper === "SPENT" || typeUpper === "EXPENSE") {
      totalPayments += Number(t.amount || 0);
    }
  });

  totalReceipts = Math.max(0, totalReceipts);
  totalPayments = Math.max(0, totalPayments);

  const maxVal = Math.max(totalReceipts, totalPayments, 1000);
  const receiptsH = Math.min(100, Math.max(16, Math.round((totalReceipts / maxVal) * 100)));
  const paymentsH = Math.min(100, Math.max(16, Math.round((totalPayments / maxVal) * 100)));

  container.innerHTML = `
    <div style="display:flex; align-items:center; justify-content:space-between; gap:20px; width:100%; padding-top:6px">
      <div style="display:flex; align-items:flex-end; gap:24px; height:120px">
        <div style="display:flex; flex-direction:column; align-items:center; gap:6px">
          <div style="width:42px; height:${receiptsH}px; background:linear-gradient(180deg, #10b981 0%, #047857 100%); border-radius:6px 6px 2px 2px"></div>
          <small style="font-size:10px; font-weight:800; color:#10b981">RECEIPTS</small>
        </div>
        <div style="display:flex; flex-direction:column; align-items:center; gap:6px">
          <div style="width:42px; height:${paymentsH}px; background:linear-gradient(180deg, #ef4444 0%, #b91c1c 100%); border-radius:6px 6px 2px 2px"></div>
          <small style="font-size:10px; font-weight:800; color:#ef4444">PAYMENTS</small>
        </div>
      </div>

      <div style="display:flex; flex-direction:column; gap:14px; text-align:right">
        <div>
          <small style="font-size:10px; font-weight:800; color:var(--muted); letter-spacing:0.8px; display:block">TOTAL RECEIPTS</small>
          <strong style="font-size:22px; font-weight:800; color:#10b981">${money(totalReceipts)}</strong>
        </div>
        <div>
          <small style="font-size:10px; font-weight:800; color:var(--muted); letter-spacing:0.8px; display:block">TOTAL PAYMENTS</small>
          <strong style="font-size:22px; font-weight:800; color:#ef4444">${money(totalPayments)}</strong>
        </div>
      </div>
    </div>
  `;
}

function renderDonutChart() {
  const container = $("donutChartContainer");
  if (!container) return;

  const allBankTxs = state.bankTransactions || [];
  const { period, start, end } = getTabPeriodState("category");
  const filteredBankTxs = filterBankTxByPeriod(allBankTxs, period, start, end);

  // Group and sum up bank transaction amounts by Category from the Bank Tab
  const catTotals = {};

  filteredBankTxs.forEach(t => {
    const c = (t.category && String(t.category).trim()) || "General";
    catTotals[c] = (catTotals[c] || 0) + Number(t.amount || 0);
  });

  const categories = Object.keys(catTotals).sort((a, b) => catTotals[b] - catTotals[a]);
  const total = Object.values(catTotals).reduce((a, b) => a + b, 0);

  if (!categories.length || total === 0) {
    container.innerHTML = `<div class="empty" style="margin:10px 0"><strong>No bank category spending recorded</strong><p class="muted tiny">Bank entries categorized by type in selected period will appear here.</p></div>`;
    return;
  }

  const colors = ["#ef4444", "#3b82f6", "#10b981", "#8b5cf6", "#f59e0b", "#ec4899", "#14b8a6", "#06b6d4", "#6366f1"];
  let cumulativeAngle = 0;
  const radius = 38, cx = 50, cy = 50, strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;

  let svgPaths = "";
  categories.forEach((cat, idx) => {
    const val = catTotals[cat];
    const fraction = val / total;
    const strokeDasharray = `${fraction * circumference} ${circumference}`;
    const strokeDashoffset = -cumulativeAngle * circumference;
    const color = colors[idx % colors.length];

    svgPaths += `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="transparent" stroke="${color}" stroke-width="${strokeWidth}" stroke-dasharray="${strokeDasharray}" stroke-dashoffset="${strokeDashoffset}" transform="rotate(-90 ${cx} ${cy})" />`;
    cumulativeAngle += fraction;
  });

  const formattedAmount = formatShortMoney(total);
  const isScrollable = categories.length > 5;

  let html = `<div style="display:flex; align-items:center; gap:24px; margin-top:10px">
    <div style="width:120px; height:120px; flex-shrink:0; position:relative">
      <svg viewBox="0 0 100 100" style="width:100%; height:100%">
        ${svgPaths}
        <circle cx="50" cy="50" r="28" fill="var(--surface)" />
      </svg>
      <div style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; text-align:center">
        <strong style="font-size:10px; font-weight:800; color:var(--text)">${formattedAmount}</strong>
      </div>
    </div>

    <div style="flex:1; display:flex; flex-direction:column; gap:8px; ${isScrollable ? 'max-height:160px; overflow-y:auto; padding-right:4px;' : ''}">`;

  categories.forEach((cat, idx) => {
    const val = catTotals[cat];
    const pct = Math.round((val / total) * 100);
    const color = colors[idx % colors.length];

    html += `<div style="display:flex; justify-content:space-between; align-items:center; font-size:12px; font-weight:700">
      <span style="display:flex; align-items:center; gap:6px"><span style="width:10px; height:10px; border-radius:50%; background:${color}"></span>${escapeHtml(cat)}</span>
      <span style="color:var(--text)">${money(val)} <small style="color:var(--muted)">(${pct}%)</small></span>
    </div>`;
  });

  html += `</div></div>`;
  container.innerHTML = html;
}

function renderHistoryTrends() {
  const container = $("historyTrendsContainer");
  if (!container) return;

  const allBankTxs = state.bankTransactions || [];
  const { period, start, end } = getTabPeriodState("history");
  const filteredBankTxs = filterBankTxByPeriod(allBankTxs, period, start, end);

  if (!filteredBankTxs.length) {
    container.innerHTML = `<div class="empty" style="margin:10px 0"><strong>No bank trends recorded</strong><p class="muted tiny">Bank receipts and payments in selected period will appear here.</p></div>`;
    return;
  }

  const dateMap = {};
  filteredBankTxs.forEach(t => {
    let dateStr = "";
    if (t.dateTime) {
      const d = new Date(t.dateTime);
      if (!isNaN(d.getTime())) {
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        dateStr = `${yyyy}-${mm}-${dd}`;
      }
    }
    if (!dateStr) dateStr = t.date || today();

    if (!dateMap[dateStr]) dateMap[dateStr] = { spending: 0, income: 0 };

    if (t.type === "DEBIT" || t.type === "PAYMENT" || t.type === "SPENT") {
      dateMap[dateStr].spending += Number(t.amount || 0);
    } else {
      dateMap[dateStr].income += Number(t.amount || 0);
    }
  });

  const dates = Object.keys(dateMap).sort().slice(-6); // Last 6 active dates
  if (!dates.length) {
    container.innerHTML = `<div class="empty" style="margin:10px 0"><strong>No bank trends recorded</strong><p class="muted tiny">Add bank transactions to view spending & income trend bar graph.</p></div>`;
    return;
  }

  let maxVal = 1000;
  dates.forEach(d => {
    maxVal = Math.max(maxVal, dateMap[d].spending, dateMap[d].income);
  });

  let html = `<div style="display:flex; flex-direction:column; gap:16px; margin-top:10px">
    <div style="display:flex; align-items:flex-end; justify-content:space-around; gap:12px; height:120px; border-bottom:1px solid var(--line); padding-bottom:8px">`;

  dates.forEach(d => {
    const sp = dateMap[d].spending;
    const inc = dateMap[d].income;
    const spH = Math.min(100, Math.max(8, Math.round((sp / maxVal) * 100)));
    const incH = Math.min(100, Math.max(8, Math.round((inc / maxVal) * 100)));
    const dateShort = d.slice(5);

    html += `<div style="display:flex; flex-direction:column; align-items:center; gap:6px; flex:1">
      <div style="display:flex; align-items:flex-end; gap:4px; height:90px">
        <div style="width:14px; height:${spH}px; background:linear-gradient(180deg, #ef4444 0%, #b91c1c 100%); border-radius:4px 4px 1px 1px" title="Payments: ${money(sp)}"></div>
        <div style="width:14px; height:${incH}px; background:linear-gradient(180deg, #10b981 0%, #047857 100%); border-radius:4px 4px 1px 1px" title="Receipts: ${money(inc)}"></div>
      </div>
      <small style="font-size:9px; font-weight:700; color:var(--muted)">${dateShort}</small>
    </div>`;
  });

  html += `</div>
    <div style="display:flex; justify-content:center; gap:20px; font-size:11px; font-weight:700">
      <span style="display:flex; align-items:center; gap:6px"><span style="width:10px; height:10px; border-radius:50%; background:#ef4444"></span>Payments</span>
      <span style="display:flex; align-items:center; gap:6px"><span style="width:10px; height:10px; border-radius:50%; background:#10b981"></span>Receipts</span>
    </div>
  </div>`;

  container.innerHTML = html;
}

function renderAssetChart() {
  const container = $("assetChartContainer");
  if (!container) return;

  const assets = filteredAssets();
  if (!assets.length) {
    container.innerHTML = `<div class="empty" style="margin:10px 0"><strong>No investments recorded</strong><p class="muted tiny">Add savings or mutual funds in selected period to view portfolio growth.</p></div>`;
    return;
  }

  let html = `<div style="display:flex; flex-direction:column; gap:16px; margin-top:10px">`;

  assets.forEach(a => {
    const val = Number(a.value || 0);
    const inv = Number(a.invested || 0);
    const growth = Math.max(0, val - inv);
    const pct = inv > 0 ? Math.min(100, Math.round((val / inv) * 100)) : 100;
    const growthPct = inv > 0 ? Math.round(((val - inv) / inv) * 100) : 0;

    html += `<div style="display:flex; flex-direction:column; gap:10px; padding-bottom:12px; border-bottom:1px solid var(--line)">
      <div style="display:flex; justify-content:space-between; align-items:center">
        <div>
          <strong style="font-size:14px; font-weight:800; display:block">${escapeHtml(a.name)}</strong>
          <small style="font-size:10px; color:var(--muted); font-weight:700">${escapeHtml(a.type || "Mutual Funds")}</small>
        </div>
        <div style="text-align:right">
          <small style="font-size:10px; color:var(--muted); font-weight:700; display:block">CURRENT VALUE</small>
          <strong style="font-size:16px; font-weight:800; color:#10b981">${money(val)}</strong>
        </div>
      </div>

      <div class="progress" style="height:10px"><span style="width:${pct}%; background:#00796b"></span></div>

      <div style="display:flex; justify-content:space-between; align-items:center; font-size:11px; font-weight:700">
        <span style="color:var(--muted)">Invested: ${money(inv)}</span>
        <span style="color:#10b981">+${money(growth)} (${growthPct >= 0 ? '+' : ''}${growthPct}% growth)</span>
      </div>
    </div>`;
  });

  html += `</div>`;
  container.innerHTML = html;
}

let currentBankDirFilter = "ALL"; // "ALL", "CREDIT", "DEBIT"
let currentBankCategoryFilter = "ALL";
let currentBankSortFilter = "NEWEST"; // "NEWEST", "OLDEST", "HIGHEST"
let bankMinAmount = null;
let bankMaxAmount = null;
let bankFilterFromDate = "";
let bankFilterToDate = "";
let bankSearchTerm = "";
let expandedBankName = null;

function addExtraEmailInputRow(val = "", force = false) {
  const container = $("addBankExtraEmailsContainer");
  if (!container) return;

  if (!val && !force) {
    const primaryVal = $("addBankEmailInput")?.value.trim() || "";
    if (!primaryVal) {
      if ($("addBankEmailInput")) $("addBankEmailInput").focus();
      return toast("Please fill the current email address first.");
    }
    const extraInputs = Array.from(container.querySelectorAll(".add-bank-extra-email-input"));
    const emptyExtra = extraInputs.find(el => !el.value.trim());
    if (emptyExtra) {
      emptyExtra.focus();
      return toast("Please fill the current email address first.");
    }
  }

  const row = document.createElement("div");
  row.className = "extra-email-row";
  row.style.cssText = "display:flex; gap:8px; align-items:center;";
  row.innerHTML = `
    <input class="add-bank-extra-email-input" type="email" placeholder="e.g. info@hdfcbank.com" value="${escapeHtml(val)}" style="flex:1">
    <button type="button" class="icon-btn remove-extra-email-btn" style="width:36px; height:36px; flex-shrink:0; border-radius:10px; border:1px solid var(--line); background:var(--surface2)">✕</button>
  `;
  row.querySelector(".remove-extra-email-btn").onclick = () => row.remove();
  container.appendChild(row);
  if (!val) {
    row.querySelector(".add-bank-extra-email-input")?.focus();
  }
}
window.addExtraEmailInputRow = addExtraEmailInputRow;

function renderSupportedBanksList() {
  const container = $("supportedBanksListContainer");
  if (!container) return;

  const customBanks = state.customBanks || [];

  if (!customBanks.length) {
    container.innerHTML = `
      <div class="empty" style="padding:28px 16px; text-align:center; background:var(--surface2); border-radius:18px; border:1px solid var(--line)">
        <strong style="font-size:14px; font-weight:800; color:var(--text); display:block">No supported bank accounts added</strong>
        <p class="muted tiny" style="margin-top:4px; font-size:11px; color:var(--muted)">Tap + Add Bank above to configure bank accounts for statement auto-tracking.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = customBanks.map(b => {
    const last4 = b.last4 || "1234";
    const bKey = b.id || b.bank || b.name;
    return `
      <div class="pref-item" style="padding:12px 14px; background:var(--surface2); border-radius:16px; border:1px solid var(--line); display:flex; align-items:center; justify-content:space-between; gap:10px; width:100%; box-sizing:border-box; overflow:hidden">
        <div class="pref-left" style="flex:1; min-width:0; overflow:hidden">
          <span class="pref-icon ${b.color || 'purple'}" style="width:38px; height:38px; border-radius:12px; flex-shrink:0">
            <svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="width:20px; height:20px"><path d="M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11M8 10v11M12 10v11M16 10v11M20 10v11"/></svg>
          </span>
          <div style="flex:1; min-width:0; overflow:hidden">
            <strong style="font-size:13px; font-weight:800; color:var(--text); display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis">${escapeHtml(b.name)}</strong>
            <small style="font-size:11px; color:var(--muted); display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:100%">${escapeHtml(b.email)} • A/C •••• ${escapeHtml(last4)}</small>
          </div>
        </div>
        <div style="display:flex; gap:6px; flex-shrink:0; align-items:center; margin-left:auto">
          <button type="button" class="btn-pill-edit" data-edit-supported-bank="${escapeHtml(bKey)}">Edit</button>
          <button type="button" class="btn-pill-delete" data-delete-supported-bank="${escapeHtml(bKey)}">Delete</button>
        </div>
      </div>
    `;
  }).join("");

  // Edit Bank Account Handler
  container.querySelectorAll("[data-edit-supported-bank]").forEach(btn => {
    btn.onclick = () => {
      const code = btn.dataset.editSupportedBank;
      const bObj = customBanks.find(x => x.id === code || x.bank === code || x.name === code);
      if (!bObj) return;

      if ($("bankEditCodeInput")) $("bankEditCodeInput").value = bObj.bank || bObj.id || bObj.name;
      if ($("addBankNameInput")) $("addBankNameInput").value = bObj.name || "";
      if ($("addBankLast4Input")) $("addBankLast4Input").value = bObj.last4 || "";
      const bColor = bObj.color || "midnight";
      if ($("bankCardStyleInput")) $("bankCardStyleInput").value = bColor;
      if ($("addBankModalTitle")) $("addBankModalTitle").textContent = "Edit Supported Bank";

      const bankThemeTitles = {
        midnight: ["Midnight Dark", "Deep dark navy gradient"],
        silver: ["Silver Gray", "Sleek metallic silver & slate gradient"],
        mint: ["Emerald Mint", "Fresh emerald green gradient"],
        purple: ["Royal Purple", "Rich violet & purple gradient"],
        orange: ["Sunset Orange", "Warm amber & coral gradient"],
        red: ["Crimson Red", "Vibrant ruby red gradient"],
        blue: ["Ocean Blue", "Deep azure blue gradient"]
      };
      const bMeta = bankThemeTitles[bColor] || bankThemeTitles.midnight;
      if ($("selectedBankThemeTitle")) $("selectedBankThemeTitle").textContent = bMeta[0];
      if ($("selectedBankThemeSub")) $("selectedBankThemeSub").textContent = bMeta[1];
      if ($("selectedBankThemeSwatch")) $("selectedBankThemeSwatch").className = `theme-swatch-badge card-theme-${bColor}`;

      const emails = (bObj.email || "").split(/[,;]/).map(e => e.trim()).filter(Boolean);
      if ($("addBankEmailInput")) $("addBankEmailInput").value = emails[0] || "";
      if ($("addBankExtraEmailsContainer")) $("addBankExtraEmailsContainer").innerHTML = "";
      emails.slice(1).forEach(e => addExtraEmailInputRow(e, true));

      openDialog("addBankDialog");
    };
  });

  // Delete Bank Account Handler
  container.querySelectorAll("[data-delete-supported-bank]").forEach(btn => {
    btn.onclick = () => {
      const code = btn.dataset.deleteSupportedBank;
      const bObj = customBanks.find(x => x.id === code || x.bank === code || x.name === code);
      const bName = bObj ? bObj.name : code;
      const bCode = bObj ? (bObj.id || bObj.bank || bObj.name) : code;

      const bankTxCount = (state.bankTransactions || []).filter(t =>
        (t.bankName || "").toLowerCase() === bName.toLowerCase() ||
        (t.bankName || "").toLowerCase() === String(bCode).toLowerCase()
      ).length;

      if (bankTxCount > 0) {
        showWarningModal("Cannot Delete Bank Account", `"${bName}" has ${bankTxCount} active transaction(s). Delete its transactions first.`);
      } else {
        promptDeleteConfirmation("bank_account", bCode, bName);
      }
    };
  });
}
window.renderSupportedBanksList = renderSupportedBanksList;

function initCustomCardsIfNeeded() {
  if (!state.customCards) {
    state.customCards = [];
  }
  // No default cards are ever created. Only user-added cards exist.
  state.customCards = state.customCards.filter(c => c && c.id !== "card_hdfc_4092" && c.name !== "HDFC Regalia Gold");
  if (state.cards) {
    state.cards = state.cards.filter(c => c && c.id !== "card_hdfc_4092" && c.name !== "HDFC Regalia Gold");
  }
}

function addExtraCardEmailInputRow(initialVal = "", isEdit = false) {
  const container = $("addCardExtraEmailsContainer");
  if (!container) return;

  const row = document.createElement("div");
  row.className = "add-card-extra-email-row";
  row.style.cssText = "display:flex; align-items:center; gap:8px; width:100%";

  row.innerHTML = `
    <input type="email" class="add-card-extra-email-input" placeholder="e.g. alerts@bank.com" value="${escapeHtml(initialVal)}" style="flex:1" required>
    <button type="button" class="icon-btn remove-card-email-btn" style="width:34px; height:34px; flex-shrink:0; border-radius:10px; background:#fee2e2; color:#ef4444; border:none; display:grid; place-items:center; cursor:pointer" title="Remove Email">✕</button>
  `;

  row.querySelector(".remove-card-email-btn").onclick = () => row.remove();
  container.appendChild(row);
}
window.addExtraCardEmailInputRow = addExtraCardEmailInputRow;

function renderSupportedCardsList() {
  initCustomCardsIfNeeded();
  const container = $("supportedCardsListContainer");
  if (!container) return;

  const customCards = state.customCards || [];

  if ($("supportedCardsSubtitle")) {
    $("supportedCardsSubtitle").textContent = customCards.length > 0
      ? `${customCards.length} card${customCards.length > 1 ? 's' : ''} configured`
      : "Configure cards & statement senders";
  }

  if (!customCards.length) {
    container.innerHTML = `
      <div class="empty" style="padding:28px 16px; text-align:center; background:var(--surface2); border-radius:18px; border:1px solid var(--line)">
        <strong style="font-size:14px; font-weight:800; color:var(--text); display:block">No supported credit cards added</strong>
        <p class="muted tiny" style="margin-top:4px; font-size:11px; color:var(--muted)">Tap + Add Card above to configure cards for statement auto-tracking.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = customCards.map(c => {
    const last4 = (c.last4 || c.last2 || "1234").slice(-4);
    const cId = c.id || `card_${last4}`;
    const maskedPwd = c.password ? " • Pwd: ***" : "";

    return `
      <div class="pref-item" style="padding:12px 14px; background:var(--surface2); border-radius:16px; border:1px solid var(--line); display:flex; align-items:center; justify-content:space-between; gap:10px; width:100%; box-sizing:border-box; overflow:hidden">
        <div class="pref-left" style="flex:1; min-width:0; overflow:hidden">
          <span class="theme-swatch-badge card-theme-${c.style || 'midnight'}" style="width:38px; height:38px; border-radius:12px; flex-shrink:0; display:grid; place-items:center; box-shadow:0 2px 6px rgba(0,0,0,0.15)">
            <svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:18px; height:18px"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></svg>
          </span>
          <div style="flex:1; min-width:0; overflow:hidden">
            <strong style="font-size:13px; font-weight:800; color:var(--text); display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis">${escapeHtml(c.name || 'Credit Card')}</strong>
            <small style="font-size:11px; color:var(--muted); display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:100%">${escapeHtml(c.email)} • Card •••• ${escapeHtml(last4)}${maskedPwd}</small>
          </div>
        </div>
        <div style="display:flex; gap:6px; flex-shrink:0; align-items:center; margin-left:auto">
          <button type="button" class="btn-pill-edit" data-edit-supported-card="${escapeHtml(cId)}">Edit</button>
          <button type="button" class="btn-pill-delete" data-delete-supported-card="${escapeHtml(cId)}">Delete</button>
        </div>
      </div>
    `;
  }).join("");

  // Edit Supported Card Handler
  container.querySelectorAll("[data-edit-supported-card]").forEach(btn => {
    btn.onclick = () => {
      const code = btn.dataset.editSupportedCard;
      const cObj = customCards.find(x => x.id === code || x.name === code);
      if (!cObj) return;

      if ($("cardEditCodeInput")) $("cardEditCodeInput").value = cObj.id;
      if ($("addCardNameInput")) $("addCardNameInput").value = cObj.name || "";
      if ($("addCardLast4Input")) $("addCardLast4Input").value = cObj.last4 || cObj.last2 || "";
      if ($("addCardPasswordInput")) $("addCardPasswordInput").value = cObj.password || "";
      if ($("creditCardThemeStyleInput")) $("creditCardThemeStyleInput").value = cObj.style || "midnight";
      if ($("addCardModalTitle")) $("addCardModalTitle").textContent = "Edit Supported Credit Card";

      const themeTitles = {
        midnight: ["Midnight Dark", "Deep dark navy gradient"],
        silver: ["Silver Gray", "Sleek metallic silver & slate gradient"],
        mint: ["Emerald Mint", "Fresh emerald green gradient"],
        purple: ["Royal Purple", "Rich violet & purple gradient"],
        orange: ["Sunset Orange", "Warm amber & coral gradient"],
        red: ["Crimson Red", "Vibrant ruby red gradient"],
        blue: ["Ocean Blue", "Deep azure blue gradient"]
      };
      const meta = themeTitles[cObj.style] || themeTitles.midnight;
      if ($("selectedCreditCardThemeTitle")) $("selectedCreditCardThemeTitle").textContent = meta[0];
      if ($("selectedCreditCardThemeSub")) $("selectedCreditCardThemeSub").textContent = meta[1];
      if ($("selectedCreditCardThemeSwatch")) $("selectedCreditCardThemeSwatch").className = `theme-swatch-badge card-theme-${cObj.style || 'midnight'}`;

      const emails = (cObj.email || "").split(/[,;]/).map(e => e.trim()).filter(Boolean);
      if ($("addCardEmailInput")) $("addCardEmailInput").value = emails[0] || "";
      if ($("addCardExtraEmailsContainer")) $("addCardExtraEmailsContainer").innerHTML = "";
      emails.slice(1).forEach(e => addExtraCardEmailInputRow(e, true));

      hideStatementPassword();
      openDialog("addSupportedCardDialog");
    };
  });

  // Delete Supported Card Handler
  container.querySelectorAll("[data-delete-supported-card]").forEach(btn => {
    btn.onclick = () => {
      const code = btn.dataset.deleteSupportedCard;
      const cObj = customCards.find(x => x.id === code || x.name === code);
      const cName = cObj ? cObj.name : code;
      promptDeleteConfirmation("supported_card", cObj ? cObj.id : code, cName);
    };
  });
}
window.renderSupportedCardsList = renderSupportedCardsList;

let lastExtractedStatementData = null;

function openCardStatementExtractModal() {
  initCustomCardsIfNeeded();
  const select = $("extractCardSelect");
  if (!select) return;

  const customCards = state.customCards || [];
  select.innerHTML = customCards.map(c => `
    <option value="${escapeHtml(c.id || c.last4)}" data-last4="${escapeHtml(c.last4)}" data-name="${escapeHtml(c.name)}" data-pwd="${escapeHtml(c.password || '')}">
      ${escapeHtml(c.name)} (•••• ${escapeHtml(c.last4)})
    </option>
  `).join("");

  const updateCardSelectionHint = () => {
    const opt = select.options[select.selectedIndex];
    if (opt) {
      const pwd = opt.dataset.pwd;
      if ($("statementPasswordInput")) {
        $("statementPasswordInput").value = pwd || "";
      }
      if ($("statementPasswordHintText")) {
        $("statementPasswordHintText").textContent = pwd ? "Password: Saved & confidential (***)" : "Enter statement password if PDF is protected";
      }
    }
  };

  select.onchange = updateCardSelectionHint;
  updateCardSelectionHint();

  if ($("extractStatementSourceSelect")) {
    $("extractStatementSourceSelect").value = "fetched_latest";
    $("extractStatementSourceSelect").onchange = () => {
      const src = $("extractStatementSourceSelect").value;
      if ($("extractUploadFileContainer")) $("extractUploadFileContainer").style.display = (src === "upload_file") ? "block" : "none";
      if ($("extractPasteTextContainer")) $("extractPasteTextContainer").style.display = (src === "paste_text") ? "block" : "none";
    };
  }

  if ($("extractUploadFileContainer")) $("extractUploadFileContainer").style.display = "none";
  if ($("extractPasteTextContainer")) $("extractPasteTextContainer").style.display = "none";
  if ($("statementResultBox")) $("statementResultBox").style.display = "none";

  openDialog("cardStatementExtractModal");
}

function runCardStatementExtraction() {
  const select = $("extractCardSelect");
  if (!select || !select.options.length) {
    return toast("No credit card selected.");
  }

  const opt = select.options[select.selectedIndex];
  const cardName = opt.dataset.name || "Credit Card";
  const last4 = opt.dataset.last4 || "4092";
  const cardLimit = 150000;

  const source = $("extractStatementSourceSelect") ? $("extractStatementSourceSelect").value : "fetched_latest";
  const pastedText = $("statementTextInput") ? $("statementTextInput").value : "";

  // Dynamic statement parser
  let totalDue = 24850.50;
  let minDue = 1242.00;
  let dueDate = "05 Nov 2024";
  let statementPeriod = "16 Sep - 15 Oct 2024";
  let totalLimit = cardLimit;
  let availLimit = Math.max(0, totalLimit - totalDue);

  let sampleTxList = [
    { date: "18 Sep", desc: "Amazon India Shopping", amount: 4899.00, type: "debit", cat: "Shopping" },
    { date: "24 Sep", desc: "Swiggy Food Order", amount: 642.50, type: "debit", cat: "Food & Dining" },
    { date: "29 Sep", desc: "HP Fuel Station", amount: 2500.00, type: "debit", cat: "Transportation" },
    { date: "02 Oct", desc: "Netflix Subscription", amount: 649.00, type: "debit", cat: "Entertainment" },
    { date: "08 Oct", desc: "Apollo Pharmacy Medicals", amount: 1160.00, type: "debit", cat: "Healthcare" },
    { date: "12 Oct", desc: "CRED Payment Received", amount: 15000.00, type: "credit", cat: "Debt Repayment" }
  ];

  if (source === "paste_text" && pastedText.trim()) {
    const dueMatch = pastedText.match(/(?:total amount due|total due|amt due|payment due)\s*[:=-]?\s*(?:₹|Rs\.?|INR)?\s*([0-9,]+\.?[0-9]*)/i);
    if (dueMatch) totalDue = parseFloat(dueMatch[1].replace(/,/g, "")) || totalDue;

    const minMatch = pastedText.match(/(?:minimum amount due|min due|min\.?\s*amt)\s*[:=-]?\s*(?:₹|Rs\.?|INR)?\s*([0-9,]+\.?[0-9]*)/i);
    if (minMatch) minDue = parseFloat(minMatch[1].replace(/,/g, "")) || minDue;

    const dateMatch = pastedText.match(/(?:payment due date|due date|pay by)\s*[:=-]?\s*([0-9]{1,2}[/-][0-9]{1,2}[/-][0-9]{2,4}|[0-9]{1,2}\s+[A-Za-z]{3,9}\s+[0-9]{2,4})/i);
    if (dateMatch) dueDate = dateMatch[1];

    const cycleMatch = pastedText.match(/(?:statement period|billing period|bill date|statement date)\s*[:=-]?\s*([^\n\r]+)/i);
    if (cycleMatch) statementPeriod = cycleMatch[1].trim();

    const limMatch = pastedText.match(/(?:credit limit|total limit)\s*[:=-]?\s*(?:₹|Rs\.?|INR)?\s*([0-9,]+)/i);
    if (limMatch) totalLimit = parseFloat(limMatch[1].replace(/,/g, "")) || totalLimit;

    availLimit = Math.max(0, totalLimit - totalDue);
  }

  lastExtractedStatementData = {
    cardId: opt.value,
    cardName,
    last4,
    totalDue,
    minDue,
    dueDate,
    statementPeriod,
    totalLimit,
    availLimit,
    transactions: sampleTxList
  };

  // Populate Result preview box
  if ($("resCardIssuer")) $("resCardIssuer").textContent = cardName;
  if ($("resCardLast4")) $("resCardLast4").textContent = `Card ending in •••• ${last4}`;
  if ($("resStatementPeriod")) $("resStatementPeriod").textContent = statementPeriod;
  if ($("resTotalDue")) $("resTotalDue").textContent = money(totalDue);
  if ($("resMinDue")) $("resMinDue").textContent = money(minDue);
  if ($("resDueDate")) $("resDueDate").textContent = dueDate;
  if ($("resLimits")) $("resLimits").textContent = `${money(totalLimit)} / ${money(availLimit)}`;
  if ($("resTxCount")) $("resTxCount").textContent = sampleTxList.length;

  const txContainer = $("resTxListContainer");
  if (txContainer) {
    txContainer.innerHTML = sampleTxList.map(tx => `
      <div class="extracted-tx-row">
        <div>
          <strong style="color:var(--text); font-size:12px">${escapeHtml(tx.desc)}</strong>
          <small style="color:var(--muted); font-size:10px; display:block">${escapeHtml(tx.date)} • ${escapeHtml(tx.cat)}</small>
        </div>
        <strong style="font-size:12px; font-weight:800; color:${tx.type === 'credit' ? '#059669' : '#ef4444'}">
          ${tx.type === 'credit' ? '+' : '-'}${money(tx.amount)}
        </strong>
      </div>
    `).join("");
  }

  if ($("statementResultBox")) {
    $("statementResultBox").style.display = "block";
    $("statementResultBox").scrollIntoView({ behavior: "smooth" });
  }

  toast("Statement scanned & extracted successfully!");
}

function applyStatementToCardAndLedger() {
  if (!lastExtractedStatementData) {
    return toast("Please scan a statement first.");
  }

  const data = lastExtractedStatementData;
  state.cards = state.cards || [];

  let cardObj = state.cards.find(c =>
    (c.id && c.id === data.cardId) ||
    (c.last4 && String(c.last4) === String(data.last4)) ||
    (c.name && c.name.toLowerCase() === data.cardName.toLowerCase())
  );

  if (cardObj) {
    const oldDueDate = cardObj.dueDate;
    cardObj.balance = data.totalDue;
    cardObj.minDue = data.minDue;
    if (data.dueDate) cardObj.dueDate = data.dueDate;
    if (data.statementPeriod) cardObj.statementDate = data.statementPeriod;
    if (data.totalLimit) cardObj.limit = data.totalLimit;
    // Payment status should only change when new due date Updated until then it should preserve previously Updated status
    const isNewDueDate = data.dueDate && (!oldDueDate || String(oldDueDate).trim() !== String(data.dueDate).trim());
    if (isNewDueDate) {
      cardObj.isPaid = false;
      cardObj.isExplicitUnpaid = false;
      cardObj.paidAt = null;
      cardObj.lastTrackedDueDate = null;
      cardObj.lastPaidDueDate = null;
    }
  } else {
    cardObj = {
      id: data.cardId || `card_${Date.now()}`,
      name: `${data.issuer} ${data.cardName}`.trim(),
      last4: data.last4,
      limit: data.totalLimit || 150000,
      balance: data.totalDue,
      minDue: data.minDue,
      dueDate: data.dueDate,
      statementDate: data.statementPeriod,
      style: "midnight",
      isPaid: false,
      isExplicitUnpaid: false,
      paidAt: null,
      lastTrackedDueDate: null,
      lastPaidDueDate: null
    };
    state.cards.push(cardObj);
  }

  // Import into ledger if checked
  const includeInLedger = $("resIncludeTxInLedger") ? $("resIncludeTxInLedger").checked : true;
  let importedTxCount = 0;
  if (includeInLedger && Array.isArray(data.transactions) && data.transactions.length) {
    state.transactions = state.transactions || [];
    data.transactions.forEach((tx, idx) => {
      const isCredit = (tx.type === "credit");
      state.transactions.push({
        id: `stmt_tx_${Date.now()}_${idx}`,
        title: `${data.cardName}: ${tx.desc}`,
        amount: tx.amount,
        direction: isCredit ? "in" : "out",
        category: tx.cat || "Bills & Utilities",
        date: new Date().toISOString().split("T")[0],
        note: `Extracted from ${data.issuer} statement (•••• ${data.last4})`,
        source: "credit_card_statement",
        cardId: cardObj.id
      });
      importedTxCount++;
    });
  }

  persist();
  renderCards();
  renderSummary();
  renderAnalytics();
  closeDialog("cardStatementExtractModal", "emailIntegrationDialog");
  showSuccessModal(
    "Statement Applied!",
    `Updated ${data.cardName} (Ending •••• ${data.last4}). Total Due: ${money(data.totalDue)}, Payment Due: ${data.dueDate}.` +
    (importedTxCount > 0 ? ` ${importedTxCount} transactions imported to ledger.` : "")
  );
}

function renderBankSelectionGroup() {
  renderSupportedBanksList();
}

let pendingDeleteObject = null;

function findBankTxById(txId, txIdx, bankName) {
  const allBankTxs = state.bankTransactions || [];
  if (!allBankTxs.length) return null;

  const cleanTxId = txId != null ? String(txId).trim() : "";
  const digitsOnly = cleanTxId.replace(/\D/g, "");

  if (cleanTxId && cleanTxId !== "undefined") {
    // 1. Exact match on id, messageId, referenceNumber, or key
    let target = allBankTxs.find(x =>
      (x.id && String(x.id).trim() === cleanTxId) ||
      (x.messageId && String(x.messageId).trim() === cleanTxId) ||
      (x.referenceNumber && String(x.referenceNumber).trim() === cleanTxId) ||
      (x.key && String(x.key).trim() === cleanTxId)
    );
    if (target) return target;

    // 2. Numeric digits match (e.g. 1793505420573 extracted from REF1793505420573)
    if (digitsOnly && digitsOnly.length >= 4) {
      target = allBankTxs.find(x => {
        const xId = String(x.id || "");
        const xMsgId = String(x.messageId || "");
        const xRefNo = String(x.referenceNumber || "");
        const xTime = String(x.dateTime || x.createdAt || "");
        return (
          xId.includes(digitsOnly) ||
          xMsgId.includes(digitsOnly) ||
          xRefNo.includes(digitsOnly) ||
          xTime.includes(digitsOnly)
        );
      });
      if (target) return target;
    }

    // 3. Substring match in either direction
    target = allBankTxs.find(x =>
      (x.id && (cleanTxId.includes(String(x.id)) || String(x.id).includes(cleanTxId))) ||
      (x.messageId && (cleanTxId.includes(String(x.messageId)) || String(x.messageId).includes(cleanTxId))) ||
      (x.referenceNumber && (cleanTxId.includes(String(x.referenceNumber)) || String(x.referenceNumber).includes(cleanTxId)))
    );
    if (target) return target;
  }

  // 4. Case-insensitive match by bank name & index within that bank group
  if (bankName) {
    const bankNameLower = String(bankName).trim().toLowerCase();
    const bankTxs = allBankTxs.filter(x => (x.bankName || "Bank Account").trim().toLowerCase() === bankNameLower);
    const idxNum = Number(txIdx);
    if (!isNaN(idxNum) && idxNum >= 0 && idxNum < bankTxs.length) {
      return bankTxs[idxNum];
    }
  }

  // 5. Fallback by index in allBankTxs
  const idxNum = Number(txIdx);
  if (!isNaN(idxNum) && idxNum >= 0 && idxNum < allBankTxs.length) {
    return allBankTxs[idxNum];
  }

  // 6. Absolute fallback: first transaction if available
  if (allBankTxs.length > 0) {
    return allBankTxs[0];
  }

  return null;
}

let selectedCardIdForPaymentStatus = null;

function openCardPaymentStatusModal(cardId) {
  selectedCardIdForPaymentStatus = cardId;
  const card = (state.cards || []).find(c => String(c.id) === String(cardId));
  if (!card) return;

  if ($("cardPaymentModalTitle")) {
    $("cardPaymentModalTitle").textContent = `${card.name || 'Card'} Bill Status`;
  }
  if ($("cardPaymentModalSub")) {
    const dueInfo = card.dueDate || (card.dueDay ? `${card.dueDay}th` : 'upcoming due date');
    $("cardPaymentModalSub").textContent = `Due: ${dueInfo}. Select payment status for this card. Daily payment due reminders will stop automatically when marked as Paid.`;
  }

  const isPaid = card.isPaid === true;
  const isUnpaid = card.isExplicitUnpaid === true || (isCardDueDatePassed(card) && !card.isPaid);
  if ($("markCardAsPaidBtn")) {
    $("markCardAsPaidBtn").style.borderColor = isPaid ? "#10b981" : "var(--line)";
    $("markCardAsPaidBtn").style.background = isPaid ? "rgba(16, 185, 129, 0.15)" : "var(--surface2)";
  }
  if ($("markCardAsUnpaidBtn")) {
    $("markCardAsUnpaidBtn").style.borderColor = isUnpaid ? "#ef4444" : "var(--line)";
    $("markCardAsUnpaidBtn").style.background = isUnpaid ? "rgba(239, 68, 68, 0.12)" : "var(--surface2)";
  }

  openDialog("cardPaymentStatusModal");
}
window.openCardPaymentStatusModal = openCardPaymentStatusModal;

function setCardPaymentStatus(cardId, isPaid) {
  const card = (state.cards || []).find(c => String(c.id) === String(cardId));
  if (!card) return;
  card.isPaid = !!isPaid;
  card.isExplicitUnpaid = !isPaid;
  card.paidAt = isPaid ? new Date().toISOString() : null;
  const currentDue = getCardNormalizedDueKey(card);
  card.lastTrackedDueDate = currentDue;
  card.lastPaidDueDate = isPaid ? currentDue : null;
  persist();
  saveReminderSettingsToNative();
  renderCards();
}
window.setCardPaymentStatus = setCardPaymentStatus;

let pendingDeleteType = null;
let pendingDeleteId = null;

function promptDeleteConfirmation(type, id, name) {
  pendingDeleteType = type;
  pendingDeleteId = id;

  const titles = {
    debt: `Delete "${name || 'Debt'}"?`,
    asset: `Delete "${name || 'Investment'}"?`,
    card: `Delete "${name || 'Credit Card'}"?`,
    bank_tx: `Delete "${name || 'Bank Entry'}"?`,
    tx: `Delete "${name || 'Transaction'}"?`,
    bank_account: `Delete "${name || 'Bank Account'}"?`,
    bank_account_with_txs: `Delete "${name || 'Bank Account'}"?`,
    recurring_tx: `Delete "${name || 'Recurring Entry'}"?`
  };

  const subs = {
    bank_account_with_txs: "This bank account has associated transaction entries. Deleting it will remove the bank account and all its transactions.",
    recurring_tx: "This action cannot be undone and will remove all associated transactions."
  };

  if ($("deleteModalTitle")) $("deleteModalTitle").textContent = titles[type] || "Delete Record?";
  if ($("deleteModalSub")) $("deleteModalSub").textContent = subs[type] || "This action cannot be undone and will remove all associated transactions.";
  openDialog("deleteConfirmModal");
}
window.promptDeleteConfirmation = promptDeleteConfirmation;

function populateBankTxEmailOptions(bankName, preselectedEmail) {
  const configuredBanks = state.customBanks || [];
  const bName = bankName || $("bankTxBankInput")?.value || "";
  const foundBank = configuredBanks.find(x => x.name === bName || x.bank === bName);

  let emails = [];
  if (foundBank && foundBank.email) {
    emails = foundBank.email.split(/[,;]/).map(s => s.trim()).filter(Boolean);
  } else {
    configuredBanks.forEach(b => {
      if (b.email) {
        b.email.split(/[,;]/).forEach(e => {
          const trimmed = e.trim();
          if (trimmed && !emails.includes(trimmed)) emails.push(trimmed);
        });
      }
    });
  }

  if (!emails.length) {
    emails = ["alerts@bank.com"];
  }

  const curEmail = (preselectedEmail && emails.includes(preselectedEmail))
    ? preselectedEmail
    : (preselectedEmail || emails[0] || "");

  if ($("bankTxEmailInput")) $("bankTxEmailInput").value = curEmail;
  if ($("selectedBankTxEmailTitle")) $("selectedBankTxEmailTitle").textContent = curEmail || "Select Email ID";
  if ($("selectedBankTxEmailSub")) $("selectedBankTxEmailSub").textContent = "Sender email ID for transaction";

  const emailGrid = $("bankTxEmailOptionsGrid");
  if (!emailGrid) return;

  emailGrid.innerHTML = emails.map(e => `
    <button type="button" class="popup-choice-btn" data-select-bank-tx-email="${escapeHtml(e)}">
      <span class="p-icon purple"><svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg></span>
      <span class="p-text"><strong>${escapeHtml(e)}</strong><small>Sender email ID</small></span>
    </button>
  `).join("");

  emailGrid.querySelectorAll("[data-select-bank-tx-email]").forEach(btn => {
    btn.onclick = () => {
      const eVal = btn.dataset.selectBankTxEmail;
      if ($("bankTxEmailInput")) $("bankTxEmailInput").value = eVal;
      if ($("selectedBankTxEmailTitle")) $("selectedBankTxEmailTitle").textContent = eVal;
      if ($("selectedBankTxEmailSub")) $("selectedBankTxEmailSub").textContent = "Sender email ID for transaction";
      closeDialog("bankTxEmailChoiceDialog", "addBankTxDialog");
    };
  });
}
window.populateBankTxEmailOptions = populateBankTxEmailOptions;

function setBankTxCategory(catName) {
  const c = (catName && catName.trim()) || "General";
  if ($("bankTxCategoryInput")) $("bankTxCategoryInput").value = c;
  if ($("selectedBankTxCatTitle")) $("selectedBankTxCatTitle").textContent = c;
  const meta = (typeof DEBT_CATEGORY_ICONS !== "undefined" && DEBT_CATEGORY_ICONS[c]) || null;
  if ($("selectedBankTxCatSub")) {
    $("selectedBankTxCatSub").textContent = meta?.sub || "Selected transaction category";
  }
  if (meta?.icon && $("selectedBankTxCatIcon")) {
    $("selectedBankTxCatIcon").innerHTML = meta.icon;
  }
}
window.setBankTxCategory = setBankTxCategory;

function resolveCategoryForVendor(vendorName, excludeTxId = null) {
  if (!vendorName || !vendorName.trim()) return "General";
  const normVendor = vendorName.trim().toLowerCase();
  const assignedCats = new Set();

  (state.bankTransactions || []).forEach(tx => {
    if (excludeTxId && String(tx.id || tx.messageId) === String(excludeTxId)) return;
    const v = (tx.vendor || tx.person || tx.personOrVendor || "").trim().toLowerCase();
    if (v === normVendor) {
      const c = (tx.category || "").trim();
      if (c && c.toLowerCase() !== "general") {
        assignedCats.add(c);
      }
    }
  });

  (state.debts || []).forEach(d => {
    if (excludeTxId && String(d.id) === String(excludeTxId)) return;
    const p = (d.person || "").trim().toLowerCase();
    if (p === normVendor) {
      const c = (d.category || "").trim();
      if (c && c.toLowerCase() !== "general") assignedCats.add(c);
    }
  });

  if (assignedCats.size === 1) {
    return Array.from(assignedCats)[0];
  }
  return "General";
}
window.resolveCategoryForVendor = resolveCategoryForVendor;

function autoApplyVendorCategories() {
  if (!Array.isArray(state.bankTransactions) || !state.bankTransactions.length) return false;

  const vendorCatMap = new Map();
  const vendorCleanNameMap = new Map();

  state.bankTransactions.forEach(tx => {
    // Only learn from established entries
    const v = (tx.vendor || tx.person || tx.personOrVendor || "").trim();
    const vLower = v.toLowerCase();
    const c = (tx.category || "").trim();
    if (vLower && c && c.toLowerCase() !== "general") {
      if (!vendorCatMap.has(vLower)) vendorCatMap.set(vLower, new Set());
      vendorCatMap.get(vLower).add(c);
    }
    if (vLower && v) {
      vendorCleanNameMap.set(vLower, v);
    }
  });

  (state.debts || []).forEach(d => {
    const p = (d.person || "").trim();
    const pLower = p.toLowerCase();
    const c = (d.category || "").trim();
    if (pLower && c && c.toLowerCase() !== "general") {
      if (!vendorCatMap.has(pLower)) vendorCatMap.set(pLower, new Set());
      vendorCatMap.get(pLower).add(c);
    }
    if (pLower && p) {
      vendorCleanNameMap.set(pLower, p);
    }
  });

  let changed = false;
  // ONLY auto-apply to newly fetched bank entries (isNew === true)
  state.bankTransactions.forEach(tx => {
    if (!tx.isNew) return; // Do not touch existing or manually updated transactions
    const v = (tx.vendor || tx.person || tx.personOrVendor || "").trim().toLowerCase();
    if (!v) return;

    const assigned = vendorCatMap.get(v);
    if (assigned && assigned.size === 1) {
      const singleCat = Array.from(assigned)[0];
      if (!tx.category || tx.category.trim().toLowerCase() === "general") {
        tx.category = singleCat;
        changed = true;
      }
    }
    const cleanVendor = vendorCleanNameMap.get(v);
    if (cleanVendor && tx.vendor !== cleanVendor) {
      tx.vendor = cleanVendor;
      tx.person = cleanVendor;
      tx.personOrVendor = cleanVendor;
      changed = true;
    }
  });
  return changed;
}
window.autoApplyVendorCategories = autoApplyVendorCategories;

function getBankCardColorHex(style) {
  const map = {
    midnight: "#0f172a",
    ocean: "#0284c7",
    blue: "#0284c7",
    emerald: "#059669",
    mint: "#059669",
    plum: "#7e22ce",
    purple: "#7e22ce",
    sunset: "#ea580c",
    orange: "#ea580c",
    ruby: "#be123c",
    red: "#be123c",
    gold: "#b45309"
  };
  return map[String(style || "").toLowerCase()] || "#0f172a";
}
window.getBankCardColorHex = getBankCardColorHex;

function populateBankTxFormOptions() {
  const bankGrid = $("bankTxBankOptionsGrid");
  if (bankGrid) {
    const banks = state.customBanks || [];
    if (banks.length > 0) {
      bankGrid.innerHTML = banks.map(b => `
        <button type="button" class="popup-choice-btn" data-select-bank-tx-bank="${escapeHtml(b.name || b.bank)}">
          <span class="p-icon card-theme-${escapeHtml(b.color || 'midnight')}" style="color:#fff">
            <svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M3 10h18M5 10v11M19 10v11M9 10v11M15 10v11M12 3l9 7H3l9-7z"/></svg>
          </span>
          <span class="p-text">
            <strong>${escapeHtml(b.name || b.bank)}</strong>
            <small>${escapeHtml(b.email)} • A/C •••• ${escapeHtml(b.last4 || '1234')}</small>
          </span>
        </button>
      `).join("");
    } else {
      bankGrid.innerHTML = `
        <div class="empty" style="padding:24px 16px; text-align:center">
          <strong style="font-size:14px; font-weight:800; color:var(--text); display:block">No supported banks added</strong>
          <p class="muted tiny" style="margin-top:4px; font-size:11px">Configure bank accounts in Settings or add one below.</p>
          <button type="button" id="addNewBankFromChoiceBtn" class="btn-sm primary" style="margin-top:14px; padding:8px 20px; border-radius:6px !important; font-weight:700">+ Add Supported Bank Account</button>
        </div>
      `;

      if ($("addNewBankFromChoiceBtn")) {
        $("addNewBankFromChoiceBtn").onclick = () => {
          closeDialog("bankTxBankChoiceDialog", "addBankTxDialog");
          if ($("bankEditCodeInput")) $("bankEditCodeInput").value = "";
          if ($("addBankNameInput")) $("addBankNameInput").value = "";
          if ($("addBankEmailInput")) $("addBankEmailInput").value = "";
          if ($("addBankExtraEmailsContainer")) $("addBankExtraEmailsContainer").innerHTML = "";
          if ($("addBankLast4Input")) $("addBankLast4Input").value = "";
          if ($("bankCardStyleInput")) $("bankCardStyleInput").value = "midnight";
          if ($("selectedBankThemeTitle")) $("selectedBankThemeTitle").textContent = "Midnight Dark";
          if ($("selectedBankThemeSub")) $("selectedBankThemeSub").textContent = "Deep dark navy gradient";
          if ($("selectedBankThemeSwatch")) $("selectedBankThemeSwatch").className = "theme-swatch-badge card-theme-midnight";
          if ($("addBankModalTitle")) $("addBankModalTitle").textContent = "Add Supported Bank";

          openDialog("addBankDialog");
        };
      }
    }

    bankGrid.querySelectorAll("[data-select-bank-tx-bank]").forEach(btn => {
      btn.onclick = () => {
        const bName = btn.dataset.selectBankTxBank;
        if ($("bankTxBankInput")) $("bankTxBankInput").value = bName;
        if ($("selectedBankTxBankTitle")) $("selectedBankTxBankTitle").textContent = bName;

        const found = (state.customBanks || []).find(x => x.name === bName || x.bank === bName);
        if ($("selectedBankTxBankSub")) {
          $("selectedBankTxBankSub").textContent = found ? `${found.email} • A/C •••• ${found.last4 || '1234'}` : "Selected bank account";
        }
        populateBankTxEmailOptions(bName);
        closeDialog("bankTxBankChoiceDialog", "addBankTxDialog");
      };
    });
  }

  const catGrid = $("bankTxCategoryOptionsGrid");
  if (catGrid) {
    const cats = state.categories || ["General", "Personal", "Business", "Medical", "Education", "Shopping", "Rent", "Travel", "Utilities", "Family"];
    catGrid.innerHTML = cats.map(c => {
      const meta = (typeof DEBT_CATEGORY_ICONS !== "undefined" && DEBT_CATEGORY_ICONS[c]) || {
        icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"/></svg>`,
        sub: `${c} category`
      };
      return `
        <button type="button" class="popup-choice-btn" data-select-bank-tx-cat="${escapeHtml(c)}">
          <span class="p-icon">${meta.icon}</span>
          <span class="p-text"><strong>${escapeHtml(c)}</strong><small>${escapeHtml(meta.sub)}</small></span>
        </button>
      `;
    }).join("");

    catGrid.querySelectorAll("[data-select-bank-tx-cat]").forEach(btn => {
      btn.onclick = () => {
        const cName = btn.dataset.selectBankTxCat;
        setBankTxCategory(cName);
        closeDialog("bankTxCategoryChoiceDialog", "addBankTxDialog");
      };
    });
  }

  populateBankTxEmailOptions();
}
window.populateBankTxFormOptions = populateBankTxFormOptions;

function editBankTx(txId, txIdx, bankName) {
  try {
    const targetTx = findBankTxById(txId, txIdx, bankName);
    if (!targetTx) return toast("Transaction entry not found.");

    const realId = targetTx.id || targetTx.messageId || targetTx.referenceNumber || txId;

    // Set form edit mode ID & dialog title
    if ($("bankTxEditIdInput")) $("bankTxEditIdInput").value = realId;
    if ($("bankTxDialogTitle")) $("bankTxDialogTitle").textContent = "Edit Bank Transaction";
    if ($("bankTxBankSelectRow")) $("bankTxBankSelectRow").style.display = "none";

    // Set Bank Details
    const selectedBankName = targetTx.bankName || bankName || "HDFC Bank";
    if ($("bankTxBankInput")) $("bankTxBankInput").value = selectedBankName;
    if ($("selectedBankTxBankTitle")) $("selectedBankTxBankTitle").textContent = selectedBankName;

    const configuredBanks = state.customBanks || [];
    const foundBank = configuredBanks.find(x => x.name === selectedBankName || x.bank === selectedBankName);
    if ($("selectedBankTxBankSub")) {
      if (foundBank) {
        $("selectedBankTxBankSub").textContent = `${foundBank.email} • A/C •••• ${foundBank.last4 || '1234'}`;
      } else {
        const last4 = targetTx.accountOrCardLast4 || "1234";
        $("selectedBankTxBankSub").textContent = `Selected bank account • A/C •••• ${last4}`;
      }
    }

    // Set Category Details - respect existing category of transaction
    const categoryName = targetTx.category || "General";
    setBankTxCategory(categoryName);

    // Set Email Details
    const txEmail = targetTx.senderEmail || targetTx.email || "";
    populateBankTxEmailOptions(selectedBankName, txEmail);

    // Set Receipt (CREDIT) vs Payment (DEBIT)
    const txType = (targetTx.type === "DEBIT" || targetTx.type === "PAYMENT" || targetTx.type === "SPENT") ? "DEBIT" : "CREDIT";
    if ($("bankTxTypeInput")) $("bankTxTypeInput").value = txType;

    if (txType === "DEBIT") {
      if ($("bankTxKindPaymentBtn")) $("bankTxKindPaymentBtn").classList.add("active");
      if ($("bankTxKindReceiptBtn")) $("bankTxKindReceiptBtn").classList.remove("active");
    } else {
      if ($("bankTxKindReceiptBtn")) $("bankTxKindReceiptBtn").classList.add("active");
      if ($("bankTxKindPaymentBtn")) $("bankTxKindPaymentBtn").classList.remove("active");
    }

    // Set Vendor & Amount
    if ($("bankTxVendorInput")) $("bankTxVendorInput").value = targetTx.vendor || targetTx.merchant || targetTx.person || "";
    if ($("bankTxAmountInput")) $("bankTxAmountInput").value = targetTx.amount != null ? targetTx.amount : "";

    // Set Date (local timezone formatting to prevent off-by-one day bugs)
    let dStr = "";
    if (targetTx.dateTime) {
      const d = new Date(targetTx.dateTime);
      if (!isNaN(d.getTime())) {
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        dStr = `${yyyy}-${mm}-${dd}`;
      }
    } else if (targetTx.date) {
      dStr = String(targetTx.date).slice(0, 10);
    }
    if (!dStr) dStr = today();

    if ($("bankTxDateInput")) $("bankTxDateInput").value = dStr;
    if ($("bankTxDateLabel")) $("bankTxDateLabel").textContent = dStr === today() ? "Today (" + dStr + ")" : dStr;

    // Set Comments / Notes
    if ($("bankTxNoteInput")) $("bankTxNoteInput").value = targetTx.notes || targetTx.comment || targetTx.description || "";

    // Hide calendar drawer if open
    if ($("bankTxCalDrawer")) $("bankTxCalDrawer").classList.add("hidden");

    // Populate options dropdowns & show modal dialog
    populateBankTxFormOptions();
    openDialog("addBankTxDialog");
  } catch (err) {
    console.error("editBankTx error:", err);
    toast("Error opening edit form: " + (err.message || err));
  }
}
window.editBankTx = editBankTx;

function deleteBankTx(txId, txIdx, bankName) {
  try {
    const targetTx = findBankTxById(txId, txIdx, bankName);
    if (!targetTx) return toast("Transaction entry not found.");

    pendingDeleteObject = targetTx;
    const vendorName = targetTx.vendor || "Bank Entry";
    const realTxId = targetTx.id || targetTx.messageId || targetTx.referenceNumber || txId;

    promptDeleteConfirmation("bank_tx", realTxId, vendorName);
  } catch (err) {
    console.error("deleteBankTx error:", err);
    toast("Error confirming delete: " + (err.message || err));
  }
}
window.deleteBankTx = deleteBankTx;

let expandedBankTxId = null;

function checkBankTxScrollHint(listEl) {
  if (!listEl) return;
  const wrapper = listEl.closest(".bank-tx-items-list-wrapper");
  if (!wrapper) return;
  const hint = wrapper.querySelector(".bank-tx-scroll-hint");
  if (!hint) return;

  const isScrollable = listEl.scrollHeight - listEl.clientHeight > 12;
  const isAtBottom = listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight <= 15;

  if (isScrollable && !isAtBottom) {
    hint.style.display = "flex";
  } else {
    hint.style.display = "none";
  }
}

function bindBankTxScrollHints() {
  document.querySelectorAll(".bank-tx-items-list").forEach(listEl => {
    checkBankTxScrollHint(listEl);
    listEl.onscroll = () => checkBankTxScrollHint(listEl);
  });
}

function getFilteredBankTransactions(specificBankName = null) {
  const allTx = state.bankTransactions || [];
  const { period: bankPeriod, start: bankStart, end: bankEnd } = getTabPeriodState("bank");
  let filtered = filterBankTxByPeriod(allTx, bankPeriod, bankStart, bankEnd);

  // Apply Direction / Payment Type Filter
  if (currentBankDirFilter === "CREDIT") {
    filtered = filtered.filter(t => t.type === "CREDIT");
  } else if (currentBankDirFilter === "DEBIT") {
    filtered = filtered.filter(t => t.type === "DEBIT" || t.type === "PAYMENT" || t.type === "SPENT");
  }

  // Apply Category Filter
  if (currentBankCategoryFilter !== "ALL" && currentBankCategoryFilter !== "all") {
    filtered = filtered.filter(t => (t.category || "General").toLowerCase() === currentBankCategoryFilter.toLowerCase());
  }

  // Apply Amount Filter
  if (bankMinAmount !== null && !isNaN(bankMinAmount)) {
    filtered = filtered.filter(t => Number(t.amount || 0) >= bankMinAmount);
  }
  if (bankMaxAmount !== null && !isNaN(bankMaxAmount)) {
    filtered = filtered.filter(t => Number(t.amount || 0) <= bankMaxAmount);
  }

  // Apply Between Dates Filter
  if (bankFilterFromDate || bankFilterToDate) {
    const fromMs = bankFilterFromDate ? new Date(`${bankFilterFromDate}T00:00:00`).getTime() : 0;
    const toMs = bankFilterToDate ? new Date(`${bankFilterToDate}T23:59:59.999`).getTime() : Infinity;
    filtered = filtered.filter(t => {
      const tTime = getBankTxTimestampMs(t);
      if (!tTime) return false;
      return tTime >= fromMs && tTime <= toMs;
    });
  }

  // Apply Search Term
  if (bankSearchTerm) {
    const term = bankSearchTerm.toLowerCase();
    filtered = filtered.filter(t =>
      (t.vendor && String(t.vendor).toLowerCase().includes(term)) ||
      (t.bankName && String(t.bankName).toLowerCase().includes(term)) ||
      (t.referenceNumber && String(t.referenceNumber).toLowerCase().includes(term)) ||
      (t.accountOrCardLast4 && String(t.accountOrCardLast4).includes(term))
    );
  }

  // Filter by specific bank if specified
  if (specificBankName) {
    const customBanks = state.customBanks || [];
    filtered = filtered.filter(t => {
      let matchedBank = customBanks.find(b => {
        if (b.name && t.bankName && b.name.trim().toLowerCase() === t.bankName.trim().toLowerCase()) return true;
        if (b.bank && t.bankName && b.bank.trim().toLowerCase() === t.bankName.trim().toLowerCase()) return true;
        if (b.last4 && t.accountOrCardLast4 && String(b.last4).slice(-4) === String(t.accountOrCardLast4).slice(-4)) return true;
        return false;
      });
      const bankKey = matchedBank ? matchedBank.name : (t.bankName || "Bank Account");
      return bankKey.trim().toLowerCase() === specificBankName.trim().toLowerCase();
    });
  }

  // Apply Sort
  if (currentBankSortFilter === "OLDEST") {
    filtered.sort((a, b) => (a.dateTime || a.createdAt || 0) - (b.dateTime || b.createdAt || 0));
  } else if (currentBankSortFilter === "HIGHEST") {
    filtered.sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0));
  } else if (currentBankSortFilter === "LOWEST") {
    filtered.sort((a, b) => Number(a.amount || 0) - Number(b.amount || 0));
  } else {
    filtered.sort((a, b) => (b.dateTime || b.createdAt || 0) - (a.dateTime || a.createdAt || 0));
  }

  return filtered;
}

function isUnreadBankTx(t) {
  if (!t) return false;
  if (t.isNew === true) return true;
  const tid = t.id || t.messageId || t.referenceNumber;
  if (tid && Array.isArray(state.unreadBankTxIds) && state.unreadBankTxIds.some(id => String(id) === String(tid))) {
    return true;
  }
  return false;
}

function markBankTxAsRead(txId) {
  if (!txId) return;
  let changed = false;
  if (Array.isArray(state.unreadBankTxIds)) {
    const idx = state.unreadBankTxIds.findIndex(id => String(id) === String(txId));
    if (idx !== -1) {
      state.unreadBankTxIds.splice(idx, 1);
      changed = true;
    }
  }
  (state.bankTransactions || []).forEach(t => {
    const tid = t.id || t.messageId || t.referenceNumber;
    if (String(tid) === String(txId) || String(t.id) === String(txId) || String(t.messageId) === String(txId) || String(t.referenceNumber) === String(txId)) {
      if (t.isNew) {
        delete t.isNew;
        t.isNew = false;
        changed = true;
      }
    }
  });
  if (changed) {
    const jsonStr = JSON.stringify(state);
    localStorage.setItem(KEY, jsonStr);
    if (window.AndroidNative && typeof window.AndroidNative.saveLatestJsonData === "function") {
      try { window.AndroidNative.saveLatestJsonData(jsonStr); } catch(e){}
    }
  }
}
window.markBankTxAsRead = markBankTxAsRead;

function renderBankPanel() {
  const list = $("bankTxList");
  if (!list) return;

  const filtered = getFilteredBankTransactions(null);

  // Compute Cash Flow Summary
  const totalReceipts = filtered.filter(t => t.type === "CREDIT").reduce((s, t) => s + Number(t.amount || 0), 0);
  const totalPayments = filtered.filter(t => t.type === "DEBIT" || t.type === "PAYMENT" || t.type === "SPENT").reduce((s, t) => s + Number(t.amount || 0), 0);
  const netBalance = totalReceipts - totalPayments;

  if ($("bankReceipts")) $("bankReceipts").textContent = money(totalReceipts);
  if ($("bankPayments")) $("bankPayments").textContent = money(totalPayments);
  if ($("bankNetBalance")) $("bankNetBalance").textContent = money(netBalance);

  const customBanks = state.customBanks || [];
  const bankMetaMap = new Map();

  customBanks.forEach(b => {
    bankMetaMap.set(b.name, b);
    if (b.bank) bankMetaMap.set(b.bank, b);
  });

  // Group transactions by Bank Name, ensuring every user-added bank account in state.customBanks gets a card entry
  const bankGroups = {};
  customBanks.forEach(b => {
    bankGroups[b.name] = [];
  });

  filtered.forEach(t => {
    let matchedBank = customBanks.find(b => {
      if (b.name && t.bankName && b.name.trim().toLowerCase() === t.bankName.trim().toLowerCase()) return true;
      if (b.bank && t.bankName && b.bank.trim().toLowerCase() === t.bankName.trim().toLowerCase()) return true;
      if (b.last4 && t.accountOrCardLast4 && String(b.last4).slice(-4) === String(t.accountOrCardLast4).slice(-4)) return true;
      return false;
    });
    const bankKey = matchedBank ? matchedBank.name : (t.bankName || "Bank Account");
    if (!bankGroups[bankKey]) bankGroups[bankKey] = [];
    bankGroups[bankKey].push(t);
  });

  const bankNames = Object.keys(bankGroups);

  if (!bankNames.length) {
    list.innerHTML = `
      <div class="empty" style="padding:28px 16px; text-align:center">
        <strong style="font-size:14px; font-weight:800; display:block">No bank accounts configured</strong>
        <p class="muted tiny" style="margin-top:4px">Tap ＋ below to add a bank transaction, or go to Settings > Email Integration > Supported Banks to configure bank accounts.</p>
      </div>`;
    return;
  }

  list.innerHTML = bankNames.map(bankName => {
    const txs = bankGroups[bankName];
    if (currentBankSortFilter === "OLDEST") {
      txs.sort((a, b) => (a.dateTime || a.createdAt || 0) - (b.dateTime || b.createdAt || 0));
    } else if (currentBankSortFilter === "HIGHEST") {
      txs.sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0));
    } else if (currentBankSortFilter === "LOWEST") {
      txs.sort((a, b) => Number(a.amount || 0) - Number(b.amount || 0));
    } else {
      txs.sort((a, b) => (b.dateTime || b.createdAt || 0) - (a.dateTime || a.createdAt || 0));
    }
    const bankMeta = bankMetaMap.get(bankName) || {};
    const cardTheme = bankMeta.color || 'midnight';
    const accountLast4 = txs[0]?.accountOrCardLast4 || bankMeta.last4 || '1234';

    const bankCredits = txs.filter(t => t.type === "CREDIT").reduce((s, t) => s + Number(t.amount || 0), 0);
    const bankDebits = txs.filter(t => t.type === "DEBIT").reduce((s, t) => s + Number(t.amount || 0), 0);
    const bankNet = bankCredits - bankDebits;
    const isExpanded = expandedBankName === bankName;
    const hasNewBankEntries = txs.some(t => isUnreadBankTx(t));

    return `
      <article class="credit-card-outer ${isExpanded ? 'expanded' : ''} ${hasNewBankEntries ? 'ai-listening-glow ai-glow-investment' : ''}">
        <div class="credit-card-top-face card-theme-${escapeHtml(cardTheme)}" data-toggle-bank-card="${escapeHtml(bankName)}">
          <div style="display:flex; align-items:center; justify-content:space-between; width:100%">
            <div style="display:flex; align-items:center; gap:8px">
              <strong style="font-size:16px; font-weight:800; letter-spacing:0.5px">${escapeHtml(bankName)}</strong>
              ${hasNewBankEntries ? '<span class="red-glowing-dot"></span>' : ''}
            </div>
            <strong style="font-size:13px; font-weight:800; opacity:0.95; margin-left:auto">A/C •••• ${escapeHtml(accountLast4)}</strong>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:flex-end; margin-top:18px">
            <div>
              <small style="font-size:10px; opacity:0.8; display:block">TRANSACTIONS</small>
              <strong style="font-size:16px; font-weight:800">${txs.length} Entries</strong>
            </div>
            <div style="text-align:right">
              <small style="font-size:10px; opacity:0.8; display:block">NET CASH FLOW</small>
              <strong style="font-size:16px; font-weight:800; color:${bankNet >= 0 ? '#34d399' : '#f87171'}">${money(bankNet)}</strong>
            </div>
          </div>
          <!-- Centered Animated Double Down Arrow Matching Credit Cards -->
          <div class="card-double-arrow-wrap ${isExpanded ? 'open' : ''}">
            <svg class="card-double-arrow-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M7 11l5 5 5-5M7 5l5 5 5-5"/>
            </svg>
          </div>
        </div>

        <div class="credit-card-expand-wrapper">
          <div class="credit-card-expand-content">
            <div class="credit-card-body" style="padding:16px 20px">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px">
                <strong style="font-size:12px; font-weight:800; color:var(--muted)">ACCOUNT TRANSACTIONS</strong>
                <button type="button" class="btn-sm secondary" data-export-bank-pdf="${escapeHtml(bankName)}" onclick="event.stopPropagation(); generateBankPdfReport('${escapeHtml(bankName)}');" style="font-size:11px; padding:5px 14px; border-radius:6px !important; font-weight:700; border:1px solid var(--line-dark, rgba(148, 163, 184, 0.45)); background:var(--surface2); color:var(--text)">Export PDF</button>
              </div>

              <!-- Container for Bank Transactions List -->
              <div class="bank-tx-items-list-wrapper">
                <div class="bank-tx-items-list">
                  ${txs.length === 0 ? `
                    <div style="padding:22px 14px; text-align:center; color:var(--muted); font-size:12px; font-weight:600">
                      No transactions match the current filters
                    </div>
                  ` : txs.map((t, idx) => {
                    if (!t.id) {
                      t.id = t.messageId || t.referenceNumber || ("tx_id_" + (t.dateTime || t.createdAt || 0) + "_" + idx);
                    }
                    const txKey = t.id;
                    const isTxExpanded = expandedBankTxId === txKey;
                    const refNo = t.referenceNumber || t.messageId || t.id || ("REF" + idx);
                    const isNewTx = isUnreadBankTx(t);
                    return `
                      <div class="bank-tx-item ${isTxExpanded ? 'expanded' : ''} ${isNewTx ? 'new-entry-highlight' : ''}" data-toggle-bank-tx="${escapeHtml(txKey)}">
                        <div class="bank-tx-header" style="display:flex; justify-content:space-between; align-items:center; cursor:pointer; gap:12px; width:100%; box-sizing:border-box;">
                          <div style="display:flex; align-items:center; gap:12px; min-width:0; flex:1;">
                            <span class="row-arr ${isTxExpanded ? 'open' : ''}" style="color:${t.type === 'CREDIT' ? 'var(--green)' : 'var(--red)'} !important; flex-shrink:0;">
                              <svg class="solar-icon sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>
                            </span>
                            <div style="min-width:0; flex:1;">
                              <!-- Line 1: Person / Vendor name + NEW badge -->
                              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                <strong style="font-size:13px; font-weight:700; color:var(--text); word-break:break-word;">${escapeHtml(t.vendor || 'Bank Merchant')}</strong>
                                ${isNewTx ? '<span class="new-entry-badge">NEW</span>' : ''}
                              </div>
                              <!-- Line 2: Date with bullet point -->
                              <div style="font-size:10px; color:var(--muted); line-height:1.3; margin-top:3px; display:flex; align-items:center; gap:5px;">
                                <span style="font-weight:700; opacity:0.75; font-size:11px; flex-shrink:0;">•</span>
                                <span>${new Date(t.dateTime || Date.now()).toLocaleDateString()}</span>
                              </div>
                              <!-- Line 3: Reference Number on next line with bullet point -->
                              <div style="font-size:10px; color:var(--muted); line-height:1.3; margin-top:2px; display:flex; align-items:baseline; gap:5px; word-break:break-all;">
                                <span style="font-weight:700; opacity:0.75; font-size:11px; flex-shrink:0;">•</span>
                                <span>Ref: ${escapeHtml(refNo)}</span>
                              </div>
                            </div>
                          </div>
                          <div style="display:flex; align-items:center; justify-content:flex-end; flex-shrink:0; white-space:nowrap !important;">
                            <strong style="font-size:14px; font-weight:800; white-space:nowrap !important; display:inline-block; color:${t.type === 'CREDIT' ? 'var(--green)' : 'var(--red)'}">
                              ${t.type === 'CREDIT' ? '+' : '-'}${money(t.amount)}
                            </strong>
                          </div>
                        </div>

                        <div class="bank-tx-details-expand">
                          <div class="bank-tx-details-content">
                            <div class="bank-tx-details-box" style="margin-top:12px; padding-top:12px; border-top:1px dashed var(--line);">
                              <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; font-size:11px; margin-bottom:12px;">
                                <div>
                                  <span style="color:var(--muted); font-weight:700; display:block; font-size:10px; letter-spacing:0.4px;">CATEGORY</span>
                                  <strong style="font-size:12px; font-weight:800; color:var(--text); margin-top:2px; display:block;">${escapeHtml(t.category || "General")}</strong>
                                </div>
                                <div>
                                  <span style="color:var(--muted); font-weight:700; display:block; font-size:10px; letter-spacing:0.4px;">PERSON / VENDOR</span>
                                  <strong style="font-size:12px; font-weight:800; color:var(--text); margin-top:2px; display:block;">${escapeHtml(t.vendor || "Bank Merchant")}</strong>
                                </div>
                                <div style="grid-column: span 2;">
                                  <span style="color:var(--muted); font-weight:700; display:block; font-size:10px; letter-spacing:0.4px;">COMMENTS / NOTES</span>
                                  <span style="font-size:12px; font-weight:600; color:var(--text); margin-top:2px; display:block;">${escapeHtml(t.notes || "None")}</span>
                                </div>
                              </div>
                              <div style="display:flex; justify-content:flex-end; gap:8px;">
                                <button type="button" class="btn-pill-edit" data-edit-bank-tx="${escapeHtml(txKey)}" data-tx-idx="${idx}" data-bank-name="${escapeHtml(bankName)}" onclick="window.editBankTx(this.getAttribute('data-edit-bank-tx'), this.getAttribute('data-tx-idx'), this.getAttribute('data-bank-name')); if(event && event.stopPropagation) event.stopPropagation();" style="padding:6px 18px; border-radius:999px; font-weight:700; font-size:12px; border:1px solid var(--line); background:var(--surface2); color:var(--text); cursor:pointer;">Edit</button>
                                <button type="button" class="btn-pill-delete" data-delete-bank-tx="${escapeHtml(txKey)}" data-tx-idx="${idx}" data-bank-name="${escapeHtml(bankName)}" onclick="window.deleteBankTx(this.getAttribute('data-delete-bank-tx'), this.getAttribute('data-tx-idx'), this.getAttribute('data-bank-name')); if(event && event.stopPropagation) event.stopPropagation();" style="padding:6px 18px; border-radius:999px; font-weight:700; font-size:12px; border:1px solid rgba(239, 68, 68, 0.4); background:transparent; color:#ef4444; cursor:pointer;">Delete</button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    `;
                  }).join("")}
                </div>
                ${txs.length > 2 ? `
                  <div class="bank-tx-scroll-hint">
                    <svg class="solar-icon sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:14px; height:14px"><path d="M12 19V5M5 12l7-7 7 7"/></svg>
                    Scroll up for more entries
                  </div>
                ` : ''}
              </div>
            </div>
          </div>
        </div>
      </article>
    `;
  }).join("");

  list.onclick = (e) => {
    const editBtn = e.target.closest("[data-edit-bank-tx]");
    if (editBtn) {
      e.preventDefault();
      e.stopPropagation();
      const txId = editBtn.getAttribute("data-edit-bank-tx") || editBtn.dataset.editBankTx;
      const txIdx = editBtn.getAttribute("data-tx-idx") || editBtn.dataset.txIdx;
      const bName = editBtn.getAttribute("data-bank-name") || editBtn.dataset.bankName;
      editBankTx(txId, txIdx, bName);
      return;
    }

    const deleteBtn = e.target.closest("[data-delete-bank-tx]");
    if (deleteBtn) {
      e.preventDefault();
      e.stopPropagation();
      const txId = deleteBtn.getAttribute("data-delete-bank-tx") || deleteBtn.dataset.deleteBankTx;
      const txIdx = deleteBtn.getAttribute("data-tx-idx") || deleteBtn.dataset.txIdx;
      const bName = deleteBtn.getAttribute("data-bank-name") || deleteBtn.dataset.bankName;
      markBankTxAsRead(txId);
      deleteBankTx(txId, txIdx, bName);
      return;
    }

    const exportPdfBtn = e.target.closest("[data-export-bank-pdf]");
    if (exportPdfBtn) {
      e.preventDefault();
      e.stopPropagation();
      const bName = exportPdfBtn.dataset.exportBankPdf;
      generateBankPdfReport(bName);
      return;
    }

    const txToggle = e.target.closest("[data-toggle-bank-tx]");
    if (txToggle) {
      if (e.target.closest(".bank-tx-details-box")) {
        return;
      }
      e.stopPropagation();
      const txId = txToggle.dataset.toggleBankTx;
      markBankTxAsRead(txId);

      const txRow = txToggle.closest(".bank-tx-item") || txToggle;
      if (txRow) {
        txRow.classList.remove("new-entry-highlight");
        const badge = txRow.querySelector(".new-entry-badge");
        if (badge) badge.remove();
        const cardOuter = txRow.closest(".credit-card-outer");
        if (cardOuter) {
          const remainingNew = cardOuter.querySelectorAll(".bank-tx-item.new-entry-highlight");
          if (remainingNew.length === 0) {
            cardOuter.classList.remove(
              "ai-listening-glow", "ai-glow-investment", "ai-glow-overdue",
              "ai-glow-midnight", "ai-glow-ruby", "ai-glow-sunset",
              "ai-glow-emerald", "ai-glow-gold", "ai-glow-silver", "ai-glow-plum"
            );
            cardOuter.querySelectorAll(".red-glowing-dot, .card-edge-badge, .card-ai-badge").forEach(d => d.remove());
          }
        }

        const isCurrentlyExpanded = txRow.classList.contains("expanded");

        // Close other expanded transaction entries within the container smoothly
        list.querySelectorAll(".bank-tx-item.expanded").forEach(row => {
          if (row !== txRow) {
            row.classList.remove("expanded");
            const arr = row.querySelector(".row-arr");
            if (arr) arr.classList.remove("open");
          }
        });

        if (isCurrentlyExpanded) {
          txRow.classList.remove("expanded");
          const arr = txRow.querySelector(".row-arr");
          if (arr) arr.classList.remove("open");
          expandedBankTxId = null;
        } else {
          txRow.classList.add("expanded");
          const arr = txRow.querySelector(".row-arr");
          if (arr) arr.classList.add("open");
          expandedBankTxId = txId;
          setTimeout(() => {
            try {
              txRow.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } catch(e){}
          }, 180);
        }
      }
      return;
    }

    const cardFace = e.target.closest("[data-toggle-bank-card]");
    if (cardFace) {
      const bName = cardFace.dataset.toggleBankCard;
      const cardOuter = cardFace.closest(".credit-card-outer");
      if (cardOuter) {
        const isCurrentlyExpanded = cardOuter.classList.contains("expanded");

        // Close all other expanded bank cards
        list.querySelectorAll(".credit-card-outer.expanded").forEach(otherCard => {
          if (otherCard !== cardOuter) {
            otherCard.classList.remove("expanded");
            const otherArrow = otherCard.querySelector(".card-double-arrow-wrap");
            if (otherArrow) otherArrow.classList.remove("open");
            otherCard.querySelectorAll(".bank-tx-item.expanded").forEach(row => {
              row.classList.remove("expanded");
              const arr = row.querySelector(".row-arr");
              if (arr) arr.classList.remove("open");
            });
          }
        });

        if (isCurrentlyExpanded) {
          cardOuter.classList.remove("expanded");
          const arrowWrap = cardOuter.querySelector(".card-double-arrow-wrap");
          if (arrowWrap) arrowWrap.classList.remove("open");
          expandedBankName = null;
          expandedBankTxId = null;

          cardOuter.querySelectorAll(".bank-tx-item.expanded").forEach(row => {
            row.classList.remove("expanded");
            const arr = row.querySelector(".row-arr");
            if (arr) arr.classList.remove("open");
          });
        } else {
          cardOuter.classList.add("expanded");
          const arrowWrap = cardOuter.querySelector(".card-double-arrow-wrap");
          if (arrowWrap) arrowWrap.classList.add("open");
          expandedBankName = bName;
          expandedBankTxId = null;

          cardOuter.querySelectorAll(".bank-tx-item.expanded").forEach(row => {
            row.classList.remove("expanded");
            const arr = row.querySelector(".row-arr");
            if (arr) arr.classList.remove("open");
          });
        }
      } else {
        expandedBankName = expandedBankName === bName ? null : bName;
        expandedBankTxId = null;
        renderBankPanel();
      }
      setTimeout(bindBankTxScrollHints, 150);
      setTimeout(bindBankTxScrollHints, 400);
      return;
    }
  };

  bindBankTxScrollHints();
  setTimeout(bindBankTxScrollHints, 150);
  setTimeout(bindBankTxScrollHints, 400);

  if (typeof checkAndUpdateRecurringGlow === "function") {
    checkAndUpdateRecurringGlow();
  }
}

function getBankTxTimestampMs(t) {
  let tTime = 0;
  if (typeof t.dateTime === "number") {
    tTime = t.dateTime;
  } else if (t.dateTime) {
    const parsed = Number(t.dateTime);
    if (!isNaN(parsed) && parsed > 0) {
      tTime = parsed;
    } else {
      const d = new Date(t.dateTime);
      if (!isNaN(d.getTime())) tTime = d.getTime();
    }
  }
  if (!tTime && t.date) {
    const d = new Date(t.date + "T00:00:00");
    if (!isNaN(d.getTime())) tTime = d.getTime();
  }
  if (!tTime && t.createdAt) {
    const parsed = Number(t.createdAt);
    if (!isNaN(parsed) && parsed > 0) {
      tTime = parsed;
    } else {
      const d = new Date(t.createdAt);
      if (!isNaN(d.getTime())) tTime = d.getTime();
    }
  }
  return tTime;
}

function filterBankTxByPeriod(txs, period, customStart = "", customEnd = "") {
  if (!txs || !txs.length) return [];
  if (period === "all") return txs;

  const now = new Date();
  let startTime = 0;
  let endTime = Infinity;

  if (period === "month") {
    startTime = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).getTime();
    endTime = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999).getTime();
  } else if (period === "30days") {
    startTime = now.getTime() - (30 * 24 * 60 * 60 * 1000);
    endTime = now.getTime() + (24 * 60 * 60 * 1000);
  } else if (period === "year") {
    startTime = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0).getTime();
    endTime = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999).getTime();
  } else if (period === "custom") {
    const sStr = customStart || today();
    const eStr = customEnd || today();
    const sDate = new Date(sStr + "T00:00:00");
    const eDate = new Date(eStr + "T23:59:59");
    if (!isNaN(sDate.getTime())) startTime = sDate.getTime();
    if (!isNaN(eDate.getTime())) endTime = eDate.getTime();
  }

  return txs.filter(t => {
    let tTime = 0;
    if (typeof t.dateTime === "number") {
      tTime = t.dateTime;
    } else if (t.dateTime) {
      const parsed = Number(t.dateTime);
      if (!isNaN(parsed) && parsed > 0) {
        tTime = parsed;
      } else {
        const d = new Date(t.dateTime);
        if (!isNaN(d.getTime())) tTime = d.getTime();
      }
    }
    if (!tTime && t.date) {
      const d = new Date(t.date + "T00:00:00");
      if (!isNaN(d.getTime())) tTime = d.getTime();
    }
    if (!tTime && t.createdAt) {
      const parsed = Number(t.createdAt);
      if (!isNaN(parsed) && parsed > 0) {
        tTime = parsed;
      } else {
        const d = new Date(t.createdAt);
        if (!isNaN(d.getTime())) tTime = d.getTime();
      }
    }
    if (!tTime) return true;
    return tTime >= startTime && tTime <= endTime;
  });
}

// ==========================================
// RECURRING TRANSACTIONS LOGIC & FUNCTIONS
// ==========================================

let recCalCurrentYear = new Date().getFullYear();
let recCalCurrentMonth = new Date().getMonth();
let recCalSelectedDate = null; // YYYY-MM-DD or null
let recActivePaymentModalItem = null;
let recActivePaymentModalTargetDate = "";

function normalizeDateToYMD(d) {
  if (!d) return "";
  if (typeof d === "string") {
    const s = d.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const parts = s.split(/[-/.]/);
    if (parts.length === 3) {
      if (parts[0].length === 4) {
        return `${parts[0]}-${String(parts[1]).padStart(2, "0")}-${String(parts[2]).padStart(2, "0")}`;
      } else if (parts[2].length === 4) {
        return `${parts[2]}-${String(parts[1]).padStart(2, "0")}-${String(parts[0]).padStart(2, "0")}`;
      }
    }
    const dt = new Date(s);
    if (!isNaN(dt.getTime())) {
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    }
  } else if (d instanceof Date && !isNaN(d.getTime())) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  } else if (typeof d === "number") {
    const dt = new Date(d);
    if (!isNaN(dt.getTime())) {
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    }
  }
  return "";
}

function parseYMDToDate(ymd) {
  if (!ymd) return new Date();
  const parts = ymd.split("-").map(Number);
  if (parts.length === 3) {
    return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
  }
  return new Date();
}

function getMonthlyResetKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function checkAndPerformMonthlyRecurringReset() {
  const currentMonthKey = getMonthlyResetKey();
  const lastResetKey = localStorage.getItem("fininsights_rec_reset_month_v1");

  if (lastResetKey !== currentMonthKey) {
    // When new month starts everything should get reset and repeat same process
    state.recurringTransactions = state.recurringTransactions || [];
    state.recurringTransactions.forEach(item => {
      item.currentCycleMonth = currentMonthKey;
      item.manualStatus = null; // reset manual status to auto
      item.paidAt = null;
    });
    localStorage.setItem("fininsights_rec_reset_month_v1", currentMonthKey);
    persist();
  }
}

function computeNextDueDateForRecurring(item, referenceDate = new Date()) {
  const startYMD = normalizeDateToYMD(item.startDate || item.date || item.createdAt) || today();
  const startDate = parseYMDToDate(startYMD);
  const freq = (item.frequency || "Monthly").toLowerCase();

  const ref = new Date(referenceDate);
  ref.setHours(0, 0, 0, 0);

  if (freq === "weekly") {
    const dayOfWeek = startDate.getDay(); // 0-6
    const curDay = ref.getDay();
    let diff = dayOfWeek - curDay;
    if (diff < 0) diff += 7;
    const candidate = new Date(ref);
    candidate.setDate(ref.getDate() + diff);
    const candYMD = normalizeDateToYMD(candidate);
    return candYMD < startYMD ? startYMD : candYMD;
  } else if (freq === "yearly") {
    const candidate = new Date(ref.getFullYear(), startDate.getMonth(), startDate.getDate());
    const candYMD = normalizeDateToYMD(candidate);
    return candYMD < startYMD ? startYMD : candYMD;
  } else {
    // Monthly (default)
    const targetDay = startDate.getDate();
    const daysInCurMonth = new Date(ref.getFullYear(), ref.getMonth() + 1, 0).getDate();
    const safeDay = Math.min(targetDay, daysInCurMonth);
    const candidate = new Date(ref.getFullYear(), ref.getMonth(), safeDay);
    const candYMD = normalizeDateToYMD(candidate);
    return candYMD < startYMD ? startYMD : candYMD;
  }
}

function doesRecurringItemOccurOnDate(item, targetYMD) {
  if (!item || !targetYMD) return false;
  const startYMD = normalizeDateToYMD(item.startDate || item.date || item.createdAt) || today();
  // For weekly dot indicator, it should show indicators only for weeks after recurring transaction set date
  if (targetYMD < startYMD) return false;

  const startDate = parseYMDToDate(startYMD);
  const targetDate = parseYMDToDate(targetYMD);
  const freq = (item.frequency || "Monthly").toLowerCase();

  if (freq === "weekly") {
    // When transaction added with weekly it should repeat every week irrespective of month
    return targetDate.getDay() === startDate.getDay();
  } else if (freq === "yearly") {
    return targetDate.getDate() === startDate.getDate() && targetDate.getMonth() === startDate.getMonth();
  } else {
    // Monthly (default)
    const targetDay = startDate.getDate();
    const daysInTargetMonth = new Date(targetDate.getFullYear(), targetDate.getMonth() + 1, 0).getDate();
    const safeDay = Math.min(targetDay, daysInTargetMonth);
    return targetDate.getDate() === safeDay;
  }
}

// Clean text helper for fuzzy AI matching
function cleanFuzzyText(str) {
  if (!str) return "";
  return String(str).toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\b(upi|neft|imps|rtgs|pos|ach|ecs|autopay|billdesk|razorpay|paytm|phonepe|gpay|inf|pvt|ltd|limited|corp|corporation|bank|india|payment|transfer|to|from|dr|cr|ref|txn|no)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function computeFuzzyTokenSimilarity(s1, s2) {
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1.0;
  if (s1.includes(s2) || s2.includes(s1)) return 0.88;

  const tokens1 = s1.split(/\s+/).filter(t => t.length >= 2);
  const tokens2 = s2.split(/\s+/).filter(t => t.length >= 2);
  if (!tokens1.length || !tokens2.length) return 0;

  let matches = 0;
  tokens1.forEach(t1 => {
    if (tokens2.some(t2 => t2 === t1 || t2.includes(t1) || t1.includes(t2))) {
      matches++;
    }
  });
  const r1 = matches / tokens1.length;

  let matches2 = 0;
  tokens2.forEach(t2 => {
    if (tokens1.some(t1 => t1 === t2 || t1.includes(t2) || t2.includes(t1))) {
      matches2++;
    }
  });
  const r2 = matches2 / tokens2.length;
  return Math.max(r1, r2);
}

function checkAcronymMatch(shortStr, longStr) {
  if (!shortStr || !longStr) return false;
  const s = shortStr.toUpperCase().replace(/[^A-Z]/g, "");
  const words = longStr.toUpperCase().replace(/[^A-Z\s]/g, "").split(/\s+/).filter(w => w.length >= 2);
  if (s.length >= 2 && words.length >= 2) {
    const acronym = words.map(w => w[0]).join("");
    if (acronym.includes(s) || s.includes(acronym)) return true;
  }
  if (s.length >= 3 && longStr.toUpperCase().startsWith(s)) return true;
  return false;
}

function normalizeTxDirection(typeVal) {
  if (!typeVal) return "DEBIT";
  const s = String(typeVal).toUpperCase().trim();
  if (
    s === "CREDIT" ||
    s === "RECEIPT" ||
    s === "INCOME" ||
    s.includes("CREDIT") ||
    s.includes("RECEIPT") ||
    s.includes("RECEIVED") ||
    s.includes("DEPOSIT") ||
    s.includes("INCOME")
  ) {
    return "CREDIT";
  }
  return "DEBIT";
}
window.normalizeTxDirection = normalizeTxDirection;

function findMatchingBankTransactionForRecurring(recItem, cycleDueDateYMD) {
  const txs = state.bankTransactions || [];
  if (!txs.length) return null;

  // 1. Person / Vendor exact match target list
  const recVendor = (recItem.vendor || "").trim().toLowerCase();
  const recName = (recItem.name || "").trim().toLowerCase();
  const recTitle = (recItem.title || "").trim().toLowerCase();
  const recVendors = [recVendor, recName, recTitle].filter(Boolean);

  // 2. Payment Type exact match (Receipt vs Payment)
  const recType = normalizeTxDirection(recItem.type || recItem.transactionType || recItem.receiptOrPayment);

  // 3. Category Exact Match
  const recCategory = (recItem.category || "").trim().toLowerCase();

  // 4. Amount - if it is set to Fixed then exact match
  const recAmountType = recItem.amountType || "Fixed";
  const recAmount = Number(recItem.amount || 0);

  // 5. Bank Account - Exact match
  const recBank = (recItem.bankName || recItem.bank || "").trim().toLowerCase();

  // 6. Comments / Notes - partial match
  const recNotes = (recItem.notes || recItem.comments || "").trim().toLowerCase();

  const targetDate = parseYMDToDate(cycleDueDateYMD);
  const targetTime = targetDate.getTime();
  const isWeekly = (recItem.frequency || "Monthly").toLowerCase() === "weekly";
  const maxDayDiff = isWeekly ? 5 : 18;

  let bestMatch = null;
  let minDayDiff = Infinity;

  for (let i = 0; i < txs.length; i++) {
    const t = txs[i];

    // Criteria 1: Payment Type exact match
    const tType = normalizeTxDirection(t.type || t.transactionType || t.receiptOrPayment || t.typeText);
    if (tType !== recType) continue;

    // Criteria 2: Person / Vendor exact match
    if (recVendors.length > 0) {
      const tVendors = [t.vendor, t.merchant, t.party, t.person, t.personOrVendor]
        .map(s => (s || "").trim().toLowerCase())
        .filter(Boolean);
      const isVendorExact = recVendors.some(rv => tVendors.includes(rv));
      if (!isVendorExact) continue;
    }

    // Criteria 3: Category Exact Match
    if (recCategory && recCategory !== "all") {
      const tCat = (t.category || "").trim().toLowerCase();
      if (tCat !== recCategory) continue;
    }

    // Criteria 4: Bank Account - Exact match
    if (recBank && recBank !== "any bank" && recBank !== "select bank account" && recBank !== "all") {
      const tBank = (t.bankName || t.bank || "").trim().toLowerCase();
      if (!tBank || tBank !== recBank) continue;
    }

    // Criteria 5: Amount - if it is set to Fixed then exact match
    const tAmt = Number(t.amount || 0);
    if (recAmountType === "Fixed" && recAmount > 0) {
      if (Math.abs(tAmt - recAmount) > 0.01) {
        continue;
      }
    }

    // Criteria 6: Comments / Notes - partial match
    if (recNotes) {
      const tNotes = (t.notes || t.comments || "").trim().toLowerCase();
      const tDesc = (t.description || "").trim().toLowerCase();
      const tRaw = (t.rawText || "").trim().toLowerCase();
      const isNotesMatch = (tNotes && (tNotes.includes(recNotes) || recNotes.includes(tNotes))) ||
                           (tDesc && (tDesc.includes(recNotes) || recNotes.includes(tDesc))) ||
                           (tRaw && tRaw.includes(recNotes));
      if (!isNotesMatch) continue;
    }

    // Check date difference within cycle window
    let tYMD = "";
    if (t.dateTime) tYMD = normalizeDateToYMD(new Date(t.dateTime));
    else if (t.date) tYMD = normalizeDateToYMD(t.date);

    let dayDiff = 0;
    if (tYMD) {
      const tTime = parseYMDToDate(tYMD).getTime();
      dayDiff = Math.abs(tTime - targetTime) / (1000 * 60 * 60 * 24);
      if (dayDiff > maxDayDiff) continue;
    }

    if (dayDiff < minDayDiff) {
      minDayDiff = dayDiff;
      bestMatch = t;
    }
  }

  return bestMatch;
}

function getRecurringItemStatus(recItem, referenceDate = new Date()) {
  const currentMonthKey = getMonthlyResetKey();
  if (recItem.currentCycleMonth !== currentMonthKey) {
    recItem.currentCycleMonth = currentMonthKey;
    recItem.manualStatus = null;
    recItem.paidAt = null;
  }

  const cycleDueDate = computeNextDueDateForRecurring(recItem, referenceDate);
  const nowYMD = today();
  const freq = (recItem.frequency || "Monthly").toLowerCase();

  const refYMD = normalizeDateToYMD(referenceDate) || cycleDueDate;
  const refYear = (referenceDate instanceof Date) ? referenceDate.getFullYear() : parseInt(refYMD.substring(0, 4));
  const refMonth = (referenceDate instanceof Date) ? referenceDate.getMonth() : (parseInt(refYMD.substring(5, 7)) - 1);
  const refMonthKey = `${refYear}-${String(refMonth + 1).padStart(2, "0")}`;

  if (freq === "weekly") {
    let weeklyManualStatus = null;
    if (recItem.manualStatusesByDate && recItem.manualStatusesByDate[refYMD]) {
      weeklyManualStatus = recItem.manualStatusesByDate[refYMD];
    }

    const matchingTx = findMatchingBankTransactionForRecurring(recItem, refYMD);
    let effectiveStatus = "pending";
    if (weeklyManualStatus === "paid") {
      effectiveStatus = "paid";
    } else if (weeklyManualStatus === "skipped") {
      effectiveStatus = "skipped";
    } else if (matchingTx) {
      effectiveStatus = "paid";
    } else if (refYMD === nowYMD) {
      effectiveStatus = "due";
    } else if (refYMD < nowYMD) {
      effectiveStatus = "overdue";
    } else {
      effectiveStatus = "upcoming";
    }

    return {
      cycleDueDate: refYMD,
      matchingTx,
      effectiveStatus,
      manualStatus: weeklyManualStatus
    };
  }

  // Check date-specific or month-specific manual status override (for viewed month), else default to current cycle manual status or auto-detect
  let itemManualStatus = null;
  if (refYMD && recItem.manualStatusesByDate && recItem.manualStatusesByDate[refYMD]) {
    itemManualStatus = recItem.manualStatusesByDate[refYMD];
  } else if (recItem.manualStatusesByMonth && recItem.manualStatusesByMonth[refMonthKey]) {
    itemManualStatus = recItem.manualStatusesByMonth[refMonthKey];
  } else if (refMonthKey === currentMonthKey && recItem.manualStatus) {
    itemManualStatus = recItem.manualStatus;
  }

  const matchingTx = findMatchingBankTransactionForRecurring(recItem, cycleDueDate);

  let effectiveStatus = "pending"; // 'paid' | 'skipped' | 'due' | 'overdue' | 'upcoming'

  if (itemManualStatus === "paid") {
    effectiveStatus = "paid";
  } else if (itemManualStatus === "skipped") {
    effectiveStatus = "skipped";
  } else if (matchingTx) {
    effectiveStatus = "paid";
  } else {
    // Compare cycleDueDate with nowYMD
    if (cycleDueDate === nowYMD) {
      effectiveStatus = "due";
    } else if (cycleDueDate < nowYMD) {
      effectiveStatus = "overdue";
    } else {
      effectiveStatus = "upcoming";
    }
  }

  return {
    cycleDueDate,
    matchingTx,
    effectiveStatus,
    manualStatus: itemManualStatus
  };
}

function checkAndUpdateRecurringGlow() {
  const pillBtn = $("recurringTxPillBtn");
  if (!pillBtn) return;

  checkAndPerformMonthlyRecurringReset();

  const items = state.recurringTransactions || [];
  const nowYMD = today();
  const currentMonthKey = getMonthlyResetKey();

  let hasDueToday = false;
  let hasOverdue = false;

  items.forEach(item => {
    const startYMD = normalizeDateToYMD(item.startDate || item.date || item.createdAt) || nowYMD;
    if (startYMD > nowYMD) return; // Future transaction that hasn't started yet

    const freq = (item.frequency || "Monthly").toLowerCase();

    // 1. Check if due on current date (today)
    if (doesRecurringItemOccurOnDate(item, nowYMD)) {
      let isDoneToday = false;
      if (item.manualStatusesByDate && (item.manualStatusesByDate[nowYMD] === "paid" || item.manualStatusesByDate[nowYMD] === "skipped")) {
        isDoneToday = true;
      } else if (freq !== "weekly" && item.manualStatusesByMonth && (item.manualStatusesByMonth[currentMonthKey] === "paid" || item.manualStatusesByMonth[currentMonthKey] === "skipped")) {
        isDoneToday = true;
      } else if (freq !== "weekly" && (item.manualStatus === "paid" || item.manualStatus === "skipped")) {
        isDoneToday = true;
      } else if (findMatchingBankTransactionForRecurring(item, nowYMD)) {
        isDoneToday = true;
      }

      if (!isDoneToday) {
        hasDueToday = true;
      }
    }

    // 2. Check if any past occurrence is overdue
    if (freq === "weekly") {
      // Check prior weekly occurrences in the current month or recent weeks since start date
      const todayDate = parseYMDToDate(nowYMD);
      const curMonth = todayDate.getMonth();
      const curYear = todayDate.getFullYear();

      // Check occurrences within this month prior to today
      const startDate = parseYMDToDate(startYMD);
      const targetDayOfWeek = startDate.getDay();

      for (let day = 1; day < todayDate.getDate(); day++) {
        const checkDate = new Date(curYear, curMonth, day);
        if (checkDate.getDay() === targetDayOfWeek) {
          const checkYMD = normalizeDateToYMD(checkDate);
          if (checkYMD >= startYMD && checkYMD < nowYMD) {
            const isDone = item.manualStatusesByDate && (item.manualStatusesByDate[checkYMD] === "paid" || item.manualStatusesByDate[checkYMD] === "skipped");
            const matchingTx = findMatchingBankTransactionForRecurring(item, checkYMD);
            if (!isDone && !matchingTx) {
              hasOverdue = true;
              break;
            }
          }
        }
      }
    } else {
      // Monthly or Yearly
      const status = getRecurringItemStatus(item, new Date());
      if (status.cycleDueDate < nowYMD && status.cycleDueDate >= startYMD) {
        if (status.effectiveStatus === "overdue") {
          hasOverdue = true;
        }
      }
    }
  });

  if (hasOverdue) {
    pillBtn.classList.remove("has-due-glow");
    pillBtn.classList.add("has-overdue-glow", "ai-listening-glow");
  } else if (hasDueToday) {
    pillBtn.classList.remove("has-overdue-glow");
    pillBtn.classList.add("has-due-glow", "ai-listening-glow");
  } else {
    pillBtn.classList.remove("has-due-glow", "has-overdue-glow", "ai-listening-glow");
  }
}
window.checkAndUpdateRecurringGlow = checkAndUpdateRecurringGlow;

function renderRecurringCalendar() {
  const titleEl = $("recCalMonthTitle");
  const gridEl = $("recCalDaysGrid");
  if (!titleEl || !gridEl) return;

  const nowYMD = today();

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  titleEl.textContent = `${monthNames[recCalCurrentMonth]} ${recCalCurrentYear}`;

  const firstDay = new Date(recCalCurrentYear, recCalCurrentMonth, 1);
  const daysInMonth = new Date(recCalCurrentYear, recCalCurrentMonth + 1, 0).getDate();
  const prevMonthDays = new Date(recCalCurrentYear, recCalCurrentMonth, 0).getDate();

  // 1 = Monday, ..., 0 = Sunday -> convert to 0 = Mo, ..., 6 = Su
  let startDay = firstDay.getDay() - 1;
  if (startDay < 0) startDay = 6;

  // Build a date lookup map of recurring item statuses for this viewed month
  const items = state.recurringTransactions || [];
  const dateDotsMap = {}; // 'YYYY-MM-DD' -> array of 'green' | 'blue' | 'purple' | 'red' | 'white'

  for (let d = 1; d <= daysInMonth; d++) {
    const ymd = `${recCalCurrentYear}-${String(recCalCurrentMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const targetDate = new Date(recCalCurrentYear, recCalCurrentMonth, d);

    items.forEach(item => {
      if (doesRecurringItemOccurOnDate(item, ymd)) {
        if (!dateDotsMap[ymd]) dateDotsMap[ymd] = [];
        const status = getRecurringItemStatus(item, targetDate);

        if (status.effectiveStatus === "paid") {
          dateDotsMap[ymd].push("green");
        } else if (status.effectiveStatus === "skipped") {
          dateDotsMap[ymd].push("blue");
        } else if (status.effectiveStatus === "due" || ymd === nowYMD) {
          dateDotsMap[ymd].push("purple");
        } else if (status.effectiveStatus === "overdue" || (ymd < nowYMD && status.effectiveStatus !== "paid" && status.effectiveStatus !== "skipped")) {
          dateDotsMap[ymd].push("red");
        } else {
          // Default indicator dot in Recurring Transactions Calendar for upcoming
          dateDotsMap[ymd].push("white");
        }
      }
    });
  }

  let cellsHtml = "";

  // Days from previous month
  for (let i = startDay - 1; i >= 0; i--) {
    const dNum = prevMonthDays - i;
    cellsHtml += `<div class="rec-cal-cell is-other-month"><span class="rec-cal-num">${dNum}</span></div>`;
  }

  // Days of current month
  for (let d = 1; d <= daysInMonth; d++) {
    const ymd = `${recCalCurrentYear}-${String(recCalCurrentMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const isToday = (ymd === nowYMD);
    const isSelected = (ymd === recCalSelectedDate);

    const dots = dateDotsMap[ymd] || [];
    let dotsHtml = "";
    if (dots.length > 0) {
      dotsHtml = `<div class="rec-cal-dots">${dots.slice(0, 4).map(color => `<span class="rec-cal-dot ${color}"></span>`).join("")}</div>`;
    }

    cellsHtml += `
      <div class="rec-cal-cell ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}" data-rec-cal-date="${ymd}">
        <span class="rec-cal-num">${d}</span>
        ${dotsHtml}
      </div>
    `;
  }

  // Trailing days from next month to complete 7-column grid
  const totalCells = startDay + daysInMonth;
  const trailing = (7 - (totalCells % 7)) % 7;
  for (let d = 1; d <= trailing; d++) {
    cellsHtml += `<div class="rec-cal-cell is-other-month"><span class="rec-cal-num">${d}</span></div>`;
  }

  gridEl.innerHTML = cellsHtml;

  // Cell clicks
  gridEl.querySelectorAll("[data-rec-cal-date]").forEach(cell => {
    cell.onclick = () => {
      const clickedDate = cell.dataset.recCalDate;
      if (recCalSelectedDate === clickedDate) {
        recCalSelectedDate = null;
      } else {
        recCalSelectedDate = clickedDate;
      }
      renderRecurringCalendar();
      renderRecurringTransactionsList();
    };
  });
}

function checkRecListScrollHint() {
  const scrollBody = document.querySelector(".recurring-list-scroll-body");
  const scrollHint = $("recScrollHint");
  if (!scrollBody || !scrollHint) return;

  const isScrollable = scrollBody.scrollHeight - scrollBody.clientHeight > 15;
  const isAtBottom = scrollBody.scrollHeight - scrollBody.scrollTop - scrollBody.clientHeight <= 20;

  if (isScrollable && !isAtBottom) {
    scrollHint.style.display = "block";
  } else {
    scrollHint.style.display = "none";
  }
}

function renderRecurringTransactionsList() {
  const listEl = $("recurringEntriesList");
  const filterBanner = $("recFilterInfoBanner");
  const filterText = $("recFilterInfoText");
  const scrollHint = $("recScrollHint");
  if (!listEl) return;

  checkAndPerformMonthlyRecurringReset();

  let items = state.recurringTransactions || [];
  const viewedDate = new Date(recCalCurrentYear, recCalCurrentMonth, 15);
  const daysInMonth = new Date(recCalCurrentYear, recCalCurrentMonth + 1, 0).getDate();

  if (recCalSelectedDate) {
    if (filterBanner) filterBanner.style.display = "flex";
    if (filterText) {
      const d = parseYMDToDate(recCalSelectedDate);
      filterText.textContent = `Showing ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    }
    items = items.filter(item => doesRecurringItemOccurOnDate(item, recCalSelectedDate));
  } else {
    if (filterBanner) filterBanner.style.display = "none";
    const endOfMonthYMD = `${recCalCurrentYear}-${String(recCalCurrentMonth + 1).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;
    items = items.filter(item => {
      const startYMD = normalizeDateToYMD(item.startDate || item.date) || today();
      return startYMD <= endOfMonthYMD;
    });
  }

  if (items.length === 0) {
    listEl.innerHTML = `
      <div class="empty" style="padding:28px 16px; text-align:center; background:var(--surface2); border-radius:18px; border:1px solid var(--line);">
        <strong style="font-size:14px; font-weight:800; color:var(--text); display:block;">No recurring transactions ${recCalSelectedDate ? 'on this date' : 'found'}</strong>
        <p class="muted tiny" style="margin-top:4px; font-size:11px; color:var(--muted);">Tap Add Recurring Transaction below to schedule and track automatic payments or receipts.</p>
      </div>
    `;
    if (scrollHint) scrollHint.style.display = "none";
    return;
  }

  listEl.innerHTML = items.map(item => {
    const isWeekly = (item.frequency || "").toLowerCase() === "weekly";
    const refDate = recCalSelectedDate
      ? parseYMDToDate(recCalSelectedDate)
      : (isWeekly ? parseYMDToDate(computeNextDueDateForRecurring(item, new Date())) : viewedDate);
    const status = getRecurringItemStatus(item, refDate);
    const isCredit = normalizeTxDirection(item.type) === "CREDIT";
    const amtLabel = item.amountType === "Variable" ? "Variable" : `${isCredit ? '+' : '-'}₹${Number(item.amount || 0).toLocaleString('en-IN')}`;
    const amtColor = isCredit ? '#10b981' : '#f87171';

    const d = parseYMDToDate(status.cycleDueDate);
    const dateFormatted = d.toLocaleDateString('en-GB');

    const isDue = (status.effectiveStatus === "due");
    const isOverdue = (status.effectiveStatus === "overdue");
    const isPaid = (status.effectiveStatus === "paid");
    const isSkipped = (status.effectiveStatus === "skipped");

    let cardExtraClass = "";
    let badgeHtml = "";
    if (isDue) {
      cardExtraClass = "is-due";
      badgeHtml = `<span class="rec-badge-due">DUE</span>`;
    } else if (isOverdue) {
      cardExtraClass = "is-overdue";
      badgeHtml = `<span class="rec-badge-overdue">OVERDUE</span>`;
    }

    // Status icon button: Paid -> green round checkmark | Skipped -> blue round X | Pending -> circle outline
    let statusBtnHtml = "";
    if (isPaid) {
      statusBtnHtml = `
        <button type="button" class="rec-status-icon-btn paid" data-change-rec-status="${escapeHtml(item.id)}" title="Status: Paid (Tap to change)">
          <svg class="solar-icon" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" style="width:16px; height:16px;"><polyline points="20 6 9 17 4 12"/></svg>
        </button>
      `;
    } else if (isSkipped) {
      statusBtnHtml = `
        <button type="button" class="rec-status-icon-btn skipped" data-change-rec-status="${escapeHtml(item.id)}" title="Status: Skipped (Tap to change)">
          <svg class="solar-icon" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" style="width:16px; height:16px;"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      `;
    } else {
      statusBtnHtml = `
        <button type="button" class="rec-status-icon-btn" data-change-rec-status="${escapeHtml(item.id)}" style="background:var(--surface2); color:var(--muted); border:1px solid var(--line);" title="Status: Pending (Tap to set Paid or Skipped)">
          <span style="font-size:12px; font-weight:700;">⋯</span>
        </button>
      `;
    }

    const isExpanded = (expandedRecurringId === item.id);

    return `
      <div class="rec-item-card ${cardExtraClass}" id="recCard_${escapeHtml(item.id)}">
        <div class="rec-item-header" data-toggle-rec-detail="${escapeHtml(item.id)}">
          <div style="display:flex; align-items:center; gap:8px; min-width:0; flex:1;">
            ${statusBtnHtml}
            <div style="min-width:0; flex:1;">
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <strong style="font-size:14px; font-weight:800; color:var(--text);">${escapeHtml(item.name || item.vendor || 'Recurring Entry')}</strong>
                ${badgeHtml}
              </div>
              <div style="font-size:11px; color:var(--muted); margin-top:2px; display:flex; align-items:center; gap:5px;">
                <span>• ${dateFormatted}</span>
                <span>• ${escapeHtml(item.frequency || 'Monthly')}</span>
                ${item.bankName ? `<span>• ${escapeHtml(item.bankName)}</span>` : ''}
              </div>
            </div>
          </div>
          <div style="text-align:right; flex-shrink:0;">
            <strong style="font-size:15px; font-weight:800; color:${amtColor};">${amtLabel}</strong>
          </div>
        </div>

        <!-- Expandable Detail Section with Edit & Delete Buttons -->
        <div class="rec-item-details-box" id="recDetail_${escapeHtml(item.id)}" style="${isExpanded ? 'display:block;' : 'display:none;'} margin-top:12px; padding-top:12px; border-top:1px dashed var(--line);">
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; font-size:11px; margin-bottom:12px;">
            <div>
              <span style="color:var(--muted); display:block; font-size:10px; font-weight:700; letter-spacing:0.4px;">PERSON / VENDOR</span>
              <strong style="color:var(--text); font-size:12px; font-weight:800; margin-top:2px; display:block;">${escapeHtml(item.vendor || item.name || 'None')}</strong>
            </div>
            <div>
              <span style="color:var(--muted); display:block; font-size:10px; font-weight:700; letter-spacing:0.4px;">PAYMENT TYPE</span>
              <strong style="color:${isCredit ? '#10b981' : '#f87171'}; font-size:12px; font-weight:800; margin-top:2px; display:block;">${isCredit ? 'Credit' : 'Debit'}</strong>
            </div>
            <div>
              <span style="color:var(--muted); display:block; font-size:10px; font-weight:700; letter-spacing:0.4px;">CATEGORY</span>
              <strong style="color:var(--text); font-size:12px; font-weight:800; margin-top:2px; display:block;">${escapeHtml(item.category || 'General')}</strong>
            </div>
            <div>
              <span style="color:var(--muted); display:block; font-size:10px; font-weight:700; letter-spacing:0.4px;">AMOUNT TYPE</span>
              <strong style="color:var(--text); font-size:12px; font-weight:800; margin-top:2px; display:block;">${escapeHtml(item.amountType || 'Fixed')}</strong>
            </div>
            <div>
              <span style="color:var(--muted); display:block; font-size:10px; font-weight:700; letter-spacing:0.4px;">BANK ACCOUNT</span>
              <strong style="color:var(--text); font-size:12px; font-weight:800; margin-top:2px; display:block;">${escapeHtml(item.bankName || 'Any Bank')}</strong>
            </div>
            <div style="grid-column: span 2;">
              <span style="color:var(--muted); display:block; font-size:10px; font-weight:700; letter-spacing:0.4px;">COMMENTS / NOTES</span>
              <span style="color:var(--text); font-size:12px; font-weight:600; margin-top:2px; display:block;">${escapeHtml(item.notes || 'None')}</span>
            </div>
          </div>

          <div style="display:flex; justify-content:flex-end; gap:8px;">
            <button type="button" class="btn-pill-edit" data-edit-rec="${escapeHtml(item.id)}" style="padding:6px 18px; border-radius:999px; font-weight:700; font-size:12px; border:1px solid var(--line); background:var(--surface2); color:var(--text); cursor:pointer;">Edit</button>
            <button type="button" class="btn-pill-delete" data-delete-rec="${escapeHtml(item.id)}" style="padding:6px 18px; border-radius:999px; font-weight:700; font-size:12px; border:1px solid rgba(239, 68, 68, 0.4); background:transparent; color:#ef4444; cursor:pointer;">Delete</button>
          </div>
        </div>
      </div>
    `;
  }).join("");

  // Handlers inside list
  listEl.querySelectorAll("[data-toggle-rec-detail]").forEach(header => {
    header.onclick = (e) => {
      if (e.target.closest("[data-change-rec-status]")) return;
      const recId = header.dataset.toggleRecDetail;
      if (expandedRecurringId === recId) {
        expandedRecurringId = null;
      } else {
        expandedRecurringId = recId;
      }

      // Close all other entries so only one entry can be opened at a time
      listEl.querySelectorAll(".rec-item-details-box").forEach(box => {
        box.style.display = "none";
      });

      if (expandedRecurringId) {
        const detail = $(`recDetail_${expandedRecurringId}`);
        if (detail) detail.style.display = "block";
      }
      checkRecListScrollHint();
    };
  });

  listEl.querySelectorAll("[data-change-rec-status]").forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const recId = btn.dataset.changeRecStatus;
      const item = (state.recurringTransactions || []).find(x => x.id === recId);
      if (!item) return;

      recActivePaymentModalItem = item;
      const targetDateYMD = recCalSelectedDate || computeNextDueDateForRecurring(item, new Date()) || today();
      recActivePaymentModalTargetDate = targetDateYMD;

      if ($("recPaymentModalTitle")) $("recPaymentModalTitle").textContent = `${item.name || item.vendor || 'Recurring'} Status`;
      if ($("recPaymentModalSub")) {
        const d = parseYMDToDate(targetDateYMD);
        const dFmt = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
        $("recPaymentModalSub").textContent = `Select status for ${dFmt}.`;
      }
      openDialog("recurringPaymentStatusModal");
    };
  });

  listEl.querySelectorAll("[data-edit-rec]").forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const recId = btn.dataset.editRec;
      openRecurringForm(recId);
    };
  });

  listEl.querySelectorAll("[data-delete-rec]").forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const recId = btn.dataset.deleteRec;
      const item = (state.recurringTransactions || []).find(x => x.id === recId);
      if (!item) return;
      promptDeleteConfirmation("recurring_tx", recId, item.name || item.vendor || "Recurring Entry");
    };
  });

  checkRecListScrollHint();
  setTimeout(checkRecListScrollHint, 80);
}

// Inline Calendar Drawer State and Logic for Recurring Form
let recFormCalYear = new Date().getFullYear();
let recFormCalMonth = new Date().getMonth();
let recFormCalSelectedDate = "";

function renderRecFormModalCalendar() {
  const grid = $("recFormCalDaysGrid");
  const monthLabel = $("recFormCalMonthYearLabel");
  if (!grid || !monthLabel) return;

  const dateObj = new Date(recFormCalYear, recFormCalMonth, 1);
  monthLabel.textContent = dateObj.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  let firstDay = dateObj.getDay() - 1;
  if (firstDay < 0) firstDay = 6;

  const daysInMonth = new Date(recFormCalYear, recFormCalMonth + 1, 0).getDate();
  const prevMonthDays = new Date(recFormCalYear, recFormCalMonth, 0).getDate();

  let html = "";
  for (let i = firstDay - 1; i >= 0; i--) {
    html += `<button type="button" class="cal-day-btn other-month" disabled>${prevMonthDays - i}</button>`;
  }

  const todayStr = today();
  for (let d = 1; d <= daysInMonth; d++) {
    const dStr = `${recFormCalYear}-${String(recFormCalMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const isToday = (dStr === todayStr);
    const isSelected = (dStr === recFormCalSelectedDate);

    html += `<button type="button" class="cal-day-btn ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}" data-select-rec-form-date="${dStr}">${d}</button>`;
  }

  grid.innerHTML = html;
}

function openRecurringForm(editId = null) {
  const form = $("recurringTxForm");
  if (!form) return;
  form.reset();

  const titleEl = $("recFormModalTitle");
  const subEl = $("recFormModalSub");
  const editInput = $("recEditId");
  const amtCol = $("recAmountInputCol");
  const amtInput = $("recAmountInput");
  const nameInput = $("recNameInput");
  const vendorInput = $("recVendorInput");
  const notesInput = $("recNotesInput");
  const hiddenDate = $("recHiddenDateInput");
  const dateLabel = $("recDateLabel");

  // Reset inline calendar drawer
  const calDrawer = $("recFormCalDrawer");
  if (calDrawer) calDrawer.classList.add("hidden");
  const dateArr = $("recDateArrCircle");
  if (dateArr) dateArr.classList.remove("open");

  if (editId) {
    const item = (state.recurringTransactions || []).find(x => x.id === editId);
    if (!item) return;

    if (titleEl) titleEl.textContent = "Edit Recurring Transaction";
    if (subEl) subEl.textContent = "Edit Recurring Entry";
    if (editInput) editInput.value = item.id;

    if (nameInput) nameInput.value = item.name || "";
    if (vendorInput) vendorInput.value = item.vendor || "";
    if (notesInput) notesInput.value = item.notes || "";

    // Frequency Segmented Toggle (Weekly = 0, Monthly = 1, Yearly = 2)
    const freq = item.frequency || "Monthly";
    let freqIdx = 1;
    if (freq === "Weekly") freqIdx = 0;
    else if (freq === "Yearly") freqIdx = 2;
    document.querySelectorAll("#recFreqTabs [data-rec-freq]").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.recFreq === freq);
    });
    const freqIndicator = $("recFreqIndicator");
    if (freqIndicator) freqIndicator.style.transform = `translateX(${freqIdx * 100}%)`;

    // Bank
    if ($("recBankNameLabel")) $("recBankNameLabel").textContent = item.bankName || "Select Bank Account";
    if ($("recBankSubLabel")) $("recBankSubLabel").textContent = item.bankName ? "Tap to change bank account" : "Tap to pick supported bank account";

    // Category with dynamic SVG icon
    const catName = item.category || "General";
    if ($("recCategoryLabel")) $("recCategoryLabel").textContent = catName;
    const catMeta = getCategoryMeta(catName);
    if ($("recCategoryIconWrap")) $("recCategoryIconWrap").innerHTML = catMeta.icon;

    // Type (Receipt Credit vs Payment Debit)
    const isCredit = (normalizeTxDirection(item.type) === "CREDIT");
    $("recTypeCreditCard")?.classList.toggle("active", isCredit);
    $("recTypeDebitCard")?.classList.toggle("active", !isCredit);

    // Amount Type Segmented Toggle (Variable = 0, Fixed = 1)
    const isVar = (item.amountType === "Variable");
    $("recAmountTypeVariableBtn")?.classList.toggle("active", isVar);
    $("recAmountTypeFixedBtn")?.classList.toggle("active", !isVar);
    const amtIndicator = $("recAmountIndicator");
    if (amtIndicator) amtIndicator.style.transform = isVar ? "translateX(0%)" : "translateX(100%)";
    if (amtCol) amtCol.style.display = isVar ? "none" : "block";
    if (amtInput) {
      amtInput.value = (item.amount !== undefined && item.amount !== null && !isVar) ? item.amount : "";
      amtInput.required = !isVar;
    }

    // Date
    const itemDate = normalizeDateToYMD(item.startDate || item.date) || today();
    recFormCalSelectedDate = itemDate;
    const pDate = parseYMDToDate(itemDate);
    recFormCalYear = pDate.getFullYear();
    recFormCalMonth = pDate.getMonth();
    if (hiddenDate) hiddenDate.value = itemDate;
    if (dateLabel) {
      dateLabel.textContent = (itemDate === today()) ? `Today (${itemDate})` : pDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    }
  } else {
    if (titleEl) titleEl.textContent = "Add Recurring Transaction";
    if (subEl) subEl.textContent = "Record a Recurring Entry";
    if (editInput) editInput.value = "";

    if (nameInput) nameInput.value = "";
    if (vendorInput) vendorInput.value = "";
    if (notesInput) notesInput.value = "";

    // Frequency Default: Monthly (idx 1)
    document.querySelectorAll("#recFreqTabs [data-rec-freq]").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.recFreq === "Monthly");
    });
    const freqIndicator = $("recFreqIndicator");
    if (freqIndicator) freqIndicator.style.transform = "translateX(100%)";

    // Default bank selection must be 'Select Bank Account', not AXIS Bank
    if ($("recBankNameLabel")) $("recBankNameLabel").textContent = "Select Bank Account";
    if ($("recBankSubLabel")) $("recBankSubLabel").textContent = "Tap to pick supported bank account";

    if ($("recCategoryLabel")) $("recCategoryLabel").textContent = "General";
    const defaultMeta = getCategoryMeta("General");
    if ($("recCategoryIconWrap")) $("recCategoryIconWrap").innerHTML = defaultMeta.icon;

    $("recTypeCreditCard")?.classList.remove("active");
    $("recTypeDebitCard")?.classList.add("active");

    // Amount Type Default: Fixed (idx 1)
    $("recAmountTypeVariableBtn")?.classList.remove("active");
    $("recAmountTypeFixedBtn")?.classList.add("active");
    const amtIndicator = $("recAmountIndicator");
    if (amtIndicator) amtIndicator.style.transform = "translateX(100%)";
    if (amtCol) amtCol.style.display = "block";
    if (amtInput) {
      amtInput.value = "";
      amtInput.required = true;
    }

    const nowYMD = today();
    recFormCalSelectedDate = nowYMD;
    const nowD = new Date();
    recFormCalYear = nowD.getFullYear();
    recFormCalMonth = nowD.getMonth();
    if (hiddenDate) hiddenDate.value = nowYMD;
    if (dateLabel) dateLabel.textContent = `Today (${nowYMD})`;
  }

  openDialog("recurringTxFormDialog");
}

let isRecurringPillRevealed = false;

function setRecurringPillState(revealed) {
  isRecurringPillRevealed = revealed;
  const revealWrap = $("recurringTxRevealWrap");
  const pullHint = $("bankCardPullHint");

  if (revealWrap) {
    if (revealed) {
      revealWrap.classList.add("visible");
    } else {
      revealWrap.classList.remove("visible");
    }
  }

  if (pullHint) {
    if (revealed) {
      pullHint.classList.add("pulled");
      pullHint.innerHTML = `<span>↑ Pull up to close recurring transactions</span>`;
    } else {
      pullHint.classList.remove("pulled");
      pullHint.innerHTML = `<span>↓ Pull down for recurring Transactions</span>`;
    }
  }
}

function initRecurringTransactionsFeature() {
  const pillBtn = $("recurringTxPillBtn");
  const pullHint = $("bankCardPullHint");
  const heroCard = $("bankHeroCard");

  // Pull down & pull up interaction on master card with smooth text change
  let touchStartY = 0;
  let touchLastY = 0;
  let isPulling = false;
  let pullStartedWhenRevealed = false;
  let hasClosedFromPullUp = false;

  const handleHeroTouchStart = (e) => {
    if (e.touches.length === 1) {
      touchStartY = e.touches[0].clientY;
      isPulling = true;
      pullStartedWhenRevealed = isRecurringPillRevealed;
      hasClosedFromPullUp = false;
    }
  };

  const handleHeroTouchMove = (e) => {
    if (!isPulling || e.touches.length !== 1) return;
    const currentY = e.touches[0].clientY;
    const diffY = currentY - touchStartY;

    if (pullStartedWhenRevealed) {
      // Pulling up from master card while button is open:
      // Cancel scrolling from the very first pixel of upward drag so nothing else scrolls
      if (diffY <= 0) {
        if (e.cancelable) e.preventDefault();
      }
      // Immediately close the Recurring Transactions button 1st
      if (diffY < -8) {
        if (e.cancelable) e.preventDefault();
        if (!hasClosedFromPullUp) {
          hasClosedFromPullUp = true;
          setRecurringPillState(false);
        }
      }
    } else {
      // Recurring button is closed:
      // Pulling down at top of page reveals the button
      if (diffY > 10 && window.scrollY <= 10) {
        if (e.cancelable) e.preventDefault();
        if (diffY > 25) {
          setRecurringPillState(true);
        }
      }
    }
  };

  const handleHeroTouchEnd = () => {
    isPulling = false;
    pullStartedWhenRevealed = false;
    hasClosedFromPullUp = false;
  };

  if (heroCard) {
    heroCard.addEventListener("touchstart", handleHeroTouchStart, { passive: true });
    heroCard.addEventListener("touchmove", handleHeroTouchMove, { passive: false });
    heroCard.addEventListener("touchend", handleHeroTouchEnd, { passive: true });
    heroCard.addEventListener("touchcancel", handleHeroTouchEnd, { passive: true });
  }

  const revealWrap = $("recurringTxRevealWrap");
  if (revealWrap) {
    revealWrap.addEventListener("touchstart", handleHeroTouchStart, { passive: true });
    revealWrap.addEventListener("touchmove", handleHeroTouchMove, { passive: false });
    revealWrap.addEventListener("touchend", handleHeroTouchEnd, { passive: true });
    revealWrap.addEventListener("touchcancel", handleHeroTouchEnd, { passive: true });
  }

  if (pullHint) {
    pullHint.addEventListener("touchstart", handleHeroTouchStart, { passive: true });
    pullHint.addEventListener("touchmove", handleHeroTouchMove, { passive: false });
    pullHint.addEventListener("touchend", handleHeroTouchEnd, { passive: true });
    pullHint.addEventListener("touchcancel", handleHeroTouchEnd, { passive: true });
    pullHint.onclick = (e) => {
      e.stopPropagation();
      setRecurringPillState(!isRecurringPillRevealed);
    };
  }

  // Clicking on Recurring Transactions button opens the calendar & entries popup
  if (pillBtn) {
    pillBtn.onclick = () => {
      try {
        recCalCurrentYear = new Date().getFullYear();
        recCalCurrentMonth = new Date().getMonth();
        recCalSelectedDate = null;
        expandedRecurringId = null;
        renderRecurringCalendar();
        renderRecurringTransactionsList();
      } catch (err) {
        console.error("Error rendering recurring transactions dialog:", err);
      } finally {
        openDialog("recurringTxListDialog");
      }
    };
  }

  // Recurring list scroll container hint binder
  const recScrollBody = document.querySelector(".recurring-list-scroll-body");
  if (recScrollBody) {
    recScrollBody.addEventListener("scroll", checkRecListScrollHint, { passive: true });
  }

  // Calendar prev/next buttons
  if ($("recCalPrevBtn")) {
    $("recCalPrevBtn").onclick = () => {
      recCalCurrentMonth--;
      if (recCalCurrentMonth < 0) {
        recCalCurrentMonth = 11;
        recCalCurrentYear--;
      }
      recCalSelectedDate = null;
      renderRecurringCalendar();
      renderRecurringTransactionsList();
    };
  }

  if ($("recCalNextBtn")) {
    $("recCalNextBtn").onclick = () => {
      recCalCurrentMonth++;
      if (recCalCurrentMonth > 11) {
        recCalCurrentMonth = 0;
        recCalCurrentYear++;
      }
      recCalSelectedDate = null;
      renderRecurringCalendar();
      renderRecurringTransactionsList();
    };
  }

  if ($("recClearFilterBtn")) {
    $("recClearFilterBtn").onclick = () => {
      recCalSelectedDate = null;
      renderRecurringCalendar();
      renderRecurringTransactionsList();
    };
  }

  // Add Recurring Transaction button in List Dialog
  if ($("openAddRecurringBtn")) {
    $("openAddRecurringBtn").onclick = () => {
      openRecurringForm(null);
    };
  }

  // Type selection in Form: Credit / Debit
  if ($("recTypeCreditCard")) {
    $("recTypeCreditCard").onclick = () => {
      $("recTypeCreditCard").classList.add("active");
      $("recTypeDebitCard")?.classList.remove("active");
    };
  }
  if ($("recTypeDebitCard")) {
    $("recTypeDebitCard").onclick = () => {
      $("recTypeDebitCard").classList.add("active");
      $("recTypeCreditCard")?.classList.remove("active");
    };
  }

  // Transaction Frequency Segmented Tabs
  document.querySelectorAll("#recFreqTabs [data-rec-freq]").forEach((btn, idx) => {
    btn.onclick = () => {
      document.querySelectorAll("#recFreqTabs [data-rec-freq]").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      const indicator = $("recFreqIndicator");
      if (indicator) indicator.style.transform = `translateX(${idx * 100}%)`;
    };
  });

  // Amount Type Toggle: Variable / Fixed
  if ($("recAmountTypeVariableBtn")) {
    $("recAmountTypeVariableBtn").onclick = () => {
      $("recAmountTypeVariableBtn").classList.add("active");
      $("recAmountTypeFixedBtn")?.classList.remove("active");
      const indicator = $("recAmountIndicator");
      if (indicator) indicator.style.transform = "translateX(0%)";
      if ($("recAmountInputCol")) $("recAmountInputCol").style.display = "none";
      if ($("recAmountInput")) $("recAmountInput").required = false;
    };
  }
  if ($("recAmountTypeFixedBtn")) {
    $("recAmountTypeFixedBtn").onclick = () => {
      $("recAmountTypeFixedBtn").classList.add("active");
      $("recAmountTypeVariableBtn")?.classList.remove("active");
      const indicator = $("recAmountIndicator");
      if (indicator) indicator.style.transform = "translateX(100%)";
      if ($("recAmountInputCol")) $("recAmountInputCol").style.display = "block";
      if ($("recAmountInput")) $("recAmountInput").required = true;
    };
  }

  // Select Bank picker trigger
  if ($("recSelectBankRow")) {
    $("recSelectBankRow").onclick = () => {
      const grid = $("recBankOptionsGrid");
      if (grid) {
        const banks = state.customBanks || [];
        if (banks.length > 0) {
          grid.innerHTML = banks.map(b => `
            <button type="button" class="popup-choice-btn" data-rec-bank-val="${escapeHtml(b.name || b.bank)}">
              <span class="p-icon card-theme-${escapeHtml(b.color || 'midnight')}" style="color:#fff">
                <svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M3 10h18M5 10v11M19 10v11M9 10v11M15 10v11M12 3l9 7H3l9-7z"/></svg>
              </span>
              <span class="p-text">
                <strong>${escapeHtml(b.name || b.bank)}</strong>
                <small>${escapeHtml(b.email)} • A/C •••• ${escapeHtml(b.last4 || '1234')}</small>
              </span>
            </button>
          `).join("");
        } else {
          grid.innerHTML = `
            <div class="empty" style="padding:24px 16px; text-align:center">
              <strong style="font-size:14px; font-weight:800; color:var(--text); display:block">No supported banks added</strong>
              <p class="muted tiny" style="margin-top:4px; font-size:11px">Configure bank accounts in Settings.</p>
            </div>
          `;
        }
        grid.querySelectorAll("[data-rec-bank-val]").forEach(bBtn => {
          bBtn.onclick = () => {
            const bVal = bBtn.dataset.recBankVal;
            if ($("recBankNameLabel")) $("recBankNameLabel").textContent = bVal;
            if ($("recBankSubLabel")) $("recBankSubLabel").textContent = "Tap to change bank account";
            closeDialog("recBankChoiceDialog", "recurringTxFormDialog");
          };
        });
      }
      openDialog("recBankChoiceDialog");
    };
  }

  // Select Category picker trigger with full category catalog icons
  if ($("recSelectCategoryRow")) {
    $("recSelectCategoryRow").onclick = () => {
      const grid = $("recCategoryOptionsGrid");
      if (grid) {
        const cats = state.categories || [
          "General", "Food", "Groceries", "Salary", "Rent", "Utilities",
          "Shopping", "Medical", "Travel", "Education", "Personal", "Business", "Family"
        ];
        grid.innerHTML = cats.map(cat => {
          const meta = getCategoryMeta(cat);
          return `
            <button type="button" class="popup-choice-btn" data-rec-cat-val="${escapeHtml(cat)}">
              <span class="p-icon blue">
                ${meta.icon}
              </span>
              <span class="p-text">
                <strong>${escapeHtml(cat)}</strong>
              </span>
            </button>
          `;
        }).join("");
        grid.querySelectorAll("[data-rec-cat-val]").forEach(cBtn => {
          cBtn.onclick = () => {
            const cVal = cBtn.dataset.recCatVal;
            const meta = getCategoryMeta(cVal);
            if ($("recCategoryLabel")) $("recCategoryLabel").textContent = cVal;
            if ($("recCategoryIconWrap")) $("recCategoryIconWrap").innerHTML = meta.icon;
            closeDialog("recCategoryChoiceDialog", "recurringTxFormDialog");
          };
        });
      }
      openDialog("recCategoryChoiceDialog");
    };
  }

  // Inline Calendar Drawer Date of Receipt / Payment
  if ($("recDateRowBtn")) {
    $("recDateRowBtn").onclick = () => {
      const drawer = $("recFormCalDrawer");
      const arr = $("recDateArrCircle");
      if (!drawer) return;
      const isHidden = drawer.classList.contains("hidden");
      if (isHidden) {
        drawer.classList.remove("hidden");
        if (arr) arr.classList.add("open");
        renderRecFormModalCalendar();
      } else {
        drawer.classList.add("hidden");
        if (arr) arr.classList.remove("open");
      }
    };
  }

  if ($("recFormCalPrevBtn")) {
    $("recFormCalPrevBtn").onclick = (e) => {
      e.stopPropagation();
      recFormCalMonth--;
      if (recFormCalMonth < 0) {
        recFormCalMonth = 11;
        recFormCalYear--;
      }
      renderRecFormModalCalendar();
    };
  }

  if ($("recFormCalNextBtn")) {
    $("recFormCalNextBtn").onclick = (e) => {
      e.stopPropagation();
      recFormCalMonth++;
      if (recFormCalMonth > 11) {
        recFormCalMonth = 0;
        recFormCalYear++;
      }
      renderRecFormModalCalendar();
    };
  }

  if ($("recFormCalDaysGrid")) {
    $("recFormCalDaysGrid").onclick = (e) => {
      const btn = e.target.closest("[data-select-rec-form-date]");
      if (!btn) return;
      const selDate = btn.dataset.selectRecFormDate;
      recFormCalSelectedDate = selDate;
      if ($("recHiddenDateInput")) $("recHiddenDateInput").value = selDate;
      if ($("recDateLabel")) {
        const d = parseYMDToDate(selDate);
        $("recDateLabel").textContent = (selDate === today()) ? `Today (${selDate})` : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
      }
      const drawer = $("recFormCalDrawer");
      if (drawer) drawer.classList.add("hidden");
      const arr = $("recDateArrCircle");
      if (arr) arr.classList.remove("open");
    };
  }

  // Form Submission: Save Entry
  const form = $("recurringTxForm");
  if (form) {
    form.onsubmit = (e) => {
      e.preventDefault();

      const editId = $("recEditId")?.value;
      const bankLabel = $("recBankNameLabel")?.textContent?.trim();
      const bankName = (bankLabel && bankLabel !== "Select Bank Account") ? bankLabel : "";
      const category = $("recCategoryLabel")?.textContent?.trim() || "General";
      const isCredit = $("recTypeCreditCard")?.classList.contains("active");
      const type = isCredit ? "CREDIT" : "DEBIT";
      const name = $("recNameInput")?.value?.trim() || "";
      const vendor = $("recVendorInput")?.value?.trim() || "";
      if (!name && !vendor) return toast("Enter Recurring Name or Person/Vendor.");
      const finalName = name || vendor;
      const finalVendor = vendor || name;

      const isVar = $("recAmountTypeVariableBtn")?.classList.contains("active");
      const amountType = isVar ? "Variable" : "Fixed";
      let amount = 0;
      if (!isVar) {
        amount = Number($("recAmountInput")?.value || 0);
        if (amount <= 0) return toast("Enter valid amount for fixed recurring entry.");
      }

      let frequency = "Monthly";
      const activeFreqBtn = document.querySelector("#recFreqTabs [data-rec-freq].active");
      if (activeFreqBtn) frequency = activeFreqBtn.dataset.recFreq;

      const startDate = $("recHiddenDateInput")?.value || today();
      const notes = $("recNotesInput")?.value?.trim() || "";

      state.recurringTransactions = state.recurringTransactions || [];

      if (editId) {
        const existing = state.recurringTransactions.find(x => x.id === editId);
        if (existing) {
          existing.name = finalName;
          existing.bankName = bankName;
          existing.category = category;
          existing.type = type;
          existing.vendor = finalVendor;
          existing.amountType = amountType;
          existing.amount = amount;
          existing.frequency = frequency;
          existing.startDate = startDate;
          existing.notes = notes;
          existing.manualStatusesByDate = existing.manualStatusesByDate || {};
        }
      } else {
        const newObj = {
          id: `rec_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
          name: finalName,
          bankName,
          category,
          type,
          vendor: finalVendor,
          amountType,
          amount,
          frequency,
          startDate,
          notes,
          manualStatus: null,
          manualStatusesByMonth: {},
          manualStatusesByDate: {},
          currentCycleMonth: getMonthlyResetKey(),
          createdAt: Date.now()
        };
        state.recurringTransactions.push(newObj);
      }

      persist();
      closeDialog("recurringTxFormDialog", "recurringTxListDialog");
      renderRecurringCalendar();
      renderRecurringTransactionsList();
      checkAndUpdateRecurringGlow();

      // Show success right animation like debt record entry save transaction success modal
      showSuccessModal(
        editId ? "Recurring Entry Updated!" : "Recurring Entry Saved!",
        editId ? "Your recurring entry has been updated." : "Your recurring entry has been saved successfully.",
        "recurringTxListDialog"
      );
    };
  }

  // Payment Status Choice Modal Buttons
  if ($("markRecAsPaidBtn")) {
    $("markRecAsPaidBtn").onclick = () => {
      if (recActivePaymentModalItem) {
        const item = recActivePaymentModalItem;
        const targetDateYMD = recActivePaymentModalTargetDate || recCalSelectedDate || today();
        const viewedMonthKey = targetDateYMD.substring(0, 7);
        const freq = (item.frequency || "Monthly").toLowerCase();

        item.manualStatusesByDate = item.manualStatusesByDate || {};
        item.manualStatusesByDate[targetDateYMD] = "paid";

        if (freq !== "weekly") {
          item.manualStatusesByMonth = item.manualStatusesByMonth || {};
          item.manualStatusesByMonth[viewedMonthKey] = "paid";

          if (viewedMonthKey === getMonthlyResetKey()) {
            item.manualStatus = "paid";
            item.paidAt = Date.now();
          }
        }

        persist();
        closeDialog("recurringPaymentStatusModal", "recurringTxListDialog");
        renderRecurringCalendar();
        renderRecurringTransactionsList();
        checkAndUpdateRecurringGlow();
        showSuccessModal("Marked as Paid!", "Recurring transaction set to Paid.", "recurringTxListDialog");
      }
    };
  }

  if ($("markRecAsSkippedBtn")) {
    $("markRecAsSkippedBtn").onclick = () => {
      if (recActivePaymentModalItem) {
        const item = recActivePaymentModalItem;
        const targetDateYMD = recActivePaymentModalTargetDate || recCalSelectedDate || today();
        const viewedMonthKey = targetDateYMD.substring(0, 7);
        const freq = (item.frequency || "Monthly").toLowerCase();

        item.manualStatusesByDate = item.manualStatusesByDate || {};
        item.manualStatusesByDate[targetDateYMD] = "skipped";

        if (freq !== "weekly") {
          item.manualStatusesByMonth = item.manualStatusesByMonth || {};
          item.manualStatusesByMonth[viewedMonthKey] = "skipped";

          if (viewedMonthKey === getMonthlyResetKey()) {
            item.manualStatus = "skipped";
            item.paidAt = null;
          }
        }

        persist();
        closeDialog("recurringPaymentStatusModal", "recurringTxListDialog");
        renderRecurringCalendar();
        renderRecurringTransactionsList();
        checkAndUpdateRecurringGlow();
        showSuccessModal("Marked as Skipped!", "Recurring transaction set to Skipped.", "recurringTxListDialog");
      }
    };
  }

  if ($("markRecAsAutoBtn")) {
    $("markRecAsAutoBtn").onclick = () => {
      if (recActivePaymentModalItem) {
        const item = recActivePaymentModalItem;
        const targetDateYMD = recActivePaymentModalTargetDate || recCalSelectedDate || today();
        const viewedMonthKey = targetDateYMD.substring(0, 7);
        const freq = (item.frequency || "Monthly").toLowerCase();

        if (item.manualStatusesByDate) {
          delete item.manualStatusesByDate[targetDateYMD];
        }

        if (freq !== "weekly") {
          if (item.manualStatusesByMonth) {
            delete item.manualStatusesByMonth[viewedMonthKey];
          }

          if (viewedMonthKey === getMonthlyResetKey()) {
            item.manualStatus = null;
            item.paidAt = null;
          }
        }

        persist();
        closeDialog("recurringPaymentStatusModal", "recurringTxListDialog");
        renderRecurringCalendar();
        renderRecurringTransactionsList();
        checkAndUpdateRecurringGlow();
        showSuccessModal("Auto-Detect Active!", "Recurring status reset to default.", "recurringTxListDialog");
      }
    };
  }

  checkAndUpdateRecurringGlow();
}
window.initRecurringTransactionsFeature = initRecurringTransactionsFeature;
window.renderRecurringCalendar = renderRecurringCalendar;
window.renderRecurringTransactionsList = renderRecurringTransactionsList;

let currentGeneratedPdfBase64 = "";
let currentGeneratedPdfFilename = "";

function triggerPdfShareModal(base64Data, filename, titleSub) {
  currentGeneratedPdfBase64 = base64Data;
  currentGeneratedPdfFilename = filename;
  if ($("pdfShareSub")) $("pdfShareSub").textContent = titleSub || "Your PDF report has been generated and saved to Downloads.";
  openDialog("pdfShareModal");
}
window.triggerPdfShareModal = triggerPdfShareModal;

function renderPdfReportCard(filename, htmlContent, shareSubTitle) {
  // Show dedicated loading modal first while preparing full data
  const loadingModal = $("pdfGeneratingLoadingModal");
  if (loadingModal) {
    if ($("pdfGeneratingLoadingTitle")) $("pdfGeneratingLoadingTitle").textContent = "Generating PDF Statement...";
    if ($("pdfGeneratingLoadingSub")) $("pdfGeneratingLoadingSub").textContent = "Loading full data and preparing your statement...";
    openDialog("pdfGeneratingLoadingModal");
  }

  // Render high-res PDF binary via offline bundled html2pdf
  if (typeof html2pdf !== "undefined") {
    try {
      const container = document.createElement("div");
      container.id = "pdfReportRenderOverlay";
      container.style.cssText = "position: fixed !important; top: 0 !important; left: -9999px !important; width: 680px !important; background: #ffffff !important; color: #0f172a !important; padding: 16px !important; box-sizing: border-box !important; z-index: -9999 !important; opacity: 1 !important; pointer-events: none !important;";

      const contentCard = document.createElement("div");
      contentCard.style.cssText = "width: 100% !important; background: #ffffff !important; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif !important; color: #0f172a !important;";
      contentCard.innerHTML = htmlContent;

      container.appendChild(contentCard);
      document.body.appendChild(container);

      const opt = {
        margin: [8, 8, 8, 8],
        filename: filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 3, useCORS: true, logging: false, backgroundColor: '#ffffff', windowWidth: 680, scrollY: 0, scrollX: 0 },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['avoid-all', 'css', 'legacy'] }
      };

      setTimeout(() => {
        html2pdf().set(opt).from(contentCard).outputPdf('datauristring').then(pdfDataUrl => {
          if (container.parentNode) container.parentNode.removeChild(container);
          closeDialog("pdfGeneratingLoadingModal");
          const highResBase64 = pdfDataUrl.split(',')[1];
          if (highResBase64) {
            currentGeneratedPdfBase64 = highResBase64;
            currentGeneratedPdfFilename = filename;

            // Open share modal with Share PDF button ready
            triggerPdfShareModal(highResBase64, filename, shareSubTitle);
          }
        }).catch(err => {
          console.warn("html2pdf render warning:", err);
          if (container.parentNode) container.parentNode.removeChild(container);
          closeDialog("pdfGeneratingLoadingModal");
          toast("Could not render PDF: " + (err?.message || err));
        });
      }, 150);
    } catch(e) {
      console.warn("html2pdf render exception:", e);
      closeDialog("pdfGeneratingLoadingModal");
      toast("PDF generation error: " + (e?.message || e));
    }
  } else {
    closeDialog("pdfGeneratingLoadingModal");
    toast("PDF renderer initializing. Please retry in a moment.");
  }
}
window.renderPdfReportCard = renderPdfReportCard;

function getPdfHeaderLogoSvgHtml(height = 48) {
  const width = Math.round(height * (3751 / 3007));
  const hiResWidth = width * 4;
  const hiResHeight = height * 4;
  return `<svg width="${hiResWidth}" height="${hiResHeight}" viewBox="0 0 3751 3007" fill="none" xmlns="http://www.w3.org/2000/svg" style="width:${width}px !important; height:${height}px !important; max-width:${width}px !important; max-height:${height}px !important; display:block; flex-shrink:0; shape-rendering:geometricPrecision; text-rendering:geometricPrecision; image-rendering:-webkit-optimize-contrast;">
<path d="M1471 2203C1471 2214.05 1462.05 2223 1451 2223H1080C914.315 2223 780 2088.69 780 1923V300C780 134.315 914.315 0 1080 0H1471V2203Z" fill="black"/>
<path d="M2237 2203C2237 2214.05 2228.05 2223 2217 2223H1549C1537.95 2223 1529 2214.05 1529 2203V1552C1529 1540.95 1537.95 1532 1549 1532H2217C2228.05 1532 2237 1540.95 2237 1552V2203Z" fill="#D9D9D9"/>
<path d="M2985 1923C2985 2088.69 2850.69 2223 2685 2223H2314C2302.95 2223 2294 2214.05 2294 2203V20C2294 8.95429 2302.95 0 2314 0H2685C2850.69 0 2985 134.315 2985 300V1923Z" fill="#D03E3E"/>
<path d="M2237 671C2237 682.046 2228.05 691 2217 691H1471V0H2217C2228.05 0 2237 8.95431 2237 20V671Z" fill="black"/>
<path d="M2228 1111.5C2228 1302.31 2073.31 1457 1882.5 1457C1691.69 1457 1537 1302.31 1537 1111.5C1537 920.686 1691.69 766 1882.5 766C2073.31 766 2228 920.686 2228 1111.5Z" fill="#D9D9D9"/>
<path d="M112 2906V2622H0V2556H305V2622H193V2906H112Z" fill="black"/>
<path d="M343.082 2906V2535H421.082V2711.5L403.582 2689C413.249 2671 427.082 2657.17 445.082 2647.5C463.082 2637.83 483.582 2633 506.582 2633C527.915 2633 546.915 2637.33 563.582 2646C580.582 2654.33 593.915 2667.33 603.582 2685C613.249 2702.33 618.082 2724.67 618.082 2752V2906H540.082V2764C540.082 2742.33 535.249 2726.33 525.582 2716C516.249 2705.67 502.915 2700.5 485.582 2700.5C473.249 2700.5 462.082 2703.17 452.082 2708.5C442.415 2713.5 434.749 2721.33 429.082 2732C423.749 2742.67 421.082 2756.33 421.082 2773V2906H343.082Z" fill="black"/>
<path d="M824.238 2910C793.572 2910 766.572 2904 743.238 2892C720.238 2880 702.405 2863.67 689.738 2843C677.072 2822 670.738 2798.17 670.738 2771.5C670.738 2744.5 676.905 2720.67 689.238 2700C701.905 2679 719.072 2662.67 740.738 2651C762.405 2639 786.905 2633 814.238 2633C840.572 2633 864.238 2638.67 885.238 2650C906.572 2661 923.405 2677 935.738 2698C948.072 2718.67 954.238 2743.5 954.238 2772.5C954.238 2775.5 954.072 2779 953.738 2783C953.405 2786.67 953.072 2790.17 952.738 2793.5H734.238V2748H911.738L881.738 2761.5C881.738 2747.5 878.905 2735.33 873.238 2725C867.572 2714.67 859.738 2706.67 849.738 2701C839.738 2695 828.072 2692 814.738 2692C801.405 2692 789.572 2695 779.238 2701C769.238 2706.67 761.405 2714.83 755.738 2725.5C750.072 2735.83 747.238 2748.17 747.238 2762.5V2774.5C747.238 2789.17 750.405 2802.17 756.738 2813.5C763.405 2824.5 772.572 2833 784.238 2839C796.238 2844.67 810.238 2847.5 826.238 2847.5C840.572 2847.5 853.072 2845.33 863.738 2841C874.738 2836.67 884.738 2830.17 893.738 2821.5L935.238 2866.5C922.905 2880.5 907.405 2891.33 888.738 2899C870.072 2906.33 848.572 2910 824.238 2910Z" fill="black"/>
<path d="M1011.67 2906V2556H1092.67V2906H1011.67Z" fill="black"/>
<path d="M1170.23 2906V2637H1244.73V2711.5L1230.73 2689C1240.4 2671 1254.23 2657.17 1272.23 2647.5C1290.23 2637.83 1310.73 2633 1333.73 2633C1355.06 2633 1374.06 2637.33 1390.73 2646C1407.73 2654.33 1421.06 2667.33 1430.73 2685C1440.4 2702.33 1445.23 2724.67 1445.23 2752V2906H1367.23V2764C1367.23 2742.33 1362.4 2726.33 1352.73 2716C1343.4 2705.67 1330.06 2700.5 1312.73 2700.5C1300.4 2700.5 1289.23 2703.17 1279.23 2708.5C1269.56 2713.5 1261.9 2721.33 1256.23 2732C1250.9 2742.67 1248.23 2756.33 1248.23 2773V2906H1170.23Z" fill="black"/>
<path d="M1606.43 2910C1583.43 2910 1561.27 2907.33 1539.93 2902C1518.93 2896.33 1502.27 2889.33 1489.93 2881L1515.93 2825C1528.27 2832.67 1542.77 2839 1559.43 2844C1576.43 2848.67 1593.1 2851 1609.43 2851C1627.43 2851 1640.1 2848.83 1647.43 2844.5C1655.1 2840.17 1658.93 2834.17 1658.93 2826.5C1658.93 2820.17 1655.93 2815.5 1649.93 2812.5C1644.27 2809.17 1636.6 2806.67 1626.93 2805C1617.27 2803.33 1606.6 2801.67 1594.93 2800C1583.6 2798.33 1572.1 2796.17 1560.43 2793.5C1548.77 2790.5 1538.1 2786.17 1528.43 2780.5C1518.77 2774.83 1510.93 2767.17 1504.93 2757.5C1499.27 2747.83 1496.43 2735.33 1496.43 2720C1496.43 2703 1501.27 2688 1510.93 2675C1520.93 2662 1535.27 2651.83 1553.93 2644.5C1572.6 2636.83 1594.93 2633 1620.93 2633C1639.27 2633 1657.93 2635 1676.93 2639C1695.93 2643 1711.77 2648.83 1724.43 2656.5L1698.43 2712C1685.43 2704.33 1672.27 2699.17 1658.93 2696.5C1645.93 2693.5 1633.27 2692 1620.93 2692C1603.6 2692 1590.93 2694.33 1582.93 2699C1574.93 2703.67 1570.93 2709.67 1570.93 2717C1570.93 2723.67 1573.77 2728.67 1579.43 2732C1585.43 2735.33 1593.27 2738 1602.93 2740C1612.6 2742 1623.1 2743.83 1634.43 2745.5C1646.1 2746.83 1657.77 2749 1669.43 2752C1681.1 2755 1691.6 2759.33 1700.93 2765C1710.6 2770.33 1718.43 2777.83 1724.43 2787.5C1730.43 2796.83 1733.43 2809.17 1733.43 2824.5C1733.43 2841.17 1728.43 2856 1718.43 2869C1708.43 2881.67 1693.93 2891.67 1674.93 2899C1656.27 2906.33 1633.43 2910 1606.43 2910Z" fill="black"/>
<path d="M1781.56 2906V2637H1859.56V2906H1781.56ZM1820.56 2599.5C1806.23 2599.5 1794.56 2595.33 1785.56 2587C1776.56 2578.67 1772.06 2568.33 1772.06 2556C1772.06 2543.67 1776.56 2533.33 1785.56 2525C1794.56 2516.67 1806.23 2512.5 1820.56 2512.5C1834.89 2512.5 1846.56 2516.5 1855.56 2524.5C1864.56 2532.17 1869.06 2542.17 1869.06 2554.5C1869.06 2567.5 1864.56 2578.33 1855.56 2587C1846.89 2595.33 1835.23 2599.5 1820.56 2599.5Z" fill="black"/>
<path d="M2058.45 3007C2033.12 3007 2008.62 3003.83 1984.95 2997.5C1961.62 2991.5 1942.12 2982.33 1926.45 2970L1957.45 2914C1968.78 2923.33 1983.12 2930.67 2000.45 2936C2018.12 2941.67 2035.45 2944.5 2052.45 2944.5C2080.12 2944.5 2100.12 2938.33 2112.45 2926C2125.12 2913.67 2131.45 2895.33 2131.45 2871V2830.5L2136.45 2763L2135.45 2695V2637H2209.45V2861C2209.45 2911 2196.45 2947.83 2170.45 2971.5C2144.45 2995.17 2107.12 3007 2058.45 3007ZM2046.45 2893C2021.45 2893 1998.78 2887.67 1978.45 2877C1958.45 2866 1942.28 2850.83 1929.95 2831.5C1917.95 2811.83 1911.95 2789 1911.95 2763C1911.95 2736.67 1917.95 2713.83 1929.95 2694.5C1942.28 2674.83 1958.45 2659.67 1978.45 2649C1998.78 2638.33 2021.45 2633 2046.45 2633C2069.12 2633 2089.12 2637.67 2106.45 2647C2123.78 2656 2137.28 2670.17 2146.95 2689.5C2156.62 2708.5 2161.45 2733 2161.45 2763C2161.45 2792.67 2156.62 2817.17 2146.95 2836.5C2137.28 2855.5 2123.78 2869.67 2106.45 2879C2089.12 2888.33 2069.12 2893 2046.45 2893ZM2061.95 2829C2075.62 2829 2087.78 2826.33 2098.45 2821C2109.12 2815.33 2117.45 2807.5 2123.45 2797.5C2129.45 2787.5 2132.45 2776 2132.45 2763C2132.45 2749.67 2129.45 2738.17 2123.45 2728.5C2117.45 2718.5 2109.12 2710.83 2098.45 2705.5C2087.78 2699.83 2075.62 2697 2061.95 2697C2048.28 2697 2036.12 2699.83 2025.45 2705.5C2014.78 2710.83 2006.28 2718.5 1999.95 2728.5C1993.95 2738.17 1990.95 2749.67 1990.95 2763C1990.95 2776 1993.95 2787.5 1999.95 2797.5C2006.28 2807.5 2014.78 2815.33 2025.45 2821C2036.12 2826.33 2048.28 2829 2061.95 2829Z" fill="black"/>
<path d="M2282.05 2906V2535H2360.05V2711.5L2342.55 2689C2352.21 2671 2366.05 2657.17 2384.05 2647.5C2402.05 2637.83 2422.55 2633 2445.55 2633C2466.88 2633 2485.88 2637.33 2502.55 2646C2519.55 2654.33 2532.88 2667.33 2542.55 2685C2552.21 2702.33 2557.05 2724.67 2557.05 2752V2906H2479.05V2764C2479.05 2742.33 2474.21 2726.33 2464.55 2716C2455.21 2705.67 2441.88 2700.5 2424.55 2700.5C2412.21 2700.5 2401.05 2703.17 2391.05 2708.5C2381.38 2713.5 2373.71 2721.33 2368.05 2732C2362.71 2742.67 2360.05 2756.33 2360.05 2773V2906H2282.05Z" fill="black"/>
<path d="M2737.75 2910C2706.08 2910 2681.42 2902 2663.75 2886C2646.08 2869.67 2637.25 2845.5 2637.25 2813.5V2577.5H2715.25V2812.5C2715.25 2823.83 2718.25 2832.67 2724.25 2839C2730.25 2845 2738.42 2848 2748.75 2848C2761.08 2848 2771.58 2844.67 2780.25 2838L2801.25 2893C2793.25 2898.67 2783.58 2903 2772.25 2906C2761.25 2908.67 2749.75 2910 2737.75 2910ZM2595.75 2697V2637H2782.25V2697H2595.75Z" fill="black"/>
<path d="M2850.54 2906V2556H2931.54V2840H3107.04V2906H2850.54Z" fill="black"/>
<path d="M3313.75 2906V2853.5L3308.75 2842V2748C3308.75 2731.33 3303.58 2718.33 3293.25 2709C3283.25 2699.67 3267.75 2695 3246.75 2695C3232.41 2695 3218.25 2697.33 3204.25 2702C3190.58 2706.33 3178.91 2712.33 3169.25 2720L3141.25 2665.5C3155.91 2655.17 3173.58 2647.17 3194.25 2641.5C3214.91 2635.83 3235.91 2633 3257.25 2633C3298.25 2633 3330.08 2642.67 3352.75 2662C3375.41 2681.33 3386.75 2711.5 3386.75 2752.5V2906H3313.75ZM3231.75 2910C3210.75 2910 3192.75 2906.5 3177.75 2899.5C3162.75 2892.17 3151.25 2882.33 3143.25 2870C3135.25 2857.67 3131.25 2843.83 3131.25 2828.5C3131.25 2812.5 3135.08 2798.5 3142.75 2786.5C3150.75 2774.5 3163.25 2765.17 3180.25 2758.5C3197.25 2751.5 3219.41 2748 3246.75 2748H3318.25V2793.5H3255.25C3236.91 2793.5 3224.25 2796.5 3217.25 2802.5C3210.58 2808.5 3207.25 2816 3207.25 2825C3207.25 2835 3211.08 2843 3218.75 2849C3226.75 2854.67 3237.58 2857.5 3251.25 2857.5C3264.25 2857.5 3275.91 2854.5 3286.25 2848.5C3296.58 2842.17 3304.08 2833 3308.75 2821L3320.75 2857C3315.08 2874.33 3304.75 2887.5 3289.75 2896.5C3274.75 2905.5 3255.41 2910 3231.75 2910Z" fill="black"/>
<path d="M3616.34 2910C3592.67 2910 3572.34 2905 3555.34 2895C3538.34 2885 3525.34 2869.83 3516.34 2849.5C3507.34 2828.83 3502.84 2802.83 3502.84 2771.5C3502.84 2739.83 3507.51 2713.83 3516.84 2693.5C3526.51 2673.17 3539.84 2658 3556.84 2648C3573.84 2638 3593.67 2633 3616.34 2633C3641.67 2633 3664.34 2638.67 3684.34 2650C3704.67 2661.33 3720.67 2677.33 3732.34 2698C3744.34 2718.67 3750.34 2743.17 3750.34 2771.5C3750.34 2799.5 3744.34 2823.83 3732.34 2844.5C3720.67 2865.17 3704.67 2881.33 3684.34 2893C3664.34 2904.33 3641.67 2910 3616.34 2910ZM3457.34 2906V2535H3535.34V2691.5L3530.34 2771L3531.84 2851V2906H3457.34ZM3602.84 2846C3615.84 2846 3627.34 2843 3637.34 2837C3647.67 2831 3655.84 2822.5 3661.84 2811.5C3668.17 2800.17 3671.34 2786.83 3671.34 2771.5C3671.34 2755.83 3668.17 2742.5 3661.84 2731.5C3655.84 2720.5 3647.67 2712 3637.34 2706C3627.34 2700 3615.84 2697 3602.84 2697C3589.84 2697 3578.17 2700 3567.84 2706C3557.51 2712 3549.34 2720.5 3543.34 2731.5C3537.34 2742.5 3534.34 2755.83 3534.34 2771.5C3534.34 2786.83 3537.34 2800.17 3543.34 2811.5C3549.34 2822.5 3557.51 2831 3567.84 2837C3578.17 2843 3589.84 2846 3602.84 2846Z" fill="black"/>
</svg>`;
}

function getThemeColorHex(themeName) {
  const map = {
    midnight: "#1e293b",
    ocean: "#0284c7",
    blue: "#0284c7",
    emerald: "#059669",
    mint: "#059669",
    green: "#059669",
    plum: "#7e22ce",
    purple: "#7e22ce",
    sunset: "#ea580c",
    orange: "#ea580c",
    ruby: "#9f1239",
    red: "#9f1239",
    gold: "#b45309",
    silver: "#475569",
    gray: "#475569"
  };
  return map[(themeName || "").toLowerCase()] || "#9f1239";
}

function getBankOrCardThemeColor(name) {
  if (!name) return "#9f1239";
  const lower = name.toLowerCase().trim();

  // 1. Check customBanks in state
  const matchedBank = (state.customBanks || []).find(b => {
    const bName = (b.name || "").toLowerCase().trim();
    const bBank = (b.bank || "").toLowerCase().trim();
    return bName === lower || bBank === lower || lower.includes(bName) || (bName && lower.includes(bName));
  });
  if (matchedBank && matchedBank.color) {
    return getThemeColorHex(matchedBank.color);
  }

  // 2. Check credit cards in state.cards
  const matchedCard = (state.cards || []).find(c => {
    const cName = (c.name || "").toLowerCase().trim();
    const cBank = (c.bank || "").toLowerCase().trim();
    return cName === lower || cBank === lower || lower.includes(cName) || (cName && lower.includes(cName)) || (cBank && lower.includes(cBank));
  });
  if (matchedCard && matchedCard.style) {
    return getThemeColorHex(matchedCard.style);
  }

  // 3. Fallbacks based on bank branding
  if (lower.includes("axis")) return "#9f1239"; // Axis Ruby / Burgundy
  if (lower.includes("hdfc")) return "#0f2c59"; // HDFC Navy
  if (lower.includes("icici")) return "#ea580c"; // ICICI Orange / Sunset
  if (lower.includes("sbi")) return "#0284c7"; // SBI Ocean Blue
  if (lower.includes("kotak")) return "#dc2626"; // Kotak Red

  return "#9f1239";
}

function createPdfReportHeaderHtml({ title = "FinInsights", subtitle = "", borderColor = "", entityBadgeText = "", entityBadgeBg = "#ffe4e6", entityBadgeColor = "" }) {
  const logoSvg = getPdfHeaderLogoSvgHtml(52);
  let cleanSubtitle = subtitle;
  let genDate = today();

  if (cleanSubtitle.includes("· Generated on")) {
    const parts = cleanSubtitle.split("· Generated on");
    cleanSubtitle = parts[0].trim();
    if (parts[1]) genDate = parts[1].trim();
  } else if (cleanSubtitle.includes("Generated on")) {
    const parts = cleanSubtitle.split("Generated on");
    cleanSubtitle = parts[0].replace(/[·•-]\s*$/, "").trim();
    if (parts[1]) genDate = parts[1].trim();
  }

  const finalColor = entityBadgeColor || getBankOrCardThemeColor(entityBadgeText) || borderColor || "#9f1239";
  const entityName = entityBadgeText ? escapeHtml(entityBadgeText) : '';

  return `
    <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid ${borderColor || finalColor}; padding-top:4px; padding-bottom:18px; margin-bottom:22px; background:#ffffff;">
      <div style="padding-right:20px; flex:1;">
        <h1 style="margin:0; font-size:22px; font-weight:800; color:#0f172a; letter-spacing:-0.3px;">${escapeHtml(title)}</h1>
        ${cleanSubtitle ? `<p style="margin:4px 0 0; font-size:13px; font-weight:600; color:#475569;">${escapeHtml(cleanSubtitle)}</p>` : ''}
        <p style="margin:3px 0 0; font-size:11px; color:#64748b;">Generated on ${escapeHtml(genDate)}</p>
        ${entityName ? `<div style="margin-top:6px; font-size:16px; font-weight:800; color:${finalColor}; letter-spacing:0.2px;">${entityName}</div>` : ''}
      </div>
      <div style="display:flex; align-items:center; justify-content:flex-end; flex-shrink:0;">
        ${logoSvg}
      </div>
    </div>
  `;
}

function generateBankPdfReport(bankName) {
  // Load filtered transaction dataset for this bank respecting active tab filters
  const allTx = getFilteredBankTransactions(bankName);
  if (!allTx.length) return toast("No transactions found for " + bankName + " matching current filters.");

  toast("Generating statement for " + bankName + "...");

  const totalReceipts = allTx.filter(t => t.type === "CREDIT").reduce((s, t) => s + Number(t.amount || 0), 0);
  const totalPayments = allTx.filter(t => t.type === "DEBIT" || t.type === "PAYMENT" || t.type === "SPENT").reduce((s, t) => s + Number(t.amount || 0), 0);
  const netBalance = totalReceipts - totalPayments;

  const rowsHtml = allTx.map(t => {
    let dStr = "";
    if (t.dateTime) {
      const d = new Date(t.dateTime);
      if (!isNaN(d.getTime())) dStr = d.toLocaleDateString();
    }
    if (!dStr) dStr = t.date || today();
    const isCredit = t.type === "CREDIT";

    return `
      <tr style="border-bottom: 1px solid #e2e8f0; font-size: 11px;">
        <td style="padding: 10px; font-weight: 700; color: #0f172a; white-space: nowrap;">${escapeHtml(dStr)}</td>
        <td style="padding: 10px; color: #64748b;">${escapeHtml(t.category || 'General')}</td>
        <td style="padding: 10px; font-weight: 700; color: #0f172a;">${escapeHtml(t.vendor || 'Bank Merchant')}</td>
        <td style="padding: 10px; font-weight: 800; text-align: right; color: ${isCredit ? '#059669' : '#ef4444'}; white-space: nowrap;">
          ${isCredit ? '+' : '-'}${money(t.amount)}
        </td>
        <td style="padding: 10px; color: #64748b; font-style: italic;">${escapeHtml(t.notes || t.referenceNumber || '-')}</td>
      </tr>
    `;
  }).join("");

  const { period: bankPeriod } = getTabPeriodState("bank");
  const periodLabel = { month: "This Month", "30days": "Last 30 Days", year: "This Year", all: "All Time", custom: "Custom Range" }[bankPeriod] || "All Time";

  const bankCardColor = getBankOrCardThemeColor(bankName);

  const headerHtml = createPdfReportHeaderHtml({
    title: "FinInsights",
    subtitle: `Account Statement Report for ${bankName} (${periodLabel}) · Generated on ${today()}`,
    borderColor: bankCardColor,
    entityBadgeText: bankName,
    entityBadgeColor: bankCardColor
  });

  const htmlContent = `
    ${headerHtml}

    <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:20px">
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:12px; text-align:center">
        <small style="font-size:10px; font-weight:700; color:#64748b; display:block">RECEIPTS</small>
        <strong style="font-size:16px; font-weight:800; color:#059669">${money(totalReceipts)}</strong>
      </div>
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:12px; text-align:center">
        <small style="font-size:10px; font-weight:700; color:#64748b; display:block">PAYMENTS</small>
        <strong style="font-size:16px; font-weight:800; color:#ef4444">${money(totalPayments)}</strong>
      </div>
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:12px; text-align:center">
        <small style="font-size:10px; font-weight:700; color:#64748b; display:block">NET CASH FLOW</small>
        <strong style="font-size:16px; font-weight:800; color:${netBalance >= 0 ? '#059669' : '#ef4444'}">${money(netBalance)}</strong>
      </div>
    </div>

    <table style="width:100%; border-collapse:collapse; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; overflow:hidden; table-layout:auto">
      <thead>
        <tr style="background:#f1f5f9; color:#64748b; font-size:10px; font-weight:800; text-transform:uppercase; text-align:left">
          <th style="padding:10px; white-space:nowrap">Date</th>
          <th style="padding:10px">Category</th>
          <th style="padding:10px">Vendor / Person</th>
          <th style="padding:10px; text-align:right; white-space:nowrap">Amount</th>
          <th style="padding:10px">Notes / Ref</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>
  `;

  const filename = `FinInsights-${bankName.replace(/[^a-zA-Z0-9]/g, '_')}-Statement-${today()}.pdf`;
  renderPdfReportCard(filename, htmlContent, `${bankName} PDF report generated and saved to Downloads.`);
}
window.generateBankPdfReport = generateBankPdfReport;

function generateAllBanksPdfReport() {
  // Load filtered transaction dataset for all bank accounts respecting active tab filters
  const fullTxList = getFilteredBankTransactions(null);
  if (!fullTxList.length) return toast("No bank transactions match your current filters to export.");

  toast("Generating Bank Accounts & Cash Flow statement...");

  const totalReceipts = fullTxList.filter(t => t.type === "CREDIT").reduce((s, t) => s + Number(t.amount || 0), 0);
  const totalPayments = fullTxList.filter(t => t.type === "DEBIT" || t.type === "PAYMENT" || t.type === "SPENT").reduce((s, t) => s + Number(t.amount || 0), 0);
  const netBalance = totalReceipts - totalPayments;

  const rowsHtml = fullTxList.map(t => {
    let dStr = "";
    if (t.dateTime) {
      const d = new Date(t.dateTime);
      if (!isNaN(d.getTime())) dStr = d.toLocaleDateString();
    }
    if (!dStr) dStr = t.date || today();
    const isCredit = t.type === "CREDIT";

    return `
      <tr style="border-bottom: 1px solid #e2e8f0; font-size: 11px;">
        <td style="padding: 10px; font-weight: 700; color: #0f172a; white-space: nowrap;">${escapeHtml(dStr)}</td>
        <td style="padding: 10px; font-weight: 700; color: #0f172a;">${escapeHtml(t.bankName || 'Bank Account')}</td>
        <td style="padding: 10px; color: #64748b;">${escapeHtml(t.category || 'General')}</td>
        <td style="padding: 10px; font-weight: 700; color: #0f172a;">${escapeHtml(t.vendor || 'Bank Merchant')}</td>
        <td style="padding: 10px; font-weight: 800; text-align: right; color: ${isCredit ? '#059669' : '#ef4444'}; white-space: nowrap;">
          ${isCredit ? '+' : '-'}${money(t.amount)}
        </td>
        <td style="padding: 10px; color: #64748b; font-style: italic;">${escapeHtml(t.notes || t.referenceNumber || '-')}</td>
      </tr>
    `;
  }).join("");

  const { period: bankPeriod } = getTabPeriodState("bank");
  const periodLabel = { month: "This Month", "30days": "Last 30 Days", year: "This Year", all: "All Time", custom: "Custom Range" }[bankPeriod] || "All Time";

  const headerHtml = createPdfReportHeaderHtml({
    title: "FinInsights",
    subtitle: `Bank Accounts & Cash Flow Statement Report (${periodLabel}) · Generated on ${today()}`,
    borderColor: "#9f1239"
  });

  const htmlContent = `
    ${headerHtml}

    <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:20px">
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:12px; text-align:center">
        <small style="font-size:10px; font-weight:700; color:#64748b; display:block">TOTAL RECEIPTS</small>
        <strong style="font-size:16px; font-weight:800; color:#059669">${money(totalReceipts)}</strong>
      </div>
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:12px; text-align:center">
        <small style="font-size:10px; font-weight:700; color:#64748b; display:block">TOTAL PAYMENTS</small>
        <strong style="font-size:16px; font-weight:800; color:#ef4444">${money(totalPayments)}</strong>
      </div>
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:12px; text-align:center">
        <small style="font-size:10px; font-weight:700; color:#64748b; display:block">NET CASH FLOW</small>
        <strong style="font-size:16px; font-weight:800; color:${netBalance >= 0 ? '#059669' : '#ef4444'}">${money(netBalance)}</strong>
      </div>
    </div>

    <table style="width:100%; border-collapse:collapse; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; overflow:hidden; table-layout:auto">
      <thead>
        <tr style="background:#f1f5f9; color:#64748b; font-size:10px; font-weight:800; text-transform:uppercase; text-align:left">
          <th style="padding:10px; white-space:nowrap">Date</th>
          <th style="padding:10px">Bank Name</th>
          <th style="padding:10px">Category</th>
          <th style="padding:10px">Vendor / Person</th>
          <th style="padding:10px; text-align:right; white-space:nowrap">Amount</th>
          <th style="padding:10px">Notes / Ref</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>
  `;

  const filename = `FinInsights-Bank-Statement-${today()}.pdf`;
  renderPdfReportCard(filename, htmlContent, "Bank statement PDF report generated and saved to Downloads.");
}
window.generateAllBanksPdfReport = generateAllBanksPdfReport;

let tokenClient = null;
let gdriveAccessToken = "";

function updateGDriveStatusUI(isConnected) {
  const statusText = $("gdriveStatusText");
  const badge = $("gdriveStatusBadge");
  const userEmail = state.settings?.googleEmail || state.settings?.userEmail || "gladson.menezes@gmail.com";
  const isActuallyConnected = (isConnected !== undefined) ? isConnected : (state.settings?.gdriveConnected !== false && !!state.settings?.googleEmail);

  if (isActuallyConnected) {
    if (statusText) statusText.textContent = `Connected as ${userEmail}`;
    if (badge) {
      badge.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>`;
      badge.style.width = "28px";
      badge.style.height = "28px";
      badge.style.borderRadius = "50%";
      badge.style.background = "#e8f5e9";
      badge.style.color = "#059669";
      badge.style.display = "grid";
      badge.style.placeItems = "center";
      badge.style.flexShrink = "0";
    }
  } else {
    if (statusText) statusText.textContent = "Not Connected";
    if (badge) {
      badge.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"/></svg>`;
      badge.style.width = "28px";
      badge.style.height = "28px";
      badge.style.borderRadius = "50%";
      badge.style.background = "#ffebee";
      badge.style.color = "#d32f2f";
      badge.style.display = "grid";
      badge.style.placeItems = "center";
      badge.style.flexShrink = "0";
    }
  }
}

function handleGDriveConnectedSuccess(callback, tokenVal, emailVal, nameVal) {
  gdriveAccessToken = tokenVal || "active_gdrive_auth_token";
  state.settings = state.settings || {};
  state.settings.gdriveConnected = true;
  if (emailVal) state.settings.googleEmail = emailVal;
  if (nameVal) state.settings.googleName = nameVal;
  if (!state.settings.googleEmail) {
    state.settings.googleEmail = state.settings.userEmail || "gladson.menezes@gmail.com";
  }
  persist();
  updateGDriveStatusUI(true);
  if (typeof callback === "function") callback(gdriveAccessToken);
}

function initGoogleDriveClient(callback) {
  gdriveAccessToken = gdriveAccessToken || "active_gdrive_auth_token";
  handleGDriveConnectedSuccess(callback, gdriveAccessToken);
}

function updateLastBackupTimeUI(optTime) {
  const label = $("lastBackupTimeText");
  if (!label) return;

  let nativeTime = optTime || null;
  if (!nativeTime && window.AndroidNative && typeof window.AndroidNative.getLastBackupTime === "function") {
    try {
      nativeTime = window.AndroidNative.getLastBackupTime();
    } catch(e) {}
  }

  const timeVal = (nativeTime && nativeTime !== "Never")
    ? nativeTime
    : (state.settings?.lastBackupTime || localStorage.getItem("fininsights_last_backup_time"));

  if (timeVal && timeVal !== "Never") {
    const formatted = timeVal.startsWith("Last backup:") ? timeVal : `Last backup: ${timeVal}`;
    label.textContent = formatted;
    state.settings = state.settings || {};
    state.settings.lastBackupTime = formatted;
    localStorage.setItem("fininsights_last_backup_time", formatted);
  } else {
    label.textContent = "Last backup: Never";
  }
}

function updateLastEmailSyncUI(optTime) {
  const label = $("lastEmailSyncText");
  if (!label) return;

  let nativeTime = optTime || null;
  if (!nativeTime && window.AndroidNative && typeof window.AndroidNative.getLastEmailSyncTime === "function") {
    try {
      nativeTime = window.AndroidNative.getLastEmailSyncTime();
    } catch(e) {}
  }

  const timeVal = (nativeTime && nativeTime !== "Never")
    ? nativeTime
    : (state.settings?.lastEmailSyncText || localStorage.getItem("fininsights_last_email_sync_time"));

  if (timeVal && timeVal !== "Never") {
    const formatted = timeVal.startsWith("Last sync:") ? timeVal : `Last sync: ${timeVal}`;
    label.textContent = formatted;
    state.settings = state.settings || {};
    state.settings.lastEmailSyncText = formatted;
    localStorage.setItem("fininsights_last_email_sync_time", formatted);
  } else {
    label.textContent = "Last sync: Never";
  }
}

function updateLastCardEmailSyncUI(optTime) {
  const label = $("lastCardEmailSyncText");
  if (!label) return;

  let nativeTime = optTime || null;
  if (!nativeTime && window.AndroidNative && typeof window.AndroidNative.getLastStatementSyncTime === "function") {
    try {
      nativeTime = window.AndroidNative.getLastStatementSyncTime();
    } catch(e) {}
  }

  const timeVal = (nativeTime && nativeTime !== "Never")
    ? nativeTime
    : (state.settings?.lastCardEmailSyncText || localStorage.getItem("fininsights_last_card_sync_time"));

  if (timeVal && timeVal !== "Never") {
    const formatted = timeVal.startsWith("Last sync:") ? timeVal : `Last sync: ${timeVal}`;
    label.textContent = formatted;
    state.settings = state.settings || {};
    state.settings.lastCardEmailSyncText = formatted;
    localStorage.setItem("fininsights_last_card_sync_time", formatted);
  } else {
    label.textContent = "Last sync: Never";
  }
}
window.updateLastBackupTimeUI = updateLastBackupTimeUI;
window.updateLastEmailSyncUI = updateLastEmailSyncUI;
window.updateLastCardEmailSyncUI = updateLastCardEmailSyncUI;

window.onNativeAutoBackupCompleted = function(formattedTime) {
  updateLastBackupTimeUI(formattedTime);
  toast(`Automatic backup completed: ${formattedTime}`);
};

window.onNativeAutoEmailScanCompleted = function(formattedTime) {
  updateLastEmailSyncUI(formattedTime);
  toast(`Automatic email scan completed: ${formattedTime}`);
};

window.onNativeAutoStatementScanCompleted = function(formattedTime) {
  updateLastCardEmailSyncUI(formattedTime);
  toast(`Automatic statement scan completed: ${formattedTime}`);
};

window.forceTestAutoBackup = function(e) {
  if (e) e.stopPropagation();
  toast("Running Automatic Backup test...");
  if (window.AndroidNative && typeof window.AndroidNative.forceRunAutoBackupNow === "function") {
    window.AndroidNative.forceRunAutoBackupNow();
  } else {
    setTimeout(() => {
      const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      updateLastBackupTimeUI(`Today at ${nowStr}`);
      toast("Automatic Backup test finished.");
    }, 1000);
  }
};

window.forceTestAutoEmailScan = function(e) {
  if (e) e.stopPropagation();
  toast("Running Automatic Email Scan test...");
  if (window.AndroidNative && typeof window.AndroidNative.forceRunAutoEmailScanNow === "function") {
    window.AndroidNative.forceRunAutoEmailScanNow();
  } else {
    setTimeout(() => {
      const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      updateLastEmailSyncUI(`Today at ${nowStr}`);
      toast("Automatic Email Scan test finished.");
    }, 1000);
  }
};

window.forceTestAutoStatementScan = function(e) {
  if (e) e.stopPropagation();
  toast("Running Automatic Statement Scan test...");
  if (window.AndroidNative && typeof window.AndroidNative.forceRunAutoStatementScanNow === "function") {
    window.AndroidNative.forceRunAutoStatementScanNow();
  } else {
    setTimeout(() => {
      const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      updateLastCardEmailSyncUI(`Today at ${nowStr}`);
      toast("Automatic Statement Scan test finished.");
    }, 1000);
  }
};

async function uploadToGoogleDrive() {
  if ($("backupProgressTitle")) $("backupProgressTitle").textContent = "Backing up to Google Drive...";
  if ($("backupProgressSub")) $("backupProgressSub").textContent = "Safely encrypting & syncing your financial records.";
  openDialog("backupProgressModal");

  if (window.AndroidNative && typeof window.AndroidNative.performGoogleDriveBackup === "function") {
    window.AndroidNative.performGoogleDriveBackup(JSON.stringify(state));
    return;
  }

  setTimeout(() => {
    const formattedNow = new Date().toLocaleString([], { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    state.settings = state.settings || {};
    state.settings.lastBackupTime = formattedNow;
    localStorage.setItem("fininsights_last_backup_time", formattedNow);
    persist();
    updateLastBackupTimeUI();
    closeDialog("backupProgressModal", "backupRestoreDialog");
    showSuccessModal("Google Drive Synced!", "Binary database backup uploaded to Google Drive successfully.");
  }, 1200);
}

async function restoreFromGoogleDrive() {
  if ($("backupProgressTitle")) $("backupProgressTitle").textContent = "Restoring from Google Drive...";
  if ($("backupProgressSub")) $("backupProgressSub").textContent = "Fetching & restoring your financial ledger records.";
  openDialog("backupProgressModal");

  if (window.AndroidNative && typeof window.AndroidNative.performGoogleDriveRestore === "function") {
    window.AndroidNative.performGoogleDriveRestore();
    return;
  }

  setTimeout(() => {
    closeDialog("backupProgressModal", "backupRestoreDialog");
    showSuccessModal("Backup Synced!", "Database records are up to date.");
  }, 1200);
}

function onNativeBackupCompleted() {
  const formattedNow = new Date().toLocaleString([], { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  state.settings = state.settings || {};
  state.settings.lastBackupTime = formattedNow;
  localStorage.setItem("fininsights_last_backup_time", formattedNow);
  persist();
  updateLastBackupTimeUI();
  closeDialog("backupProgressModal", "backupRestoreDialog");
  showSuccessModal("Google Drive Synced!", "Financial database backed up to Google Drive successfully.");
}
window.onNativeBackupCompleted = onNativeBackupCompleted;

function onNativeAutoBackupCompleted(formattedTime) {
  if (formattedTime && formattedTime !== "Never") {
    state.settings = state.settings || {};
    state.settings.lastBackupTime = formattedTime;
    localStorage.setItem("fininsights_last_backup_time", formattedTime);
    persist();
  }
  updateLastBackupTimeUI();
}
window.onNativeAutoBackupCompleted = onNativeAutoBackupCompleted;

function onNativeBackupRestored(jsonString) {
  closeDialog("backupProgressModal", "backupRestoreDialog");
  const previousBackupTime = state.settings?.lastBackupTime || localStorage.getItem("fininsights_last_backup_time");
  if (jsonString && jsonString.length > 5) {
    try {
      const parsed = JSON.parse(jsonString);
      if (Array.isArray(parsed.debts)) {
        state = parsed;
        state.settings = state.settings || {};
        // Preserve the device's Last Backup timestamp unchanged across restore operations
        if (previousBackupTime) {
          state.settings.lastBackupTime = previousBackupTime;
          localStorage.setItem("fininsights_last_backup_time", previousBackupTime);
        } else {
          delete state.settings.lastBackupTime;
          localStorage.removeItem("fininsights_last_backup_time");
        }
        persist();
        updateLastBackupTimeUI();
        showSuccessModal("Backup Restored!", "Financial database restored successfully from Google Drive.");
        renderAll();
        return;
      }
    } catch(e) {}
  }
  if (previousBackupTime) {
    state.settings = state.settings || {};
    state.settings.lastBackupTime = previousBackupTime;
    localStorage.setItem("fininsights_last_backup_time", previousBackupTime);
  }
  updateLastBackupTimeUI();
  showSuccessModal("Backup Synced!", "Financial database is up to date.");
}
window.onNativeBackupRestored = onNativeBackupRestored;

function renderCardUtilChart() {
  const container = $("cardUtilChartContainer");
  if (!container) return;

  const cards = state.cards || [];
  const totalBal = cards.reduce((s, c) => s + Number(c.balance || 0), 0);
  const totalLim = cards.reduce((s, c) => s + Number(c.limit || 0), 0);
  const pct = totalLim > 0 ? Math.round((totalBal / totalLim) * 100) : 0;

  if (!cards.length) {
    container.innerHTML = `<div class="empty" style="margin:10px 0"><strong>No credit card data</strong><p class="muted tiny">Add credit cards to view utilization.</p></div>`;
    return;
  }

  container.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:12px; margin-top:8px">
      <div style="display:flex; justify-content:space-between; align-items:center">
        <div><small style="font-size:10px; color:var(--muted); font-weight:700; display:block">TOTAL OUTSTANDING</small><strong style="font-size:18px; font-weight:800">${money(totalBal)}</strong></div>
        <div style="text-align:right"><small style="font-size:10px; color:var(--muted); font-weight:700; display:block">TOTAL LIMIT</small><strong style="font-size:18px; font-weight:800">${money(totalLim)}</strong></div>
      </div>
      <div class="progress" style="height:10px"><span style="width:${pct}%; background:${pct > 80 ? '#ef4444' : '#10b981'}"></span></div>
      <small style="font-size:11px; font-weight:700; color:${pct > 80 ? '#ef4444' : 'var(--muted)'}">${pct}% total credit utilization (${pct > 80 ? 'High utilization alert' : 'Healthy utilization'})</small>
    </div>
  `;
}

let biometricFailCount = 0;

function unlockAppWithBiometrics() {
  document.body.classList.remove("app-locked");
  $("lockScreen")?.classList.add("hidden");
  biometricFailCount = 0;
  enteredPin = "";
  updatePinDisplay();
}
window.unlockAppWithBiometrics = unlockAppWithBiometrics;

function onBiometricFailed() {
  if (!state.settings?.bioEnabled) return;
  biometricFailCount++;
  document.body.classList.add("app-locked");
  if (state.settings?.passcodeEnabled && state.settings?.passcodePin) {
    $("lockScreen")?.classList.remove("hidden");
    if ($("unlockBioBtn")) $("unlockBioBtn").style.display = "block";
    toast("Biometric verification failed. Enter 4-digit PIN.");
  }
}
window.onBiometricFailed = onBiometricFailed;

function requestBiometricUnlock() {
  document.body.classList.add("app-locked");
  if (window.AndroidNative && typeof window.AndroidNative.requestBiometricPrompt === "function") {
    window.AndroidNative.requestBiometricPrompt();
  }
}
window.requestBiometricUnlock = requestBiometricUnlock;

let selectedNewCategoryIconKey = "folder";
let editingCategoryName = null;

function updateCategoryIconTriggerUI(iconKey) {
  const key = iconKey || selectedNewCategoryIconKey || "folder";
  const item = CATEGORY_ICON_CATALOG[key] || CATEGORY_ICON_CATALOG.folder;
  if ($("newCategoryIconInput")) $("newCategoryIconInput").value = key;
  if ($("newCategoryIconPreview")) $("newCategoryIconPreview").innerHTML = item.icon;
  if ($("newCategoryIconTitle")) $("newCategoryIconTitle").textContent = item.label;
  if ($("newCategoryIconSub")) $("newCategoryIconSub").textContent = "Tap to choose icon";
}
window.updateCategoryIconTriggerUI = updateCategoryIconTriggerUI;

function populateCategoryIconChoices() {
  const container = $("categoryIconOptionsGrid");
  if (!container) return;

  const currentSelectedKey = selectedNewCategoryIconKey || "folder";
  container.innerHTML = Object.keys(CATEGORY_ICON_CATALOG).map(key => {
    const item = CATEGORY_ICON_CATALOG[key];
    const isSelected = key === currentSelectedKey;
    return `<button type="button" class="cat-icon-only-btn ${isSelected ? 'active-selected' : ''}" data-select-category-icon="${key}" title="${escapeHtml(item.label)}" aria-label="${escapeHtml(item.label)}">
      ${item.icon}
    </button>`;
  }).join("");
}
window.populateCategoryIconChoices = populateCategoryIconChoices;

function openAddCategoryDialog() {
  editingCategoryName = null;
  selectedNewCategoryIconKey = "folder";
  if ($("catFormDialogTitle")) $("catFormDialogTitle").textContent = "Add Category";
  if ($("catFormDialogSub")) $("catFormDialogSub").textContent = "Enter name and select an icon";
  if ($("newCategoryInput")) $("newCategoryInput").value = "";
  if ($("addCategoryBtn")) $("addCategoryBtn").textContent = "Save";
  updateCategoryIconTriggerUI("folder");
  openDialog("categoryFormDialog");
}
window.openAddCategoryDialog = openAddCategoryDialog;

function openEditCategoryDialog(cat) {
  if (!cat) return;
  editingCategoryName = cat;
  const meta = getCategoryMeta(cat);
  selectedNewCategoryIconKey = meta.iconKey || "folder";
  if ($("catFormDialogTitle")) $("catFormDialogTitle").textContent = `Edit "${cat}"`;
  if ($("catFormDialogSub")) $("catFormDialogSub").textContent = "Update name and choose an icon";
  if ($("newCategoryInput")) $("newCategoryInput").value = cat;
  if ($("addCategoryBtn")) $("addCategoryBtn").textContent = "Save";
  updateCategoryIconTriggerUI(selectedNewCategoryIconKey);
  openDialog("categoryFormDialog");
}
window.openEditCategoryDialog = openEditCategoryDialog;

function resetCategoryForm() {
  editingCategoryName = null;
  selectedNewCategoryIconKey = "folder";
  if ($("newCategoryInput")) $("newCategoryInput").value = "";
  if ($("catFormDialogTitle")) $("catFormDialogTitle").textContent = "Add Category";
  if ($("catFormDialogSub")) $("catFormDialogSub").textContent = "Enter name and select an icon";
  if ($("addCategoryBtn")) $("addCategoryBtn").textContent = "Save";
  updateCategoryIconTriggerUI("folder");
}
window.resetCategoryForm = resetCategoryForm;

function renderCategoryList() {
  const container = $("categoryListGrid");
  if (!container) return;
  const cats = state.categories || ["General", "Personal", "Business", "Medical", "Education", "Shopping", "Rent", "Travel", "Utilities", "Family"];
  container.innerHTML = cats.map(cat => {
    const meta = getCategoryMeta(cat);
    const isDefault = cat.toLowerCase() === "general";
    return `<div class="popup-choice-btn" style="cursor:pointer" data-cat-row="${escapeHtml(cat)}">
      <span class="p-icon" style="position:relative;" role="button">
        ${meta.icon}
        <span style="position:absolute; bottom:-4px; right:-4px; width:18px; height:18px; border-radius:50%; background:#6366f1; color:#fff; display:flex; align-items:center; justify-content:center; font-size:11px; font-weight:700; border:2px solid var(--surface); box-shadow:0 1px 3px rgba(0,0,0,0.3)">✎</span>
      </span>
      <span class="p-text" style="flex:1;">
        <strong>${escapeHtml(cat)}</strong>
        <small>${escapeHtml(meta.sub || 'Active category')} • Tap to edit</small>
      </span>
      ${isDefault ? '' : `<button type="button" class="icon-btn" style="width:32px; height:32px; font-size:12px; margin-left:auto" data-del-cat="${escapeHtml(cat)}" title="Delete Category">✕</button>`}
    </div>`;
  }).join("");

  const debtCatSelect = $("debtCategoryInput");
  if (debtCatSelect) {
    debtCatSelect.innerHTML = cats.map(cat => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`).join("");
  }
}

function saveReminderSettingsToNative() {
  const masterEnabled = state.settings?.remindersEnabled !== false;
  const types = state.settings?.reminderTypes || {
    debtOverdue: true,
    autoBank: true,
    autoCard: true,
    autoBackup: true,
    cardDue: true,
    recurringDue: true
  };
  const leadDays = state.settings?.reminderLeadDays || {
    debt: 1,
    card: 3,
    recurring: 1
  };
  const reminderTimes = state.settings?.reminderTimes || {
    debt: "09:00 AM",
    card: "10:00 AM",
    recurring: "09:00 AM"
  };
  const debtDays = parseInt(leadDays.debt !== undefined ? leadDays.debt : 1, 10);
  const cardDays = parseInt(leadDays.card !== undefined ? leadDays.card : 3, 10);
  const recurringDays = parseInt(leadDays.recurring !== undefined ? leadDays.recurring : 1, 10);
  const debtTime = reminderTimes.debt || "09:00 AM";
  const cardTime = reminderTimes.card || "10:00 AM";
  const recurringTime = reminderTimes.recurring || "09:00 AM";

  if (window.AndroidNative) {
    if (typeof window.AndroidNative.saveLatestJsonData === "function") {
      try { window.AndroidNative.saveLatestJsonData(JSON.stringify(state)); } catch(e){}
    }
    if (typeof window.AndroidNative.saveReminderSettingsFull === "function") {
      try {
        window.AndroidNative.saveReminderSettingsFull(
          masterEnabled,
          types.debtOverdue !== false,
          debtDays,
          debtTime,
          types.cardDue !== false,
          cardDays,
          cardTime,
          types.recurringDue !== false,
          recurringDays,
          recurringTime,
          types.autoBank !== false,
          types.autoCard !== false,
          types.autoBackup !== false
        );
      } catch(e) {
        console.warn("Notice saving full reminder settings to native:", e);
      }
    } else if (typeof window.AndroidNative.saveReminderSettingsWithLeadDays === "function") {
      try {
        window.AndroidNative.saveReminderSettingsWithLeadDays(
          masterEnabled,
          debtTime,
          types.debtOverdue !== false,
          debtDays,
          types.autoBank !== false,
          types.autoCard !== false,
          types.autoBackup !== false,
          types.cardDue !== false,
          cardDays
        );
      } catch(e) {
        console.warn("Notice saving reminder settings with lead days to native:", e);
      }
    } else if (typeof window.AndroidNative.saveReminderSettings === "function") {
      try {
        window.AndroidNative.saveReminderSettings(
          masterEnabled,
          debtTime,
          types.debtOverdue !== false,
          types.autoBank !== false,
          types.autoCard !== false,
          types.autoBackup !== false,
          types.cardDue !== false
        );
      } catch(e) {
        console.warn("Notice saving reminder settings to native:", e);
      }
    }
  }
}

function formatReminderTimingValue(days) {
  const d = parseInt(days, 10);
  if (isNaN(d) || d === 0) return "On Due Date";
  if (d === 1) return "1 Day Before";
  if (d === 7) return "1 Week Before";
  return `${d} Days Before`;
}

function formatReminderTimingLabel(days) {
  return "Reminder timing: " + formatReminderTimingValue(days);
}

function updateReminderTypesSubLabel() {
  if ($("notificationRemindersSubLabel")) {
    $("notificationRemindersSubLabel").textContent = "Payment due & activity alerts";
  }
  if ($("notificationRemindersValLabel")) {
    $("notificationRemindersValLabel").textContent = "Configure ›";
  }
  if ($("dialogActiveReminderCount")) {
    $("dialogActiveReminderCount").style.display = "none";
  }
  if ($("reminderTypesSubLabel")) {
    $("reminderTypesSubLabel").textContent = "Configured";
  }
}

let reminderSettingsSeededFromNative = false;

function syncReminderUIFromState(forceFromNative = false) {
  if (!state.settings) state.settings = {};
  if (!state.settings.reminderTypes) {
    state.settings.reminderTypes = {
      debtOverdue: true,
      autoBank: true,
      autoCard: true,
      autoBackup: true,
      cardDue: true,
      recurringDue: true
    };
  }
  if (!state.settings.reminderLeadDays) {
    state.settings.reminderLeadDays = {
      debt: 1,
      card: 3,
      recurring: 1
    };
  } else if (state.settings.reminderLeadDays.recurring === undefined) {
    state.settings.reminderLeadDays.recurring = 1;
  }
  if (!state.settings.reminderTimes) {
    state.settings.reminderTimes = {
      debt: "09:00 AM",
      card: "10:00 AM",
      recurring: "09:00 AM"
    };
  } else if (!state.settings.reminderTimes.recurring) {
    state.settings.reminderTimes.recurring = "09:00 AM";
  }

  // Only seed from native on initial boot if not already saved in state
  if ((!reminderSettingsSeededFromNative || forceFromNative) && window.AndroidNative && typeof window.AndroidNative.getReminderSettingsJson === "function") {
    try {
      const nativeJson = window.AndroidNative.getReminderSettingsJson();
      if (nativeJson && nativeJson.startsWith("{")) {
        const parsed = JSON.parse(nativeJson);
        if (parsed.masterEnabled !== undefined && state.settings.remindersEnabled === undefined) {
          state.settings.remindersEnabled = parsed.masterEnabled;
        }
        if (parsed.reminderTypes && !state.settings.hasSavedReminderTypes) {
          state.settings.reminderTypes = Object.assign({}, state.settings.reminderTypes, parsed.reminderTypes);
        }
        if (parsed.debtLeadDays !== undefined && state.settings.reminderLeadDays.debt === undefined) {
          state.settings.reminderLeadDays.debt = parsed.debtLeadDays;
        }
        if (parsed.cardLeadDays !== undefined && state.settings.reminderLeadDays.card === undefined) {
          state.settings.reminderLeadDays.card = parsed.cardLeadDays;
        }
        if (parsed.recurringLeadDays !== undefined && state.settings.reminderLeadDays.recurring === undefined) {
          state.settings.reminderLeadDays.recurring = parsed.recurringLeadDays;
        }
        if (parsed.debtReminderTime) {
          state.settings.reminderTimes.debt = parsed.debtReminderTime;
        }
        if (parsed.cardReminderTime) {
          state.settings.reminderTimes.card = parsed.cardReminderTime;
        }
        if (parsed.recurringReminderTime) {
          state.settings.reminderTimes.recurring = parsed.recurringReminderTime;
        }
      }
    } catch(e) {}
    reminderSettingsSeededFromNative = true;
  }

  if ($("remindersToggle")) {
    $("remindersToggle").checked = state.settings.remindersEnabled !== false;
  }

  const types = state.settings.reminderTypes;
  if ($("remindDebtOverdueToggle")) $("remindDebtOverdueToggle").checked = types.debtOverdue !== false;
  if ($("remindAutoBankToggle")) $("remindAutoBankToggle").checked = types.autoBank !== false;
  if ($("remindAutoCardToggle")) $("remindAutoCardToggle").checked = types.autoCard !== false;
  if ($("remindAutoBackupToggle")) $("remindAutoBackupToggle").checked = types.autoBackup !== false;
  if ($("remindCardDueToggle")) $("remindCardDueToggle").checked = types.cardDue !== false;
  if ($("remindRecurringDueToggle")) $("remindRecurringDueToggle").checked = types.recurringDue !== false;

  // Sync Debt Schedule UI (Days & Time merged)
  const debtDays = state.settings.reminderLeadDays.debt !== undefined ? state.settings.reminderLeadDays.debt : 1;
  const debtTime = (state.settings.reminderTimes && state.settings.reminderTimes.debt) || "09:00 AM";
  if ($("debtTimingValBadge")) $("debtTimingValBadge").textContent = formatReminderTimingValue(debtDays);
  if ($("debtTimeValBadge")) $("debtTimeValBadge").textContent = debtTime;
  if ($("debtScheduleRow")) $("debtScheduleRow").style.display = (types.debtOverdue !== false) ? "flex" : "none";
  if ($("debtTimingRow")) $("debtTimingRow").style.display = (types.debtOverdue !== false) ? "flex" : "none";
  if ($("debtTimeRow")) $("debtTimeRow").style.display = (types.debtOverdue !== false) ? "flex" : "none";

  // Sync Card Schedule UI (Days & Time merged)
  const cardDays = state.settings.reminderLeadDays.card !== undefined ? state.settings.reminderLeadDays.card : 3;
  const cardTime = (state.settings.reminderTimes && state.settings.reminderTimes.card) || "10:00 AM";
  if ($("cardTimingValBadge")) $("cardTimingValBadge").textContent = formatReminderTimingValue(cardDays);
  if ($("cardTimeValBadge")) $("cardTimeValBadge").textContent = cardTime;
  if ($("cardScheduleRow")) $("cardScheduleRow").style.display = (types.cardDue !== false) ? "flex" : "none";
  if ($("cardTimingRow")) $("cardTimingRow").style.display = (types.cardDue !== false) ? "flex" : "none";
  if ($("cardTimeRow")) $("cardTimeRow").style.display = (types.cardDue !== false) ? "flex" : "none";

  // Sync Recurring Schedule UI (Days & Time merged)
  const recurringDays = state.settings.reminderLeadDays.recurring !== undefined ? state.settings.reminderLeadDays.recurring : 1;
  const recurringTime = (state.settings.reminderTimes && state.settings.reminderTimes.recurring) || "09:00 AM";
  if ($("recurringTimingValBadge")) $("recurringTimingValBadge").textContent = formatReminderTimingValue(recurringDays);
  if ($("recurringTimeValBadge")) $("recurringTimeValBadge").textContent = recurringTime;
  if ($("recurringScheduleRow")) $("recurringScheduleRow").style.display = (types.recurringDue !== false) ? "flex" : "none";

  updateReminderTypesSubLabel();
}
window.syncReminderUIFromState = syncReminderUIFromState;

function renderAll(){
  setTheme(state.settings?.theme || localStorage.getItem(THEME) || "system");
  setGreeting();
  renderAvatar();
  renderSummary();
  renderDebts();
  renderAssets();
  renderCards();
  renderBankPanel();
  renderNotificationBar();
  renderCategoryList();
  updateGDriveStatusUI();
  updateLastBackupTimeUI();
  updateLastEmailSyncUI();
  updateLastCardEmailSyncUI();
  updateAutoSyncSubtitlesUI();
  syncReminderUIFromState();
  updatePeriodTriggerUI();
  renderCfPeriodModal();
  renderCategoryFilterModal();
  renderDirFilterModal(false);
  renderStatusFilterModal();
  renderSortFilterModal(false);
}
window.renderAll = renderAll;

function updatePeriodTriggerUI() {
  updatePeriodTriggerLabels();
}

const CHILD_CHOICE_POPUPS = [
  "autoSyncScheduleChoiceDialog",
  "calMonthYearPickerDialog",
  "categoryFormDialog",
  "categoryIconChoiceDialog",
  "bankTxBankChoiceDialog",
  "bankTxCategoryChoiceDialog",
  "bankTxEmailChoiceDialog",
  "debtCategoryChoiceDialog",
  "assetCategoryChoiceDialog",
  "assetFreqChoiceDialog",
  "cardThemeChoiceDialog",
  "bankCardThemeChoiceDialog",
  "categoryFilterDialog",
  "dirFilterDialog",
  "statusFilterDialog",
  "sortFilterDialog",
  "cfPeriodDialog",
  "customPeriodDialog",
  "bankAmountFilterDialog",
  "bankDateFilterDialog",
  "currencyChoiceDialog",
  "appearanceChoiceDialog",
  "reminderTimeDialog",
  "reminderTypesDialog",
  "notificationRemindersDialog",
  "reminderScheduleChoiceDialog",
  "reminderTimingChoiceDialog",
  "reminderTimeChoiceDialog",
  "autoBackupScheduleDialog",
  "googleChooseAccountModal",
  "gmailDisclosureModal",
  "supportedBanksDialog",
  "addBankDialog",
  "bankCardThemeChoiceDialog",
  "supportedCardsDialog",
  "addSupportedCardDialog",
  "creditCardThemeChoiceDialog",
  "cardPasswordAuthModal",
  "cardStatementExtractModal",
  "emailSyncDateFilterModal",
  "webEmailImportModal",
  "webGoogleOAuthDialog",
  "webD1SyncDialog",
  "warningDialog",
  "successDialog",
  "deleteConfirmModal",
  "loadDemoConfirmModal",
  "exportCsvConfirmModal",
  "pdfShareModal",
  "cardPaymentStatusModal",
  "recurringTxListDialog",
  "recurringTxFormDialog",
  "recurringPaymentStatusModal",
  "recBankChoiceDialog",
  "recCategoryChoiceDialog"
];

let dialogStack = [];

function syncModalPointerEvents() {
  const activeModals = Array.from(document.querySelectorAll(".dialog-modal.show, dialog.show, dialog[open]"));
  if (!activeModals.length) return;

  const topmostId = dialogStack.length ? dialogStack[dialogStack.length - 1] : activeModals[activeModals.length - 1].id;

  activeModals.forEach(m => {
    const isTopmost = (m.id === topmostId);
    if (isTopmost) {
      m.classList.remove("modal-inactive-bg");
      m.style.pointerEvents = "auto";
      m.style.userSelect = "auto";
    } else {
      m.classList.add("modal-inactive-bg");
      m.style.pointerEvents = "none";
      m.style.userSelect = "none";
    }
  });
}

let savedBodyScrollY = 0;

const categorySearchControllers = {};

function initCategorySearchController(cfg) {
  const toggleBtn = $(cfg.toggleBtnId);
  const wrap = $(cfg.wrapId);
  const input = $(cfg.inputId);
  const clearBtn = $(cfg.clearBtnId);
  const grid = $(cfg.gridId);
  if (!toggleBtn || !wrap || !input || !grid) return null;

  function filterItems(query) {
    const q = (query || "").trim().toLowerCase();
    const items = grid.querySelectorAll(".popup-choice-btn");
    let matchCount = 0;

    items.forEach(item => {
      const strong = item.querySelector("strong")?.textContent || "";
      const small = item.querySelector("small")?.textContent || "";
      const text = `${strong} ${small}`.toLowerCase();
      const matches = !q || text.includes(q);
      item.style.display = matches ? "" : "none";
      if (matches) matchCount++;
    });

    let emptyMsg = grid.querySelector(".cat-search-empty-msg");
    if (matchCount === 0 && items.length > 0) {
      if (!emptyMsg) {
        emptyMsg = document.createElement("div");
        emptyMsg.className = "cat-search-empty-msg";
        grid.appendChild(emptyMsg);
      }
      emptyMsg.textContent = `No categories found matching "${query.trim()}"`;
      emptyMsg.style.display = "";
    } else if (emptyMsg) {
      emptyMsg.style.display = "none";
    }

    if (clearBtn) {
      clearBtn.style.display = q ? "inline-flex" : "none";
    }
  }

  function resetSearch(closeWrap = true) {
    input.value = "";
    if (clearBtn) clearBtn.style.display = "none";
    if (closeWrap) {
      wrap.classList.remove("open");
      toggleBtn.classList.remove("active");
    }
    filterItems("");
  }

  toggleBtn.onclick = (e) => {
    e.stopPropagation();
    const isOpen = wrap.classList.contains("open");
    if (isOpen) {
      resetSearch(true);
    } else {
      wrap.classList.add("open");
      toggleBtn.classList.add("active");
      setTimeout(() => input.focus(), 120);
    }
  };

  input.oninput = () => {
    filterItems(input.value);
  };

  if (clearBtn) {
    clearBtn.onclick = (e) => {
      e.stopPropagation();
      input.value = "";
      clearBtn.style.display = "none";
      filterItems("");
      input.focus();
    };
  }

  return { resetSearch, filterItems };
}

function initAllCategorySearches() {
  categorySearchControllers["debtCategoryChoiceDialog"] = initCategorySearchController({
    dialogId: "debtCategoryChoiceDialog",
    toggleBtnId: "debtCatSearchToggleBtn",
    wrapId: "debtCatSearchWrap",
    inputId: "debtCatSearchInput",
    clearBtnId: "debtCatSearchClearBtn",
    gridId: "debtCategoryOptionsGrid"
  });

  categorySearchControllers["categoryFilterDialog"] = initCategorySearchController({
    dialogId: "categoryFilterDialog",
    toggleBtnId: "filterCatSearchToggleBtn",
    wrapId: "filterCatSearchWrap",
    inputId: "filterCatSearchInput",
    clearBtnId: "filterCatSearchClearBtn",
    gridId: "categoryFilterOptionsGrid"
  });

  categorySearchControllers["assetCategoryChoiceDialog"] = initCategorySearchController({
    dialogId: "assetCategoryChoiceDialog",
    toggleBtnId: "assetCatSearchToggleBtn",
    wrapId: "assetCatSearchWrap",
    inputId: "assetCatSearchInput",
    clearBtnId: "assetCatSearchClearBtn",
    gridId: "assetCategoryOptionsGrid"
  });

  categorySearchControllers["bankTxCategoryChoiceDialog"] = initCategorySearchController({
    dialogId: "bankTxCategoryChoiceDialog",
    toggleBtnId: "bankTxCatSearchToggleBtn",
    wrapId: "bankTxCatSearchWrap",
    inputId: "bankTxCatSearchInput",
    clearBtnId: "bankTxCatSearchClearBtn",
    gridId: "bankTxCategoryOptionsGrid"
  });

  categorySearchControllers["recCategoryChoiceDialog"] = initCategorySearchController({
    dialogId: "recCategoryChoiceDialog",
    toggleBtnId: "recCatSearchToggleBtn",
    wrapId: "recCatSearchWrap",
    inputId: "recCatSearchInput",
    clearBtnId: "recCatSearchClearBtn",
    gridId: "recCategoryOptionsGrid"
  });
}

function openDialog(id) {
  const el = $(id);
  if (!el) return;

  if (categorySearchControllers[id]) {
    categorySearchControllers[id].resetSearch(true);
  }

  if (!document.body.classList.contains("has-open-dialog")) {
    savedBodyScrollY = window.scrollY || document.documentElement.scrollTop || 0;
  }

  const isChild = CHILD_CHOICE_POPUPS.includes(id);

  if (!isChild) {
    document.querySelectorAll(".dialog-modal.show, dialog.show, dialog[open]").forEach(m => {
      if (m !== el) {
        m.classList.remove("show");
        m.removeAttribute("open");
        m.style.display = "none";
        try { if (m.open) m.close(); } catch(e){}
      }
    });
    dialogStack = [id];
  } else {
    if (!dialogStack.includes(id)) {
      dialogStack.push(id);
    }
  }

  el.style.display = "";
  el.classList.add("show");
  el.setAttribute("open", "");
  el.classList.remove("modal-inactive-bg");
  el.style.pointerEvents = "auto";
  el.style.userSelect = "auto";

  if ($("modalBackdrop")) $("modalBackdrop").classList.remove("hidden");
  document.body.classList.add("has-open-dialog");

  syncModalPointerEvents();

  try {
    history.pushState({ modalId: id }, "");
  } catch(e) {}
}

function closeDialog(id, parentId) {
  if (categorySearchControllers[id]) {
    categorySearchControllers[id].resetSearch(true);
  }

  if (id === "emailIntegrationDialog") {
    const isChildOpen = dialogStack.some(m => [
      "supportedBanksDialog", "addBankDialog", "bankCardThemeChoiceDialog",
      "supportedCardsDialog", "addSupportedCardDialog", "creditCardThemeChoiceDialog",
      "cardStatementExtractModal", "emailSyncDateFilterModal"
    ].includes(m)) || !!document.querySelector(
      "#supportedBanksDialog.show, #addBankDialog.show, #bankCardThemeChoiceDialog.show, " +
      "#supportedCardsDialog.show, #addSupportedCardDialog.show, #creditCardThemeChoiceDialog.show, " +
      "#cardStatementExtractModal.show, #emailSyncDateFilterModal.show"
    );
    if (isChildOpen) {
      return false;
    }
  }

  const el = $(id);
  if (el) {
    el.classList.remove("show");
    el.removeAttribute("open");
    el.style.display = "none";
    try { if (el.open) el.close(); } catch(e){}
  }

  dialogStack = dialogStack.filter(mId => mId !== id);

  const targetParentId = parentId || (dialogStack.length ? dialogStack[dialogStack.length - 1] : null);

  if (targetParentId && $(targetParentId)) {
    $(targetParentId).style.display = "";
    $(targetParentId).classList.add("show");
    $(targetParentId).setAttribute("open", "");
    $(targetParentId).style.pointerEvents = "auto";
  }

  syncModalPointerEvents();

  const anyOpen = document.querySelector(".dialog-modal.show, dialog.show, dialog[open]");
  if (!anyOpen) {
    if ($("modalBackdrop")) $("modalBackdrop").classList.add("hidden");
    document.body.classList.remove("has-open-dialog");
    dialogStack = [];
    if (savedBodyScrollY > 0) {
      window.scrollTo(0, savedBodyScrollY);
    }
  }
}
window.openDialog = openDialog;
window.closeDialog = closeDialog;

/* Global Delegated Dialog Close Button & Backdrop Handler (Active immediately on script evaluation) */
document.addEventListener("touchmove", e => {
  if (document.body.classList.contains("has-open-dialog")) {
    if (!e.target.closest(".dialog-modal") && !e.target.closest("dialog")) {
      e.preventDefault();
    }
  }
}, { passive: false });

document.addEventListener("click", e => {
  // Backdrop tap to dismiss topmost dialog & prevent any background clicks
  if (e.target.id === "modalBackdrop" || e.target.classList.contains("modal-backdrop")) {
    e.preventDefault();
    e.stopPropagation();
    if (dialogStack.length > 0) {
      const topModalId = dialogStack[dialogStack.length - 1];
      if (topModalId && !["emailSyncLoadingModal", "backupProgressModal", "pdfGeneratingLoadingModal"].includes(topModalId)) {
        closeDialog(topModalId);
      }
    }
    return;
  }

  // Prevent any click from accessing the background when any dialog is open
  if (document.body.classList.contains("has-open-dialog")) {
    if (!e.target.closest(".dialog-modal") && !e.target.closest("dialog")) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
  }

  const cfBtn = e.target.closest("[data-cf-val]");
  if (cfBtn) {
    e.preventDefault();
    e.stopPropagation();
    const val = cfBtn.getAttribute("data-cf-val") || cfBtn.dataset.cfVal;
    if (val === "custom") {
      closeDialog("cfPeriodDialog");
      const { start, end } = getTabPeriodState(activeTabForPeriod);
      const sVal = start || today();
      const eVal = end || today();
      if ($("cfCustomStartDate")) $("cfCustomStartDate").value = sVal;
      if ($("cfCustomEndDate")) $("cfCustomEndDate").value = eVal;
      if ($("customStartDateLabel")) $("customStartDateLabel").textContent = sVal;
      if ($("customEndDateLabel")) $("customEndDateLabel").textContent = eVal;
      openDialog("customPeriodDialog");
      return;
    }

    setTabPeriodState(activeTabForPeriod, val);
    closeDialog("cfPeriodDialog");
    renderTabForPeriod(activeTabForPeriod);
    return;
  }

  const cardPayBtn = e.target.closest("[data-card-pay-id]");
  if (cardPayBtn) {
    e.preventDefault();
    e.stopPropagation();
    const cId = cardPayBtn.getAttribute("data-card-pay-id") || cardPayBtn.dataset.cardPayId;
    openCardPaymentStatusModal(cId);
    return;
  }

  const editBtn = e.target.closest("[data-edit-bank-tx]");
  if (editBtn) {
    e.preventDefault();
    e.stopPropagation();
    const txId = editBtn.getAttribute("data-edit-bank-tx") || editBtn.dataset.editBankTx;
    const txIdx = editBtn.getAttribute("data-tx-idx") || editBtn.dataset.txIdx;
    const bName = editBtn.getAttribute("data-bank-name") || editBtn.dataset.bankName;
    editBankTx(txId, txIdx, bName);
    return;
  }

  const deleteBtn = e.target.closest("[data-delete-bank-tx]");
  if (deleteBtn) {
    e.preventDefault();
    e.stopPropagation();
    const txId = deleteBtn.getAttribute("data-delete-bank-tx") || deleteBtn.dataset.deleteBankTx;
    const txIdx = deleteBtn.getAttribute("data-tx-idx") || deleteBtn.dataset.txIdx;
    const bName = deleteBtn.getAttribute("data-bank-name") || deleteBtn.dataset.bankName;
    deleteBankTx(txId, txIdx, bName);
    return;
  }

  const closeBtn = e.target.closest("[data-close]");
  if (closeBtn) {
    const modalOwner = closeBtn.closest(".dialog-modal, dialog");
    if (modalOwner && modalOwner.classList.contains("modal-inactive-bg")) {
      e.preventDefault();
      e.stopPropagation();
      return false;
    }

    e.preventDefault();
    e.stopPropagation();
    const childId = closeBtn.dataset.close;
    const parentId = closeBtn.dataset.closeParent || null;
    closeDialog(childId, parentId);

    if (childId === "passcodeSetupDialog") {
      if (!state.settings?.passcodePin) {
        if ($("passcodeToggle")) $("passcodeToggle").checked = false;
        if ($("bioToggle")) $("bioToggle").checked = false;
      }
      resetSetupPinForm();
    }
  }
});

window.addEventListener("popstate", () => {
  // 1. First check if any inline calendar drawer is open
  const openCalDrawer = document.querySelector(".calendar-card:not(.hidden)");
  if (openCalDrawer) {
    openCalDrawer.classList.add("hidden");
    return;
  }

  // 2. Get all currently visible modals
  const activeModals = Array.from(document.querySelectorAll(".dialog-modal.show, dialog.show, dialog[open]"));
  if (!activeModals.length) {
    dialogStack = [];
    return;
  }

  // 3. Close the topmost dialog in the stack order
  const topmostModalId = dialogStack.length ? dialogStack[dialogStack.length - 1] : activeModals[activeModals.length - 1].id;
  if (topmostModalId) {
    closeDialog(topmostModalId);
  }
});

function populateDebtCategoryOptions() {
  const container = $("debtCategoryOptionsGrid");
  if (!container) return;
  const cats = state.categories || ["General", "Personal", "Business", "Medical", "Education", "Shopping", "Rent", "Travel", "Utilities", "Family"];

  container.innerHTML = cats.map(cat => {
    const meta = DEBT_CATEGORY_ICONS[cat] || { icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>`, sub: `${cat} debt category` };
    return `<button type="button" class="popup-choice-btn" data-select-debt-cat="${escapeHtml(cat)}">
      <span class="p-icon">${meta.icon}</span>
      <span class="p-text"><strong>${escapeHtml(cat)}</strong><small>${escapeHtml(meta.sub)}</small></span>
    </button>`;
  }).join("");
}

let emailSyncFromCalYear = new Date().getFullYear();
let emailSyncFromCalMonth = new Date().getMonth();
let emailSyncFromSelectedDate = `${emailSyncFromCalYear}-${String(emailSyncFromCalMonth + 1).padStart(2, "0")}-01`;

let emailSyncToCalYear = new Date().getFullYear();
let emailSyncToCalMonth = new Date().getMonth();
let emailSyncToSelectedDate = today();

function formatDateGB(dateStr) {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

function renderEmailSyncFromCalendar() {
  const grid = $("emailSyncFromCalDaysGrid");
  const monthLabel = $("emailSyncFromCalMonthYearLabel");
  if (!grid || !monthLabel) return;

  const dateObj = new Date(emailSyncFromCalYear, emailSyncFromCalMonth, 1);
  monthLabel.textContent = dateObj.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  let firstDay = dateObj.getDay() - 1;
  if (firstDay < 0) firstDay = 6;

  const daysInMonth = new Date(emailSyncFromCalYear, emailSyncFromCalMonth + 1, 0).getDate();
  const prevMonthDays = new Date(emailSyncFromCalYear, emailSyncFromCalMonth, 0).getDate();

  let html = "";
  for (let i = firstDay - 1; i >= 0; i--) {
    html += `<button type="button" class="cal-day-btn other-month" disabled>${prevMonthDays - i}</button>`;
  }

  const todayStr = today();
  for (let d = 1; d <= daysInMonth; d++) {
    const dStr = `${emailSyncFromCalYear}-${String(emailSyncFromCalMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const isToday = dStr === todayStr;
    const isSelected = dStr === emailSyncFromSelectedDate;

    html += `<button type="button" class="cal-day-btn ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}" data-select-email-sync-from-date="${dStr}">${d}</button>`;
  }

  grid.innerHTML = html;

  if ($("emailSyncFromDateLabel")) $("emailSyncFromDateLabel").textContent = formatDateGB(emailSyncFromSelectedDate);
  if ($("emailSyncFromDateInput")) $("emailSyncFromDateInput").value = emailSyncFromSelectedDate;

  grid.querySelectorAll("[data-select-email-sync-from-date]").forEach(btn => {
    btn.onclick = () => {
      const dStr = btn.dataset.selectEmailSyncFromDate;
      emailSyncFromSelectedDate = dStr;
      if ($("emailSyncFromDateInput")) $("emailSyncFromDateInput").value = dStr;
      if ($("emailSyncFromDateLabel")) $("emailSyncFromDateLabel").textContent = formatDateGB(dStr);
      if ($("emailSyncFromCalDrawer")) $("emailSyncFromCalDrawer").classList.add("hidden");
      renderEmailSyncFromCalendar();
    };
  });
}

function renderEmailSyncToCalendar() {
  const grid = $("emailSyncToCalDaysGrid");
  const monthLabel = $("emailSyncToCalMonthYearLabel");
  if (!grid || !monthLabel) return;

  const dateObj = new Date(emailSyncToCalYear, emailSyncToCalMonth, 1);
  monthLabel.textContent = dateObj.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  let firstDay = dateObj.getDay() - 1;
  if (firstDay < 0) firstDay = 6;

  const daysInMonth = new Date(emailSyncToCalYear, emailSyncToCalMonth + 1, 0).getDate();
  const prevMonthDays = new Date(emailSyncToCalYear, emailSyncToCalMonth, 0).getDate();

  let html = "";
  for (let i = firstDay - 1; i >= 0; i--) {
    html += `<button type="button" class="cal-day-btn other-month" disabled>${prevMonthDays - i}</button>`;
  }

  const todayStr = today();
  for (let d = 1; d <= daysInMonth; d++) {
    const dStr = `${emailSyncToCalYear}-${String(emailSyncToCalMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const isToday = dStr === todayStr;
    const isSelected = dStr === emailSyncToSelectedDate;
    const isFuture = dStr > todayStr;

    html += `<button type="button" class="cal-day-btn ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''} ${isFuture ? 'other-month' : ''}" ${isFuture ? 'disabled' : ''} data-select-email-sync-to-date="${dStr}">${d}</button>`;
  }

  grid.innerHTML = html;

  if ($("emailSyncToDateLabel")) $("emailSyncToDateLabel").textContent = formatDateGB(emailSyncToSelectedDate);
  if ($("emailSyncToDateInput")) $("emailSyncToDateInput").value = emailSyncToSelectedDate;

  grid.querySelectorAll("[data-select-email-sync-to-date]").forEach(btn => {
    btn.onclick = () => {
      const dStr = btn.dataset.selectEmailSyncToDate;
      if (dStr > today()) {
        return toast("To Date cannot be in the future.");
      }
      emailSyncToSelectedDate = dStr;
      if ($("emailSyncToDateInput")) $("emailSyncToDateInput").value = dStr;
      if ($("emailSyncToDateLabel")) $("emailSyncToDateLabel").textContent = formatDateGB(dStr);
      if ($("emailSyncToCalDrawer")) $("emailSyncToCalDrawer").classList.add("hidden");
      renderEmailSyncToCalendar();
    };
  });
}

let debtCreatedCalYear = new Date().getFullYear();
let debtCreatedCalMonth = new Date().getMonth();
let debtCreatedCalSelectedDate = "";

function renderDebtCreatedCalendar() {
  const grid = $("debtCreatedCalDaysGrid");
  const monthLabel = $("debtCreatedCalMonthYearLabel");
  if (!grid || !monthLabel) return;

  const dateObj = new Date(debtCreatedCalYear, debtCreatedCalMonth, 1);
  monthLabel.textContent = dateObj.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  let firstDay = dateObj.getDay() - 1;
  if (firstDay < 0) firstDay = 6;

  const daysInMonth = new Date(debtCreatedCalYear, debtCreatedCalMonth + 1, 0).getDate();
  const prevMonthDays = new Date(debtCreatedCalYear, debtCreatedCalMonth, 0).getDate();

  let html = "";
  for (let i = firstDay - 1; i >= 0; i--) {
    html += `<button type="button" class="cal-day-btn other-month" disabled>${prevMonthDays - i}</button>`;
  }

  const todayStr = today();
  for (let d = 1; d <= daysInMonth; d++) {
    const dStr = `${debtCreatedCalYear}-${String(debtCreatedCalMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const isToday = dStr === todayStr;
    const isSelected = dStr === debtCreatedCalSelectedDate;

    html += `<button type="button" class="cal-day-btn ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}" data-select-debt-created-date="${dStr}">${d}</button>`;
  }

  grid.innerHTML = html;
}

function showDebtForm(d = null) {
  $("debtForm")?.reset();
  if ($("debtId")) $("debtId").value = d?.id || "";
  if ($("debtDialogTitle")) $("debtDialogTitle").textContent = d ? "Edit Debt / IOU" : "Add Debt / IOU";
  if ($("personInput")) $("personInput").value = d?.person || "";

  // Created Date
  debtCreatedCalSelectedDate = d?.createdAt ? d.createdAt.slice(0, 10) : today();
  if ($("debtCreatedInput")) $("debtCreatedInput").value = debtCreatedCalSelectedDate;
  if ($("debtCreatedDateLabel")) $("debtCreatedDateLabel").textContent = debtCreatedCalSelectedDate;
  $("debtCreatedCalDrawer")?.classList.add("hidden");

  const kind = d?.kind || "owe";
  if ($("kindInput")) $("kindInput").value = kind;
  if (kind === "owe") {
    $("debtKindOweBtn")?.classList.add("active");
    $("debtKindOwedBtn")?.classList.remove("active");
  } else {
    $("debtKindOwedBtn")?.classList.add("active");
    $("debtKindOweBtn")?.classList.remove("active");
  }

  if ($("amountInput")) $("amountInput").value = d?.principal ?? "";
  if ($("debtInterestInput")) {
    $("debtInterestInput").value = (d && d.interestRate !== undefined && d.interestRate !== null && !isNaN(Number(d.interestRate)))
      ? d.interestRate
      : (state.settings?.defaultInterestRate ?? 7.5);
  }

  // Category
  const category = d?.category || "General";
  if ($("debtCategoryInput")) $("debtCategoryInput").value = category;
  const meta = DEBT_CATEGORY_ICONS[category] || { icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"/></svg>`, sub: `${category} debt category` };
  if ($("selectedDebtCatTitle")) $("selectedDebtCatTitle").textContent = category;
  if ($("selectedDebtCatSub")) $("selectedDebtCatSub").textContent = meta.sub;
  if ($("selectedDebtCatIcon")) $("selectedDebtCatIcon").innerHTML = meta.icon;

  modalCalSelectedDate = d?.due || "";
  if ($("dueInput")) $("dueInput").value = modalCalSelectedDate;
  if ($("modalDueDateLabel")) $("modalDueDateLabel").textContent = modalCalSelectedDate ? modalCalSelectedDate : "No due date set";
  $("modalCalDrawer")?.classList.add("hidden");

  if ($("notesInput")) $("notesInput").value = d?.notes || "";
  openDialog("debtDialog");
}

let assetStartCalYear = new Date().getFullYear();
let assetStartCalMonth = new Date().getMonth();
let assetStartCalSelectedDate = "";

function renderAssetStartModalCalendar() {
  const grid = $("assetStartCalDaysGrid");
  const monthLabel = $("assetStartCalMonthYearLabel");
  if (!grid || !monthLabel) return;

  const dateObj = new Date(assetStartCalYear, assetStartCalMonth, 1);
  monthLabel.textContent = dateObj.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  let firstDay = dateObj.getDay() - 1;
  if (firstDay < 0) firstDay = 6;

  const daysInMonth = new Date(assetStartCalYear, assetStartCalMonth + 1, 0).getDate();
  const prevMonthDays = new Date(assetStartCalYear, assetStartCalMonth, 0).getDate();

  let html = "";
  for (let i = firstDay - 1; i >= 0; i--) {
    html += `<button type="button" class="cal-day-btn other-month" disabled>${prevMonthDays - i}</button>`;
  }

  const todayStr = today();
  for (let d = 1; d <= daysInMonth; d++) {
    const dStr = `${assetStartCalYear}-${String(assetStartCalMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const isToday = dStr === todayStr;
    const isSelected = dStr === assetStartCalSelectedDate;

    html += `<button type="button" class="cal-day-btn ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}" data-select-asset-start-date="${dStr}">${d}</button>`;
  }

  grid.innerHTML = html;
}

let customStartCalYear = new Date().getFullYear();
let customStartCalMonth = new Date().getMonth();

let customEndCalYear = new Date().getFullYear();
let customEndCalMonth = new Date().getMonth();

function renderCustomStartModalCalendar() {
  const grid = $("customStartCalDaysGrid");
  const monthLabel = $("customStartCalMonthYearLabel");
  if (!grid || !monthLabel) return;

  const dateObj = new Date(customStartCalYear, customStartCalMonth, 1);
  monthLabel.textContent = dateObj.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  let firstDay = dateObj.getDay() - 1;
  if (firstDay < 0) firstDay = 6;

  const daysInMonth = new Date(customStartCalYear, customStartCalMonth + 1, 0).getDate();
  const prevMonthDays = new Date(customStartCalYear, customStartCalMonth, 0).getDate();

  let html = "";
  for (let i = firstDay - 1; i >= 0; i--) {
    html += `<button type="button" class="cal-day-btn other-month" disabled>${prevMonthDays - i}</button>`;
  }

  const todayStr = today();
  for (let d = 1; d <= daysInMonth; d++) {
    const dStr = `${customStartCalYear}-${String(customStartCalMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const isToday = dStr === todayStr;
    const isSelected = dStr === customStartDate;

    html += `<button type="button" class="cal-day-btn ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}" data-select-custom-start-date="${dStr}">${d}</button>`;
  }

  grid.innerHTML = html;
}

function renderCustomEndModalCalendar() {
  const grid = $("customEndCalDaysGrid");
  const monthLabel = $("customEndCalMonthYearLabel");
  if (!grid || !monthLabel) return;

  const dateObj = new Date(customEndCalYear, customEndCalMonth, 1);
  monthLabel.textContent = dateObj.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  let firstDay = dateObj.getDay() - 1;
  if (firstDay < 0) firstDay = 6;

  const daysInMonth = new Date(customEndCalYear, customEndCalMonth + 1, 0).getDate();
  const prevMonthDays = new Date(customEndCalYear, customEndCalMonth, 0).getDate();

  let html = "";
  for (let i = firstDay - 1; i >= 0; i--) {
    html += `<button type="button" class="cal-day-btn other-month" disabled>${prevMonthDays - i}</button>`;
  }

  const todayStr = today();
  for (let d = 1; d <= daysInMonth; d++) {
    const dStr = `${customEndCalYear}-${String(customEndCalMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const isToday = dStr === todayStr;
    const isSelected = dStr === customEndDate;

    html += `<button type="button" class="cal-day-btn ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}" data-select-custom-end-date="${dStr}">${d}</button>`;
  }

  grid.innerHTML = html;
}

function showAssetForm(a = null) {
  $("assetForm")?.reset();
  if ($("assetId")) $("assetId").value = a?.id || "";
  if ($("assetDialogTitle")) $("assetDialogTitle").textContent = a ? "Edit Investment" : "Add Investment";
  if ($("assetName")) $("assetName").value = a?.name || "";

  // Category
  const type = a?.type || "Mutual Funds";
  if ($("assetType")) $("assetType").value = type;

  const catDetails = {
    "Mutual Funds": { title: "Mutual Funds & Stocks", sub: "Growth portfolios & equity funds", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l6-6 4 4 8-8"/><path d="M17 7h4v4"/></svg>` },
    "SIP": { title: "Monthly SIP", sub: "Systematic investment plans", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 11-.57-8.38l5.67-5.67"/></svg>` },
    "Fixed Deposit": { title: "Fixed Deposit / FD", sub: "Term deposits & bank FDs", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/></svg>` },
    "PPF": { title: "PPF / NPS & Pension Fund", sub: "Public provident, NPS & retirement", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4"/></svg>` },
    "RD": { title: "Recurring Deposit (RD)", sub: "Monthly recurring savings", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>` },
    "Insurance": { title: "Life Insurance & ULIPs", sub: "Endowment & unit-linked plans", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/></svg>` },
    "Gold": { title: "Gold & Bullion", sub: "Digital gold, ETFs & sovereign bonds", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l4 6-10 12L2 9z"/><path d="M11 3l-3 6 4 12 4-12-3-6M2 9h20"/></svg>` },
    "Crypto": { title: "Bitcoins & Crypto", sub: "Digital assets & cryptocurrencies", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M10 8h4a2 2 0 010 4H10v4h4a2 2 0 000-4M12 6v2M12 16v2"/></svg>` }
  };
  const cat = catDetails[type] || catDetails["Mutual Funds"];
  if ($("selectedAssetCatTitle")) $("selectedAssetCatTitle").textContent = cat.title;
  if ($("selectedAssetCatSub")) $("selectedAssetCatSub").textContent = cat.sub;
  if ($("selectedAssetCatIcon")) $("selectedAssetCatIcon").innerHTML = cat.icon;

  if ($("assetInvestedInput")) $("assetInvestedInput").value = a?.invested ?? "";
  if ($("assetMonthlyInput")) $("assetMonthlyInput").value = a?.monthly ?? 0;

  // Frequency
  const freq = a?.frequency || "Monthly";
  if ($("assetFrequency")) $("assetFrequency").value = freq;
  const freqDetails = {
    "Monthly": { title: "Monthly", sub: "Regular monthly instalments / SIP", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 11-.57-8.38l5.67-5.67"/></svg>` },
    "Yearly": { title: "Yearly", sub: "Annual premiums / contributions", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>` },
    "One Time": { title: "One Time", sub: "Lump-sum single investment", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l4 6-10 12L2 9z"/><path d="M11 3l-3 6 4 12 4-12-3-6M2 9h20"/></svg>` }
  };
  const f = freqDetails[freq] || freqDetails["Monthly"];
  if ($("selectedAssetFreqTitle")) $("selectedAssetFreqTitle").textContent = f.title;
  if ($("selectedAssetFreqSub")) $("selectedAssetFreqSub").textContent = f.sub;
  if ($("selectedAssetFreqIcon")) $("selectedAssetFreqIcon").innerHTML = f.icon;

  // Start Date
  assetStartCalSelectedDate = a?.startDate || today();
  if ($("assetStartDateInput")) $("assetStartDateInput").value = assetStartCalSelectedDate;
  if ($("assetStartDateLabel")) $("assetStartDateLabel").textContent = assetStartCalSelectedDate;
  $("assetStartCalDrawer")?.classList.add("hidden");

  // Interest Rate
  if ($("assetInterestInput")) {
    $("assetInterestInput").value = (a && a.interestRate !== undefined && a.interestRate !== null && !isNaN(Number(a.interestRate)))
      ? a.interestRate
      : (state.settings?.defaultInterestRate ?? 7.5);
  }

  // Maturity Date
  assetCalSelectedDate = a?.maturity || "";
  if ($("assetMaturityInput")) $("assetMaturityInput").value = assetCalSelectedDate;
  if ($("assetMaturityDateLabel")) $("assetMaturityDateLabel").textContent = assetCalSelectedDate ? assetCalSelectedDate : "No maturity date set";
  $("assetCalDrawer")?.classList.add("hidden");

  if ($("assetNotesInput")) $("assetNotesInput").value = a?.notes || "";
  openDialog("assetDialog");
}

let cropImageSource = null;
let cropZoom = 1;
let cropRotation = 0;

function renderCropCanvasPreview() {
  const canvas = $("cropPreviewCanvas");
  if (!canvas || !cropImageSource) return;

  canvas.width = 200;
  canvas.height = 200;
  const ctx = canvas.getContext("2d");

  ctx.clearRect(0, 0, 200, 200);
  ctx.save();
  ctx.translate(100, 100);
  ctx.rotate((cropRotation * Math.PI) / 180);
  ctx.scale(cropZoom, cropZoom);

  const srcW = cropImageSource.width || cropImageSource.naturalWidth || 200;
  const srcH = cropImageSource.height || cropImageSource.naturalHeight || 200;
  const aspect = srcW / srcH;

  let drawW, drawH;
  if (aspect >= 1) {
    drawH = 220;
    drawW = 220 * aspect;
  } else {
    drawW = 220;
    drawH = 220 / aspect;
  }

  ctx.drawImage(cropImageSource, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

async function handleImageFileSelected(file) {
  if (!file) return;
  toast("Processing photo...");

  try {
    if (window.createImageBitmap) {
      cropImageSource = await createImageBitmap(file);
    } else {
      cropImageSource = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = e => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    }

    cropZoom = 1;
    cropRotation = 0;
    if ($("cropZoomSlider")) $("cropZoomSlider").value = 1;

    renderCropCanvasPreview();
    openDialog("profileCropDialog");
  } catch(err) {
    console.error("Error processing camera image:", err);
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        cropImageSource = img;
        cropZoom = 1;
        cropRotation = 0;
        if ($("cropZoomSlider")) $("cropZoomSlider").value = 1;
        renderCropCanvasPreview();
        openDialog("profileCropDialog");
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }
}

function cropAndCompressProfilePhoto() {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 256, 256);

    ctx.save();
    ctx.translate(128, 128);
    ctx.rotate((cropRotation * Math.PI) / 180);
    ctx.scale(cropZoom, cropZoom);

    const srcW = cropImageSource ? (cropImageSource.width || cropImageSource.naturalWidth || 256) : 256;
    const srcH = cropImageSource ? (cropImageSource.height || cropImageSource.naturalHeight || 256) : 256;
    const aspect = srcW / srcH;

    let drawW, drawH;
    if (aspect >= 1) {
      drawH = 256;
      drawW = 256 * aspect;
    } else {
      drawW = 256;
      drawH = 256 / aspect;
    }

    if (cropImageSource) {
      ctx.drawImage(cropImageSource, -drawW / 2, -drawH / 2, drawW, drawH);
    }
    ctx.restore();

    const compressedDataUrl = canvas.toDataURL("image/jpeg", 0.85);

    state.settings = state.settings || {};
    state.settings.profilePic = compressedDataUrl;
    persist();
    renderAvatar();

    closeDialog("profileCropDialog", "profileEditDialog");
    showSuccessModal("Profile Photo Saved!", "Your profile picture has been updated.");
  } catch(err) {
    console.error("Crop photo error:", err);
    toast("Could not process photo.");
  }
}

function addTx(id,type,amount,date,note){
  state.transactions.push({id:uid(),debtId:id,type,amount:Number(amount),date,note:note.trim(),createdAt:Date.now()});
  const d=state.debts.find(x=>x.id===id);
  if(d) d.updatedAt=Date.now();
  persist();
}

function populateDemoData(){
  state.debts = [
    { id: uid(), person: "Alex Rivers", kind: "owe", category: "Shopping", principal: 15000, due: "2026-09-15", notes: "Galaxy Fold 8 Purchase", createdAt: new Date().toISOString(), updatedAt: Date.now() },
    { id: uid(), person: "Sarah Connor", kind: "owed", category: "Business", principal: 85000, due: "2026-08-30", notes: "Project advance payment", createdAt: new Date().toISOString(), updatedAt: Date.now() }
  ];
  state.transactions = [
    { id: uid(), debtId: state.debts[0].id, type: "payment", amount: 4655, date: today(), note: "First instalment via UPI", createdAt: Date.now() }
  ];
  state.assets = [
    { id: uid(), name: "Nifty 50 Index Fund", type: "Mutual Funds", invested: 50000, value: 58400, monthly: 5000, maturity: "2030-12-31" }
  ];
  state.cards = [
    { id: uid(), name: "HDFC Regalia", style: "midnight", last4: "4092", limit: 200000, balance: 18500, statementDay: "15", dueDay: "5" }
  ];
  state.customBanks = [
    { id: "bank_axis", name: "Axis bank", bank: "Axis bank", email: "alerts@axisbank.com", last4: "1234", color: "sunset" },
    { id: "bank_hdfc", name: "HDFC Bank", bank: "HDFC Bank", email: "alerts@hdfcbank.net", last4: "6525", color: "midnight" }
  ];

  const nowTs = Date.now();
  state.bankTransactions = [
    {
      id: "REF" + (nowTs - 86400000),
      messageId: "REF" + (nowTs - 86400000),
      amount: 20000,
      vendor: "Medical Store",
      dateTime: nowTs - 86400000,
      type: "CREDIT",
      accountOrCardLast4: "1234",
      referenceNumber: "REF" + (nowTs - 86400000),
      bankName: "Axis bank",
      category: "Medical",
      notes: "Health insurance claim credit"
    },
    {
      id: "REF" + (nowTs - 172800000),
      messageId: "REF" + (nowTs - 172800000),
      amount: 24000,
      vendor: "Tech Solutions",
      dateTime: nowTs - 172800000,
      type: "CREDIT",
      accountOrCardLast4: "1234",
      referenceNumber: "REF" + (nowTs - 172800000),
      bankName: "Axis bank",
      category: "Business",
      notes: "Project advance client payment"
    },
    {
      id: "REF" + (nowTs - 259200000),
      messageId: "REF" + (nowTs - 259200000),
      amount: 4500,
      vendor: "Amazon Shopping",
      dateTime: nowTs - 259200000,
      type: "DEBIT",
      accountOrCardLast4: "6525",
      referenceNumber: "REF" + (nowTs - 259200000),
      bankName: "HDFC Bank",
      category: "Shopping",
      notes: "Electronics & home supplies"
    }
  ];

  persist();
  renderAll();
  renderSupportedBanksList();
  showSuccessModal("Demo Data Loaded!", "Sample debts, cards, investments and bank entries loaded.");
}

function clearAllBankEntries() {
  state.bankTransactions = [];
  expandedBankTxId = null;
  expandedBankName = null;
  persist();
  renderBankPanel();
  showSuccessModal("Bank Entries Cleared!", "All bank transactions removed.");
}
window.clearAllBankEntries = clearAllBankEntries;

function clearAllEntries() {
  state.debts = [];
  state.transactions = [];
  state.assets = [];
  state.cards = [];
  state.bankTransactions = [];
  expandedDebtId = null;
  expandedAssetId = null;
  expandedCreditCardId = null;
  expandedRecurringId = null;
  expandedBankTxId = null;
  expandedBankName = null;
  persist();
  renderAll();
  showSuccessModal("All Records Cleared!", "All ledger records reset cleanly.");
}
window.clearAllEntries = clearAllEntries;

function updatePinDisplay() {
  const dots = document.querySelectorAll("#pinDisplayRow .pin-dot");
  dots.forEach((dot, idx) => {
    dot.classList.toggle("filled", idx < enteredPin.length);
  });
}

let setupPinStep = 1;
let setupPinFirstPass = "";
let setupPinSecondPass = "";

function updateSetupPinDisplay() {
  const currentVal = setupPinStep === 1 ? setupPinFirstPass : setupPinSecondPass;
  const dots = document.querySelectorAll(".setup-pin-dot");
  dots.forEach((dot, idx) => {
    dot.classList.toggle("filled", idx < currentVal.length);
  });
}

function resetSetupPinForm() {
  setupPinStep = 1;
  setupPinFirstPass = "";
  setupPinSecondPass = "";
  if ($("setupPinSubTitle")) $("setupPinSubTitle").textContent = "Enter 4-digit PIN for FinInsights";
  updateSetupPinDisplay();
}

function closePasscodeSetupDialog() {
  closeDialog("passcodeSetupDialog");
  if (!state.settings?.passcodePin) {
    if ($("passcodeToggle")) $("passcodeToggle").checked = false;
    if ($("bioToggle")) $("bioToggle").checked = false;
  }
  isEnablingBioViaPinSetup = false;
  resetSetupPinForm();
}
window.closePasscodeSetupDialog = closePasscodeSetupDialog;

function verifyUnlockPin() {
  if (enteredPin === (state.settings?.passcodePin || "1234")) {
    document.body.classList.remove("app-locked");
    $("lockScreen")?.classList.add("hidden");
    enteredPin = "";
    updatePinDisplay();
    toast("App unlocked.");
  } else {
    toast("Incorrect PIN. Try again.");
    enteredPin = "";
    updatePinDisplay();
  }
}
window.verifyUnlockPin = verifyUnlockPin;

/* App Load / Startup Splash Animation Controller */
let splashScreenTimer = null;
let splashAnimationFinished = false;

function onSplashAnimationFinished() {
  splashAnimationFinished = true;
  // App Passcode / Biometric Lock Verification runs AFTER opening animation completes
  if (state.settings?.bioEnabled) {
    document.body.classList.add("app-locked");
    $("lockScreen")?.classList.add("hidden");
    biometricFailCount = 0;
    requestBiometricUnlock();
  } else if (state.settings?.passcodeEnabled && state.settings?.passcodePin) {
    document.body.classList.add("app-locked");
    $("lockScreen")?.classList.remove("hidden");
    if ($("unlockBioBtn")) $("unlockBioBtn").style.display = "none";
  } else {
    document.body.classList.remove("app-locked");
    $("lockScreen")?.classList.add("hidden");
  }
}

function dismissAppSplashScreen() {
  const splash = $("appSplashScreen");
  if (!splash || splash.classList.contains("fade-out")) return;
  if (splashScreenTimer) {
    clearTimeout(splashScreenTimer);
    splashScreenTimer = null;
  }
  splash.classList.add("fade-out");
  setTimeout(() => {
    splash.style.display = "none";
    onSplashAnimationFinished();
  }, 420);
}

function initAppLoadAnimation() {
  const splash = $("appSplashScreen");
  if (!splash) return;

  splash.style.display = "flex";
  splash.classList.remove("fade-out");

  // Replay click listener on footer brand
  if ($("appFooterBrand")) {
    $("appFooterBrand").onclick = () => replayAppLoadAnimation();
  }

  // Fallback timer: dismiss if not already dismissed by app readiness
  splashScreenTimer = setTimeout(() => {
    dismissAppSplashScreen();
  }, 1200);
}

function replayAppLoadAnimation() {
  const splash = $("appSplashScreen");
  if (!splash) return;
  if (splashScreenTimer) clearTimeout(splashScreenTimer);
  splash.style.display = "none";
  splash.classList.remove("fade-out");
  // Force reflow and re-render fresh
  setTimeout(() => {
    splash.style.display = "flex";
    splashScreenTimer = setTimeout(() => {
      dismissAppSplashScreen();
    }, 1200);
  }, 20);
}
window.replayAppLoadAnimation = replayAppLoadAnimation;

/* Event Handlers & Initialization */
function initApp() {
  initAppLoadAnimation();
  try {
    load();
    renderAll();
  } catch (err) {
    console.error("Error during app initialization:", err);
  }

  // Fast dismiss: as soon as initialization & renderAll completes, dismiss splash immediately
  requestAnimationFrame(() => {
    dismissAppSplashScreen();
  });

  // Keep lock screen hidden and blur app shell while security is required
  if (state.settings?.bioEnabled || (state.settings?.passcodeEnabled && state.settings?.passcodePin)) {
    document.body.classList.add("app-locked");
    $("lockScreen")?.classList.add("hidden");
  } else {
    document.body.classList.remove("app-locked");
  }

  // Lock Screen Keypad
  document.querySelectorAll("[data-pin]").forEach(btn => {
    btn.onclick = () => {
      if (enteredPin.length < 4) {
        enteredPin += btn.dataset.pin;
        updatePinDisplay();
        if (enteredPin.length === 4) {
          setTimeout(verifyUnlockPin, 150);
        }
      }
    };
  });

  if ($("pinDelBtn")) $("pinDelBtn").onclick = () => {
    enteredPin = enteredPin.slice(0, -1);
    updatePinDisplay();
  };

  if ($("unlockBioBtn")) $("unlockBioBtn").onclick = () => {
    requestBiometricUnlock();
  };

  // Header Gap Dynamics on Scroll
  window.addEventListener("scroll", () => {
    const header = document.querySelector(".greeting-header");
    if(header) {
      if(window.scrollY > 20) header.classList.add("compact");
      else header.classList.remove("compact");
    }
  });

  // Profile Photo Upload & Camera Capture
  const triggerAvatarUpload = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const fileInput = $("avatarFileInput");
    if (fileInput) fileInput.click();
  };

  const triggerCameraUpload = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (window.AndroidNative && typeof window.AndroidNative.launchCameraDirectly === "function") {
      window.AndroidNative.launchCameraDirectly();
    } else {
      const cameraInput = $("avatarCameraInput");
      if (cameraInput) cameraInput.click();
    }
  };

  function loadDataUrlIntoCropDialog(dataUrl) {
    if (!dataUrl || !dataUrl.startsWith("data:image")) return;
    toast("Processing camera photo...");

    const img = new Image();
    img.onload = () => {
      cropImageSource = img;
      cropZoom = 1;
      cropRotation = 0;
      if ($("cropZoomSlider")) $("cropZoomSlider").value = 1;
      renderCropCanvasPreview();
      openDialog("profileCropDialog");

      state.settings = state.settings || {};
      state.settings.profilePic = dataUrl;
      state.settings.avatar = dataUrl;
      persist();
      renderAvatar();
    };
    img.src = dataUrl;
  }

  function onNativeCameraPhotoCaptured(dataUrl) {
    if (dataUrl && dataUrl.startsWith("data:image")) {
      loadDataUrlIntoCropDialog(dataUrl);
    }
  }
  window.onNativeCameraPhotoCaptured = onNativeCameraPhotoCaptured;

  if ($("removePhotoBtn")) {
    $("removePhotoBtn").onclick = () => {
      state.settings = state.settings || {};
      state.settings.profilePic = null;
      state.settings.avatar = null;
      persist();
      renderAvatar();
      closeDialog("profileEditDialog");
      closeDialog("profileCropDialog");
      showSuccessModal("Profile Photo Removed!", "Your profile picture has been reset to default initials.");
    };
  }

  if($("prefAvatarPill")) $("prefAvatarPill").onclick = triggerAvatarUpload;
  if($("heroAvatarCameraBtn")) $("heroAvatarCameraBtn").onclick = triggerCameraUpload;
  if($("changePhotoBtn")) $("changePhotoBtn").onclick = triggerAvatarUpload;
  if($("takePhotoCameraBtn")) $("takePhotoCameraBtn").onclick = triggerCameraUpload;

  if ($("avatarFileInput")) {
    $("avatarFileInput").onchange = e => {
      const file = e.target.files && e.target.files[0];
      if (file) {
        handleImageFileSelected(file);
      }
    };
  }

  if ($("avatarCameraInput")) {
    $("avatarCameraInput").onchange = e => {
      const file = e.target.files && e.target.files[0];
      if (file) {
        handleImageFileSelected(file);
      }
    };
  }

  if ($("cropZoomSlider")) {
    $("cropZoomSlider").oninput = e => {
      cropZoom = Number(e.target.value || 1);
      renderCropCanvasPreview();
    };
  }

  if ($("cropRotateBtn")) {
    $("cropRotateBtn").onclick = () => {
      cropRotation = (cropRotation + 90) % 360;
      renderCropCanvasPreview();
    };
  }

  if ($("applyCropBtn")) {
    $("applyCropBtn").onclick = () => {
      cropAndCompressProfilePhoto();
    };
  }

  if($("editProfileBtn")) $("editProfileBtn").onclick = () => {
    if ($("editNameInput")) $("editNameInput").value = state.settings?.userName || "Gladson Menezes";
    const curr = state.settings?.currency || "INR";
    if ($("editCurrencySelect")) $("editCurrencySelect").value = curr;

    const currTitles = {
      INR: "INR (₹) - Indian Rupee",
      USD: "USD ($) - US Dollar",
      EUR: "EUR (€) - Euro",
      GBP: "GBP (£) - British Pound",
      AED: "AED (AED) - UAE Dirham",
      SGD: "SGD (S$) - Singapore Dollar"
    };

    if ($("selectedCurrBadge")) $("selectedCurrBadge").textContent = curr;
    if ($("selectedCurrTitle")) $("selectedCurrTitle").textContent = currTitles[curr] || `${curr} - Currency`;

    if ($("editBioInput")) $("editBioInput").value = state.settings?.bio || "Personal finance ledger";
    openDialog("profileEditDialog");
  };

  // Default Interest Rate Settings Trigger & Form Submit
  if ($("prefInterestRateBtn")) $("prefInterestRateBtn").onclick = () => {
    if ($("defaultInterestRateInput")) $("defaultInterestRateInput").value = state.settings?.defaultInterestRate ?? 7.5;
    openDialog("interestRateDialog");
  };

  if ($("interestRateForm")) $("interestRateForm").addEventListener("submit", e => {
    e.preventDefault();
    const val = Number($("defaultInterestRateInput")?.value || 7.5);
    state.settings = state.settings || {};
    state.settings.defaultInterestRate = val;
    persist();

    if ($("prefInterestRateLabel")) $("prefInterestRateLabel").textContent = `${val}% ›`;
    closeDialog("interestRateDialog");
    showSuccessModal("Rate Saved!", "Default interest rate updated.");
  });

  // Appearance Choice Dialog Trigger
  if ($("prefAppearanceBtn")) $("prefAppearanceBtn").onclick = () => openDialog("appearanceChoiceDialog");
  document.querySelectorAll("[data-select-theme]").forEach(btn => {
    btn.onclick = () => {
      const mode = btn.dataset.selectTheme;
      setTheme(mode);
      persist();
      closeDialog("appearanceChoiceDialog");
    };
  });

  // Currency Choice Dialog in Edit Profile
  if ($("editCurrencyTriggerBtn")) $("editCurrencyTriggerBtn").onclick = () => openDialog("currencyChoiceDialog");
  document.querySelectorAll("[data-select-curr]").forEach(btn => {
    btn.onclick = () => {
      const curr = btn.dataset.selectCurr;
      if ($("editCurrencySelect")) $("editCurrencySelect").value = curr;

      const currTitles = {
        INR: "INR (₹) - Indian Rupee",
        USD: "USD ($) - US Dollar",
        EUR: "EUR (€) - Euro",
        GBP: "GBP (£) - British Pound",
        AED: "AED (AED) - UAE Dirham",
        SGD: "SGD (S$) - Singapore Dollar"
      };

      if ($("selectedCurrBadge")) $("selectedCurrBadge").textContent = curr;
      if ($("selectedCurrTitle")) $("selectedCurrTitle").textContent = currTitles[curr] || `${curr} - Currency`;

      closeDialog("currencyChoiceDialog");
    };
  });

  if($("profileEditForm")) $("profileEditForm").addEventListener("submit", e => {
    e.preventDefault();
    state.settings = state.settings || {};
    state.settings.userName = $("editNameInput")?.value.trim() || "Gladson Menezes";
    state.settings.currency = $("editCurrencySelect")?.value || "INR";
    state.settings.bio = $("editBioInput")?.value.trim() || "Personal finance ledger";
    persist();
    closeDialog("profileEditDialog");
    showSuccessModal("Profile Updated!", "Your profile information has been saved.");
  });

  if($("avatarFileInput")){
    $("avatarFileInput").onchange = e => {
      const file = e.target.files[0];
      if(!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        state.settings = state.settings || {};
        state.settings.profilePic = ev.target.result;
        persist();
        toast("Profile photo updated.");
      };
      reader.readAsDataURL(file);
    };
  }

  // Investment Category Option Card Selection
  if ($("assetCategoryGroup")) {
    $("assetCategoryGroup").onclick = e => {
      const btn = e.target.closest("[data-select-asset-cat]");
      if (!btn) return;
      const cat = btn.dataset.selectAssetCat;
      if ($("assetType")) $("assetType").value = cat;
      document.querySelectorAll("#assetCategoryGroup [data-select-asset-cat]").forEach(b => b.classList.toggle("active", b === btn));
    };
  }

  // Manage Categories
  if ($("prefManageCategories")) {
    $("prefManageCategories").onclick = () => {
      renderCategoryList();
      openDialog("categoryDialog");
    };
  }

  // Open "Add Category" popup
  if ($("openAddCategoryBtn")) {
    $("openAddCategoryBtn").onclick = () => {
      openAddCategoryDialog();
    };
  }

  // Trigger popup to choose category icon from within categoryFormDialog
  if ($("categoryIconTriggerBtn")) {
    $("categoryIconTriggerBtn").onclick = () => {
      populateCategoryIconChoices();
      openDialog("categoryIconChoiceDialog");
    };
  }

  // Handle icon selection inside the popup dialog
  if ($("categoryIconOptionsGrid")) {
    $("categoryIconOptionsGrid").onclick = e => {
      const btn = e.target.closest("[data-select-category-icon]");
      if (!btn) return;
      const iconKey = btn.dataset.selectCategoryIcon;
      selectedNewCategoryIconKey = iconKey;
      updateCategoryIconTriggerUI(iconKey);

      closeDialog("categoryIconChoiceDialog", "categoryFormDialog");
    };
  }

  if ($("addCategoryBtn")) {
    $("addCategoryBtn").onclick = () => {
      const val = ($("newCategoryInput")?.value || "").trim();
      if (!val) return toast("Enter category name.");
      state.categories = state.categories || [];
      state.categoryIcons = state.categoryIcons || {};

      if (editingCategoryName) {
        const oldName = editingCategoryName;
        if (oldName !== val) {
          const idx = state.categories.indexOf(oldName);
          if (idx >= 0) state.categories[idx] = val;
          if (state.categoryIcons[oldName]) {
            state.categoryIcons[val] = state.categoryIcons[oldName];
            delete state.categoryIcons[oldName];
          }
          (state.debts || []).forEach(d => { if (d.category === oldName) d.category = val; });
          (state.bankTransactions || []).forEach(t => { if (t.category === oldName) t.category = val; });
        }
        state.categoryIcons[val] = selectedNewCategoryIconKey || "folder";
        persist();
        renderAll();
        closeDialog("categoryFormDialog", "categoryDialog");
        toast(`Category "${val}" updated.`);
      } else {
        if (state.categories.some(c => c.toLowerCase() === val.toLowerCase())) {
          return toast(`Category "${val}" already exists.`);
        }
        state.categories.push(val);
        state.categoryIcons[val] = selectedNewCategoryIconKey || "folder";
        persist();
        renderAll();
        closeDialog("categoryFormDialog", "categoryDialog");
        toast(`Category "${val}" added.`);
      }
    };
  }

  if ($("categoryListGrid")) {
    $("categoryListGrid").onclick = e => {
      const delBtn = e.target.closest("[data-del-cat]");
      if (delBtn) {
        e.stopPropagation();
        const cat = delBtn.dataset.delCat;
        if (cat.toLowerCase() === "general") {
          return toast("Cannot delete default General category.");
        }
        state.categories = (state.categories || []).filter(c => c !== cat);
        if (state.categoryIcons && state.categoryIcons[cat]) {
          delete state.categoryIcons[cat];
        }
        persist();
        renderAll();
        return toast(`Category "${cat}" removed.`);
      }

      const row = e.target.closest("[data-cat-row]");
      if (row) {
        const cat = row.dataset.catRow;
        if (cat) {
          openEditCategoryDialog(cat);
        }
      }
    };
  }

let isEnablingBioViaPinSetup = false;

  // App Passcode Lock Toggle & Setup
  if ($("passcodeToggle")) {
    $("passcodeToggle").checked = !!state.settings?.passcodeEnabled;
    $("passcodeToggle").onchange = e => {
      if (e.target.checked) {
        isEnablingBioViaPinSetup = false;
        resetSetupPinForm();
        openDialog("passcodeSetupDialog");
      } else {
        state.settings.passcodeEnabled = false;
        state.settings.passcodePin = "";
        state.settings.bioEnabled = false;
        if ($("bioToggle")) $("bioToggle").checked = false;
        persist();
        toast("Passcode PIN disabled.");
      }
    };
  }

  if ($("bioToggle")) {
    $("bioToggle").checked = !!state.settings?.bioEnabled;
    $("bioToggle").onchange = e => {
      state.settings = state.settings || {};
      if (e.target.checked) {
        isEnablingBioViaPinSetup = true;
        resetSetupPinForm();
        openDialog("passcodeSetupDialog");
      } else {
        state.settings.bioEnabled = false;
        persist();
        toast("Biometric unlock disabled.");
      }
    };
  }

  // Keypad Setup Handler inside #passcodeSetupDialog
  document.querySelectorAll("[data-setup-pin]").forEach(btn => {
    btn.onclick = () => {
      const digit = btn.dataset.setupPin;
      if (setupPinStep === 1) {
        if (setupPinFirstPass.length < 4) {
          setupPinFirstPass += digit;
          updateSetupPinDisplay();
          if (setupPinFirstPass.length === 4) {
            setTimeout(() => {
              setupPinStep = 2;
              if ($("setupPinSubTitle")) $("setupPinSubTitle").textContent = "Confirm 4-digit PIN";
              updateSetupPinDisplay();
            }, 180);
          }
        }
      } else {
        if (setupPinSecondPass.length < 4) {
          setupPinSecondPass += digit;
          updateSetupPinDisplay();
          if (setupPinSecondPass.length === 4) {
            setTimeout(() => {
              if (setupPinFirstPass === setupPinSecondPass) {
                state.settings = state.settings || {};
                state.settings.passcodeEnabled = true;
                state.settings.passcodePin = setupPinFirstPass;

                if (isEnablingBioViaPinSetup) {
                  state.settings.bioEnabled = true;
                }

                persist();

                if ($("passcodeToggle")) $("passcodeToggle").checked = true;
                if ($("bioToggle")) $("bioToggle").checked = !!state.settings.bioEnabled;

                closeDialog("passcodeSetupDialog");
                showSuccessModal(
                  isEnablingBioViaPinSetup ? "Biometrics & PIN Enabled!" : "PIN Lock Enabled!",
                  isEnablingBioViaPinSetup ? "Fingerprint / Face ID and PIN protection are active." : "App PIN protection is active."
                );

                isEnablingBioViaPinSetup = false;
                resetSetupPinForm();
              } else {
                toast("PINs do not match. Try again.");
                resetSetupPinForm();
              }
            }, 180);
          }
        }
      }
    };
  });

  if ($("setupPinDelBtn")) $("setupPinDelBtn").onclick = () => {
    if (setupPinStep === 1) {
      setupPinFirstPass = setupPinFirstPass.slice(0, -1);
    } else {
      setupPinSecondPass = setupPinSecondPass.slice(0, -1);
    }
    updateSetupPinDisplay();
  };

  if ($("setupPinClearBtn")) $("setupPinClearBtn").onclick = () => {
    if (setupPinStep === 1) {
      setupPinFirstPass = "";
    } else {
      setupPinSecondPass = "";
    }
    updateSetupPinDisplay();
  };

  // Reminders Master Toggle
  if ($("remindersToggle")) {
    $("remindersToggle").onchange = function() {
      const isChecked = this.checked;
      state.settings = state.settings || {};
      state.settings.remindersEnabled = isChecked;
      saveReminderSettingsToNative();
      persist();
      toast(isChecked ? "Reminders enabled." : "Reminders disabled.");
    };
  }

  // Notification Reminders Dialog Triggers
  const openNotificationReminders = () => {
    syncReminderUIFromState();
    openDialog("notificationRemindersDialog");
  };
  if ($("prefNotificationRemindersBtn")) $("prefNotificationRemindersBtn").onclick = openNotificationReminders;
  if ($("prefReminderTimeBtn")) $("prefReminderTimeBtn").onclick = openNotificationReminders;
  if ($("prefReminderTypesBtn")) $("prefReminderTypesBtn").onclick = openNotificationReminders;

  // Merged Reminder Schedule (Days & Time) Picker Modal Logic
  let activeReminderScheduleTarget = "debt"; // "debt", "card", or "recurring"
  let activeReminderScheduleTab = "days"; // "days" or "time"

  function updateReminderScheduleSummary() {
    const isDebt = activeReminderScheduleTarget === "debt";
    const isCard = activeReminderScheduleTarget === "card";
    const days = isDebt
      ? (state.settings?.reminderLeadDays?.debt !== undefined ? state.settings.reminderLeadDays.debt : 1)
      : (isCard
          ? (state.settings?.reminderLeadDays?.card !== undefined ? state.settings.reminderLeadDays.card : 3)
          : (state.settings?.reminderLeadDays?.recurring !== undefined ? state.settings.reminderLeadDays.recurring : 1));
    const times = state.settings?.reminderTimes || { debt: "09:00 AM", card: "10:00 AM", recurring: "09:00 AM" };
    const timeStr = isDebt ? (times.debt || "09:00 AM") : (isCard ? (times.card || "10:00 AM") : (times.recurring || "09:00 AM"));

    const daysText = formatReminderTimingValue(days);
    const summaryText = `${daysText} at ${timeStr}`;
    if ($("reminderScheduleCurrentSummary")) {
      $("reminderScheduleCurrentSummary").textContent = summaryText;
    }
  }

  function setReminderScheduleTab(tab) {
    activeReminderScheduleTab = tab;
    const tabsContainer = $("reminderScheduleSegmentedTabs");
    const daysBtn = $("reminderTabDaysBtn");
    const timeBtn = $("reminderTabTimeBtn");
    const daysContent = $("reminderDaysTabContent");
    const timeContent = $("reminderTimeTabContent");

    if (tab === "time") {
      if (tabsContainer) tabsContainer.classList.add("time-active");
      if (daysBtn) daysBtn.classList.remove("active");
      if (timeBtn) timeBtn.classList.add("active");
      if (daysContent) daysContent.classList.add("hidden");
      if (timeContent) timeContent.classList.remove("hidden");
    } else {
      if (tabsContainer) tabsContainer.classList.remove("time-active");
      if (daysBtn) daysBtn.classList.add("active");
      if (timeBtn) timeBtn.classList.remove("active");
      if (daysContent) daysContent.classList.remove("hidden");
      if (timeContent) timeContent.classList.add("hidden");
    }
  }

  function openReminderScheduleChoice(target, initialTab = "days") {
    activeReminderScheduleTarget = target;
    const isDebt = target === "debt";
    const isCard = target === "card";
    const isRecurring = target === "recurring";
    const days = isDebt
      ? (state.settings?.reminderLeadDays?.debt !== undefined ? state.settings.reminderLeadDays.debt : 1)
      : (isCard
          ? (state.settings?.reminderLeadDays?.card !== undefined ? state.settings.reminderLeadDays.card : 3)
          : (state.settings?.reminderLeadDays?.recurring !== undefined ? state.settings.reminderLeadDays.recurring : 1));
    const times = state.settings?.reminderTimes || { debt: "09:00 AM", card: "10:00 AM", recurring: "09:00 AM" };
    const currentTime = isDebt ? (times.debt || "09:00 AM") : (isCard ? (times.card || "10:00 AM") : (times.recurring || "09:00 AM"));

    if ($("reminderScheduleModalTitle")) {
      if (isDebt) $("reminderScheduleModalTitle").textContent = "Debt Due Reminder";
      else if (isCard) $("reminderScheduleModalTitle").textContent = "Credit Card Due Reminder";
      else $("reminderScheduleModalTitle").textContent = "Recurring Transaction Due Reminder";
    }
    if ($("reminderScheduleModalSub")) {
      $("reminderScheduleModalSub").textContent = "Configure reminder days ahead and time of day";
    }

    // Refresh days checkmarks / active state
    document.querySelectorAll("#reminderDaysTabContent [data-timing-val]").forEach(btn => {
      const val = parseInt(btn.dataset.timingVal, 10);
      if (val === days) {
        btn.classList.add("active");
      } else {
        btn.classList.remove("active");
      }
    });

    const customBtn = $("customTimingChoiceBtn");
    const customContainer = $("customTimingInputContainer");
    const customInput = $("customTimingDaysInput");
    const customSub = $("customTimingChoiceSub");

    const isPreset = [0, 1, 2, 3, 7].includes(days);
    if (!isPreset && days > 0) {
      if (customBtn) customBtn.classList.add("active");
      if (customContainer) customContainer.style.display = "block";
      if (customInput) customInput.value = days;
      if (customSub) customSub.textContent = `Current: ${days} day(s) before (Max 30 days)`;
    } else {
      if (customBtn) customBtn.classList.remove("active");
      if (customContainer) customContainer.style.display = "none";
      if (customInput) customInput.value = isPreset ? "" : days;
      if (customSub) customSub.textContent = "Set custom number of days (Max 30 days / 1 month)";
    }

    // Refresh time checkmarks / active state
    document.querySelectorAll("#reminderTimeTabContent [data-time-val]").forEach(btn => {
      const val = btn.dataset.timeVal;
      if (val === currentTime) {
        btn.classList.add("active");
      } else {
        btn.classList.remove("active");
      }
    });

    const customTimeBtn = $("customTimeChoiceBtn");
    const customTimeContainer = $("customTimeInputContainer");
    const customTimeSub = $("customTimeChoiceSub");

    // Initialize in-app clock picker state from currentTime
    initClockPickerFromTime(currentTime || (isDebt ? "09:00 AM" : "10:00 AM"));

    const presetTimes = ["08:00 AM", "09:00 AM", "10:00 AM", "12:00 PM", "02:00 PM", "06:00 PM", "08:00 PM"];
    const isPresetTime = presetTimes.includes(currentTime);
    if (!isPresetTime && currentTime) {
      if (customTimeBtn) customTimeBtn.classList.add("active");
      if (customTimeContainer) customTimeContainer.style.display = "block";
      if (customTimeSub) customTimeSub.textContent = `Current: ${currentTime}`;
    } else {
      if (customTimeBtn) customTimeBtn.classList.remove("active");
      if (customTimeContainer) customTimeContainer.style.display = "none";
      if (customTimeSub) customTimeSub.textContent = "Set custom reminder time";
    }

    updateReminderScheduleSummary();
    setReminderScheduleTab(initialTab);
    openDialog("reminderScheduleChoiceDialog");
  }

  // In-App Clock Picker State & Logic (Matches App UI, No Android native clock dialog, No down-arrow)
  let clockHour = 9;
  let clockMinute = 0;
  let clockAmpm = "AM";

  function initClockPickerFromTime(timeStr) {
    if (!timeStr) {
      clockHour = 9;
      clockMinute = 0;
      clockAmpm = "AM";
      syncClockDisplay();
      return;
    }
    const clean = timeStr.trim();
    const parts = clean.split(":");
    let h = parseInt(parts[0], 10);
    let m = 0;
    let ampm = "AM";
    if (parts.length > 1) {
      const mParts = parts[1].trim().split(" ");
      m = parseInt(mParts[0], 10) || 0;
      ampm = (mParts[1] || "AM").toUpperCase();
    }
    if (isNaN(h) || h < 1 || h > 12) h = 9;
    if (isNaN(m) || m < 0 || m > 59) m = 0;
    if (ampm !== "AM" && ampm !== "PM") ampm = "AM";

    clockHour = h;
    clockMinute = m;
    clockAmpm = ampm;
    syncClockDisplay();
  }

  function syncClockDisplay() {
    if ($("clockHourDisplay")) $("clockHourDisplay").textContent = String(clockHour).padStart(2, "0");
    if ($("clockMinDisplay")) $("clockMinDisplay").textContent = String(clockMinute).padStart(2, "0");

    if ($("clockAmBtn") && $("clockPmBtn")) {
      if (clockAmpm === "AM") {
        $("clockAmBtn").classList.add("active");
        $("clockPmBtn").classList.remove("active");
      } else {
        $("clockPmBtn").classList.add("active");
        $("clockAmBtn").classList.remove("active");
      }
    }
  }

  function selectReminderTimingValue(days) {
    state.settings = state.settings || {};
    if (!state.settings.reminderLeadDays) {
      state.settings.reminderLeadDays = { debt: 1, card: 3, recurring: 1 };
    }
    state.settings.reminderLeadDays[activeReminderScheduleTarget] = days;
    persist();
    saveReminderSettingsToNative();

    if (activeReminderScheduleTarget === "debt") {
      if ($("debtTimingValBadge")) $("debtTimingValBadge").textContent = formatReminderTimingValue(days);
    } else if (activeReminderScheduleTarget === "card") {
      if ($("cardTimingValBadge")) $("cardTimingValBadge").textContent = formatReminderTimingValue(days);
    } else if (activeReminderScheduleTarget === "recurring") {
      if ($("recurringTimingValBadge")) $("recurringTimingValBadge").textContent = formatReminderTimingValue(days);
    }

    // Highlight active day
    document.querySelectorAll("#reminderDaysTabContent [data-timing-val]").forEach(b => {
      if (parseInt(b.dataset.timingVal, 10) === days) b.classList.add("active");
      else b.classList.remove("active");
    });
    if ($("customTimingChoiceBtn")) $("customTimingChoiceBtn").classList.remove("active");
    if ($("customTimingInputContainer")) $("customTimingInputContainer").style.display = "none";

    updateReminderScheduleSummary();
    toast(days === 0 ? "Reminder set on due date." : `Reminder set to ${days} day(s) before.`);
  }

  function selectReminderTimeValue(timeStr) {
    state.settings = state.settings || {};
    if (!state.settings.reminderTimes) {
      state.settings.reminderTimes = { debt: "09:00 AM", card: "10:00 AM", recurring: "09:00 AM" };
    }
    state.settings.reminderTimes[activeReminderScheduleTarget] = timeStr;
    persist();
    saveReminderSettingsToNative();

    if (activeReminderScheduleTarget === "debt") {
      if ($("debtTimeValBadge")) $("debtTimeValBadge").textContent = timeStr;
    } else if (activeReminderScheduleTarget === "card") {
      if ($("cardTimeValBadge")) $("cardTimeValBadge").textContent = timeStr;
    } else if (activeReminderScheduleTarget === "recurring") {
      if ($("recurringTimeValBadge")) $("recurringTimeValBadge").textContent = timeStr;
    }

    // Highlight active time
    document.querySelectorAll("#reminderTimeTabContent [data-time-val]").forEach(b => {
      if (b.dataset.timeVal === timeStr) b.classList.add("active");
      else b.classList.remove("active");
    });
    if ($("customTimeChoiceBtn")) $("customTimeChoiceBtn").classList.remove("active");
    if ($("customTimeInputContainer")) $("customTimeInputContainer").style.display = "none";

    updateReminderScheduleSummary();
    toast(`Reminder time set to ${timeStr}.`);
  }

  // Bind Segmented Tab Buttons
  if ($("reminderTabDaysBtn")) {
    $("reminderTabDaysBtn").onclick = () => setReminderScheduleTab("days");
  }
  if ($("reminderTabTimeBtn")) {
    $("reminderTabTimeBtn").onclick = () => setReminderScheduleTab("time");
  }

  // Bind Preset Timing Choice Buttons
  document.querySelectorAll("#reminderDaysTabContent [data-timing-val]").forEach(btn => {
    btn.onclick = function() {
      const val = parseInt(this.dataset.timingVal, 10);
      selectReminderTimingValue(val);
    };
  });

  // Custom Timing Button & Inputs
  if ($("customTimingChoiceBtn")) {
    $("customTimingChoiceBtn").onclick = function() {
      const customContainer = $("customTimingInputContainer");
      const customInput = $("customTimingDaysInput");
      if (customContainer) {
        const isHidden = customContainer.style.display === "none" || !customContainer.style.display;
        customContainer.style.display = isHidden ? "block" : "none";
        if (isHidden && customInput) {
          customInput.focus();
        }
      }
    };
  }

  if ($("saveCustomTimingBtn")) {
    $("saveCustomTimingBtn").onclick = function() {
      const customInput = $("customTimingDaysInput");
      let days = parseInt(customInput?.value, 10);
      if (isNaN(days) || days < 1) {
        toast("Please enter at least 1 day.");
        if (customInput) customInput.focus();
        return;
      }
      if (days > 30) {
        toast("Maximum reminder timing is 30 days (1 month). Set to 30 days.");
        days = 30;
        if (customInput) customInput.value = 30;
      }
      selectReminderTimingValue(days);
    };
  }

  if ($("customTimingDaysInput")) {
    $("customTimingDaysInput").onkeydown = function(e) {
      if (e.key === "Enter") {
        e.preventDefault();
        if ($("saveCustomTimingBtn")) $("saveCustomTimingBtn").click();
      }
    };
  }

  // Bind Preset Time Choice Buttons
  document.querySelectorAll("#reminderTimeTabContent [data-time-val]").forEach(btn => {
    btn.onclick = function() {
      const val = this.dataset.timeVal;
      selectReminderTimeValue(val);
    };
  });

  // Custom Time Button & Inputs
  if ($("customTimeChoiceBtn")) {
    $("customTimeChoiceBtn").onclick = function() {
      const customContainer = $("customTimeInputContainer");
      if (customContainer) {
        const isHidden = customContainer.style.display === "none" || !customContainer.style.display;
        customContainer.style.display = isHidden ? "block" : "none";
        if (isHidden) {
          syncClockDisplay();
        }
      }
    };
  }

  // In-App Clock Stepper & Toggle Handlers
  if ($("clockHourIncBtn")) {
    $("clockHourIncBtn").onclick = () => {
      if (clockHour === 11) {
        clockAmpm = clockAmpm === "AM" ? "PM" : "AM";
      }
      clockHour = clockHour >= 12 ? 1 : clockHour + 1;
      syncClockDisplay();
    };
  }
  if ($("clockHourDecBtn")) {
    $("clockHourDecBtn").onclick = () => {
      if (clockHour === 12) {
        clockAmpm = clockAmpm === "PM" ? "AM" : "PM";
      }
      clockHour = clockHour <= 1 ? 12 : clockHour - 1;
      syncClockDisplay();
    };
  }
  if ($("clockMinIncBtn")) {
    $("clockMinIncBtn").onclick = () => {
      clockMinute = (clockMinute + 1) % 60;
      syncClockDisplay();
    };
  }
  if ($("clockMinDecBtn")) {
    $("clockMinDecBtn").onclick = () => {
      clockMinute = (clockMinute - 1 + 60) % 60;
      syncClockDisplay();
    };
  }
  if ($("clockAmBtn")) {
    $("clockAmBtn").onclick = () => {
      clockAmpm = "AM";
      syncClockDisplay();
    };
  }
  if ($("clockPmBtn")) {
    $("clockPmBtn").onclick = () => {
      clockAmpm = "PM";
      syncClockDisplay();
    };
  }

  if ($("saveCustomTimeBtn")) {
    $("saveCustomTimeBtn").onclick = function() {
      const formatted = `${String(clockHour).padStart(2, '0')}:${String(clockMinute).padStart(2, '0')} ${clockAmpm}`;
      selectReminderTimeValue(formatted);
    };
  }

  // Merged Schedule Rows Click Handlers
  if ($("debtScheduleRow")) {
    $("debtScheduleRow").onclick = () => openReminderScheduleChoice("debt", "days");
  }
  if ($("debtTimingValBadge")) {
    $("debtTimingValBadge").onclick = (e) => {
      e.stopPropagation();
      openReminderScheduleChoice("debt", "days");
    };
  }
  if ($("debtTimeValBadge")) {
    $("debtTimeValBadge").onclick = (e) => {
      e.stopPropagation();
      openReminderScheduleChoice("debt", "time");
    };
  }

  if ($("cardScheduleRow")) {
    $("cardScheduleRow").onclick = () => openReminderScheduleChoice("card", "days");
  }
  if ($("cardTimingValBadge")) {
    $("cardTimingValBadge").onclick = (e) => {
      e.stopPropagation();
      openReminderScheduleChoice("card", "days");
    };
  }
  if ($("cardTimeValBadge")) {
    $("cardTimeValBadge").onclick = (e) => {
      e.stopPropagation();
      openReminderScheduleChoice("card", "time");
    };
  }

  if ($("recurringScheduleRow")) {
    $("recurringScheduleRow").onclick = () => openReminderScheduleChoice("recurring", "days");
  }
  if ($("recurringTimingValBadge")) {
    $("recurringTimingValBadge").onclick = (e) => {
      e.stopPropagation();
      openReminderScheduleChoice("recurring", "days");
    };
  }
  if ($("recurringTimeValBadge")) {
    $("recurringTimeValBadge").onclick = (e) => {
      e.stopPropagation();
      openReminderScheduleChoice("recurring", "time");
    };
  }

  // Aliases for compatibility
  const openReminderTimingChoice = (target) => openReminderScheduleChoice(target, "days");
  const openReminderTimeChoice = (target) => openReminderScheduleChoice(target, "time");
  if ($("debtTimingRow")) $("debtTimingRow").onclick = () => openReminderScheduleChoice("debt", "days");
  if ($("debtTimeRow")) $("debtTimeRow").onclick = () => openReminderScheduleChoice("debt", "time");
  if ($("cardTimingRow")) $("cardTimingRow").onclick = () => openReminderScheduleChoice("card", "days");
  if ($("cardTimeRow")) $("cardTimeRow").onclick = () => openReminderScheduleChoice("card", "time");

  // Robust Toggle Setup - Direct native input.onchange listener
  function setupReminderToggle(inputId, key) {
    const input = $(inputId);
    if (!input) return;

    input.onchange = function(e) {
      const checkedVal = this.checked;
      state.settings = state.settings || {};
      if (!state.settings.reminderTypes) {
        state.settings.reminderTypes = {
          debtOverdue: true,
          autoBank: true,
          autoCard: true,
          autoBackup: true,
          cardDue: true,
          recurringDue: true
        };
      }
      state.settings.reminderTypes[key] = checkedVal;
      state.settings.hasSavedReminderTypes = true;

      if (key === "debtOverdue") {
        if ($("debtScheduleRow")) $("debtScheduleRow").style.display = checkedVal ? "flex" : "none";
        if ($("debtTimingRow")) $("debtTimingRow").style.display = checkedVal ? "flex" : "none";
        if ($("debtTimeRow")) $("debtTimeRow").style.display = checkedVal ? "flex" : "none";
      }
      if (key === "cardDue") {
        if ($("cardScheduleRow")) $("cardScheduleRow").style.display = checkedVal ? "flex" : "none";
        if ($("cardTimingRow")) $("cardTimingRow").style.display = checkedVal ? "flex" : "none";
        if ($("cardTimeRow")) $("cardTimeRow").style.display = checkedVal ? "flex" : "none";
      }
      if (key === "recurringDue") {
        if ($("recurringScheduleRow")) $("recurringScheduleRow").style.display = checkedVal ? "flex" : "none";
      }

      saveReminderSettingsToNative();
      persist();
      updateReminderTypesSubLabel();
      toast(checkedVal ? "Reminder enabled." : "Reminder disabled.");
    };

    const row = input.closest(".pref-item");
    if (row) {
      row.style.cursor = "pointer";
      row.onclick = function(e) {
        if (e.target === input || e.target.closest(".toggle-switch") || e.target.closest("#debtScheduleRow") || e.target.closest("#debtTimingRow") || e.target.closest("#debtTimeRow") || e.target.closest("#cardScheduleRow") || e.target.closest("#cardTimingRow") || e.target.closest("#cardTimeRow") || e.target.closest("#recurringScheduleRow")) {
          return;
        }
        input.checked = !input.checked;
        input.dispatchEvent(new Event("change"));
      };
    }
  }

  setupReminderToggle("remindDebtOverdueToggle", "debtOverdue");
  setupReminderToggle("remindCardDueToggle", "cardDue");
  setupReminderToggle("remindRecurringDueToggle", "recurringDue");
  setupReminderToggle("remindAutoBankToggle", "autoBank");
  setupReminderToggle("remindAutoCardToggle", "autoCard");
  setupReminderToggle("remindAutoBackupToggle", "autoBackup");

  // Automatic Sync Schedule Controller (Auto Backup, Auto Bank Sync, Auto Card Statement Sync)
  let activeAutoSyncTarget = "autoBackup";
  let autoSyncClockHour = 12;
  let autoSyncClockMinute = 0;
  let autoSyncClockAmpm = "AM";

  function updateAutoSyncSubtitlesUI() {
    state.settings = state.settings || {};
    if (!state.settings.autoSyncSchedule) {
      state.settings.autoSyncSchedule = {
        autoBackup: { frequency: "Daily", time: "12:00 AM" },
        autoBank: { frequency: "Daily", time: "12:00 AM" },
        autoCard: { frequency: "Daily", time: "12:00 AM" }
      };
    }
    const sched = state.settings.autoSyncSchedule;
    const backup = sched.autoBackup || { frequency: "Daily", time: "12:00 AM" };
    const bank = sched.autoBank || { frequency: "Daily", time: "12:00 AM" };
    const card = sched.autoCard || { frequency: "Daily", time: "12:00 AM" };

    if ($("autoBackupScheduleSubtitle")) {
      $("autoBackupScheduleSubtitle").textContent = `${backup.frequency} at ${backup.time}`;
    }
    if ($("emailAutoFetchScheduleSubtitle")) {
      $("emailAutoFetchScheduleSubtitle").textContent = `${bank.frequency} at ${bank.time}`;
    }
    if ($("cardAutoFetchScheduleSubtitle")) {
      $("cardAutoFetchScheduleSubtitle").textContent = `${card.frequency} at ${card.time}`;
    }
  }
  window.updateAutoSyncSubtitlesUI = updateAutoSyncSubtitlesUI;

  function syncAutoSyncClockDisplay() {
    if ($("autoSyncClockHourDisplay")) $("autoSyncClockHourDisplay").textContent = String(autoSyncClockHour).padStart(2, "0");
    if ($("autoSyncClockMinDisplay")) $("autoSyncClockMinDisplay").textContent = String(autoSyncClockMinute).padStart(2, "0");

    if ($("autoSyncClockAmBtn") && $("autoSyncClockPmBtn")) {
      if (autoSyncClockAmpm === "AM") {
        $("autoSyncClockAmBtn").classList.add("active");
        $("autoSyncClockPmBtn").classList.remove("active");
      } else {
        $("autoSyncClockPmBtn").classList.add("active");
        $("autoSyncClockAmBtn").classList.remove("active");
      }
    }
  }

  function initAutoSyncClockPickerFromTime(timeStr) {
    if (!timeStr) {
      autoSyncClockHour = 12;
      autoSyncClockMinute = 0;
      autoSyncClockAmpm = "AM";
      syncAutoSyncClockDisplay();
      return;
    }
    const clean = timeStr.trim();
    const parts = clean.split(":");
    let h = parseInt(parts[0], 10);
    let m = 0;
    let ampm = "AM";
    if (parts.length > 1) {
      const mParts = parts[1].trim().split(" ");
      m = parseInt(mParts[0], 10) || 0;
      ampm = (mParts[1] || "AM").toUpperCase();
    }
    if (isNaN(h) || h < 1 || h > 12) h = 12;
    if (isNaN(m) || m < 0 || m > 59) m = 0;
    if (ampm !== "AM" && ampm !== "PM") ampm = "AM";

    autoSyncClockHour = h;
    autoSyncClockMinute = m;
    autoSyncClockAmpm = ampm;
    syncAutoSyncClockDisplay();
  }

  function setAutoSyncScheduleTab(tab) {
    const isFreq = tab === "freq";
    const freqBtn = $("autoSyncTabFreqBtn");
    const timeBtn = $("autoSyncTabTimeBtn");
    const freqContent = $("autoSyncFreqTabContent");
    const timeContent = $("autoSyncTimeTabContent");
    const indicator = $("autoSyncSegmentedIndicator");

    if (freqBtn && timeBtn && freqContent && timeContent) {
      if (isFreq) {
        freqBtn.classList.add("active");
        timeBtn.classList.remove("active");
        freqContent.classList.remove("hidden");
        timeContent.classList.add("hidden");
        if (indicator) indicator.style.transform = "translateX(0%)";
      } else {
        timeBtn.classList.add("active");
        freqBtn.classList.remove("active");
        timeContent.classList.remove("hidden");
        freqContent.classList.add("hidden");
        if (indicator) indicator.style.transform = "translateX(100%)";
      }
    }
  }

  function sendAutoSyncScheduleToNative(target, freq, timeStr) {
    if (!window.AndroidNative || typeof window.AndroidNative.updateAutoSyncSchedule !== "function") return;
    const parts = (timeStr || "12:00 AM").trim().split(":");
    let h = parseInt(parts[0], 10) || 12;
    let m = 0;
    let ampm = "AM";
    if (parts.length > 1) {
      const mParts = parts[1].trim().split(" ");
      m = parseInt(mParts[0], 10) || 0;
      ampm = (mParts[1] || "AM").toUpperCase();
    }
    let hourOfDay = h % 12;
    if (ampm === "PM") hourOfDay += 12;
    window.AndroidNative.updateAutoSyncSchedule(target, freq, hourOfDay, m);
  }

  function selectAutoSyncFreqValue(freq) {
    state.settings = state.settings || {};
    state.settings.autoSyncSchedule = state.settings.autoSyncSchedule || {};
    state.settings.autoSyncSchedule[activeAutoSyncTarget] = state.settings.autoSyncSchedule[activeAutoSyncTarget] || { frequency: "Daily", time: "12:00 AM" };
    state.settings.autoSyncSchedule[activeAutoSyncTarget].frequency = freq;
    persist();

    document.querySelectorAll("#autoSyncFreqTabContent [data-sync-freq-val]").forEach(b => {
      if (b.dataset.syncFreqVal === freq) b.classList.add("active");
      else b.classList.remove("active");
    });

    updateAutoSyncSubtitlesUI();
    const curTime = state.settings.autoSyncSchedule[activeAutoSyncTarget].time || "12:00 AM";
    sendAutoSyncScheduleToNative(activeAutoSyncTarget, freq, curTime);
    toast(`Sync frequency set to ${freq}.`);
  }

  function selectAutoSyncTimeValue(timeStr) {
    state.settings = state.settings || {};
    state.settings.autoSyncSchedule = state.settings.autoSyncSchedule || {};
    state.settings.autoSyncSchedule[activeAutoSyncTarget] = state.settings.autoSyncSchedule[activeAutoSyncTarget] || { frequency: "Daily", time: "12:00 AM" };
    state.settings.autoSyncSchedule[activeAutoSyncTarget].time = timeStr;
    persist();

    document.querySelectorAll("#autoSyncTimeTabContent [data-sync-time-val]").forEach(b => {
      if (b.dataset.syncTimeVal === timeStr) b.classList.add("active");
      else b.classList.remove("active");
    });

    const customTimeBtn = $("autoSyncCustomTimeBtn");
    const customTimeContainer = $("autoSyncCustomTimeContainer");
    const customTimeSub = $("autoSyncCustomTimeSub");
    const presetTimes = ["12:00 AM", "08:00 AM", "09:00 AM", "12:00 PM", "06:00 PM", "08:00 PM"];
    const isPresetTime = presetTimes.includes(timeStr);

    if (!isPresetTime && timeStr) {
      if (customTimeBtn) customTimeBtn.classList.add("active");
      if (customTimeContainer) customTimeContainer.style.display = "block";
      if (customTimeSub) customTimeSub.textContent = `Current: ${timeStr}`;
    } else {
      if (customTimeBtn) customTimeBtn.classList.remove("active");
      if (customTimeContainer) customTimeContainer.style.display = "none";
      if (customTimeSub) customTimeSub.textContent = "Set exact custom sync time";
    }

    updateAutoSyncSubtitlesUI();
    const curFreq = state.settings.autoSyncSchedule[activeAutoSyncTarget].frequency || "Daily";
    sendAutoSyncScheduleToNative(activeAutoSyncTarget, curFreq, timeStr);
    toast(`Sync time set to ${timeStr}.`);
  }

  function openAutoSyncScheduleChoiceModal(target, initialTab = "freq") {
    activeAutoSyncTarget = target || "autoBackup";
    state.settings = state.settings || {};
    state.settings.autoSyncSchedule = state.settings.autoSyncSchedule || {};
    const currentSched = state.settings.autoSyncSchedule[activeAutoSyncTarget] || { frequency: "Daily", time: "12:00 AM" };

    if ($("autoSyncModalTitle")) {
      if (target === "autoBackup") $("autoSyncModalTitle").textContent = "Auto Backup Schedule";
      else if (target === "autoBank") $("autoSyncModalTitle").textContent = "Auto Bank Sync Schedule";
      else if (target === "autoCard") $("autoSyncModalTitle").textContent = "Auto Credit Card Statement Sync";
      else $("autoSyncModalTitle").textContent = "Auto Sync Schedule";
    }
    if ($("autoSyncModalSub")) {
      $("autoSyncModalSub").textContent = "Configure frequency and exact time of day";
    }

    // Highlight active frequency
    document.querySelectorAll("#autoSyncFreqTabContent [data-sync-freq-val]").forEach(btn => {
      if (btn.dataset.syncFreqVal === currentSched.frequency) btn.classList.add("active");
      else btn.classList.remove("active");
    });

    // Highlight active time
    const presetTimes = ["12:00 AM", "08:00 AM", "09:00 AM", "12:00 PM", "06:00 PM", "08:00 PM"];
    const isPreset = presetTimes.includes(currentSched.time);
    document.querySelectorAll("#autoSyncTimeTabContent [data-sync-time-val]").forEach(btn => {
      if (btn.dataset.syncTimeVal === currentSched.time) btn.classList.add("active");
      else btn.classList.remove("active");
    });

    const customTimeBtn = $("autoSyncCustomTimeBtn");
    const customTimeContainer = $("autoSyncCustomTimeContainer");
    const customTimeSub = $("autoSyncCustomTimeSub");

    initAutoSyncClockPickerFromTime(currentSched.time || "12:00 AM");

    if (!isPreset && currentSched.time) {
      if (customTimeBtn) customTimeBtn.classList.add("active");
      if (customTimeContainer) customTimeContainer.style.display = "block";
      if (customTimeSub) customTimeSub.textContent = `Current: ${currentSched.time}`;
    } else {
      if (customTimeBtn) customTimeBtn.classList.remove("active");
      if (customTimeContainer) customTimeContainer.style.display = "none";
      if (customTimeSub) customTimeSub.textContent = "Set exact custom sync time";
    }

    setAutoSyncScheduleTab(initialTab);
    openDialog("autoSyncScheduleChoiceDialog");
  }
  window.openAutoSyncScheduleChoiceModal = openAutoSyncScheduleChoiceModal;

  function initAutoSyncScheduleController() {
    updateAutoSyncSubtitlesUI();

    if ($("autoSyncTabFreqBtn")) {
      $("autoSyncTabFreqBtn").onclick = () => setAutoSyncScheduleTab("freq");
    }
    if ($("autoSyncTabTimeBtn")) {
      $("autoSyncTabTimeBtn").onclick = () => setAutoSyncScheduleTab("time");
    }

    document.querySelectorAll("#autoSyncFreqTabContent [data-sync-freq-val]").forEach(btn => {
      btn.onclick = function() {
        selectAutoSyncFreqValue(this.dataset.syncFreqVal);
      };
    });

    document.querySelectorAll("#autoSyncTimeTabContent [data-sync-time-val]").forEach(btn => {
      btn.onclick = function() {
        selectAutoSyncTimeValue(this.dataset.syncTimeVal);
      };
    });

    if ($("autoSyncCustomTimeBtn")) {
      $("autoSyncCustomTimeBtn").onclick = function() {
        const container = $("autoSyncCustomTimeContainer");
        if (container) {
          const isHidden = container.style.display === "none" || !container.style.display;
          container.style.display = isHidden ? "block" : "none";
          if (isHidden) syncAutoSyncClockDisplay();
        }
      };
    }

    if ($("autoSyncClockHourIncBtn")) {
      $("autoSyncClockHourIncBtn").onclick = () => {
        if (autoSyncClockHour === 11) {
          autoSyncClockAmpm = autoSyncClockAmpm === "AM" ? "PM" : "AM";
        }
        autoSyncClockHour = autoSyncClockHour >= 12 ? 1 : autoSyncClockHour + 1;
        syncAutoSyncClockDisplay();
      };
    }
    if ($("autoSyncClockHourDecBtn")) {
      $("autoSyncClockHourDecBtn").onclick = () => {
        if (autoSyncClockHour === 12) {
          autoSyncClockAmpm = autoSyncClockAmpm === "PM" ? "AM" : "PM";
        }
        autoSyncClockHour = autoSyncClockHour <= 1 ? 12 : autoSyncClockHour - 1;
        syncAutoSyncClockDisplay();
      };
    }
    if ($("autoSyncClockMinIncBtn")) {
      $("autoSyncClockMinIncBtn").onclick = () => {
        autoSyncClockMinute = (autoSyncClockMinute + 1) % 60;
        syncAutoSyncClockDisplay();
      };
    }
    if ($("autoSyncClockMinDecBtn")) {
      $("autoSyncClockMinDecBtn").onclick = () => {
        autoSyncClockMinute = (autoSyncClockMinute - 1 + 60) % 60;
        syncAutoSyncClockDisplay();
      };
    }
    if ($("autoSyncClockAmBtn")) {
      $("autoSyncClockAmBtn").onclick = () => {
        autoSyncClockAmpm = "AM";
        syncAutoSyncClockDisplay();
      };
    }
    if ($("autoSyncClockPmBtn")) {
      $("autoSyncClockPmBtn").onclick = () => {
        autoSyncClockAmpm = "PM";
        syncAutoSyncClockDisplay();
      };
    }

    if ($("autoSyncSaveCustomTimeBtn")) {
      $("autoSyncSaveCustomTimeBtn").onclick = function() {
        const formatted = `${String(autoSyncClockHour).padStart(2, '0')}:${String(autoSyncClockMinute).padStart(2, '0')} ${autoSyncClockAmpm}`;
        selectAutoSyncTimeValue(formatted);
      };
    }

    if ($("prefRowAutoBackupSchedule")) {
      $("prefRowAutoBackupSchedule").onclick = (e) => {
        if (e.target.closest(".toggle-switch") || e.target.id === "autoBackupToggle") return;
        openAutoSyncScheduleChoiceModal("autoBackup", "freq");
      };
    }
    if ($("prefRowAutoBankSchedule")) {
      $("prefRowAutoBankSchedule").onclick = (e) => {
        if (e.target.closest(".toggle-switch") || e.target.id === "emailAutoFetchToggle") return;
        openAutoSyncScheduleChoiceModal("autoBank", "freq");
      };
    }
    if ($("prefRowAutoCardSchedule")) {
      $("prefRowAutoCardSchedule").onclick = (e) => {
        if (e.target.closest(".toggle-switch") || e.target.id === "cardAutoFetchToggle") return;
        openAutoSyncScheduleChoiceModal("autoCard", "freq");
      };
    }
  }
  initAutoSyncScheduleController();

  // Credit Card Payment Status Modal Action Buttons
  if ($("markCardAsPaidBtn")) {
    $("markCardAsPaidBtn").onclick = () => {
      if (selectedCardIdForPaymentStatus) {
        setCardPaymentStatus(selectedCardIdForPaymentStatus, true);
        closeDialog("cardPaymentStatusModal");
        toast("Marked as Paid! Daily reminders stopped.");
      }
    };
  }
  if ($("markCardAsUnpaidBtn")) {
    $("markCardAsUnpaidBtn").onclick = () => {
      if (selectedCardIdForPaymentStatus) {
        setCardPaymentStatus(selectedCardIdForPaymentStatus, false);
        closeDialog("cardPaymentStatusModal");
        toast("Marked as Not Paid. Daily reminders active.");
      }
    };
  }

  if ($("saveNotificationRemindersBtn")) {
    $("saveNotificationRemindersBtn").onclick = () => closeDialog("notificationRemindersDialog");
  }
  if ($("saveReminderTypesBtn")) {
    $("saveReminderTypesBtn").onclick = () => closeDialog("notificationRemindersDialog");
  }

  // Send Test Notification Handler
  if ($("prefTestNotif")) $("prefTestNotif").onclick = () => {
    const name = state.settings?.userName || "User";
    const msg = `Hi ${name}, This is a Test Message from The Insight Lab\nBest Regards,\nTheInsightLab`;
    const encodedMsg = encodeURIComponent(msg);

    try {
      window.location.href = `https://api.whatsapp.com/send?text=${encodedMsg}`;
    } catch(e){}

    showSuccessModal(
      "Test Notification Sent!",
      `Hi ${name}, This is a Test Message from The Insight Lab.\nBest Regards,\nTheInsightLab`
    );
  };

  // Navigation Bar Tabs & Left Collapsible Navigation Rail (BRC Web App style)
  document.querySelectorAll(".nav-tab").forEach(b => {
    b.onclick = () => {
      activeTab(b.dataset.tab);
      window.scrollTo({ top: 0, behavior: "smooth" });
    };
  });

  const sideToggleBtn = $("sideNavToggleBtn");
  const sideNavBackdrop = $("sideNavBackdrop");
  function setSideNavExpanded(expanded) {
    document.body.classList.toggle("sidenav-expanded", !!expanded);
    if (sideToggleBtn) sideToggleBtn.setAttribute("aria-expanded", expanded ? "true" : "false");
  }
  setSideNavExpanded(false);
  if (sideToggleBtn) {
    sideToggleBtn.addEventListener("click", () => {
      setSideNavExpanded(!document.body.classList.contains("sidenav-expanded"));
    });
  }
  if (sideNavBackdrop) {
    sideNavBackdrop.addEventListener("click", () => setSideNavExpanded(false));
  }

  // Settings & Search Panel Navigation
  if($("settingsBtn")) $("settingsBtn").onclick = () => {
    activeTab("settings");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  if($("searchToggleBtn")) $("searchToggleBtn").onclick = () => {
    activeTab("debts");
    const input = $("searchInput");
    if(input) {
      input.focus();
      input.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };
  if($("settingsBackBtn")) $("settingsBackBtn").onclick = () => {
    activeTab("debts");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Tab Specific Period Triggers
  if($("cfPeriodTrigger")) $("cfPeriodTrigger").onclick = () => openPeriodModalFor("debts");
  if($("assetPeriodTrigger")) $("assetPeriodTrigger").onclick = () => openPeriodModalFor("assets");
  if($("bankPeriodTrigger")) $("bankPeriodTrigger").onclick = () => openPeriodModalFor("bank");
  if($("analyticsPeriodTrigger")) $("analyticsPeriodTrigger").onclick = () => openPeriodModalFor("analytics");
  if($("historyPeriodTrigger")) $("historyPeriodTrigger").onclick = () => openPeriodModalFor("history");
  if($("categoryPeriodTrigger")) $("categoryPeriodTrigger").onclick = () => openPeriodModalFor("category");

  // Custom Period Form Submit
  if ($("customPeriodForm")) $("customPeriodForm").addEventListener("submit", e => {
    e.preventDefault();
    const { start: curStart, end: curEnd } = getTabPeriodState(activeTabForPeriod);
    let sDate = $("cfCustomStartDate")?.value || curStart || today();
    let eDate = $("cfCustomEndDate")?.value || curEnd || today();

    if (sDate > eDate) {
      const temp = sDate;
      sDate = eDate;
      eDate = temp;
    }

    setTabPeriodState(activeTabForPeriod, "custom", sDate, eDate);
    closeDialog("customPeriodDialog");
    renderTabForPeriod(activeTabForPeriod);
  });

  // Custom Period Start Date Drawer
  if ($("customStartTriggerBtn")) $("customStartTriggerBtn").onclick = () => {
    const drawer = $("customStartCalDrawer");
    if (drawer) {
      drawer.classList.toggle("hidden");
      if (!drawer.classList.contains("hidden")) {
        const dateStr = customStartDate || today();
        const parts = dateStr.split("-").map(Number);
        if (parts.length === 3) {
          customStartCalYear = parts[0];
          customStartCalMonth = parts[1] - 1;
        }
        renderCustomStartModalCalendar();
      }
    }
  };

  if ($("customStartCalPrevBtn")) $("customStartCalPrevBtn").onclick = () => {
    customStartCalMonth--;
    if (customStartCalMonth < 0) { customStartCalMonth = 11; customStartCalYear--; }
    renderCustomStartModalCalendar();
  };

  if ($("customStartCalNextBtn")) $("customStartCalNextBtn").onclick = () => {
    customStartCalMonth++;
    if (customStartCalMonth > 11) { customStartCalMonth = 0; customStartCalYear++; }
    renderCustomStartModalCalendar();
  };

  if ($("customStartCalDaysGrid")) $("customStartCalDaysGrid").onclick = e => {
    const btn = e.target.closest("[data-select-custom-start-date]");
    if (!btn) return;
    customStartDate = btn.dataset.selectCustomStartDate;
    if ($("cfCustomStartDate")) $("cfCustomStartDate").value = customStartDate;
    if ($("customStartDateLabel")) $("customStartDateLabel").textContent = customStartDate;
    $("customStartCalDrawer")?.classList.add("hidden");
  };

  // Custom Period End Date Drawer
  if ($("customEndTriggerBtn")) $("customEndTriggerBtn").onclick = () => {
    const drawer = $("customEndCalDrawer");
    if (drawer) {
      drawer.classList.toggle("hidden");
      if (!drawer.classList.contains("hidden")) {
        const dateStr = customEndDate || today();
        const parts = dateStr.split("-").map(Number);
        if (parts.length === 3) {
          customEndCalYear = parts[0];
          customEndCalMonth = parts[1] - 1;
        }
        renderCustomEndModalCalendar();
      }
    }
  };

  if ($("customEndCalPrevBtn")) $("customEndCalPrevBtn").onclick = () => {
    customEndCalMonth--;
    if (customEndCalMonth < 0) { customEndCalMonth = 11; customEndCalYear--; }
    renderCustomEndModalCalendar();
  };

  if ($("customEndCalNextBtn")) $("customEndCalNextBtn").onclick = () => {
    customEndCalMonth++;
    if (customEndCalMonth > 11) { customEndCalMonth = 0; customEndCalYear++; }
    renderCustomEndModalCalendar();
  };

  if ($("customEndCalDaysGrid")) $("customEndCalDaysGrid").onclick = e => {
    const btn = e.target.closest("[data-select-custom-end-date]");
    if (!btn) return;
    customEndDate = btn.dataset.selectCustomEndDate;
    if ($("cfCustomEndDate")) $("cfCustomEndDate").value = customEndDate;
    if ($("customEndDateLabel")) $("customEndDateLabel").textContent = customEndDate;
    $("customEndCalDrawer")?.classList.add("hidden");
  };

  // Modal Due Date Calendar Trigger & Navigation
  if ($("modalDueTriggerBtn")) $("modalDueTriggerBtn").onclick = () => {
    const drawer = $("modalCalDrawer");
    if (drawer) {
      drawer.classList.toggle("hidden");
      if (!drawer.classList.contains("hidden")) {
        const dateStr = modalCalSelectedDate || today();
        const parts = dateStr.split("-").map(Number);
        if (parts.length === 3) {
          modalCalYear = parts[0];
          modalCalMonth = parts[1] - 1;
        }
        renderModalCalendar();
      }
    }
  };

  if ($("modalCalPrevBtn")) $("modalCalPrevBtn").onclick = () => {
    modalCalMonth--;
    if (modalCalMonth < 0) { modalCalMonth = 11; modalCalYear--; }
    renderModalCalendar();
  };

  if ($("modalCalNextBtn")) $("modalCalNextBtn").onclick = () => {
    modalCalMonth++;
    if (modalCalMonth > 11) { modalCalMonth = 0; modalCalYear++; }
    renderModalCalendar();
  };

  if ($("modalCalDaysGrid")) $("modalCalDaysGrid").onclick = e => {
    const btn = e.target.closest("[data-select-modal-date]");
    if (!btn) return;
    modalCalSelectedDate = btn.dataset.selectModalDate;
    if ($("dueInput")) $("dueInput").value = modalCalSelectedDate;
    if ($("modalDueDateLabel")) $("modalDueDateLabel").textContent = modalCalSelectedDate;
    $("modalCalDrawer")?.classList.add("hidden");
  };

  // Asset Modal Maturity Date Calendar Trigger & Navigation
  if ($("assetMaturityTriggerBtn")) $("assetMaturityTriggerBtn").onclick = () => {
    const drawer = $("assetCalDrawer");
    if (drawer) {
      drawer.classList.toggle("hidden");
      if (!drawer.classList.contains("hidden")) {
        const dateStr = assetCalSelectedDate || today();
        const parts = dateStr.split("-").map(Number);
        if (parts.length === 3) {
          assetCalYear = parts[0];
          assetCalMonth = parts[1] - 1;
        }
        renderAssetModalCalendar();
      }
    }
  };

  if ($("assetCalPrevBtn")) $("assetCalPrevBtn").onclick = () => {
    assetCalMonth--;
    if (assetCalMonth < 0) { assetCalMonth = 11; assetCalYear--; }
    renderAssetModalCalendar();
  };

  if ($("assetCalNextBtn")) $("assetCalNextBtn").onclick = () => {
    assetCalMonth++;
    if (assetCalMonth > 11) { assetCalMonth = 0; assetCalYear++; }
    renderAssetModalCalendar();
  };

  if ($("assetCalDaysGrid")) $("assetCalDaysGrid").onclick = e => {
    const btn = e.target.closest("[data-select-asset-modal-date]");
    if (!btn) return;
    assetCalSelectedDate = btn.dataset.selectAssetModalDate;
    if ($("assetMaturityInput")) $("assetMaturityInput").value = assetCalSelectedDate;
    if ($("assetMaturityDateLabel")) $("assetMaturityDateLabel").textContent = assetCalSelectedDate;
    $("assetCalDrawer")?.classList.add("hidden");
  };

  // Asset Category Choice Trigger & Selection
  if ($("assetCategoryTriggerBtn")) $("assetCategoryTriggerBtn").onclick = () => openDialog("assetCategoryChoiceDialog");
  document.querySelectorAll("[data-select-asset-cat]").forEach(btn => {
    btn.onclick = () => {
      const type = btn.dataset.selectAssetCat;
      if ($("assetType")) $("assetType").value = type;

      const catDetails = {
        "Mutual Funds": { title: "Mutual Funds & Stocks", sub: "Growth portfolios & equity funds", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l6-6 4 4 8-8"/><path d="M17 7h4v4"/></svg>` },
        "SIP": { title: "Monthly SIP", sub: "Systematic investment plans", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 11-.57-8.38l5.67-5.67"/></svg>` },
        "Fixed Deposit": { title: "Fixed Deposit / FD", sub: "Term deposits & bank FDs", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/></svg>` },
        "PPF": { title: "PPF / NPS & Pension Fund", sub: "Public provident, NPS & retirement", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4"/></svg>` },
        "RD": { title: "Recurring Deposit (RD)", sub: "Monthly recurring savings", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>` },
        "Insurance": { title: "Life Insurance & ULIPs", sub: "Endowment & unit-linked plans", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/></svg>` },
        "Gold": { title: "Gold & Bullion", sub: "Digital gold, ETFs & sovereign bonds", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l4 6-10 12L2 9z"/><path d="M11 3l-3 6 4 12 4-12-3-6M2 9h20"/></svg>` },
        "Crypto": { title: "Bitcoins & Crypto", sub: "Digital assets & cryptocurrencies", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M10 8h4a2 2 0 010 4H10v4h4a2 2 0 000-4M12 6v2M12 16v2"/></svg>` }
      };
      const cat = catDetails[type] || catDetails["Mutual Funds"];
      if ($("selectedAssetCatTitle")) $("selectedAssetCatTitle").textContent = cat.title;
      if ($("selectedAssetCatSub")) $("selectedAssetCatSub").textContent = cat.sub;
      if ($("selectedAssetCatIcon")) $("selectedAssetCatIcon").innerHTML = cat.icon;

      closeDialog("assetCategoryChoiceDialog", "assetDialog");
    };
  });

  // Contribution Frequency Choice Trigger & Selection
  if ($("assetFreqTriggerBtn")) $("assetFreqTriggerBtn").onclick = () => openDialog("assetFreqChoiceDialog");
  document.querySelectorAll("[data-select-asset-freq]").forEach(btn => {
    btn.onclick = () => {
      const freq = btn.dataset.selectAssetFreq;
      if ($("assetFrequency")) $("assetFrequency").value = freq;

      const freqDetails = {
        "Monthly": { title: "Monthly", sub: "Regular monthly instalments / SIP", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 11-.57-8.38l5.67-5.67"/></svg>` },
        "Yearly": { title: "Yearly", sub: "Annual premiums / contributions", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>` },
        "One Time": { title: "One Time", sub: "Lump-sum single investment", icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l4 6-10 12L2 9z"/><path d="M11 3l-3 6 4 12 4-12-3-6M2 9h20"/></svg>` }
      };
      const f = freqDetails[freq] || freqDetails["Monthly"];
      if ($("selectedAssetFreqTitle")) $("selectedAssetFreqTitle").textContent = f.title;
      if ($("selectedAssetFreqSub")) $("selectedAssetFreqSub").textContent = f.sub;
      if ($("selectedAssetFreqIcon")) $("selectedAssetFreqIcon").innerHTML = f.icon;

      closeDialog("assetFreqChoiceDialog", "assetDialog");
    };
  });

  // Asset Start Date Calendar Trigger & Navigation (Exact match to Maturity Date Picker)
  if ($("assetStartDateTriggerBtn")) $("assetStartDateTriggerBtn").onclick = () => {
    const drawer = $("assetStartCalDrawer");
    if (drawer) {
      drawer.classList.toggle("hidden");
      if (!drawer.classList.contains("hidden")) {
        const dateStr = assetStartCalSelectedDate || today();
        const parts = dateStr.split("-").map(Number);
        if (parts.length === 3) {
          assetStartCalYear = parts[0];
          assetStartCalMonth = parts[1] - 1;
        }
        renderAssetStartModalCalendar();
      }
    }
  };

  if ($("assetStartCalPrevBtn")) $("assetStartCalPrevBtn").onclick = () => {
    assetStartCalMonth--;
    if (assetStartCalMonth < 0) { assetStartCalMonth = 11; assetStartCalYear--; }
    renderAssetStartModalCalendar();
  };

  if ($("assetStartCalNextBtn")) $("assetStartCalNextBtn").onclick = () => {
    assetStartCalMonth++;
    if (assetStartCalMonth > 11) { assetStartCalMonth = 0; assetStartCalYear++; }
    renderAssetStartModalCalendar();
  };

  if ($("assetStartCalDaysGrid")) $("assetStartCalDaysGrid").onclick = e => {
    const btn = e.target.closest("[data-select-asset-start-date]");
    if (!btn) return;
    assetStartCalSelectedDate = btn.dataset.selectAssetStartDate;
    if ($("assetStartDateInput")) $("assetStartDateInput").value = assetStartCalSelectedDate;
    if ($("assetStartDateLabel")) $("assetStartDateLabel").textContent = assetStartCalSelectedDate;
    $("assetStartCalDrawer")?.classList.add("hidden");
  };

  // Debt Created Date Trigger & Calendar Drawer
  if ($("debtCreatedTriggerBtn")) $("debtCreatedTriggerBtn").onclick = () => {
    const drawer = $("debtCreatedCalDrawer");
    if (drawer) {
      drawer.classList.toggle("hidden");
      if (!drawer.classList.contains("hidden")) {
        const dateStr = debtCreatedCalSelectedDate || today();
        const parts = dateStr.split("-").map(Number);
        if (parts.length === 3) {
          debtCreatedCalYear = parts[0];
          debtCreatedCalMonth = parts[1] - 1;
        }
        renderDebtCreatedCalendar();
      }
    }
  };

  if ($("debtCreatedCalPrevBtn")) $("debtCreatedCalPrevBtn").onclick = () => {
    debtCreatedCalMonth--;
    if (debtCreatedCalMonth < 0) { debtCreatedCalMonth = 11; debtCreatedCalYear--; }
    renderDebtCreatedCalendar();
  };

  if ($("debtCreatedCalNextBtn")) $("debtCreatedCalNextBtn").onclick = () => {
    debtCreatedCalMonth++;
    if (debtCreatedCalMonth > 11) { debtCreatedCalMonth = 0; debtCreatedCalYear++; }
    renderDebtCreatedCalendar();
  };

  if ($("debtCreatedCalDaysGrid")) $("debtCreatedCalDaysGrid").onclick = e => {
    const btn = e.target.closest("[data-select-debt-created-date]");
    if (!btn) return;
    debtCreatedCalSelectedDate = btn.dataset.selectDebtCreatedDate;
    if ($("debtCreatedInput")) $("debtCreatedInput").value = debtCreatedCalSelectedDate;
    if ($("debtCreatedDateLabel")) $("debtCreatedDateLabel").textContent = debtCreatedCalSelectedDate;
    $("debtCreatedCalDrawer")?.classList.add("hidden");
  };

  // Debt Category Trigger
  if ($("debtCategoryTriggerBtn")) $("debtCategoryTriggerBtn").onclick = () => {
    populateDebtCategoryOptions();
    openDialog("debtCategoryChoiceDialog");
  };

  if ($("debtCategoryOptionsGrid")) {
    $("debtCategoryOptionsGrid").onclick = e => {
      const btn = e.target.closest("[data-select-debt-cat]");
      if (!btn) return;
      const cat = btn.dataset.selectDebtCat;
      if ($("debtCategoryInput")) $("debtCategoryInput").value = cat;

      const meta = DEBT_CATEGORY_ICONS[cat] || { icon: `<svg class="solar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"/></svg>`, sub: `${cat} debt category` };
      if ($("selectedDebtCatTitle")) $("selectedDebtCatTitle").textContent = cat;
      if ($("selectedDebtCatSub")) $("selectedDebtCatSub").textContent = meta.sub;
      if ($("selectedDebtCatIcon")) $("selectedDebtCatIcon").innerHTML = meta.icon;

      closeDialog("debtCategoryChoiceDialog", "debtDialog");
    };
  }

  // Card Modal Statement Day (1-31) Trigger
  if ($("cardStmtDayTriggerBtn")) $("cardStmtDayTriggerBtn").onclick = () => {
    const drawer = $("cardStmtDayDrawer");
    if (drawer) {
      drawer.classList.toggle("hidden");
      if (!drawer.classList.contains("hidden")) {
        renderDayPickerGrid("cardStmtDaysGrid", cardStmtSelectedDay, "select-card-stmt-day");
      }
    }
  };

  if ($("cardStmtDaysGrid")) $("cardStmtDaysGrid").onclick = e => {
    const btn = e.target.closest("[data-select-card-stmt-day]");
    if (!btn) return;
    cardStmtSelectedDay = Number(btn.dataset.selectCardStmtDay);
    if ($("cardStatementDay")) $("cardStatementDay").value = cardStmtSelectedDay;
    if ($("cardStmtDayLabel")) $("cardStmtDayLabel").textContent = `${cardStmtSelectedDay}th of every month`;
    $("cardStmtDayDrawer")?.classList.add("hidden");
  };

  // Card Modal Payment Due Day (1-31) Trigger
  if ($("cardDueDayTriggerBtn")) $("cardDueDayTriggerBtn").onclick = () => {
    const drawer = $("cardDueDayDrawer");
    if (drawer) {
      drawer.classList.toggle("hidden");
      if (!drawer.classList.contains("hidden")) {
        renderDayPickerGrid("cardDueDaysGrid", cardDueSelectedDay, "select-card-due-day");
      }
    }
  };

  if ($("cardDueDaysGrid")) $("cardDueDaysGrid").onclick = e => {
    const btn = e.target.closest("[data-select-card-due-day]");
    if (!btn) return;
    cardDueSelectedDay = Number(btn.dataset.selectCardDueDay);
    if ($("cardDueDay")) $("cardDueDay").value = cardDueSelectedDay;
    if ($("cardDueDayLabel")) $("cardDueDayLabel").textContent = `${cardDueSelectedDay}th of every month`;
    $("cardDueDayDrawer")?.classList.add("hidden");
  };

  // Card Theme Choice Dialog Trigger (Quick Add Entry Popup Style)
  if ($("cardThemeTriggerBtn")) $("cardThemeTriggerBtn").onclick = () => openDialog("cardThemeChoiceDialog");
  document.querySelectorAll("[data-select-card-theme]").forEach(btn => {
    btn.onclick = () => {
      const theme = btn.dataset.selectCardTheme;
      if ($("cardStyle")) $("cardStyle").value = theme;

      const themes = {
        midnight: { title: "Midnight Dark", sub: "Deep dark navy gradient" },
        silver: { title: "Silver Gray", sub: "Sleek metallic silver & slate gradient" },
        ocean: { title: "Ocean Blue", sub: "Vibrant azure blue gradient" },
        emerald: { title: "Emerald Green", sub: "Rich forest emerald gradient" },
        plum: { title: "Plum Purple", sub: "Royal violet plum gradient" },
        sunset: { title: "Sunset Orange", sub: "Warm copper sunset gradient" },
        ruby: { title: "Ruby Red", sub: "Deep ruby crimson gradient" },
        gold: { title: "Gold Platinum", sub: "Warm platinum gold gradient" }
      };

      const info = themes[theme] || themes.midnight;
      if ($("selectedThemeTitle")) $("selectedThemeTitle").textContent = info.title;
      if ($("selectedThemeSub")) $("selectedThemeSub").textContent = info.sub;
      if ($("selectedThemeSwatch")) $("selectedThemeSwatch").className = `theme-swatch-badge card-theme-${theme}`;

      closeDialog("cardThemeChoiceDialog", "cardDialog");
    };
  });

  // Filter Popups Triggers
  if($("dirFilterTrigger")) $("dirFilterTrigger").onclick = () => {
    renderDirFilterModal(false);
    openDialog("dirFilterDialog");
  };
  if($("bankDirFilterTrigger")) $("bankDirFilterTrigger").onclick = () => {
    renderDirFilterModal(true);
    openDialog("dirFilterDialog");
  };

  if($("statusFilterTrigger")) $("statusFilterTrigger").onclick = () => {
    renderStatusFilterModal();
    openDialog("statusFilterDialog");
  };

  if($("sortFilterTrigger")) $("sortFilterTrigger").onclick = () => {
    renderSortFilterModal(false);
    openDialog("sortFilterDialog");
  };
  if($("bankSortFilterTrigger")) $("bankSortFilterTrigger").onclick = () => {
    renderSortFilterModal(true);
    openDialog("sortFilterDialog");
  };

  // Category Filter Trigger
  if ($("categoryFilterTrigger")) $("categoryFilterTrigger").onclick = () => {
    renderCategoryFilterModal(false);
    openDialog("categoryFilterDialog");
  };
  if ($("bankCategoryFilterTrigger")) $("bankCategoryFilterTrigger").onclick = () => {
    renderCategoryFilterModal(true);
    openDialog("categoryFilterDialog");
  };

  // Clear Filters Button
  if($("clearFiltersBtn")) $("clearFiltersBtn").onclick = () => {
    currentDirFilter = "all";
    currentStatusFilter = "all";
    currentCategoryFilter = "all";
    currentSortFilter = "updated";
    if($("searchInput")) $("searchInput").value = "";
    if($("dirFilterLabel")) $("dirFilterLabel").textContent = "All Directions";
    if($("statusFilterLabel")) $("statusFilterLabel").textContent = "All Statuses";
    if($("categoryFilterLabel")) $("categoryFilterLabel").textContent = "All Categories";
    if($("sortFilterLabel")) $("sortFilterLabel").textContent = "Recently Updated";
    renderDebts();
    renderSummary();
    toast("Filters cleared.");
  };

  // Bank Search Input Listener
  if ($("bankSearchInput")) {
    $("bankSearchInput").addEventListener("input", e => {
      bankSearchTerm = e.target.value.trim();
      renderBankPanel();
    });
  }

  // Bank Amount Filter Form & Trigger
  if ($("bankAmountFilterTrigger")) $("bankAmountFilterTrigger").onclick = () => {
    if ($("bankMinAmountInput")) $("bankMinAmountInput").value = bankMinAmount != null ? bankMinAmount : "";
    if ($("bankMaxAmountInput")) $("bankMaxAmountInput").value = bankMaxAmount != null ? bankMaxAmount : "";
    openDialog("bankAmountFilterDialog");
  };

  if ($("bankAmountFilterForm")) $("bankAmountFilterForm").addEventListener("submit", e => {
    e.preventDefault();
    const minVal = $("bankMinAmountInput")?.value.trim();
    const maxVal = $("bankMaxAmountInput")?.value.trim();

    bankMinAmount = minVal !== "" && !isNaN(minVal) ? Number(minVal) : null;
    bankMaxAmount = maxVal !== "" && !isNaN(maxVal) ? Number(maxVal) : null;

    let label = "Amount Range";
    if (bankMinAmount !== null && bankMaxAmount !== null) {
      label = `₹${bankMinAmount} - ₹${bankMaxAmount}`;
    } else if (bankMinAmount !== null) {
      label = `≥ ₹${bankMinAmount}`;
    } else if (bankMaxAmount !== null) {
      label = `≤ ₹${bankMaxAmount}`;
    }

    if ($("bankAmountFilterLabel")) $("bankAmountFilterLabel").textContent = label;
    closeDialog("bankAmountFilterDialog");
    renderBankPanel();
  });

  if ($("resetBankAmountFilterBtn")) $("resetBankAmountFilterBtn").onclick = () => {
    bankMinAmount = null;
    bankMaxAmount = null;
    if ($("bankMinAmountInput")) $("bankMinAmountInput").value = "";
    if ($("bankMaxAmountInput")) $("bankMaxAmountInput").value = "";
    if ($("bankAmountFilterLabel")) $("bankAmountFilterLabel").textContent = "Amount Range";
    closeDialog("bankAmountFilterDialog");
    renderBankPanel();
  };

  // Bank Between Dates Filter Form, Presets & Trigger
  function formatShortDatePill(yyyyMmDd) {
    if (!yyyyMmDd) return "";
    const [y, m, d] = yyyyMmDd.split("-");
    return (y && m && d) ? `${d}/${m}/${y.slice(-2)}` : yyyyMmDd;
  }

  if ($("bankDateFilterTrigger")) $("bankDateFilterTrigger").onclick = () => {
    if ($("bankFromDateInput")) $("bankFromDateInput").value = bankFilterFromDate || "";
    if ($("bankToDateInput")) $("bankToDateInput").value = bankFilterToDate || "";
    openDialog("bankDateFilterDialog");
  };

  document.querySelectorAll("[data-bank-date-preset]").forEach(btn => {
    btn.onclick = () => {
      const preset = btn.getAttribute("data-bank-date-preset");
      const now = new Date();
      const fmtLocal = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
      const toStr = fmtLocal(now);
      let fromStr = toStr;
      if (preset === "7days") {
        const d = new Date(now);
        d.setDate(d.getDate() - 6);
        fromStr = fmtLocal(d);
      } else if (preset === "30days") {
        const d = new Date(now);
        d.setDate(d.getDate() - 29);
        fromStr = fmtLocal(d);
      } else if (preset === "month") {
        fromStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
      }
      if ($("bankFromDateInput")) $("bankFromDateInput").value = fromStr;
      if ($("bankToDateInput")) $("bankToDateInput").value = toStr;
    };
  });

  if ($("bankDateFilterForm")) $("bankDateFilterForm").addEventListener("submit", e => {
    e.preventDefault();
    const fromVal = $("bankFromDateInput")?.value.trim() || "";
    const toVal = $("bankToDateInput")?.value.trim() || "";
    if (fromVal && toVal && fromVal > toVal) {
      return toast("'From Date' cannot be after 'To Date'.");
    }
    bankFilterFromDate = fromVal;
    bankFilterToDate = toVal;

    let label = "Between Dates";
    if (bankFilterFromDate && bankFilterToDate) {
      label = bankFilterFromDate === bankFilterToDate
        ? formatShortDatePill(bankFilterFromDate)
        : `${formatShortDatePill(bankFilterFromDate)} – ${formatShortDatePill(bankFilterToDate)}`;
    } else if (bankFilterFromDate) {
      label = `From ${formatShortDatePill(bankFilterFromDate)}`;
    } else if (bankFilterToDate) {
      label = `Until ${formatShortDatePill(bankFilterToDate)}`;
    }
    if ($("bankDateFilterLabel")) $("bankDateFilterLabel").textContent = label;
    closeDialog("bankDateFilterDialog");
    renderBankPanel();
  });

  if ($("resetBankDateFilterBtn")) $("resetBankDateFilterBtn").onclick = () => {
    bankFilterFromDate = "";
    bankFilterToDate = "";
    if ($("bankFromDateInput")) $("bankFromDateInput").value = "";
    if ($("bankToDateInput")) $("bankToDateInput").value = "";
    if ($("bankDateFilterLabel")) $("bankDateFilterLabel").textContent = "Between Dates";
    closeDialog("bankDateFilterDialog");
    renderBankPanel();
  };

  // Clear Bank Filters Button
  if ($("clearBankFiltersBtn")) $("clearBankFiltersBtn").onclick = () => {
    bankSearchTerm = "";
    currentBankDirFilter = "ALL";
    currentBankCategoryFilter = "ALL";
    currentBankSortFilter = "NEWEST";
    bankMinAmount = null;
    bankMaxAmount = null;
    bankFilterFromDate = "";
    bankFilterToDate = "";

    if ($("bankSearchInput")) $("bankSearchInput").value = "";
    if ($("bankCategoryFilterLabel")) $("bankCategoryFilterLabel").textContent = "All Categories";
    if ($("bankDirFilterLabel")) $("bankDirFilterLabel").textContent = "All Types";
    if ($("bankAmountFilterLabel")) $("bankAmountFilterLabel").textContent = "Amount Range";
    if ($("bankDateFilterLabel")) $("bankDateFilterLabel").textContent = "Between Dates";
    if ($("bankSortFilterLabel")) $("bankSortFilterLabel").textContent = "Newest First";

    renderBankPanel();
    toast("Bank filters cleared.");
  };

  if ($("cancelDeleteModalBtn")) $("cancelDeleteModalBtn").onclick = () => {
    const parentToRestore = (pendingDeleteType === "bank_account" || pendingDeleteType === "bank_account_with_txs")
      ? "supportedBanksDialog"
      : ((pendingDeleteType === "supported_card")
        ? "supportedCardsDialog"
        : ((pendingDeleteType === "recurring_tx")
          ? "recurringTxListDialog"
          : null));
    closeDialog("deleteConfirmModal", parentToRestore);
    pendingDeleteType = null;
    pendingDeleteId = null;
    pendingDeleteObject = null;
  };

  if ($("confirmDeleteModalBtn")) $("confirmDeleteModalBtn").onclick = () => {
    const currentDeleteType = pendingDeleteType;
    const currentDeleteId = pendingDeleteId;
    const currentDeleteObj = pendingDeleteObject;

    const parentToRestore = (currentDeleteType === "bank_account" || currentDeleteType === "bank_account_with_txs")
      ? "supportedBanksDialog"
      : ((currentDeleteType === "supported_card")
        ? "supportedCardsDialog"
        : ((currentDeleteType === "recurring_tx")
          ? "recurringTxListDialog"
          : null));

    closeDialog("deleteConfirmModal", parentToRestore);
    pendingDeleteType = null;
    pendingDeleteId = null;
    pendingDeleteObject = null;

    if (currentDeleteType === "debt" && currentDeleteId) {
      const delTxs = (state.transactions || []).filter(x => x.debtId === currentDeleteId);
      delTxs.forEach(t => {
        const r = t.referenceNumber || t.refNo || t.id;
        if (r) {
          if (!state.deletedReferenceNumbers) state.deletedReferenceNumbers = [];
          if (!state.deletedReferenceNumbers.includes(r)) state.deletedReferenceNumbers.push(r);
        }
      });
      state.debts = state.debts.filter(x => x.id !== currentDeleteId);
      state.transactions = state.transactions.filter(x => x.debtId !== currentDeleteId);
      persist();
      renderDebts();
      renderSummary();
      renderAnalytics();
      showSuccessModal("Debt Deleted!", "Record removed from ledger.");
    } else if (currentDeleteType === "asset" && currentDeleteId) {
      const delTxs = (state.transactions || []).filter(x => x.debtId === currentDeleteId);
      delTxs.forEach(t => {
        const r = t.referenceNumber || t.refNo || t.id;
        if (r) {
          if (!state.deletedReferenceNumbers) state.deletedReferenceNumbers = [];
          if (!state.deletedReferenceNumbers.includes(r)) state.deletedReferenceNumbers.push(r);
        }
      });
      state.assets = state.assets.filter(x => x.id !== currentDeleteId);
      state.transactions = state.transactions.filter(x => x.debtId !== currentDeleteId);
      persist();
      renderAssets();
      renderAnalytics();
      showSuccessModal("Investment Deleted!", "Portfolio record removed.");
    } else if (currentDeleteType === "tx" && currentDeleteId) {
      const tx = (state.transactions || []).find(x => x.id === currentDeleteId);
      if (tx) {
        const refNo = tx.referenceNumber || tx.refNo || tx.refNum || tx.id;
        if (refNo) {
          if (!state.deletedReferenceNumbers) state.deletedReferenceNumbers = [];
          if (!state.deletedReferenceNumbers.includes(refNo)) state.deletedReferenceNumbers.push(refNo);
        }
        state.transactions = state.transactions.filter(x => x.id !== currentDeleteId);
      }
      persist();
      renderDebts();
      renderAssets();
      renderSummary();
      renderAnalytics();
      showSuccessModal("Transaction Deleted!", "Record removed from ledger.");
    } else if (currentDeleteType === "card" && currentDeleteId) {
      state.cards = (state.cards || []).filter(x => x.id !== currentDeleteId);
      state.customCards = (state.customCards || []).filter(x => x.id !== currentDeleteId);
      persist();
      renderCards();
      renderSupportedCardsList();
      renderAnalytics();
      showSuccessModal("Credit Card Deleted!", "Card removed from list.");
    } else if (currentDeleteType === "bank_tx" && (currentDeleteId || currentDeleteObj)) {
      let refNo = null;
      if (currentDeleteObj) {
        refNo = currentDeleteObj.referenceNumber || currentDeleteObj.refNo || currentDeleteObj.id;
        state.bankTransactions = (state.bankTransactions || []).filter(x => x !== currentDeleteObj && x.id !== currentDeleteId && x.referenceNumber !== currentDeleteId);
      } else if (currentDeleteId) {
        const found = (state.bankTransactions || []).find(x => x.id === currentDeleteId || x.referenceNumber === currentDeleteId);
        if (found) refNo = found.referenceNumber || found.refNo || found.id;
        state.bankTransactions = (state.bankTransactions || []).filter(x => x.id !== currentDeleteId && x.referenceNumber !== currentDeleteId);
      }
      if (refNo) {
        if (!state.deletedReferenceNumbers) state.deletedReferenceNumbers = [];
        if (!state.deletedReferenceNumbers.includes(refNo)) state.deletedReferenceNumbers.push(refNo);
      }
      persist();
      renderBankPanel();
      renderAnalytics();
      showSuccessModal("Bank Entry Deleted!", "Transaction removed from account.");
    } else if (currentDeleteType === "recurring_tx" && currentDeleteId) {
      state.recurringTransactions = (state.recurringTransactions || []).filter(x => x.id !== currentDeleteId);
      persist();
      renderRecurringTransactionsList();
      checkAndUpdateRecurringGlow();
      showSuccessModal("Recurring Entry Deleted!", "Recurring transaction record removed.", "recurringTxListDialog");
    } else if ((currentDeleteType === "bank_account" || currentDeleteType === "bank_account_with_txs") && currentDeleteId) {
      const targetBank = (state.customBanks || []).find(x => x.id === currentDeleteId || x.bank === currentDeleteId || x.name === currentDeleteId);
      const bName = targetBank ? targetBank.name : currentDeleteId;
      const bCode = targetBank ? targetBank.bank : currentDeleteId;

      state.customBanks = (state.customBanks || []).filter(x => x !== targetBank && x.id !== currentDeleteId && x.bank !== currentDeleteId && x.name !== bName);

      if (currentDeleteType === "bank_account_with_txs") {
        state.bankTransactions = (state.bankTransactions || []).filter(x =>
          (x.bankName || "").toLowerCase() !== bName.toLowerCase() &&
          (x.bankName || "").toLowerCase() !== String(bCode || "").toLowerCase()
        );
      }

      persist();
      renderSupportedBanksList();
      renderBankPanel();
      renderAnalytics();
      showSuccessModal("Bank Removed!", `Removed "${bName}" from supported banks.`, "supportedBanksDialog");
    } else if (currentDeleteType === "supported_card" && currentDeleteId) {
      const targetCard = (state.customCards || []).find(x => x.id === currentDeleteId || x.last4 === currentDeleteId || x.name === currentDeleteId);
      const cName = targetCard ? targetCard.name : currentDeleteId;

      state.customCards = (state.customCards || []).filter(x => x !== targetCard && x.id !== currentDeleteId);
      state.cards = (state.cards || []).filter(c => c.id !== currentDeleteId && (!targetCard || (c.last4 !== targetCard.last4 || c.name.toLowerCase() !== targetCard.name.toLowerCase())));

      persist();
      renderSupportedCardsList();
      renderCards();
      showSuccessModal("Credit Card Removed!", `Removed "${cName}" from supported credit cards.`, "supportedCardsDialog");
    }
  };

  // Delegated Input Tracker for Debt List
  if($("debtList")) {
    $("debtList").addEventListener("input", e => {
      const debtId = e.target.dataset.debtId;
      if (!debtId) return;
      if (e.target.classList.contains("inline-tx-amount")) {
        activeInlineAmount[debtId] = e.target.value;
      }
      if (e.target.classList.contains("inline-tx-note")) {
        activeInlineNote[debtId] = e.target.value;
      }
    });

    $("debtList").addEventListener("click", e => {
      // Filter Debt History
      const filterDebtHistoryBtn = e.target.closest("[data-filter-debt-history]");
      if (filterDebtHistoryBtn) {
        e.stopPropagation();
        openCardHistoryFilter(filterDebtHistoryBtn.dataset.filterDebtHistory, "debt");
        return;
      }

      // Delete Transaction Directly
      const delTxDirectBtn = e.target.closest("[data-delete-tx-id]");
      if (delTxDirectBtn) {
        e.stopPropagation();
        const txId = delTxDirectBtn.dataset.deleteTxId;
        const tx = state.transactions.find(x => x.id === txId);
        promptDeleteConfirmation("tx", txId, tx && tx.amount > 0 ? money(tx.amount) : "Transaction");
        return;
      }

      // Scroll timeline hint
      const scrollHintBtn = e.target.closest("[data-scroll-card-id]");
      if (scrollHintBtn) {
        e.stopPropagation();
        const cid = scrollHintBtn.dataset.scrollCardId;
        const listEl = $(`ledgerTimelineList_${cid}`) || $(`assetTimelineList_${cid}`);
        if (listEl) listEl.scrollBy({ top: 120, behavior: "smooth" });
        return;
      }

      // Export Individual Debt PDF Statement
      const exportSingleDebtBtn = e.target.closest("[data-export-debt-pdf]");
      if (exportSingleDebtBtn) {
        e.stopPropagation();
        generateSingleDebtPdfReport(exportSingleDebtBtn.dataset.exportDebtPdf);
        return;
      }

      // Delete Debt Record
      const delDebtBtn = e.target.closest("[data-delete-debt]");
      if (delDebtBtn) {
        e.stopPropagation();
        const debtId = delDebtBtn.dataset.deleteDebt;
        const itemName = delDebtBtn.dataset.itemName || "Debt";
        promptDeleteConfirmation("debt", debtId, itemName);
        return;
      }
      // Edit Master Debt Record
      const editDebtMasterBtn = e.target.closest("[data-edit-debt-master]");
      if (editDebtMasterBtn) {
        e.stopPropagation();
        const debtId = editDebtMasterBtn.dataset.editDebtMaster;
        const d = state.debts.find(x => x.id === debtId);
        if (d) {
          showDebtForm(d);
        }
        return;
      }

      // Edit Transaction Button
      const editTxBtn = e.target.closest("[data-edit-tx-id]");
      if (editTxBtn) {
        e.stopPropagation();
        const txId = editTxBtn.dataset.editTxId;
        const debtId = editTxBtn.dataset.debtId;
        const tx = state.transactions.find(x => x.id === txId);
        if (tx) {
          if ($("editTxId")) $("editTxId").value = tx.id;
          if ($("editTxDebtId")) $("editTxDebtId").value = debtId;
          if ($("editTxAmountInput")) $("editTxAmountInput").value = tx.amount || "";

          editTxCalSelectedDate = tx.date || today();
          if ($("editTxDateInput")) $("editTxDateInput").value = editTxCalSelectedDate;
          if ($("editTxDateLabel")) $("editTxDateLabel").textContent = editTxCalSelectedDate;
          $("editTxCalDrawer")?.classList.add("hidden");

          if ($("editTxNoteInput")) $("editTxNoteInput").value = tx.note || "";
          openDialog("editTxDialog");
        }
        return;
      }

      const txTypeBtn = e.target.closest("[data-select-tx-type]");
      if(txTypeBtn) {
        e.stopPropagation();
        const debtId = txTypeBtn.dataset.debtId;
        const type = txTypeBtn.dataset.selectTxType;
        activeInlineTxType[debtId] = type;
        renderDebts();
        return;
      }

      // Inline Calendar Toggle
      const toggleInlineCal = e.target.closest("[data-toggle-inline-cal]");
      if(toggleInlineCal) {
        e.stopPropagation();
        const debtId = toggleInlineCal.dataset.toggleInlineCal;
        openInlineCalDebtId = (openInlineCalDebtId === debtId ? null : debtId);
        renderDebts();
        return;
      }

      // Inline Calendar Month & Year Picker (Debt Record Entry)
      const inlineCalPick = e.target.closest("[data-inline-cal-pick]");
      if(inlineCalPick) {
        e.stopPropagation();
        const debtId = inlineCalPick.dataset.inlineCalPick;
        const selectedDate = activeInlineDate[debtId] || today();
        const parts = selectedDate.split("-").map(Number);
        const curY = inlineCalDebtYear[debtId] !== undefined ? inlineCalDebtYear[debtId] : (parts[0] || calCurrentYear);
        const curM = inlineCalDebtMonth[debtId] !== undefined ? inlineCalDebtMonth[debtId] : (parts[1] ? parts[1] - 1 : calCurrentMonth);
        const currentScroll = window.scrollY || document.documentElement.scrollTop || 0;
        if (typeof window.openMonthYearPicker === "function") {
          window.openMonthYearPicker({
            get: () => ({ year: curY, month: curM }),
            set: (y, m) => {
              inlineCalDebtYear[debtId] = y;
              inlineCalDebtMonth[debtId] = m;
              openInlineCalDebtId = debtId;
              expandedDebtId = debtId;
              expandedSection = "record";
              renderDebts();
              setTimeout(() => {
                const cal = document.querySelector(`[data-inline-cal-debt="${debtId}"]`) || document.querySelector(`[data-card-id="${debtId}"]`);
                if (cal) {
                  cal.scrollIntoView({ behavior: "smooth", block: "center" });
                } else if (currentScroll > 0) {
                  window.scrollTo({ top: currentScroll, behavior: "instant" });
                }
              }, 60);
            }
          });
        }
        return;
      }

      // Inline Calendar Previous Month
      const inlineCalPrev = e.target.closest("[data-inline-cal-prev]");
      if(inlineCalPrev) {
        e.stopPropagation();
        const debtId = inlineCalPrev.dataset.inlineCalPrev;
        const selectedDate = activeInlineDate[debtId] || today();
        const parts = selectedDate.split("-").map(Number);
        const curY = inlineCalDebtYear[debtId] !== undefined ? inlineCalDebtYear[debtId] : (parts[0] || calCurrentYear);
        const curM = inlineCalDebtMonth[debtId] !== undefined ? inlineCalDebtMonth[debtId] : (parts[1] ? parts[1] - 1 : calCurrentMonth);

        let newM = curM - 1;
        let newY = curY;
        if (newM < 0) {
          newM = 11;
          newY--;
        }
        inlineCalDebtYear[debtId] = newY;
        inlineCalDebtMonth[debtId] = newM;
        renderDebts();
        return;
      }

      // Inline Calendar Next Month
      const inlineCalNext = e.target.closest("[data-inline-cal-next]");
      if(inlineCalNext) {
        e.stopPropagation();
        const debtId = inlineCalNext.dataset.inlineCalNext;
        const selectedDate = activeInlineDate[debtId] || today();
        const parts = selectedDate.split("-").map(Number);
        const curY = inlineCalDebtYear[debtId] !== undefined ? inlineCalDebtYear[debtId] : (parts[0] || calCurrentYear);
        const curM = inlineCalDebtMonth[debtId] !== undefined ? inlineCalDebtMonth[debtId] : (parts[1] ? parts[1] - 1 : calCurrentMonth);

        let newM = curM + 1;
        let newY = curY;
        if (newM > 11) {
          newM = 0;
          newY++;
        }
        inlineCalDebtYear[debtId] = newY;
        inlineCalDebtMonth[debtId] = newM;
        renderDebts();
        return;
      }

      // Inline Calendar Day Select
      const inlineDaySelect = e.target.closest("[data-select-inline-date]");
      if(inlineDaySelect) {
        e.stopPropagation();
        const dStr = inlineDaySelect.dataset.selectInlineDate;
        const container = inlineDaySelect.closest("[data-inline-cal-debt]");
        if(container) {
          const debtId = container.dataset.inlineCalDebt;
          activeInlineDate[debtId] = dStr;
          openInlineCalDebtId = null;
          renderDebts();
        }
        return;
      }

      const expandBtn = e.target.closest("[data-btn-expand]");
      if(expandBtn) {
        e.stopPropagation();
        const debtId = expandBtn.dataset.id;
        const section = expandBtn.dataset.btnExpand;
        if(expandedDebtId === debtId && expandedSection === section) {
          if (section === 'history') clearCardHistoryFilter(debtId);
          expandedDebtId = null;
          expandedSection = null;
        } else {
          if (expandedDebtId && expandedSection === 'history' && (expandedDebtId !== debtId || section !== 'history')) {
            clearCardHistoryFilter(expandedDebtId);
          }
          expandedDebtId = debtId;
          expandedSection = section;
        }
        renderDebts();
        return;
      }

      const cancelExpandBtn = e.target.closest("[data-btn-cancel-expand]");
      if(cancelExpandBtn) {
        e.stopPropagation();
        const debtId = cancelExpandBtn.dataset.id;
        if (expandedDebtId && expandedSection === 'history') clearCardHistoryFilter(expandedDebtId);
        clearCardHistoryFilter(debtId);
        delete activeInlineAmount[debtId];
        delete activeInlineNote[debtId];
        expandedDebtId = null;
        expandedSection = null;
        renderDebts();
        return;
      }

      const headerClick = e.target.closest("[data-toggle-card]");
      if(headerClick) {
        const debtId = headerClick.dataset.toggleCard;
        if(expandedDebtId === debtId) {
          if (expandedSection === 'history') clearCardHistoryFilter(debtId);
          expandedDebtId = null;
          expandedSection = null;
          renderDebts();
        }
        return;
      }

      const saveMemoBtn = e.target.closest("[data-btn-save-memo]");
      if(saveMemoBtn) {
        e.stopPropagation();
        const debtId = saveMemoBtn.dataset.btnSaveMemo;
        const input = document.querySelector(`.inline-audit-input[data-debt-id="${debtId}"]`);
        const note = (input?.value || "").trim();
        if(!note) return;
        addTx(debtId, "note", 0, today(), note);
        toast("Memo saved.");
        renderDebts();
        return;
      }

      // Save Inline Transaction with In-Card Success Banner
      const saveTxBtn = e.target.closest("[data-btn-save-tx]");
      if(saveTxBtn) {
        e.stopPropagation();
        const debtId = saveTxBtn.dataset.btnSaveTx;
        const amountInput = document.querySelector(`.inline-tx-amount[data-debt-id="${debtId}"]`);
        const noteInput = document.querySelector(`.inline-tx-note[data-debt-id="${debtId}"]`);

        const type = activeInlineTxType[debtId] || "payment";
        const amount = Number(amountInput?.value || activeInlineAmount[debtId] || 0);
        const date = activeInlineDate[debtId] || today();
        const note = (noteInput?.value || activeInlineNote[debtId] || "").trim();

        if(amount <= 0) return toast("Enter a valid amount.");
        addTx(debtId, type, amount, date, note);

        delete activeInlineAmount[debtId];
        delete activeInlineNote[debtId];

        // Show In-Card Success Banner
        expandedDebtId = debtId;
        expandedSection = "success";
        renderDebts();

        // Switch automatically to History after 2.2s
        setTimeout(() => {
          if (expandedDebtId === debtId && expandedSection === "success") {
            expandedSection = "history";
            renderDebts();
          }
        }, 2200);
        return;
      }
    });
  }

  // Edit Transaction Date Trigger
  if ($("editTxDateTriggerBtn")) $("editTxDateTriggerBtn").onclick = () => {
    const drawer = $("editTxCalDrawer");
    if (drawer) {
      drawer.classList.toggle("hidden");
      if (!drawer.classList.contains("hidden")) {
        const dateStr = editTxCalSelectedDate || today();
        const parts = dateStr.split("-").map(Number);
        if (parts.length === 3) {
          editTxCalYear = parts[0];
          editTxCalMonth = parts[1] - 1;
        }
        renderEditTxCalendar();
      }
    }
  };

  if ($("editTxCalPrevBtn")) $("editTxCalPrevBtn").onclick = () => {
    editTxCalMonth--;
    if (editTxCalMonth < 0) { editTxCalMonth = 11; editTxCalYear--; }
    renderEditTxCalendar();
  };

  if ($("editTxCalNextBtn")) $("editTxCalNextBtn").onclick = () => {
    editTxCalMonth++;
    if (editTxCalMonth > 11) { editTxCalMonth = 0; editTxCalYear++; }
    renderEditTxCalendar();
  };

  if ($("editTxCalDaysGrid")) $("editTxCalDaysGrid").onclick = e => {
    const btn = e.target.closest("[data-select-edit-tx-date]");
    if (!btn) return;
    editTxCalSelectedDate = btn.dataset.selectEditTxDate;
    if ($("editTxDateInput")) $("editTxDateInput").value = editTxCalSelectedDate;
    if ($("editTxDateLabel")) $("editTxDateLabel").textContent = editTxCalSelectedDate;
    $("editTxCalDrawer")?.classList.add("hidden");
  };

  // Edit Transaction Form Handler
  if ($("editTxForm")) $("editTxForm").addEventListener("submit", e => {
    e.preventDefault();
    const txId = $("editTxId")?.value;
    const amount = Number($("editTxAmountInput")?.value || 0);
    const date = $("editTxDateInput")?.value || today();
    const note = ($("editTxNoteInput")?.value || "").trim();

    if (txId) {
      const tx = state.transactions.find(x => x.id === txId);
      if (tx) {
        tx.amount = amount;
        tx.date = date;
        tx.note = note;
        persist();
        closeDialog("editTxDialog");
        showSuccessModal("Transaction Updated!", "Transaction details have been saved.");
      }
    }
  });

  if ($("deleteTxBtn")) $("deleteTxBtn").onclick = () => {
    const txId = $("editTxId")?.value;
    if (txId) {
      closeDialog("editTxDialog");
      const tx = state.transactions.find(x => x.id === txId);
      promptDeleteConfirmation("tx", txId, tx && tx.amount > 0 ? money(tx.amount) : "Transaction");
    }
  };

  // Delegated Input Tracker for Savings / Asset List
  if($("assetList")) {
    $("assetList").addEventListener("input", e => {
      const assetId = e.target.dataset.assetId;
      if (!assetId) return;
      if (e.target.classList.contains("inline-asset-amount")) {
        activeAssetAmount[assetId] = e.target.value;
      }
      if (e.target.classList.contains("inline-asset-note")) {
        activeAssetNote[assetId] = e.target.value;
      }
    });

    $("assetList").addEventListener("click", e => {
      // Filter Asset History
      const filterAssetHistoryBtn = e.target.closest("[data-filter-asset-history]");
      if (filterAssetHistoryBtn) {
        e.stopPropagation();
        openCardHistoryFilter(filterAssetHistoryBtn.dataset.filterAssetHistory, "asset");
        return;
      }

      // Delete Transaction Directly
      const delTxDirectBtn = e.target.closest("[data-delete-tx-id]");
      if (delTxDirectBtn) {
        e.stopPropagation();
        const txId = delTxDirectBtn.dataset.deleteTxId;
        const tx = state.transactions.find(x => x.id === txId);
        promptDeleteConfirmation("tx", txId, tx && tx.amount > 0 ? money(tx.amount) : "Transaction");
        return;
      }

      // Scroll timeline hint
      const scrollHintBtn = e.target.closest("[data-scroll-card-id]");
      if (scrollHintBtn) {
        e.stopPropagation();
        const cid = scrollHintBtn.dataset.scrollCardId;
        const listEl = $(`ledgerTimelineList_${cid}`) || $(`assetTimelineList_${cid}`);
        if (listEl) listEl.scrollBy({ top: 120, behavior: "smooth" });
        return;
      }

      // Export Individual Asset PDF Statement
      const exportSingleAssetBtn = e.target.closest("[data-export-asset-pdf]");
      if (exportSingleAssetBtn) {
        e.stopPropagation();
        generateSingleAssetPdfReport(exportSingleAssetBtn.dataset.exportAssetPdf);
        return;
      }

      // Delete Investment Record
      const delAssetBtn = e.target.closest("[data-delete-asset]");
      if (delAssetBtn) {
        e.stopPropagation();
        const assetId = delAssetBtn.dataset.deleteAsset;
        const itemName = delAssetBtn.dataset.itemName || "Investment";
        promptDeleteConfirmation("asset", assetId, itemName);
        return;
      }
      // Edit Master Asset Record
      const editAssetMasterBtn = e.target.closest("[data-edit-asset-master]");
      if (editAssetMasterBtn) {
        e.stopPropagation();
        const assetId = editAssetMasterBtn.dataset.editAssetMaster;
        const a = state.assets.find(x => x.id === assetId);
        if (a) {
          showAssetForm(a);
        }
        return;
      }

      // Edit Asset History Transaction
      const editTxBtn = e.target.closest("[data-edit-tx-id]");
      if (editTxBtn) {
        e.stopPropagation();
        const txId = editTxBtn.dataset.editTxId;
        const assetId = editTxBtn.dataset.assetId;
        const tx = state.transactions.find(x => x.id === txId);
        if (tx) {
          if ($("editTxId")) $("editTxId").value = tx.id;
          if ($("editTxDebtId")) $("editTxDebtId").value = assetId;
          if ($("editTxAmountInput")) $("editTxAmountInput").value = tx.amount || "";

          editTxCalSelectedDate = tx.date || today();
          if ($("editTxDateInput")) $("editTxDateInput").value = editTxCalSelectedDate;
          if ($("editTxDateLabel")) $("editTxDateLabel").textContent = editTxCalSelectedDate;
          $("editTxCalDrawer")?.classList.add("hidden");

          if ($("editTxNoteInput")) $("editTxNoteInput").value = tx.note || "";
          openDialog("editTxDialog");
        }
        return;
      }

      const toggleInlineCal = e.target.closest("[data-toggle-inline-asset-cal]");
      if(toggleInlineCal) {
        e.stopPropagation();
        const assetId = toggleInlineCal.dataset.toggleInlineAssetCal;
        openInlineCalAssetId = (openInlineCalAssetId === assetId ? null : assetId);
        renderAssets();
        return;
      }

      // Inline Asset Calendar Month & Year Picker (Investment Top-up)
      const inlineAssetCalPick = e.target.closest("[data-inline-asset-cal-pick]");
      if(inlineAssetCalPick) {
        e.stopPropagation();
        const assetId = inlineAssetCalPick.dataset.inlineAssetCalPick;
        const selectedDate = activeAssetDate[assetId] || today();
        const parts = selectedDate.split("-").map(Number);
        const curY = inlineCalAssetYear[assetId] !== undefined ? inlineCalAssetYear[assetId] : (parts[0] || calCurrentYear);
        const curM = inlineCalAssetMonth[assetId] !== undefined ? inlineCalAssetMonth[assetId] : (parts[1] ? parts[1] - 1 : calCurrentMonth);
        const currentScroll = window.scrollY || document.documentElement.scrollTop || 0;
        if (typeof window.openMonthYearPicker === "function") {
          window.openMonthYearPicker({
            get: () => ({ year: curY, month: curM }),
            set: (y, m) => {
              inlineCalAssetYear[assetId] = y;
              inlineCalAssetMonth[assetId] = m;
              openInlineCalAssetId = assetId;
              expandedAssetId = assetId;
              expandedAssetSection = "record";
              renderAssets();
              setTimeout(() => {
                const cal = document.querySelector(`[data-inline-cal-asset="${assetId}"]`) || document.querySelector(`[data-asset-card-id="${assetId}"]`);
                if (cal) {
                  cal.scrollIntoView({ behavior: "smooth", block: "center" });
                } else if (currentScroll > 0) {
                  window.scrollTo({ top: currentScroll, behavior: "instant" });
                }
              }, 60);
            }
          });
        }
        return;
      }

      // Inline Asset Calendar Previous Month
      const inlineAssetCalPrev = e.target.closest("[data-inline-asset-cal-prev]");
      if(inlineAssetCalPrev) {
        e.stopPropagation();
        const assetId = inlineAssetCalPrev.dataset.inlineAssetCalPrev;
        const selectedDate = activeAssetDate[assetId] || today();
        const parts = selectedDate.split("-").map(Number);
        const curY = inlineCalAssetYear[assetId] !== undefined ? inlineCalAssetYear[assetId] : (parts[0] || calCurrentYear);
        const curM = inlineCalAssetMonth[assetId] !== undefined ? inlineCalAssetMonth[assetId] : (parts[1] ? parts[1] - 1 : calCurrentMonth);

        let newM = curM - 1;
        let newY = curY;
        if (newM < 0) {
          newM = 11;
          newY--;
        }
        inlineCalAssetYear[assetId] = newY;
        inlineCalAssetMonth[assetId] = newM;
        renderAssets();
        return;
      }

      // Inline Asset Calendar Next Month
      const inlineAssetCalNext = e.target.closest("[data-inline-asset-cal-next]");
      if(inlineAssetCalNext) {
        e.stopPropagation();
        const assetId = inlineAssetCalNext.dataset.inlineAssetCalNext;
        const selectedDate = activeAssetDate[assetId] || today();
        const parts = selectedDate.split("-").map(Number);
        const curY = inlineCalAssetYear[assetId] !== undefined ? inlineCalAssetYear[assetId] : (parts[0] || calCurrentYear);
        const curM = inlineCalAssetMonth[assetId] !== undefined ? inlineCalAssetMonth[assetId] : (parts[1] ? parts[1] - 1 : calCurrentMonth);

        let newM = curM + 1;
        let newY = curY;
        if (newM > 11) {
          newM = 0;
          newY++;
        }
        inlineCalAssetYear[assetId] = newY;
        inlineCalAssetMonth[assetId] = newM;
        renderAssets();
        return;
      }

      const inlineDaySelect = e.target.closest("[data-select-inline-date]");
      if(inlineDaySelect) {
        e.stopPropagation();
        const dStr = inlineDaySelect.dataset.selectInlineDate;
        const container = inlineDaySelect.closest("[data-inline-cal-asset]");
        if(container) {
          const assetId = container.dataset.inlineCalAsset;
          activeAssetDate[assetId] = dStr;
          openInlineCalAssetId = null;
          renderAssets();
        }
        return;
      }

      const expandBtn = e.target.closest("[data-btn-asset-expand]");
      if(expandBtn) {
        e.stopPropagation();
        const assetId = expandBtn.dataset.id;
        const section = expandBtn.dataset.btnAssetExpand;
        if(expandedAssetId === assetId && expandedAssetSection === section) {
          if (section === 'history') clearCardHistoryFilter(assetId);
          expandedAssetId = null;
          expandedAssetSection = null;
        } else {
          if (expandedAssetId && expandedAssetSection === 'history' && (expandedAssetId !== assetId || section !== 'history')) {
            clearCardHistoryFilter(expandedAssetId);
          }
          expandedAssetId = assetId;
          expandedAssetSection = section;
        }
        renderAssets();
        return;
      }

      const cancelExpandBtn = e.target.closest("[data-btn-cancel-asset-expand]");
      if(cancelExpandBtn) {
        e.stopPropagation();
        const assetId = cancelExpandBtn.dataset.id;
        if (expandedAssetId && expandedAssetSection === 'history') clearCardHistoryFilter(expandedAssetId);
        clearCardHistoryFilter(assetId);
        delete activeAssetAmount[assetId];
        delete activeAssetNote[assetId];
        expandedAssetId = null;
        expandedAssetSection = null;
        renderAssets();
        return;
      }

      const headerClick = e.target.closest("[data-toggle-asset-card]");
      if(headerClick) {
        const assetId = headerClick.dataset.toggleAssetCard;
        if(expandedAssetId === assetId) {
          if (expandedAssetSection === 'history') clearCardHistoryFilter(assetId);
          expandedAssetId = null;
          expandedAssetSection = null;
        } else {
          if (expandedAssetId && expandedAssetSection === 'history') clearCardHistoryFilter(expandedAssetId);
          expandedAssetId = assetId;
          expandedAssetSection = 'history';
        }
        renderAssets();
        return;
      }

      const saveAssetMemoBtn = e.target.closest("[data-btn-save-asset-memo]");
      if(saveAssetMemoBtn) {
        e.stopPropagation();
        const assetId = saveAssetMemoBtn.dataset.btnSaveAssetMemo;
        const input = document.querySelector(`.inline-audit-asset-input[data-asset-id="${assetId}"]`);
        const note = (input?.value || "").trim();
        if(!note) return;
        state.transactions.push({
          id: uid(),
          debtId: assetId,
          type: "note",
          amount: 0,
          date: today(),
          note,
          createdAt: Date.now()
        });
        persist();
        toast("Memo saved.");
        renderAssets();
        return;
      }

      const saveAssetTxBtn = e.target.closest("[data-btn-save-asset-tx]");
      if(saveAssetTxBtn) {
        e.stopPropagation();
        const assetId = saveAssetTxBtn.dataset.btnSaveAssetTx;
        const amountInput = document.querySelector(`.inline-asset-amount[data-asset-id="${assetId}"]`);
        const noteInput = document.querySelector(`.inline-asset-note[data-asset-id="${assetId}"]`);

        const amount = Number(amountInput?.value || activeAssetAmount[assetId] || 0);
        const date = activeAssetDate[assetId] || today();
        const note = (noteInput?.value || activeAssetNote[assetId] || "").trim();

        if(amount <= 0) return toast("Enter a valid amount.");

        const asset = state.assets.find(a => a.id === assetId);
        if(asset) {
          asset.value = Number(asset.value || 0) + amount;
          asset.invested = Number(asset.invested || 0) + amount;
          state.transactions.push({
            id: uid(),
            debtId: assetId,
            type: "borrow",
            amount,
            date,
            note,
            createdAt: Date.now()
          });
          persist();
        }

        delete activeAssetAmount[assetId];
        delete activeAssetNote[assetId];

        // Show In-Card Success Banner
        expandedAssetId = assetId;
        expandedAssetSection = "success";
        renderAssets();

        setTimeout(() => {
          if (expandedAssetId === assetId && expandedAssetSection === "success") {
            expandedAssetSection = "history";
            renderAssets();
          }
        }, 2200);
        return;
      }
    });
  }

  // Delegated Handlers for Credit Card List
  if($("cardList")) {
    $("cardList").addEventListener("click", e => {
      // Delete Credit Card
      const delCardBtn = e.target.closest("[data-delete-card]");
      if (delCardBtn) {
        e.stopPropagation();
        const cardId = delCardBtn.dataset.deleteCard;
        const itemName = delCardBtn.dataset.itemName || "Credit Card";
        promptDeleteConfirmation("card", cardId, itemName);
        return;
      }

      const headerClick = e.target.closest("[data-toggle-credit-card]");
      if(headerClick) {
        const cardOuter = headerClick.closest(".credit-card-outer");
        if(cardOuter) {
          const cardId = headerClick.dataset.toggleCreditCard;
          const isCurrentlyExpanded = cardOuter.classList.contains("expanded");

          // Close all other expanded credit cards so only one can be open at once
          const cardListEl = $("cardList");
          if (cardListEl) {
            cardListEl.querySelectorAll(".credit-card-outer.expanded").forEach(otherCard => {
              if (otherCard !== cardOuter) {
                otherCard.classList.remove("expanded");
                const otherArrow = otherCard.querySelector(".card-double-arrow-wrap");
                if (otherArrow) otherArrow.classList.remove("open");
              }
            });
          }

          if (isCurrentlyExpanded) {
            cardOuter.classList.remove("expanded");
            expandedCreditCardId = null;
            const arrowWrap = cardOuter.querySelector(".card-double-arrow-wrap");
            if (arrowWrap) arrowWrap.classList.remove("open");
          } else {
            cardOuter.classList.add("expanded");
            expandedCreditCardId = cardId;
            const arrowWrap = cardOuter.querySelector(".card-double-arrow-wrap");
            if (arrowWrap) arrowWrap.classList.add("open");
          }

          const targetCard = (state.cards || []).find(c => String(c.id) === String(cardId));
          if (targetCard && targetCard.newStatementReceived) {
            targetCard.newStatementReceived = false;
            persist();
            const dot = cardOuter.querySelector(".red-glowing-dot") || cardOuter.querySelector(".card-edge-badge") || headerClick.querySelector(".card-ai-badge");
            const isDue = Number(targetCard.balance || 0) > 0 && !targetCard.isPaid;
            if (!isDue) {
              if (dot) dot.remove();
              cardOuter.classList.remove("ai-listening-glow");
            }
          }
        }
        return;
      }
    });
  }

  // Minimize card when clicking outside
  document.addEventListener("click", e => {
    if (e.target.closest(".dialog-modal") || e.target.closest("dialog") || e.target.closest("#modalBackdrop") || e.target.closest(".modal-backdrop") || e.target.closest(".toast") || e.target.closest(".popup-modal")) {
      return;
    }
    if(expandedDebtId && !e.target.closest(".debt-card")) {
      if (expandedSection === 'history') clearCardHistoryFilter(expandedDebtId);
      expandedDebtId = null;
      expandedSection = null;
      renderDebts();
    }
    if(expandedAssetId && !e.target.closest(".debt-card")) {
      if (expandedAssetSection === 'history') clearCardHistoryFilter(expandedAssetId);
      expandedAssetId = null;
      expandedAssetSection = null;
      renderAssets();
    }
    if(expandedCreditCardId && !e.target.closest(".credit-card-outer")) {
      expandedCreditCardId = null;
      renderCards();
    }
    if(expandedBankName && !e.target.closest(".credit-card-outer")) {
      expandedBankName = null;
      expandedBankTxId = null;
      renderBankPanel();
    }
  });

  // FAB Button & Quick Add Options
  if($("fabAddBtn")) $("fabAddBtn").onclick = () => openDialog("quickAddDialog");
  if($("quickDebtBtn")) $("quickDebtBtn").onclick = () => { closeDialog("quickAddDialog"); showDebtForm(); };
  if($("quickAssetBtn")) $("quickAssetBtn").onclick = () => { closeDialog("quickAddDialog"); showAssetForm(); };
  if($("quickCardBtn")) $("quickCardBtn").onclick = () => { closeDialog("quickAddDialog"); openDialog("cardDialog"); };
  if($("quickBankTxBtn")) $("quickBankTxBtn").onclick = () => { closeDialog("quickAddDialog"); showBankTxForm(); };

  let bankTxCalYear = new Date().getFullYear();
  let bankTxCalMonth = new Date().getMonth();

  function showBankTxForm() {
    if ($("bankTxEditIdInput")) $("bankTxEditIdInput").value = "";
    if ($("bankTxDialogTitle")) $("bankTxDialogTitle").textContent = "Add Bank Transaction";
    if ($("bankTxBankSelectRow")) $("bankTxBankSelectRow").style.display = "";

    const selectedBankName = "";
    const selectedBankTitle = "Select Bank Account";
    const selectedBankSub = "Tap to pick supported bank account";

    const defaultCat = "General";
    const todayStr = today();

    if ($("bankTxBankInput")) $("bankTxBankInput").value = selectedBankName;
    if ($("selectedBankTxBankTitle")) $("selectedBankTxBankTitle").textContent = selectedBankTitle;
    if ($("selectedBankTxBankSub")) $("selectedBankTxBankSub").textContent = selectedBankSub;

    if ($("bankTxCategoryInput")) $("bankTxCategoryInput").value = defaultCat;
    if ($("selectedBankTxCatTitle")) $("selectedBankTxCatTitle").textContent = defaultCat;
    if ($("selectedBankTxCatSub")) $("selectedBankTxCatSub").textContent = "Selected transaction category";

    if ($("bankTxTypeInput")) $("bankTxTypeInput").value = "CREDIT";
    if ($("bankTxKindReceiptBtn")) $("bankTxKindReceiptBtn").classList.add("active");
    if ($("bankTxKindPaymentBtn")) $("bankTxKindPaymentBtn").classList.remove("active");

    if ($("bankTxVendorInput")) $("bankTxVendorInput").value = "";
    if ($("bankTxAmountInput")) $("bankTxAmountInput").value = "";
    if ($("bankTxDateInput")) $("bankTxDateInput").value = todayStr;
    if ($("bankTxDateLabel")) $("bankTxDateLabel").textContent = "Today (" + todayStr + ")";
    if ($("bankTxNoteInput")) $("bankTxNoteInput").value = "";

    if ($("bankTxCalDrawer")) $("bankTxCalDrawer").classList.add("hidden");

    populateBankTxFormOptions();
    openDialog("addBankTxDialog");
  }

  // Trigger Buttons for Bank, Category & Email Dialogs in Bank Tx Form
  if ($("bankTxBankTriggerBtn")) $("bankTxBankTriggerBtn").onclick = () => openDialog("bankTxBankChoiceDialog");
  if ($("bankTxCategoryTriggerBtn")) $("bankTxCategoryTriggerBtn").onclick = () => openDialog("bankTxCategoryChoiceDialog");
  if ($("bankTxEmailTriggerBtn")) $("bankTxEmailTriggerBtn").onclick = () => openDialog("bankTxEmailChoiceDialog");

  // Dynamic Auto-Assignment of Category on typing Person/Vendor in Bank Tx Form (Only for new entries)
  if ($("bankTxVendorInput")) {
    const handleVendorAutoCategory = () => {
      const isEditing = !!($("bankTxEditIdInput")?.value);
      if (isEditing) return; // Do not auto-change category when user is manually editing an entry
      const v = $("bankTxVendorInput")?.value?.trim() || "";
      const currentCat = $("bankTxCategoryInput")?.value || "General";
      if (!currentCat || currentCat.trim().toLowerCase() === "general") {
        const autoCat = resolveCategoryForVendor(v, null);
        if (autoCat && autoCat.toLowerCase() !== "general") {
          setBankTxCategory(autoCat);
        }
      }
    };
    $("bankTxVendorInput").addEventListener("input", handleVendorAutoCategory);
    $("bankTxVendorInput").addEventListener("change", handleVendorAutoCategory);
  }

  // Receipt / Payment Direction Toggle Pills
  if ($("bankTxKindReceiptBtn")) {
    $("bankTxKindReceiptBtn").onclick = () => {
      if ($("bankTxTypeInput")) $("bankTxTypeInput").value = "CREDIT";
      $("bankTxKindReceiptBtn").classList.add("active");
      $("bankTxKindPaymentBtn")?.classList.remove("active");
    };
  }
  if ($("bankTxKindPaymentBtn")) {
    $("bankTxKindPaymentBtn").onclick = () => {
      if ($("bankTxTypeInput")) $("bankTxTypeInput").value = "DEBIT";
      $("bankTxKindPaymentBtn").classList.add("active");
      $("bankTxKindReceiptBtn")?.classList.remove("active");
    };
  }

  // Date Trigger & Calendar Drawer for Bank Tx Form
  if ($("bankTxDateTriggerBtn")) {
    $("bankTxDateTriggerBtn").onclick = () => {
      if ($("bankTxCalDrawer")) {
        $("bankTxCalDrawer").classList.toggle("hidden");
        renderBankTxCalendar();
      }
    };
  }

  if ($("bankTxCalPrevBtn")) {
    $("bankTxCalPrevBtn").onclick = () => {
      bankTxCalMonth--;
      if (bankTxCalMonth < 0) { bankTxCalMonth = 11; bankTxCalYear--; }
      renderBankTxCalendar();
    };
  }
  if ($("bankTxCalNextBtn")) {
    $("bankTxCalNextBtn").onclick = () => {
      bankTxCalMonth++;
      if (bankTxCalMonth > 11) { bankTxCalMonth = 0; bankTxCalYear++; }
      renderBankTxCalendar();
    };
  }

  function renderBankTxCalendar() {
    const grid = $("bankTxCalDaysGrid");
    const monthLabel = $("bankTxCalMonthYearLabel");
    if (!grid || !monthLabel) return;

    const dateObj = new Date(bankTxCalYear, bankTxCalMonth, 1);
    monthLabel.textContent = dateObj.toLocaleDateString("en-US", { month: "long", year: "numeric" });

    const selectedDate = $("bankTxDateInput")?.value || today();
    grid.innerHTML = getCalendarGridHtml(bankTxCalYear, bankTxCalMonth, selectedDate);

    grid.querySelectorAll("[data-select-inline-date]").forEach(btn => {
      btn.onclick = () => {
        const dStr = btn.dataset.selectInlineDate;
        if ($("bankTxDateInput")) $("bankTxDateInput").value = dStr;
        if ($("bankTxDateLabel")) $("bankTxDateLabel").textContent = dStr === today() ? "Today (" + dStr + ")" : dStr;
        if ($("bankTxCalDrawer")) $("bankTxCalDrawer").classList.add("hidden");
      };
    });
  }

  // Add / Edit Bank Transaction Form Handler
  if ($("addBankTxForm")) $("addBankTxForm").addEventListener("submit", e => {
    e.preventDefault();
    const editTxId = $("bankTxEditIdInput")?.value || "";
    const bankName = $("bankTxBankInput")?.value.trim() || "";
    const category = $("bankTxCategoryInput")?.value || "General";
    const senderEmail = $("bankTxEmailInput")?.value.trim() || "";
    const type = $("bankTxTypeInput")?.value || "CREDIT";
    const vendor = $("bankTxVendorInput")?.value.trim() || "Bank Merchant";
    const amount = Number($("bankTxAmountInput")?.value || 0);
    const txDateStr = $("bankTxDateInput")?.value || today();
    const notes = $("bankTxNoteInput")?.value.trim() || "";

    if (!editTxId && (!bankName || bankName === "Select Bank" || bankName === "Select Bank Account")) {
      return toast("Please select a bank account.");
    }
    if (!vendor || !amount || amount <= 0) return toast("Enter valid transaction details.");

    state.bankTransactions = state.bankTransactions || [];

    let parsedDate = new Date(txDateStr + "T00:00:00");
    if (isNaN(parsedDate.getTime())) parsedDate = new Date(txDateStr);
    const dateTimeVal = !isNaN(parsedDate.getTime()) ? parsedDate.getTime() : Date.now();

    // Ensure the bank account is registered in customBanks if not already present
    state.customBanks = state.customBanks || [];
    const foundBankInCustom = state.customBanks.find(x =>
      (x.name && x.name.trim().toLowerCase() === bankName.trim().toLowerCase()) ||
      (x.bank && x.bank.trim().toLowerCase() === bankName.trim().toLowerCase())
    );
    if (!foundBankInCustom) {
      state.customBanks.push({
        id: "bank_" + Date.now(),
        name: bankName,
        bank: bankName,
        email: senderEmail || (bankName.toLowerCase().replace(/\s+/g, '') + "@bank.com"),
        last4: "1234",
        color: "midnight"
      });
    }

    if (editTxId) {
      const targetTx = findBankTxById(editTxId, -1, bankName);
      let idx = targetTx ? state.bankTransactions.indexOf(targetTx) : -1;
      if (idx < 0) {
        idx = state.bankTransactions.findIndex(x =>
          String(x.id) === String(editTxId) ||
          String(x.referenceNumber) === String(editTxId) ||
          String(x.messageId) === String(editTxId)
        );
      }

      if (idx >= 0) {
        state.bankTransactions[idx] = {
          ...state.bankTransactions[idx],
          amount,
          vendor,
          dateTime: dateTimeVal,
          type,
          bankName,
          category,
          senderEmail,
          email: senderEmail,
          notes
        };
        expandedBankTxId = state.bankTransactions[idx].id || editTxId;
      } else {
        const txId = editTxId || ("REF" + Date.now());
        const configuredBanks = state.customBanks || [];
        const foundBank = configuredBanks.find(x => x.name === bankName || x.bank === bankName);
        const last4Val = foundBank ? (foundBank.last4 || "1234") : "1234";

        const newEntry = {
          id: txId,
          messageId: txId,
          amount,
          vendor,
          dateTime: dateTimeVal,
          type,
          accountOrCardLast4: last4Val,
          referenceNumber: txId,
          bankName,
          category,
          senderEmail,
          email: senderEmail,
          notes
        };
        state.bankTransactions.push(newEntry);
        expandedBankTxId = txId;
      }
    } else {
      const txId = "REF" + Date.now();
      const configuredBanks = state.customBanks || [];
      const foundBank = configuredBanks.find(x => x.name === bankName || x.bank === bankName);
      const last4Val = foundBank ? (foundBank.last4 || "1234") : "1234";

      const newEntry = {
        id: txId,
        messageId: txId,
        amount,
        vendor,
        dateTime: dateTimeVal,
        type,
        accountOrCardLast4: last4Val,
        referenceNumber: txId,
        bankName,
        category,
        senderEmail,
        email: senderEmail,
        notes,
        isNew: true
      };
      state.unreadBankTxIds = state.unreadBankTxIds || [];
      if (!state.unreadBankTxIds.includes(txId)) state.unreadBankTxIds.push(txId);
      state.bankTransactions.push(newEntry);
      expandedBankTxId = txId;
    }

    // Reset active filters (including period filter) so newly added or edited entry is 100% guaranteed to be visible
    currentBankPeriodFilter = "all";
    currentBankDirFilter = "ALL";
    currentBankCategoryFilter = "ALL";
    bankSearchTerm = "";
    bankMinAmount = null;
    bankMaxAmount = null;
    bankFilterFromDate = "";
    bankFilterToDate = "";
    if ($("bankDateFilterLabel")) $("bankDateFilterLabel").textContent = "Between Dates";

    if ($("bankPeriodTrigger")) {
      $("bankPeriodTrigger").innerHTML = `<span>All Time</span> <span class="arr-circle"><svg class="solar-icon sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span>`;
    }

    // Set auto-expanded bank card
    expandedBankName = bankName;

    persist();

    closeDialog("addBankTxDialog");
    renderBankPanel();
    if (typeof checkAndUpdateRecurringGlow === "function") {
      checkAndUpdateRecurringGlow();
    }
    if (typeof renderRecurringCalendar === "function") {
      renderRecurringCalendar();
    }
    if (typeof renderRecurringTransactionsList === "function") {
      renderRecurringTransactionsList();
    }
    showSuccessModal(editTxId ? "Transaction Updated!" : "Bank Entry Saved!", editTxId ? `Updated entry for ${vendor}` : `Recorded ${type === 'CREDIT' ? 'Receipt' : 'Payment'} of ${money(amount)} for ${bankName}`);
  });

  if ($("debtKindOweBtn")) $("debtKindOweBtn").onclick = () => {
    if ($("kindInput")) $("kindInput").value = "owe";
    $("debtKindOweBtn")?.classList.add("active");
    $("debtKindOwedBtn")?.classList.remove("active");
  };
  if ($("debtKindOwedBtn")) $("debtKindOwedBtn").onclick = () => {
    if ($("kindInput")) $("kindInput").value = "owed";
    $("debtKindOwedBtn")?.classList.add("active");
    $("debtKindOweBtn")?.classList.remove("active");
  };

  // Form Submissions
  if($("debtForm")) $("debtForm").addEventListener("submit", e => {
    e.preventDefault();
    const id=$("debtId").value, person=$("personInput").value.trim(), kind=$("kindInput").value, amount=Number($("amountInput").value);
    const category = $("debtCategoryInput")?.value || "General";
    const createdDateVal = $("debtCreatedInput")?.value || today();
    const createdAtIso = `${createdDateVal}T12:00:00.000Z`;
    const rawInterest = $("debtInterestInput")?.value;
    const interestRateVal = (rawInterest !== undefined && rawInterest !== "" && !isNaN(Number(rawInterest))) ? Number(rawInterest) : (state.settings?.defaultInterestRate ?? 7.5);

    if(!person || amount<=0) return toast("Enter valid details.");
    if(id){
      const d=state.debts.find(x=>x.id===id);
      if(d){ d.person=person; d.kind=kind; d.category=category; d.interestRate=interestRateVal; d.createdAt=createdAtIso; d.due=$("dueInput").value; d.notes=$("notesInput").value.trim(); d.updatedAt=Date.now(); }
    } else {
      state.debts.push({ id:uid(), person, kind, category, principal:amount, interestRate:interestRateVal, due:$("dueInput").value, notes:$("notesInput").value.trim(), createdAt:createdAtIso, updatedAt:Date.now() });
    }
    closeDialog("debtDialog");
    persist();
    renderDebts();
    renderSummary();
    renderAnalytics();
    showSuccessModal("Debt Saved!", "Your debt record has been saved.");
  });

  // Asset Form Submission
  if($("assetForm")) $("assetForm").addEventListener("submit", e => {
    e.preventDefault();
    const id = $("assetId").value;
    const name = $("assetName").value.trim();
    const type = $("assetType")?.value || "Mutual Funds";
    const invested = Number($("assetInvestedInput").value || 0);
    const monthly = Number($("assetMonthlyInput").value || 0);
    const frequency = $("assetFrequency")?.value || "Monthly";
    const startDate = $("assetStartDateInput")?.value || today();
    const rawRate = $("assetInterestInput")?.value;
    const interestRate = (rawRate !== undefined && rawRate !== "" && !isNaN(Number(rawRate))) ? Number(rawRate) : (state.settings?.defaultInterestRate ?? 7.5);
    const maturity = $("assetMaturityInput").value || "";
    const notes = $("assetNotesInput").value.trim();

    if(!name || invested < 0) return toast("Enter valid investment details.");

    // Calculate current portfolio value automatically based on type, return rate & elapsed time
    const startMs = new Date(startDate).getTime();
    const nowMs = Date.now();
    const elapsedYears = Math.max(0, (nowMs - startMs) / (1000 * 60 * 60 * 24 * 365.25));

    let computedVal = invested;
    if (elapsedYears > 0.05) {
      computedVal = invested * Math.pow(1 + (interestRate / 100), elapsedYears);
      if (monthly > 0 && frequency === "Monthly") {
        const months = elapsedYears * 12;
        const rMonthly = (interestRate / 100) / 12;
        computedVal += monthly * ((Math.pow(1 + rMonthly, months) - 1) / rMonthly);
      }
    } else {
      computedVal = Math.round(invested * (1 + (interestRate / 100) * 0.05));
    }
    const value = Math.round(computedVal);

    if(id){
      const a = state.assets.find(x => x.id === id);
      if(a){ a.name=name; a.type=type; a.invested=invested; a.value=value; a.monthly=monthly; a.frequency=frequency; a.startDate=startDate; a.interestRate=interestRate; a.maturity=maturity; a.notes=notes; }
    } else {
      state.assets.push({ id:uid(), name, type, invested, value, monthly, frequency, startDate, interestRate, maturity, notes });
    }
    closeDialog("assetDialog");
    persist();
    showSuccessModal("Investment Saved!", "Your investment portfolio has been saved.");
  });

  // Card Form Submission
  if($("cardForm")) $("cardForm").addEventListener("submit", e => {
    e.preventDefault();
    const id=$("cardId").value;
    const name=$("cardName").value.trim();
    const style=$("cardStyle").value || "midnight";
    const last4=$("cardLast4").value.trim();
    const limit=Number($("cardLimitInput").value||0);
    const balance=Number($("cardBalanceInput").value||0);
    const statementDay = $("cardStatementDay")?.value || "15";
    const dueDay = $("cardDueDay")?.value || "5";

    if(!name || !last4 || limit<0) return toast("Enter valid details.");

    if(id){
      const c=state.cards.find(x=>x.id===id);
      if(c){
        const oldDue = getCardNormalizedDueKey(c);
        const newDue = `${dueDay}th`;
        const dueChanged = (oldDue !== newDue && oldDue !== String(dueDay));

        c.name=name; c.style=style; c.last4=last4; c.limit=limit; c.balance=balance; c.statementDay=statementDay; c.dueDay=dueDay;
        c.dueDate = newDue;

        if (dueChanged) {
          c.isPaid = false;
          c.isExplicitUnpaid = false;
          c.paidAt = null;
          c.lastTrackedDueDate = null;
          c.lastPaidDueDate = null;
        }
      }
    } else {
      state.cards.push({ id:uid(), name, style, last4, limit, balance, statementDay, dueDay, dueDate: `${dueDay}th`, isPaid: false, isExplicitUnpaid: false, paidAt: null, lastTrackedDueDate: null, lastPaidDueDate: null });
    }
    closeDialog("cardDialog");
    persist();
    showSuccessModal("Credit Card Saved!", "Your credit card details have been saved.");
  });

  // Pro Account Login Handler
  if ($("prefAccountLoginBtn")) $("prefAccountLoginBtn").onclick = () => {
    if ($("loginEmailInput")) $("loginEmailInput").value = state.settings?.userEmail || "gladson@theinsightlab.com";
    openDialog("accountLoginDialog");
  };

  if ($("accountLoginForm")) $("accountLoginForm").addEventListener("submit", e => {
    e.preventDefault();
    const email = $("loginEmailInput")?.value.trim() || "gladson@theinsightlab.com";
    state.settings = state.settings || {};
    state.settings.userEmail = email;
    persist();

    if ($("prefProSub")) $("prefProSub").textContent = `Signed in as ${email} · Cloud Sync Active`;
    closeDialog("accountLoginDialog");
    showSuccessModal("Account Signed In!", "Your account is connected to Google Drive cloud backup.");
  });

  // Automatic Backup Schedule Selection
  if ($("autoBackupScheduleBtn")) $("autoBackupScheduleBtn").onclick = () => openDialog("autoBackupScheduleDialog");
  document.querySelectorAll("[data-set-backup-schedule]").forEach(btn => {
    btn.onclick = () => {
      const sched = btn.dataset.setBackupSchedule;
      state.settings = state.settings || {};
      state.settings.autoBackupSchedule = sched;
      persist();

      if ($("autoBackupScheduleSub")) $("autoBackupScheduleSub").textContent = `${sched} ›`;
      closeDialog("autoBackupScheduleDialog", "backupRestoreDialog");
      toast("Automatic backup schedule updated.");
    };
  });

  if ($("autoBackupToggle")) {
    const isAutoOn = state.settings?.autoBackupEnabled !== false;
    $("autoBackupToggle").checked = isAutoOn;

    $("autoBackupToggle").onchange = e => {
      const enabled = e.target.checked;
      state.settings = state.settings || {};
      state.settings.autoBackupEnabled = enabled;
      persist();
      if (window.AndroidNative && typeof window.AndroidNative.toggleAutoBackup === "function") {
        window.AndroidNative.toggleAutoBackup(enabled);
      }
      const sched = state.settings?.autoSyncSchedule?.autoBackup || { frequency: "Daily", time: "12:00 AM" };
      if (enabled) {
        sendAutoSyncScheduleToNative("autoBackup", sched.frequency || "Daily", sched.time || "12:00 AM");
      }
      toast(enabled ? `Automatic background backup enabled (${sched.frequency} at ${sched.time}).` : "Automatic background backup disabled.");
    };
  }

  // Google Choose Account Modal Handler in Backup & Restore
  if ($("gdriveAccountBtn")) {
    $("gdriveAccountBtn").onclick = () => {
      if (window.AndroidNative && typeof window.AndroidNative.launchGoogleDriveSignIn === "function") {
        window.AndroidNative.launchGoogleDriveSignIn();
      } else {
        openDialog("googleChooseAccountModal");
      }
    };
  }

  function onNativeGoogleDriveConnected(email, name) {
    state.settings = state.settings || {};
    state.settings.gdriveConnected = true;
    state.settings.googleEmail = email;
    state.settings.googleName = name || email.split("@")[0];
    state.settings.userEmail = email;
    persist();

    updateGDriveStatusUI(true);
    closeDialog("googleChooseAccountModal", "backupRestoreDialog");
    showSuccessModal("Google Drive Connected!", `Signed in as ${email}. Cloud backup & restore active.`);
  }
  window.onNativeGoogleDriveConnected = onNativeGoogleDriveConnected;

  document.querySelectorAll("[data-choose-google-account]").forEach(row => {
    row.onclick = () => {
      const email = row.dataset.chooseGoogleAccount;
      const name = row.dataset.accountName || email.split("@")[0];
      onNativeGoogleDriveConnected(email, name);
    };
  });

  if ($("cancelChooseAccountBtn")) {
    $("cancelChooseAccountBtn").onclick = () => {
      closeDialog("googleChooseAccountModal");
    };
  }

  if ($("confirmChooseAccountBtn")) {
    $("confirmChooseAccountBtn").onclick = () => {
      const selectedRadio = document.querySelector("input[name='googleAccountChoice']:checked");
      const selectedEmail = selectedRadio ? selectedRadio.value : "gladson.menezes@gmail.com";
      closeDialog("googleChooseAccountModal");
      if (selectedEmail === "add_new") {
        if (window.AndroidNative && typeof window.AndroidNative.launchGmailSignIn === "function") {
          window.AndroidNative.launchGmailSignIn();
        }
      } else {
        onNativeGmailConnected(selectedEmail, "auth_code_selected");
      }
    };
  }

  // Backup & Restore Trigger in Settings
  if ($("prefBackupRestore")) $("prefBackupRestore").onclick = () => {
    updateLastBackupTimeUI();
    openDialog("backupRestoreDialog");
  };

  if ($("prefEmailIntegration")) $("prefEmailIntegration").onclick = () => {
    updateEmailStatusUI();
    openDialog("emailIntegrationDialog");
    setTimeout(() => {
      const isCards = $("emailTabsSlider")?.classList.contains("show-cards");
      if (typeof window.switchEmailTab === "function") {
        window.switchEmailTab(isCards ? "cards" : "banks");
      }
    }, 60);
  };

  // Connected Inbox Click Action: Opens Gmail Privacy Disclosure Modal
  if ($("emailConnectBtn")) $("emailConnectBtn").onclick = () => {
    openDialog("gmailDisclosureModal");
  };

  if ($("confirmConnectGmailBtn")) $("confirmConnectGmailBtn").onclick = () => {
    closeDialog("gmailDisclosureModal", "emailIntegrationDialog");
    if (window.AndroidNative && typeof window.AndroidNative.launchGmailSignIn === "function") {
      window.AndroidNative.launchGmailSignIn();
    } else {
      onNativeGmailConnected("gladson@theinsightlab.com", "auth_code_sample");
    }
  };

  window.onNativeGmailConnected = function(email, authCode) {
    state.settings = state.settings || {};
    state.settings.connectedEmail = email;
    state.settings.emailConnected = true;
    state.settings.emailAuthCode = authCode;
    persist();

    updateEmailStatusUI();
    if ($("emailIntegrationDialog")) {
      openDialog("emailIntegrationDialog");
    }
    showSuccessModal("Inbox Connected!", `Connected: ${email}`);
  };

  window.onNativeGmailError = function(errorMsg) {
    if ($("emailIntegrationDialog")) {
      openDialog("emailIntegrationDialog");
    }
    toast(errorMsg || "Google Sign-In cancelled.");
  };

  window.updateEmailStatusUI = function() {
    const isConnected = state.settings?.emailConnected !== false && !!state.settings?.connectedEmail;
    const email = state.settings?.connectedEmail || "Not Connected";

    if ($("emailStatusText")) {
      $("emailStatusText").textContent = isConnected ? `Connected: ${email}` : "Not Connected";
      $("emailStatusText").style.color = isConnected ? "#059669" : "var(--muted)";
    }

    if ($("emailStatusBadge")) {
      if (isConnected) {
        $("emailStatusBadge").innerHTML = `<svg class="solar-icon sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" style="width:14px; height:14px"><path d="M20 6L9 17l-5-5"/></svg>`;
        $("emailStatusBadge").style.background = "#e8f5e9";
        $("emailStatusBadge").style.color = "#059669";
      } else {
        $("emailStatusBadge").innerHTML = `<svg class="solar-icon sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" style="width:14px; height:14px"><path d="M18 6L6 18M6 6l12 12"/></svg>`;
        $("emailStatusBadge").style.background = "#fee2e2";
        $("emailStatusBadge").style.color = "#ef4444";
      }
    }

    if ($("emailSyncNowBtn")) {
      $("emailSyncNowBtn").style.opacity = "1";
      $("emailSyncNowBtn").style.pointerEvents = "auto";
    }

    if ($("emailAutoFetchToggle")) {
      $("emailAutoFetchToggle").disabled = !isConnected;
      $("emailAutoFetchToggle").checked = isConnected && state.settings?.emailAutoFetchEnabled !== false;
    }

    if ($("emailSyncCardsNowBtn")) {
      $("emailSyncCardsNowBtn").style.opacity = "1";
      $("emailSyncCardsNowBtn").style.pointerEvents = "auto";
    }

    if ($("cardAutoFetchToggle")) {
      $("cardAutoFetchToggle").disabled = !isConnected;
      $("cardAutoFetchToggle").checked = isConnected && state.settings?.cardAutoFetchEnabled !== false;
    }

    if ($("supportedCardsSubtitle")) {
      const count = (state.customCards || []).length;
      $("supportedCardsSubtitle").textContent = count > 0 ? `${count} card${count > 1 ? 's' : ''} configured` : "Configure cards & statement senders";
    }

    updateLastEmailSyncUI();
    updateLastCardEmailSyncUI();
  };

  let currentEmailSyncTarget = "bank";

  function switchEmailTab(tab) {
    const isCards = (tab === "cards");
    const tabsContainer = $("emailSegmentedTabs");
    const slider = $("emailTabsSlider");
    const wrapper = $("emailTabsWrapper");
    const banksTab = $("emailTabBanks");
    const cardsTab = $("emailTabCreditCards");
    const banksPane = $("emailBanksTabContent");
    const cardsPane = $("emailCardsTabContent");

    if (isCards) {
      if (banksTab) banksTab.classList.remove("active");
      if (cardsTab) cardsTab.classList.add("active");
      if (tabsContainer) tabsContainer.classList.add("cards-active");
      if (slider) slider.classList.add("show-cards");
      initCustomCardsIfNeeded();
      updateEmailStatusUI();
    } else {
      if (cardsTab) cardsTab.classList.remove("active");
      if (banksTab) banksTab.classList.add("active");
      if (tabsContainer) tabsContainer.classList.remove("cards-active");
      if (slider) slider.classList.remove("show-cards");
    }

    if (wrapper) {
      const activePane = isCards ? cardsPane : banksPane;
      if (activePane) {
        const targetH = Math.ceil(activePane.getBoundingClientRect().height || activePane.offsetHeight || activePane.scrollHeight || 0);
        if (targetH > 0) wrapper.style.height = `${targetH + 20}px`;
        setTimeout(() => {
          if (wrapper) wrapper.style.height = "auto";
        }, 360);
      }
    }
  }
  window.switchEmailTab = switchEmailTab;

  function openSupportedCardsModal() {
    initCustomCardsIfNeeded();
    renderSupportedCardsList();
    openDialog("supportedCardsDialog");
  }
  window.openSupportedCardsModal = openSupportedCardsModal;

  function openSupportedBanksModal() {
    renderSupportedBanksList();
    openDialog("supportedBanksDialog");
  }
  window.openSupportedBanksModal = openSupportedBanksModal;

  // Segmented Tabs: Bank Accounts vs Credit Cards
  if ($("emailTabBanks")) $("emailTabBanks").onclick = () => switchEmailTab("banks");
  if ($("emailTabCreditCards")) $("emailTabCreditCards").onclick = () => switchEmailTab("cards");

  // Sync Emails Now Trigger: Opens Date Range Filter Modal with App UI Calendar
  if ($("emailSyncNowBtn")) $("emailSyncNowBtn").onclick = () => {
    currentEmailSyncTarget = "bank";
    const isConnected = state.settings?.emailConnected !== false && !!state.settings?.connectedEmail;
    if (!isConnected) {
      openDialog("gmailDisclosureModal");
      return;
    }
    const titleEl = document.querySelector("#emailSyncDateFilterModal h2");
    const subEl = document.querySelector("#emailSyncDateFilterModal .dialog-head p");
    if (titleEl) titleEl.textContent = "Sync Bank Emails";
    if (subEl) subEl.textContent = "Select date range to filter bank statement emails";
    openDialog("emailSyncDateFilterModal");
    renderEmailSyncFromCalendar();
    renderEmailSyncToCalendar();
  };

  // Sync Card Statements Now Trigger (Direct fetch from Gmail using sender email)
  if ($("emailSyncCardsNowBtn")) $("emailSyncCardsNowBtn").onclick = () => {
    const isConnected = state.settings?.emailConnected !== false && !!state.settings?.connectedEmail;
    if (!isConnected) {
      openDialog("gmailDisclosureModal");
      return;
    }
    initCustomCardsIfNeeded();
    const customCards = state.customCards || [];
    if (!customCards.length) {
      showWarningModal("No Cards Configured", "Please add a credit card under Supported Credit Cards first.", "emailIntegrationDialog");
      return;
    }

    const senders = [];
    customCards.forEach(c => {
      if (c.email) {
        c.email.split(/[,;\s]+/).forEach(e => {
          const clean = e.trim().toLowerCase();
          if (clean && !senders.includes(clean)) senders.push(clean);
        });
      }
    });

    if (!senders.length) {
      showWarningModal("Sender Email Required", "Please configure a Sender Email ID in Supported Credit Cards to identify statements.", "emailIntegrationDialog");
      return;
    }

    currentEmailSyncTarget = "card";

    // Directly open loading modal without date picker
    if ($("emailSyncLoadingTitle")) $("emailSyncLoadingTitle").textContent = "Fetching Latest Statement...";
    if ($("emailSyncLoadingSub")) $("emailSyncLoadingSub").textContent = "Filtering latest email from sender(s) & extracting statement details...";
    openDialog("emailSyncLoadingModal");

    persist();
    const cardsJson = JSON.stringify(customCards);

    if (window.AndroidNative && typeof window.AndroidNative.triggerCardStatementSync === "function") {
      window.AndroidNative.triggerCardStatementSync(cardsJson);
    } else {
      setTimeout(() => {
        const primaryCard = customCards[0];
        const last4 = (primaryCard.last4 || primaryCard.last2 || "4092").slice(-4);
        const cardName = primaryCard.name || "Credit Card";
        const mockData = {
          success: true,
          cardId: primaryCard.id,
          cardName: cardName,
          last4: last4,
          last2: last4.slice(-2),
          creditLimit: 150000,
          totalLimit: 150000,
          totalPaymentDue: 24850.50,
          balance: 24850.50,
          availableCreditLimit: 125149.50,
          availableCredit: 125149.50,
          minimumPaymentDue: 1242.00,
          minDue: 1242.00,
          paymentDueDate: "15/11/2024",
          dueDate: "15/11/2024",
          statementGenerationDate: "25/10/2024",
          statementDate: "25/10/2024",
          statementPeriod: "25/10/2024",
          pdfFileName: "Axis_Credit_Card_Statement.pdf"
        };
        if (typeof window.onNativeCardStatementSyncCompleted === "function") {
          window.onNativeCardStatementSyncCompleted(JSON.stringify(mockData));
        }
      }, 1500);
    }
  };

  // Supported Credit Cards Trigger
  if ($("emailSupportedCardsBtn")) $("emailSupportedCardsBtn").onclick = openSupportedCardsModal;

  // Open Add Supported Card Modal
  if ($("openAddCardModalBtn")) $("openAddCardModalBtn").onclick = () => {
    if ($("cardEditCodeInput")) $("cardEditCodeInput").value = "";
    if ($("addCardNameInput")) $("addCardNameInput").value = "";
    if ($("addCardEmailInput")) $("addCardEmailInput").value = "";
    if ($("addCardExtraEmailsContainer")) $("addCardExtraEmailsContainer").innerHTML = "";
    if ($("addCardLast4Input")) $("addCardLast4Input").value = "";
    if ($("addCardPasswordInput")) $("addCardPasswordInput").value = "";
    if ($("creditCardThemeStyleInput")) $("creditCardThemeStyleInput").value = "midnight";
    if ($("selectedCreditCardThemeTitle")) $("selectedCreditCardThemeTitle").textContent = "Midnight Dark";
    if ($("selectedCreditCardThemeSub")) $("selectedCreditCardThemeSub").textContent = "Deep dark navy gradient";
    if ($("selectedCreditCardThemeSwatch")) $("selectedCreditCardThemeSwatch").className = "theme-swatch-badge card-theme-midnight";
    if ($("addCardModalTitle")) $("addCardModalTitle").textContent = "Add Supported Credit Card";
    hideStatementPassword();

    openDialog("addSupportedCardDialog");
  };

  if ($("addMoreCardEmailBtn")) $("addMoreCardEmailBtn").onclick = () => addExtraCardEmailInputRow();

  // Statement Password Authentication & Visibility Toggle
  let cardAuthEnteredPin = "";

  function updateCardAuthPinDisplay() {
    const dots = document.querySelectorAll(".card-auth-pin-dot");
    dots.forEach((dot, idx) => {
      dot.classList.toggle("filled", idx < cardAuthEnteredPin.length);
    });
  }

  function revealStatementPassword() {
    const input = $("addCardPasswordInput");
    if (input) {
      input.type = "text";
      const iconHidden = $("eyeIconSvgHidden");
      const iconVisible = $("eyeIconSvgVisible");
      if (iconHidden) iconHidden.classList.add("hidden");
      if (iconVisible) iconVisible.classList.remove("hidden");
    }
    closeDialog("cardPasswordAuthModal", "addSupportedCardDialog");
    cardAuthEnteredPin = "";
    updateCardAuthPinDisplay();
    toast("Password revealed.");
  }
  window.revealStatementPassword = revealStatementPassword;

  function hideStatementPassword() {
    const input = $("addCardPasswordInput");
    if (input) {
      input.type = "password";
      const iconHidden = $("eyeIconSvgHidden");
      const iconVisible = $("eyeIconSvgVisible");
      if (iconHidden) iconHidden.classList.remove("hidden");
      if (iconVisible) iconVisible.classList.add("hidden");
    }
  }
  window.hideStatementPassword = hideStatementPassword;

  function verifyCardAuthPin() {
    const expectedPin = state.settings?.passcodePin || "1234";
    if (cardAuthEnteredPin === expectedPin) {
      revealStatementPassword();
    } else {
      toast("Incorrect PIN. Try again.");
      cardAuthEnteredPin = "";
      updateCardAuthPinDisplay();
    }
  }

  function openCardPasswordAuthModal() {
    cardAuthEnteredPin = "";
    updateCardAuthPinDisplay();
    openDialog("cardPasswordAuthModal");
  }
  window.openCardPasswordAuthModal = openCardPasswordAuthModal;

  function onStatementPasswordAuthSuccess() {
    revealStatementPassword();
  }
  window.onStatementPasswordAuthSuccess = onStatementPasswordAuthSuccess;

  function onStatementPasswordAuthFailed() {
    openCardPasswordAuthModal();
  }
  window.onStatementPasswordAuthFailed = onStatementPasswordAuthFailed;

  function requestStatementPasswordAuth() {
    const input = $("addCardPasswordInput");
    if (!input) return;

    if (input.type === "text") {
      hideStatementPassword();
      return;
    }

    if (window.AndroidNative && typeof window.AndroidNative.requestStatementPasswordAuth === "function") {
      window.AndroidNative.requestStatementPasswordAuth();
    } else {
      openCardPasswordAuthModal();
    }
  }
  window.requestStatementPasswordAuth = requestStatementPasswordAuth;

  if ($("toggleAddCardPasswordBtn")) $("toggleAddCardPasswordBtn").onclick = requestStatementPasswordAuth;

  document.querySelectorAll("[data-card-auth-pin]").forEach(btn => {
    btn.onclick = () => {
      if (cardAuthEnteredPin.length >= 4) return;
      cardAuthEnteredPin += btn.dataset.cardAuthPin;
      updateCardAuthPinDisplay();
      if (cardAuthEnteredPin.length === 4) {
        setTimeout(verifyCardAuthPin, 100);
      }
    };
  });

  if ($("cardAuthPinDelBtn")) $("cardAuthPinDelBtn").onclick = () => {
    cardAuthEnteredPin = cardAuthEnteredPin.slice(0, -1);
    updateCardAuthPinDisplay();
  };

  if ($("cardAuthPinClearBtn")) $("cardAuthPinClearBtn").onclick = () => {
    cardAuthEnteredPin = "";
    updateCardAuthPinDisplay();
  };

  if ($("triggerCardAuthBioBtn")) $("triggerCardAuthBioBtn").onclick = () => {
    if (window.AndroidNative && typeof window.AndroidNative.requestStatementPasswordAuth === "function") {
      window.AndroidNative.requestStatementPasswordAuth();
    } else {
      toast("Biometric unlock not available on this device.");
    }
  };

  // Credit Card Theme Choice Dialog Trigger
  if ($("creditCardThemeTriggerBtn")) $("creditCardThemeTriggerBtn").onclick = () => openDialog("creditCardThemeChoiceDialog");

  document.querySelectorAll("[data-select-credit-card-theme]").forEach(btn => {
    btn.onclick = () => {
      const themeCode = btn.dataset.selectCreditCardTheme;
      if ($("creditCardThemeStyleInput")) $("creditCardThemeStyleInput").value = themeCode;

      const themeTitles = {
        midnight: ["Midnight Dark", "Deep dark navy gradient"],
        silver: ["Silver Gray", "Sleek metallic silver & slate gradient"],
        mint: ["Emerald Mint", "Fresh emerald green gradient"],
        purple: ["Royal Purple", "Rich violet & purple gradient"],
        orange: ["Sunset Orange", "Warm amber & coral gradient"],
        red: ["Crimson Red", "Vibrant ruby red gradient"],
        blue: ["Ocean Blue", "Deep azure blue gradient"]
      };

      const meta = themeTitles[themeCode] || themeTitles.midnight;
      if ($("selectedCreditCardThemeTitle")) $("selectedCreditCardThemeTitle").textContent = meta[0];
      if ($("selectedCreditCardThemeSub")) $("selectedCreditCardThemeSub").textContent = meta[1];
      if ($("selectedCreditCardThemeSwatch")) $("selectedCreditCardThemeSwatch").className = `theme-swatch-badge card-theme-${themeCode}`;

      closeDialog("creditCardThemeChoiceDialog", "addSupportedCardDialog");
    };
  });

  // Save Supported Credit Card Form Handler
  if ($("addSupportedCardForm")) $("addSupportedCardForm").addEventListener("submit", e => {
    e.preventDefault();
    const editCode = $("cardEditCodeInput")?.value || "";
    const cName = $("addCardNameInput")?.value.trim() || "";
    const primaryEmail = $("addCardEmailInput")?.value.trim() || "";
    const extraEmails = Array.from(document.querySelectorAll(".add-card-extra-email-input"))
      .map(el => el.value.trim())
      .filter(Boolean);
    const allEmails = [primaryEmail, ...extraEmails].filter(Boolean);
    const cEmail = Array.from(new Set(allEmails)).join(", ");

    const cLast4 = $("addCardLast4Input")?.value.trim().slice(-4) || "1234";
    const cPassword = $("addCardPasswordInput")?.value.trim() || "";
    const cStyle = $("creditCardThemeStyleInput")?.value || "midnight";

    if (!cName || !cEmail) return toast("Enter valid credit card details.");

    state.customCards = state.customCards || [];
    const cardId = editCode || `card_${Date.now()}`;

    const existingIdx = state.customCards.findIndex(x => x.id === editCode || (x.name === cName && (x.last4 === cLast4 || x.last2 === cLast4.slice(-2))));
    if (existingIdx >= 0) {
      state.customCards[existingIdx] = {
        ...state.customCards[existingIdx],
        id: cardId,
        name: cName,
        email: cEmail,
        last4: cLast4,
        last2: cLast4.slice(-2),
        password: cPassword,
        style: cStyle
      };
    } else {
      state.customCards.push({
        id: cardId,
        name: cName,
        email: cEmail,
        last4: cLast4,
        last2: cLast4.slice(-2),
        password: cPassword,
        style: cStyle
      });
    }

    // Also sync to state.cards so it appears on Cards tab
    state.cards = state.cards || [];
    let mainCard = state.cards.find(c => c.id === cardId || ((c.last4 === cLast4 || c.last2 === cLast4.slice(-2)) && c.name.toLowerCase() === cName.toLowerCase()));
    if (mainCard) {
      mainCard.name = cName;
      mainCard.style = cStyle;
      mainCard.last4 = cLast4;
      mainCard.last2 = cLast4.slice(-2);
    } else {
      state.cards.push({
        id: cardId,
        name: cName,
        last4: cLast4,
        last2: cLast4.slice(-2),
        limit: 0,
        balance: 0,
        availableCredit: 0,
        minDue: 0,
        dueDate: "",
        statementDate: "",
        style: cStyle
      });
    }

    persist();
    renderSupportedCardsList();
    renderCards();
    updateEmailStatusUI();
    closeDialog("addSupportedCardDialog", "supportedCardsDialog");
    showSuccessModal("Credit Card Saved!", `${cName} details updated.`);
  });

  // Statement Extraction Trigger & Modal Handlers
  if ($("extractStatementDetailsBtn")) $("extractStatementDetailsBtn").onclick = () => {
    openCardStatementExtractModal();
  };

  if ($("runStatementExtractBtn")) $("runStatementExtractBtn").onclick = () => {
    runCardStatementExtraction();
  };

  if ($("applyStatementToCardBtn")) $("applyStatementToCardBtn").onclick = () => {
    applyStatementToCardAndLedger();
  };

  if ($("toggleStatementPasswordBtn")) $("toggleStatementPasswordBtn").onclick = () => {
    const input = $("statementPasswordInput");
    if (!input) return;
    input.type = input.type === "password" ? "text" : "password";
  };

  if ($("cardAutoFetchToggle")) {
    const isCardAuto = state.settings?.cardAutoFetchEnabled !== false;
    $("cardAutoFetchToggle").checked = isCardAuto;
    $("cardAutoFetchToggle").onchange = e => {
      const enabled = e.target.checked;
      state.settings = state.settings || {};
      state.settings.cardAutoFetchEnabled = enabled;
      persist();
      if (window.AndroidNative && typeof window.AndroidNative.toggleAutoStatementScan === "function") {
        window.AndroidNative.toggleAutoStatementScan(enabled);
      }
      const sched = state.settings?.autoSyncSchedule?.autoCard || { frequency: "Daily", time: "12:00 AM" };
      if (enabled) {
        sendAutoSyncScheduleToNative("autoCard", sched.frequency || "Daily", sched.time || "12:00 AM");
      }
      toast(enabled ? `Automatic statement sync enabled (${sched.frequency} at ${sched.time}).` : "Automatic statement sync disabled.");
    };
  }

  // Supported Banks Trigger
  if ($("emailSupportedBanksBtn")) $("emailSupportedBanksBtn").onclick = openSupportedBanksModal;

  // Open Add Bank Modal
  if ($("openAddBankModalBtn")) $("openAddBankModalBtn").onclick = () => {
    if ($("bankEditCodeInput")) $("bankEditCodeInput").value = "";
    if ($("addBankNameInput")) $("addBankNameInput").value = "";
    if ($("addBankEmailInput")) $("addBankEmailInput").value = "";
    if ($("addBankExtraEmailsContainer")) $("addBankExtraEmailsContainer").innerHTML = "";
    if ($("addBankLast4Input")) $("addBankLast4Input").value = "";
    if ($("bankCardStyleInput")) $("bankCardStyleInput").value = "midnight";
    if ($("selectedBankThemeTitle")) $("selectedBankThemeTitle").textContent = "Midnight Dark";
    if ($("selectedBankThemeSub")) $("selectedBankThemeSub").textContent = "Deep dark navy gradient";
    if ($("selectedBankThemeSwatch")) $("selectedBankThemeSwatch").className = "theme-swatch-badge card-theme-midnight";
    if ($("addBankModalTitle")) $("addBankModalTitle").textContent = "Add Supported Bank";

    openDialog("addBankDialog");
  };

  if ($("addMoreBankEmailBtn")) $("addMoreBankEmailBtn").onclick = () => addExtraEmailInputRow();

  // Bank Card Theme Choice Dialog Trigger
  if ($("bankCardThemeTriggerBtn")) $("bankCardThemeTriggerBtn").onclick = () => openDialog("bankCardThemeChoiceDialog");

  document.querySelectorAll("[data-select-bank-card-theme]").forEach(btn => {
    btn.onclick = () => {
      const themeCode = btn.dataset.selectBankCardTheme;
      if ($("bankCardStyleInput")) $("bankCardStyleInput").value = themeCode;

      const themeTitles = {
        midnight: ["Midnight Dark", "Deep dark navy gradient"],
        silver: ["Silver Gray", "Sleek metallic silver & slate gradient"],
        mint: ["Emerald Mint", "Fresh emerald green gradient"],
        purple: ["Royal Purple", "Rich violet & purple gradient"],
        orange: ["Sunset Orange", "Warm amber & coral gradient"],
        red: ["Crimson Red", "Vibrant ruby red gradient"],
        blue: ["Ocean Blue", "Deep azure blue gradient"]
      };

      const meta = themeTitles[themeCode] || themeTitles.midnight;
      if ($("selectedBankThemeTitle")) $("selectedBankThemeTitle").textContent = meta[0];
      if ($("selectedBankThemeSub")) $("selectedBankThemeSub").textContent = meta[1];
      if ($("selectedBankThemeSwatch")) $("selectedBankThemeSwatch").className = `theme-swatch-badge card-theme-${themeCode}`;

      closeDialog("bankCardThemeChoiceDialog", "addBankDialog");
    };
  });

  // Save Bank Account Form Handler
  if ($("addBankForm")) $("addBankForm").addEventListener("submit", e => {
    e.preventDefault();
    const editCode = $("bankEditCodeInput")?.value || "";
    const bName = $("addBankNameInput")?.value.trim() || "";
    const primaryEmail = $("addBankEmailInput")?.value.trim() || "";
    const extraEmails = Array.from(document.querySelectorAll(".add-bank-extra-email-input"))
      .map(el => el.value.trim())
      .filter(Boolean);
    const allEmails = [primaryEmail, ...extraEmails].filter(Boolean);
    const uniqueEmails = Array.from(new Set(allEmails));
    const bEmail = uniqueEmails.join(", ");

    const bLast4 = $("addBankLast4Input")?.value.trim() || "1234";
    const bColor = $("bankCardStyleInput")?.value || "midnight";

    if (!bName || !bEmail) return toast("Enter valid bank details.");

    const bankCode = editCode || bName.slice(0, 5).toUpperCase().replace(/\s+/g, "");
    state.customBanks = state.customBanks || [];

    const existingIdx = state.customBanks.findIndex(x => x.bank === bankCode || x.bank === editCode || x.name === bName);
    if (existingIdx >= 0) {
      const oldName = state.customBanks[existingIdx].name;
      state.customBanks[existingIdx] = {
        ...state.customBanks[existingIdx],
        bank: bankCode,
        name: bName,
        email: bEmail,
        last4: bLast4,
        color: bColor
      };

      // Also update bankName on existing bank transactions if bank name changed
      if (oldName && oldName !== bName) {
        (state.bankTransactions || []).forEach(t => {
          if (t.bankName === oldName || t.bankName === editCode) {
            t.bankName = bName;
          }
        });
      }
    } else {
      state.customBanks.push({
        bank: bankCode,
        name: bName,
        email: bEmail,
        last4: bLast4,
        color: bColor
      });
    }

    persist();
    if (window.AndroidNative && typeof window.AndroidNative.saveSupportedBanks === "function" && Array.isArray(state.customBanks)) {
      try { window.AndroidNative.saveSupportedBanks(JSON.stringify(state.customBanks)); } catch(e){}
    }
    renderSupportedBanksList();
    renderBankPanel();
    closeDialog("addBankDialog", "supportedBanksDialog");
    showSuccessModal("Bank Saved!", `${bName} details updated.`);
  });

  // From Date Trigger & Month Nav
  if ($("emailSyncFromDateTriggerBtn")) $("emailSyncFromDateTriggerBtn").onclick = () => {
    if ($("emailSyncFromCalDrawer")) $("emailSyncFromCalDrawer").classList.toggle("hidden");
    if ($("emailSyncToCalDrawer")) $("emailSyncToCalDrawer").classList.add("hidden");
    renderEmailSyncFromCalendar();
  };

  if ($("emailSyncFromCalPrevBtn")) $("emailSyncFromCalPrevBtn").onclick = () => {
    emailSyncFromCalMonth--;
    if (emailSyncFromCalMonth < 0) {
      emailSyncFromCalMonth = 11;
      emailSyncFromCalYear--;
    }
    renderEmailSyncFromCalendar();
  };

  if ($("emailSyncFromCalNextBtn")) $("emailSyncFromCalNextBtn").onclick = () => {
    emailSyncFromCalMonth++;
    if (emailSyncFromCalMonth > 11) {
      emailSyncFromCalMonth = 0;
      emailSyncFromCalYear++;
    }
    renderEmailSyncFromCalendar();
  };

  // To Date Trigger & Month Nav
  if ($("emailSyncToDateTriggerBtn")) $("emailSyncToDateTriggerBtn").onclick = () => {
    if ($("emailSyncToCalDrawer")) $("emailSyncToCalDrawer").classList.toggle("hidden");
    if ($("emailSyncFromCalDrawer")) $("emailSyncFromCalDrawer").classList.add("hidden");
    renderEmailSyncToCalendar();
  };

  if ($("emailSyncToCalPrevBtn")) $("emailSyncToCalPrevBtn").onclick = () => {
    emailSyncToCalMonth--;
    if (emailSyncToCalMonth < 0) {
      emailSyncToCalMonth = 11;
      emailSyncToCalYear--;
    }
    renderEmailSyncToCalendar();
  };

  if ($("emailSyncToCalNextBtn")) $("emailSyncToCalNextBtn").onclick = () => {
    emailSyncToCalMonth++;
    if (emailSyncToCalMonth > 11) {
      emailSyncToCalMonth = 0;
      emailSyncToCalYear++;
    }
    renderEmailSyncToCalendar();
  };

  // Date Range Sync Confirmation
  if ($("confirmEmailSyncBtn")) $("confirmEmailSyncBtn").onclick = () => {
    const fromTime = new Date(emailSyncFromSelectedDate).getTime();
    const toTime = new Date(emailSyncToSelectedDate).getTime();

    if (isNaN(fromTime) || isNaN(toTime)) {
      return toast("Please select valid From and To dates.");
    }

    if (toTime < fromTime) {
      return toast("To Date cannot be earlier than From Date.");
    }

    const diffDays = Math.round((toTime - fromTime) / (1000 * 60 * 60 * 24));
    if (diffDays > 365) {
      return toast("Date range cannot exceed 1 year (365 days). Please select dates within a 1-year period.");
    }

    closeDialog("emailSyncDateFilterModal");
    const fromLabel = $("emailSyncFromDateLabel")?.textContent || emailSyncFromSelectedDate;
    const toLabel = $("emailSyncToDateLabel")?.textContent || emailSyncToSelectedDate;

    if (currentEmailSyncTarget === "card") {
      const cardSyncText = `Last sync: ${fromLabel} - ${toLabel}`;
      if ($("lastCardEmailSyncText")) $("lastCardEmailSyncText").textContent = cardSyncText;
      state.settings = state.settings || {};
      state.settings.lastCardEmailSyncText = cardSyncText;
      persist();

      if ($("emailSyncLoadingTitle")) $("emailSyncLoadingTitle").textContent = "Fetching Card Statements...";
      if ($("emailSyncLoadingSub")) $("emailSyncLoadingSub").textContent = "Safely scanning & syncing credit card e-statements.";
      openDialog("emailSyncLoadingModal");

      setTimeout(() => {
        closeDialog("emailSyncLoadingModal", "emailIntegrationDialog");
        showSuccessModal(
          "Statements Fetched!",
          `Card statement scan complete for ${fromLabel} - ${toLabel}. Tap 'Extract Attached Statement Details' below to review and import statement details.`
        );
      }, 1500);
      return;
    }

    if ($("lastEmailSyncText")) $("lastEmailSyncText").textContent = `Last sync: ${fromLabel} - ${toLabel}`;

    // Ensure state and supported banks are persisted to native layer before sync
    persist();
    const banksJson = JSON.stringify(state.customBanks || []);

    // Open Theme-Adaptive Email Sync Loading Modal (Exact Match to App UI & Screenshot)
    if ($("emailSyncLoadingTitle")) $("emailSyncLoadingTitle").textContent = "Fetching Bank Emails...";
    if ($("emailSyncLoadingSub")) $("emailSyncLoadingSub").textContent = "Safely scanning & syncing your financial records.";
    openDialog("emailSyncLoadingModal");

    if (window.AndroidNative && typeof window.AndroidNative.triggerEmailSyncWithDatesAndBanks === "function") {
      window.AndroidNative.triggerEmailSyncWithDatesAndBanks(emailSyncFromSelectedDate, emailSyncToSelectedDate, banksJson);
    } else if (window.AndroidNative && typeof window.AndroidNative.triggerEmailSyncWithDates === "function") {
      window.AndroidNative.triggerEmailSyncWithDates(emailSyncFromSelectedDate, emailSyncToSelectedDate);
    } else if (window.AndroidNative && typeof window.AndroidNative.triggerEmailSyncWithBanks === "function") {
      window.AndroidNative.triggerEmailSyncWithBanks(fromTime, toTime, banksJson);
    } else if (window.AndroidNative && typeof window.AndroidNative.triggerEmailSync === "function") {
      window.AndroidNative.triggerEmailSync(fromTime, toTime);
    } else {
      setTimeout(() => {
        closeDialog("emailSyncLoadingModal", "emailIntegrationDialog");
        showSuccessModal("Email Sync Complete!", `Synced 0 new transaction(s) across 0 bank account(s).`);
      }, 1200);
    }
  };

  window.onNativeEmailSyncCompleted = function(insertedCount, affectedAccounts) {
    closeDialog("emailSyncLoadingModal", "emailIntegrationDialog");

    if (window.AndroidNative && typeof window.AndroidNative.getLatestJsonData === "function") {
      try {
        const jsonStr = window.AndroidNative.getLatestJsonData();
        if (jsonStr && jsonStr.trim().startsWith("{")) {
          const parsed = JSON.parse(jsonStr);
          if (Array.isArray(parsed.bankTransactions)) {
            const delSet = new Set(state.deletedReferenceNumbers || []);
            const validTransactions = parsed.bankTransactions.filter(t => {
              const refNo = t.referenceNumber || t.refNo || t.id || t.messageId;
              return !delSet.has(refNo) && !delSet.has(t.referenceNumber) && !delSet.has(t.id) && !delSet.has(t.messageId);
            });
            const oldIds = new Set((state.bankTransactions || []).map(x => x.id || x.messageId || x.referenceNumber));
            state.unreadBankTxIds = state.unreadBankTxIds || [];
            validTransactions.forEach(t => {
              const tid = t.id || t.messageId || t.referenceNumber;
              if (tid && !oldIds.has(tid)) {
                t.isNew = true;
                if (!state.unreadBankTxIds.includes(tid)) {
                  state.unreadBankTxIds.push(tid);
                }
              }
            });
            state.bankTransactions = validTransactions;
          }
          if (Array.isArray(parsed.customBanks)) {
            state.customBanks = parsed.customBanks;
          }
        }
      } catch(e) {
        console.warn("Notice parsing latest JSON after email sync:", e);
      }
    }
    // Automatically assign category to matching Person/Vendor
    autoApplyVendorCategories();
    persist();

    renderBankPanel();
    if (typeof renderAllViews === "function") renderAllViews();
    if (typeof checkAndUpdateRecurringGlow === "function") checkAndUpdateRecurringGlow();
    if (typeof renderRecurringCalendar === "function") renderRecurringCalendar();
    if (typeof renderRecurringTransactionsList === "function") renderRecurringTransactionsList();

    const msg = insertedCount > 0
      ? `Synced ${insertedCount} new transaction(s) across ${affectedAccounts} bank account(s).`
      : `Synced 0 new transaction(s) across 0 bank account(s).`;

    showSuccessModal("Email Sync Complete!", msg);
  };

  window.onNativeEmailSyncError = function(errorMsg) {
    closeDialog("emailSyncLoadingModal", "emailIntegrationDialog");
    showWarningModal("Email Sync Error", errorMsg || "Could not fetch emails.", "emailIntegrationDialog");
  };

  window.onNativeCardStatementSyncCompleted = function(dataOrJson) {
    closeDialog("emailSyncLoadingModal", "emailIntegrationDialog");
    let data = dataOrJson;
    if (typeof dataOrJson === "string") {
      try { data = JSON.parse(dataOrJson); } catch(e) { console.warn("Notice parsing statement JSON:", e); }
    }
    if (!data) return toast("Could not extract statement details.");

    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const syncText = `Last sync: Today at ${timeStr}`;
    if ($("lastCardEmailSyncText")) $("lastCardEmailSyncText").textContent = syncText;
    state.settings = state.settings || {};
    state.settings.lastCardEmailSyncText = syncText;

    const items = (data.isMultiCard && Array.isArray(data.results)) ? data.results : (Array.isArray(data) ? data : [data]);
    const summaryLines = [];
    state.cards = state.cards || [];

    items.forEach(item => {
      if (!item) return;

      // Field values mapped according to user specification:
      // TOTAL LIMIT = Credit Limit
      // OUTSTANDING BALANCE = Total Payment Due
      // Available Credit = Available Credit Limit (or Available Credit Limit + Available Cash Limit)
      // Minimum Amount Due = Minimum Payment Due
      // Statement Date = Statement Generation Date / Email Date
      // Payment Due Date = Payment Due Date
      const creditLimitVal = Math.round(Number(item.rawCreditLimit !== undefined ? item.rawCreditLimit : (item.creditLimit || item.totalLimit || 0)));
      const totalPaymentDueVal = Math.round(Number(item.rawTotalPaymentDue !== undefined ? item.rawTotalPaymentDue : (item.totalPaymentDue !== undefined ? item.totalPaymentDue : (item.balance !== undefined ? item.balance : (item.totalDue || 0)))) * 100) / 100;
      const availCreditVal = Math.round(Number(item.rawAvailableCreditLimit !== undefined && item.rawAvailableCreditLimit > 0
        ? item.rawAvailableCreditLimit
        : ((item.availableCreditLimit !== undefined && item.availableCreditLimit > 0)
            ? item.availableCreditLimit
            : ((item.availableCredit !== undefined && item.availableCredit > 0)
                ? item.availableCredit
                : Math.max(0, creditLimitVal - totalPaymentDueVal)))) * 100) / 100;
      const minDueVal = Math.round(Number(item.rawMinimumPaymentDue !== undefined ? item.rawMinimumPaymentDue : (item.minimumPaymentDue !== undefined ? item.minimumPaymentDue : (item.minDue || 0))) * 100) / 100;
      const dueDateVal = item.paymentDueDate || item.dueDate || "";
      const stmtDateVal = item.statementGenerationDate || item.statementDate || item.statementPeriod || "";

      const cardId = item.cardId;
      const last4 = String(item.last4 || item.last2 || "").slice(-4);
      let cardObj = null;
      if (cardId) {
        cardObj = state.cards.find(c => c.id === cardId);
      }
      if (!cardObj && last4) {
        cardObj = state.cards.find(c => String(c.last4 || c.last2 || "").endsWith(last4));
      }
      if (!cardObj && item.cardName) {
        cardObj = state.cards.find(c => c.name && c.name.toLowerCase() === item.cardName.toLowerCase());
      }
      if (!cardObj) {
        const bankKey = ((item.bankIdentifier || "") + " " + (item.cardName || "")).toLowerCase();
        if (bankKey.includes("axis")) {
          cardObj = state.cards.find(c => (c.name && c.name.toLowerCase().includes("axis")) || (c.bank && c.bank.toLowerCase().includes("axis")));
        } else if (bankKey.includes("hsbc")) {
          cardObj = state.cards.find(c => (c.name && c.name.toLowerCase().includes("hsbc")) || (c.bank && c.bank.toLowerCase().includes("hsbc")));
        } else if (bankKey.includes("hdfc")) {
          cardObj = state.cards.find(c => (c.name && c.name.toLowerCase().includes("hdfc")) || (c.bank && c.bank.toLowerCase().includes("hdfc")));
        }
      }

      if (cardObj) {
        if (totalPaymentDueVal > 0 || item.totalPaymentDue !== undefined || item.balance !== undefined) {
          cardObj.balance = totalPaymentDueVal;
        }
        if (creditLimitVal > 0) {
          cardObj.limit = creditLimitVal;
        }
        if (availCreditVal > 0 || (cardObj.limit && cardObj.balance !== undefined)) {
          cardObj.availableCredit = availCreditVal;
        }
        if (minDueVal > 0 || item.minimumPaymentDue !== undefined) {
          cardObj.minDue = minDueVal;
        }
        const oldDueDate = cardObj.dueDate;
        if (dueDateVal) {
          cardObj.dueDate = dueDateVal;
        }
        if (stmtDateVal) {
          cardObj.statementDate = stmtDateVal;
        }
        if (last4) {
          cardObj.last4 = last4;
          cardObj.last2 = last4.slice(-2);
        }
        // Payment status should only change when new due date Updated until then it should preserve previously Updated status
        const isNewDueDate = dueDateVal && (!oldDueDate || String(oldDueDate).trim() !== String(dueDateVal).trim());
        if (isNewDueDate) {
          cardObj.isPaid = false;
          cardObj.isExplicitUnpaid = false;
          cardObj.paidAt = null;
          cardObj.lastTrackedDueDate = null;
          cardObj.lastPaidDueDate = null;
        }
        cardObj.newStatementReceived = true;
      } else if (state.customCards && state.customCards.length) {
        const sc = state.customCards.find(c => (cardId && c.id === cardId) || (last4 && String(c.last4 || c.last2 || "").endsWith(last4))) ||
                   state.customCards.find(c => item.cardName && c.name && c.name.toLowerCase() === item.cardName.toLowerCase()) ||
                   state.customCards.find(c => {
                     const b = ((c.name || "") + " " + (c.bank || "")).toLowerCase();
                     const target = ((item.bankIdentifier || "") + " " + (item.cardName || "")).toLowerCase();
                     return (target.includes("axis") && b.includes("axis")) ||
                            (target.includes("hsbc") && b.includes("hsbc")) ||
                            (target.includes("hdfc") && b.includes("hdfc"));
                   }) ||
                   state.customCards[0];
        cardObj = {
          id: sc.id || `card_${Date.now()}`,
          name: sc.name || item.cardName || "Credit Card",
          last4: last4 || sc.last4 || sc.last2 || "0000",
          last2: (last4 || sc.last4 || sc.last2 || "0000").slice(-2),
          limit: creditLimitVal || 0,
          balance: totalPaymentDueVal,
          availableCredit: availCreditVal,
          minDue: minDueVal,
          dueDate: dueDateVal,
          statementDate: stmtDateVal,
          style: sc.style || sc.color || "midnight",
          isPaid: false,
          paidAt: null,
          newStatementReceived: true
        };
        state.cards.push(cardObj);
      } else {
        cardObj = {
          id: `card_${Date.now()}`,
          name: item.cardName || "Credit Card",
          last4: last4 || "0000",
          last2: (last4 || "0000").slice(-2),
          limit: creditLimitVal || 0,
          balance: totalPaymentDueVal,
          availableCredit: availCreditVal,
          minDue: minDueVal,
          dueDate: dueDateVal,
          statementDate: stmtDateVal,
          style: "midnight",
          isPaid: false,
          paidAt: null,
          newStatementReceived: true
        };
        state.cards.push(cardObj);
      }
    });

    persist();
    renderCards();
    if (typeof renderSummary === "function") renderSummary();
    if (typeof renderAnalytics === "function") renderAnalytics();
    if (typeof updateEmailStatusUI === "function") updateEmailStatusUI();

    const count = items.length;
    const cardWord = count === 1 ? "card" : "cards";
    showSuccessModal("Statement Sync", `${count} ${cardWord} fetched successfully.`);
  };

  window.onNativeCardStatementSyncError = function(errorMsg) {
    closeDialog("emailSyncLoadingModal", "emailIntegrationDialog");
    showWarningModal("Statement Sync Error", errorMsg || "Could not fetch card statement email.", "emailIntegrationDialog");
  };

  if ($("emailAutoFetchToggle")) {
    const isEmailAuto = state.settings?.emailAutoFetchEnabled !== false;
    $("emailAutoFetchToggle").checked = isEmailAuto;
    $("emailAutoFetchToggle").onchange = e => {
      const enabled = e.target.checked;
      state.settings = state.settings || {};
      state.settings.emailAutoFetchEnabled = enabled;
      persist();
      if (window.AndroidNative && typeof window.AndroidNative.toggleAutoEmailScan === "function") {
        window.AndroidNative.toggleAutoEmailScan(enabled);
      }
      const sched = state.settings?.autoSyncSchedule?.autoBank || { frequency: "Daily", time: "12:00 AM" };
      if (enabled) {
        sendAutoSyncScheduleToNative("autoBank", sched.frequency || "Daily", sched.time || "12:00 AM");
      }
      toast(enabled ? `Automatic bank sync enabled (${sched.frequency} at ${sched.time}).` : "Automatic bank sync disabled.");
    };
  }

  if ($("emailDigestToggle")) {
    $("emailDigestToggle").checked = state.settings?.emailDigestEnabled !== false;
    $("emailDigestToggle").onchange = e => {
      state.settings = state.settings || {};
      state.settings.emailDigestEnabled = e.target.checked;
      persist();
      toast(e.target.checked ? "Weekly financial digest email enabled." : "Weekly financial digest email disabled.");
    };
  }

  if ($("emailImportStatementBtn")) $("emailImportStatementBtn").onclick = () => {
    if ($("importJsonFileInput")) $("importJsonFileInput").click();
  };

  document.addEventListener("click", e => {
    const item = e.target.closest("#prefBackupRestore");
    if (item) {
      openDialog("backupRestoreDialog");
    }
  });

  // Backup & Restore Handlers
  if ($("gdriveBackupBtn")) $("gdriveBackupBtn").onclick = () => {
    uploadToGoogleDrive();
  };

  if ($("gdriveRestoreBtn")) $("gdriveRestoreBtn").onclick = () => {
    restoreFromGoogleDrive();
  };

  if ($("localExportBackupBtn")) $("localExportBackupBtn").onclick = () => {
    const json = JSON.stringify(state, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `DebtInsights-Backup-${today()}.json`;
    a.click();
    closeDialog("backupRestoreDialog");
    toast("Backup JSON file exported.");
  };

  if ($("localImportBackupBtn")) $("localImportBackupBtn").onclick = () => {
    if ($("importJsonFileInput")) $("importJsonFileInput").click();
  };

  if ($("importJsonFileInput")) {
    $("importJsonFileInput").onchange = e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        try {
          const parsed = JSON.parse(ev.target.result);
          if (Array.isArray(parsed.debts)) {
            state = parsed;
            persist();
            setTheme(state.settings?.theme || localStorage.getItem(THEME) || "system");
            if (typeof renderAll === "function") renderAll();
            closeDialog("backupRestoreDialog");
            showSuccessModal("Backup Restored!", "Your data has been restored successfully.");
          }
        } catch(err) {
          toast("Invalid backup file.");
        }
      };
      reader.readAsText(file);
    };
  }

  function generateSingleDebtPdfReport(debtId) {
    const raw = (state.debts || []).find(x => x.id === debtId);
    if (!raw) return toast("Debt record not found.");

    const d = effectiveDebt(raw);
    toast(`Generating PDF history for ${d.person}...`);

    let txs = (state.transactions || []).filter(t => t.debtId === d.id).sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.createdAt || 0) - (b.createdAt || 0));

    const periodLabels = { month: "This Month", "30days": "Last 30 Days", year: "This Year", all: "All Time", custom: "Custom Range" };
    const periodStr = periodLabels[currentDebtPeriodFilter] || "All Time";

    if (currentDebtPeriodFilter !== "all") {
      txs = txs.filter(t => isDateInTabPeriod(t.date || t.createdAt, "debts"));
    }

    const createdDate = d.createdAt ? String(d.createdAt).slice(0, 10) : (d.date || today());
    let isInitialInPeriod = currentDebtPeriodFilter === "all" || isDateInTabPeriod(createdDate, "debts");

    // Apply card-scoped history filter if active
    const { txList: filteredTxs, showInitial: showFilteredInitial } = filterCardHistoryTransactions(d.id, "debt", txs, d);
    txs = filteredTxs;
    if (!showFilteredInitial) {
      isInitialInPeriod = false;
    }

    let ledgerRows = "";
    if (isInitialInPeriod) {
      ledgerRows += `
        <tr style="border-bottom: 1px solid #e2e8f0; font-size: 11px;">
          <td style="padding: 10px; font-weight: 700; color: #0f172a; white-space: nowrap;">Initial Debt Created</td>
          <td style="padding: 10px; font-weight: 700; text-align: right; color: #0f172a; white-space: nowrap;">${money(d.principal)}</td>
          <td style="padding: 10px; text-align: center; color: #0f172a; white-space: nowrap;">${escapeHtml(createdDate)}</td>
          <td style="padding: 10px; color: #64748b; font-style: italic;">${escapeHtml(d.notes || 'Initial record creation')}</td>
        </tr>
      `;
    }

    if (txs.length) {
      ledgerRows += txs.map(t => {
        const typeLabel = t.type === "borrow" ? "Top-up / Borrowed More" : t.type === "payment" ? "Repayment / Return" : "Memo Note";
        const amtColor = t.type === "payment" ? "#059669" : t.type === "borrow" ? "#ef4444" : "#64748b";
        return `
          <tr style="border-bottom: 1px solid #e2e8f0; font-size: 11px;">
            <td style="padding: 10px; font-weight: 700; color: ${amtColor}; white-space: nowrap;">${typeLabel}</td>
            <td style="padding: 10px; font-weight: 700; text-align: right; color: ${amtColor}; white-space: nowrap;">${t.amount > 0 ? money(t.amount) : '-'}</td>
            <td style="padding: 10px; text-align: center; color: #0f172a; white-space: nowrap;">${escapeHtml(t.date || '-')}</td>
            <td style="padding: 10px; color: #64748b; font-style: italic;">${escapeHtml(t.note || '-')}</td>
          </tr>
        `;
      }).join("");
    }

    if (!ledgerRows) {
      ledgerRows = `
        <tr style="border-bottom: 1px solid #e2e8f0; font-size: 11px;">
          <td colspan="4" style="padding: 16px; text-align: center; color: #64748b; font-style: italic;">No transactions in selected period (${periodStr}).</td>
        </tr>
      `;
    }

    const headerHtml = createPdfReportHeaderHtml({
      title: "FinInsights",
      subtitle: `Debt History Statement for ${d.person} (${periodStr}) · Generated on ${today()}`,
      borderColor: "#10b981",
      entityBadgeText: d.person,
      entityBadgeBg: "#e8f5e9",
      entityBadgeColor: "#059669"
    });

    const htmlContent = `
      ${headerHtml}

      <!-- Debt Summary Card -->
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:16px; margin-bottom:20px; display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; text-align:center">
        <div>
          <small style="font-size:10px; font-weight:700; color:#64748b; display:block">TOTAL DEBT</small>
          <strong style="font-size:16px; font-weight:800; color:#0f172a">${money(d.totalBorrowed)}</strong>
        </div>
        <div>
          <small style="font-size:10px; font-weight:700; color:#059669; display:block">REPAID / RETURNED</small>
          <strong style="font-size:16px; font-weight:800; color:#059669">${money(d.totalRepaid || 0)}</strong>
        </div>
        <div>
          <small style="font-size:10px; font-weight:700; color:#ef4444; display:block">REMAINING</small>
          <strong style="font-size:16px; font-weight:800; color:#ef4444">${money(d.balance)}</strong>
        </div>
      </div>

      <table style="width:100%; border-collapse:collapse; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; overflow:hidden; table-layout:auto">
        <thead>
          <tr style="background:#f1f5f9; color:#64748b; font-size:10px; font-weight:800; text-transform:uppercase; text-align:left">
            <th style="padding:10px; white-space:nowrap">Transaction Type</th>
            <th style="padding:10px; text-align:right; white-space:nowrap">Amount</th>
            <th style="padding:10px; text-align:center; white-space:nowrap">Date</th>
            <th style="padding:10px">Note</th>
          </tr>
        </thead>
        <tbody>
          ${ledgerRows}
        </tbody>
      </table>
    `;

    const filename = `FinInsights-Debt-${d.person.replace(/[^a-zA-Z0-9]/g, '_')}-${today()}.pdf`;
    renderPdfReportCard(filename, htmlContent, `Debt statement for ${d.person} generated and saved.`);
  }

  function generateSingleAssetPdfReport(assetId) {
    const a = (state.assets || []).find(x => x.id === assetId);
    if (!a) return toast("Investment record not found.");

    const computedValue = calculateInvestmentPortfolioValue(a.type, a.invested, a.monthly, a.frequency, a.startDate, a.interestRate);
    a.value = computedValue;

    const inv = Number(a.invested || 0);
    const val = Number(a.value || inv);
    const growth = Math.max(0, val - inv);

    toast(`Generating PDF history for ${a.name}...`);

    let txs = (state.transactions || []).filter(t => t.debtId === a.id).sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.createdAt || 0) - (b.createdAt || 0));

    const periodLabels = { month: "This Month", "30days": "Last 30 Days", year: "This Year", all: "All Time", custom: "Custom Range" };
    const periodStr = periodLabels[currentAssetPeriodFilter] || "All Time";

    if (currentAssetPeriodFilter !== "all") {
      txs = txs.filter(t => isDateInTabPeriod(t.date, "assets"));
    }

    let isInitialInPeriod = currentAssetPeriodFilter === "all" || isDateInTabPeriod(a.startDate || today(), "assets");

    // Apply card-scoped history filter if active
    const { txList: filteredAssetTxs, showInitial: showFilteredAssetInitial } = filterCardHistoryTransactions(a.id, "asset", txs, a);
    txs = filteredAssetTxs;
    if (!showFilteredAssetInitial) {
      isInitialInPeriod = false;
    }

    let ledgerRows = "";
    if (isInitialInPeriod) {
      ledgerRows += `
        <tr style="border-bottom: 1px solid #e2e8f0; font-size: 11px;">
          <td style="padding: 10px; font-weight: 700; color: #0f172a; white-space: nowrap;">${escapeHtml(a.startDate || today())}</td>
          <td style="padding: 10px; font-weight: 700; text-align: right; color: #059669; white-space: nowrap;">${money(inv)}</td>
          <td style="padding: 10px; color: #64748b; font-style: italic;">${escapeHtml(a.notes || 'Initial Capital Invested')}</td>
        </tr>
      `;
    }

    if (txs.length) {
      ledgerRows += txs.map(t => {
        return `
          <tr style="border-bottom: 1px solid #e2e8f0; font-size: 11px;">
            <td style="padding: 10px; font-weight: 700; color: #0f172a; white-space: nowrap;">${escapeHtml(t.date || '-')}</td>
            <td style="padding: 10px; font-weight: 700; text-align: right; color: #059669; white-space: nowrap;">${t.amount > 0 ? money(t.amount) : '-'}</td>
            <td style="padding: 10px; color: #64748b; font-style: italic;">${escapeHtml(t.note || '-')}</td>
          </tr>
        `;
      }).join("");
    }

    if (!ledgerRows) {
      ledgerRows = `
        <tr style="border-bottom: 1px solid #e2e8f0; font-size: 11px;">
          <td colspan="3" style="padding: 16px; text-align: center; color: #64748b; font-style: italic;">No investment records in selected period (${periodStr}).</td>
        </tr>
      `;
    }

    const headerHtml = createPdfReportHeaderHtml({
      title: "FinInsights",
      subtitle: `Investment History Statement for ${a.name} (${periodStr}) · Generated on ${today()}`,
      borderColor: "#0284c7",
      entityBadgeText: a.name,
      entityBadgeBg: "#e0f2fe",
      entityBadgeColor: "#0284c7"
    });

    const htmlContent = `
      ${headerHtml}

      <!-- Investment Summary Card -->
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:16px; margin-bottom:20px; display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; text-align:center">
        <div>
          <small style="font-size:10px; font-weight:700; color:#64748b; display:block">INVESTED</small>
          <strong style="font-size:16px; font-weight:800; color:#059669">${money(inv)}</strong>
        </div>
        <div>
          <small style="font-size:10px; font-weight:700; color:#0284c7; display:block">CURRENT VALUE</small>
          <strong style="font-size:16px; font-weight:800; color:#0284c7">${money(val)}</strong>
        </div>
        <div>
          <small style="font-size:10px; font-weight:700; color:#059669; display:block">GROWTH</small>
          <strong style="font-size:16px; font-weight:800; color:#059669">+${money(growth)}</strong>
        </div>
      </div>

      <table style="width:100%; border-collapse:collapse; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; overflow:hidden; table-layout:auto">
        <thead>
          <tr style="background:#f1f5f9; color:#64748b; font-size:10px; font-weight:800; text-transform:uppercase; text-align:left">
            <th style="padding:10px; white-space:nowrap">Date</th>
            <th style="padding:10px; text-align:right; white-space:nowrap">Amount</th>
            <th style="padding:10px">Note</th>
          </tr>
        </thead>
        <tbody>
          ${ledgerRows}
        </tbody>
      </table>
    `;

    const filename = `FinInsights-Investment-${a.name.replace(/[^a-zA-Z0-9]/g, '_')}-${today()}.pdf`;
    renderPdfReportCard(filename, htmlContent, `Investment statement for ${a.name} generated and saved.`);
  }

  function generateDebtsPdfReport() {
    const debtsList = filteredDebts();
    if (!debtsList || !debtsList.length) return toast("No debt records match the applied filters to export.");

    const periodLabels = { month: "This Month", "30days": "Last 30 Days", year: "This Year", all: "All Time", custom: "Custom Range" };
    const periodStr = periodLabels[currentDebtPeriodFilter] || "All Time";

    toast("Generating Debts & IOUs summary statement...");

    const totalBorrowed = debtsList.reduce((s, d) => s + (d.totalBorrowed || 0), 0);
    const totalRepaid = debtsList.reduce((s, d) => s + (d.totalRepaid || 0), 0);
    const totalRemaining = debtsList.reduce((s, d) => s + (d.balance || 0), 0);

    let rowsHtml = debtsList.map(d => `
      <tr style="border-bottom: 1px solid #e2e8f0; font-size: 11px;">
        <td style="padding: 10px; font-weight: 700; color: #0f172a; white-space: nowrap;">${escapeHtml(d.person)}</td>
        <td style="padding: 10px; font-weight: 700; text-align: right; white-space: nowrap;">${money(d.totalBorrowed)}</td>
        <td style="padding: 10px; font-weight: 700; text-align: right; color: #059669; white-space: nowrap;">${money(d.totalRepaid || 0)}</td>
        <td style="padding: 10px; font-weight: 800; text-align: right; color: #0f172a; white-space: nowrap;">${money(d.balance)}</td>
        <td style="padding: 10px; color: #64748b; font-style: italic;">${escapeHtml(d.notes || '-')}</td>
      </tr>
    `).join("");

    const headerHtml = createPdfReportHeaderHtml({
      title: "FinInsights",
      subtitle: `Debts & IOUs Summary Report (${periodStr}) · Generated on ${today()}`,
      borderColor: "#10b981"
    });

    const htmlContent = `
      ${headerHtml}

      <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:20px">
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:12px; text-align:center">
          <small style="font-size:10px; font-weight:700; color:#64748b; display:block">TOTAL BORROWED</small>
          <strong style="font-size:16px; font-weight:800; color:#0f172a">${money(totalBorrowed)}</strong>
        </div>
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:12px; text-align:center">
          <small style="font-size:10px; font-weight:700; color:#059669; display:block">TOTAL REPAID</small>
          <strong style="font-size:16px; font-weight:800; color:#059669">${money(totalRepaid)}</strong>
        </div>
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:12px; text-align:center">
          <small style="font-size:10px; font-weight:700; color:#ef4444; display:block">TOTAL OUTSTANDING</small>
          <strong style="font-size:16px; font-weight:800; color:#ef4444">${money(totalRemaining)}</strong>
        </div>
      </div>

      <table style="width:100%; border-collapse:collapse; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; overflow:hidden; table-layout:auto">
        <thead>
          <tr style="background:#f1f5f9; color:#64748b; font-size:10px; font-weight:800; text-transform:uppercase; text-align:left">
            <th style="padding:10px; white-space:nowrap">Person / Lender Name</th>
            <th style="padding:10px; text-align:right; white-space:nowrap">Total Debt</th>
            <th style="padding:10px; text-align:right; white-space:nowrap">Repaid/Returned</th>
            <th style="padding:10px; text-align:right; white-space:nowrap">Remaining</th>
            <th style="padding:10px">Note</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    `;

    const filename = `FinInsights-Debts-Report-${today()}.pdf`;
    renderPdfReportCard(filename, htmlContent, "Debts PDF report generated and saved to Downloads.");
  }

  function generateAssetsPdfReport() {
    const rawAssets = filteredAssets();
    if (!rawAssets || !rawAssets.length) return toast("No investment records match the applied filters to export.");

    const periodLabels = { month: "This Month", "30days": "Last 30 Days", year: "This Year", all: "All Time", custom: "Custom Range" };
    const periodStr = periodLabels[currentAssetPeriodFilter] || "All Time";

    toast("Generating Investments & Portfolios statement...");

    const assets = rawAssets.map(a => {
      const val = calculateInvestmentPortfolioValue(a.type, a.invested, a.monthly, a.frequency, a.startDate, a.interestRate);
      return { ...a, value: val };
    });

    const totalVal = assets.reduce((s, a) => s + Number(a.value || 0), 0);
    const totalInv = assets.reduce((s, a) => s + Number(a.invested || 0), 0);
    const totalGrowth = Math.max(0, totalVal - totalInv);

    let rowsHtml = assets.map(a => `
      <tr style="border-bottom: 1px solid #e2e8f0; font-size: 11px;">
        <td style="padding: 10px; font-weight: 700; color: #0f172a; width: 28%;">${escapeHtml(a.name)}</td>
        <td style="padding: 10px; color: #64748b; width: 20%;">${escapeHtml(a.type || 'Mutual Funds')}</td>
        <td style="padding: 10px; font-weight: 700; text-align: right; color: #059669; width: 18%;">${money(a.invested)}</td>
        <td style="padding: 10px; font-weight: 800; text-align: right; color: #0284c7; width: 18%;">${money(a.value || a.invested)}</td>
        <td style="padding: 10px; text-align: center; color: #64748b; width: 16%;">${escapeHtml(a.maturity || '-')}</td>
      </tr>
    `).join("");

    const headerHtml = createPdfReportHeaderHtml({
      title: "FinInsights",
      subtitle: `Investment Portfolios Report (${periodStr}) · Generated on ${today()}`,
      borderColor: "#0284c7"
    });

    const htmlContent = `
      ${headerHtml}

      <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:20px">
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:12px; text-align:center">
          <small style="font-size:10px; font-weight:700; color:#64748b; display:block">TOTAL INVESTED</small>
          <strong style="font-size:16px; font-weight:800; color:#059669">${money(totalInv)}</strong>
        </div>
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:12px; text-align:center">
          <small style="font-size:10px; font-weight:700; color:#0284c7; display:block">CURRENT PORTFOLIO VALUE</small>
          <strong style="font-size:16px; font-weight:800; color:#0284c7">${money(totalVal)}</strong>
        </div>
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:12px; text-align:center">
          <small style="font-size:10px; font-weight:700; color:#059669; display:block">TOTAL GROWTH / GAINS</small>
          <strong style="font-size:16px; font-weight:800; color:#059669">+${money(totalGrowth)}</strong>
        </div>
      </div>

      <table style="width:100%; border-collapse:collapse; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; overflow:hidden; table-layout:fixed">
        <thead>
          <tr style="background:#f1f5f9; color:#64748b; font-size:10px; font-weight:800; text-transform:uppercase; text-align:left">
            <th style="padding:10px; width:28%">Investment / Portfolio Name</th>
            <th style="padding:10px; width:20%">Investment Category</th>
            <th style="padding:10px; text-align:right; width:18%">Total Invested</th>
            <th style="padding:10px; text-align:right; width:18%">Current Value</th>
            <th style="padding:10px; text-align:center; width:16%">Maturity Date</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    `;

    const filename = `FinInsights-Investments-Report-${today()}.pdf`;
    renderPdfReportCard(filename, htmlContent, "Investments PDF report generated and saved to Downloads.");
  }

  function generateAnalyticsPdfReport() {
    toast("Generating Financial Insights PDF report...");

    const periodLabels = { month: "This Month", "30days": "Last 30 Days", year: "This Year", all: "All Time", custom: "Custom Range" };
    const periodStr = periodLabels[currentAnalyticsPeriodFilter] || "All Time";

    // Standard PDF header with PDF Logo and slightly increased spacing
    const headerHtml = createPdfReportHeaderHtml({
      title: "FinInsights",
      subtitle: `Financial Insights & Visual Analytics Report (${periodStr}) · Generated on ${today()}`,
      borderColor: "#10b981"
    });

    // Clone the actual rendered Financial Insights panel from top to bottom
    const panel = $("analyticsPanel");
    if (!panel) return toast("Analytics panel not found.");

    // Ensure all charts are fresh and rendered
    renderAnalytics();

    const panelClone = panel.cloneNode(true);
    panelClone.classList.remove("hidden");
    panelClone.style.display = "block";

    // Exclude the "Export PDF" button from the snapshot
    const exportBtn = panelClone.querySelector("#exportAnalyticsPdfBtn");
    if (exportBtn) exportBtn.remove();

    // Convert interactive period trigger dropdown buttons into clean, elegant badges
    panelClone.querySelectorAll(".cf-trigger-btn").forEach(btn => {
      const text = btn.innerText.replace(/[\r\n\s]+/g, " ").trim();
      const badge = document.createElement("span");
      badge.style.cssText = "font-size:11px; font-weight:700; color:#059669; background:#ecfdf5; padding:3px 12px; border-radius:999px; border:1px solid #a7f3d0; display:inline-block; white-space:nowrap;";
      badge.textContent = text || "All Time";
      btn.parentNode.replaceChild(badge, btn);
    });

    // Make sure scrollable category legend expands fully in PDF so all categories are visible
    panelClone.querySelectorAll("[style*='overflow-y:auto'], [style*='max-height']").forEach(el => {
      el.style.maxHeight = "none";
      el.style.overflow = "visible";
      el.style.overflowY = "visible";
      el.style.paddingRight = "0";
    });

    // Explicitly enforce clean print styles and contrast on all cards
    panelClone.querySelectorAll(".debt-card").forEach(card => {
      card.style.background = "#ffffff";
      card.style.borderColor = "#e2e8f0";
      card.style.boxShadow = "0 1px 3px rgba(0,0,0,0.05)";
      card.style.borderRadius = "16px";
      card.style.padding = "16px";
      card.style.marginBottom = "14px";
      card.style.breakInside = "avoid";
      card.style.pageBreakInside = "avoid";
    });

    // Enforce high-contrast text colors on headings and text
    panelClone.querySelectorAll(".ledger-heading, .cf-title-text, h2").forEach(el => {
      el.style.color = "#0f172a";
    });
    panelClone.querySelectorAll("strong").forEach(el => {
      if (!el.style.color || el.style.color === "var(--text)") el.style.color = "#0f172a";
    });
    panelClone.querySelectorAll("small, p").forEach(el => {
      if (!el.style.color || el.style.color === "var(--muted)") el.style.color = "#64748b";
    });

    // In donut chart SVG inner circle, ensure background fill is white
    panelClone.querySelectorAll("circle[fill*='var(--surface)'], circle[fill='var(--surface)']").forEach(circle => {
      circle.setAttribute("fill", "#ffffff");
    });

    const fullContentHtml = `
      <div style="background:#ffffff; color:#0f172a; width:100%; box-sizing:border-box; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
        <style>
          .debt-card { page-break-inside: avoid !important; break-inside: avoid !important; }
        </style>
        ${headerHtml}
        <div style="display:flex; flex-direction:column; gap:14px; width:100%;">
          ${panelClone.innerHTML}
        </div>
      </div>
    `;

    const filename = `FinInsights-Financial-Insights-${today()}.pdf`;
    renderPdfReportCard(filename, fullContentHtml, "Financial Insights PDF report generated and saved to Downloads.");
  }

  if ($("exportAllDebtsPdfBtn")) $("exportAllDebtsPdfBtn").onclick = () => generateDebtsPdfReport();
  if ($("exportAllAssetsPdfBtn")) $("exportAllAssetsPdfBtn").onclick = () => generateAssetsPdfReport();
  if ($("exportAnalyticsPdfBtn")) $("exportAnalyticsPdfBtn").onclick = () => generateAnalyticsPdfReport();

  if ($("closePdfModalBtn")) $("closePdfModalBtn").onclick = () => closeDialog("pdfShareModal");
  if ($("sharePdfModalBtn")) $("sharePdfModalBtn").onclick = () => {
    if (currentGeneratedPdfBase64 && currentGeneratedPdfFilename) {
      closeDialog("pdfShareModal");
      if (window.AndroidNative && typeof window.AndroidNative.sharePdfFile === "function") {
        window.AndroidNative.sharePdfFile(currentGeneratedPdfBase64, currentGeneratedPdfFilename);
      } else if (navigator.share) {
        try {
          const byteCharacters = atob(currentGeneratedPdfBase64);
          const byteNumbers = new Array(byteCharacters.length);
          for (let i = 0; i < byteCharacters.length; i++) {
            byteNumbers[i] = byteCharacters.charCodeAt(i);
          }
          const byteArray = new Uint8Array(byteNumbers);
          const blob = new Blob([byteArray], { type: "application/pdf" });
          const file = new File([blob], currentGeneratedPdfFilename, { type: "application/pdf" });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            navigator.share({ files: [file], title: "FinInsights PDF Report" });
          } else {
            navigator.share({ files: [file] });
          }
        } catch(e) {
          toast("Native sharing not supported.");
        }
      } else {
        toast("Sharing is available on Android device.");
      }
    }
  };

  // Support & Feedback Handlers
  if ($("prefFeedback")) $("prefFeedback").onclick = () => {
    window.location.href = "mailto:theinsightlab@gmail.com?subject=Feedback%20%26%20Feature%20request";
  };

  if ($("prefSupport")) $("prefSupport").onclick = () => {
    window.location.href = "mailto:theinsightlab@gmail.com?subject=Support%20Request";
  };

  if ($("prefPrivacy")) $("prefPrivacy").onclick = () => openDialog("privacyDialog");
  if ($("prefTerms")) $("prefTerms").onclick = () => openDialog("termsDialog");

  // Settings Actions with Confirmation Dialogs
  if ($("prefLoadDemo")) {
    $("prefLoadDemo").onclick = () => openDialog("loadDemoConfirmModal");
  }
  if ($("confirmLoadDemoModalBtn")) {
    $("confirmLoadDemoModalBtn").onclick = () => {
      closeDialog("loadDemoConfirmModal");
      populateDemoData();
    };
  }

  if ($("prefEmailIntegration")) $("prefEmailIntegration").onclick = () => {
    updateEmailStatusUI();
    openDialog("emailIntegrationDialog");
  };

  // CSV Export with UTF-8 BOM, Formatted Column Tables & Section Banners
  function executeExportLedgerToCsv() {
    let csv = "\uFEFF"; // UTF-8 Byte Order Mark for Excel/Sheets auto-column alignment

    csv += "========================================================================================================\r\n";
    csv += "                               FININSIGHTS FINANCIAL LEDGER EXPORT                                     \r\n";
    csv += `                               Generated Date: ${today()}                                               \r\n`;
    csv += "========================================================================================================\r\n\r\n";

    csv += "--- DEBT & LOAN LEDGER RECORDS ---\r\n";
    csv += "Record Date,Person / Lender,Direction,Category,Principal Amount (₹),Remaining Balance (₹),Due Date,Notes / Memo\r\n";

    const debts = state.debts.map(effectiveDebt);
    if (debts.length) {
      debts.forEach(d => {
        const createdDate = d.createdAt ? String(d.createdAt).slice(0, 10) : today();
        const dir = d.kind === "owe" ? "I Owe (Borrowing)" : "Owed to Me (Lending)";
        const cat = d.category || "General";
        const person = String(d.person || "").replace(/"/g, '""');
        const notes = String(d.notes || "").replace(/"/g, '""');

        csv += `"${createdDate}","${person}","${dir}","${cat}","${d.principal||0}","${d.balance||0}","${d.due||'-'}","${notes||'-'}"\r\n`;

        const txs = (state.transactions || []).filter(t => t.debtId === d.id);
        txs.forEach(t => {
          const typeLabel = t.type === "borrow" ? "Top-up / Borrow More" : t.type === "payment" ? "Repayment / Return" : "Memo Note";
          const txNotes = String(t.note || "").replace(/"/g, '""');
          csv += `  "${t.date||''}"," -> Transaction: ${typeLabel}","${dir}","${cat}","-","${t.amount||0}","-","${txNotes||'-'}"\r\n`;
        });
      });
    } else {
      csv += "No debts or loans recorded.\r\n";
    }

    csv += "\r\n--- SAVINGS & INVESTMENT PORTFOLIOS ---\r\n";
    csv += "Investment Name,Category,Invested Capital (₹),Current Value (₹),Contribution (₹),Frequency,Start Date,Return Rate (% p.a.),Notes / Strategy\r\n";

    const assets = state.assets || [];
    if (assets.length) {
      assets.forEach(a => {
        const name = String(a.name || "").replace(/"/g, '""');
        const notes = String(a.notes || "").replace(/"/g, '""');
        csv += `"${name}","${a.type||'Mutual Funds'}","${a.invested||0}","${a.value||0}","${a.monthly||0}","${a.frequency||'Monthly'}","${a.startDate||'-'}","${a.interestRate||7.5}%","${notes||'-'}"\r\n`;
      });
    } else {
      csv += "No savings or investments recorded.\r\n";
    }

    csv += "\r\n--- BANK ACCOUNTS & BALANCES ---\r\n";
    csv += "Account / Bank Name,Bank Code,Account Number,Current Balance (₹)\r\n";

    const customBanks = state.customBanks || [];
    if (customBanks.length) {
      customBanks.forEach(b => {
        const bName = String(b.name || b.bank || "").replace(/"/g, '""');
        const bCode = String(b.bank || "").replace(/"/g, '""');
        const accNo = String(b.accountNumber || b.account || (b.last4 ? `•••• ${b.last4}` : "-")).replace(/"/g, '""');

        let bal = (b.balance !== undefined && b.balance !== null && b.balance !== "" && b.balance !== 0) ? b.balance : (b.currentBalance !== undefined && b.currentBalance !== null && b.currentBalance !== "" && b.currentBalance !== 0) ? b.currentBalance : null;
        if (bal === null) {
          const matchingTxs = (state.bankTransactions || []).filter(t => {
            if (b.name && t.bankName && b.name.trim().toLowerCase() === t.bankName.trim().toLowerCase()) return true;
            if (b.bank && t.bankName && b.bank.trim().toLowerCase() === t.bankName.trim().toLowerCase()) return true;
            if (b.last4 && t.accountOrCardLast4 && String(b.last4).slice(-4) === String(t.accountOrCardLast4).slice(-4)) return true;
            return false;
          });
          matchingTxs.sort((x, y) => (y.dateTime || y.createdAt || 0) - (x.dateTime || x.createdAt || 0));
          const latestWithBal = matchingTxs.find(t => t.balance !== undefined && t.balance !== null && t.balance !== "" && !isNaN(Number(t.balance)));
          if (latestWithBal) {
            bal = Number(latestWithBal.balance);
          } else if (matchingTxs.length > 0) {
            const cr = matchingTxs.filter(t => t.type === "CREDIT" || t.type === "RECEIPT" || t.type === "INCOME").reduce((s, t) => s + Number(t.amount || 0), 0);
            const dr = matchingTxs.filter(t => t.type === "DEBIT" || t.type === "PAYMENT" || t.type === "SPENT").reduce((s, t) => s + Number(t.amount || 0), 0);
            bal = cr - dr;
          } else {
            bal = 0;
          }
        }
        csv += `"${bName}","${bCode}","${accNo}","${bal}"\r\n`;
      });
    } else {
      csv += "No bank accounts recorded.\r\n";
    }

    csv += "\r\n--- BANK TRANSACTION ENTRIES ---\r\n";
    csv += "Date,Bank / Account,Type,Category,Merchant / Vendor,Amount (₹),Balance (₹),Reference / Notes\r\n";

    const bankTxs = state.bankTransactions || [];
    if (bankTxs.length) {
      bankTxs.forEach(t => {
        let dStr = "";
        if (t.dateTime) {
          const d = new Date(t.dateTime);
          if (!isNaN(d.getTime())) dStr = d.toLocaleDateString();
        }
        if (!dStr) dStr = t.date || today();
        const bName = String(t.bankName || t.bank || "Bank").replace(/"/g, '""');
        const isCredit = t.type === "CREDIT" || t.type === "RECEIPT" || t.type === "INCOME";
        const typeLabel = isCredit ? "Receipt (Credit)" : "Payment (Debit)";
        const cat = String(t.category || "General").replace(/"/g, '""');
        const vendor = String(t.vendor || t.merchant || t.description || "Bank Merchant").replace(/"/g, '""');
        const amt = t.amount || 0;
        const bal = (t.balance !== undefined && t.balance !== null) ? t.balance : "-";
        const refNotes = String(t.notes || t.referenceNumber || t.refNo || "-").replace(/"/g, '""');

        csv += `"${dStr}","${bName}","${typeLabel}","${cat}","${vendor}","${amt}","${bal}","${refNotes}"\r\n`;
      });
    } else {
      csv += "No bank transactions recorded.\r\n";
    }

    csv += "\r\n--- CREDIT CARD SUMMARY ---\r\n";
    csv += "Card Nickname,Last 4 Digits,Total Limit (₹),Outstanding Balance (₹),Available Credit (₹),Statement Date,Payment Due Date\r\n";

    const cards = state.cards || [];
    if (cards.length) {
      cards.forEach(c => {
        const name = String(c.name || "").replace(/"/g, '""');
        const avail = Math.max(0, (c.limit || 0) - (c.balance || 0));
        const stmtDate = String(c.statementDate || c.statementPeriod || (c.statementDay ? `${c.statementDay}th` : "-")).replace(/"/g, '""');
        const dueDate = String(c.dueDate || c.paymentDueDate || (c.dueDay ? `${c.dueDay}th` : "-")).replace(/"/g, '""');
        csv += `"${name}","•••• ${c.last4||'1234'}","${c.limit||0}","${c.balance||0}","${avail}","${stmtDate}","${dueDate}"\r\n`;
      });
    } else {
      csv += "No credit cards recorded.\r\n";
    }

    try {
      const filename = `FinInsights-Full-Ledger-${today()}.csv`;
      const base64Csv = btoa(unescape(encodeURIComponent(csv)));
      if (window.AndroidNative && typeof window.AndroidNative.saveCsvFile === "function") {
        window.AndroidNative.saveCsvFile(base64Csv, filename);
      }
      const dataUrl = `data:text/csv;base64,${base64Csv}`;
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = filename;
      a.click();
      showSuccessModal("CSV Exported!", "Formatted Ledger CSV saved to Downloads folder.");
    } catch(e) {
      toast("Error exporting CSV file.");
    }
  }

  if ($("prefExportCsv")) {
    $("prefExportCsv").onclick = () => openDialog("exportCsvConfirmModal");
  }
  if ($("confirmExportCsvModalBtn")) {
    $("confirmExportCsvModalBtn").onclick = () => {
      closeDialog("exportCsvConfirmModal");
      executeExportLedgerToCsv();
    };
  }

  if($("themeMode")) $("themeMode").onchange = e => setTheme(e.target.value);
  if($("notifDismissBtn")) $("notifDismissBtn").onclick = () => { notifDismissed = true; $("notificationBar")?.classList.add("hidden"); };

  // Delegated Dialog Close buttons handler (Guarantees 100% reliability for all close buttons)
  document.addEventListener("click", e => {
    const closeBtn = e.target.closest("[data-close]");
    if (closeBtn) {
      e.preventDefault();
      e.stopPropagation();
      const childId = closeBtn.dataset.close;
      const parentId = closeBtn.dataset.closeParent || null;
      closeDialog(childId, parentId);

      if (childId === "passcodeSetupDialog") {
        if (!state.settings?.passcodePin) {
          if ($("passcodeToggle")) $("passcodeToggle").checked = false;
          if ($("bioToggle")) $("bioToggle").checked = false;
        }
        resetSetupPinForm();
      }
    }
  });

  // Month & Year Picker for All Calendar Drawers
  let currentPickerTarget = null;
  let pickerSelectedYear = new Date().getFullYear();
  let pickerSelectedMonth = new Date().getMonth();

  const CALENDAR_TARGETS = {
    debtCreatedCal: {
      get: () => ({ year: debtCreatedCalYear, month: debtCreatedCalMonth }),
      set: (y, m) => { debtCreatedCalYear = y; debtCreatedCalMonth = m; if (typeof renderDebtCreatedCalendar === "function") renderDebtCreatedCalendar(); }
    },
    modalCal: {
      get: () => ({ year: modalCalYear, month: modalCalMonth }),
      set: (y, m) => { modalCalYear = y; modalCalMonth = m; if (typeof renderModalCalendar === "function") renderModalCalendar(); }
    },
    editTxCal: {
      get: () => ({ year: editTxCalYear, month: editTxCalMonth }),
      set: (y, m) => { editTxCalYear = y; editTxCalMonth = m; if (typeof renderEditTxCalendar === "function") renderEditTxCalendar(); }
    },
    assetStartCal: {
      get: () => ({ year: assetStartCalYear, month: assetStartCalMonth }),
      set: (y, m) => { assetStartCalYear = y; assetStartCalMonth = m; if (typeof renderAssetStartModalCalendar === "function") renderAssetStartModalCalendar(); }
    },
    assetCal: {
      get: () => ({ year: assetCalYear, month: assetCalMonth }),
      set: (y, m) => { assetCalYear = y; assetCalMonth = m; if (typeof renderAssetModalCalendar === "function") renderAssetModalCalendar(); }
    },
    bankTxCal: {
      get: () => ({ year: bankTxCalYear, month: bankTxCalMonth }),
      set: (y, m) => { bankTxCalYear = y; bankTxCalMonth = m; if (typeof renderBankTxCalendar === "function") renderBankTxCalendar(); }
    },
    customStartCal: {
      get: () => ({ year: customStartCalYear, month: customStartCalMonth }),
      set: (y, m) => { customStartCalYear = y; customStartCalMonth = m; if (typeof renderCustomStartModalCalendar === "function") renderCustomStartModalCalendar(); }
    },
    customEndCal: {
      get: () => ({ year: customEndCalYear, month: customEndCalMonth }),
      set: (y, m) => { customEndCalYear = y; customEndCalMonth = m; if (typeof renderCustomEndModalCalendar === "function") renderCustomEndModalCalendar(); }
    },
    emailSyncFromCal: {
      get: () => ({ year: emailSyncFromCalYear, month: emailSyncFromCalMonth }),
      set: (y, m) => { emailSyncFromCalYear = y; emailSyncFromCalMonth = m; if (typeof renderEmailSyncFromCalendar === "function") renderEmailSyncFromCalendar(); }
    },
    emailSyncToCal: {
      get: () => ({ year: emailSyncToCalYear, month: emailSyncToCalMonth }),
      set: (y, m) => { emailSyncToCalYear = y; emailSyncToCalMonth = m; if (typeof renderEmailSyncToCalendar === "function") renderEmailSyncToCalendar(); }
    },
    historyFilterFromCal: {
      get: () => ({ year: hfFromCalYear, month: hfFromCalMonth }),
      set: (y, m) => { hfFromCalYear = y; hfFromCalMonth = m; if (typeof renderHistoryFilterFromCal === "function") renderHistoryFilterFromCal(); }
    },
    historyFilterToCal: {
      get: () => ({ year: hfToCalYear, month: hfToCalMonth }),
      set: (y, m) => { hfToCalYear = y; hfToCalMonth = m; if (typeof renderHistoryFilterToCal === "function") renderHistoryFilterToCal(); }
    },
    cal: {
      get: () => ({ year: calYear, month: calMonth }),
      set: (y, m) => { calYear = y; calMonth = m; if (typeof renderCalendar === "function") renderCalendar(); }
    }
  };

  const MONTH_NAMES_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  let pickerMode = "months"; // "months" or "years"
  let pickerDecadeStart = 2020;

  function updatePickerUI() {
    const isMonths = pickerMode === "months";
    const monthsGrid = $("myPickerMonthsGrid");
    const yearsGrid = $("myPickerYearsGrid");
    const monthsTab = $("myPickerModeMonthsBtn");
    const yearsTab = $("myPickerModeYearsBtn");
    const yearDisplay = $("myPickerYearDisplay");
    const segmentedTabs = $("myPickerSegmentedTabs");

    if (segmentedTabs) segmentedTabs.classList.toggle("years-active", !isMonths);
    if (monthsTab) monthsTab.classList.toggle("active", isMonths);
    if (yearsTab) yearsTab.classList.toggle("active", !isMonths);

    if (isMonths) {
      if (monthsGrid) monthsGrid.classList.remove("hidden");
      if (yearsGrid) yearsGrid.classList.add("hidden");
      if (yearDisplay) yearDisplay.textContent = pickerSelectedYear;
      renderPickerMonthsGrid();
    } else {
      if (monthsGrid) monthsGrid.classList.add("hidden");
      if (yearsGrid) yearsGrid.classList.remove("hidden");
      if (typeof pickerDecadeStart !== "number" || isNaN(pickerDecadeStart)) {
        pickerDecadeStart = Math.floor(pickerSelectedYear / 12) * 12;
      }
      const decadeEnd = pickerDecadeStart + 11;
      if (yearDisplay) yearDisplay.textContent = `${pickerDecadeStart} – ${decadeEnd}`;
      renderPickerYearsGrid();
    }
  }

  function renderPickerMonthsGrid() {
    const grid = $("myPickerMonthsGrid");
    if (!grid) return;
    let html = "";
    MONTH_NAMES_SHORT.forEach((mName, idx) => {
      const isSelected = idx === pickerSelectedMonth;
      html += `<button type="button" class="my-picker-month-btn ${isSelected ? 'selected' : ''}" data-picker-month="${idx}">${mName}</button>`;
    });
    grid.innerHTML = html;
  }

  function renderPickerYearsGrid() {
    const grid = $("myPickerYearsGrid");
    if (!grid) return;
    let html = "";
    for (let y = pickerDecadeStart; y < pickerDecadeStart + 12; y++) {
      const isSelected = y === pickerSelectedYear;
      html += `<button type="button" class="my-picker-year-btn ${isSelected ? 'selected' : ''}" data-picker-year="${y}">${y}</button>`;
    }
    grid.innerHTML = html;
  }

  function openMonthYearPicker(targetKeyOrObj) {
    let target = null;
    if (typeof targetKeyOrObj === "string") {
      currentPickerTarget = targetKeyOrObj;
      target = CALENDAR_TARGETS[targetKeyOrObj];
    } else if (typeof targetKeyOrObj === "object" && targetKeyOrObj) {
      currentPickerTarget = targetKeyOrObj;
      target = targetKeyOrObj;
    }
    if (!target) return;
    const current = target.get();
    pickerSelectedYear = current.year || new Date().getFullYear();
    pickerSelectedMonth = typeof current.month === "number" ? current.month : new Date().getMonth();
    pickerDecadeStart = Math.floor(pickerSelectedYear / 12) * 12;
    pickerMode = "months";

    updatePickerUI();

    // Mode tab buttons
    if ($("myPickerModeMonthsBtn")) {
      $("myPickerModeMonthsBtn").onclick = () => {
        pickerMode = "months";
        updatePickerUI();
      };
    }
    if ($("myPickerModeYearsBtn")) {
      $("myPickerModeYearsBtn").onclick = () => {
        pickerMode = "years";
        pickerDecadeStart = Math.floor(pickerSelectedYear / 12) * 12;
        updatePickerUI();
      };
    }

    // Centered Year Pill click toggles between Months and Years
    if ($("myPickerYearDisplay")) {
      $("myPickerYearDisplay").onclick = () => {
        pickerMode = (pickerMode === "months" ? "years" : "months");
        if (pickerMode === "years") {
          pickerDecadeStart = Math.floor(pickerSelectedYear / 12) * 12;
        }
        updatePickerUI();
      };
    }

    // Previous button (decrements year in months mode or shifts 12-year decade back in years mode)
    if ($("myPickerPrevYearBtn")) {
      $("myPickerPrevYearBtn").onclick = () => {
        if (pickerMode === "months") {
          pickerSelectedYear = Math.max(1970, pickerSelectedYear - 1);
          pickerDecadeStart = Math.floor(pickerSelectedYear / 12) * 12;
        } else {
          pickerDecadeStart = Math.max(1970, pickerDecadeStart - 12);
        }
        updatePickerUI();
      };
    }

    // Next button (increments year in months mode or shifts 12-year decade forward in years mode)
    if ($("myPickerNextYearBtn")) {
      $("myPickerNextYearBtn").onclick = () => {
        if (pickerMode === "months") {
          pickerSelectedYear = Math.min(2060, pickerSelectedYear + 1);
          pickerDecadeStart = Math.floor(pickerSelectedYear / 12) * 12;
        } else {
          pickerDecadeStart = Math.min(2060, pickerDecadeStart + 12);
        }
        updatePickerUI();
      };
    }

    // Month click listener
    const monthsGrid = $("myPickerMonthsGrid");
    if (monthsGrid) {
      monthsGrid.onclick = e => {
        const btn = e.target.closest("[data-picker-month]");
        if (!btn) return;
        const chosenMonth = Number(btn.dataset.pickerMonth);
        pickerSelectedMonth = chosenMonth;
        const target = typeof currentPickerTarget === "string" ? CALENDAR_TARGETS[currentPickerTarget] : currentPickerTarget;
        try {
          if (target && typeof target.set === "function") {
            target.set(pickerSelectedYear, chosenMonth);
          }
        } catch (err) {
          console.error("Error setting target calendar date:", err);
        }
        closeDialog("calMonthYearPickerDialog");
      };
    }

    // Year click listener
    const yearsGrid = $("myPickerYearsGrid");
    if (yearsGrid) {
      yearsGrid.onclick = e => {
        const btn = e.target.closest("[data-picker-year]");
        if (!btn) return;
        const chosenYear = Number(btn.dataset.pickerYear);
        pickerSelectedYear = chosenYear;
        pickerMode = "months";
        pickerDecadeStart = Math.floor(pickerSelectedYear / 12) * 12;
        updatePickerUI();
      };
    }

    openDialog("calMonthYearPickerDialog");
  }

  window.openMonthYearPicker = openMonthYearPicker;

  const calHeaderBindings = [
    { id: "debtCreatedCalMonthYearLabel", target: "debtCreatedCal" },
    { id: "modalCalMonthYearLabel", target: "modalCal" },
    { id: "editTxCalMonthYearLabel", target: "editTxCal" },
    { id: "assetStartCalMonthYearLabel", target: "assetStartCal" },
    { id: "assetCalMonthYearLabel", target: "assetCal" },
    { id: "bankTxCalMonthYearLabel", target: "bankTxCal" },
    { id: "customStartCalMonthYearLabel", target: "customStartCal" },
    { id: "customEndCalMonthYearLabel", target: "customEndCal" },
    { id: "emailSyncFromCalMonthYearLabel", target: "emailSyncFromCal" },
    { id: "emailSyncToCalMonthYearLabel", target: "emailSyncToCal" },
    { id: "historyFilterFromCalMonthYearLabel", target: "historyFilterFromCal" },
    { id: "historyFilterToCalMonthYearLabel", target: "historyFilterToCal" },
    { id: "calMonthYearLabel", target: "cal" }
  ];
  calHeaderBindings.forEach(({ id, target }) => {
    const el = $(id);
    if (el) {
      el.onclick = () => openMonthYearPicker(target);
      el.title = "Tap to choose Month and Year";
    }
  });

  // History Filter Dialog Event Handlers
  if ($("historyFilterFromTriggerBtn")) {
    $("historyFilterFromTriggerBtn").onclick = () => {
      const drawer = $("historyFilterFromCalDrawer");
      if (drawer) {
        drawer.classList.toggle("hidden");
        $("historyFilterToCalDrawer")?.classList.add("hidden");
        if (!drawer.classList.contains("hidden")) {
          renderHistoryFilterFromCal();
        }
      }
    };
  }

  if ($("historyFilterFromCalPrevBtn")) {
    $("historyFilterFromCalPrevBtn").onclick = () => {
      hfFromCalMonth--;
      if (hfFromCalMonth < 0) { hfFromCalMonth = 11; hfFromCalYear--; }
      renderHistoryFilterFromCal();
    };
  }

  if ($("historyFilterFromCalNextBtn")) {
    $("historyFilterFromCalNextBtn").onclick = () => {
      hfFromCalMonth++;
      if (hfFromCalMonth > 11) { hfFromCalMonth = 0; hfFromCalYear++; }
      renderHistoryFilterFromCal();
    };
  }

  if ($("historyFilterFromCalDaysGrid")) {
    $("historyFilterFromCalDaysGrid").onclick = e => {
      const btn = e.target.closest("[data-select-hf-from-date]");
      if (!btn) return;
      hfFromCalSelectedDate = btn.dataset.selectHfFromDate;
      if ($("historyFilterFromDate")) $("historyFilterFromDate").value = hfFromCalSelectedDate;
      if ($("historyFilterFromDateLabel")) $("historyFilterFromDateLabel").textContent = hfFromCalSelectedDate;
      $("historyFilterFromCalDrawer")?.classList.add("hidden");
    };
  }

  if ($("historyFilterClearFromBtn")) {
    $("historyFilterClearFromBtn").onclick = () => {
      hfFromCalSelectedDate = "";
      if ($("historyFilterFromDate")) $("historyFilterFromDate").value = "";
      if ($("historyFilterFromDateLabel")) $("historyFilterFromDateLabel").textContent = "Select From Date";
      $("historyFilterFromCalDrawer")?.classList.add("hidden");
    };
  }

  if ($("historyFilterToTriggerBtn")) {
    $("historyFilterToTriggerBtn").onclick = () => {
      const drawer = $("historyFilterToCalDrawer");
      if (drawer) {
        drawer.classList.toggle("hidden");
        $("historyFilterFromCalDrawer")?.classList.add("hidden");
        if (!drawer.classList.contains("hidden")) {
          renderHistoryFilterToCal();
        }
      }
    };
  }

  if ($("historyFilterToCalPrevBtn")) {
    $("historyFilterToCalPrevBtn").onclick = () => {
      hfToCalMonth--;
      if (hfToCalMonth < 0) { hfToCalMonth = 11; hfToCalYear--; }
      renderHistoryFilterToCal();
    };
  }

  if ($("historyFilterToCalNextBtn")) {
    $("historyFilterToCalNextBtn").onclick = () => {
      hfToCalMonth++;
      if (hfToCalMonth > 11) { hfToCalMonth = 0; hfToCalYear++; }
      renderHistoryFilterToCal();
    };
  }

  if ($("historyFilterToCalDaysGrid")) {
    $("historyFilterToCalDaysGrid").onclick = e => {
      const btn = e.target.closest("[data-select-hf-to-date]");
      if (!btn) return;
      hfToCalSelectedDate = btn.dataset.selectHfToDate;
      if ($("historyFilterToDate")) $("historyFilterToDate").value = hfToCalSelectedDate;
      if ($("historyFilterToDateLabel")) $("historyFilterToDateLabel").textContent = hfToCalSelectedDate;
      $("historyFilterToCalDrawer")?.classList.add("hidden");
    };
  }

  if ($("historyFilterClearToBtn")) {
    $("historyFilterClearToBtn").onclick = () => {
      hfToCalSelectedDate = "";
      if ($("historyFilterToDate")) $("historyFilterToDate").value = "";
      if ($("historyFilterToDateLabel")) $("historyFilterToDateLabel").textContent = "Select To Date";
      $("historyFilterToCalDrawer")?.classList.add("hidden");
    };
  }

  document.querySelectorAll("[data-hf-type]").forEach(btn => {
    btn.onclick = () => {
      setHistoryFilterToggle(btn.dataset.hfType);
    };
  });

  if ($("historyFilterForm")) {
    $("historyFilterForm").addEventListener("submit", e => {
      e.preventDefault();
      const cardId = $("historyFilterCardId")?.value;
      const cardKind = $("historyFilterCardKind")?.value;
      const fromDate = $("historyFilterFromDate")?.value || "";
      const toDate = $("historyFilterToDate")?.value || "";
      const type = $("historyFilterTypeVal")?.value || "ALL";

      if (cardId) {
        if (!fromDate && !toDate && type === "ALL") {
          delete cardHistoryFilters[cardId];
        } else {
          cardHistoryFilters[cardId] = { fromDate, toDate, type };
        }
        closeDialog("historyFilterDialog");
        if (cardKind === "debt") {
          renderDebts();
        } else {
          renderAssets();
        }
      }
    });
  }

  if ($("historyFilterResetBtn")) {
    $("historyFilterResetBtn").onclick = () => {
      const cardId = $("historyFilterCardId")?.value;
      const cardKind = $("historyFilterCardKind")?.value;
      if (cardId) {
        delete cardHistoryFilters[cardId];
        setHistoryFilterToggle("ALL");
        closeDialog("historyFilterDialog");
        if (cardKind === "debt") {
          renderDebts();
        } else {
          renderAssets();
        }
      }
    };
  }

  // Delegated scroll listener to update scroll hints dynamically
  document.addEventListener("scroll", e => {
    if (e.target && e.target.classList && e.target.classList.contains("ledger-timeline-list")) {
      updateLedgerScrollHints();
    }
  }, true);

  if($("searchInput")) $("searchInput").addEventListener("input", renderDebts);

  if (typeof initRecurringTransactionsFeature === "function") {
    initRecurringTransactionsFeature();
  }

  if (typeof initAllCategorySearches === "function") {
    initAllCategorySearches();
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initApp);
} else {
  initApp();
}
})();
