"""Syncs 11+ years (2015-2026) of DGCA domestic carrier, airport, and city-pair data."""

from __future__ import annotations

import csv
import io
import json
import sys
import urllib.request
from collections import defaultdict
from pathlib import Path
from typing import Dict, List

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from pipelines.config import (
    CPI_CORE_ROUTES,
    SEED_DIR,
    ensure_sqlite_v3_tables,
    get_sqlite_conn,
    haversine_km,
)

BASE_RAW_URL = "https://raw.githubusercontent.com/mkubicek/india-aviation-stats/main/data/processed"
CARRIER_URL = f"{BASE_RAW_URL}/carrier_monthly.csv"
AIRPORT_URL = f"{BASE_RAW_URL}/airport_monthly.csv"
ROUTE_URL = f"{BASE_RAW_URL}/domestic_route_monthly.csv"

SUMMARY_JSON_PATH = SEED_DIR / "dgca_macro_summary.json"


def _fetch_csv(url: str) -> List[Dict[str, str]]:
    req = urllib.request.Request(url, headers={"User-Agent": "FareSync-APIx/3.0"})
    with urllib.request.urlopen(req, timeout=45) as resp:
        text = resp.read().decode("utf-8", errors="replace")
    return list(csv.DictReader(io.StringIO(text)))


def _num(val, default=0.0) -> float:
    try:
        return float(val) if val not in (None, "", "None") else default
    except (TypeError, ValueError):
        return default


def _int(val, default=0) -> int:
    try:
        return int(float(val)) if val not in (None, "", "None") else default
    except (TypeError, ValueError):
        return default


