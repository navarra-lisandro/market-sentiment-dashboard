/**
 * Fetch stock quotes from Finnhub API.
 *
 * @param {string[]} tickers - Array of ticker symbols
 * @param {string} apiKey - Finnhub API key
 * @param {function} [onProgress] - Callback for per-ticker progress: (ticker, price|null, error?)
 * @param {number} [delayMs=120] - Delay between requests to respect rate limits
 * @returns {Promise<{ prices: object, successCount: number, errorCount: number }>}
 */
export async function fetchQuotes(tickers, apiKey, onProgress = null, delayMs = 120) {
  const prices = {};
  let successCount = 0;
  let errorCount = 0;

  for (const ticker of tickers) {
    try {
      const res = await fetch(
        `https://finnhub.io/api/v1/quote?symbol=${ticker}&token=${apiKey}`
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      if (data.c && data.c > 0) {
        prices[ticker] = data.c;
        successCount++;
        onProgress?.(ticker, data.c, null);
      } else {
        onProgress?.(ticker, null, "no data");
      }
    } catch (err) {
      errorCount++;
      onProgress?.(ticker, null, err.message);
    }

    if (delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }

  return { prices, successCount, errorCount };
}

/**
 * Fetch SPY SMA indicators from Finnhub for DMA reference.
 *
 * @param {string} apiKey - Finnhub API key
 * @returns {Promise<{ spyPrice: number|null, sma50: number|null, sma200: number|null, label: string|null }>}
 */
export async function fetchSpyDma(apiKey) {
  try {
    const now = Math.floor(Date.now() / 1000);
    const from = now - 86400 * 250;
    const [r50, r200] = await Promise.all([
      fetch(`https://finnhub.io/api/v1/indicator?symbol=SPY&resolution=D&from=${from}&to=${now}&indicator=sma&timeperiod=50&token=${apiKey}`),
      fetch(`https://finnhub.io/api/v1/indicator?symbol=SPY&resolution=D&from=${from}&to=${now}&indicator=sma&timeperiod=200&token=${apiKey}`),
    ]);
    const d50 = await r50.json();
    const d200 = await r200.json();
    const sma50 = d50.sma?.[d50.sma.length - 1] ?? null;
    const sma200 = d200.sma?.[d200.sma.length - 1] ?? null;

    return { sma50, sma200 };
  } catch {
    return { sma50: null, sma200: null };
  }
}

/**
 * Build SPY DMA reference label from price and SMAs.
 *
 * @param {number} spyPrice
 * @param {number|null} sma50
 * @param {number|null} sma200
 * @returns {string|null}
 */
export function buildSpyDmaLabel(spyPrice, sma50, sma200) {
  if (!spyPrice || !sma50 || !sma200) return null;
  const above50 = spyPrice > sma50;
  const above200 = spyPrice > sma200;

  if (above50 && above200) return `SPY $${spyPrice.toFixed(0)}: above 50 & 200 DMA 🐂`;
  if (!above50 && !above200) return `SPY $${spyPrice.toFixed(0)}: below 50 & 200 DMA 🐻`;
  if (above50) return `SPY $${spyPrice.toFixed(0)}: above 50, below 200 DMA ⚠️`;
  return `SPY $${spyPrice.toFixed(0)}: below 50, above 200 DMA ⚠️`;
}
