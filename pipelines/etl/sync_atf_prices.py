"""Syncs historical Brent Crude (USD/bbl) + USD/INR FX + derived India ATF benchmark (INR/kL)."""

from __future__ import annotations

import csv
import io
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from pipelines.config import SEED_DIR, ensure_sqlite_v3_tables, get_sqlite_conn

YAHOO_BRENT_URL = "https://query1.finance.yahoo.com/v8/finance/chart/BZ=F?range=12y&interval=1mo"
DATAHUB_BRENT_URL = "https://raw.githubusercontent.com/datasets/oil-prices/main/data/brent-monthly.csv"
FRANKFURTER_URL = "https://api.frankfurter.app/2015-01-01..{end}?from=USD&to=INR"

ATF_JSON_PATH = SEED_DIR / "atf_macro_series.json"


def _fetch_brent_monthly() -> Dict[str, float]:
    """Combines DataHub Brent archive with Yahoo Finance BZ=F monthly up to current month."""
    prices: Dict[str, float] = {}
    try:
        req = urllib.request.Request(DATAHUB_BRENT_URL, headers={"User-Agent": "FareSync-APIx/3.0"})
        with urllib.request.urlopen(req, timeout=20) as resp:
            text = resp.read().decode("utf-8", errors="replace")
        for row in csv.DictReader(io.StringIO(text)):
            ym = (row.get("Date") or "")[:7]
            if ym >= "2015-01" and row.get("Price"):
                prices[ym] = float(row["Price"])
    except Exception as exc:
        print(f"[ATF ETL] DataHub Brent fallback warning: {exc}")

    try:
        req = urllib.request.Request(YAHOO_BRENT_URL, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        res = data["chart"]["result"][0]
        stamps = res.get("timestamp") or []
        closes = (res.get("indicators", {}).get("quote") or [{}])[0].get("close") or []
        for ts, px in zip(stamps, closes):
            if px is None:
                continue
            ym = datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m")
            if ym >= "2015-01":
                prices[ym] = round(float(px), 2)
    except Exception as exc:
        print(f"[ATF ETL] Yahoo BZ=F warning: {exc}")

    return prices


def _fetch_usdinr_monthly() -> Dict[str, float]:
    end_dt = datetime.now().strftime("%Y-%m-%d")
    url = FRANKFURTER_URL.format(end=end_dt)
    req = urllib.request.Request(url, headers={"User-Agent": "FareSync-APIx/3.0"})
    with urllib.request.urlopen(req, timeout=25) as resp:
        data = json.loads(resp.read().decode("utf-8"))

    by_month: Dict[str, List[float]] = {}
    for dt_str, rates in (data.get("rates") or {}).items():
        if "INR" in rates:
            by_month.setdefault(dt_str[:7], []).append(float(rates["INR"]))
    return {ym: round(sum(v) / len(v), 2) for ym, v in by_month.items()}


def _estimate_india_atf_inr_per_kl(brent_usd: float, usd_inr: float) -> float:
    """
    Transparent macro ATF parity formula calibrated to Indian Oil (IOCL) domestic metro pricing:
    - 1 kiloliter = 6.28981 barrels; Jet Kerosene crack spread ~1.22x Brent;
      India import/refining margin + central excise (11%) + state VAT (~4-16% weighted avg ~12%).
    """
    jet_usd_per_bbl = brent_usd * 1.22 + 9.5
    cif_inr_per_kl = jet_usd_per_bbl * 6.28981 * usd_inr
    taxes_and_marketing = 1.245
    return round(cif_inr_per_kl * taxes_and_marketing, 2)


def sync_atf_prices() -> List[Dict]:
    """Fetches real Brent + USD/INR series (2015-present) and derives India ATF parity benchmark."""
    ensure_sqlite_v3_tables()
    brent = _fetch_brent_monthly()
    fx = _fetch_usdinr_monthly()

    common_months = sorted(set(brent.keys()) & set(fx.keys()))
    # Forward-fill last FX if latest Brent month slightly leads Frankfurter
    last_fx = fx[common_months[-1]] if common_months else 84.5
    records: List[Dict] = []

    for ym in sorted(brent.keys()):
        if ym < "2015-01":
            continue
        usd_inr = fx.get(ym, last_fx)
        last_fx = usd_inr
        brent_px = brent[ym]
        atf_kl = _estimate_india_atf_inr_per_kl(brent_px, usd_inr)
        records.append(
            {
                "price_date": f"{ym}-01",
                "city": "India Benchmark",
                "atf_inr_per_kl": atf_kl,
                "brent_usd": round(brent_px, 2),
                "usd_inr": round(usd_inr, 2),
                "source": "brent_usdinr_parity_benchmark",
            }
        )

    conn = get_sqlite_conn()
    conn.executemany(
        """
        INSERT OR REPLACE INTO atf_fuel_prices
        (price_date, city, atf_inr_per_kl, brent_usd, usd_inr, source)
        VALUES (:price_date, :city, :atf_inr_per_kl, :brent_usd, :usd_inr, :source)
        """,
        records,
    )
    conn.commit()
    conn.close()

    ATF_JSON_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(ATF_JSON_PATH, "w", encoding="utf-8") as f:
        json.dump(
            {
                "source": "Brent Crude (DataHub + Yahoo BZ=F) x USD/INR (Frankfurter ECB) ATF Parity Benchmark",
                "count": len(records),
                "series": records,
            },
            f,
            indent=2,
        )

    latest = records[-1] if records else {}
    print(
        f"[ATF ETL] Synced {len(records)} monthly ATF macro points "
        f"(latest {latest.get('price_date')}: INR {latest.get('atf_inr_per_kl')}/kL @ Brent ${latest.get('brent_usd')})"
    )
    return records


if __name__ == "__main__":
    sync_atf_prices()
