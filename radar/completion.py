"""Chance that a firm takeover offer completes, fitted on past European offers.

Data: data/past_offers.csv, a hand-built sample of firm offers for listed European companies,
2012 to 2025. Each row is one firm offer; `completed` is 1 if this offer closed (or the target was
sold to a higher bidder in the same contest, which is still a win for a merger arbitrageur) and 0 if
it lapsed, was withdrawn or was blocked. Losing bidders in auctions are left out for that reason.

Model: a logit of completion on deal features known on the announcement day:
    hostile      the target's board opposed the offer
    stock        part of the price is paid in the bidder's shares
    reg_high     heavy regulatory exposure (antitrust overlap, national security, banking)
    hurdle       the offer still has to win acceptances from shareholders (a tender or exchange offer
                 with a minimum acceptance level), rather than a UK scheme vote of shares cast or a
                 bidder that already holds a committed controlling block
    cross_border bidder and target in different countries
    financial    the bidder is a private-equity or infrastructure fund

The coefficients are estimated by maximum likelihood (Newton-Raphson) with standard errors from the
inverse information matrix. Predictions use a mildly penalised (ridge) fit because the sample is
small, and leave-one-out predictions measure how well the model does on deals it has not seen.

Limits stated on the site: the failures were collected from memory of notable cases and checked
against sources, so the sample is not a census and probably over-represents famous failures; there
are fewer than 20 failures, so the estimates are noisy.
"""

from __future__ import annotations

import math

import numpy as np
import pandas as pd

from . import data

FEATURES = ["hostile", "stock", "reg_high", "hurdle", "cross_border", "financial"]
LABELS = {"const": "Intercept", "hostile": "Hostile (board opposed)", "stock": "Paid partly in shares",
          "reg_high": "Heavy regulatory exposure", "hurdle": "Acceptance hurdle outstanding", "cross_border": "Cross-border",
          "financial": "Financial buyer (fund)"}
RIDGE = 1.0              # penalty on the slope coefficients for the predictions
POSSIBLE_FACTOR = 0.60 / 0.92   # a possible offer must still become firm: stated assumption, not fitted


def design(df: pd.DataFrame) -> pd.DataFrame:
    """Feature matrix from either past offers or the live deal file."""
    out = pd.DataFrame(index=df.index)
    out["hostile"] = df["hostile"].astype(float)
    if "stock" in df:
        out["stock"] = df["stock"].astype(float)
    else:                                         # live deals: a share ratio means part of the price is shares
        out["stock"] = (df["consideration"].astype(str) != "cash").astype(float)
    out["reg_high"] = (df["reg_risk"].astype(str) == "high").astype(float)
    out["hurdle"] = df["hurdle"].astype(float)
    if "cross_border" in df:
        out["cross_border"] = df["cross_border"].astype(float)
    else:
        out["cross_border"] = (df["country"].astype(str) != df["acquirer_country"].astype(str)).astype(float)
    t = df["acquirer_type"].astype(str).str.lower()
    out["financial"] = t.str.contains("financial|private equity|infrastructure|consortium").astype(float)
    return out[FEATURES]


def fit_logit(X: np.ndarray, y: np.ndarray, ridge: float = 0.0, iters: int = 100) -> dict:
    """Logit by Newton-Raphson. X includes the constant in column 0, which is never penalised."""
    k = X.shape[1]
    pen = np.full(k, ridge)
    pen[0] = 0.0
    b = np.zeros(k)
    for _ in range(iters):
        p = 1.0 / (1.0 + np.exp(-X @ b))
        g = X.T @ (y - p) - pen * b
        H = X.T @ (X * (p * (1 - p))[:, None]) + np.diag(pen)
        step = np.linalg.solve(H, g)
        b = b + step
        if np.max(np.abs(step)) < 1e-10:
            break
    p = 1.0 / (1.0 + np.exp(-X @ b))
    H = X.T @ (X * (p * (1 - p))[:, None]) + np.diag(pen)
    cov = np.linalg.inv(H)
    ll = float(np.sum(y * np.log(p) + (1 - y) * np.log(1 - p)))
    return {"b": b, "se": np.sqrt(np.diag(cov)), "loglik": ll}


def _norm_p(z: float) -> float:
    return math.erfc(abs(z) / math.sqrt(2))


