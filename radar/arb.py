"""Merger-arbitrage engine for pending European takeovers.

For every live deal the engine answers four questions, using only free daily prices:

1. Spread: how far below the offer does the target trade, and what is that per year?
2. Implied probability: what chance of completion is the market pricing in?
       p = (price - fallback) / (offer - fallback)
   where the fallback is where the shares would probably trade if the deal collapsed:
   the undisturbed price moved by the market since then, scaled by the stock's beta.
3. Risk: a transparent 0-100 score built from the deal's own features
   (regulation, firm vs possible offer, hostility, paying in shares, time to close).
4. Sizing: a Kelly-style position size per deal and a Monte Carlo of the whole book.

Every assumption lives in a named constant below so the website can print it.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

from . import data

LIVE = ("firm", "possible")
MARKETS = {".L": "^FTSE", ".ST": "^OMX"}            # everything else uses STOXX Europe 600
BETA_WINDOW = 250                                    # trading days used to estimate beta
BETA_GAP = 20                                        # days skipped before the undisturbed date (leaks)
MIN_DAYS = 14                                        # floor on days to close when annualising

# Prior chance of completion before looking at this deal's risk features.
# Academic samples of announced deals find roughly nine in ten complete; possible offers
# (UK "Rule 2.4" approaches) are far less certain. These are assumptions, shown on the site.
PRIOR = {"firm": 0.92, "possible": 0.60}
RISK_PENALTY = 0.30                                  # a risk score of 100 removes 30 points
HOSTILE_PENALTY = 0.15

REG_POINTS = {"low": 5, "medium": 20, "high": 35}
RISK_WEIGHTS = {"regulatory": "5, 20 or 35 points", "offer status": "25 points if only possible",
                "hostile": "15 points", "paid in shares": "10 points", "time to close": "up to 15 points"}


def load(path=None) -> pd.DataFrame:
    df = pd.read_csv(path or data.DATA / "pending_deals.csv",
                     parse_dates=["announced", "undisturbed_date", "news_date", "expected_close"])
    for c in ("cash_per_share", "share_ratio", "dividend_kept", "min_acceptance"):
        df[c] = pd.to_numeric(df[c], errors="coerce").fillna(0.0)
    df["hostile"] = df["hostile"].fillna(0).astype(int)
    for c in ("acquirer_ticker", "gulf_investor", "notes", "source", "conditions", "acquirer_currency"):
        df[c] = df[c].fillna("")
    return df


def market_for(ticker: str) -> str:
    for suffix, index in MARKETS.items():
        if ticker.endswith(suffix):
            return index
    return data.MARKET


def fx_ticker(frm: str, to: str) -> str | None:
    """Yahoo symbol converting one unit of `frm` into `to` (pence handled by the caller)."""
    frm, to = frm.replace("GBp", "GBP"), to.replace("GBp", "GBP")
    return None if frm == to else f"{frm}{to}=X"


def needed_tickers(deals: pd.DataFrame) -> list[str]:
    out = set(deals["ticker"]) | {market_for(t) for t in deals["ticker"]}
    for _, r in deals.iterrows():
        if r["acquirer_ticker"]:
            out.add(r["acquirer_ticker"])
        if r["consideration"] != "cash":
            fx = fx_ticker(r["acquirer_currency"], r["currency"])
            if fx:
                out.add(fx)
    return sorted(out)


# ---------------------------------------------------------------------------- building blocks

def offer_value(row, acq_price: float | None = None, fx: float | None = None) -> float | None:
    """Value of the offer per target share, in the target's quote currency."""
    value = float(row["cash_per_share"]) + float(row["dividend_kept"])
    if row["share_ratio"]:
        if acq_price is None:
            return None
        rate = 1.0 if fx is None else fx
        stock = row["share_ratio"] * acq_price * rate
        if row["currency"] == "GBp":
            stock *= 100.0                           # pounds to pence
        value += stock
    return value


def beta(stock: pd.Series, market: pd.Series, before: pd.Timestamp) -> tuple[float, int]:
    """Blume-adjusted beta from daily returns in the year before the undisturbed date."""
    r = pd.concat([stock.pct_change(), market.pct_change()], axis=1, keys=["s", "m"]).dropna()
    r = r[r.index < before].iloc[-(BETA_WINDOW + BETA_GAP):-BETA_GAP] if len(r) > BETA_GAP else r.iloc[0:0]
    if len(r) < 120 or r["m"].var() == 0:
        return 1.0, int(len(r))
    raw = r["s"].cov(r["m"]) / r["m"].var()
    return float(0.67 * raw + 0.33), int(len(r))


