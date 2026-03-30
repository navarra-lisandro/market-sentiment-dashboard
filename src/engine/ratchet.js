import { RATCHET_CUSHION } from "../constants.js";

/**
 * Apply ratchet-down logic to a watchlist based on current prices.
 * Limits only move down (chase deterioration), never up (never chase rallies).
 * Manual limit edits become the new floor — ratchet continues from there.
 *
 * @param {Array} watchlist - Current watchlist items
 * @param {object} prices - { ticker: currentPrice, ... }
 * @param {number} [cushion=RATCHET_CUSHION] - Multiplier (e.g., 0.975 = 2.5% below)
 * @returns {{ updated: Array, ratchetCount: number }}
 */
export function applyRatchet(watchlist, prices, cushion = RATCHET_CUSHION) {
  let ratchetCount = 0;

  const updated = watchlist.map((w) => {
    const price = prices[w.ticker];
    if (!price || price <= 0) return w;

    const candidate = Math.round(price * cushion * 100) / 100;

    if (candidate < w.limit) {
      ratchetCount++;
      return { ...w, limit: candidate };
    }

    return w;
  });

  return { updated, ratchetCount };
}

/**
 * Compute the ratchet candidate for a single price.
 * Useful for preview/display without mutating state.
 *
 * @param {number} currentPrice
 * @param {number} existingLimit
 * @param {number} [cushion=RATCHET_CUSHION]
 * @returns {{ newLimit: number, wouldRatchet: boolean }}
 */
export function computeRatchetCandidate(currentPrice, existingLimit, cushion = RATCHET_CUSHION) {
  const candidate = Math.round(currentPrice * cushion * 100) / 100;
  return {
    newLimit: candidate < existingLimit ? candidate : existingLimit,
    wouldRatchet: candidate < existingLimit,
  };
}
