"""Which data sources still have price history for our past takeover targets?

Yahoo Finance deletes the history of companies that were bought out, which are exactly the
companies the model must learn from. This script checks two alternatives, deal by deal:

* **Stooq** (free, no key): covers London (.uk) and German (.de) listings, among others;
* **EODHD** (free key, keeps delisted companies): only tried when the environment variable
  ``EODHD_API_KEY`` is set (a GitHub secret). The free plan allows about 20 calls a day, so at
  most ``EODHD_LIMIT`` deals are tried per run.

For each deal it reports whether prices exist and how many trading days are available in the two
years before the announcement (the model needs about one year).

    python -m radar.coverage
"""

from __future__ import annotations

import io
import json
import os
import urllib.request
from datetime import timedelta

import pandas as pd

from .data import DATA, ROOT, load_lists

STOOQ_SUFFIX = {".L": ".uk", ".DE": ".de", ".F": ".de"}
EODHD_SUFFIX = {".L": ".LSE", ".DE": ".XETRA", ".PA": ".PA", ".AS": ".AS", ".MC": ".MC", ".MI": ".MI",
                ".SW": ".SW", ".CO": ".CO", ".ST": ".ST", ".OL": ".OL", ".HE": ".HE", ".BR": ".BR"}
OUT = ROOT / "site" / "data" / "coverage.json"


def _map(ticker: str, table: dict[str, str]) -> str | None:
    for suffix, new in table.items():
        if ticker.endswith(suffix):
            return ticker[: -len(suffix)] + new
    return None


def _get(url: str) -> bytes | None:
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "takeover-radar coverage check"})
        return urllib.request.urlopen(req, timeout=30).read()
    except Exception as exc:
        print(f"    request failed: {exc}")
        return None


def stooq(ticker: str) -> pd.DataFrame | None:
    sym = _map(ticker, STOOQ_SUFFIX)
    if sym is None:
        return None
    raw = _get(f"https://stooq.com/q/d/l/?s={sym.lower()}&i=d")
    if not raw or not raw.startswith(b"Date"):
        return None
    df = pd.read_csv(io.BytesIO(raw), parse_dates=["Date"])
    return df if len(df) else None


def eodhd(ticker: str, key: str) -> pd.DataFrame | None:
    sym = _map(ticker, EODHD_SUFFIX)
    if sym is None:
        return None
    raw = _get(f"https://eodhd.com/api/eod/{sym}?api_token={key}&fmt=json&from=2010-01-01")
    if not raw:
        return None
    try:
        rows = json.loads(raw)
    except ValueError:
        return None
    if not isinstance(rows, list) or not rows or not isinstance(rows[0], dict) or "date" not in rows[0]:
        print(f"    eodhd answered: {str(rows)[:200]}")       # show what came back instead of prices
        return None
    df = pd.DataFrame(rows)
    df["Date"] = pd.to_datetime(df["date"])
    return df


def pre_bid_days(df: pd.DataFrame | None, announced: pd.Timestamp) -> int:
    if df is None:
        return 0
    d = df["Date"]
    return int(((d < announced) & (d >= announced - timedelta(days=730))).sum())


def main() -> dict:
    deals, _, _ = load_lists()
    key = os.environ.get("EODHD_API_KEY")
    limit = int(os.environ.get("EODHD_LIMIT", "18"))
    rows, eodhd_calls = [], 0
    for _, d in deals.iterrows():
        row = {"target": d["target"], "ticker": d["ticker"], "announced": d["announced"].strftime("%Y-%m-%d")}
        print(f"{d['target']} ({d['ticker']})")
        try:
            s = stooq(d["ticker"])
        except Exception as exc:                  # one bad answer must not stop the whole check
            print(f"    stooq error: {exc}")
            s = None
        row["stooq_days_before_bid"] = pre_bid_days(s, d["announced"])
        row["stooq_first"] = s["Date"].min().strftime("%Y-%m-%d") if s is not None else None
        if key and eodhd_calls < limit and _map(d["ticker"], EODHD_SUFFIX):
            try:
                e = eodhd(d["ticker"], key)
            except Exception as exc:
                print(f"    eodhd error: {exc}")
                e = None
            eodhd_calls += 1
            row["eodhd_days_before_bid"] = pre_bid_days(e, d["announced"])
            row["eodhd_first"] = e["Date"].min().strftime("%Y-%m-%d") if e is not None else None
        rows.append(row)
        print("    stooq:", row["stooq_days_before_bid"], "days before bid",
              "| eodhd:", row.get("eodhd_days_before_bid", "not tried"))
    usable = lambda col: sum(1 for r in rows if (r.get(col) or 0) >= 200)
    summary = {
        "deals": len(rows),
        "stooq_tried": sum(1 for _, d in deals.iterrows() if _map(d["ticker"], STOOQ_SUFFIX)),
        "stooq_usable": usable("stooq_days_before_bid"),
        "eodhd_tried": eodhd_calls,
        "eodhd_usable": usable("eodhd_days_before_bid"),
    }
    print("\nSUMMARY", json.dumps(summary))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"summary": summary, "deals": rows}, indent=1))
    return summary


if __name__ == "__main__":
    main()
