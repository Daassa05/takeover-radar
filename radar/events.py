"""Event study: what happens to a target's share price around the takeover announcement?

For each deal with price data:

1. a **market model** r_i = a + b r_m + e is estimated over trading days -250 to -30 before the
   announcement, with the STOXX Europe 600 as the market;
2. **abnormal returns** AR = r_i - (a + b r_m) are computed from day -20 to day +5;
3. the **announcement day** is refined from the prices: when the listed date is only known to the
   month, or when the biggest abnormal move sits a few days away (leaks, approach statements), day 0
   becomes the largest abnormal return within the search window, if it exceeds 5%;
4. cumulative abnormal returns (CAR) summarise the **run-up** (days -20 to -1, a sign that news
   leaked or the market anticipated) and the **announcement jump** (days 0 to +1).

Averages are reported with t-statistics across deals.
"""

from __future__ import annotations

import math

import numpy as np
import pandas as pd

PRE, POST = 20, 5


def _returns(df: pd.DataFrame) -> pd.Series:
    return df["Close"].pct_change(fill_method=None)


def study(deals: pd.DataFrame, daily: dict[str, pd.DataFrame], market: pd.DataFrame) -> dict:
    rm = _returns(market)
    rows, paths = [], []
    for _, d in deals.iterrows():
        df = daily.get(d["ticker"])
        if df is None:
            continue
        ri = _returns(df)
        j = pd.concat({"ri": ri, "rm": rm}, axis=1).dropna()
        if len(j) < 300:
            continue
        idx = j.index
        pos = idx.searchsorted(pd.Timestamp(d["announced"]))
        if pos - 250 < 0 or pos + POST >= len(idx):
            continue
        est = j.iloc[pos - 250:pos - 30]
        b = np.cov(est["ri"], est["rm"])[0, 1] / est["rm"].var()
        a = est["ri"].mean() - b * est["rm"].mean()
        ar_all = j["ri"] - (a + b * j["rm"])
        window = 15 if d.get("date_precision") == "month" else 5
        search = ar_all.iloc[max(0, pos - window):pos + window + 1]
        refined = False
        if not search.empty and search.max() > 0.05:
            new_pos = idx.get_loc(search.idxmax())
            refined = new_pos != pos
            pos = new_pos
        if pos - PRE < 0 or pos + POST >= len(idx):
            continue
        ar = ar_all.iloc[pos - PRE:pos + POST + 1].values
        sigma = est["ri"].sub(a + b * est["rm"]).std()
        car_run = float(ar[:PRE].sum())
        jump = float(ar[PRE:PRE + 2].sum())
        rows.append({
            "target": d["target"], "ticker": d["ticker"], "acquirer": d["acquirer"], "gulf": int(d["gulf_buyer"]),
            "acquirer_type": d["acquirer_type"], "sector": d["sector"], "country": d["country"],
            "listed_date": pd.Timestamp(d["announced"]).strftime("%Y-%m-%d"), "event_date": idx[pos].strftime("%Y-%m-%d"),
            "refined": bool(refined), "run_up": round(car_run, 4), "jump": round(jump, 4),
            "car_total": round(float(ar.sum()), 4), "jump_t": round(jump / (sigma * math.sqrt(2)), 1) if sigma > 0 else None,
        })
        paths.append(np.cumsum(ar))
    if not rows:
        return {"deals": [], "average_path": [], "summary": {}}
    P = np.vstack(paths)
    mean, se = P.mean(axis=0), P.std(axis=0, ddof=1) / math.sqrt(len(P))
    table = pd.DataFrame(rows)

    def summarise(col: str) -> dict:
        x = table[col]
        t = x.mean() / (x.std(ddof=1) / math.sqrt(len(x))) if len(x) > 1 and x.std() > 0 else None
        return {"mean": round(float(x.mean()), 4), "median": round(float(x.median()), 4), "t": round(float(t), 2) if t else None}

    summary = {"deals": len(table), "run_up": summarise("run_up"), "jump": summarise("jump"), "total": summarise("car_total"),
               "by_buyer": table.groupby("acquirer_type")["jump"].agg(["mean", "count"]).round(4).reset_index().to_dict("records")}
    return {"deals": rows, "summary": summary,
            "average_path": [{"day": int(k - PRE), "car": round(float(m), 4), "lo": round(float(m - 1.96 * s), 4),
                              "hi": round(float(m + 1.96 * s), 4)} for k, (m, s) in enumerate(zip(mean, se))]}
