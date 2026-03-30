import { describe, it, expect } from "vitest";
import { buildSpyDmaLabel } from "../../services/finnhub.js";
import { computeBnplReference } from "../../services/fred.js";

describe("buildSpyDmaLabel", () => {
  it("returns bullish label when above both DMAs", () => {
    const label = buildSpyDmaLabel(560, 540, 520);
    expect(label).toContain("above 50 & 200 DMA");
    expect(label).toContain("🐂");
  });

  it("returns bearish label when below both DMAs", () => {
    const label = buildSpyDmaLabel(500, 540, 560);
    expect(label).toContain("below 50 & 200 DMA");
    expect(label).toContain("🐻");
  });

  it("returns warning when above 50 but below 200", () => {
    const label = buildSpyDmaLabel(550, 540, 560);
    expect(label).toContain("above 50, below 200");
    expect(label).toContain("⚠️");
  });

  it("returns warning when below 50 but above 200", () => {
    const label = buildSpyDmaLabel(550, 560, 540);
    expect(label).toContain("below 50, above 200");
    expect(label).toContain("⚠️");
  });

  it("returns null when spyPrice is missing", () => {
    expect(buildSpyDmaLabel(null, 540, 520)).toBeNull();
  });

  it("returns null when sma50 is missing", () => {
    expect(buildSpyDmaLabel(560, null, 520)).toBeNull();
  });

  it("returns null when sma200 is missing", () => {
    expect(buildSpyDmaLabel(560, 540, null)).toBeNull();
  });

  it("includes SPY price in label", () => {
    const label = buildSpyDmaLabel(561.75, 540, 520);
    expect(label).toContain("SPY $562");
  });
});

describe("computeBnplReference", () => {
  it("computes average price across BNPL tickers", () => {
    const tickers = ["AFRM", "XYZ", "PYPL"];
    const prices = { AFRM: 40, XYZ: 60, PYPL: 50 };
    const label = computeBnplReference(tickers, prices);
    expect(label).toContain("$50.00");
    expect(label).toContain("3 names");
  });

  it("handles partial price data", () => {
    const tickers = ["AFRM", "XYZ", "PYPL"];
    const prices = { AFRM: 40, PYPL: 50 }; // XYZ missing
    const label = computeBnplReference(tickers, prices);
    expect(label).toContain("$45.00");
    expect(label).toContain("2 names");
  });

  it("returns null when no prices available", () => {
    expect(computeBnplReference(["AFRM"], {})).toBeNull();
  });

  it("returns null for empty ticker list", () => {
    expect(computeBnplReference([], { AFRM: 40 })).toBeNull();
  });
});
