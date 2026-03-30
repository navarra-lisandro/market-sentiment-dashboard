import { describe, it, expect } from "vitest";
import { calcRevisedLimit, computeAutoSignals, getProximity } from "../../engine/sentiment.js";
import { ALL_FACTORS, DEFAULT_GLOBAL_FACTORS } from "../../constants.js";

// ============================================================
// calcRevisedLimit
// ============================================================
describe("calcRevisedLimit", () => {
  it("returns original limit when all signals are zero", () => {
    const zeroFactors = Object.fromEntries(
      ALL_FACTORS.map((f) => [f.id, { weight: 0.125, signal: 0 }])
    );
    const { revised, haircut } = calcRevisedLimit(100, zeroFactors, zeroFactors);
    expect(haircut).toBe(0);
    expect(revised).toBe(100);
  });

  it("applies positive haircut (bearish signals reduce limit)", () => {
    const factors = Object.fromEntries(
      ALL_FACTORS.map((f) => [f.id, { weight: 0.125, signal: 0.5 }])
    );
    const { revised, haircut } = calcRevisedLimit(200, factors, factors);
    // 8 factors × 0.125 × 0.5 = 0.5 total haircut
    expect(haircut).toBeCloseTo(0.5, 5);
    expect(revised).toBeCloseTo(100, 5);
  });

  it("applies negative haircut (bullish signals increase limit)", () => {
    const factors = Object.fromEntries(
      ALL_FACTORS.map((f) => [f.id, { weight: 0.125, signal: -0.4 }])
    );
    const { revised, haircut } = calcRevisedLimit(200, factors, factors);
    // 8 × 0.125 × -0.4 = -0.4 → revised = 200 × (1 - (-0.4)) = 200 × 1.4 = 280
    expect(haircut).toBeCloseTo(-0.4, 5);
    expect(revised).toBeCloseTo(280, 5);
  });

  it("falls back to globalFactors when factors is null", () => {
    const global = Object.fromEntries(
      ALL_FACTORS.map((f) => [f.id, { weight: 0.1, signal: 0.2 }])
    );
    const { revised, haircut } = calcRevisedLimit(100, null, global);
    // 8 × 0.1 × 0.2 = 0.16
    expect(haircut).toBeCloseTo(0.16, 5);
    expect(revised).toBeCloseTo(84, 5);
  });

  it("handles mixed positive and negative signals", () => {
    const factors = {};
    ALL_FACTORS.forEach((f, i) => {
      factors[f.id] = { weight: 0.125, signal: i < 4 ? 0.5 : -0.5 };
    });
    const { haircut } = calcRevisedLimit(100, factors, factors);
    // 4 × 0.125 × 0.5 + 4 × 0.125 × (-0.5) = 0.25 - 0.25 = 0
    expect(haircut).toBeCloseTo(0, 5);
  });

  it("handles zero weights (factor disabled)", () => {
    const factors = Object.fromEntries(
      ALL_FACTORS.map((f) => [f.id, { weight: 0, signal: 1.0 }])
    );
    const { revised, haircut } = calcRevisedLimit(500, factors, factors);
    expect(haircut).toBe(0);
    expect(revised).toBe(500);
  });

  it("handles maximum bearish scenario (all weights max, all signals +1)", () => {
    const factors = Object.fromEntries(
      ALL_FACTORS.map((f) => [f.id, { weight: 0.25, signal: 1.0 }])
    );
    const { revised, haircut } = calcRevisedLimit(100, factors, factors);
    // 8 × 0.25 × 1.0 = 2.0 → revised = 100 × (1 - 2.0) = -100
    expect(haircut).toBeCloseTo(2.0, 5);
    expect(revised).toBeCloseTo(-100, 5);
  });

  it("handles a single active factor", () => {
    const factors = Object.fromEntries(
      ALL_FACTORS.map((f) => [f.id, { weight: 0, signal: 0 }])
    );
    factors["yield10y"] = { weight: 0.15, signal: 0.7 };
    const { haircut } = calcRevisedLimit(230, factors, factors);
    expect(haircut).toBeCloseTo(0.105, 5); // 0.15 × 0.7
  });

  it("per-ticker factors override global factors", () => {
    const global = Object.fromEntries(
      ALL_FACTORS.map((f) => [f.id, { weight: 0.125, signal: 0.1 }])
    );
    const perTicker = Object.fromEntries(
      ALL_FACTORS.map((f) => [f.id, { weight: 0.125, signal: 0.5 }])
    );
    const globalResult = calcRevisedLimit(100, null, global);
    const overrideResult = calcRevisedLimit(100, perTicker, global);
    expect(overrideResult.haircut).toBeGreaterThan(globalResult.haircut);
  });
});