def chi2_sf(x: float, df: int) -> float:
    """Upper tail of the chi-squared distribution, by series for even degrees of freedom."""
    if df % 2:
        raise ValueError("even degrees of freedom only")
    h = x / 2.0
    return float(math.exp(-h) * sum(h ** k / math.factorial(k) for k in range(df // 2)))


def auc(y: np.ndarray, p: np.ndarray) -> float:
    pos, neg = p[y == 1], p[y == 0]
    if not len(pos) or not len(neg):
        return float("nan")
    wins = sum((pp > nn) + 0.5 * (pp == nn) for pp in pos for nn in neg)
    return float(wins / (len(pos) * len(neg)))


def hand_model(Xdf: pd.DataFrame) -> np.ndarray:
    """The site's earlier hand-set rule, applied to past offers so the two can be compared."""
    from .arb import PRIOR, RISK_PENALTY, HOSTILE_PENALTY
    reg = np.where(Xdf["reg_high"] == 1, 35, 20)     # past file codes high vs not high
    score = reg + 15 * Xdf["hostile"] + 10 * Xdf["stock"]
    return np.clip(PRIOR["firm"] - RISK_PENALTY * score / 100 - HOSTILE_PENALTY * Xdf["hostile"], 0.05, 0.99).to_numpy()


def evaluate(past: pd.DataFrame | None = None) -> dict:
    past = pd.read_csv(data.DATA / "past_offers.csv") if past is None else past
    Xdf = design(past)
    y = past["completed"].astype(float).to_numpy()
    X = np.column_stack([np.ones(len(Xdf)), Xdf.to_numpy()])
    mle = fit_logit(X, y)
    pen = fit_logit(X, y, ridge=RIDGE)
    null_ll = float(len(y) * (y.mean() * math.log(y.mean()) + (1 - y.mean()) * math.log(1 - y.mean())))

    # leave-one-out: predict each deal from a model fitted on all the others
    loo = np.empty(len(y))
    for i in range(len(y)):
        keep = np.arange(len(y)) != i
        loo[i] = 1.0 / (1.0 + np.exp(-X[i] @ fit_logit(X[keep], y[keep], ridge=RIDGE)["b"]))
    base = np.array([y[np.arange(len(y)) != i].mean() for i in range(len(y))])
    hand = hand_model(Xdf)

    def scores(p, rank=True):
        p = np.clip(p, 1e-6, 1 - 1e-6)
        return {"brier": float(np.mean((p - y) ** 2)), "logloss": float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))),
                "auc": auc(y, p) if rank else None}

    bins = []
    for lo, hi in [(0, 0.7), (0.7, 0.85), (0.85, 0.95), (0.95, 1.01)]:
        m = (loo >= lo) & (loo < hi)
        if m.any():
            bins.append({"range": [lo, min(hi, 1.0)], "n": int(m.sum()), "predicted": float(loo[m].mean()), "actual": float(y[m].mean())})

    coefs = []
    for j, name in enumerate(["const"] + FEATURES):
        b, se = float(mle["b"][j]), float(mle["se"][j])
        coefs.append({"name": name, "label": LABELS[name], "coef": b, "se": se, "z": b / se, "p": _norm_p(b / se),
                      "odds_ratio": math.exp(b), "coef_ridge": float(pen["b"][j])})
    return {
        "n": int(len(y)), "n_failed": int((y == 0).sum()), "base_rate": float(y.mean()),
        "coefficients": coefs, "loglik": mle["loglik"], "null_loglik": null_ll,
        "pseudo_r2": 1 - mle["loglik"] / null_ll, "lr_stat": 2 * (mle["loglik"] - null_ll), "lr_df": len(FEATURES),
        "lr_p": chi2_sf(2 * (mle["loglik"] - null_ll), len(FEATURES)),
        "ridge": RIDGE, "possible_factor": POSSIBLE_FACTOR,
        "loo": {"model": scores(loo), "base_rate": scores(base, rank=False), "hand_rule": scores(hand)},
        "calibration": bins,
        "sample": [{"target": r["target"], "year": str(r["announced"])[:4], "bidder": r["bidder"], "completed": int(r["completed"]),
                    "why": r["why"], "loo_p": float(loo[i]), "check": r["check"]}
                   for i, (_, r) in enumerate(past.iterrows())],
        "_b": pen["b"],
    }


def predict(live: pd.DataFrame, fit: dict) -> pd.Series:
    """Fitted completion chance for each live deal (ridge coefficients); possible offers scaled down."""
    X = np.column_stack([np.ones(len(live)), design(live).to_numpy()])
    p = 1.0 / (1.0 + np.exp(-X @ fit["_b"]))
    p = np.where(live["status"].astype(str) == "possible", p * POSSIBLE_FACTOR, p)
    return pd.Series(np.clip(p, 0.05, 0.99), index=live.index)


def public(fit: dict) -> dict:
    return {k: v for k, v in fit.items() if not k.startswith("_")}
