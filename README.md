# Takeover Radar

**Which listed European companies are most likely to receive a takeover bid, and which of them fit what Gulf investors buy?**

**Live site: [daassa05.github.io/takeover-radar](https://daassa05.github.io/takeover-radar/)** (data refreshed automatically every Monday)

Takeover Radar is a quantitative screener for European public M&A. For about 225 large listed European companies, it estimates the probability of a takeover bid within the next 12 months. It then tests whether that signal would have made money, measures how target share prices react when a bid is announced, and ranks companies by how well they match the deals that Gulf sovereign funds and strategic buyers have done in Europe.

Everything runs on free, public data, and every model is written from scratch so each number can be traced back to its formula.

---

## Why this project

Gulf capital has become one of the most active sources of cross-border investment in Europe. Recent examples include ADNOC's takeover of Covestro, Sidara's acquisition of John Wood Group, the Kuwaiti-backed purchase of John Menzies, and ADIA's role in the take-private of Hargreaves Lansdown.

Most screeners stop at "this company looks cheap". This one asks three sharper questions:

1. **Is a bid likely?** A statistical model trained on real European takeovers.
2. **Is it worth anything to an investor?** A portfolio back-test with proper risk adjustment.
3. **Who would buy it?** A lens built from Gulf buyers' actual track record in Europe.

---

## What is inside

### 1. Takeover probability model
- **Method:** a logistic regression estimated by Newton-Raphson, written by hand rather than called from a library. Standard errors, z-statistics and odds ratios come from the inverse Hessian.
- **Data:** a monthly panel of companies from 2013 onwards. The target is "receives a takeover announcement within the next 12 months".
- **Features:** 12-month momentum, last month's return, volatility, distance from the 12-month high, size measured by traded value, momentum relative to the sector, recent takeover activity in the same sector, and London listing.
- **No look-ahead:** every feature only uses prices known at that date. Valuation ratios are today's snapshot, so they are shown on the screener but never used for training.
- **Validation:** walk-forward. Each year is scored by a model trained only on earlier years, and judged with the out-of-sample AUC and a decile calibration chart.

### 2. Portfolio back-test
- **Rule:** every month, buy an equal-weighted portfolio of the 10% of companies with the highest out-of-sample bid probability and hold it for one month. The benchmark is the equal-weighted universe.
- **Reported:** annual return and volatility, Sharpe ratio, maximum drawdown, and hit rate (how often held names really received a bid).
- **Risk adjustment:** regression on the European Fama-French factors (market, size, value, momentum), with Newey-West standard errors that allow for autocorrelation.

### 3. Event study of bid announcements
- **Normal behaviour:** a market model estimated on trading days -250 to -30, against the STOXX Europe 600.
- **Abnormal returns:** measured from day -20 to day +5, split into the run-up before the announcement (a sign of leaks or anticipation) and the jump on announcement day and the day after.
- **Date refinement:** when a deal date is only known to the month, day 0 is set to the largest abnormal move nearby.

### 4. Gulf-buyer lens
- **Score:** a transparent score from 0 to 100, built from three parts:
  - sector match with Gulf investors' focus sectors (50 points);
  - deal size within the usual ticket of about €2 to 60 billion (30 points);
  - markets where Gulf buyers have already completed deals or hold large stakes (20 points).
- **Source:** a hand-collected list of 12 Gulf investors and their European track record.

---

## The website

A static site with no backend and no tracking, built in plain HTML, CSS and JavaScript:

- **Headline chart:** each company is a dot plotted by bid probability against Gulf-buyer fit.
- **Screener:** a sortable, filterable table. Click any company to see why the model scores it as it does, feature by feature, along with its valuation and its Gulf-fit breakdown.
- **Analysis sections:** back-test, event study, model diagnostics, and a section on Gulf capital in Europe.
- **Method and limits:** stated openly on the page itself.

---

## How it stays up to date

A GitHub Actions workflow runs every Monday. It:

1. runs the test suite;
2. downloads fresh prices and factor data;
3. re-estimates every model;
4. writes the results to `site/data/radar.json`;
5. publishes the site to GitHub Pages.

---

## Run it yourself

```bash
git clone https://github.com/Daassa05/takeover-radar.git
cd takeover-radar
python3 -m pip install -r requirements.txt
python3 -m radar.run                     # downloads data, writes site/data/radar.json
python3 -m http.server -d site 8000      # then open http://localhost:8000
python3 -m pytest                        # tests
```

## Project structure

```
data/            hand-collected lists: past takeovers, Gulf investors, company universe
radar/
  data.py        downloads and caches prices, valuation snapshots and factor data
  features.py    monthly point-in-time features and takeover labels
  model.py       logistic regression from scratch, walk-forward validation, AUC, calibration
  backtest.py    portfolio returns, risk metrics, factor regressions with Newey-West errors
  events.py      market-model event study around announcements
  gulf.py        Gulf-buyer fit score
  run.py         runs everything and exports the results for the website
site/            the public website
tests/           tests of the full pipeline and of each estimator
```

## Data sources

- **Prices and current valuation ratios:** Yahoo Finance, through the `yfinance` library.
- **Factor returns:** Kenneth R. French Data Library, European factors.
- **Takeovers and Gulf investors:** compiled by hand from public announcements (`data/deals.csv`, `data/gulf_investors.csv`).

## Limitations

- **Small sample.** Public takeovers are rare events, so coefficients have wide confidence intervals and accuracy varies from year to year. Both are shown on the site rather than hidden.
- **Survivorship bias.** The universe is today's listed companies plus past targets. Firms that left the market for other reasons are missing.
- **Data coverage.** Some delisted targets no longer have price history on Yahoo Finance, so they drop out. The site reports how many deals were usable.
- **The Gulf lens is a heuristic.** It summarises public deal history; it does not predict who will bid.

## Author

**Mohamad Assaad**, M1 in Economic Analysis and Policy (Econometrics and Statistics), University of Strasbourg. My interest is cross-border M&A and investment between the Gulf and Europe.

---

*This is a research and learning project. Nothing in it is investment advice or a recommendation about any security.*
