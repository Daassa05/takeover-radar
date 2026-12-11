# Progress (for resuming the build)

Last update: 11 Dec 2026.

## Pivot (11 Dec 2026)
The first version predicted takeover bids from past deals. Free data sources had prices for only 2 of the 67 past targets (Yahoo drops delisted companies; Stooq had none; EODHD's free plan covers one year), so the model could not be trained. The project now monitors **pending** deals, whose targets are still listed, which free data covers well.

## Done
- [x] `data/pending_deals.csv`: 10 live European deals (QIAGEN, Intertek, Pierre et Vacances, Delivery Hero, SEGRO, Mobico, Stroeer, Pricer, First Tin, Melrose) and 2 recently completed (Beazley, Spire), with sources.
- [x] `radar/arb.py`: offer value (cash and share deals), beta-adjusted break price, spread, annualised return, implied probability, risk score, risk-model probability, Kelly sizing, Monte Carlo of the book (one-factor copula), announcement reaction study, daily spread history per deal.
- [x] `radar/run.py` rewritten: arbitrage book + Gulf-fit screener (valuation and Gulf fit only). Old model files removed: `features.py`, `model.py`, `backtest.py`, `events.py`.
- [x] Tests rewritten (`tests/test_pipeline.py`): 5 pass.
- [x] Website rebuilt (deal ladder, book table, deal drawer, odds scatter, Monte Carlo, reactions, screener, method). Checked on synthetic preview data only, never shipped.
- [x] README rewritten.

## Next
- [ ] Mo: upload changed files to GitHub, delete the four old model files there, then run the workflow.
- [ ] After the first real run: check every deal priced (`meta.priced_deals`), check tickers that failed, sanity-check spreads against the news.
- [ ] Update deal terms when news comes out (Melrose firm offer deadline 6 Jan 2027; Stroeer offer document; completions).
- [ ] Optional: remove `radar/coverage.py` and `.github/workflows/coverage.yml` (no longer used).
- [ ] Add LinkedIn link in the footer.

## Known limits
- Ticker, expected close and undisturbed price for Pricer, First Tin and Stroeer partly from secondary coverage; verify against the offer documents.
- `data/deals.csv` (67 historical deals) is kept as a reference list but no longer used by the pipeline.
