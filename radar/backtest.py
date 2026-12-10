"""Does buying the highest-probability names earn anything?

Each month-end, using only the walk-forward (out-of-sample) probabilities, the strategy holds an
equal-weighted portfolio of the top ``quantile`` of companies and is compared with an
equal-weighted portfolio of the whole universe. Returns are those of the following month, so
there is no look-ahead.

Reported: annualised return and volatility, Sharpe ratio (excess over the risk-free rate when
Fama-French data is available, otherwise raw), maximum drawdown, the hit rate (share of held
names that did receive a bid within 12 months), and regressions of the strategy's excess return
on the market and on the European Fama-French factors (size, value, momentum), with
Newey-West standard errors that allow for autocorrelation.
"""

from __future__ import annotations

import math

import numpy as np
import pandas as pd


def portfolio_returns(pred: pd.DataFrame, m_close: pd.DataFrame, quantile: float = 0.1, min_names: int = 8) -> pd.DataFrame:
    fwd = m_close.pct_change(fill_method=None).shift(-1)        # return of the month after t
    rows = []
    for date, grp in pred.groupby("date"):
        if date not in fwd.index:
            continue
        r = fwd.loc[date, grp["ticker"]].dropna()
        if len(r) < min_names * 3:
            continue
        g = grp.set_index("ticker").loc[r.index]
        k = max(min_names, int(len(g) * quantile))
        top = g["prob"].nlargest(k).index
        rows.append({"date": date + pd.offsets.MonthEnd(1), "strategy": r[top].clip(-0.9, 2).mean(),
                     "universe": r.clip(-0.9, 2).mean(), "names": len(top),
                     "hit_rate": float(g.loc[top, "bid_12m"].mean()), "base_rate": float(g["bid_12m"].mean()),
                     "holdings": list(top)})
    return pd.DataFrame(rows).set_index("date") if rows else pd.DataFrame()


def stats(r: pd.Series, rf: pd.Series | None = None) -> dict:
    r = r.dropna()
    if r.empty:
        return {}
    ex = r - (rf.reindex(r.index).fillna(0) if rf is not None else 0)
    wealth = (1 + r).cumprod()
    years = len(r) / 12
    return {
        "cagr": round(float(wealth.iloc[-1] ** (1 / years) - 1), 4),
        "vol": round(float(r.std() * math.sqrt(12)), 4),
        "sharpe": round(float(ex.mean() / ex.std() * math.sqrt(12)), 2) if ex.std() > 0 else None,
        "max_drawdown": round(float((wealth / wealth.cummax() - 1).min()), 4),
        "months": int(len(r)),
    }


def ols_nw(y: np.ndarray, X: np.ndarray, names: list[str], lags: int = 3) -> list[dict]:
    """OLS with Newey-West (HAC) standard errors."""
    X = np.column_stack([np.ones(len(X)), X])
    beta, *_ = np.linalg.lstsq(X, y, rcond=None)
    u = y - X @ beta
    XtX_inv = np.linalg.inv(X.T @ X)
    S = (X * u[:, None]).T @ (X * u[:, None])
    for L in range(1, lags + 1):
        w = 1 - L / (lags + 1)
        G = (X[L:] * u[L:, None]).T @ (X[:-L] * u[:-L, None])
        S += w * (G + G.T)
    se = np.sqrt(np.diag(XtX_inv @ S @ XtX_inv))
    r2 = 1 - (u @ u) / np.sum((y - y.mean()) ** 2)
    out = []
    for name, b, s in zip(["alpha"] + names, beta, se):
        t = b / s if s > 0 else float("nan")
        out.append({"term": name, "coef": round(float(b), 5), "t": round(float(t), 2),
                    "p": round(math.erfc(abs(t) / math.sqrt(2)), 4)})
    out.append({"term": "R2", "coef": round(float(r2), 3), "t": None, "p": None})
    out[0]["annualised"] = round(float(beta[0] * 12), 4)
    return out


def evaluate(port: pd.DataFrame, ff: pd.DataFrame | None) -> dict:
    if port.empty:
        return {}
    rf = ff["RF"] if ff is not None and "RF" in ff else None
    res = {
        "strategy": stats(port["strategy"], rf),
        "universe": stats(port["universe"], rf),
        "hit_rate": round(float(port["hit_rate"].mean()), 4),
        "base_rate": round(float(port["base_rate"].mean()), 4),
        "curve": [{"date": d.strftime("%Y-%m"), "strategy": round(float(a), 4), "universe": round(float(b), 4)}
                  for d, a, b in zip(port.index, (1 + port["strategy"]).cumprod(), (1 + port["universe"]).cumprod())],
    }
    excess = (port["strategy"] - port["universe"]).values
    res["vs_universe"] = ols_nw(port["strategy"].values - (rf.reindex(port.index).fillna(0).values if rf is not None else 0),
                                (port["universe"].values - (rf.reindex(port.index).fillna(0).values if rf is not None else 0))[:, None],
                                ["market (universe)"])
    res["active_return"] = {"mean_annual": round(float(excess.mean() * 12), 4),
                            "tracking_error": round(float(excess.std() * math.sqrt(12)), 4),
                            "information_ratio": round(float(excess.mean() / excess.std() * math.sqrt(12)), 2) if excess.std() > 0 else None}
    if ff is not None:
        j = port.join(ff, how="inner")
        cols = [c for c in ("Mkt_RF", "SMB", "HML", "WML") if c in j]
        if len(j) >= 36 and cols:
            res["fama_french"] = ols_nw((j["strategy"] - j["RF"]).values, j[cols].values, cols)
    return res
