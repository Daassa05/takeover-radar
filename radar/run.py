"""Run the pipeline and write ``site/data/radar.json`` for the website.

    python -m radar.run            # use cached prices where possible
    python -m radar.run --refresh  # download everything again (what the weekly Action does)

Two products come out of one run:
* the merger-arbitrage monitor: every pending European takeover in ``data/pending_deals.csv``,
  priced against today's market (``radar.arb``);
* the Gulf-fit screener: today's European universe ranked by how well each company matches what
  Gulf capital has been buying, with valuation context (``radar.gulf``).
"""

from __future__ import annotations

import argparse
import json
import logging
import math
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from . import arb, data, gulf

log = logging.getLogger("radar")
OUT = data.ROOT / "site" / "data" / "radar.json"


def _num(x, nd=4):
    try:
        f = float(x)
    except (TypeError, ValueError):
        return None
    return round(f, nd) if math.isfinite(f) else None


def _clean_json(o):
    """Strict JSON: NaN/inf become null, numpy and pandas values become plain ones."""
    if isinstance(o, dict):
        return {str(k): _clean_json(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [_clean_json(v) for v in o]
    if isinstance(o, (bool, np.bool_)):
        return bool(o)
    if isinstance(o, (int, np.integer)):
        return int(o)
    if isinstance(o, (float, np.floating)):
        return round(float(o), 6) if math.isfinite(o) else None
    if o is None or isinstance(o, str):
        return o
    if isinstance(o, pd.Timestamp):
        return None if pd.isna(o) else o.strftime("%Y-%m-%d")
    try:
        if pd.isna(o):
            return None
    except (TypeError, ValueError):
        pass
    return str(o)


def screener(universe: pd.DataFrame, investors: pd.DataFrame, daily: dict, pending: set, refresh: bool) -> list[dict]:
    snaps = data.snapshots(list(universe["ticker"]), refresh=refresh)
    interest = gulf.sector_interest(investors)
    rows = []
    for _, u in universe.iterrows():
        d = daily.get(u["ticker"])
        snap = snaps.get(u["ticker"], {})
        mcap = data.market_cap_eur(snap, u["ticker"])
        mom = dd = None
        spark = []
        if d is not None and len(d) > 260:
            c = d["Close"].dropna()
            mom = c.iloc[-1] / c.iloc[-253] - 1
            dd = c.iloc[-1] / c.iloc[-253:].max() - 1
            m = c.resample("ME").last().iloc[-13:]
            spark = [_num(v / m.iloc[0], 3) for v in m.values]
        rows.append({
            "ticker": u["ticker"], "name": u["name"], "country": u["country"], "sector": u["sector"],
            "market_cap_eur": _num(mcap, 0), "ev_ebitda": _num(snap.get("enterpriseToEbitda"), 1),
            "pb": _num(snap.get("priceToBook"), 2), "pe": _num(snap.get("trailingPE"), 1),
            "net_debt_ebitda": _num(((snap.get("totalDebt") or 0) - (snap.get("totalCash") or 0)) / snap["ebitda"], 2)
            if snap.get("ebitda") else None,
            "insiders": _num(snap.get("heldPercentInsiders"), 3),
            "mom_12m": _num(mom), "drawdown": _num(dd),
            "gulf": gulf.fit_score(u["sector"], u["country"], mcap, interest),
            "in_play": u["ticker"] in pending, "spark": spark,
        })
    rows.sort(key=lambda r: -r["gulf"]["score"])
    return rows


def main(refresh: bool = False) -> dict:
    deals = arb.load()
    universe = pd.read_csv(data.DATA / "universe.csv")
    investors = pd.read_csv(data.DATA / "gulf_investors.csv")

    tickers = sorted(set(arb.needed_tickers(deals)) | set(universe["ticker"]))
    daily = data.prices(tickers, refresh=refresh)

    book = arb.run(deals, daily)
    live = set(deals.loc[deals["status"].isin(arb.LIVE), "ticker"])
    result = {
        "meta": {
            "generated": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
            "as_of": max((d["price_date"] for d in book["deals"] if d.get("price_date") is not None), default=None),
            "live_deals": len(book["deals"]),
            "priced_deals": sum("error" not in d for d in book["deals"]),
            "universe": int(len(universe)),
            "priced_universe": int(sum(t in daily for t in universe["ticker"])),
        },
        "arb": book,
        "screener": screener(universe, investors, daily, live, refresh),
        "gulf": {"investors": investors.to_dict("records"),
                 "sector_interest": {k: len(v) for k, v in gulf.sector_interest(investors).items()}},
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(_clean_json(result), allow_nan=False))
    log.info("wrote %s: %d live deals (%d priced), %d companies", OUT, result["meta"]["live_deals"],
             result["meta"]["priced_deals"], len(result["screener"]))
    return result


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--refresh", action="store_true")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    main(refresh=args.refresh)
