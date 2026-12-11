# Takeover Radar

**Live merger arbitrage on European takeovers, with a Gulf-capital lens.**

**Live site: [daassa05.github.io/takeover-radar](https://daassa05.github.io/takeover-radar/)** (prices refreshed automatically every Monday)

When a company agrees to be bought, its shares usually trade a little below the offer price until the deal closes. That gap, the spread, is the reward for waiting and for the risk that the deal falls apart. Merger arbitrage is the business of pricing that risk.

Takeover Radar tracks every pending takeover of a listed European company that it covers and answers, for each one:

1. **How much is left on the table?** The spread to the offer, and what it is worth per year.
2. **What does the market think the odds are?** The completion probability implied by the price.
3. **What could go wrong?** A transparent risk score built from the deal's conditions.
4. **How would a book of these trades behave?** Position sizing and a Monte Carlo of the whole portfolio.

A second tool ranks today's listed European companies by how closely they match what Gulf sovereign funds and strategic buyers have been buying in Europe.

Everything runs on free, public data. Every formula is written by hand so each number can be traced.

---

## Why this project

Gulf capital now appears in a growing share of European take-privates, either leading the deal or co-investing alongside private equity. Examples among the deals tracked here: Mubadala Capital's offer for Pierre et Vacances, and ADIA and Mubadala co-investing in EQT's offers for Intertek and QIAGEN.

Watching live deals is also the most honest test of a model: there is no back-test to tune, only prices that move every day.

---

## What is inside

### 1. Deal database (`data/pending_deals.csv`)
Hand-curated from company announcements and press coverage, with a source link per deal: target, acquirer, buyer type, Gulf involvement, cash or share consideration, offer price, announcement date, undisturbed price and date, expected closing date, conditions, minimum acceptance and status (firm or possible). Recently completed deals are kept as a record.

### 2. Arbitrage engine (`radar/arb.py`)
- **Offer value:** cash per share plus any dividend shareholders keep. Share offers are revalued every day with the acquirer's price and the exchange rate.
- **Break price:** where the shares would probably trade if the deal failed: the undisturbed price, moved by the market since then and scaled by the stock's beta (estimated on the year before any news, Blume-adjusted).
- **Spread and annual return:** `offer / price - 1`, compounded to a yearly figure using the expected closing date.
- **Implied probability:** `(price - break price) / (offer - break price)`.
- **Risk score (0 to 100):** regulatory exposure, firm versus possible offer, hostile versus agreed, payment in shares, time to close. Each part is shown on the site.
- **Sizing:** Kelly fraction for a two-outcome trade (win the spread or lose the drop to the break price), held at half-Kelly and capped at 20% per deal.
- **Monte Carlo:** 20,000 simulated futures of the whole book. Deal breaks are linked through one common factor (a one-factor Gaussian copula), because a market sell-off tends to sink several deals at once.

### 3. Announcement reaction
The return above the market around the first public news, averaged over all deals and separately for Gulf-backed deals, plus the share of the final premium already captured the day after the news.

### 4. Gulf-fit screener (`radar/gulf.py`)
A transparent score from 0 to 100 for about 225 listed European companies: sector match with Gulf investors' focus sectors (50 points), ticket size within roughly €2 to 60 billion (30 points) and markets where Gulf buyers already invest (20 points). Shown with valuation context (EV/EBITDA, net debt, price to book, 12-month return).

---

## The website

A static site with no backend and no tracking, in plain HTML, CSS and JavaScript:

- **Headline chart:** for each deal, where the price sits between the break price and the offer.
- **The book:** a sortable table; click a deal to see its spread over time, the probability priced in, the risk breakdown, the conditions and the source.
- **Market odds against the risk model**, the **Monte Carlo** distribution, **announcement reactions** and the **Gulf screener**.
- **Method and limits**, stated on the page.

---

## How it stays up to date

A GitHub Actions workflow runs every Monday: it runs the tests, downloads fresh prices, recomputes everything, writes `site/data/radar.json` and publishes the site to GitHub Pages. Deal terms are updated by editing `data/pending_deals.csv`.

---

## Run it yourself

```bash
git clone https://github.com/Daassa05/takeover-radar.git
cd takeover-radar
pip install -r requirements.txt
python -m pytest              # tests on synthetic prices
python -m radar.run --refresh # downloads prices and writes site/data/radar.json
cd site && python -m http.server 8000   # open http://localhost:8000
```

---

## Limits

- Deal terms are entered by hand. Some expected closing dates and undisturbed prices are estimates and are marked as such in the data.
- The break price is a model. Failed targets often trade above their undisturbed price, so the downside shown is conservative.
- The risk model's prior and weights are stated assumptions, not fitted values.
- Annual returns flatter short deals, and delays are the most common way an arbitrage trade disappoints.
- Trading costs, borrowing costs for hedging share offers, taxes and liquidity are ignored.
- Not investment advice: this is a student project that demonstrates a method.

---

## Author

Mohamad Assaad, M1 in economics and econometrics, Université de Strasbourg. Interested in cross-border M&A between Gulf capital markets and Europe.