// ============================================================
// computeAutoSignals
// ============================================================
describe("computeAutoSignals", () => {
  it("returns empty object when all macro values are null", () => {
    const result = computeAutoSignals({ yield10y: null, vix: null, hyOas: null });
    expect(Object.keys(result)).toHaveLength(0);
  });

  it("returns bearish signal when value is above danger zone", () => {
    const result = computeAutoSignals({ yield10y: 4.50 });
    expect(result.yield10y).toBeGreaterThan(0.2);
    expect(result.yield10y).toBeLessThanOrEqual(1.0);
  });

  it("returns bullish signal when value is well below danger zone", () => {
    const result = computeAutoSignals({ yield10y: 3.0 });
    expect(result.yield10y).toBeLessThan(0);
  });

  it("returns mild signal near danger zone", () => {
    const result = computeAutoSignals({ yield10y: 4.20 });
    expect(result.yield10y).toBeGreaterThanOrEqual(0);
    expect(result.yield10y).toBeLessThanOrEqual(0.25);
  });

  it("clamps signal at +1.0 when value exceeds normMax", () => {
    const result = computeAutoSignals({ yield10y: 6.0 });
    expect(result.yield10y).toBe(1.0);
  });

  it("clamps signal at -1.0 when value is extremely low", () => {
    const result = computeAutoSignals({ yield10y: 0.5 });
    expect(result.yield10y).toBe(-1.0);
  });

  it("rounds signals to nearest 0.05", () => {
    const result = computeAutoSignals({ vix: 30 });
    const remainder = Math.abs((result.vix * 20) % 1);
    expect(remainder).toBeCloseTo(0, 5);
  });

  it("computes HY OAS signal correctly", () => {
    // Below danger (400) — should be bullish or mildly bearish
    const low = computeAutoSignals({ hyOas: 300 });
    expect(low.hyOas).toBeLessThan(0.2);

    // Above danger — bearish
    const high = computeAutoSignals({ hyOas: 550 });
    expect(high.hyOas).toBeGreaterThan(0.2);
  });

  it("does not produce signal for factors without normKey", () => {
    // DIX has normKey: null — should never auto-signal
    const result = computeAutoSignals({ yield10y: 4.5, dix: 45 });
    expect(result.dix).toBeUndefined();
  });

  it("handles multiple macro values simultaneously", () => {
    const result = computeAutoSignals({ yield10y: 4.5, vix: 30, hyOas: 500 });
    expect(Object.keys(result)).toHaveLength(3);
    expect(result.yield10y).toBeDefined();
    expect(result.vix).toBeDefined();
    expect(result.hyOas).toBeDefined();
  });
});

// ============================================================
// getProximity
// ============================================================
describe("getProximity", () => {
  it("returns NO DATA for null current price", () => {
    const result = getProximity(null, 100);
    expect(result.pct).toBeNull();
    expect(result.status).toBe("NO DATA");
  });

  it("returns NO DATA for zero current price", () => {
    const result = getProximity(0, 100);
    expect(result.pct).toBeNull();
  });

  it("returns NO DATA for negative current price", () => {
    const result = getProximity(-10, 100);
    expect(result.pct).toBeNull();
  });

  it("returns TRIGGERED when current is at limit", () => {
    const result = getProximity(100, 100);
    expect(result.status).toContain("TRIGGERED");
    expect(result.pct).toBe(0);
  });

  it("returns TRIGGERED when current is below limit", () => {
    const result = getProximity(90, 100);
    expect(result.status).toContain("TRIGGERED");
    expect(result.pct).toBeLessThan(0);
  });

  it("returns CRITICAL when within 3%", () => {
    const result = getProximity(102, 100);
    expect(result.status).toContain("CRITICAL");
    expect(result.pct).toBeGreaterThan(0);
    expect(result.pct).toBeLessThan(0.03);
  });

  it("returns APPROACHING when within 3-7%", () => {
    const result = getProximity(105, 100);
    expect(result.status).toContain("APPROACHING");
    expect(result.pct).toBeGreaterThanOrEqual(0.03);
    expect(result.pct).toBeLessThan(0.07);
  });

  it("returns WATCHING when within 7-15%", () => {
    const result = getProximity(112, 100);
    expect(result.status).toContain("WATCHING");
    expect(result.pct).toBeGreaterThanOrEqual(0.07);
    expect(result.pct).toBeLessThan(0.15);
  });

  it("returns SAFE when 15%+ above", () => {
    const result = getProximity(130, 100);
    expect(result.status).toContain("SAFE");
    expect(result.pct).toBeGreaterThanOrEqual(0.15);
  });

  it("handles exact boundary at 3%", () => {
    // 3% above limit: current = 100 / (1 - 0.03) ≈ 103.09
    const current = 100 / 0.97;
    const result = getProximity(current, 100);
    // pct = (current - 100) / current = 0.03
    expect(result.pct).toBeCloseTo(0.03, 5);
    expect(result.status).toContain("APPROACHING");
  });

  it("handles high-priced stocks correctly", () => {
    const result = getProximity(1650, 1450);
    expect(result.pct).toBeCloseTo(0.1212, 3);
    expect(result.status).toContain("WATCHING");
  });

  it("returns appropriate colors for each tier", () => {
    expect(getProximity(90, 100).color).toBe("#ff1744");   // TRIGGERED
    expect(getProximity(101, 100).color).toBe("#ff5252");   // CRITICAL
    expect(getProximity(105, 100).color).toBe("#ffd740");   // APPROACHING
    expect(getProximity(112, 100).color).toBe("#69f0ae");   // WATCHING
    expect(getProximity(130, 100).color).toBe("#448aff");   // SAFE
  });
});
