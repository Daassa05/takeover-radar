"""Point-in-time features and takeover labels on a monthly company panel.

Every feature at month t uses only prices up to the end of month t, so the model and the
back-test never see the future. Valuation ratios are deliberately *not* used for training:
free sources only give today's ratios, which would leak information into past months. They are
shown on the live screener instead.

Features (one row per company and month-end):

* ``mom_12_1``     return from t-12 to t-1 (skipping the last month, as in the momentum literature)
* ``ret_1m``       last month's return
* ``vol_12``       annualised volatility of monthly returns over 12 months
* ``drawdown``     price relative to its 12-month high, minus one (cheapness versus recent history)
* ``log_size``     log of median monthly traded value in euros over 12 months (size and liquidity)
* ``rel_mom``      momentum relative to the median of the same sector that month
* ``sector_heat``  number of takeovers announced in the same sector over the previous 24 months
* ``uk``           1 for London listings (the UK takeover code and market see more bids)

Label ``bid_12m`` is 1 if the company receives a takeover announcement within the next 12 months.
Rows of a target after its announcement are dropped (it is no longer a candidate).
"""

from __future__ import annotations

import numpy as np
import pandas as pd

FEATURES = ["mom_12_1", "ret_1m", "vol_12", "drawdown", "log_size", "rel_mom", "sector_heat", "uk"]


def build_panel(m_close: pd.DataFrame, traded: pd.DataFrame, meta: pd.DataFrame, deals: pd.DataFrame,
                horizon_months: int = 12) -> pd.DataFrame:
    """``meta`` has columns ticker, sector, country; ``deals`` has ticker, sector, announced."""
    rets = m_close.pct_change(fill_method=None)
    feats = {
        "mom_12_1": m_close.shift(1) / m_close.shift(12) - 1,
        "ret_1m": rets,
        "vol_12": rets.rolling(12, min_periods=10).std() * np.sqrt(12),
        "drawdown": m_close / m_close.rolling(12, min_periods=10).max() - 1,
        "log_size": np.log(traded.rolling(12, min_periods=8).median().where(lambda x: x > 0)),
    }
    long = pd.concat({k: v.stack(future_stack=True) for k, v in feats.items()}, axis=1)
    long.index.names = ["date", "ticker"]
    long = long.reset_index().merge(meta[["ticker", "sector", "country"]], on="ticker", how="left")

    long["rel_mom"] = long["mom_12_1"] - long.groupby(["date", "sector"])["mom_12_1"].transform("median")
    long["uk"] = (long["country"] == "United Kingdom").astype(float)

    # sector consolidation: deals in the same sector announced in the 24 months up to t
    d = deals[["sector", "announced"]].copy()
    long["sector_heat"] = 0.0
    for sector, grp in long.groupby("sector"):
        dates = np.sort(d.loc[d["sector"] == sector, "announced"].values.astype("datetime64[ns]"))
        t = grp["date"].values.astype("datetime64[ns]")
        hi = np.searchsorted(dates, t, side="right")
        lo = np.searchsorted(dates, t - np.timedelta64(730, "D"), side="right")
        long.loc[grp.index, "sector_heat"] = (hi - lo).astype(float)

    # labels: a bid in (t, t + horizon]
    ann = deals.set_index("ticker")["announced"]
    long["announced"] = long["ticker"].map(ann)
    horizon = pd.DateOffset(months=horizon_months)
    long["bid_12m"] = ((long["announced"] > long["date"]) & (long["announced"] <= long["date"] + horizon)).astype(int)
    long = long[long["announced"].isna() | (long["date"] < long["announced"])]
    return long.dropna(subset=["mom_12_1", "vol_12", "drawdown", "log_size"]).reset_index(drop=True)
