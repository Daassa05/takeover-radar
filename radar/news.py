"""Headlines about each pending deal, refreshed daily.

Only the headline, the outlet, the date and a link are kept: never the article text. Headlines come
from Yahoo Finance through yfinance, the same source as the prices. Yahoo gives the most recent
stories for each listed company, so a headline is kept only when it names the target: stories that
Yahoo files under the ticker but are about another company stay out.

    python -m radar.news      # writes site/data/news.json
"""

from __future__ import annotations

import json
import logging
import re
import time
from datetime import datetime, timedelta, timezone

from . import arb, data

log = logging.getLogger("radar.news")
OUT = data.ROOT / "site" / "data" / "news.json"
PAUSE = 2
KEEP_DAYS = 180
PER_DEAL = 8

# Other spellings that headlines use for a target.
ALIASES = {
    "SAX.DE": ["Ströer", "Stroeer", "Stroer"],
    "VAC.PA": ["Pierre et Vacances", "Pierre & Vacances", "Pierre and Vacances", "Center Parcs"],
    "QIA.DE": ["Qiagen"],
    "SGRO.L": ["Segro"],
    "MCG.L": ["Mobico", "National Express"],
    "MRO.L": ["Melrose"],
    "DHER.DE": ["Delivery Hero"],
    "PRIC-B.ST": ["Pricer"],
    "1SN.L": ["First Tin"],
    "ITRK.L": ["Intertek"],
}


DEAL_WORDS = re.compile(
    r"\b(offer|bid|bidder|takeover|take-private|buyout|acquisition|acquire[sd]?|acquiring|deal|merger|"
    r"approv\w*|clearance|cleared|regulator\w*|antitrust|competition|shareholders?|vote|scheme|tender|"
    r"accept\w*|squeeze-out|delist\w*|sweeten\w*|counterbid|proposal|walk away)\b", re.I)


def names_for(row) -> list[str]:
    base = [row["target"]] + ALIASES.get(row["ticker"], [])
    return sorted({n for n in base if n}, key=len, reverse=True)


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()


def relevant(title: str, row) -> bool:
    t = _norm(title)
    return any(_norm(n) and re.search(rf"\b{re.escape(_norm(n))}\b", t) for n in names_for(row))


def _date(v) -> str | None:
    """Yahoo dates come as ISO text ('2026-12-09T10:00:00Z') or, in older replies, Unix seconds."""
    try:
        if isinstance(v, (int, float)):
            return datetime.fromtimestamp(v, timezone.utc).strftime("%Y-%m-%d")
        return datetime.fromisoformat(str(v).replace("Z", "+00:00")).strftime("%Y-%m-%d")
    except (ValueError, OSError, OverflowError):
        return None


def parse_items(raw: list) -> list[dict]:
    """yfinance news items as {t, src, url, d}. Handles the current nested format and the older flat one."""
    out = []
    for a in raw or []:
        c = a.get("content") if isinstance(a.get("content"), dict) else a
        title = (c.get("title") or "").strip()
        prov = c.get("provider") or {}
        src = (prov.get("displayName") if isinstance(prov, dict) else None) or c.get("publisher") or "Yahoo Finance"
        url = ((c.get("canonicalUrl") or {}).get("url") or (c.get("clickThroughUrl") or {}).get("url")
               or c.get("link") or "")
        d = _date(c.get("pubDate") or c.get("displayTime") or c.get("providerPublishTime"))
        if title and d and str(url).startswith("http"):
            out.append({"t": title, "src": str(src).strip(), "url": url, "d": d})
    return out


def pick(items: list[dict], row, today: datetime) -> list[dict]:
    cutoff = (today - timedelta(days=KEEP_DAYS)).strftime("%Y-%m-%d")
    seen, keep = set(), []
    for it in sorted(items, key=lambda x: x["d"], reverse=True):
        key = _norm(it["t"])[:80]
        if it["d"] < cutoff or key in seen or not relevant(it["t"], row):
            continue
        seen.add(key)
        keep.append(it)
    return keep[:PER_DEAL]


def fetch(ticker: str) -> list:
    import yfinance as yf
    t = yf.Ticker(ticker)
    try:
        return t.get_news(count=30)
    except TypeError:                                   # older yfinance without the count argument
        return t.news


def build(deals, fetcher=fetch, today: datetime | None = None, previous: dict | None = None) -> dict:
    today = today or datetime.now(timezone.utc)
    previous = (previous or {}).get("deals", {})
    out, week, down = {}, [], 0
    for i, (_, row) in enumerate(deals[deals["status"].isin(arb.LIVE)].iterrows()):
        if down >= 3:                                    # the source is down: keep the last lists, stop asking
            out[row["ticker"]] = previous.get(row["ticker"], [])
            continue
        if i and fetcher is fetch:
            time.sleep(PAUSE)
        try:
            kept = pick(parse_items(fetcher(row["ticker"])), row, today)
            # Yahoo only returns recent stories: keep older headlines from earlier runs too.
            out[row["ticker"]] = pick(kept + previous.get(row["ticker"], []), row, today)
            down = 0
        except Exception as e:
            down += 1
            log.warning("news for %s failed: %s", row["ticker"], e)
            out[row["ticker"]] = previous.get(row["ticker"], [])
    since = (today - timedelta(days=7)).strftime("%Y-%m-%d")
    names = dict(zip(deals["ticker"], deals["target"]))
    for tk, items in out.items():
        # the weekly strip shows deal news only; general stock commentary stays in each deal's own list
        week += [{**it, "ticker": tk, "target": names[tk]} for it in items if it["d"] >= since and DEAL_WORDS.search(it["t"])]
    week.sort(key=lambda x: x["d"], reverse=True)
    return {"generated": today.strftime("%Y-%m-%d %H:%M UTC"), "source": "Yahoo Finance", "deals": out, "week": week[:6]}


def main() -> dict:
    previous = json.loads(OUT.read_text()) if OUT.exists() else None
    result = build(arb.load(), previous=previous)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(result, ensure_ascii=False))
    log.info("wrote %s: %d headlines, %d this week", OUT, sum(map(len, result["deals"].values())), len(result["week"]))
    return result


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    main()
