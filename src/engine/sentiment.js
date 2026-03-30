import { ALL_FACTORS, STREET_FACTORS, PROXIMITY_THRESHOLDS } from "../constants.js";

/**
 * Compute revised limit (entry price) using weighted factor model.
 *
 * Formula: Entry = Limit × (1 - Σ(wᵢ × sᵢ))
 *
 * @param {number} limit - Base limit price
 * @param {object|null} factors - Per-ticker factor overrides (null = use global)
 * @param {object} globalFactors - Global factor weights/signals
 * @returns {{ revised: number, haircut: number }}
 */
export function calcRevisedLimit(limit, factors, globalFactors) {
  const effective = factors || globalFactors;
  let totalHaircut = 0;

  ALL_FACTORS.forEach((f) => {
    const eff = effective[f.id] || { weight: 0, signal: 0 };
    totalHaircut += eff.weight * eff.signal;
  });

  return {
    revised: limit * (1 - totalHaircut),
    haircut: totalHaircut,
  };
}

/**
 * Auto-compute Street factor signals from macro data.
 * Normalizes: below danger = bullish (negative), above = bearish (positive).
 * Signal is clamped to [-1, 1] and rounded to nearest 0.05.
 *
 * @param {object} macro - { yield10y, vix, hyOas, ... }
 * @returns {object} - { factorId: signalValue, ... } for factors with normKey
 */
export function computeAutoSignals(macro) {
  const signals = {};

  STREET_FACTORS.forEach((f) => {
    if (!f.normKey || macro[f.normKey] == null) return;

    const val = macro[f.normKey];
    const danger = f.normDanger;
    const max = f.normMax;
    let signal;

    if (val <= danger * 0.8) {
      // Well below danger — bullish
      signal = -0.5 * ((danger - val) / (danger * 0.2));
      signal = Math.max(-1, signal);
    } else if (val <= danger) {
      // Approaching danger — mildly bearish
      signal = ((val - danger * 0.8) / (danger * 0.2)) * 0.2;
    } else {
      // Above danger — bearish, scaling to 1.0 at normMax
      signal = 0.2 + 0.8 * ((val - danger) / (max - danger));
      signal = Math.min(1, signal);
    }

    signals[f.id] = Math.round(signal * 20) / 20; // round to nearest 0.05
  });

  return signals;
}

/**
 * Determine proximity status of current price relative to a limit.
 *
 * @param {number|null} current - Current market price
 * @param {number} limit - Target limit/entry price
 * @returns {{ pct: number|null, status: string, color: string }}
 */
export function getProximity(current, limit) {
  if (!current || current <= 0) {
    return { pct: null, status: "NO DATA", color: "#555" };
  }

  const pct = (current - limit) / current;

  if (pct <= PROXIMITY_THRESHOLDS.TRIGGERED) {
    return { pct, status: "🚨 TRIGGERED", color: "#ff1744" };
  }
  if (pct < PROXIMITY_THRESHOLDS.CRITICAL) {
    return { pct, status: "🚨 CRITICAL", color: "#ff5252" };
  }
  if (pct < PROXIMITY_THRESHOLDS.APPROACHING) {
    return { pct, status: "⚠️ APPROACHING", color: "#ffd740" };
  }
  if (pct < PROXIMITY_THRESHOLDS.WATCHING) {
    return { pct, status: "👀 WATCHING", color: "#69f0ae" };
  }

  return { pct, status: "✅ SAFE", color: "#448aff" };
}
