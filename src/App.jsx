import { useState, useEffect, useCallback, useRef, useMemo } from "react";

// ============================================================
// FACTOR DEFINITIONS
// ============================================================
// Street: auto-signal from data. normKey maps to macro state.
const STREET_FACTORS = [
  { id: "yield10y", label: "10Y Yield Distance", desc: "📡 Auto from FRED", defaultWeight: 0.125, defaultSignal: 0, normKey: "yield10y", normDanger: 4.20, normMax: 5.00 },
  { id: "vix", label: "VIX Level", desc: "📡 Auto from FRED", defaultWeight: 0.125, defaultSignal: 0, normKey: "vix", normDanger: 25, normMax: 45 },
  { id: "hyOas", label: "HY OAS (Credit Spread)", desc: "📡 Auto from FRED", defaultWeight: 0.125, defaultSignal: 0, normKey: "hyOas", normDanger: 400, normMax: 700 },
  { id: "dix", label: "Dark Pool Index (DIX)", desc: "Manual — squeezemetrics.com", defaultWeight: 0.125, defaultSignal: -0.10, normKey: null },
];

// Navarra: manual signal, but refKey maps to referenceData for contextual labels
const NAVARRA_FACTORS = [
  { id: "cpi", label: "CPI Trajectory", desc: "Your inflation read", defaultWeight: 0.125, defaultSignal: 0.30, refKey: "cpi" },
  { id: "spDma", label: "S&P 500 DMA Position", desc: "Your trend read", defaultWeight: 0.125, defaultSignal: 0.20, refKey: "spDma" },
  { id: "geopolitical", label: "Geopolitical Risk", desc: "Always manual — your call", defaultWeight: 0.125, defaultSignal: 0.40, refKey: null },
  { id: "bnplStress", label: "BNPL Solvency Stress", desc: "Your credit read", defaultWeight: 0.125, defaultSignal: 0.25, refKey: "bnpl" },
];

const ALL_FACTORS = [...STREET_FACTORS, ...NAVARRA_FACTORS];
const DEFAULT_GLOBAL_FACTORS = Object.fromEntries(ALL_FACTORS.map((f) => [f.id, { weight: f.defaultWeight, signal: f.defaultSignal }]));

