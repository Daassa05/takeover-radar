"""Download and cache market data from free sources (Yahoo Finance through ``yfinance``).

Everything is cached under ``data/cache`` so a run can be repeated offline and so the weekly
GitHub Action only downloads what changed. Nothing here needs an API key.
"""

from __future__ import annotations

import json
import logging
import time
from pathlib import Path

import numpy as np
import pandas as pd

log = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
CACHE = DATA / "cache"
START = "2012-01-01"
MARKET = "^STOXX"          # STOXX Europe 600, the market proxy for the event study

# Rough conversion of each listing's trading currency into euros. Used only for size
# (traded value, market cap); a 5-10% error in an exchange rate barely moves a logarithm.
SUFFIX_CCY = {".L": "GBp", ".SW": "CHF", ".CO": "DKK", ".ST": "SEK", ".OL": "NOK"}
TO_EUR = {"EUR": 1.0, "GBP": 1.17, "GBp": 0.0117, "CHF": 1.05, "DKK": 0.134, "SEK": 0.088, "NOK": 0.086, "USD": 0.92}


def currency_of(ticker: str) -> str:
    for suffix, ccy in SUFFIX_CCY.items():
        if ticker.endswith(suffix):
            return ccy
    return "EUR"


def load_lists() -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    deals = pd.read_csv(DATA / "deals.csv", parse_dates=["announced"])
    universe = pd.read_csv(DATA / "universe.csv")
    investors = pd.read_csv(DATA / "gulf_investors.csv")
    return deals, universe, investors


def _download(tickers: list[str], start: str) -> dict[str, pd.DataFrame]:
    import yfinance as yf   # imported here so the rest of the package works without it

    out: dict[str, pd.DataFrame] = {}
    for i in range(0, len(tickers), 40):            # batches keep Yahoo happy
        batch = tickers[i:i + 40]
        raw = yf.download(batch, start=start, auto_adjust=True, group_by="ticker", threads=True, progress=False)
        for t in batch:
            try:
                df = raw[t] if isinstance(raw.columns, pd.MultiIndex) else raw
            except KeyError:
                continue
            df = df[["Close", "Volume"]].dropna(subset=["Close"])
            if len(df) > 60:
                out[t] = df
        time.sleep(1)
    return out


def prices(tickers: list[str], refresh: bool = False) -> dict[str, pd.DataFrame]:
    """Daily adjusted close and volume per ticker, from cache when available."""
    CACHE.mkdir(parents=True, exist_ok=True)
    folder = CACHE / "prices"
    folder.mkdir(exist_ok=True)
    have = {p.stem.replace("__", "^") for p in folder.glob("*.csv")}
    missing = [t for t in tickers if refresh or t not in have]
    if missing:
        log.info("downloading %d price histories", len(missing))
        for t, df in _download(missing, START).items():
            df.to_csv(folder / f"{t.replace('^', '__')}.csv")
    out = {}
    for t in tickers:
        path = folder / f"{t.replace('^', '__')}.csv"
        if path.exists():
            df = pd.read_csv(path, index_col=0, parse_dates=True)
            df.index = pd.to_datetime(df.index, utc=True).tz_convert(None).normalize()
            out[t] = df[~df.index.duplicated()].sort_index()
    log.info("price histories available: %d of %d", len(out), len(tickers))
    return out


SNAPSHOT_FIELDS = ["marketCap", "enterpriseValue", "enterpriseToEbitda", "priceToBook", "trailingPE",
                   "forwardPE", "totalDebt", "totalCash", "ebitda", "profitMargins", "dividendYield",
                   "currency", "sharesOutstanding", "currentPrice", "heldPercentInsiders", "heldPercentInstitutions"]


def snapshots(tickers: list[str], refresh: bool = False) -> dict[str, dict]:
    """Current valuation snapshot per company (only used for the live screener, never for
    back-testing, because it is not point-in-time)."""
    path = CACHE / "snapshots.json"
    cached = json.loads(path.read_text()) if path.exists() else {}
    if refresh or any(t not in cached for t in tickers):
        import yfinance as yf
        for t in tickers:
            if t in cached and not refresh:
                continue
            try:
                info = yf.Ticker(t).info or {}
            except Exception as exc:           # Yahoo sometimes refuses a request: skip it
                log.warning("snapshot failed for %s: %s", t, exc)
                continue
            cached[t] = {k: info.get(k) for k in SNAPSHOT_FIELDS}
            time.sleep(0.3)
        CACHE.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(cached, indent=1))
    return cached


def market_cap_eur(snap: dict, ticker: str) -> float | None:
    """Market cap in euros, correcting the London pence/pounds ambiguity."""
    mc, price, shares = snap.get("marketCap"), snap.get("currentPrice"), snap.get("sharesOutstanding")
    if not mc:
        return None
    ccy = snap.get("currency") or currency_of(ticker)
    if ccy in ("GBp", "GBX"):
        # Yahoo quotes London prices in pence; market cap may come in pounds or pence.
        implied_pence = (price or 0) * (shares or 0)
        in_pounds = implied_pence and 0.002 < mc / implied_pence < 0.05
        return mc * (TO_EUR["GBP"] if in_pounds or not implied_pence else TO_EUR["GBp"])
    return mc * TO_EUR.get(ccy, 1.0)


def monthly(daily: dict[str, pd.DataFrame]) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Month-end prices and monthly traded value in euros (ticker columns)."""
    close = pd.DataFrame({t: d["Close"] for t, d in daily.items()}).sort_index()
    vol = pd.DataFrame({t: d["Volume"] for t, d in daily.items()}).sort_index()
    m_close = close.resample("ME").last()
    traded = (close * vol).resample("ME").sum(min_count=5)
    rate = pd.Series({t: TO_EUR.get(currency_of(t), 1.0) for t in traded.columns})
    return m_close, traded * rate


def ken_french_europe() -> pd.DataFrame | None:
    """Monthly European Fama-French 3 factors + momentum (in %), from Ken French's library."""
    import io
    import urllib.request
    import zipfile

    base = "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/"
    frames = []
    for name in ("Europe_3_Factors_CSV.zip", "Europe_Mom_Factor_CSV.zip"):
        try:
            raw = urllib.request.urlopen(base + name, timeout=30).read()
        except Exception as exc:
            log.warning("could not download %s: %s", name, exc)
            return None
        text = zipfile.ZipFile(io.BytesIO(raw)).read(zipfile.ZipFile(io.BytesIO(raw)).namelist()[0]).decode("latin-1")
        lines = text.splitlines()
        start = next(i for i, l in enumerate(lines) if l.strip()[:6].isdigit())
        rows = []
        for l in lines[start:]:
            parts = [p.strip() for p in l.split(",")]
            if not parts[0].isdigit() or len(parts[0]) != 6:
                break
            rows.append(parts)
        cols = ["date"] + [c.strip() for c in lines[start - 1].split(",")[1:]]
        df = pd.DataFrame(rows, columns=cols[:len(rows[0])])
        df["date"] = pd.to_datetime(df["date"], format="%Y%m") + pd.offsets.MonthEnd(0)
        frames.append(df.set_index("date").astype(float))
    out = frames[0].join(frames[1], how="inner")
    out.columns = [c.replace("-", "_").replace(" ", "") for c in out.columns]
    return out / 100.0


def safe_log(x: pd.DataFrame) -> pd.DataFrame:
    return np.log(x.where(x > 0))
