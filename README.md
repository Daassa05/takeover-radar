# Takeover Radar: European targets through a Gulf lens

A quant screener that estimates, for each large listed European company, the probability of
receiving a takeover bid within 12 months, tests whether that signal would have made money, measures
how target share prices react to bids, and ranks companies by how well they fit what Gulf sovereign
and strategic buyers have been acquiring in Europe.

Built with real, free market data. The website is static and refreshed every week by GitHub Actions.

## What is inside

| Layer | Question | Method |
|---|---|---|
| Prediction | Which companies are likely to be bid for? | Logistic regression estimated from scratch (Newton-Raphson), point-in-time features, walk-forward validation, AUC and calibration |
| Quant | Would buying the top names have earned excess returns? | Monthly top-decile portfolio vs equal-weighted universe; Sharpe, drawdown, hit rate; Fama-French Europe (market, size, value, momentum) regression with Newey-West errors |
| Event study | What happens to the target's price around a bid? | Market model on days -250 to -30, abnormal returns days -20 to +5, run-up vs announcement jump, refined announcement dates |
| Gulf lens | Which targets fit Gulf buyers? | Transparent score from sector focus, ticket size and market familiarity, built from public deal history |

## Run it

```bash
python3 -m pip install -r requirements.txt
python3 -m radar.run          # downloads data, writes site/data/radar.json
python3 -m http.server -d site 8000   # open http://localhost:8000
python3 -m pytest             # tests
```

## Publish it (one-time setup, about 10 minutes)

1. Create a free GitHub account if needed, then a **new public repository** called `takeover-radar`.
2. Upload this folder's contents (drag and drop on the repository page works, or `git push`).
3. In the repository: **Settings > Pages > Build and deployment > Source: GitHub Actions**.
4. **Actions** tab > "Weekly data run and deploy" > **Run workflow**. The first run downloads the data
   and takes about 10 to 15 minutes.
5. The site appears at `https://<your-username>.github.io/takeover-radar/`. Put that link in your
   LinkedIn Featured section. It refreshes itself every Monday.

## Data

* Prices and current valuation ratios: Yahoo Finance (via `yfinance`).
* Factors: Kenneth French Data Library, European factors.
* Takeovers and Gulf investors: hand-collected from public announcements (`data/`). Dates are refined
  from price data in the event study.

Not investment advice.