const DEFAULT_WATCHLIST = [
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

const DEFAULT_BNPL = [
  { ticker: "AFRM", name: "Affirm", risk: "🚨 HIGH" },
  { ticker: "XYZ", name: "Block (SQ)", risk: "⚠️ MEDIUM" },
  { ticker: "PYPL", name: "PayPal", risk: "⚠️ MEDIUM" },
];

const ACCOUNT_OPTIONS = ["HSA", "Roth IRA", "Trad IRA", "Individual"];
const YIELD_SENS_OPTIONS = ["Low", "Low-Med", "Medium", "High", "Very High"];
const RISK_OPTIONS = ["🚨 HIGH", "⚠️ MEDIUM", "✅ LOW"];
const MACRO_KEYS = [
  { label: "10Y Yield", key: "yield10y", danger: 4.20, unit: "%" },
  { label: "SOFR", key: "sofr", danger: 3.75, unit: "%" },
  { label: "WTI Crude", key: "wti", danger: 85.00, unit: "$" },
  { label: "VIX", key: "vix", danger: 25, unit: "" },
];
const EVENTS = [
  { date: "Mar 25", event: "Consumer Confidence", risk: "⚠️", tickers: "ALL" },
  { date: "Mar 27", event: "GDP Final Q4", risk: "🚨", tickers: "ALL" },
  { date: "Mar 28", event: "PCE Price Index", risk: "🚨", tickers: "ALL, BNPL" },
  { date: "Mar 28", event: "Personal Income/Spending", risk: "🚨", tickers: "AMZN, MELI" },
  { date: "Apr 4", event: "Jobs Report (Mar)", risk: "🚨", tickers: "ALL" },
  { date: "Apr ~22", event: "TSLA Earnings", risk: "🚨", tickers: "TSLA" },
  { date: "Apr ~24", event: "MSFT/META Earnings", risk: "🚨", tickers: "MSFT, META" },
  { date: "Apr ~25", event: "GOOGL/AMZN Earnings", risk: "🚨", tickers: "GOOGL, AMZN" },
];

// ============================================================
// HELPERS
// ============================================================
function loadJSON(key, fallback) { try { const r = localStorage.getItem(key); return r ? JSON.parse(r) : fallback; } catch { return fallback; } }

function calcRevisedLimit(limit, factors, globalFactors) {
  const eff = factors || globalFactors;
  let h = 0;
  ALL_FACTORS.forEach((f) => { const e = eff[f.id] || { weight: 0, signal: 0 }; h += e.weight * e.signal; });
  return { revised: limit * (1 - h), haircut: h };
}

function computeAutoSignals(macro) {
  const signals = {};
  STREET_FACTORS.forEach((f) => {
    if (!f.normKey || macro[f.normKey] == null) return;
    const val = macro[f.normKey], danger = f.normDanger, max = f.normMax;
    let s;
    if (val <= danger * 0.8) { s = -0.5 * ((danger - val) / (danger * 0.2)); s = Math.max(-1, s); }
    else if (val <= danger) { s = (val - danger * 0.8) / (danger * 0.2) * 0.2; }
    else { s = 0.2 + 0.8 * ((val - danger) / (max - danger)); s = Math.min(1, s); }
    signals[f.id] = Math.round(s * 20) / 20;
  });
  return signals;
}

function getProximity(current, limit) {
  if (!current || current <= 0) return { pct: null, status: "NO DATA", color: "#555" };
  const pct = (current - limit) / current;
  if (pct <= 0) return { pct, status: "🚨 TRIGGERED", color: "#ff1744" };
  if (pct < 0.03) return { pct, status: "🚨 CRITICAL", color: "#ff5252" };
  if (pct < 0.07) return { pct, status: "⚠️ APPROACHING", color: "#ffd740" };
  if (pct < 0.15) return { pct, status: "👀 WATCHING", color: "#69f0ae" };
  return { pct, status: "✅ SAFE", color: "#448aff" };
}

function formatPrice(v) { if (!v) return "—"; return v >= 1000 ? `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : `$${v.toFixed(2)}`; }
function formatPct(v) { return `${(v * 100).toFixed(1)}%`; }

// ============================================================
// COMPONENTS
// ============================================================
function ProximityBar({ current, limit, revised }) {
  if (!current) return <div style={{ height: 6, background: "#222", borderRadius: 3, width: "100%" }} />;
  const lo = Math.min(limit, revised) * 0.9, hi = current * 1.15, range = hi - lo || 1;
  const curP = Math.max(0, Math.min(100, ((current - lo) / range) * 100));
  const limP = Math.max(0, Math.min(100, ((limit - lo) / range) * 100));
  const revP = Math.max(0, Math.min(100, ((revised - lo) / range) * 100));
  const prox = getProximity(current, limit);
  return (
    <div style={{ position: "relative", height: 10, background: "#1a1a2e", borderRadius: 5, width: "100%" }}>
      <div style={{ position: "absolute", left: 0, width: `${curP}%`, height: "100%", borderRadius: 5, background: `linear-gradient(90deg, ${prox.color}44, ${prox.color})`, transition: "width 0.6s ease" }} />
      <div style={{ position: "absolute", left: `${limP}%`, top: -3, width: 2, height: 16, background: "#ffd740", borderRadius: 1 }} />
      <div style={{ position: "absolute", left: `${revP}%`, top: -3, width: 2, height: 16, background: "#ff5252", borderRadius: 1, opacity: 0.7 }} />
    </div>
  );
}
function StatusPill({ text, color }) { return <span style={{ display: "inline-block", padding: "2px 8px", borderRadius: 4, fontSize: 9, fontWeight: 600, color, background: color + "18", border: `1px solid ${color}33`, whiteSpace: "nowrap" }}>{text}</span>; }
function AccountBadge({ account }) {
  const c = { HSA: "#4caf50", "Roth IRA": "#448aff", "Trad IRA": "#ff9800", Individual: "#ab47bc" };
  const b = { HSA: "#1b5e20", "Roth IRA": "#0d47a1", "Trad IRA": "#e65100", Individual: "#4a148c" };
  return <span style={{ padding: "2px 8px", borderRadius: 4, fontSize: 9, color: c[account] || "#fff", background: (b[account] || "#333") + "88", border: `1px solid ${c[account] || "#555"}44` }}>{account}</span>;
}

// ============================================================
// FACTOR SLIDER — now with reference data labels for Navarra factors
// ============================================================
function FactorSlider({ factor, value, onChange, isOverride, referenceData }) {
  const { weight, signal } = value;
  const contribution = weight * signal;
  const contColor = contribution > 0.02 ? "#ff5252" : contribution < -0.02 ? "#69f0ae" : "#555";
  const isAuto = !!factor.normKey;
  const refLabel = factor.refKey && referenceData?.[factor.refKey] ? referenceData[factor.refKey] : null;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "180px 1fr 44px 1fr 44px 55px", gap: 6, alignItems: "center", padding: "6px 0", borderBottom: "1px solid #12121f" }}>
      <div>
        <div style={{ fontSize: 10, color: isOverride ? "#448aff" : "#ccc", fontWeight: isOverride ? 600 : 400 }}>
          {factor.label} {isOverride && <span style={{ fontSize: 8, color: "#448aff" }}>★</span>}
        </div>
        <div style={{ fontSize: 8, color: isAuto ? "#69f0ae" : "#444" }}>
          {isAuto ? "📡 Auto-signal from data" : factor.desc}
        </div>
        {refLabel && (
          <div style={{ fontSize: 8, marginTop: 1, padding: "1px 5px", background: "#448aff11", border: "1px solid #448aff22", borderRadius: 3, color: "#448aff", display: "inline-block" }}>
            📊 {refLabel}
          </div>
        )}
      </div>
      <input type="range" min="0" max="0.25" step="0.01" value={weight} onChange={(e) => onChange({ ...value, weight: parseFloat(e.target.value) })} style={{ width: "100%", accentColor: "#448aff", cursor: "pointer" }} />
      <div style={{ fontSize: 10, color: "#888", textAlign: "center" }}>{(weight * 100).toFixed(0)}%</div>
      <input type="range" min="-1" max="1" step="0.05" value={signal} onChange={(e) => onChange({ ...value, signal: parseFloat(e.target.value) })} style={{ width: "100%", accentColor: signal > 0 ? "#ff5252" : signal < 0 ? "#69f0ae" : "#555", cursor: "pointer" }} />
      <div style={{ fontSize: 10, color: signal > 0 ? "#ff5252" : signal < 0 ? "#69f0ae" : "#555", textAlign: "center" }}>{signal > 0 ? "+" : ""}{signal.toFixed(2)}</div>
      <div style={{ fontSize: 11, fontWeight: 600, color: contColor, textAlign: "right" }}>{contribution > 0 ? "-" : contribution < 0 ? "+" : ""}{Math.abs(contribution * 100).toFixed(1)}%</div>
    </div>
  );
}

// ============================================================
// SENTIMENT ENGINE — passes referenceData through to Navarra sliders
// ============================================================
function SentimentEngine({ factors, onChange, limit, mode, referenceData }) {
  const { revised, haircut } = calcRevisedLimit(limit || 100, factors, factors);
  const totalWeight = ALL_FACTORS.reduce((s, f) => s + (factors[f.id]?.weight || 0), 0);
  return (
    <div>
      <div style={{ fontSize: 10, fontWeight: 600, color: "#ff5252", marginBottom: 4, marginTop: 8, fontFamily: "'Space Grotesk', sans-serif" }}>📡 STREET FACTORS — Auto-Signal from Data</div>
      <div style={{ fontSize: 8, color: "#444", marginBottom: 6, display: "grid", gridTemplateColumns: "180px 1fr 44px 1fr 44px 55px", gap: 6 }}>
        <span>Factor</span><span style={{ textAlign: "center" }}>Weight</span><span></span><span style={{ textAlign: "center" }}>Signal (+🐻 / −🐂)</span><span></span><span style={{ textAlign: "right" }}>Impact</span>
      </div>
      {STREET_FACTORS.map((f) => (
        <FactorSlider key={f.id} factor={f} value={factors[f.id] || { weight: 0, signal: 0 }} isOverride={mode === "ticker"} referenceData={referenceData}
          onChange={(v) => onChange({ ...factors, [f.id]: v })} />
      ))}
      <div style={{ fontSize: 10, fontWeight: 600, color: "#448aff", marginBottom: 4, marginTop: 14, fontFamily: "'Space Grotesk', sans-serif" }}>🧠 NAVARRA FACTORS — Manual Conviction (data for reference only)</div>
      {NAVARRA_FACTORS.map((f) => (
        <FactorSlider key={f.id} factor={f} value={factors[f.id] || { weight: 0, signal: 0 }} isOverride={mode === "ticker"} referenceData={referenceData}
          onChange={(v) => onChange({ ...factors, [f.id]: v })} />
      ))}
      <div style={{ marginTop: 12, background: "#0d1117", border: "1px solid #21262d", borderRadius: 8, padding: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <div>
            <div style={{ fontSize: 9, color: "#555", textTransform: "uppercase", letterSpacing: 1 }}>Total Weight</div>
            <div style={{ fontSize: 14, fontWeight: 700, color: totalWeight > 0.8 ? "#ff5252" : totalWeight > 0.5 ? "#ffd740" : "#69f0ae" }}>
              {(totalWeight * 100).toFixed(0)}%{totalWeight > 0.8 && <span style={{ fontSize: 9, color: "#ff5252", marginLeft: 4 }}>⚠️ Over</span>}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 9, color: "#555", textTransform: "uppercase", letterSpacing: 1 }}>Net Haircut</div>
            <div style={{ fontSize: 14, fontWeight: 700, color: haircut > 0.05 ? "#ff5252" : haircut > 0 ? "#ffd740" : "#69f0ae" }}>{haircut > 0 ? "-" : "+"}{Math.abs(haircut * 100).toFixed(1)}%</div>
          </div>
          {limit > 0 && <div>
            <div style={{ fontSize: 9, color: "#555", textTransform: "uppercase", letterSpacing: 1 }}>Revised</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "#fff" }}>{formatPrice(revised)}</div>
          </div>}
        </div>
      </div>
    </div>
  );
}

// ============================================================
// INSTRUMENT MODAL
// ============================================================
function InstrumentModal({ item, onSave, onClose, existingTickers, mode, globalFactors, referenceData }) {
  const [form, setForm] = useState(() => {
    const base = item || { ticker: "", class: "", limit: "", account: "Roth IRA", yieldSens: "Medium", signal: "", factors: null };
    return { ...base, limit: base.limit || "" };
  });
  const [showEngine, setShowEngine] = useState(!!form.factors);
  const [localFactors, setLocalFactors] = useState(() => {
    const source = form.factors || globalFactors;
    const copy = {};
    ALL_FACTORS.forEach((f) => { const s = source[f.id] || { weight: f.defaultWeight, signal: f.defaultSignal }; copy[f.id] = { weight: s.weight, signal: s.signal }; });
    return copy;
  });
  const [error, setError] = useState("");
  const effectiveFactors = showEngine ? localFactors : globalFactors;
  const limitNum = parseFloat(form.limit) || 0;
  const { revised, haircut } = calcRevisedLimit(limitNum > 0 ? limitNum : 100, effectiveFactors, globalFactors);
  const factorBreakdown = ALL_FACTORS.map((f) => {
    const eff = effectiveFactors[f.id] || { weight: 0, signal: 0 };
    return { id: f.id, label: f.label, weight: eff.weight, signal: eff.signal, impact: eff.weight * eff.signal };
  }).filter((f) => Math.abs(f.impact) > 0.001);

  const handleSave = () => {
    if (!form.ticker.trim()) return setError("Ticker required");
    const ticker = form.ticker.trim().toUpperCase();
    if (mode === "add" && existingTickers.includes(ticker)) return setError(`${ticker} exists`);
    if (!form.limit || parseFloat(form.limit) <= 0) return setError("Limit > 0");
    onSave({ ...form, ticker, limit: parseFloat(form.limit), class: form.class || ticker, signal: form.signal || "—", factors: showEngine ? localFactors : null });
  };
  const is = { padding: "7px 10px", background: "#0d1117", border: "1px solid #333", borderRadius: 5, color: "#fff", fontSize: 12, fontFamily: "inherit", outline: "none", width: "100%", boxSizing: "border-box" };
  const ss = { ...is, appearance: "none", cursor: "pointer" };

  return (
    <div style={{ position: "fixed", inset: 0, background: "#000000cc", zIndex: 100, display: "flex", alignItems: "flex-start", justifyContent: "center", paddingTop: 30, overflowY: "auto" }} onClick={onClose}>
      <div style={{ background: "#161b22", border: "1px solid #21262d", borderRadius: 12, padding: 24, maxWidth: 720, width: "94%", marginBottom: 30 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 16, fontWeight: 700, color: "#fff", marginBottom: 14 }}><span style={{ color: "#448aff" }}>◆</span> {mode === "add" ? "Add Instrument" : `Edit ${form.ticker}`}</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}><label style={{ fontSize: 9, color: "#666", textTransform: "uppercase", letterSpacing: 1 }}>Ticker</label><input style={is} value={form.ticker} placeholder="AAPL" disabled={mode === "edit"} onChange={(e) => setForm((f) => ({ ...f, ticker: e.target.value.toUpperCase() }))} autoFocus={mode === "add"} /></div>
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}><label style={{ fontSize: 9, color: "#666", textTransform: "uppercase", letterSpacing: 1 }}>Asset Class</label><input style={is} value={form.class} placeholder="MAG7 / HW" onChange={(e) => setForm((f) => ({ ...f, class: e.target.value }))} /></div>
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}><label style={{ fontSize: 9, color: "#666", textTransform: "uppercase", letterSpacing: 1 }}>Limit ($)</label><input style={is} type="number" step="0.01" value={form.limit} placeholder="230" onChange={(e) => setForm((f) => ({ ...f, limit: e.target.value }))} /></div>
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}><label style={{ fontSize: 9, color: "#666", textTransform: "uppercase", letterSpacing: 1 }}>Account</label><select style={ss} value={form.account} onChange={(e) => setForm((f) => ({ ...f, account: e.target.value }))}>{ACCOUNT_OPTIONS.map((a) => <option key={a}>{a}</option>)}</select></div>
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}><label style={{ fontSize: 9, color: "#666", textTransform: "uppercase", letterSpacing: 1 }}>Yield Sens.</label><select style={ss} value={form.yieldSens} onChange={(e) => setForm((f) => ({ ...f, yieldSens: e.target.value }))}>{YIELD_SENS_OPTIONS.map((y) => <option key={y}>{y}</option>)}</select></div>
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}><label style={{ fontSize: 9, color: "#666", textTransform: "uppercase", letterSpacing: 1 }}>Signal</label><input style={is} value={form.signal} placeholder="⚠️ Note" onChange={(e) => setForm((f) => ({ ...f, signal: e.target.value }))} /></div>
        </div>
        {limitNum > 0 && (
          <div style={{ marginTop: 12, background: "#0a0a1a", borderRadius: 8, overflow: "hidden", border: "1px solid #21262d" }}>
            <div style={{ padding: "10px 12px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <div style={{ fontSize: 10, color: "#888" }}>Original: <span style={{ color: "#ffd740", fontWeight: 600 }}>{formatPrice(limitNum)}</span></div>
              <div style={{ fontSize: 10, color: "#888" }}>Haircut: <span style={{ color: haircut > 0.05 ? "#ff5252" : haircut > 0 ? "#ffd740" : "#69f0ae", fontWeight: 700 }}>{haircut > 0 ? "-" : "+"}{formatPct(Math.abs(haircut))}</span></div>
              <div style={{ fontSize: 10 }}>Revised: <span style={{ color: "#fff", fontWeight: 700, fontSize: 16 }}>{formatPrice(revised)}</span></div>
              <div style={{ fontSize: 8, color: showEngine ? "#448aff" : "#444", padding: "2px 6px", borderRadius: 3, background: showEngine ? "#448aff11" : "transparent" }}>{showEngine ? "★ Per-ticker" : "Global"}</div>
            </div>
            {factorBreakdown.length > 0 && (
              <div style={{ borderTop: "1px solid #151520", padding: "6px 12px 8px" }}>
                <div style={{ fontSize: 8, color: "#444", marginBottom: 3, textTransform: "uppercase", letterSpacing: 1 }}>Active Factors</div>
                {factorBreakdown.map((f) => (
                  <div key={f.id} style={{ display: "flex", justifyContent: "space-between", padding: "1px 0" }}>
                    <span style={{ fontSize: 9, color: "#888", flex: 1 }}>{f.label}</span>
                    <span style={{ fontSize: 9, color: "#666", width: 45, textAlign: "center" }}>w:{(f.weight*100).toFixed(0)}%</span>
                    <span style={{ fontSize: 9, color: f.signal > 0 ? "#ff5252" : "#69f0ae", width: 45, textAlign: "center" }}>s:{f.signal > 0 ? "+" : ""}{f.signal.toFixed(2)}</span>
                    <span style={{ fontSize: 10, fontWeight: 600, color: f.impact > 0 ? "#ff5252" : "#69f0ae", width: 55, textAlign: "right" }}>{f.impact > 0 ? "-" : "+"}{formatPct(Math.abs(f.impact))}</span>
                  </div>
                ))}
              </div>
            )}
            <div style={{ height: 4, background: "#1a1a2e" }}><div style={{ height: "100%", width: `${Math.max(5, Math.min(100, (1 - Math.abs(haircut)) * 100))}%`, background: haircut > 0.1 ? "#ff5252" : haircut > 0.05 ? "#ffd740" : "#69f0ae", transition: "width 0.3s ease", borderRadius: "0 2px 2px 0" }} /></div>
          </div>
        )}
        <button onClick={() => setShowEngine(!showEngine)} style={{ marginTop: 12, width: "100%", padding: "8px", background: showEngine ? "#111133" : "#1a1a2e", border: `1px solid ${showEngine ? "#448aff44" : "#333"}`, borderRadius: 6, color: showEngine ? "#448aff" : "#666", fontSize: 11, cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}>
          {showEngine ? "▼" : "▶"} Sentiment Engine — {showEngine ? "Per-Ticker Overrides ★" : "Global Defaults (click to override)"}
        </button>
        {showEngine && (
          <div style={{ marginTop: 8, border: "1px solid #21262d", borderRadius: 8, padding: 12, background: "#0d111799" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, flexWrap: "wrap", gap: 6 }}>
              <div style={{ fontSize: 10, color: "#888" }}>Factors for <strong style={{ color: "#fff" }}>{form.ticker || "ticker"}</strong></div>
              <div style={{ display: "flex", gap: 4 }}>
                <button onClick={() => { const c = {}; ALL_FACTORS.forEach((f) => { const s = globalFactors[f.id] || { weight: 0.125, signal: 0 }; c[f.id] = { weight: s.weight, signal: s.signal }; }); setLocalFactors(c); }} style={{ background: "#333", border: "none", borderRadius: 4, padding: "3px 8px", color: "#888", fontSize: 9, cursor: "pointer", fontFamily: "inherit" }}>↺ Global</button>
                <button onClick={() => { const c = {}; ALL_FACTORS.forEach((f) => { const s = localFactors[f.id] || { weight: 0.125, signal: 0 }; c[f.id] = { weight: s.weight, signal: 0 }; }); setLocalFactors(c); }} style={{ background: "#1a1a2e", border: "1px solid #ffd74033", borderRadius: 4, padding: "3px 8px", color: "#ffd740", fontSize: 9, cursor: "pointer", fontFamily: "inherit" }}>⊘ Zero Signals</button>
                <button onClick={() => { const c = {}; ALL_FACTORS.forEach((f) => { c[f.id] = { weight: 0.125, signal: 0 }; }); setLocalFactors(c); }} style={{ background: "#1a1a2e", border: "1px solid #ff525233", borderRadius: 4, padding: "3px 8px", color: "#ff5252", fontSize: 9, cursor: "pointer", fontFamily: "inherit" }}>⊗ Zero All</button>
              </div>
            </div>
            <SentimentEngine factors={localFactors} onChange={setLocalFactors} limit={limitNum || 100} mode="ticker" referenceData={referenceData} />
          </div>
        )}
        {error && <div style={{ color: "#ff5252", fontSize: 11, marginTop: 8 }}>✗ {error}</div>}
        <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          <button onClick={handleSave} style={{ flex: 1, padding: "9px", background: "linear-gradient(135deg, #1565c0, #0d47a1)", border: "none", borderRadius: 6, color: "#fff", fontSize: 12, cursor: "pointer", fontFamily: "inherit", fontWeight: 600 }}>{mode === "add" ? "＋ Add" : "Save"}</button>
          <button onClick={onClose} style={{ padding: "9px 16px", background: "#333", border: "none", borderRadius: 6, color: "#888", fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// BNPL + CONFIRM MODALS
// ============================================================
function BnplModal({ item, onSave, onClose, existingTickers, mode }) {
  const [form, setForm] = useState(item || { ticker: "", name: "", risk: "⚠️ MEDIUM" });
  const [error, setError] = useState("");
  const is = { padding: "7px 10px", background: "#0d1117", border: "1px solid #333", borderRadius: 5, color: "#fff", fontSize: 12, fontFamily: "inherit", outline: "none", width: "100%", boxSizing: "border-box" };
  const handleSave = () => { if (!form.ticker.trim()) return setError("Ticker required"); const t = form.ticker.trim().toUpperCase(); if (mode === "add" && existingTickers.includes(t)) return setError("Exists"); onSave({ ...form, ticker: t, name: form.name || t }); };
  return (
    <div style={{ position: "fixed", inset: 0, background: "#000000cc", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center" }} onClick={onClose}>
      <div style={{ background: "#161b22", border: "1px solid #21262d", borderRadius: 12, padding: 24, maxWidth: 380, width: "90%" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ fontSize: 15, fontWeight: 700, color: "#ffd740", marginBottom: 12, fontFamily: "'Space Grotesk', sans-serif" }}>⚡ {mode === "add" ? "Add BNPL" : `Edit ${form.ticker}`}</div>
        <div style={{ display: "grid", gap: 10 }}>
          <input style={is} value={form.ticker} placeholder="Ticker" disabled={mode === "edit"} onChange={(e) => setForm((f) => ({ ...f, ticker: e.target.value.toUpperCase() }))} />
          <input style={is} value={form.name} placeholder="Name" onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          <select style={{ ...is, appearance: "none" }} value={form.risk} onChange={(e) => setForm((f) => ({ ...f, risk: e.target.value }))}>{RISK_OPTIONS.map((r) => <option key={r}>{r}</option>)}</select>
        </div>
        {error && <div style={{ color: "#ff5252", fontSize: 11, marginTop: 6 }}>✗ {error}</div>}
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button onClick={handleSave} style={{ flex: 1, padding: "8px", background: "#e65100", border: "none", borderRadius: 6, color: "#fff", fontSize: 12, cursor: "pointer", fontFamily: "inherit", fontWeight: 600 }}>{mode === "add" ? "＋" : "Save"}</button>
          <button onClick={onClose} style={{ padding: "8px 14px", background: "#333", border: "none", borderRadius: 6, color: "#888", fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
function ConfirmModal({ message, onConfirm, onCancel }) {
  return (
    <div style={{ position: "fixed", inset: 0, background: "#000000cc", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: "#161b22", border: "1px solid #ff174444", borderRadius: 12, padding: 24, maxWidth: 360, width: "90%", textAlign: "center" }}>
        <div style={{ fontSize: 12, color: "#e0e0e0", marginBottom: 14 }}>{message}</div>
        <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
          <button onClick={onConfirm} style={{ padding: "7px 18px", background: "#b71c1c", border: "none", borderRadius: 6, color: "#fff", fontSize: 11, cursor: "pointer", fontFamily: "inherit", fontWeight: 600 }}>Delete</button>
          <button onClick={onCancel} style={{ padding: "7px 18px", background: "#333", border: "none", borderRadius: 6, color: "#888", fontSize: 11, cursor: "pointer", fontFamily: "inherit" }}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// MAIN
// ============================================================
export default function NavarraOMS() {
  const [watchlist, setWatchlist] = useState(() => loadJSON("oms_watchlist_v4", DEFAULT_WATCHLIST));
  const [bnpl, setBnpl] = useState(() => loadJSON("oms_bnpl_v4", DEFAULT_BNPL));
  const [globalFactors, setGlobalFactors] = useState(() => loadJSON("oms_global_factors_v3", DEFAULT_GLOBAL_FACTORS));
  const [prices, setPrices] = useState({});
  const [macro, setMacro] = useState({ yield10y: null, sofr: null, wti: null, vix: null, hyOas: null });
  const [referenceData, setReferenceData] = useState({ cpi: null, spDma: null, bnpl: null });
  const [loading, setLoading] = useState(false);
  const [lastUpdate, setLastUpdate] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [selectedTicker, setSelectedTicker] = useState(null);
  const [tab, setTab] = useState("watchlist");
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [fetchLog, setFetchLog] = useState([]);
  const [apiKey, setApiKey] = useState(() => localStorage.getItem("finnhub_key") || import.meta.env.VITE_FINNHUB_API_KEY || "");
  const [fredKey, setFredKey] = useState(() => localStorage.getItem("fred_key") || import.meta.env.VITE_FRED_API_KEY || "");
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [keyInputValue, setKeyInputValue] = useState("");
  const [fredKeyInputValue, setFredKeyInputValue] = useState("");
  const intervalRef = useRef(null);
  const [instrumentModal, setInstrumentModal] = useState(null);
  const [bnplModal, setBnplModal] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  useEffect(() => { localStorage.setItem("oms_watchlist_v4", JSON.stringify(watchlist)); }, [watchlist]);
  useEffect(() => { localStorage.setItem("oms_bnpl_v4", JSON.stringify(bnpl)); }, [bnpl]);
  useEffect(() => { localStorage.setItem("oms_global_factors_v3", JSON.stringify(globalFactors)); }, [globalFactors]);

  // Auto-sync Street factor signals from macro data (10Y, VIX, HY OAS)
  useEffect(() => {
    const autoSignals = computeAutoSignals(macro);
    if (Object.keys(autoSignals).length === 0) return;
    setGlobalFactors((prev) => {
      const next = { ...prev }; let changed = false;
      Object.entries(autoSignals).forEach(([fid, ns]) => {
        const cur = prev[fid];
        if (cur && cur.signal !== ns) { next[fid] = { ...cur, signal: ns }; changed = true; }
      });
      return changed ? next : prev;
    });
  }, [macro.yield10y, macro.vix, macro.hyOas]);

  const log = (m) => setFetchLog((p) => [`${new Date().toLocaleTimeString()} ${m}`, ...p].slice(0, 50));

  const fetchMacro = useCallback(async (fKey) => {
    if (!fKey) { log("ℹ No FRED key — macro manual"); return null; }
    log("📡 FRED macro + reference data...");
    const series = [
      { id: "DGS10", key: "yield10y", label: "10Y Yield" },
      { id: "SOFR", key: "sofr", label: "SOFR" },
      { id: "VIXCLS", key: "vix", label: "VIX" },
      { id: "DCOILWTICO", key: "wti", label: "WTI Crude" },
      { id: "BAMLH0A0HYM2", key: "hyOas", label: "HY OAS" },
    ];
    const result = {};
    for (const s of series) {
      try {
        const url = `/fred-api/fred/series/observations?series_id=${s.id}&api_key=${fKey}&file_type=json&sort_order=desc&limit=5`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const obs = data.observations?.find((o) => o.value && o.value !== ".");
        if (obs) { result[s.key] = parseFloat(obs.value); log(`✓ ${s.label}: ${obs.value} (${obs.date})`); }
        else log(`⚠️ ${s.label}: no data`);
      } catch (e) { log(`✗ ${s.label}: ${e.message}`); }
    }
    // CPI reference data — fetch last 4 months to compute 3-month annualized
    try {
      const cpiUrl = `/fred-api/fred/series/observations?series_id=CPIAUCSL&api_key=${fKey}&file_type=json&sort_order=desc&limit=5`;
      const cpiRes = await fetch(cpiUrl);
      if (cpiRes.ok) {
        const cpiData = await cpiRes.json();
        const vals = cpiData.observations?.filter((o) => o.value !== ".").map((o) => parseFloat(o.value)).slice(0, 4);
        if (vals && vals.length >= 4) {
          const threeMonthRate = ((vals[0] / vals[3]) ** 4 - 1) * 100; // annualized
          const twelveMonthRate = vals.length >= 2 ? ((vals[0] / vals[vals.length - 1]) ** (12 / (vals.length - 1)) - 1) * 100 : null;
          const trend = threeMonthRate > (twelveMonthRate || 0) ? "↑ accelerating" : "↓ decelerating";
          result._cpiRef = `3m ann: ${threeMonthRate.toFixed(1)}% ${trend}`;
          log(`✓ CPI ref: 3m ann ${threeMonthRate.toFixed(1)}% ${trend}`);
        }
      }
    } catch (e) { log(`⚠️ CPI ref: ${e.message}`); }
    return result;
  }, []);

  const fetchPrices = useCallback(async () => {
    if (!apiKey) { setShowKeyInput(true); return; }
    setLoading(true); log("⟳ Polling...");

    // 1. FRED macro
    const md = await fetchMacro(fredKey);
    if (md) {
      setMacro((prev) => ({
        yield10y: md.yield10y ?? prev.yield10y, sofr: md.sofr ?? prev.sofr,
        vix: md.vix ?? prev.vix, wti: md.wti ?? prev.wti, hyOas: md.hyOas ?? prev.hyOas,
      }));
    }

    // 2. Stock quotes
    const all = [...watchlist.map((w) => w.ticker), ...bnpl.map((b) => b.ticker)];
    // Also fetch SPY for DMA reference
    if (!all.includes("SPY")) all.push("SPY");
    const np = {}; let ok = 0, fail = 0;
    for (const t of all) {
      try {
        const r = await fetch(`https://finnhub.io/api/v1/quote?symbol=${t}&token=${apiKey}`);
        const d = await r.json();
        if (d.c > 0) { np[t] = d.c; if (t !== "SPY") ok++; } else log(`⚠️ ${t}: no data`);
      } catch (e) { fail++; log(`✗ ${t}: ${e.message}`); }
      await new Promise((r) => setTimeout(r, 120));
    }
    setPrices(np); log(`✓ ${ok}/${all.length - (all.includes("SPY") ? 1 : 0)} quotes${fail ? ` (${fail} err)` : ""}`);

    // 2b. Ratchet limits down — never chase up
    // If current × 0.975 < existing limit → ratchet down
    const RATCHET_CUSHION = 0.975;
    let ratchetCount = 0;
    setWatchlist((prev) => {
      const updated = prev.map((w) => {
        const p = np[w.ticker];
        if (!p || p <= 0) return w;
        const candidate = Math.round(p * RATCHET_CUSHION * 100) / 100;
        if (candidate < w.limit) {
          ratchetCount++;
          return { ...w, limit: candidate };
        }
        return w;
      });
      return ratchetCount > 0 ? updated : prev;
    });
    if (ratchetCount > 0) log(`⬇ Ratcheted ${ratchetCount} limit(s) down (2.5% cushion)`);
    // 3. Compute reference data for Navarra factors
    const newRef = { cpi: null, spDma: null, bnpl: null };

    // CPI from FRED
    if (md?._cpiRef) newRef.cpi = md._cpiRef;

    // SPY DMA — use Finnhub technical indicator (SMA)
    try {
      const now = Math.floor(Date.now() / 1000);
      const from = now - 86400 * 250; // ~250 trading days
      const sma50url = `https://finnhub.io/api/v1/indicator?symbol=SPY&resolution=D&from=${from}&to=${now}&indicator=sma&timeperiod=50&token=${apiKey}`;
      const sma200url = `https://finnhub.io/api/v1/indicator?symbol=SPY&resolution=D&from=${from}&to=${now}&indicator=sma&timeperiod=200&token=${apiKey}`;
      const [r50, r200] = await Promise.all([fetch(sma50url), fetch(sma200url)]);
      const d50 = await r50.json(); const d200 = await r200.json();
      const sma50 = d50.sma?.[d50.sma.length - 1]; const sma200 = d200.sma?.[d200.sma.length - 1];
      const spyPrice = np["SPY"];
      if (spyPrice && sma50 && sma200) {
        const above50 = spyPrice > sma50; const above200 = spyPrice > sma200;
        let label;
        if (above50 && above200) label = `SPY $${spyPrice.toFixed(0)}: above 50 & 200 DMA 🐂`;
        else if (!above50 && !above200) label = `SPY $${spyPrice.toFixed(0)}: below 50 & 200 DMA 🐻`;
        else if (above50) label = `SPY $${spyPrice.toFixed(0)}: above 50, below 200 DMA ⚠️`;
        else label = `SPY $${spyPrice.toFixed(0)}: below 50, above 200 DMA ⚠️`;
        newRef.spDma = label;
        log(`✓ SPY DMA: ${label}`);
      }
    } catch (e) { log(`⚠️ SPY DMA: ${e.message}`); }

    // BNPL composite — average distance from 52W low as stress score
    const bnplTickers = bnpl.map((b) => b.ticker);
    const bnplWithPrices = bnplTickers.filter((t) => np[t]);
    if (bnplWithPrices.length > 0) {
      // Simple composite: how far are BNPL names from their recent prices as a group
      const avgPrice = bnplWithPrices.reduce((s, t) => s + np[t], 0) / bnplWithPrices.length;
      newRef.bnpl = `Avg BNPL price: $${avgPrice.toFixed(2)} across ${bnplWithPrices.length} names`;
      log(`✓ BNPL ref: avg $${avgPrice.toFixed(2)}`);
    }

    setReferenceData(newRef);

    // 4. Alerts — fire against Entry (limit × sentiment haircut)
    const na = [];
    watchlist.forEach((w) => {
      const p = np[w.ticker]; if (!p) return;
      const { revised } = calcRevisedLimit(w.limit, w.factors || globalFactors, globalFactors);
      const prox = getProximity(p, revised);
      if (prox.pct !== null && prox.pct < 0.07) na.push({ ticker: w.ticker, price: p, limit: w.limit, entry: revised, account: w.account, status: prox.status, time: new Date().toLocaleTimeString() });
    });
    if (na.length > 0) { log(`🚨 ${na.length} alert(s)!`); if (Notification.permission === "granted") na.forEach((a) => new Notification(`OMS: ${a.ticker} ${a.status}`, { body: `${formatPrice(a.price)} → Entry: ${formatPrice(a.entry)}` })); }
    setAlerts((p) => [...na, ...p].slice(0, 50));
    setLastUpdate(new Date()); setLoading(false);
  }, [apiKey, fredKey, watchlist, bnpl, globalFactors, fetchMacro]);

  useEffect(() => { if (autoRefresh && apiKey) { fetchPrices(); intervalRef.current = setInterval(fetchPrices, 5 * 60 * 1000); return () => clearInterval(intervalRef.current); } else { if (intervalRef.current) clearInterval(intervalRef.current); } }, [autoRefresh, fetchPrices, apiKey]);
  useEffect(() => { if ("Notification" in window && Notification.permission === "default") Notification.requestPermission(); }, []);

  const saveKeys = (fh, fr) => { const a = fh.trim(), b = fr.trim(); if (a) { setApiKey(a); localStorage.setItem("finnhub_key", a); } if (b) { setFredKey(b); localStorage.setItem("fred_key", b); } setShowKeyInput(false); setKeyInputValue(""); setFredKeyInputValue(""); };
  const handleSaveInstrument = (item) => { if (instrumentModal.mode === "add") setWatchlist((p) => [...p, item]); else setWatchlist((p) => p.map((w) => w.ticker === item.ticker ? item : w)); setInstrumentModal(null); log(`✓ ${instrumentModal.mode === "add" ? "Added" : "Updated"} ${item.ticker}`); };
  const handleDeleteInstrument = (t) => { setWatchlist((p) => p.filter((w) => w.ticker !== t)); setConfirmDelete(null); if (selectedTicker === t) setSelectedTicker(null); };
  const handleSaveBnpl = (item) => { if (bnplModal.mode === "add") setBnpl((p) => [...p, item]); else setBnpl((p) => p.map((b) => b.ticker === item.ticker ? item : b)); setBnplModal(null); };
  const handleDeleteBnpl = (t) => { setBnpl((p) => p.filter((b) => b.ticker !== t)); setConfirmDelete(null); };
  const handleExport = () => { const d = JSON.stringify({ watchlist, bnpl, globalFactors, v: "0.5" }, null, 2); const b = new Blob([d], { type: "application/json" }); const u = URL.createObjectURL(b); const a = document.createElement("a"); a.href = u; a.download = "navarra_oms.json"; a.click(); URL.revokeObjectURL(u); };
  const handleImport = () => { const i = document.createElement("input"); i.type = "file"; i.accept = ".json"; i.onchange = (e) => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = (ev) => { try { const d = JSON.parse(ev.target.result); if (d.watchlist) setWatchlist(d.watchlist); if (d.bnpl) setBnpl(d.bnpl); if (d.globalFactors) setGlobalFactors(d.globalFactors); log("✓ Imported"); } catch { log("✗ Bad JSON"); } }; r.readAsText(f); }; i.click(); };
  const handleResetSentiment = () => { setGlobalFactors(DEFAULT_GLOBAL_FACTORS); setWatchlist((p) => p.map((w) => ({ ...w, factors: null }))); log("↺ Reset sentiment. Watchlist preserved."); };
  const handleZeroAllSignals = () => {
    setGlobalFactors((prev) => { const n = {}; ALL_FACTORS.forEach((f) => { const p = prev[f.id] || { weight: 0.125, signal: 0 }; n[f.id] = { weight: p.weight, signal: 0 }; }); return n; });
    setWatchlist((prev) => prev.map((w) => { if (!w.factors) return w; const z = {}; ALL_FACTORS.forEach((f) => { const p = w.factors[f.id] || { weight: 0.125, signal: 0 }; z[f.id] = { weight: p.weight, signal: 0 }; }); return { ...w, factors: z }; }));
    log("⊘ Zeroed all signals. Weights preserved.");
  };

  const enrichedWatchlist = useMemo(() => watchlist.map((w) => {
    const { revised, haircut } = calcRevisedLimit(w.limit, w.factors || globalFactors, globalFactors);
    // Entry = the single actionable number. Limit × (1 - haircut) = revised.
    return { ...w, entry: revised, haircut, hasOverride: !!w.factors };
  }), [watchlist, globalFactors]);

  const sortedWatchlist = useMemo(() => [...enrichedWatchlist].sort((a, b) => {
    const proxA = prices[a.ticker] ? getProximity(prices[a.ticker], a.entry).pct ?? 999 : 999;
    const proxB = prices[b.ticker] ? getProximity(prices[b.ticker], b.entry).pct ?? 999 : 999;
    return proxA - proxB;
  }), [enrichedWatchlist, prices]);

  const triggeredCount = sortedWatchlist.filter((w) => { const p = prices[w.ticker]; return p && getProximity(p, w.entry).pct !== null && getProximity(p, w.entry).pct < 0.07; }).length;
  const dangerMacro = MACRO_KEYS.filter((m) => macro[m.key] !== null && macro[m.key] >= m.danger).length;

  return (
    <div style={{ fontFamily: "'JetBrains Mono', 'SF Mono', 'Fira Code', monospace", background: "#0a0a1a", color: "#e0e0e0", minHeight: "100vh" }}>
      <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@300;400;500;700&family=Space+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet" />

      {/* Key Modal */}
      {showKeyInput && (
        <div style={{ position: "fixed", inset: 0, background: "#000000cc", zIndex: 100, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#161b22", border: "1px solid #21262d", borderRadius: 12, padding: 28, maxWidth: 480, width: "92%" }}>
            <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 16, fontWeight: 700, color: "#fff", marginBottom: 14 }}><span style={{ color: "#448aff" }}>◆</span> API Keys</div>
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 10, color: "#69f0ae", fontWeight: 600, marginBottom: 4 }}>Finnhub — Stock Quotes (required)</div>
              <div style={{ fontSize: 9, color: "#666", marginBottom: 6 }}>Free at <a href="https://finnhub.io/register" target="_blank" rel="noopener noreferrer" style={{ color: "#448aff" }}>finnhub.io</a></div>
              <input type="text" placeholder={apiKey ? `...${apiKey.slice(-4)}` : "Paste key"} value={keyInputValue} onChange={(e) => setKeyInputValue(e.target.value)} autoFocus style={{ padding: "8px 12px", background: "#0d1117", border: `1px solid ${apiKey ? "#333" : "#ff525255"}`, borderRadius: 5, color: "#fff", fontSize: 12, fontFamily: "inherit", outline: "none", width: "100%", boxSizing: "border-box" }} />
            </div>
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 10, color: "#ffd740", fontWeight: 600, marginBottom: 4 }}>FRED — Macro + HY OAS + CPI (recommended)</div>
              <div style={{ fontSize: 9, color: "#666", marginBottom: 6 }}>Free at <a href="https://fred.stlouisfed.org/docs/api/api_key.html" target="_blank" rel="noopener noreferrer" style={{ color: "#448aff" }}>fred.stlouisfed.org</a> — auto-populates 10Y, SOFR, VIX, WTI, HY OAS, CPI ref</div>
              <input type="text" placeholder={fredKey ? `...${fredKey.slice(-4)}` : "Paste key (optional)"} value={fredKeyInputValue} onChange={(e) => setFredKeyInputValue(e.target.value)} style={{ padding: "8px 12px", background: "#0d1117", border: `1px solid ${fredKey ? "#333" : "#ffd74033"}`, borderRadius: 5, color: "#fff", fontSize: 12, fontFamily: "inherit", outline: "none", width: "100%", boxSizing: "border-box" }} />
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => saveKeys(keyInputValue || apiKey, fredKeyInputValue || fredKey)} style={{ flex: 1, padding: "8px", background: "linear-gradient(135deg, #1565c0, #0d47a1)", border: "none", borderRadius: 6, color: "#fff", fontSize: 12, cursor: "pointer", fontFamily: "inherit", fontWeight: 600 }}>Save</button>
              <button onClick={() => setShowKeyInput(false)} style={{ padding: "8px 14px", background: "#333", border: "none", borderRadius: 6, color: "#888", fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>Cancel</button>
            </div>
          </div>
        </div>
      )}
      {instrumentModal && <InstrumentModal mode={instrumentModal.mode} item={instrumentModal.item} existingTickers={watchlist.map((w) => w.ticker)} onSave={handleSaveInstrument} onClose={() => setInstrumentModal(null)} globalFactors={globalFactors} referenceData={referenceData} />}
      {bnplModal && <BnplModal mode={bnplModal.mode} item={bnplModal.item} existingTickers={bnpl.map((b) => b.ticker)} onSave={handleSaveBnpl} onClose={() => setBnplModal(null)} />}
      {confirmDelete && <ConfirmModal message={`Remove ${confirmDelete.ticker}?`} onConfirm={() => confirmDelete.type === "watchlist" ? handleDeleteInstrument(confirmDelete.ticker) : handleDeleteBnpl(confirmDelete.ticker)} onCancel={() => setConfirmDelete(null)} />}

      {/* Header */}
      <div style={{ background: "linear-gradient(135deg, #0d1117, #161b22, #0d1117)", borderBottom: "1px solid #21262d", padding: "12px 18px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div>
          <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 19, fontWeight: 700, color: "#fff" }}><span style={{ color: "#448aff" }}>◆</span> NAVARRA OMS <span style={{ fontSize: 10, color: "#555", fontWeight: 400, marginLeft: 4 }}>v0.5 | {watchlist.length} tickers | Option 3</span></div>
          <div style={{ fontSize: 9, color: "#444", marginTop: 2 }}>
            {lastUpdate ? `Last: ${lastUpdate.toLocaleTimeString()}` : "No data"}{autoRefresh && <span style={{ color: "#69f0ae", marginLeft: 6 }}>● 5m</span>}
            {apiKey && <span style={{ color: "#333", marginLeft: 6 }}>FH:✓</span>}{fredKey && <span style={{ color: "#333", marginLeft: 4 }}>FRED:✓</span>}
          </div>
        </div>
        <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
          {triggeredCount > 0 && <div style={{ background: "#ff174422", border: "1px solid #ff1744", borderRadius: 6, padding: "2px 8px", fontSize: 9, color: "#ff5252", fontWeight: 600, animation: "pulse 2s infinite" }}>🚨 {triggeredCount}</div>}
          {dangerMacro > 0 && <div style={{ background: "#ffd74022", border: "1px solid #ffd740", borderRadius: 6, padding: "2px 8px", fontSize: 9, color: "#ffd740", fontWeight: 600 }}>⚠️ {dangerMacro}</div>}
          <button onClick={() => setShowKeyInput(true)} style={{ background: "#1a1a2e", border: "1px solid #333", borderRadius: 5, padding: "4px 8px", color: "#555", fontSize: 9, cursor: "pointer", fontFamily: "inherit" }}>🔑</button>
          <button onClick={() => setAutoRefresh(!autoRefresh)} style={{ background: autoRefresh ? "#1b5e20" : "#1a1a2e", border: `1px solid ${autoRefresh ? "#4caf50" : "#333"}`, borderRadius: 5, padding: "4px 8px", color: autoRefresh ? "#69f0ae" : "#666", fontSize: 9, cursor: "pointer", fontFamily: "inherit" }}>{autoRefresh ? "⏸" : "▶ 5m"}</button>
          <button onClick={fetchPrices} disabled={loading} style={{ background: loading ? "#333" : "linear-gradient(135deg, #1565c0, #0d47a1)", border: "none", borderRadius: 5, padding: "4px 12px", color: "#fff", fontSize: 9, cursor: loading ? "not-allowed" : "pointer", fontWeight: 600, fontFamily: "inherit" }}>{loading ? "⟳" : "↻ REFRESH"}</button>
        </div>
      </div>

      {/* Macro Strip */}
      <div style={{ display: "flex", borderBottom: "1px solid #21262d", flexWrap: "wrap" }}>
        {MACRO_KEYS.map((m, i) => {
          const v = macro[m.key], d = v !== null && v >= m.danger;
          return (
            <div key={m.key} style={{ flex: "1 1 110px", padding: "7px 12px", background: d ? "#4a000015" : "#0d1117", borderRight: i < MACRO_KEYS.length - 1 ? "1px solid #21262d" : "none" }}>
              <div style={{ fontSize: 8, color: "#555", textTransform: "uppercase", letterSpacing: 1 }}>{m.label}</div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 3 }}>
                <input type="number" step="0.01" value={v ?? ""} placeholder="—" onChange={(e) => setMacro((p) => ({ ...p, [m.key]: e.target.value ? parseFloat(e.target.value) : null }))} style={{ width: 68, background: "transparent", border: "none", borderBottom: "1px solid #333", color: d ? "#ff5252" : v !== null ? "#69f0ae" : "#555", fontSize: 15, fontWeight: 700, fontFamily: "inherit", outline: "none", padding: 0 }} />
                <span style={{ fontSize: 9, color: "#555" }}>{m.unit}</span>
              </div>
            </div>
          );
        })}
        {/* HY OAS in macro strip */}
        <div style={{ flex: "1 1 110px", padding: "7px 12px", background: macro.hyOas && macro.hyOas >= 400 ? "#4a000015" : "#0d1117", borderRight: "1px solid #21262d" }}>
          <div style={{ fontSize: 8, color: "#555", textTransform: "uppercase", letterSpacing: 1 }}>HY OAS</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 3 }}>
            <input type="number" step="1" value={macro.hyOas ?? ""} placeholder="—" onChange={(e) => setMacro((p) => ({ ...p, hyOas: e.target.value ? parseFloat(e.target.value) : null }))} style={{ width: 68, background: "transparent", border: "none", borderBottom: "1px solid #333", color: macro.hyOas && macro.hyOas >= 400 ? "#ff5252" : macro.hyOas ? "#69f0ae" : "#555", fontSize: 15, fontWeight: 700, fontFamily: "inherit", outline: "none", padding: 0 }} />
            <span style={{ fontSize: 9, color: "#555" }}>bps</span>
          </div>
        </div>
        <div style={{ flex: "1 1 110px", padding: "7px 12px", background: "#0d1117" }}>
          <div style={{ fontSize: 8, color: "#555", textTransform: "uppercase", letterSpacing: 1 }}>10Y-SOFR</div>
          <div style={{ fontSize: 15, fontWeight: 700, color: macro.yield10y && macro.sofr ? (macro.yield10y - macro.sofr) > 0.8 ? "#ffd740" : "#69f0ae" : "#555" }}>
            {macro.yield10y && macro.sofr ? `${((macro.yield10y - macro.sofr) * 100).toFixed(0)}bp` : "—"}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", borderBottom: "1px solid #21262d", background: "#0d1117", overflowX: "auto" }}>
        {["watchlist", "sentiment", "alerts", "events", "accounts", "log"].map((t) => (
          <button key={t} onClick={() => setTab(t)} style={{ padding: "8px 14px", background: "none", border: "none", borderBottom: tab === t ? "2px solid #448aff" : "2px solid transparent", color: tab === t ? "#fff" : "#555", fontSize: 9, cursor: "pointer", fontFamily: "inherit", textTransform: "uppercase", letterSpacing: 1, fontWeight: tab === t ? 600 : 400, whiteSpace: "nowrap" }}>
            {t === "alerts" && alerts.length > 0 ? `ALERTS (${alerts.length})` : t === "sentiment" ? "🧠 SENTIMENT" : t}
          </button>
        ))}
      </div>

      <div style={{ padding: "12px 16px" }}>
        {tab === "watchlist" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, flexWrap: "wrap", gap: 5 }}>
              <button onClick={() => setInstrumentModal({ mode: "add" })} style={{ background: "linear-gradient(135deg, #1565c0, #0d47a1)", border: "none", borderRadius: 6, padding: "5px 12px", color: "#fff", fontSize: 10, cursor: "pointer", fontFamily: "inherit", fontWeight: 600 }}>＋ Add</button>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                <button onClick={handleExport} style={{ background: "#1a1a2e", border: "1px solid #333", borderRadius: 4, padding: "3px 8px", color: "#888", fontSize: 8, cursor: "pointer", fontFamily: "inherit" }}>⬇ Export</button>
                <button onClick={handleImport} style={{ background: "#1a1a2e", border: "1px solid #333", borderRadius: 4, padding: "3px 8px", color: "#888", fontSize: 8, cursor: "pointer", fontFamily: "inherit" }}>⬆ Import</button>
                <button onClick={handleZeroAllSignals} style={{ background: "#1a1a2e", border: "1px solid #ffd74033", borderRadius: 4, padding: "3px 8px", color: "#ffd740", fontSize: 8, cursor: "pointer", fontFamily: "inherit" }}>⊘ Zero Signals</button>
                <button onClick={handleResetSentiment} style={{ background: "#1a1a2e", border: "1px solid #ff174433", borderRadius: 4, padding: "3px 8px", color: "#ff5252", fontSize: 8, cursor: "pointer", fontFamily: "inherit" }}>↺ Reset Sentiment</button>
              </div>
            </div>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 8, padding: "6px 8px", background: "#0d1117", borderRadius: 6, border: "1px solid #21262d" }}>
              <div style={{ fontSize: 8, color: "#555", alignSelf: "center", marginRight: 4 }}>STATUS:</div>
              {[{ l: "🚨 TRIGGERED", c: "#ff1744", d: "At/below revised" }, { l: "🚨 CRITICAL", c: "#ff5252", d: "<3%" }, { l: "⚠️ APPROACHING", c: "#ffd740", d: "3–7%" }, { l: "👀 WATCHING", c: "#69f0ae", d: "7–15%" }, { l: "✅ SAFE", c: "#448aff", d: "15%+" }].map((s) => (
                <div key={s.l} style={{ display: "flex", alignItems: "center", gap: 4 }}><div style={{ width: 6, height: 6, borderRadius: 3, background: s.c }} /><div style={{ fontSize: 8, color: s.c, fontWeight: 600 }}>{s.l}</div><div style={{ fontSize: 7, color: "#444" }}>{s.d}</div></div>
              ))}
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10 }}>
                <thead><tr style={{ borderBottom: "1px solid #21262d" }}>
                  {["Ticker", "Class", "Current", "Limit ⬇", "Sent.", "Entry", "Proximity", "Status", "Acct", ""].map((h) => (
                    <th key={h} style={{ padding: "6px 5px", textAlign: "left", color: "#444", fontSize: 8, textTransform: "uppercase", letterSpacing: 1, fontWeight: 500 }}>{h}</th>
                  ))}
                </tr></thead>
                <tbody>
                  {sortedWatchlist.map((w, i) => {
                    const p = prices[w.ticker]; const prox = getProximity(p, w.entry); const sel = selectedTicker === w.ticker;
                    return (
                      <tr key={w.ticker} onClick={() => setSelectedTicker(sel ? null : w.ticker)} style={{ borderBottom: "1px solid #12121f", cursor: "pointer", background: sel ? "#1a1a3a" : i % 2 === 0 ? "#0a0a1a" : "#0e0e1e" }}>
                        <td style={{ padding: "7px 5px", fontWeight: 700, color: "#fff", fontSize: 11 }}>{w.ticker} {w.hasOverride && <span style={{ color: "#448aff", fontSize: 8 }}>★</span>}</td>
                        <td style={{ padding: "7px 5px", color: "#666", fontSize: 8 }}>{w.class}</td>
                        <td style={{ padding: "7px 5px", fontWeight: 600, color: p ? "#fff" : "#333", fontSize: 11 }}>{p ? formatPrice(p) : "—"}</td>
                        <td style={{ padding: "7px 5px", color: "#ffd740", fontSize: 10 }}>{formatPrice(w.limit)}</td>
                        <td style={{ padding: "7px 5px", color: w.haircut > 0.05 ? "#ff5252" : w.haircut > 0 ? "#ffd740" : "#69f0ae", fontSize: 9 }}>{w.haircut > 0 ? "-" : ""}{formatPct(Math.abs(w.haircut))}</td>
                        <td style={{ padding: "7px 5px", color: "#ff5252", fontSize: 11, fontWeight: 700 }}>{formatPrice(w.entry)}</td>
                        <td style={{ padding: "7px 5px", width: 100 }}><ProximityBar current={p} limit={w.limit} revised={w.entry} />{prox.pct !== null && <div style={{ fontSize: 7, color: prox.color, marginTop: 1 }}>{(prox.pct * 100).toFixed(1)}%</div>}</td>
                        <td style={{ padding: "7px 5px" }}><StatusPill text={prox.status} color={prox.color} /></td>
                        <td style={{ padding: "7px 5px" }}><AccountBadge account={w.account} /></td>
                        <td style={{ padding: "7px 3px", whiteSpace: "nowrap" }}>
                          <button onClick={(e) => { e.stopPropagation(); setInstrumentModal({ mode: "edit", item: w }); }} style={{ background: "none", border: "none", color: "#448aff", fontSize: 10, cursor: "pointer", padding: "1px 3px" }}>✎</button>
                          <button onClick={(e) => { e.stopPropagation(); setConfirmDelete({ type: "watchlist", ticker: w.ticker }); }} style={{ background: "none", border: "none", color: "#ff5252", fontSize: 10, cursor: "pointer", padding: "1px 3px" }}>✕</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {selectedTicker && (() => { const w = enrichedWatchlist.find((x) => x.ticker === selectedTicker); const p = prices[selectedTicker]; if (!w) return null; const prox = getProximity(p, w.entry); return (
              <div style={{ marginTop: 12, background: "#111122", border: `1px solid ${prox.color}33`, borderRadius: 8, padding: 12 }}>
                <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 600, color: prox.color, fontSize: 11, marginBottom: 6 }}>📝 {w.ticker} — {w.hasOverride ? "Per-Ticker ★" : "Global"}</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: "5px 12px", fontSize: 10 }}>
                  <div><span style={{ color: "#555" }}>Current:</span> <span style={{ color: "#fff" }}>{p ? formatPrice(p) : "—"}</span></div>
                  <div><span style={{ color: "#555" }}>Limit ⬇:</span> <span style={{ color: "#ffd740" }}>{formatPrice(w.limit)}</span></div>
                  <div><span style={{ color: "#555" }}>Sentiment:</span> <span style={{ color: w.haircut > 0.05 ? "#ff5252" : "#ffd740" }}>-{formatPct(w.haircut)}</span></div>
                  <div><span style={{ color: "#555" }}>Entry:</span> <span style={{ color: "#ff5252", fontWeight: 700 }}>{formatPrice(w.entry)}</span></div>
                </div>
              </div>
            ); })()}
            <div style={{ marginTop: 16, borderTop: "1px solid #21262d", paddingTop: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <div style={{ fontSize: 10, fontWeight: 600, color: "#ffd740", fontFamily: "'Space Grotesk', sans-serif" }}>⚡ BNPL SOLVENCY SPEAR</div>
                <button onClick={() => setBnplModal({ mode: "add" })} style={{ background: "#1a1a2e", border: "1px solid #ffd74033", borderRadius: 4, padding: "2px 8px", color: "#ffd740", fontSize: 8, cursor: "pointer", fontFamily: "inherit" }}>＋</button>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {bnpl.map((b) => { const p = prices[b.ticker]; return (
                  <div key={b.ticker} style={{ flex: "1 1 140px", background: "#0e0e1e", border: "1px solid #1a1a2e", borderRadius: 7, padding: 8, position: "relative" }}>
                    <div style={{ position: "absolute", top: 4, right: 4, display: "flex", gap: 1 }}>
                      <button onClick={() => setBnplModal({ mode: "edit", item: b })} style={{ background: "none", border: "none", color: "#448aff", fontSize: 9, cursor: "pointer" }}>✎</button>
                      <button onClick={() => setConfirmDelete({ type: "bnpl", ticker: b.ticker })} style={{ background: "none", border: "none", color: "#ff5252", fontSize: 9, cursor: "pointer" }}>✕</button>
                    </div>
                    <div style={{ fontWeight: 700, color: "#fff", fontSize: 11 }}>{b.ticker} <span style={{ fontSize: 14, fontWeight: 600, color: p ? "#fff" : "#333", float: "right", marginRight: 30 }}>{p ? formatPrice(p) : "—"}</span></div>
                    <div style={{ fontSize: 8, color: "#555" }}>{b.name}</div>
                    <div style={{ fontSize: 8, color: b.risk.includes("HIGH") ? "#ff5252" : b.risk.includes("MEDIUM") ? "#ffd740" : "#69f0ae", marginTop: 3 }}>{b.risk}</div>
                  </div>
                ); })}
              </div>
            </div>
          </div>
        )}

        {tab === "sentiment" && (
          <div>
            <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 13, fontWeight: 700, color: "#fff", marginBottom: 4 }}>🧠 Global Sentiment Engine</div>
            <div style={{ fontSize: 10, color: "#666", marginBottom: 12, lineHeight: 1.6 }}>
              <strong style={{ color: "#69f0ae" }}>📡 Street factors</strong> auto-signal from FRED data (10Y, VIX, HY OAS). Sliders move on Refresh.
              <strong style={{ color: "#448aff" }}> 🧠 Navarra factors</strong> are your manual conviction — <strong style={{ color: "#888" }}>📊 reference data</strong> shown for context but never overrides your slider.
              <strong style={{ color: "#888" }}> DIX:</strong> manual, check <a href="https://squeezemetrics.com/monitor/dix" target="_blank" rel="noopener noreferrer" style={{ color: "#448aff" }}>squeezemetrics.com</a>.
            </div>
            <SentimentEngine factors={globalFactors} onChange={setGlobalFactors} limit={0} mode="global" referenceData={referenceData} />
            <div style={{ marginTop: 14, fontSize: 9, color: "#444", lineHeight: 1.8 }}>
              <strong style={{ color: "#888" }}>Formula:</strong> Revised = Limit × (1 - Σ(wᵢ × sᵢ))
              <br /><strong style={{ color: "#888" }}>Baseline:</strong> 12.5% equal weight. Override per-ticker via Edit → Sentiment Engine.
              {enrichedWatchlist.filter((w) => w.hasOverride).length > 0 && <><br /><strong style={{ color: "#448aff" }}>★ Overrides:</strong> {enrichedWatchlist.filter((w) => w.hasOverride).map((w) => w.ticker).join(", ")}</>}
            </div>
          </div>
        )}

        {tab === "alerts" && (
          <div>
            <div style={{ fontSize: 10, color: "#666", marginBottom: 12 }}>7% proximity to revised limit. Browser notifications when permitted.</div>
            {alerts.length === 0 ? <div style={{ textAlign: "center", padding: 30, color: "#333", fontSize: 10 }}>📭 No alerts.</div> : alerts.map((a, i) => (
              <div key={i} style={{ background: "#1a0a0a", border: "1px solid #ff174433", borderRadius: 7, padding: 8, marginBottom: 5, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div><span style={{ fontWeight: 700, color: "#fff", marginRight: 5, fontSize: 11 }}>{a.ticker}</span><StatusPill text={a.status} color={a.status.includes("TRIGGERED") || a.status.includes("CRITICAL") ? "#ff5252" : "#ffd740"} /><div style={{ fontSize: 8, color: "#555", marginTop: 2 }}>{formatPrice(a.price)} → Entry: {formatPrice(a.entry)} | <AccountBadge account={a.account} /> | {a.time}</div></div>
                <button onClick={() => { setSelectedTicker(a.ticker); setTab("watchlist"); }} style={{ background: "#1565c0", border: "none", borderRadius: 3, padding: "2px 8px", color: "#fff", fontSize: 8, cursor: "pointer", fontFamily: "inherit" }}>VIEW</button>
              </div>
            ))}
          </div>
        )}

        {tab === "events" && (
          <div>
            <div style={{ fontSize: 10, fontWeight: 600, color: "#448aff", marginBottom: 8, fontFamily: "'Space Grotesk', sans-serif" }}>📅 VERTICAL VIGILANCE</div>
            {EVENTS.map((e, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", borderBottom: "1px solid #12121f" }}>
                <div style={{ width: 50, fontSize: 9, color: "#555" }}>{e.date}</div><div style={{ width: 18, fontSize: 13 }}>{e.risk}</div><div style={{ color: "#e0e0e0", fontSize: 10, flex: 1 }}>{e.event}</div><div style={{ fontSize: 8, color: "#448aff" }}>{e.tickers}</div>
              </div>
            ))}
          </div>
        )}

        {tab === "accounts" && (
          <div>
            <div style={{ fontSize: 10, fontWeight: 600, color: "#69f0ae", marginBottom: 8, fontFamily: "'Space Grotesk', sans-serif" }}>🏦 ACCOUNT ALLOCATION</div>
            {ACCOUNT_OPTIONS.map((a) => {
              const c = { HSA: "#4caf50", "Roth IRA": "#448aff", "Trad IRA": "#ff9800", Individual: "#ab47bc" };
              const d = { HSA: "Triple tax-free compounders", "Roth IRA": "Tax-free growth, no RMDs", "Trad IRA": "Deduct now, deferred recovery", Individual: "Tax-loss harvest + options" };
              const t = enrichedWatchlist.filter((w) => w.account === a).map((w) => w.ticker).join(", ") || "—";
              return (<div key={a} style={{ background: c[a] + "11", border: `1px solid ${c[a]}33`, borderRadius: 7, padding: 10, marginBottom: 6 }}><div style={{ display: "flex", justifyContent: "space-between" }}><div style={{ fontWeight: 700, color: c[a], fontSize: 12, fontFamily: "'Space Grotesk', sans-serif" }}>{a}</div><div style={{ fontSize: 9, color: "#888" }}>{t}</div></div><div style={{ fontSize: 9, color: "#666", marginTop: 3 }}>{d[a]}</div></div>);
            })}
          </div>
        )}

        {tab === "log" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}><div style={{ fontSize: 10, fontWeight: 600, color: "#888" }}>📋 LOG</div><button onClick={() => setFetchLog([])} style={{ background: "#333", border: "none", borderRadius: 3, padding: "2px 8px", color: "#666", fontSize: 8, cursor: "pointer", fontFamily: "inherit" }}>CLEAR</button></div>
            <div style={{ background: "#0d1117", border: "1px solid #21262d", borderRadius: 5, padding: 8, maxHeight: 350, overflowY: "auto", fontSize: 9, lineHeight: 1.8 }}>
              {fetchLog.length === 0 ? <div style={{ color: "#333" }}>Empty.</div> : fetchLog.map((l, i) => <div key={i} style={{ color: l.includes("✗") ? "#ff5252" : l.includes("🚨") ? "#ffd740" : l.includes("✓") ? "#69f0ae" : "#555" }}>{l}</div>)}
            </div>
          </div>
        )}
      </div>

      <div style={{ borderTop: "1px solid #21262d", padding: "6px 16px", fontSize: 8, color: "#1a1a1a", display: "flex", justifyContent: "space-between", flexWrap: "wrap" }}>
        <div>Navarra OMS v0.5 | Option 3: Street auto-signal + Navarra manual w/ reference | Finnhub + FRED</div>
        <div>Revised = Limit × (1 - Σ(wᵢ × sᵢ))</div>
      </div>

      <style>{`
        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.6; } }
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: #0a0a1a; }
        ::-webkit-scrollbar-thumb { background: #333; border-radius: 2px; }
        input[type="number"]::-webkit-inner-spin-button, input[type="number"]::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
        input[type="number"] { -moz-appearance: textfield; }
        input[type="range"] { height: 4px; }
      `}</style>
    </div>
  );
}
