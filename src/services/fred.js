const FRED_SERIES = [
  { id: "DGS10", key: "yield10y", label: "10Y Yield" },
  { id: "SOFR", key: "sofr", label: "SOFR" },
  { id: "VIXCLS", key: "vix", label: "VIX" },
  { id: "DCOILWTICO", key: "wti", label: "WTI Crude" },
  { id: "BAMLH0A0HYM2", key: "hyOas", label: "HY OAS" },
];

/**
 * Fetch macro indicators from FRED API.
 * Uses /fred-api proxy to avoid CORS in dev.
 *
 * @param {string} apiKey - FRED API key
 * @param {function} [onProgress] - Callback: (label, value|null, date|null, error?)
 * @returns {Promise<object>} - { yield10y, sofr, vix, wti, hyOas }
 */
export async function fetchMacro(apiKey, onProgress = null) {
  const result = {};

  for (const s of FRED_SERIES) {
    try {
      const url = `/fred-api/fred/series/observations?series_id=${s.id}&api_key=${apiKey}&file_type=json&sort_order=desc&limit=5`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const obs = data.observations?.find((o) => o.value && o.value !== ".");
      if (obs) {
        result[s.key] = parseFloat(obs.value);
        onProgress?.(s.label, obs.value, obs.date, null);
      } else {
        onProgress?.(s.label, null, null, "no data");
      }
    } catch (e) {
      onProgress?.(s.label, null, null, e.message);
    }
  }

  return result;
}

/**
 * Fetch CPI data from FRED and compute 3-month annualized rate.
 *
 * @param {string} apiKey - FRED API key
 * @returns {Promise<string|null>} - Reference label like "3m ann: 3.8% ↑ accelerating"
 */
export async function fetchCpiReference(apiKey) {
  try {
    const url = `/fred-api/fred/series/observations?series_id=CPIAUCSL&api_key=${apiKey}&file_type=json&sort_order=desc&limit=5`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const vals = data.observations
      ?.filter((o) => o.value !== ".")
      .map((o) => parseFloat(o.value))
      .slice(0, 4);

    if (!vals || vals.length < 4) return null;

    const threeMonthRate = (Math.pow(vals[0] / vals[3], 4) - 1) * 100;
    const twelveMonthRate =
      vals.length >= 2
        ? (Math.pow(vals[0] / vals[vals.length - 1], 12 / (vals.length - 1)) - 1) * 100
        : null;

    const trend = threeMonthRate > (twelveMonthRate || 0) ? "↑ accelerating" : "↓ decelerating";
    return `3m ann: ${threeMonthRate.toFixed(1)}% ${trend}`;
  } catch {
    return null;
  }
}

/**
 * Compute BNPL stress composite from price data.
 *
 * @param {string[]} bnplTickers
 * @param {object} prices - { ticker: price, ... }
 * @returns {string|null} - Reference label
 */
export function computeBnplReference(bnplTickers, prices) {
  const withPrices = bnplTickers.filter((t) => prices[t]);
  if (withPrices.length === 0) return null;
  const avg = withPrices.reduce((s, t) => s + prices[t], 0) / withPrices.length;
  return `Avg BNPL price: $${avg.toFixed(2)} across ${withPrices.length} names`;
}
