"""Run the whole pipeline and write ``site/data/radar.json`` for the website.

    python -m radar.run            # use cached data where possible
    python -m radar.run --refresh  # download everything again
"""

from __future__ import annotations

import argparse
import json
import logging
import math
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from . import backtest, data, events, gulf, model
from .features import FEATURES, build_panel

log = logging.getLogger("radar")
OUT = data.ROOT / "site" / "data" / "radar.json"


def _num(x, nd=4):
    if x is None:
        return None
    try:
        f = float(x)
    except (TypeError, ValueError):
        return None
    return None if not math.isfinite(f) else round(f, nd)


def _clean_json(o):
    """Make the result strict JSON: NaN/inf become null, numpy and pandas values become plain ones."""
    if isinstance(o, dict):
        return {str(k): _clean_json(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [_clean_json(v) for v in o]
    if isinstance(o, (bool, np.bool_)):
        return bool(o)
    if isinstance(o, (int, np.integer)):
        return int(o)
    if isinstance(o, (float, np.floating)):
        return float(o) if math.isfinite(o) else None
    if o is None or isinstance(o, str):
        return o
    if isinstance(o, pd.Timestamp):
        return o.strftime("%Y-%m-%d")
    try:
        if pd.isna(o):
            return None
    except (TypeError, ValueError):
        pass
    return str(o)


def main(refresh: bool = False) -> dict:
    deals, universe, investors = data.load_lists()
    meta = pd.concat([universe[["ticker", "name", "country", "sector"]],
                      deals.rename(columns={"target": "name"})[["ticker", "name", "country", "sector"]]]).drop_duplicates("ticker")
    tickers = list(meta["ticker"]) + [data.MARKET]
    daily = data.prices(tickers, refresh=refresh)
    market = daily.pop(data.MARKET, None)
    m_close, traded = data.monthly(daily)

    panel = build_panel(m_close, traded, meta, deals)
    log.info("panel: %d company-months, %d with a bid in the next 12 months", len(panel), int(panel["bid_12m"].sum()))
    pred, years = model.walk_forward(panel)
    final = model.full_fit(panel)
    known = model.known_outcomes(pred)

    ff = data.ken_french_europe()
    port = backtest.portfolio_returns(pred, m_close)
    bt = backtest.evaluate(port, ff)

    ev = events.study(deals, daily, market) if market is not None else {"deals": [], "summary": {}, "average_path": []}

    # ------------------------------------------------------------------ live screener
    latest = panel["date"].max()
    now = model.clean(panel)
    now = now[(now["date"] == latest) & now["ticker"].isin(universe["ticker"])]
    snaps = data.snapshots(list(now["ticker"]), refresh=refresh)
    interest = gulf.sector_interest(investors)
    probs = final.predict(now[FEATURES].values)
    base = float(panel["bid_12m"].mean())
    names = universe.set_index("ticker")["name"]
    screener = []
    for (_, row), p in zip(now.iterrows(), probs):
        snap = snaps.get(row["ticker"], {})
        mcap = data.market_cap_eur(snap, row["ticker"])
        hist = m_close[row["ticker"]].dropna().iloc[-25:]
        screener.append({
            "ticker": row["ticker"], "name": names.get(row["ticker"], row["ticker"]), "country": row["country"],
            "sector": row["sector"], "prob": _num(p), "lift": _num(p / base if base else None, 2),
            "features": {f: _num(row[f]) for f in FEATURES},
            "market_cap_eur": _num(mcap, 0), "ev_ebitda": _num(snap.get("enterpriseToEbitda"), 1),
            "pb": _num(snap.get("priceToBook"), 2), "pe": _num(snap.get("trailingPE"), 1),
            "net_debt_ebitda": _num(((snap.get("totalDebt") or 0) - (snap.get("totalCash") or 0)) / snap["ebitda"], 2)
            if snap.get("ebitda") else None,
            "insiders": _num(snap.get("heldPercentInsiders"), 3),
            "gulf": gulf.fit_score(row["sector"], row["country"], mcap, interest),
            "spark": [_num(v / hist.iloc[0], 3) for v in hist.values] if len(hist) > 2 else [],
        })
    screener.sort(key=lambda r: -(r["prob"] or 0))
    for i, r in enumerate(screener):
        r["rank"] = i + 1

    covered = set(daily)
    result = {
        "meta": {
            "generated": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
            "as_of": latest.strftime("%Y-%m-%d"),
            "universe": int(len(now)), "deals_listed": int(len(deals)),
            "deals_with_prices": int(sum(t in covered for t in deals["ticker"])),
            "panel_rows": int(len(panel)), "panel_events": int(panel["bid_12m"].sum()),
            "base_rate": _num(base), "first_month": panel["date"].min().strftime("%Y-%m"),
            "fama_french": ff is not None,
        },
        "model": {
            "coefficients": final.table(), "pseudo_r2": _num(final.pseudo_r2, 3), "n": final.n, "events": final.events,
            "scaling": {f: {"mean": _num(m), "std": _num(s)} for f, m, s in zip(FEATURES, final.mean, final.std)},
            "walk_forward": years,
            "auc_oos": _num(model.auc(known["bid_12m"].values, known["prob"].values), 3) if len(known) else None,
            "calibration": model.decile_calibration(pred),
        },
        "backtest": bt,
        "events": ev,
        "screener": screener,
        "gulf": {
            "investors": investors.to_dict("records"),
            "deals": deals[deals["gulf_buyer"] == 1].assign(announced=lambda d: d["announced"].dt.strftime("%Y-%m"))
                         .to_dict("records"),
            "sector_interest": {k: len(v) for k, v in interest.items()},
        },
        "deals": deals.assign(announced=lambda d: d["announced"].dt.strftime("%Y-%m-%d"),
                              has_prices=lambda d: d["ticker"].isin(covered)).to_dict("records"),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(_clean_json(result), allow_nan=False))
    log.info("wrote %s (%d companies, OOS AUC %s)", OUT, len(screener), result["model"]["auc_oos"])
    return result


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--refresh", action="store_true")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    main(refresh=args.refresh)