def fallback_price(undisturbed: float, market_then: float, market_now: float, b: float) -> float:
    return undisturbed * max(0.05, 1.0 + b * (market_now / market_then - 1.0))


def implied_probability(price: float, offer: float, fallback: float) -> float | None:
    if offer is None or offer <= fallback:
        return None
    return float(np.clip((price - fallback) / (offer - fallback), 0.0, 1.0))


def annualised(spread: float, days: float) -> float:
    return float((1.0 + spread) ** (365.0 / max(days, MIN_DAYS)) - 1.0)


def risk_score(row, days_to_close: float) -> dict:
    parts = {
        "regulatory": REG_POINTS.get(str(row["reg_risk"]), 20),
        "offer status": 25 if row["status"] == "possible" else 0,
        "hostile": 15 if row["hostile"] else 0,
        "paid in shares": 10 if row["share_ratio"] else 0,
        "time to close": int(round(min(15, max(0.0, days_to_close - 90) / 365 * 15))),
    }
    return {"score": int(min(100, sum(parts.values()))), "parts": parts}


def analyst_probability(row, risk: int) -> float:
    p = PRIOR.get(row["status"], 0.9) - RISK_PENALTY * risk / 100 - (HOSTILE_PENALTY if row["hostile"] else 0)
    return float(np.clip(p, 0.05, 0.99))


def kelly_fraction(p: float, gain: float, loss: float) -> float:
    """Kelly bet for a two-outcome trade: win `gain` (fraction) with p, lose `loss` with 1-p."""
    if gain <= 0 or loss <= 0:
        return 0.0
    return float(max(0.0, p / loss - (1 - p) / gain))


# ---------------------------------------------------------------------------- per deal

@dataclass
class Prices:
    daily: dict[str, pd.DataFrame]

    def close(self, t: str) -> pd.Series | None:
        d = self.daily.get(t)
        return None if d is None or d.empty else d["Close"].dropna()


def _at(series: pd.Series, when: pd.Timestamp) -> float | None:
    s = series[series.index <= when]
    return None if s.empty else float(s.iloc[-1])


def analyse_deal(row, px: Prices, today: pd.Timestamp | None = None, p_fit: float | None = None) -> dict:
    out = {k: row[k] for k in ("target", "ticker", "country", "sector", "currency", "acquirer", "acquirer_country",
                                "acquirer_type", "gulf_link", "gulf_investor", "consideration", "status",
                                "reg_risk", "conditions", "notes", "source")}
    for k in ("status_now", "checked"):                 # the dated verification log
        out[k] = row[k] if k in row and isinstance(row[k], str) else None
    out["hurdle"] = bool(row["hurdle"]) if "hurdle" in row and pd.notna(row["hurdle"]) else None
    out.update(announced=row["announced"], undisturbed_price=row["undisturbed_price"],
               undisturbed_date=row["undisturbed_date"], expected_close=row["expected_close"],
               min_acceptance=row["min_acceptance"] or None, hostile=bool(row["hostile"]))
    stock = px.close(row["ticker"])
    market = px.close(market_for(row["ticker"]))
    if stock is None or stock.empty:
        out["error"] = "no price data"
        return out
    today = today or stock.index[-1]
    price = float(stock.iloc[-1])

    acq = px.close(row["acquirer_ticker"]) if row["acquirer_ticker"] else None
    fx_t = fx_ticker(row["acquirer_currency"], row["currency"]) if row["share_ratio"] else None
    fx = px.close(fx_t) if fx_t else None
    acq_now = float(acq.iloc[-1]) if acq is not None and len(acq) else None
    fx_now = float(fx.iloc[-1]) if fx is not None and len(fx) else None
    offer = offer_value(row, acq_now, fx_now)
    if offer is None:
        out["error"] = "acquirer price needed for a share offer"
        return out

    b, nb = (beta(stock, market, row["undisturbed_date"]) if market is not None else (1.0, 0))
    m_then = _at(market, row["undisturbed_date"]) if market is not None else None
    m_now = float(market.iloc[-1]) if market is not None else None
    fb = fallback_price(row["undisturbed_price"], m_then, m_now, b) if m_then else float(row["undisturbed_price"])

    days = float((row["expected_close"] - today).days) if pd.notna(row["expected_close"]) else 365.0
    spread = offer / price - 1.0
    gain, loss = spread, max(0.0, 1.0 - fb / price)
    risk = risk_score(row, days)
    p_mkt = implied_probability(price, offer, fb)
    p_rule = analyst_probability(row, risk["score"])
    p_model = p_rule if p_fit is None else float(p_fit)     # fitted on past offers when available
    out.update(rule_prob=p_rule, 
        price=price, price_date=today, offer=offer, fallback=fb, beta=b, beta_obs=nb,
        spread=spread, days_to_close=days, annualised=annualised(spread, days),
        downside=-loss, implied_prob=p_mkt, model_prob=p_model, edge=None if p_mkt is None else p_model - p_mkt,
        expected_return=p_model * gain - (1 - p_model) * loss,
        kelly=kelly_fraction(p_model, gain, loss), risk=risk["score"], risk_parts=risk["parts"],
        premium=offer / row["undisturbed_price"] - 1.0,
        acquirer_price=acq_now,
    )
    out["history"] = spread_history(row, stock, market, acq, fx, b, offer)
    return out


