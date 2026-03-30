/**
 * Format a number as a USD price string.
 * @param {number|null} val
 * @returns {string}
 */
export function formatPrice(val) {
  if (!val) return "—";
  return val >= 1000
    ? `$${val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `$${val.toFixed(2)}`;
}

/**
 * Format a decimal as a percentage string (e.g., 0.085 → "8.5%").
 * @param {number} val
 * @returns {string}
 */
export function formatPct(val) {
  return `${(val * 100).toFixed(1)}%`;
}
