# Finance (`/finance/*`)

**Access:** Private (admin-only RLS + 2FA; figure-masking privacy mode on load)  
**Tier:** Flagship Workspace

## Purpose
A private, local-first UK personal finance OS covering daily banking, spending intelligence, recurring bills, UK tax & payslips, debt & student loan modelling, investments, retirement, and international relocation math.

## Already Built
- Five routed surfaces (*Home, Spending, Plan, Wealth, Income*) across 17 sections.
- TrueLayer bank sync, auto-transfer detection, local evidence-based merchant classifier, composable rules, Merchant Dossier, Subscription Radar, Cashback summary, Spend Pacing & Safe-to-Spend, deterministic *Ask Your Money*, Historical Net Worth, Debts, Plan 2 Student Loan anchor model, UK 2026/27 Tax Calculator, Payslips PDF parser + Jobs progression, and 41-city Money Hub relocation engine.

## What Completes It
- **Net-Worth & FIRE Milestones:** Target milestones (e.g. emergency fund, house deposit, Coast FIRE) with projected hit dates driven by real savings rate.
- **Smoother Broker & Crypto Sync:** Fast recurring reconciliation / CSV import presets for Trading 212, Kraken, and pensions so Investments stays as effortless as bank accounts.
- **Purchase & Warranty Linking:** Tag a major bank transaction to an `Inventory` item (auto-populating purchase date, price, and warranty countdown) or to a `Travel` trip for real trip-cost rollups.
- **Split / Shared Expense Tagging:** Lightweight flag for shared dinners or group trips so your true personal spend stays accurate once reimbursed.

## Cross-App Connections
- **Home → Finance:** Employer rows from Home match logos and role timelines in `Payslips & Jobs`.
- **Finance → Inventory (private):** Optional link from purchase transaction → gear item for cost-per-use and warranty tracking.
- **Finance → Travel (private):** Tag transactions to a trip ID to see actual spend vs. planned trip budget.

## Privacy & AI Boundary
- Every figure is deterministic over ledger rows.
- Never indexed into external semantic search; *Ask Your Money* stays deterministic locally (with any optional LLM projection strictly allowlisted and stripped of PII).

## Inspiration
- **Copilot Money** — calm pacing charts, safe-to-spend clarity, tactile polish.
- **ProjectionLab** — interactive wealth & retirement what-if modelling.
- **Lunch Money** — power-user rules and multi-currency clarity.
- **Treasury.sh** — fast natural-language money queries.
