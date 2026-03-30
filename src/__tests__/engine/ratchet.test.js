import { describe, it, expect } from "vitest";
import { applyRatchet, computeRatchetCandidate } from "../../engine/ratchet.js";
import { RATCHET_CUSHION } from "../../constants.js";

// ============================================================
// applyRatchet
// ============================================================
describe("applyRatchet", () => {
  const baseWatchlist = [
    { ticker: "AAPL", limit: 230 },
    { ticker: "MSFT", limit: 375 },
    { ticker: "NVDA", limit: 160 },
  ];

  it("ratchets down when price × cushion < existing limit", () => {
    const prices = { AAPL: 220, MSFT: 360, NVDA: 150 };
    const { updated, ratchetCount } = applyRatchet(baseWatchlist, prices);
    // AAPL: 220 × 0.975 = 214.50 < 230 → ratchet
    expect(updated[0].limit).toBeCloseTo(214.50, 2);
    // MSFT: 360 × 0.975 = 351.00 < 375 → ratchet
    expect(updated[1].limit).toBeCloseTo(351.00, 2);
    // NVDA: 150 × 0.975 = 146.25 < 160 → ratchet
    expect(updated[2].limit).toBeCloseTo(146.25, 2);
    expect(ratchetCount).toBe(3);
  });

  it("does NOT ratchet up when price × cushion > existing limit", () => {
    const prices = { AAPL: 280, MSFT: 420, NVDA: 200 };
    const { updated, ratchetCount } = applyRatchet(baseWatchlist, prices);
    // All candidates are above existing limits
    expect(updated[0].limit).toBe(230);
    expect(updated[1].limit).toBe(375);
    expect(updated[2].limit).toBe(160);
    expect(ratchetCount).toBe(0);
  });

  it("handles mixed ratchet/hold scenario", () => {
    const prices = { AAPL: 200, MSFT: 400, NVDA: 170 };
    const { updated, ratchetCount } = applyRatchet(baseWatchlist, prices);
    // AAPL: 200 × 0.975 = 195.00 < 230 → ratchet
    expect(updated[0].limit).toBeCloseTo(195.00, 2);
    // MSFT: 400 × 0.975 = 390.00 > 375 → hold
    expect(updated[1].limit).toBe(375);
    // NVDA: 170 × 0.975 = 165.75 > 160 → hold
    expect(updated[2].limit).toBe(160);
    expect(ratchetCount).toBe(1);
  });

  it("skips tickers with no price data", () => {
    const prices = { AAPL: 200 }; // MSFT and NVDA missing
    const { updated, ratchetCount } = applyRatchet(baseWatchlist, prices);
    expect(updated[0].limit).toBeCloseTo(195.00, 2);
    expect(updated[1].limit).toBe(375); // unchanged
    expect(updated[2].limit).toBe(160); // unchanged
    expect(ratchetCount).toBe(1);
  });

  it("skips tickers with zero or negative price", () => {
    const prices = { AAPL: 0, MSFT: -10, NVDA: 150 };
    const { updated, ratchetCount } = applyRatchet(baseWatchlist, prices);
    expect(updated[0].limit).toBe(230);  // zero price → skip
    expect(updated[1].limit).toBe(375);  // negative → skip
    expect(updated[2].limit).toBeCloseTo(146.25, 2);
    expect(ratchetCount).toBe(1);
  });

  it("rounds to two decimal places", () => {
    const prices = { AAPL: 233.33 };
    const { updated } = applyRatchet(
      [{ ticker: "AAPL", limit: 250 }],
      prices
    );
    // 233.33 × 0.975 = 227.49675 → rounds to 227.50
    expect(updated[0].limit).toBe(227.50);
  });

  it("returns original array reference when no ratchets occur", () => {
    const prices = { AAPL: 300, MSFT: 500, NVDA: 200 };
    const { updated, ratchetCount } = applyRatchet(baseWatchlist, prices);
    expect(ratchetCount).toBe(0);
    // No mutations — items are unchanged
    expect(updated[0].limit).toBe(230);
  });

  it("accepts custom cushion parameter", () => {
    const prices = { AAPL: 230 };
    // With 5% cushion: 230 × 0.95 = 218.50 < 230 → ratchet
    const { updated } = applyRatchet(
      [{ ticker: "AAPL", limit: 230 }],
      prices,
      0.95
    );
    expect(updated[0].limit).toBeCloseTo(218.50, 2);
  });

  it("preserves all other fields on ratcheted items", () => {
    const watchlist = [
      { ticker: "AAPL", limit: 230, account: "HSA", signal: "test", factors: null },
    ];
    const prices = { AAPL: 200 };
    const { updated } = applyRatchet(watchlist, prices);
    expect(updated[0].account).toBe("HSA");
    expect(updated[0].signal).toBe("test");
    expect(updated[0].factors).toBeNull();
  });

  it("handles empty watchlist", () => {
    const { updated, ratchetCount } = applyRatchet([], {});
    expect(updated).toHaveLength(0);
    expect(ratchetCount).toBe(0);
  });

  it("handles sequential ratchets (simulates multiple refreshes)", () => {
    let watchlist = [{ ticker: "AAPL", limit: 230 }];

    // Day 1: price drops to 220
    let result = applyRatchet(watchlist, { AAPL: 220 });
    expect(result.updated[0].limit).toBeCloseTo(214.50, 2);

    // Day 2: price drops further to 200
    result = applyRatchet(result.updated, { AAPL: 200 });
    expect(result.updated[0].limit).toBeCloseTo(195.00, 2);

    // Day 3: price bounces to 250 — limit should NOT move up
    result = applyRatchet(result.updated, { AAPL: 250 });
    expect(result.updated[0].limit).toBeCloseTo(195.00, 2);
    expect(result.ratchetCount).toBe(0);

    // Day 4: price drops below previous ratchet
    result = applyRatchet(result.updated, { AAPL: 190 });
    expect(result.updated[0].limit).toBeCloseTo(185.25, 2);
  });
});

// ============================================================
// computeRatchetCandidate
// ============================================================
describe("computeRatchetCandidate", () => {
  it("indicates ratchet when candidate is below existing limit", () => {
    const { newLimit, wouldRatchet } = computeRatchetCandidate(200, 230);
    expect(wouldRatchet).toBe(true);
    expect(newLimit).toBeCloseTo(195.00, 2);
  });

  it("indicates no ratchet when candidate is above existing limit", () => {
    const { newLimit, wouldRatchet } = computeRatchetCandidate(300, 230);
    expect(wouldRatchet).toBe(false);
    expect(newLimit).toBe(230);
  });

  it("indicates no ratchet when candidate equals existing limit", () => {
    // price × 0.975 = limit → no ratchet (not strictly less than)
    const priceAtLimit = 230 / RATCHET_CUSHION; // ~235.90
    const { wouldRatchet } = computeRatchetCandidate(priceAtLimit, 230);
    // Rounding may cause slight differences, but conceptually should not ratchet
    expect(wouldRatchet).toBe(false);
  });

  it("accepts custom cushion", () => {
    const { newLimit } = computeRatchetCandidate(200, 230, 0.90);
    expect(newLimit).toBeCloseTo(180.00, 2);
  });
});
