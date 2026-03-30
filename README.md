# Market Sentiment Dashboard

> A personal order management system (OMS) that combines free-tier market data with a weighted factor model to compute sentiment-adjusted entry prices for equity positions — built to run at zero infrastructure cost.

![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)
![React](https://img.shields.io/badge/React-19-61dafb.svg)
![Vite](https://img.shields.io/badge/Vite-6-646cff.svg)

<!-- TODO: Replace with actual screenshot -->
<!-- ![Dashboard Screenshot](docs/screenshots/watchlist.png) -->

---

## Why This Exists

Most retail trading tools either cost money, drown you in data without context, or force you into someone else's analytical framework. This project started from a simple question: *can I build a system that computes personalized entry prices based on my own macro thesis, using only free data sources, running entirely on my laptop?*

The answer is this dashboard — an 8-factor weighted sentiment engine that ingests real-time data from FRED and Finnhub, applies a hybrid global/per-ticker factor model, and produces a single actionable "Entry" price for each position. The entry price auto-adjusts as macro conditions change, and limit floors ratchet down automatically to track deteriorating prices without chasing rallies.

This is Phase 1 of a three-phase architecture that evolves from local monitoring to serverless alerting to broker-integrated execution.

---

## Quick Start

**Prerequisites:** Node.js 20+ ([install via Homebrew](https://formulae.brew.sh/formula/node))

```bash
git clone https://github.com/YOUR_USERNAME/market-sentiment-dashboard.git
cd market-sentiment-dashboard
npm install
npm run dev
```

Open `http://localhost:5173`. The dashboard will prompt for API keys on first launch:

| Key | Required | Cost | Get It |
|-----|----------|------|--------|
| **Finnhub** | Yes | Free (60 calls/min) | [finnhub.io/register](https://finnhub.io/register) |
| **FRED** | Recommended | Free (unlimited) | [fred.stlouisfed.org](https://fred.stlouisfed.org/docs/api/api_key.html) |

**Configure your keys (do this once):**
```bash
cp .env.example .env
# Edit .env with your actual keys:
# VITE_FINNHUB_API_KEY=your_key_here
# VITE_FRED_API_KEY=your_key_here
```

> **Why `.env` over the UI prompt?** The dashboard also offers a 🔑 modal to enter keys at runtime (stored in browser `localStorage`). This works but keys are lost if you clear browser data. The `.env` file is the recommended approach — it persists across restarts, isn't committed to git (`.env` is in `.gitignore`), and loads automatically on `npm run dev`.

---

## System Design

```
┌─────────────────────────────────────────────────────────────┐
│                     DATA LAYER (Free Tier)                   │
├──────────────────┬──────────────────┬───────────────────────┤
│   FRED API       │   Finnhub API    │   Manual Inputs       │
│   ─────────      │   ──────────     │   ─────────────       │
│   10Y Yield      │   Stock Quotes   │   DIX (squeezemetrics)│
│   SOFR           │   (14 tickers)   │   Geopolitical Risk   │
│   VIX            │                  │                       │
│   WTI Crude      │                  │                       │
│   HY OAS         │                  │                       │
│   CPI (ref)      │                  │                       │
└────────┬─────────┴────────┬─────────┴───────────┬───────────┘
         │                  │                     │
         ▼                  ▼                     ▼
┌─────────────────────────────────────────────────────────────┐
│                   SENTIMENT ENGINE                           │
│                                                              │
│  ┌─────────────────────┐    ┌──────────────────────────┐    │
│  │ STREET FACTORS (4)  │    │ NAVARRA FACTORS (4)      │    │
│  │ Auto-signal from    │    │ Manual conviction with   │    │
│  │ live data           │    │ reference data context    │    │
│  │                     │    │                          │    │
│  │ • 10Y Yield Dist.   │    │ • CPI Trajectory    📊  │    │
│  │ • VIX Level         │    │ • S&P 500 DMA Pos.  📊  │    │
│  │ • HY OAS            │    │ • Geopolitical Risk      │    │
│  │ • DIX (manual)      │    │ • BNPL Stress       📊  │    │
│  └─────────┬───────────┘    └────────────┬─────────────┘    │
│            │                             │                   │
│            ▼                             ▼                   │
│  ┌──────────────────────────────────────────────────────┐   │
│  │  Entry = Limit × (1 - Σ(wᵢ × sᵢ))                  │   │
│  │                                                      │   │
│  │  wᵢ = weight (how much you care, 0-25%)              │   │
│  │  sᵢ = signal (directional read, -1.0 to +1.0)       │   │
│  │                                                      │   │
│  │  Global defaults: 12.5% equal weight (no bias)       │   │
│  │  Per-ticker overrides: ★ markers in watchlist        │   │
│  └──────────────────────────────────────────────────────┘   │
└─────────────────────────┬───────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│                    WATCHLIST TABLE                            │
│                                                              │
│  Current  →  Limit ⬇  →  Sentiment  →  Entry  →  Status    │
│  (live)      (ratchet)    (haircut%)    (order)   (alert)   │
│                                                              │
│  Ratchet logic: limit = min(existing, current × 0.975)      │
│  Never chases up. Manual edits become new floor.             │
│  Alerts fire against Entry price at 7% proximity.            │
└─────────────────────────────────────────────────────────────┘
```

---

## Architecture Decision Records

These document key design choices made during development, including the tradeoffs considered.

### ADR-001: Free-Tier-Only Data Sources

**Context:** The system needs real-time stock quotes, treasury yields, SOFR, VIX, WTI crude, and credit spreads. Paid APIs (Bloomberg, Refinitiv) cost $1,000+/month.

**Decision:** Use Finnhub free tier (60 calls/min, real-time US quotes) for equities and FRED API (unlimited, no cost) for macro indicators (DGS10, SOFR, VIXCLS, DCOILWTICO, BAMLH0A0HYM2, CPIAUCSL).

**Tradeoff:** FRED data is typically one business day delayed. Finnhub free tier doesn't cover futures or commodities directly. WTI crude comes from FRED's EIA daily spot series rather than live NYMEX. For a limit-monitoring use case with 5-minute polling, this latency is acceptable.

**Consequence:** Total infrastructure cost for data: **$0/month**.

### ADR-002: Client-Side Compute Over API Calls

**Context:** The sentiment engine needs to recalculate revised limits every time a factor changes. This could be done server-side (Lambda) or by calling an LLM API for analysis.

**Decision:** All computation — factor weighting, signal normalization, ratchet logic, proximity alerts — runs in the browser as pure JavaScript. No API tokens consumed for math.

**Tradeoff:** Complex analytical features (natural language market analysis, earnings transcript parsing) would benefit from LLM integration. These are deferred to Phase 2 where they run server-side with cost controls.

**Consequence:** Zero marginal cost per calculation. A user adjusting sliders 100 times costs nothing. The Claude API is reserved for Phase 2 analytical features where LLM reasoning adds genuine value, not for arithmetic.

### ADR-003: Hybrid Factor Model (Street Auto + Navarra Manual)

**Context:** The system has 8 sentiment factors. Some can be computed from data (10Y yield distance from danger zone). Others are inherently subjective (geopolitical risk). A fully automated system would remove user agency; a fully manual system would be tedious.

**Decision:** Split factors into two tiers. Street factors (10Y, VIX, HY OAS) auto-compute signals from FRED data — their sliders move on Refresh. Navarra factors (CPI trajectory, S&P DMA, geopolitical, BNPL stress) remain manual but display live reference data as context labels (e.g., `📊 CPI 3m ann: 3.8% ↑ accelerating`).

**Alternatives considered:**
- *Option A:* All signals auto-computed from data. Rejected — removes the personal conviction layer that makes entry prices unique.
- *Option B:* All signals manual. Rejected — too much friction and ignores available data.
- *Option C (chosen):* Hybrid. Street data drives institutional signals. Navarra factors preserve user thesis.

**Consequence:** The user's entry prices reflect both market reality and personal conviction. No two users get the same entry price for the same stock.

### ADR-004: Ratchet-Down Limit Logic

**Context:** Original limit prices were set in early March 2026. By late March, several positions had current prices below their limits — meaning limit orders would fill immediately as market orders.

**Decision:** On each Refresh, if `current_price × 0.975 < existing_limit`, the limit ratchets down to the new floor. Limits never ratchet up (never chase rallies). Manual edits via the UI become the new floor.

**Alternatives considered:**
- *Auto-floor at X% below current:* Simpler but erases the user's original thesis.
- *Flag stale limits only:* Preserves control but adds friction.
- *Two-tier limits (thesis + tactical):* Correct but adds a column and cognitive load.

**Consequence:** Limits track deteriorating conditions automatically while preserving the user's floor. Combined with the sentiment haircut, the "Entry" price represents a fully risk-adjusted target.

### ADR-005: Equal-Weight Factor Baseline

**Context:** The 8 sentiment factors needed initial default weights. Options ranged from empirically derived (factor sensitivity analysis) to arbitrary allocation.

**Decision:** All 8 factors default to 12.5% weight (equal, no bias). Users adjust from there based on their thesis. Per-ticker overrides allow structural adjustments (e.g., TSLA gets higher 10Y weight due to auto-loan duration sensitivity).

**Rationale:** Equal weight is the most intellectually honest starting point. It says "no factor is assumed more important until the user decides." Any pre-loaded bias would embed the developer's macro view into the tool, which contradicts the design goal of personalized entry prices.

### ADR-006: Tax-Optimized Account Allocation

**Context:** The user manages four account types with different tax treatments: HSA (triple tax-free), Roth IRA (tax-free growth), Traditional IRA (tax-deferred), and Individual Brokerage (taxable). Instrument placement significantly affects after-tax returns.

**Decision:** Each instrument carries an account allocation recommendation. High-growth compounders → HSA/Roth. Beaten-down recovery plays → Traditional IRA. High-volatility/options candidates → Individual (tax-loss harvesting). The Accounts tab dynamically groups instruments by their assigned account.

---

## Cost Analysis

| Component | Service | Tier | Monthly Cost |
|-----------|---------|------|-------------|
| Stock Quotes | Finnhub | Free (60 req/min) | $0 |
| Macro Data (10Y, SOFR, VIX, WTI, HY OAS, CPI) | FRED API | Free (unlimited) | $0 |
| Hosting (Phase 1) | localhost | N/A | $0 |
| Hosting (Phase 2) | AWS Lambda + EventBridge | Free tier (~1M req/mo) | $0 |
| Alerts (Phase 2) | AWS SNS | Free tier (1K email/mo) | $0 |
| LLM Analysis (Phase 2) | Anthropic API | Pay-per-token | ~$3-5/mo est. |
| Broker Integration (Phase 3) | Schwab/IBKR/Alpaca API | Free | $0 |
| **Total (Phase 1)** | | | **$0/month** |
| **Total (Phase 2 est.)** | | | **~$3-5/month** |

The zero-cost constraint is a first-class design principle, not an afterthought. Every architectural decision filters through: *can this be done without a paid service?*

---

## Roadmap

### Phase 1 — Local Monitor ✅ (Current)
- [x] Vite + React dashboard with Finnhub + FRED integration
- [x] 8-factor weighted sentiment engine (4 Street auto + 4 Navarra manual)
- [x] Hybrid global/per-ticker factor overrides
- [x] Auto-ratcheting limit floors (chase down, never up)
- [x] Macro strip with danger zones and 10Y-SOFR spread
- [x] BNPL solvency spear monitoring
- [x] Tax-optimized account allocation
- [x] Browser push notifications at 7% proximity
- [x] Export/Import watchlist + factors as JSON
- [x] CORS proxy for FRED via Vite dev server

### Phase 2 — Serverless Alerts (Planned)
- [ ] AWS Lambda for server-side price polling (EventBridge cron, market hours only)
- [ ] DynamoDB for watchlist + factor state persistence
- [ ] SNS fan-out for email + SMS alerts
- [ ] API Gateway for authenticated dashboard ↔ backend communication
- [ ] FRED macro fetch server-side (eliminates CORS proxy)
- [ ] Terraform IaC for entire stack
- [ ] Claude API integration for earnings analysis and macro commentary
- [ ] CloudWatch audit trail for all signal changes

### Phase 3 — Broker Execution (Future)
- [ ] Broker API integration (Schwab / Interactive Brokers / Alpaca)
- [ ] OAuth2 token management via AWS Secrets Manager
- [ ] MFA confirmation before live order execution
- [ ] Order draft → confirm → execute workflow
- [ ] Position sizing guards and circuit breaker
- [ ] Kill switch (DynamoDB flag halts all execution)

---

## Tech Stack

| Layer | Technology | Why |
|-------|-----------|-----|
| Frontend | React 19 + Vite 6 | Fast HMR, ESM-native, minimal config |
| Styling | Inline styles + CSS variables | Zero build-step CSS, dark theme, co-located with components |
| Stock Data | Finnhub API (free) | Real-time US quotes, 60 req/min, no CC required |
| Macro Data | FRED API (free) | Official Fed data: yields, SOFR, VIX, crude, credit spreads, CPI |
| State | React useState + localStorage | No database needed in Phase 1; survives refreshes |
| CORS Proxy | Vite server.proxy | Routes FRED calls through dev server; eliminated in Phase 2 |
| Notifications | Browser Notification API | Zero-cost push alerts; SNS replaces in Phase 2 |
| IaC (Phase 2) | Terraform | AWS resource provisioning, reproducible, version-controlled |
| Compute (Phase 2) | AWS Lambda + EventBridge | Serverless polling at near-zero cost |

---

## Project Structure

```
market-sentiment-dashboard/
├── src/
│   ├── App.jsx              # Main dashboard (single-file architecture)
│   └── index.css            # Global dark theme
├── docs/
│   ├── screenshots/         # Dashboard screenshots for README
│   └── adr/                 # Extended ADR documents (if needed)
├── .env.example             # API key template
├── vite.config.js           # Dev server + FRED CORS proxy
├── package.json
├── LICENSE                  # MIT
└── README.md
```

> **Note on single-file architecture:** The dashboard is intentionally a single `App.jsx` file (~800 lines). For Phase 1, this minimizes context-switching and makes the entire system graspable in one read. Component extraction into separate files is planned for Phase 2 when the codebase grows beyond ~1,500 lines.

---

## Contributing

This is a personal project, but contributions and feedback are welcome.

### Before You Contribute

1. **Read the ADRs above.** If your change conflicts with a documented decision, open a discussion first — don't submit a PR that reverses an intentional tradeoff.
2. **Understand the cost constraint.** Any feature that introduces a paid dependency needs a justification for why the free alternative is insufficient.
3. **Phase matters.** Phase 1 is client-side only. Don't introduce server-side dependencies until Phase 2 infrastructure is in place.

### Development Setup

```bash
git clone https://github.com/YOUR_USERNAME/market-sentiment-dashboard.git
cd market-sentiment-dashboard
npm install
cp .env.example .env        # Add your API keys
npm run dev                  # http://localhost:5173
```

### Code Style

- Single-file components until extraction is justified by complexity
- Inline styles (no CSS modules or Tailwind in Phase 1)
- `localStorage` for all persistence (no external databases in Phase 1)
- All computation in the browser — no API calls for math

### Submitting Changes

1. Fork the repo
2. Create a feature branch (`git checkout -b feature/your-feature`)
3. Commit with descriptive messages
4. Open a PR with context on *why*, not just *what*

---

## Development Approach

This project was built through iterative design sessions using AI pair programming (Claude by Anthropic). The development process involved collaborative architectural decisions — the ADRs above reflect real-time tradeoff discussions, not post-hoc documentation. Key design choices (hybrid factor model, ratchet-down logic, equal-weight baseline, free-tier constraint) emerged from interactive dialogue about requirements, alternatives, and consequences.

The code itself — the factor math, normalization logic, auto-signal pipeline, ratchet algorithm, and all UI components — runs entirely without LLM inference. Claude's role was architectural reasoning and code generation during development, not runtime computation. This distinction is intentional (see ADR-002).

---

## Disclaimer

This is a personal portfolio project for educational and demonstration purposes. It is not investment advice. The sentiment engine produces personalized entry prices based on user-configured factors and should not be used as the sole basis for investment decisions. Past performance of any analytical framework does not guarantee future results. Always consult a qualified financial advisor before making investment decisions.

---

## License

MIT — see [LICENSE](LICENSE) for details.
