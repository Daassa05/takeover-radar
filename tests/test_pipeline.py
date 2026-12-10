"""End-to-end check of the pipeline on synthetic prices (the real run downloads market data).

Synthetic data is used only here, to test the code: targets get a price jump on their
announcement day, so the event study must find it, and the model must run walk-forward.
"""
import json

import numpy as np
import pandas as pd
import pytest

from radar import backtest, data, events, model, run
from radar.features import FEATURES, build_panel


@pytest.fixture
def fake_cache(tmp_path, monkeypatch):
    deals, universe, _ = data.load_lists()
    rng = np.random.default_rng(0)
    days = pd.bdate_range("2012-01-02", "2026-11-30")
    folder = tmp_path / "cache" / "prices"
    folder.mkdir(parents=True)
    mkt = np.cumsum(rng.normal(0.0003, 0.01, len(days)))
    def write(t, logp):
        df = pd.DataFrame({"Close": np.exp(logp), "Volume": rng.integers(1e5, 1e6, len(days))}, index=days)
        df.to_csv(folder / f"{t.replace('^', '__')}.csv")
    write(data.MARKET, mkt)
    ann = deals.set_index("ticker")["announced"]
    for t in list(universe["ticker"]) + list(deals["ticker"]):
        beta = rng.uniform(0.6, 1.4)
        logp = beta * mkt + np.cumsum(rng.normal(0, 0.015, len(days))) + rng.uniform(1, 5)
        if t in ann:
            pos = days.searchsorted(ann[t] + pd.Timedelta(days=2))
            logp[pos:] += 0.30                              # bid premium
            logp[max(0, pos - 120):pos] += np.linspace(-0.2, 0, min(120, pos))   # weak run before the bid
            logp = logp[: pos + 60]
            logp = np.concatenate([logp, np.full(len(days) - len(logp), np.nan)])
        write(t, logp)
    monkeypatch.setattr(data, "CACHE", tmp_path / "cache")
    monkeypatch.setattr(data, "snapshots", lambda tickers, refresh=False: {})
    monkeypatch.setattr(data, "ken_french_europe", lambda: None)
    monkeypatch.setattr(run, "OUT", tmp_path / "radar.json")
    return tmp_path


def test_full_run(fake_cache):
    res = run.main()
    out = json.loads((fake_cache / "radar.json").read_text())
    assert out["meta"]["deals_with_prices"] == 67
    assert len(out["screener"]) > 150 and out["screener"][0]["rank"] == 1
    assert out["model"]["walk_forward"] and out["model"]["auc_oos"] is not None
    assert out["backtest"]["strategy"]["months"] > 60
    ev = out["events"]["summary"]
    assert ev["deals"] > 50 and ev["jump"]["mean"] > 0.2          # the 30% jump is found
    assert all(r["event_date"] for r in out["events"]["deals"])
    # the model must learn the injected pattern: falling prices before a bid -> negative momentum coefficient
    coefs = {c["feature"]: c["coef"] for c in out["model"]["coefficients"]}
    assert coefs["drawdown"] < 0 or coefs["mom_12_1"] < 0


def test_logit_recovers_known_coefficients():
    rng = np.random.default_rng(1)
    X = rng.normal(size=(20000, 2))
    p = 1 / (1 + np.exp(-(-3 + 1.0 * X[:, 0] - 0.5 * X[:, 1])))
    y = (rng.random(20000) < p).astype(float)
    m = model.fit(X, y, ["a", "b"], ridge=0.0)
    b = m.coef[1:] / m.std            # back to the raw scale
    assert abs(b[0] - 1.0) < 0.1 and abs(b[1] + 0.5) < 0.1
    assert model.auc(y, m.predict(X)) > 0.7


def test_auc_and_newey_west():
    assert model.auc(np.array([0, 0, 1, 1]), np.array([0.1, 0.2, 0.8, 0.9])) == 1.0
    rng = np.random.default_rng(2)
    x = rng.normal(size=500)
    y = 0.01 + 0.8 * x + rng.normal(0, 0.1, 500)
    tab = backtest.ols_nw(y, x[:, None], ["mkt"])
    assert abs(tab[1]["coef"] - 0.8) < 0.05 and tab[0]["term"] == "alpha"


def test_market_cap_pence_correction():
    snap = {"marketCap": 1.0e10, "currentPrice": 2500.0, "sharesOutstanding": 4.0e8, "currency": "GBp"}
    assert abs(data.market_cap_eur(snap, "X.L") - 1.0e10 * 1.17) < 1
    snap2 = {"marketCap": 1.0e12, "currentPrice": 2500.0, "sharesOutstanding": 4.0e8, "currency": "GBp"}
    assert abs(data.market_cap_eur(snap2, "X.L") - 1.0e12 * 0.0117) < 1
