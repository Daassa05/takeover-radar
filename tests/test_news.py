"""News job on canned Yahoo replies: no network in tests."""
from datetime import datetime, timezone

from radar import arb, news

NEW = [  # current yfinance format
    {"id": "a", "content": {"title": "Qiagen gets EU antitrust approval for Thermo Fisher deal", "pubDate": "2026-12-09T10:00:00Z",
                            "provider": {"displayName": "Reuters"}, "canonicalUrl": {"url": "https://news.example/a"}}},
    {"id": "b", "content": {"title": "Thermo Fisher raises guidance", "pubDate": "2026-12-08T10:00:00Z",
                            "provider": {"displayName": "Bloomberg"}, "canonicalUrl": {"url": "https://news.example/b"}}},
    {"id": "c", "content": {"title": "Qiagen offer document published", "pubDate": "2025-03-03T09:00:00Z",
                            "provider": {"displayName": "Old"}, "canonicalUrl": {"url": "https://news.example/c"}}},
]
OLD = [  # older flat format
    {"title": "QIAGEN shareholders back the offer", "publisher": "MarketWatch", "link": "https://news.example/d",
     "providerPublishTime": 1765274400},
]
TODAY = datetime(2026, 12, 11, tzinfo=timezone.utc)


def row(tk="QIA.DE"):
    return arb.load().set_index("ticker").loc[tk].to_dict() | {"ticker": tk}


def test_parse_reads_both_formats():
    items = news.parse_items(NEW + OLD)
    assert items[0] == {"t": "Qiagen gets EU antitrust approval for Thermo Fisher deal", "src": "Reuters",
                        "url": "https://news.example/a", "d": "2026-12-09"}
    assert items[-1]["src"] == "MarketWatch" and items[-1]["d"] == "2025-12-09"


def test_pick_keeps_recent_headlines_naming_the_target():
    kept = news.pick(news.parse_items(NEW + OLD), row(), TODAY)
    assert [k["t"] for k in kept] == ["Qiagen gets EU antitrust approval for Thermo Fisher deal"]
    assert set(kept[0]) == {"t", "src", "url", "d"}        # no article text is ever stored


def test_build_keeps_old_lists_and_survives_a_failure():
    deals = arb.load()
    def fetcher(tk):
        if tk == "QIA.DE":
            return NEW
        if tk == "ITRK.L":
            raise OSError("down")
        return []
    prev = {"deals": {"ITRK.L": [{"t": "Intertek offer cleared", "src": "X", "url": "https://x", "d": "2026-12-01"}],
                      "QIA.DE": [{"t": "Qiagen board recommends offer", "src": "Y", "url": "https://y", "d": "2026-11-20"}]}}
    out = news.build(deals, fetcher=fetcher, today=TODAY, previous=prev)
    assert [i["d"] for i in out["deals"]["QIA.DE"]] == ["2026-12-09", "2026-11-20"]
    assert out["deals"]["ITRK.L"] == prev["deals"]["ITRK.L"]
    assert out["week"][0]["ticker"] == "QIA.DE"
    live = set(deals.loc[deals["status"].isin(arb.LIVE), "ticker"])
    assert set(out["deals"]) == live


def test_stops_asking_when_the_source_is_down():
    calls = {"n": 0}
    def dead(tk):
        calls["n"] += 1
        raise TimeoutError("timed out")
    res = news.build(arb.load(), fetcher=dead, today=TODAY, previous={"deals": {}})
    assert calls["n"] == 3
    assert all(v == [] for v in res["deals"].values())
