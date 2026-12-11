"""Checks of the arbitrage engine and the full run on synthetic prices.

Synthetic data is used only here, to test the code; the real run downloads market data.
"""
import json

import numpy as np
import pandas as pd
import pytest

from radar import arb, data, run


def test_offer_value_cash_and_stock():
    cash = {"cash_per_share": 46.5, "dividend_kept": 0.0, "share_ratio": 0.0, "currency": "EUR"}
    assert arb.offer_value(cash) == 46.5
    stock = {"cash_per_share": 0.0, "dividend_kept": 0.0, "share_ratio": 0.092, "currency": "GBp"}
    # 0.092 Prologis shares at $150, 1 USD = 0.75 GBP -> £10.35 = 1035p
    assert arb.offer_value(stock, acq_price=150.0, fx=0.75) == pytest.approx(1035.0)
    assert arb.offer_value(stock) is None


def test_implied_probability_and_kelly():
    assert arb.implied_probability(45, 50, 30) == pytest.approx(0.75)
    assert arb.implied_probability(55, 50, 30) == 1.0            # trading above offer: capped
    assert arb.implied_probability(45, 30, 35) is None           # offer below fallback: undefined
    # p=0.9, win 5%, lose 30%: Kelly = 0.9/0.3 - 0.1/0.05 = 1.0
    assert arb.kelly_fraction(0.9, 0.05, 0.30) == pytest.approx(1.0)
    assert arb.kelly_fraction(0.5, 0.05, 0.30) == 0.0


def test_beta_recovers_true_value():
    rng = np.random.default_rng(1)
    idx = pd.bdate_range("2024-01-01", periods=400)
    m = rng.normal(0, 0.01, 400)
    s = 1.5 * m + rng.normal(0, 0.002, 400)
    b, n = arb.beta(pd.Series(np.exp(np.cumsum(s)), idx), pd.Series(np.exp(np.cumsum(m)), idx), idx[-1])
    assert n >= 120
    assert b == pytest.approx(0.67 * 1.5 + 0.33, abs=0.05)


def test_risk_score_is_bounded_and_ordered():
    calm = {"reg_risk": "low", "status": "firm", "hostile": 0, "share_ratio": 0}
    wild = {"reg_risk": "high", "status": "possible", "hostile": 1, "share_ratio": 0.5}
    a, b = arb.risk_score(calm, 60)["score"], arb.risk_score(wild, 900)["score"]
    assert 0 <= a < b <= 100
    assert arb.analyst_probability(calm, a) > arb.analyst_probability(wild, b)


@pytest.fixture
def fake_cache(tmp_path, monkeypatch):
    deals = arb.load()
    universe = pd.read_csv(data.DATA / "universe.csv")
    rng = np.random.default_rng(0)
    days = pd.bdate_range("2023-01-02", "2026-12-10")
    folder = tmp_path / "cache" / "prices"
    folder.mkdir(parents=True)

    def write(t, close):
        pd.DataFrame({"Close": close, "Volume": rng.integers(1e5, 1e6, len(days))}, index=days) \
          .to_csv(folder / f"{t.replace('^', '__')}.csv")

    mkt = np.exp(np.cumsum(rng.normal(0.0003, 0.01, len(days))))
    for t in arb.needed_tickers(deals) + list(universe["ticker"]):
        write(t, 100 * np.exp(np.cumsum(rng.normal(0, 0.012, len(days)))))
    for idx in set(arb.MARKETS.values()) | {data.MARKET}:
        write(idx, 100 * mkt)
    for _, r in deals.iterrows():                       # each target jumps to just under the offer
        if r["share_ratio"]:
            continue
        offer = r["cash_per_share"] + r["dividend_kept"]
        close = r["undisturbed_price"] * mkt / mkt[days.searchsorted(r["undisturbed_date"])]
        close[days > r["undisturbed_date"]] = offer * 0.96
        write(r["ticker"], close)
    monkeypatch.setattr(data, "CACHE", tmp_path / "cache")
    monkeypatch.setattr(data, "snapshots", lambda tickers, refresh=False: {})
    monkeypatch.setattr(run, "OUT", tmp_path / "radar.json")
    return tmp_path


def test_full_run_writes_strict_json(fake_cache):
    result = run.main()
    text = (fake_cache / "radar.json").read_text()
    assert "NaN" not in text
    back = json.loads(text)
    live = [d for d in back["arb"]["deals"] if "error" not in d]
    assert len(live) == back["meta"]["live_deals"] == 10
    cash = [d for d in live if d["consideration"] == "cash"]
    for d in cash:
        assert d["spread"] == pytest.approx(1 / 0.96 - 1, abs=1e-5)
        assert 0 <= d["implied_prob"] <= 1
    book = back["arb"]["book"]
    assert abs(sum(w["weight"] for w in book["weights"]) + book["cash"] - 1) < 1e-9
    assert all(w["weight"] <= book["cap"] + 1e-9 for w in book["weights"])
    assert 0 <= book["p_loss"] <= 1
    assert sum(book["hist"]["counts"]) == book["n"]
    assert back["arb"]["reaction"]["n"] >= 8
    for r in back["arb"]["reaction"]["deals"]:          # no impossible premia (the SEGRO bug)
        assert r["premium"] is None or r["premium"] > 0
    assert len(back["screener"]) == len(result["screener"]) > 100