def sync_dgca_history(push_supabase: bool = False) -> Dict:
    """
    Downloads 2015-2026 DGCA processed datasets, stores normalized tables in SQLite,
    rebuilds the pan-India active route network, and writes fast JSON macro summaries.
    """
    ensure_sqlite_v3_tables()
    conn = get_sqlite_conn()

    print("[DGCA ETL] Fetching 2015-2026 carrier_monthly.csv...")
    carrier_rows = _fetch_csv(CARRIER_URL)
    carrier_records = [
        (
            _int(r.get("year")),
            _int(r.get("month")),
            (r.get("airline") or "").strip(),
            (r.get("service_type") or "").strip(),
            _num(r.get("aircraft_km")),
            _int(r.get("passengers")),
            _num(r.get("passenger_km")),
            _num(r.get("seat_km")),
            _num(r.get("freight_tonnes")),
            _num(r.get("passenger_load_factor")),
            _num(r.get("weight_load_factor")),
        )
        for r in carrier_rows
        if r.get("airline") and r.get("year") and r.get("month")
    ]
    conn.executemany(
        """
        INSERT OR REPLACE INTO dgca_carrier_monthly
        (year, month, airline, service_type, aircraft_km, passengers,
         passenger_km, seat_km, freight_tonnes, passenger_load_factor, weight_load_factor)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        carrier_records,
    )

    print("[DGCA ETL] Fetching 2015-2026 airport_monthly.csv...")
    airport_rows = _fetch_csv(AIRPORT_URL)
    airport_records = [
        (
            _int(r.get("year")),
            _int(r.get("month")),
            (r.get("airport") or "").strip().upper(),
            _int(r.get("passengers")),
            _int(r.get("departures")),
            _int(r.get("arrivals")),
        )
        for r in airport_rows
        if r.get("airport") and r.get("year") and r.get("month")
    ]
    conn.executemany(
        """
        INSERT OR REPLACE INTO dgca_airport_monthly
        (year, month, airport, passengers, departures, arrivals)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        airport_records,
    )

    print("[DGCA ETL] Fetching 2015-2026 domestic_route_monthly.csv...")
    route_rows = _fetch_csv(ROUTE_URL)
    route_records = [
        (
            _int(r.get("year")),
            _int(r.get("month")),
            (r.get("origin") or "").strip().upper(),
            (r.get("destination") or "").strip().upper(),
            _int(r.get("passengers")),
            0.0,
        )
        for r in route_rows
        if r.get("origin") and r.get("destination") and r.get("year") and r.get("month")
    ]
    conn.executemany(
        """
        INSERT OR REPLACE INTO dgca_monthly_traffic
        (year, month, origin, destination, passengers, freight_tonnes)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        route_records,
    )
    conn.commit()

    # Build active pan-India route network using latest 12 months of DGCA city-pair traffic
    airport_coords = {
        r["iata"]: (float(r["latitude"]), float(r["longitude"]))
        for r in conn.execute("SELECT iata, latitude, longitude FROM airports").fetchall()
    }
    cpi_map = {f"{c['origin']}-{c['destination']}": c["weight"] for c in CPI_CORE_ROUTES}

    latest_ym_row = conn.execute(
        "SELECT MAX(year * 100 + month) AS max_ym FROM dgca_monthly_traffic"
    ).fetchone()
    max_ym = int(latest_ym_row["max_ym"] or 202608)
    max_year = max_ym // 100
    max_month = max_ym % 100
    min_year = max_year - 1

    recent_pair_pax = conn.execute(
        """
        SELECT origin, destination, SUM(passengers) AS annual_pax
        FROM dgca_monthly_traffic
        WHERE (year * 100 + month) >= ? AND passengers > 0
        GROUP BY origin, destination
        HAVING annual_pax >= 5000
        ORDER BY annual_pax DESC
        """,
        (min_year * 100 + max_month,),
    ).fetchall()

    route_upserts = []
    for pr in recent_pair_pax:
        orig, dest, pax = pr["origin"], pr["destination"], int(pr["annual_pax"])
        if orig == dest or len(orig) != 3 or len(dest) != 3:
            continue
        c1 = airport_coords.get(orig)
        c2 = airport_coords.get(dest)
        dist = haversine_km(c1[0], c1[1], c2[0], c2[1]) if (c1 and c2) else 1050
        key = f"{orig}-{dest}"
        in_cpi = 1 if key in cpi_map else 0
        tier = 1 if (in_cpi or pax >= 1_200_000) else 2 if pax >= 250_000 else 3
        route_upserts.append((orig, dest, dist, pax, tier, in_cpi, float(cpi_map.get(key, 0.0))))

    conn.executemany(
        """
        INSERT OR REPLACE INTO routes
        (origin, destination, distance_km, dgca_annual_pax, route_tier, in_cpi_basket, cpi_weight, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1)
        """,
        route_upserts,
    )

    # Refresh airports.annual_pax from latest 12m airport traffic
    ap_pax_rows = conn.execute(
        """
        SELECT airport, SUM(passengers) AS annual_pax
        FROM dgca_airport_monthly
        WHERE (year * 100 + month) >= ?
        GROUP BY airport
        """,
        (min_year * 100 + max_month,),
    ).fetchall()
    for ap in ap_pax_rows:
        pax_val = int(ap["annual_pax"] or 0)
        tier = 1 if (ap["airport"] in {"DEL", "BOM", "BLR", "MAA", "CCU", "HYD"} or pax_val >= 10_000_000) else (2 if pax_val >= 1_000_000 else 3)
        conn.execute(
            "UPDATE airports SET annual_pax = ?, hub_tier = ? WHERE iata = ?",
            (pax_val, tier, ap["airport"]),
        )
    conn.commit()

    # Build fast JSON macro summary for API/frontend boot without heavy queries
    system_monthly = conn.execute(
        """
        SELECT year, month,
               SUM(passengers) AS total_pax,
               ROUND(AVG(NULLIF(passenger_load_factor, 0)), 2) AS avg_plf
        FROM dgca_carrier_monthly
        WHERE service_type = 'scheduled_domestic'
        GROUP BY year, month
        ORDER BY year ASC, month ASC
        """
    ).fetchall()

    latest_carriers = conn.execute(
        """
        SELECT airline, passengers, passenger_load_factor, seat_km, passenger_km
        FROM dgca_carrier_monthly
        WHERE service_type = 'scheduled_domestic'
          AND (year * 100 + month) = (
            SELECT MAX(year * 100 + month) FROM dgca_carrier_monthly WHERE service_type = 'scheduled_domestic'
          )
        ORDER BY passengers DESC
        """
    ).fetchall()

    top_routes_summary = [
        {
            "origin": r[0],
            "destination": r[1],
            "distance_km": r[2],
            "annual_pax": r[3],
            "route_tier": r[4],
            "in_cpi_basket": bool(r[5]),
            "cpi_weight": r[6],
        }
        for r in route_upserts[:60]
    ]

    summary = {
        "source": "DGCA Monthly Statistics via mkubicek/india-aviation-stats",
        "coverage": {
            "min_ym": f"{min(r[0] for r in carrier_records)}-{min(r[1] for r in carrier_records if r[0]==min(x[0] for x in carrier_records)):02d}",
            "max_ym": f"{max_year}-{max_month:02d}",
            "carrier_monthly_rows": len(carrier_records),
            "airport_monthly_rows": len(airport_records),
            "route_monthly_rows": len(route_records),
            "active_corridors": len(route_upserts),
        },
        "system_monthly_trend": [dict(r) for r in system_monthly],
        "latest_carrier_share": [dict(r) for r in latest_carriers],
        "top_routes": top_routes_summary,
    }
    SUMMARY_JSON_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(SUMMARY_JSON_PATH, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)

    if push_supabase:
        try:
            from backend.core.config import settings
            from backend.services.supabase_client import get_client

            if settings.use_supabase:
                client = get_client()
                rt_payload = [
                    {
                        "origin": r[0],
                        "destination": r[1],
                        "distance_km": r[2],
                        "dgca_annual_pax": r[3],
                        "route_tier": r[4],
                        "in_cpi_basket": bool(r[5]),
                        "cpi_weight": r[6],
                        "is_active": True,
                    }
                    for r in route_upserts[:300]
                ]
                for i in range(0, len(rt_payload), 100):
                    client.table("routes").upsert(rt_payload[i : i + 100], on_conflict="origin,destination").execute()
                print(f"[DGCA ETL] Synced {len(rt_payload)} active routes to Supabase.")
        except Exception as exc:
            print(f"[DGCA ETL] Supabase routes/dgca push skipped (tables may not be migrated yet): {exc}")

    conn.close()
    print(
        f"[DGCA ETL] Completed: {len(carrier_records)} carrier rows, "
        f"{len(airport_records)} airport rows, {len(route_records)} route rows, "
        f"{len(route_upserts)} active pan-India routes."
    )
    return summary


if __name__ == "__main__":
    sync_dgca_history(push_supabase=False)
