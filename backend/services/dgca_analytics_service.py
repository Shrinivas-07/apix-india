"""Government DGCA 10+ year historical traffic, carrier load factor, and ATF fuel analytics."""

from __future__ import annotations

import json
from typing import Dict, List, Optional

from backend.core.cache import shared_cache
from pipelines.config import SEED_DIR, ensure_sqlite_v3_tables, get_sqlite_conn

SUMMARY_JSON = SEED_DIR / "dgca_macro_summary.json"
ATF_JSON = SEED_DIR / "atf_macro_series.json"


def get_dgca_overview() -> Dict:
    """Returns system-wide 2015-2026 DGCA domestic passenger, PLF, carrier share, and ATF series."""
    def _build() -> Dict:
        ensure_sqlite_v3_tables()
        conn = get_sqlite_conn()
        try:
            monthly = conn.execute(
                """
                SELECT year, month,
                       SUM(passengers) AS passengers,
                       ROUND(AVG(NULLIF(passenger_load_factor, 0)), 2) AS avg_plf,
                       ROUND(SUM(seat_km), 1) AS total_seat_km
                FROM dgca_carrier_monthly
                WHERE service_type = 'scheduled_domestic'
                GROUP BY year, month
                ORDER BY year ASC, month ASC
                """
            ).fetchall()

            latest_ym = conn.execute(
                "SELECT MAX(year * 100 + month) AS ym FROM dgca_carrier_monthly WHERE service_type = 'scheduled_domestic'"
            ).fetchone()["ym"]

            carriers_latest = conn.execute(
                """
                SELECT airline, passengers, passenger_load_factor, weight_load_factor, seat_km, passenger_km
                FROM dgca_carrier_monthly
                WHERE service_type = 'scheduled_domestic' AND (year * 100 + month) = ?
                ORDER BY passengers DESC
                """,
                (latest_ym,),
            ).fetchall()

            top_airports = conn.execute(
                """
                SELECT a.iata, a.city, a.name, a.state_name, a.hub_tier, a.annual_pax
                FROM airports a
                WHERE a.is_scheduled = 1 AND a.annual_pax > 0
                ORDER BY a.annual_pax DESC
                LIMIT 25
                """
            ).fetchall()

            atf_series = conn.execute(
                """
                SELECT price_date, atf_inr_per_kl, brent_usd, usd_inr, source
                FROM atf_fuel_prices
                ORDER BY price_date ASC
                """
            ).fetchall()

            top_corridors = conn.execute(
                """
                SELECT r.origin, r.destination, r.distance_km, r.dgca_annual_pax,
                       a1.city AS origin_city, a2.city AS dest_city
                FROM routes r
                LEFT JOIN airports a1 ON a1.iata = r.origin
                LEFT JOIN airports a2 ON a2.iata = r.destination
                WHERE r.is_active = 1
                ORDER BY r.dgca_annual_pax DESC
                LIMIT 30
                """
            ).fetchall()
        finally:
            conn.close()

        tot_pax_latest = sum((c["passengers"] or 0) for c in carriers_latest) or 1
        carrier_shares = [
            {
                "airline": c["airline"],
                "passengers": c["passengers"],
                "market_share_pct": round((c["passengers"] or 0) / tot_pax_latest * 100.0, 2),
                "plf_pct": round(float(c["passenger_load_factor"] or 0), 2),
                "seat_km": round(float(c["seat_km"] or 0), 1),
            }
            for c in carriers_latest
        ]

        monthly_list = [
            {
                "ym": f"{r['year']}-{r['month']:02d}",
                "year": r["year"],
                "month": r["month"],
                "passengers": r["passengers"],
                "avg_plf": r["avg_plf"],
                "seat_km": r["total_seat_km"],
            }
            for r in monthly
        ]

        return {
            "source": "DGCA Monthly Aviation Statistics (2015–2026) + Brent/USD-INR ATF Parity",
            "latest_period": f"{latest_ym // 100}-{latest_ym % 100:02d}" if latest_ym else None,
            "months_covered": len(monthly_list),
            "monthly_system_trend": monthly_list,
            "carrier_market_share": carrier_shares,
            "top_airports": [dict(a) for a in top_airports],
            "top_corridors": [dict(c) for c in top_corridors],
            "atf_series": [dict(f) for f in atf_series],
        }

    return shared_cache.get_or_compute("dgca:overview", _build, ttl=900)


