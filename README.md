# Takeover Radar

**Live merger arbitrage on European takeovers, with a Gulf-capital lens.**

**Live site: [daassa05.github.io/takeover-radar](https://daassa05.github.io/takeover-radar/)** (prices refreshed every Monday, headlines every day)

When a company agrees to be bought, its shares usually trade a little below the offer price until the deal closes. That gap, the spread, is the reward for waiting and for the risk that the deal falls apart. Merger arbitrage is the business of pricing that risk.

Takeover Radar follows the pending offers for listed European companies that I track and answers, for each one:

1. **How much is left on the table?** The spread to the offer, and what it is worth per year.
2. **What does the market think the odds are?** The completion chance implied by the price.
3. **What does history say?** A completion probability from a logistic regression fitted on past European offers.
4. **Does the gap pay for the risk?** A dated written view per deal, position sizing and a Monte Carlo of the whole book.

Everything runs on free, public data, and every formula is written out so each number can be traced.

---

## Why this project

Gulf capital now appears in a growing share of European take-privates, leading the deal or co-investing alongside private equity. Examples among the deals tracked here: Mubadala Capital's offer for Pierre et Vacances, and ADIA and Mubadala co-investing in EQT's offers for Intertek and QIAGEN.

Watching live deals is also the most honest test of a model: there is no back-test to tune, only prices that move every day.

---

## What is inside

### 1. Deal database (`data/pending_deals.csv`)
Hand-curated from company announcements and press coverage: target, acquirer, buyer type, Gulf involvement, cash or share consideration, offer price, undisturbed price and date, expected closing date, conditions, minimum acceptance and status (firm or possible). Each live deal carries a source link, a current-status line and the **date it was last checked** against sources.

### 2. Completion model (`radar/completion.py`, `data/past_offers.csv`)
A logit of completion fitted on 93 firm offers for listed European companies since 2012, 18 of which failed. Features known on announcement day: hostile bid, payment in shares, heavy regulatory exposure, an **acceptance hurdle still outstanding** (a tender offer with a minimum acceptance level, rather than a UK scheme vote or a bidder that already holds a committed majority), cross-border, and a financial buyer.

- Estimated by maximum likelihood (Newton-Raphson, written in NumPy and checked against statsmodels), with standard errors, a likelihood-ratio test and odds ratios.
- Judged out of sample by leave-one-out Brier score, log loss and AUC, against the average completion rate and the earlier hand-set rule, with a calibration chart.
- The acceptance hurdle (p = 0.007) and payment in shares (p = 0.03) are the significant predictors; the model as a whole is significant (likelihood-ratio p = 0.001).
- Predictions use a lightly penalised (ridge) fit. Possible offers are scaled down by a stated assumption for the step from possible to firm.

### 3. Arbitrage engine (`radar/arb.py`)
- **Offer value:** cash per share plus any dividend shareholders keep. Share offers are revalued every day with the acquirer's price and the exchange rate.
- **Break price:** the undisturbed price, moved by the market since then and scaled by the stock's beta (estimated on the year before any news, Blume-adjusted).
- **Spread and annual return:** `offer / price - 1`, compounded to a yearly figure using the expected closing date.
- **Implied probability:** `(price - break price) / (offer - break price)`.
- **Risk score (0 to 100):** a checklist of regulatory exposure, offer status, hostility, payment in shares and time to close, kept alongside the fitted model.
- **Sizing:** Kelly fraction for a two-outcome trade, held at half-Kelly and capped at 20% per deal; the rest stays in cash.
- **Monte Carlo:** 20,000 simulated futures of the whole book, with deal breaks linked through a one-factor Gaussian copula.

### 4. Announcement reaction
The return above the market around the first public news, averaged over all deals and separately for Gulf-backed deals, plus the share of the final premium already in the price the day after the news.

### 5. Analysis and events (`site/data/analysis.json`)
For each deal: the company's history, the deal, what it changes, what could break it, a **dated view** and the outlook. A longer write-up on Uber and Delivery Hero. A calendar of dated milestones (votes, deadlines, expected completions) and the central-bank decisions that change the cost of waiting.

### 6. Headlines (`radar/news.py`)
Recent headlines naming each target, from Yahoo Finance: headline, outlet, date and link only, never article text. Refreshed daily and kept across runs.

### 7. Gulf-fit screener (`radar/gulf.py`)
A transparent score from 0 to 100 for about 225 listed European companies: sector match with Gulf investors' focus sectors (50 points), ticket size (30 points) and markets where Gulf buyers already invest (20 points), with valuation context.

---

## The website

A static site with no backend and no tracking, in plain HTML, CSS and JavaScript:

- **The deal board:** each deal as a rail from break price to offer, sortable, with a **time scrubber** to replay the last six months.
- **Deal panels:** status and check date, **what-if sliders** for your own completion chance and break price, headlines marked on the spread chart, the full analysis.
- **Book builder:** tick deals in or out and the Monte Carlo reruns in the browser.
- **Coming up**, **Behind each deal**, **Odds**, **Model**, **Simulation**, **Reactions** and the **Gulf screener**, with method and limits stated on the page.
- Pointing at a deal highlights it across every chart and table.

---

## How it stays up to date

Two GitHub Actions workflows:

- **Weekly data run and deploy** (Mondays): runs the tests, downloads fresh prices, refits the completion model, recomputes everything, writes `site/data/radar.json` and publishes the site to GitHub Pages.
- **Daily headlines:** refreshes `site/data/news.json` and republishes.

Deal terms, the past-offer sample and the analysis are updated by hand and committed.

---

## Run it yourself

```bash
git clone https://github.com/Daassa05/takeover-radar.git
cd takeover-radar
pip install -r requirements.txt
python -m pytest              # tests on synthetic prices and the past-offer sample
python -m radar.run --refresh # downloads prices and writes site/data/radar.json
cd site && python -m http.server 8000   # open http://localhost:8000
```

---

## Limits

- Deal terms are entered by hand. Some expected closing dates and undisturbed prices are estimates and are marked as such.
- The past-offer sample was built by hand: completed deals from a list of past European takeovers, failures from notable cases checked against sources. Famous failures may be over-represented, and with 18 failures the estimates are noisy.
- The break price is a model. Failed targets often trade above their undisturbed price, so the downside shown is conservative.
- The implied probability ignores time, so long deals look riskier than they are.
- Annual returns flatter short deals, and delays are the most common way an arbitrage trade disappoints.
- Trading costs, borrowing costs for hedging share offers, taxes and liquidity are ignored.
- The views are a student's analysis, dated when written. Not investment advice.

---

## License

- **Code:** [MIT](LICENSE). You can reuse it, as long as the copyright notice stays.
- **Written analysis and hand-built data** (`site/data/analysis.json`, `data/*.csv`): [Creative Commons Attribution 4.0](LICENSE-CONTENT). You can reuse them with credit to Mohamad Assaad and a link to this repository.
- Market prices and headlines belong to their providers and are not covered by either license.

---

## Author

Mohamad Assaad, M1 in economics and econometrics, Université de Strasbourg. Interested in cross-border M&A between Gulf capital markets and Europe.
