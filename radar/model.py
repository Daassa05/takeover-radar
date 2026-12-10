"""Takeover probability model: logistic regression, estimated from scratch, validated walk-forward.

Why logistic regression rather than a black box: with a few dozen takeovers, a transparent model
whose coefficients can be read and tested is more credible than a flexible one that would
over-fit. The estimation is written out (Newton-Raphson / IRLS) so every number can be explained:

* the log-likelihood is maximised by iterating  beta <- beta + (X'WX + lambda I)^-1 X'(y - p),
  with W = diag(p(1-p)); a small ridge penalty lambda keeps it stable when events are rare;
* standard errors come from the inverse Hessian; z = beta / se; p-values from the normal law;
* features are standardised, so coefficients compare the effect of a one-standard-deviation move.

Validation is **walk-forward**: to score year Y the model is trained only on months whose
12-month outcome was already known before Y began, then applied to Y. Out-of-sample quality is
measured with the AUC (probability that a future target is ranked above a non-target).
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
import pandas as pd

from .features import FEATURES


@dataclass
class Logit:
    coef: np.ndarray
    se: np.ndarray
    mean: np.ndarray
    std: np.ndarray
    names: list[str]
    n: int
    events: int
    loglik: float
    loglik_null: float

    def predict(self, X: np.ndarray) -> np.ndarray:
        Z = (X - self.mean) / self.std
        Z = np.column_stack([np.ones(len(Z)), Z])
        return 1 / (1 + np.exp(-np.clip(Z @ self.coef, -30, 30)))

    @property
    def pseudo_r2(self) -> float:
        """McFadden's pseudo R-squared."""
        return 1 - self.loglik / self.loglik_null

    def table(self) -> list[dict]:
        rows = []
        for name, b, s in zip(["intercept"] + self.names, self.coef, self.se):
            z = b / s if s > 0 else float("nan")
            p = math.erfc(abs(z) / math.sqrt(2)) if np.isfinite(z) else float("nan")
            rows.append({"feature": name, "coef": round(float(b), 4), "se": round(float(s), 4),
                         "z": round(float(z), 2), "p": round(float(p), 4), "odds_ratio": round(math.exp(b), 3)})
        return rows


def fit(X: np.ndarray, y: np.ndarray, names: list[str], ridge: float = 1.0, iters: int = 50) -> Logit:
    mean = np.nanmean(X, axis=0)
    std = np.nanstd(X, axis=0)
    std[std < 1e-12] = 1.0
    Z = np.column_stack([np.ones(len(X)), (X - mean) / std])
    beta = np.zeros(Z.shape[1])
    beta[0] = math.log(max(y.mean(), 1e-6) / max(1 - y.mean(), 1e-6))
    penalty = ridge * np.eye(Z.shape[1])
    penalty[0, 0] = 0.0                      # the intercept is not shrunk
    for _ in range(iters):
        p = 1 / (1 + np.exp(-np.clip(Z @ beta, -30, 30)))
        W = p * (1 - p)
        H = Z.T @ (Z * W[:, None]) + penalty
        step = np.linalg.solve(H, Z.T @ (y - p) - penalty @ beta)
        beta += step
        if np.max(np.abs(step)) < 1e-8:
            break
    p = 1 / (1 + np.exp(-np.clip(Z @ beta, -30, 30)))
    H = Z.T @ (Z * (p * (1 - p))[:, None]) + penalty
    se = np.sqrt(np.clip(np.diag(np.linalg.inv(H)), 0, None))
    eps = 1e-12
    ll = float(np.sum(y * np.log(p + eps) + (1 - y) * np.log(1 - p + eps)))
    p0 = y.mean()
    ll0 = float(np.sum(y * np.log(p0 + eps) + (1 - y) * np.log(1 - p0 + eps)))
    return Logit(beta, se, mean, std, list(names), len(y), int(y.sum()), ll, ll0)


def auc(y: np.ndarray, score: np.ndarray) -> float:
    """Area under the ROC curve via the rank-sum (Mann-Whitney) formula."""
    y = np.asarray(y)
    pos, neg = y.sum(), len(y) - y.sum()
    if pos == 0 or neg == 0:
        return float("nan")
    ranks = pd.Series(score).rank().values
    return float((ranks[y == 1].sum() - pos * (pos + 1) / 2) / (pos * neg))


def clean(panel: pd.DataFrame) -> pd.DataFrame:
    """Winsorise each feature at the 1st/99th percentile so a few extreme months don't dominate."""
    out = panel.copy()
    for f in FEATURES:
        lo, hi = out[f].quantile([0.01, 0.99])
        out[f] = out[f].clip(lo, hi).fillna(out[f].median())
    return out


def walk_forward(panel: pd.DataFrame, first_year: int = 2017, min_events: int = 8) -> tuple[pd.DataFrame, list[dict]]:
    """Out-of-sample probability for every row from ``first_year`` on, plus per-year diagnostics."""
    panel = clean(panel)
    known_until = panel["date"].max() - pd.DateOffset(months=12)   # later months: outcome not yet known
    preds, years = [], []
    for year in sorted(panel["date"].dt.year.unique()):
        if year < first_year:
            continue
        cutoff = pd.Timestamp(f"{year}-01-01") - pd.DateOffset(months=12)
        train = panel[panel["date"] < cutoff]          # outcomes fully observed before the year starts
        test = panel[panel["date"].dt.year == year]
        if train["bid_12m"].sum() < min_events or test.empty:
            continue
        m = fit(train[FEATURES].values, train["bid_12m"].values.astype(float), FEATURES)
        p = m.predict(test[FEATURES].values)
        preds.append(test.assign(prob=p))
        known = (test["date"] <= known_until).values
        score = auc(test["bid_12m"].values[known], p[known]) if known.any() else float("nan")
        years.append({"year": int(year), "train_rows": int(len(train)), "train_events": int(train["bid_12m"].sum()),
                      "test_rows": int(known.sum()), "test_events": int(test["bid_12m"].values[known].sum()),
                      "auc": round(score, 3) if np.isfinite(score) else None})
    return (pd.concat(preds) if preds else panel.iloc[0:0].assign(prob=[])), years


def full_fit(panel: pd.DataFrame) -> Logit:
    """Model on every month whose outcome is known: used to score companies today."""
    panel = clean(panel)
    known = panel[panel["date"] <= panel["date"].max() - pd.DateOffset(months=12)]
    return fit(known[FEATURES].values, known["bid_12m"].values.astype(float), FEATURES)


def known_outcomes(pred: pd.DataFrame) -> pd.DataFrame:
    """Rows whose 12-month outcome is already observed (the last year is still open)."""
    return pred[pred["date"] <= pred["date"].max() - pd.DateOffset(months=12)] if len(pred) else pred


def decile_calibration(pred: pd.DataFrame) -> list[dict]:
    """Observed bid rate in each decile of predicted probability (out of sample)."""
    pred = known_outcomes(pred)
    if pred.empty:
        return []
    q = pd.qcut(pred["prob"].rank(method="first"), 10, labels=False)
    g = pred.groupby(q).agg(predicted=("prob", "mean"), observed=("bid_12m", "mean"), rows=("prob", "size"))
    return [{"decile": int(i) + 1, "predicted": round(float(r.predicted), 4), "observed": round(float(r.observed), 4),
             "rows": int(r.rows)} for i, r in g.iterrows()]
