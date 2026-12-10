"""The Gulf-buyer lens: how well does a European company fit what Gulf capital has been buying?

A transparent, rule-based score from 0 to 100 (shown with its breakdown on the site):

* **sector fit (50 points)**: share of the listed Gulf investors whose focus sectors include the
  company's sector, scaled so that the most sought-after sector gets the full 50;
* **ticket size (30 points)**: Gulf sovereign and strategic buyers mostly write cheques for companies
  worth roughly 2 to 60 billion euros; full points inside that band, tapering outside it;
* **market familiarity (20 points)**: countries where Gulf buyers already completed listed deals or
  hold large stakes (United Kingdom, Germany, Spain, France, Italy) score higher.

It is a screening heuristic built from public deal history, not a prediction of who will bid.
"""

from __future__ import annotations

import math

import pandas as pd

FAMILIAR = {"United Kingdom": 1.0, "Germany": 0.9, "Spain": 0.8, "France": 0.7, "Italy": 0.7, "Austria": 0.7,
            "Switzerland": 0.6, "Netherlands": 0.6}


def sector_interest(investors: pd.DataFrame) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for _, row in investors.iterrows():
        for s in str(row["focus_sectors"]).split(";"):
            out.setdefault(s.strip(), []).append(row["investor"])
    return out


def size_points(mcap_eur: float | None) -> float:
    if not mcap_eur:
        return 15.0                      # unknown size: neutral
    bn = mcap_eur / 1e9
    if 2 <= bn <= 60:
        return 30.0
    if bn < 2:
        return 30.0 * max(0.0, bn / 2)
    return 30.0 * max(0.0, 1 - math.log(bn / 60) / math.log(5))   # zero at about 300 bn


def fit_score(sector: str, country: str, mcap_eur: float | None, interest: dict[str, list[str]]) -> dict:
    top = max(len(v) for v in interest.values())
    buyers = interest.get(sector, [])
    s_pts = 50.0 * len(buyers) / top
    z_pts = size_points(mcap_eur)
    c_pts = 20.0 * FAMILIAR.get(country, 0.4)
    return {"score": round(s_pts + z_pts + c_pts), "sector": round(s_pts), "size": round(z_pts), "market": round(c_pts),
            "likely_buyers": buyers}