def spread_history(row, stock, market, acq, fx, b, offer_now, max_points=160) -> list[dict]:
    """Daily spread and implied probability since the announcement (share deals revalued daily)."""
    s = stock[stock.index >= row["announced"]]
    if s.empty:
        return []
    m_then = _at(market, row["undisturbed_date"]) if market is not None else None
    rows = []
    for d, p in s.items():
        if row["share_ratio"]:
            a = _at(acq, d) if acq is not None else None
            f = _at(fx, d) if fx is not None else None
            o = offer_value(row, a, f)
        else:
            o = offer_now
        if o is None:
            continue
        fb = (fallback_price(row["undisturbed_price"], m_then, _at(market, d), b)
              if m_then and market is not None else row["undisturbed_price"])
        rows.append({"d": d.strftime("%Y-%m-%d"), "spread": o / p - 1.0, "p": implied_probability(p, o, fb),
                     "px": float(p), "fb": float(fb), "o": float(o)})
    step = max(1, len(rows) // max_points)
    out = rows[::step]
    if rows and out[-1] is not rows[-1]:
        out.append(rows[-1])                      # the latest day is always kept
    return out


# ---------------------------------------------------------------------------- the book

def portfolio(deals: list[dict], n: int = 20000, rho: float = 0.25, cap: float = 0.20, seed: int = 7) -> dict:
    """Monte Carlo of an arbitrage book holding every live deal at half-Kelly (capped).

    Deal breaks are correlated through one common factor (a market sell-off makes several
    deals fail together), using a one-factor Gaussian copula with correlation `rho`.
    Returns are to each deal's close, not annualised.
    """
    live = [d for d in deals if "error" not in d and d["status"] in LIVE and d["spread"] is not None]
    if not live:
        return {"deals": [], "n": 0}
    # Half-Kelly, capped per deal. Weights are NOT rescaled to 100%: whatever is not
    # allocated stays in cash, so the cap really is a cap. Scaled down only if over 100%.
    weights = np.array([min(cap, 0.5 * d["kelly"]) for d in live])
    if weights.sum() > 1:
        weights = weights / weights.sum()
    p = np.array([d["model_prob"] for d in live])
    gain = np.array([d["spread"] for d in live])
    loss = np.array([-d["downside"] for d in live])

    from statistics import NormalDist
    thresh = np.array([NormalDist().inv_cdf(x) for x in p])
    rng = np.random.default_rng(seed)
    z = np.sqrt(rho) * rng.standard_normal((n, 1)) + np.sqrt(1 - rho) * rng.standard_normal((n, len(live)))
    win = z < thresh
    per_deal = np.where(win, gain, -loss)
    book = per_deal @ weights
    breaks = (~win).sum(axis=1)

    edges = np.linspace(np.quantile(book, 0.001), np.quantile(book, 0.999), 41)
    hist, _ = np.histogram(np.clip(book, edges[0], edges[-1]), bins=edges)
    return {
        "n": n, "rho": rho, "cap": cap,
        "weights": [{"ticker": d["ticker"], "target": d["target"], "weight": float(w)} for d, w in zip(live, weights)],
        "cash": float(max(0.0, 1 - weights.sum())),
        "expected": float(book.mean()), "median": float(np.median(book)),
        "p_loss": float((book < 0).mean()), "var5": float(np.quantile(book, 0.05)),
        "es5": float(book[book <= np.quantile(book, 0.05)].mean()),
        "best_case": float((gain * weights).sum()),
        "breaks_dist": [float((breaks == k).mean()) for k in range(min(len(live), 6) + 1)],
        "hist": {"edges": [float(e) for e in edges], "counts": [int(c) for c in hist]},
    }


# ---------------------------------------------------------------------------- announcement reaction

def announcement_study(deals_df: pd.DataFrame, px: Prices, pre: int = 20, post: int = 20) -> dict:
    """How targets reacted: market-adjusted path around the first public news, and the share
    of the eventual premium the price captured by the day after the announcement."""
    paths, rows = [], []
    for _, r in deals_df.iterrows():
        stock = px.close(r["ticker"])
        market = px.close(market_for(r["ticker"]))
        if stock is None or market is None:
            continue
        # Day 0 is the first public news (a leak, a possible-offer statement or the firm offer);
        # without a recorded date, the trading day after the undisturbed date.
        idx = stock.index
        first = r["news_date"] if pd.notna(r.get("news_date")) else r["undisturbed_date"] + pd.Timedelta(days=1)
        after = idx[idx >= first]
        if after.empty:
            continue
        t0 = idx.get_loc(after[0])
        lo, hi = t0 - pre, t0 + post
        if lo < 1:
            continue
        window = stock.iloc[lo - 1:min(hi, len(idx) - 1) + 1]
        mwin = market.reindex(window.index).ffill()
        ar = (window.pct_change() - mwin.pct_change()).iloc[1:]
        car = ar.cumsum()
        rel = list(range(-pre, -pre + len(car)))
        # The offer as it stood on the news day: a share offer is valued with the acquirer's
        # price and the exchange rate of that day, never with its cash part alone.
        if r["share_ratio"]:
            acq = px.close(r["acquirer_ticker"]) if r["acquirer_ticker"] else None
            fx_t = fx_ticker(r["acquirer_currency"], r["currency"])
            fx_s = px.close(fx_t) if fx_t else None
            a_px = _at(acq, idx[t0]) if acq is not None else None
            f_px = _at(fx_s, idx[t0]) if fx_s is not None else None
            offer = offer_value(r, a_px, f_px) if a_px is not None and (fx_t is None or f_px is not None) else None
        else:
            offer = r["cash_per_share"] + r["dividend_kept"]
        day1 = _at(stock, idx[min(t0 + 1, len(idx) - 1)])
        ok_offer = offer is not None and offer > r["undisturbed_price"]
        captured = (day1 - r["undisturbed_price"]) / (offer - r["undisturbed_price"]) if ok_offer else None
        # When the unaffected date sits months before the news, the price ran up on leaks and
        # rumours in between, so the day-one share is not comparable with the other deals.
        run_up = bool((first - r["undisturbed_date"]).days > 45)
        rows.append({"ticker": r["ticker"], "target": r["target"], "gulf_link": r["gulf_link"],
                     "car_day1": float(car.iloc[min(pre + 1, len(car) - 1)]) if len(car) > pre else None,
                     "premium": offer / r["undisturbed_price"] - 1 if ok_offer else None,
                     "captured_day1": captured, "run_up": run_up})
        paths.append(pd.Series(car.values, index=rel, name=r["ticker"]))
    if not paths:
        return {"deals": [], "average_path": []}
    frame = pd.concat(paths, axis=1)
    gulf_cols = [r["ticker"] for r in rows if r["gulf_link"] in ("lead", "co-investor")]
    avg = [{"t": int(t), "all": float(v), "gulf": float(frame.loc[t, gulf_cols].mean()) if gulf_cols else None}
           for t, v in frame.mean(axis=1).items()]
    return {"deals": rows, "average_path": avg, "n": len(rows), "n_gulf": len(gulf_cols)}


def run(deals_df: pd.DataFrame, daily: dict[str, pd.DataFrame], today=None) -> dict:
    from . import completion
    px = Prices(daily)
    live = deals_df[deals_df["status"].isin(LIVE)]
    fit = completion.evaluate()
    p_fit = completion.predict(live, fit)
    analysed = [analyse_deal(r, px, today, p_fit.loc[i]) for i, r in live.iterrows()]
    analysed.sort(key=lambda d: -(d.get("annualised") or -9))
    closed = deals_df[deals_df["status"] == "completed"]
    return {
        "deals": analysed,
        "closed": [{k: r[k] for k in ("target", "ticker", "acquirer", "cash_per_share", "dividend_kept", "currency",
                                       "announced", "expected_close", "undisturbed_price", "source")}
                   for _, r in closed.iterrows()],
        "book": portfolio(analysed),
        "reaction": announcement_study(deals_df, px),
        "completion": completion.public(fit),
        "assumptions": {"prior": PRIOR, "risk_penalty": RISK_PENALTY, "hostile_penalty": HOSTILE_PENALTY,
                        "risk_weights": RISK_WEIGHTS, "beta_window": BETA_WINDOW, "kelly": "half-Kelly, max 20% per deal",
                        "copula_rho": 0.25, "markets": {**MARKETS, "other": data.MARKET}},
    }