def get_dgca_route_history(origin: str, destination: str) -> Dict:
    """Returns 2015-2026 monthly passenger history & seasonal profile for any Indian city pair."""
    o, d = origin.upper().strip(), destination.upper().strip()
    ensure_sqlite_v3_tables()
    conn = get_sqlite_conn()
    try:
        rows = conn.execute(
            """
            SELECT year, month, passengers
            FROM dgca_monthly_traffic
            WHERE origin = ? AND destination = ?
            ORDER BY year ASC, month ASC
            """,
            (o, d),
        ).fetchall()
    finally:
        conn.close()

    series = [
        {"ym": f"{r['year']}-{r['month']:02d}", "year": r["year"], "month": r["month"], "passengers": r["passengers"]}
        for r in rows
    ]

    # Monthly seasonal index computed on post-2021 normalized travel years
    by_month: Dict[int, List[int]] = {}
    for r in series:
        if r["year"] >= 2022 and r["passengers"] > 0:
            by_month.setdefault(r["month"], []).append(r["passengers"])

    month_names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    all_recent = [p for plist in by_month.values() for p in plist]
    mean_recent = (sum(all_recent) / len(all_recent)) if all_recent else 1.0
    seasonality = []
    for m_idx in range(1, 13):
        vals = by_month.get(m_idx, [])
        avg_m = round(sum(vals) / len(vals)) if vals else 0
        seasonality.append(
            {
                "month": m_idx,
                "label": month_names[m_idx - 1],
                "avg_passengers": avg_m,
                "seasonal_index": round(avg_m / mean_recent, 2) if (mean_recent and avg_m) else 1.0,
            }
        )

    latest_12 = sum(r["passengers"] for r in series[-12:]) if series else 0
    prev_12 = sum(r["passengers"] for r in series[-24:-12]) if len(series) >= 24 else 0
    yoy_pct = round(((latest_12 - prev_12) / prev_12) * 100.0, 1) if prev_12 > 0 else None

    return {
        "origin": o,
        "destination": d,
        "months_available": len(series),
        "trailing_12m_passengers": latest_12,
        "yoy_growth_pct": yoy_pct,
        "monthly_history": series,
        "seasonal_profile": seasonality,
    }


def get_dgca_carrier_history(airline: Optional[str] = None) -> Dict:
    """Returns multi-year scheduled domestic carrier trends (passengers, PLF, seat-km)."""
    ensure_sqlite_v3_tables()
    conn = get_sqlite_conn()
    try:
        if airline:
            rows = conn.execute(
                """
                SELECT year, month, airline, passengers, passenger_load_factor, seat_km, passenger_km
                FROM dgca_carrier_monthly
                WHERE service_type = 'scheduled_domestic' AND LOWER(airline) = LOWER(?)
                ORDER BY year ASC, month ASC
                """,
                (airline.strip(),),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT year, month, airline, passengers, passenger_load_factor, seat_km
                FROM dgca_carrier_monthly
                WHERE service_type = 'scheduled_domestic' AND year >= 2022
                ORDER BY year ASC, month ASC, passengers DESC
                """
            ).fetchall()
    finally:
        conn.close()

    return {
        "airline": airline or "all_scheduled_domestic",
        "count": len(rows),
        "records": [
            {
                "ym": f"{r['year']}-{r['month']:02d}",
                "airline": r["airline"],
                "passengers": r["passengers"],
                "plf_pct": r["passenger_load_factor"],
                "seat_km": r["seat_km"],
            }
            for r in rows
        ],
    }
