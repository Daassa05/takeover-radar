# Progress (for resuming the build)

Last update: 10 Dec 2026, evening session.

## Done
- [x] Curated real data lists in `data/`: 67 European public takeovers 2016-2025 (`deals.csv`), 12 Gulf investors with their European track record (`gulf_investors.csv`), 225 current European listed companies (`universe.csv`).
- [x] Python pipeline in `radar/`: data download and cache (Yahoo Finance via yfinance, Ken French factors), point-in-time features, logistic model written from scratch with walk-forward validation, top-decile back-test with Fama-French and Newey-West regressions, event study with market model and refined announcement dates, Gulf-buyer fit score, JSON export.
- [x] Tests on synthetic prices (`tests/test_pipeline.py`): all pass. Synthetic data is only used in tests, never on the site.

## Next
- [x] Website in `site/` (index.html, style.css, app.js, embedded open-licence fonts): hero scatter (bid probability vs Gulf fit), sortable/filterable screener with a company drawer explaining each score, back-test, event study, model diagnostics, Gulf capital, method and limits. Light and dark mode, mobile layout. Layout checked on a synthetic preview only (never shipped).
- [x] GitHub Actions workflow `.github/workflows/update.yml`: tests, data download, model run, commit of `site/data/radar.json`, deploy to GitHub Pages; runs every Monday and on demand.
- [ ] First real run (on GitHub Actions, or on the Mac with `python3 -m radar.run`), then check: which deal tickers Yahoo still has (`meta.deals_with_prices`), refined announcement dates, model coefficients.
- [ ] After the first real run: look at the real numbers together (coefficients, AUC, back-test) and adjust the copy and any feature that misbehaves.
- [ ] Put the real GitHub repository link in the footer (`site/app.js`, id `repo-link`) and a LinkedIn link.
- [ ] README polish for LinkedIn, screenshots of the live site.

## Known limits to remember
- Yahoo may no longer serve prices for some delisted targets; those deals drop out of the model and event study (reported on the site).
- Training universe = today's listed companies + past targets: survivorship bias (firms that disappeared for other reasons are missing). Stated in the methodology.
- Valuation ratios are today's snapshot only, so they are shown on the screener but not used to train the model.
