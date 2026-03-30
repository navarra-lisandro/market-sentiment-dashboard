// ============================================================
// FACTOR DEFINITIONS
// ============================================================

// Street: auto-signal from data. normKey maps to macro state.
export const STREET_FACTORS = [
  { id: "yield10y", label: "10Y Yield Distance", desc: "📡 Auto from FRED", defaultWeight: 0.125, defaultSignal: 0, normKey: "yield10y", normDanger: 4.20, normMax: 5.00 },
  { id: "vix", label: "VIX Level", desc: "📡 Auto from FRED", defaultWeight: 0.125, defaultSignal: 0, normKey: "vix", normDanger: 25, normMax: 45 },
  { id: "hyOas", label: "HY OAS (Credit Spread)", desc: "📡 Auto from FRED", defaultWeight: 0.125, defaultSignal: 0, normKey: "hyOas", normDanger: 400, normMax: 700 },
  { id: "dix", label: "Dark Pool Index (DIX)", desc: "Manual — squeezemetrics.com", defaultWeight: 0.125, defaultSignal: -0.10, normKey: null },
];

// Navarra: manual signal, refKey maps to referenceData for context labels
export const NAVARRA_FACTORS = [
  { id: "cpi", label: "CPI Trajectory", desc: "Your inflation read", defaultWeight: 0.125, defaultSignal: 0.30, refKey: "cpi" },
  { id: "spDma", label: "S&P 500 DMA Position", desc: "Your trend read", defaultWeight: 0.125, defaultSignal: 0.20, refKey: "spDma" },
  { id: "geopolitical", label: "Geopolitical Risk", desc: "Always manual — your call", defaultWeight: 0.125, defaultSignal: 0.40, refKey: null },
  { id: "bnplStress", label: "BNPL Solvency Stress", desc: "Your credit read", defaultWeight: 0.125, defaultSignal: 0.25, refKey: "bnpl" },
];

export const ALL_FACTORS = [...STREET_FACTORS, ...NAVARRA_FACTORS];

export const DEFAULT_GLOBAL_FACTORS = Object.fromEntries(
  ALL_FACTORS.map((f) => [f.id, { weight: f.defaultWeight, signal: f.defaultSignal }])
);

// ============================================================
// WATCHLIST & BNPL DEFAULTS
// ============================================================

export const DEFAULT_WATCHLIST = [
  { ticker: "AAPL", class: "MAG7 / Hardware", limit: 230, account: "Roth IRA", yieldSens: "Medium", signal: "⚠️ Tariff Drag", factors: null },
  { ticker: "MSFT", class: "MAG7 / Cloud", limit: 375, account: "Roth IRA", yieldSens: "Medium", signal: "⚠️ Cloud CapEx", factors: null },
  { ticker: "GOOGL", class: "MAG7 / Search", limit: 280, account: "HSA", yieldSens: "Low-Med", signal: "⚠️ Ad Spend", factors: null },
  { ticker: "AMZN", class: "MAG7 / E-Comm", limit: 188, account: "Roth IRA", yieldSens: "Medium", signal: "⚠️ Consumer Stress", factors: null },
  { ticker: "META", class: "MAG7 / Social", limit: 585, account: "Roth IRA", yieldSens: "Medium", signal: "🚨 20% Layoffs", factors: null },
  { ticker: "TSLA", class: "MAG7 / Auto", limit: 350, account: "Individual", yieldSens: "Very High", signal: "🚨 Duration Risk", factors: null },
  { ticker: "NVDA", class: "MAG7 / AI HW", limit: 160, account: "HSA", yieldSens: "Very High", signal: "🚨 CapEx Flush", factors: null },
  { ticker: "ADBE", class: "SaaS / Creative", limit: 225, account: "Trad IRA", yieldSens: "High", signal: "🚨 AI Disruption", factors: null },
  { ticker: "CRM", class: "SaaS / Enterprise", limit: 175, account: "Trad IRA", yieldSens: "High", signal: "⚠️ SaaS Selloff", factors: null },
  { ticker: "NOW", class: "SaaS / Operations", limit: 100, account: "Trad IRA", yieldSens: "High", signal: "🚨 AI Job Fear", factors: null },
  { ticker: "MELI", class: "E-Comm / LatAm", limit: 1450, account: "Individual", yieldSens: "Very High", signal: "🚨 EM Capitulation", factors: null },
];

export const DEFAULT_BNPL = [
  { ticker: "AFRM", name: "Affirm", risk: "🚨 HIGH" },
  { ticker: "XYZ", name: "Block (SQ)", risk: "⚠️ MEDIUM" },
  { ticker: "PYPL", name: "PayPal", risk: "⚠️ MEDIUM" },
];

// ============================================================
// UI CONSTANTS
// ============================================================

export const ACCOUNT_OPTIONS = ["HSA", "Roth IRA", "Trad IRA", "Individual"];
export const YIELD_SENS_OPTIONS = ["Low", "Low-Med", "Medium", "High", "Very High"];
export const RISK_OPTIONS = ["🚨 HIGH", "⚠️ MEDIUM", "✅ LOW"];

export const MACRO_KEYS = [
  { label: "10Y Yield", key: "yield10y", danger: 4.20, unit: "%" },
  { label: "SOFR", key: "sofr", danger: 3.75, unit: "%" },
  { label: "WTI Crude", key: "wti", danger: 85.00, unit: "$" },
  { label: "VIX", key: "vix", danger: 25, unit: "" },
];

export const EVENTS = [
  { date: "Mar 25", event: "Consumer Confidence", risk: "⚠️", tickers: "ALL" },
  { date: "Mar 27", event: "GDP Final Q4", risk: "🚨", tickers: "ALL" },
  { date: "Mar 28", event: "PCE Price Index", risk: "🚨", tickers: "ALL, BNPL" },
  { date: "Mar 28", event: "Personal Income/Spending", risk: "🚨", tickers: "AMZN, MELI" },
  { date: "Apr 4", event: "Jobs Report (Mar)", risk: "🚨", tickers: "ALL" },
  { date: "Apr ~22", event: "TSLA Earnings", risk: "🚨", tickers: "TSLA" },
  { date: "Apr ~24", event: "MSFT/META Earnings", risk: "🚨", tickers: "MSFT, META" },
  { date: "Apr ~25", event: "GOOGL/AMZN Earnings", risk: "🚨", tickers: "GOOGL, AMZN" },
];

export const RATCHET_CUSHION = 0.975;

export const PROXIMITY_THRESHOLDS = {
  TRIGGERED: 0,
  CRITICAL: 0.03,
  APPROACHING: 0.07,
  WATCHING: 0.15,
};

export const ACCOUNT_COLORS = {
  HSA: { fg: "#4caf50", bg: "#1b5e20" },
  "Roth IRA": { fg: "#448aff", bg: "#0d47a1" },
  "Trad IRA": { fg: "#ff9800", bg: "#e65100" },
  Individual: { fg: "#ab47bc", bg: "#4a148c" },
};

export const ACCOUNT_DESCRIPTIONS = {
  HSA: "Triple tax-free compounders",
  "Roth IRA": "Tax-free growth, no RMDs",
  "Trad IRA": "Deduct now, deferred recovery",
  Individual: "Tax-loss harvest + options",
};
