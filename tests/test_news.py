"""News job on a canned feed: no network in tests."""
import json
from datetime import datetime, timezone

import pandas as pd

from radar import arb, news

FEED = json.dumps({"articles": [
    {"url": "https://news.example/a", "title": "Qiagen gets EU antitrust approval for EQT takeover", "seendate": "20261209T100000Z", "domain": "www.reuters.com"},
    {"url": "https://news.example/b", "title": "Qiagen launches new diagnostic test", "seendate": "20261208T100000Z", "domain": "bioworld.com"},
    {"url": "https://news.example/c", "title": "Qiagen gets EU antitrust approval for EQT takeover", "seendate": "20261209T090000Z", "domain": "other.com"},
    {"url": "https://news.example/d", "title": "EQT raises fund", "seendate": "20261209T090000Z", "domain": "ft.com"},
    {"url": "https://news.example/e", "title": "Qiagen offer document published", "seendate": "20250303T090000Z", "domain": "old.com"},
]})

TODAY = datetime(2026, 12, 11, tzinfo=timezone.utc)


def test_parse_reads_headline_outlet_and_date():
    items = news.parse_feed(FEED)
    assert items[0] == {"t": "Qiagen gets EU antitrust approval for EQT takeover", "src": "reuters.com",
                        "url": "https://news.example/a", "d": "2026-12-09"}
    import pytest
    with pytest.raises(ValueError):                 # a busy note must not look like "no news"
        news.parse_feed("not json")


def test_pick_keeps_only_recent_deal_headlines_once():
    row = arb.load().set_index("ticker").loc["QIA.DE"].to_dict() | {"ticker": "QIA.DE"}
    kept = news.pick(news.parse_feed(FEED), row, TODAY)
    assert [k["t"] for k in kept] == ["Qiagen gets EU antitrust approval for EQT takeover"]
    assert set(kept[0]) == {"t", "src", "url", "d"}        # no article text is ever stored


def test_build_survives_a_failed_feed():
    deals = arb.load()
    def fetcher(url):
        if "Qiagen" in url or "QIAGEN" in url:   # the query names the target
            return FEED
        raise OSError("feed down")
    prev = {"deals": {"ITRK.L": [{"t": "Intertek offer cleared", "src": "X", "url": "https://x", "d": "2026-12-01"}]}}
    out = news.build(deals, fetcher=fetcher, today=TODAY, previous=prev)
    assert len(out["deals"]["QIA.DE"]) == 1
    assert out["deals"]["ITRK.L"] == prev["deals"]["ITRK.L"]
    assert out["week"][0]["ticker"] == "QIA.DE"
    live = set(deals.loc[deals["status"].isin(arb.LIVE), "ticker"])
    assert set(out["deals"]) == live


def test_fetch_retries_then_succeeds(monkeypatch):
    import urllib.error
    calls = {"n": 0}
    def fake_get(url, timeout=30):
        calls["n"] += 1
        if calls["n"] == 1:
            raise urllib.error.HTTPError(url, 429, "Too Many Requests", None, None)
        if calls["n"] == 2:
            return "Please limit requests to one every 5 seconds"
        return '{"articles": []}'
    monkeypatch.setattr(news, "_get", fake_get)
    assert news.fetch("http://x", waits=(0, 0, 0), sleep=lambda s: None) == '{"articles": []}'
    assert calls["n"] == 3


def test_busy_note_is_a_failure():
    import pytest
    with pytest.raises(ValueError):
        news.parse_feed("Please limit requests to one every 5 seconds")
    assert news.parse_feed("") == []


def test_stops_asking_when_the_source_is_down():
    deals = arb.load()
    calls = {"n": 0}
    def dead(url):
        calls["n"] += 1
        raise TimeoutError("timed out")
    res = news.build(deals, fetcher=dead, today=datetime(2026, 12, 11, tzinfo=timezone.utc), previous={"deals": {}})
    assert calls["n"] == 2
    assert all(v == [] for v in res["deals"].values())
