"""Headlines about each pending deal, refreshed daily.

Only the headline, the outlet, the date and a link are kept: never the article text. Headlines come
from the GDELT Project's open news index (free, no key, open for any use with credit). A headline is
kept only when it names the target and uses deal vocabulary (offer, takeover, approval and so on), so
general company news stays out.

    python -m radar.news      # writes site/data/news.json
"""

from __future__ import annotations

import json
import logging
import re
import urllib.parse
import urllib.request
import time
from datetime import datetime, timedelta, timezone

from . import arb, data

log = logging.getLogger("radar.news")
OUT = data.ROOT / "site" / "data" / "news.json"
FEED = ("https://api.gdeltproject.org/api/v2/doc/doc?query={q}&mode=ArtList&format=json"
        "&maxrecords=75&timespan=6months&sort=DateDesc")
PAUSE = 8          # GDELT asks for at most one request every five seconds
RETRY_WAITS = (20, 45, 90)   # GitHub runners share addresses, so GDELT often answers "too many requests" at first
KEEP_DAYS = 180
PER_DEAL = 8

# Other spellings that headlines use for a target.
ALIASES = {
    "SAX.DE": ["Ströer", "Stroeer", "Stroer"],
    "VAC.PA": ["Pierre et Vacances", "Pierre & Vacances", "Pierre and Vacances", "Center Parcs Europe"],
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
    r"\b(offer|offers|bid|bids|bidder|takeover|take-private|buyout|acquisition|acquire|acquires|acquiring|"
    r"deal|merger|merge|approval|approve|approves|approved|clearance|clears|cleared|regulator|antitrust|"
    r"competition|cma|commission|bafin|amf|shareholders?|vote|scheme|court|completion|completes|completed|"
    r"tender|acceptance|squeeze-out|delist|delisting|sweeten|raise[sd]?|rival|counterbid|walk away|"
    r"put up or shut up|firm intention|possible offer|recommended)\b", re.I)


def names_for(row) -> list[str]:
    base = [row["target"]] + ALIASES.get(row["ticker"], [])
    return sorted({n for n in base if n}, key=len, reverse=True)


def query_for(row) -> str:
    names = " OR ".join(f'"{n}"' for n in names_for(row)[:3])
    return f"({names}) (takeover OR offer OR bid OR acquisition OR approval) sourcelang:english"


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()


def relevant(title: str, row) -> bool:
    t = _norm(title)
    return any(_norm(n) and re.search(rf"\b{re.escape(_norm(n))}\b", t) for n in names_for(row)) and bool(DEAL_WORDS.search(title))


def parse_feed(text: str) -> list[dict]:
    """GDELT ArtList JSON as {t, src, url, d}. The outlet is the article's web domain."""
    text = text.strip()
    if not text:
        return []                                 # GDELT sends an empty body when nothing matches
    try:
        arts = json.loads(text).get("articles", [])
    except (ValueError, AttributeError):
        # GDELT answers a busy period with a plain-text note instead of JSON: a failure, not "no news".
        raise ValueError("not a GDELT JSON reply: " + text[:80])
    out = []
    for a in arts:
        title, url, seen = (a.get("title") or "").strip(), (a.get("url") or "").strip(), a.get("seendate") or ""
        src = re.sub(r"^www\.", "", (a.get("domain") or "").strip())
        try:
            d = datetime.strptime(seen[:8], "%Y%m%d").strftime("%Y-%m-%d")
        except ValueError:
            continue
        if title and url.startswith("http"):
            out.append({"t": title, "src": src, "url": url, "d": d})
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


def _get(url: str, timeout: int = 30) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (takeover-radar; +https://github.com/Daassa05/takeover-radar)"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")


def fetch(url: str, timeout: int = 30, waits=RETRY_WAITS, sleep=time.sleep) -> str:
    """Fetch with patient retries: wait and try again on 'too many requests', a server error or a
    plain-text busy note."""
    for attempt in range(len(waits) + 1):
        try:
            text = _get(url, timeout)
            parse_feed(text)                      # raises on a busy note
            return text
        except Exception as e:
            code = getattr(e, "code", None)
            retry = code in (429, 500, 502, 503, 504) or code is None
            if attempt == len(waits) or not retry:
                raise
            log.info("GDELT busy (%s), waiting %ds", code or e, waits[attempt])
            sleep(waits[attempt])


def build(deals, fetcher=fetch, today: datetime | None = None, previous: dict | None = None) -> dict:
    today = today or datetime.now(timezone.utc)
    previous = (previous or {}).get("deals", {})
    out, week, down = {}, [], 0
    for i, (_, row) in enumerate(deals[deals["status"].isin(arb.LIVE)].iterrows()):
        if down >= 2:                                # the source is down: keep the last lists, stop asking
            out[row["ticker"]] = previous.get(row["ticker"], [])
            continue
        if i and fetcher is fetch:
            time.sleep(PAUSE)
        try:
            items = parse_feed(fetcher(FEED.format(q=urllib.parse.quote(query_for(row)))))
            out[row["ticker"]] = pick(items, row, today)
            down = 0
        except Exception as e:
            down += 1                       # keep yesterday's list if a feed fails
            log.warning("news for %s failed: %s", row["ticker"], e)
            out[row["ticker"]] = previous.get(row["ticker"], [])
    since = (today - timedelta(days=7)).strftime("%Y-%m-%d")
    names = dict(zip(deals["ticker"], deals["target"]))
    for tk, items in out.items():
        week += [{**it, "ticker": tk, "target": names[tk]} for it in items if it["d"] >= since]
    week.sort(key=lambda x: x["d"], reverse=True)
    return {"generated": today.strftime("%Y-%m-%d %H:%M UTC"), "deals": out, "week": week[:6]}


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
