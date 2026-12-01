"""Laspeyres Airfare Price Index (APIx) engine — cloud-first with full pagination & rollup."""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timedelta
from pathlib import Path
from typing import Dict, List, Optional

sys.path.insert(0, ".")

from backend.services.supabase_client import (
    USE_SUPABASE,
    fetch_all_raw_fares,
    save_index_cloud,
    save_route_daily_avg_cloud,
)
from scraper.database import get_connection, save_route_daily_avg_local, setup_database
from scraper.routes import ADVANCE_WINDOWS, ALL_ROUTES, ROUTES

HEADLINE_WINDOW = 7
BASE_PERIOD_FILE = Path("data/base_period.json")

DEFAULT_BASE_FARES = {
    "DEL-BOM": 3714.0,
    "DEL-BLR": 3145.0,
    "BOM-BLR": 2790.0,
    "DEL-CCU": 4096.0,
    "MAA-DEL": 3509.0,
    "BLR-HYD": 2243.0,
    "BOM-HYD": 2608.0,
    "CCU-BOM": 3756.0,
}


def get_or_create_base_period() -> Dict:
    """Loads calibrated base period fares (index = 100)."""
    if BASE_PERIOD_FILE.exists():
        try:
            with open(BASE_PERIOD_FILE, encoding="utf-8") as f:
                base = json.load(f)
            if base.get("routes"):
                return base
        except Exception:
            pass

    base = {
        "created_date": "2026-09-01",
        "headline_window": HEADLINE_WINDOW,
        "routes": dict(DEFAULT_BASE_FARES),
    }
    BASE_PERIOD_FILE.parent.mkdir(parents=True, exist_ok=True)
    with open(BASE_PERIOD_FILE, "w", encoding="utf-8") as f:
        json.dump(base, f, indent=2)
    return base


def _load_fares_source(use_cloud: bool = True) -> List[Dict]:
    """
    Loads clean fares from Supabase (preferred in production/CI) or local SQLite.
    Never mixes noise test rows or stale fallback dates.
    """
    if use_cloud and USE_SUPABASE:
        rows = fetch_all_raw_fares(clean_only=True, use_cache=False)
        if rows:
            print(f"[Index] Loaded {len(rows)} clean fare rows from Supabase (paginated).")
            return rows

    setup_database()
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(
        """
        SELECT origin, destination, advance_days, base_fare, scraped_at, source, carrier
        FROM raw_fares
        WHERE is_outlier=0 AND source NOT IN ('test', 'connection_test')
        ORDER BY scraped_at ASC
        """
    )
    cols = [d[0] for d in cursor.description]
    rows = [dict(zip(cols, r)) for r in cursor.fetchall()]
    conn.close()
    print(f"[Index] Loaded {len(rows)} fare rows from local SQLite.")
    return rows


def _group_fares_by_date(rows: List[Dict]) -> Dict[str, List[Dict]]:
    """Groups rows by YYYY-MM-DD scrape date, preferring real scrapes over simulated on overlap."""
    by_date: Dict[str, List[Dict]] = {}
    for row in rows:
        dt = (row.get("scraped_at") or "")[:10]
        if len(dt) == 10:
            by_date.setdefault(dt, []).append(row)
    return by_date


def compute_route_rollups_for_date(
    target_date: str,
    date_rows: List[Dict],
) -> List[Dict]:
    """Builds route_daily_avg records across all routes and advance windows for a date."""
    grouped: Dict[tuple, List[float]] = {}
    for row in date_rows:
        adv = row.get("advance_days")
        base = row.get("base_fare")
        if adv is None or not base:
            continue
        key = (row["origin"], row["destination"], int(adv))
        grouped.setdefault(key, []).append(float(base))

    now_iso = datetime.now().isoformat()
    rollups = []
    for (orig, dest, adv), vals in grouped.items():
        rollups.append(
            {
                "route_date": target_date,
                "origin": orig,
                "destination": dest,
                "advance_days": adv,
                "avg_base_fare": round(sum(vals) / len(vals), 2),
                "min_fare": min(vals),
                "max_fare": max(vals),
                "sample_count": len(vals),
                "computed_at": now_iso,
            }
        )
    return rollups


def calculate_apix_from_rows(
    target_date: str,
    date_rows: List[Dict],
    base: Dict,
    advance_days: int = HEADLINE_WINDOW,
) -> Optional[Dict]:
    """Computes Laspeyres weighted APIx for a specific date from preloaded rows."""
    base_routes = base.get("routes", {})
    if not base_routes or not date_rows:
        return None

    # Prefer non-simulated fares if enough core routes exist on that date
    real_rows = [r for r in date_rows if (r.get("source") or "") != "simulated"]
    pool = real_rows if len({f"{r['origin']}-{r['destination']}" for r in real_rows}) >= 4 else date_rows

    grouped: Dict[str, List[float]] = {}
    for r in pool:
        if r.get("advance_days") != advance_days:
            continue
        if not r.get("base_fare"):
            continue
        key = f"{r['origin']}-{r['destination']}"
        grouped.setdefault(key, []).append(float(r["base_fare"]))

    # If a specific date only scraped T+1/T+15 etc., allow cross-window fallback only if >=4 routes lack T+7?
    # Keep T+7 mathematically pure for CPI accuracy; skip dates with 0 T+7 core coverage.
    routes_with_data = [
        route
        for route in ROUTES
        if f"{route['origin']}-{route['destination']}" in grouped
        and f"{route['origin']}-{route['destination']}" in base_routes
    ]

    if not routes_with_data:
        return None

    total_available_weight = sum(r["weight"] for r in routes_with_data)
    weighted_sum = 0.0
    total_weight_used = 0.0
    route_breakdown = []

    for route in routes_with_data:
        key = f"{route['origin']}-{route['destination']}"
        fares = sorted(grouped[key])
        # Use trimmed mean (drop extreme top 20% tail when n>=5) so rare high-fare outliers don't skew CPI
        if len(fares) >= 5:
            trim_end = max(3, int(len(fares) * 0.80))
            core_fares = fares[:trim_end]
        else:
            core_fares = fares
        today_fare = round(sum(core_fares) / len(core_fares), 2)
        base_fare = float(base_routes[key])
        normalized_weight = (route["weight"] / total_available_weight) * 100.0
        route_index = (today_fare / base_fare) * 100.0
        contribution = (normalized_weight / 100.0) * route_index

        weighted_sum += contribution
        total_weight_used += normalized_weight

        route_breakdown.append(
            {
                "route": key,
                "name": route["name"],
                "weight": round(normalized_weight, 2),
                "base_fare": base_fare,
                "today_fare": today_fare,
                "route_index": round(route_index, 2),
                "contribution": round(contribution, 4),
                "sample_count": len(fares),
                "change_pct": round(((today_fare - base_fare) / base_fare) * 100.0, 2),
            }
        )

    route_breakdown.sort(key=lambda x: x["contribution"], reverse=True)

    return {
        "index_date": target_date,
        "apix_value": round(weighted_sum, 2),
        "advance_window": advance_days,
        "routes_used": len(routes_with_data),
        "total_weight_used": round(total_weight_used, 2),
        "base_date": base.get("created_date", "2026-09-01"),
        "computed_at": datetime.now().isoformat(),
        "route_breakdown": route_breakdown,
    }


def calculate_apix(
    target_date: Optional[str] = None,
    advance_days: int = HEADLINE_WINDOW,
    use_cloud: bool = True,
) -> Optional[Dict]:
    """
    Computes APIx ONLY if genuine fare records exist for target_date.
    Does NOT stamp historical dates as today's date.
    """
    target = target_date or datetime.now().strftime("%Y-%m-%d")
    base = get_or_create_base_period()
    rows = _load_fares_source(use_cloud=use_cloud)
    by_date = _group_fares_by_date(rows)
    date_rows = by_date.get(target, [])
    if not date_rows:
        print(f"[Index] No valid fares found for {target}; skipping index fabrication.")
        return None
    return calculate_apix_from_rows(target, date_rows, base, advance_days=advance_days)


def save_index_to_db(result: Dict) -> None:
    """Saves computed index locally to SQLite."""
    conn = get_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            INSERT OR REPLACE INTO daily_index
            (index_date, apix_value, routes_used, base_period, computed_at, notes)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                result["index_date"],
                result["apix_value"],
                result["routes_used"],
                result.get("base_date", "2026-09-01"),
                result["computed_at"],
                json.dumps(result["route_breakdown"]),
            ),
        )
        conn.commit()
    finally:
        conn.close()


def run_index_pipeline(
    days: Optional[int] = None,
    backfill: bool = False,
    target_date: Optional[str] = None,
    use_cloud: bool = True,
    min_routes: int = 4,
) -> Optional[Dict]:
    """Computes APIx + route_daily_avg rollups and persists to SQLite & Supabase."""
    setup_database()
    base = get_or_create_base_period()
    rows = _load_fares_source(use_cloud=use_cloud)
    by_date = _group_fares_by_date(rows)

    if not by_date:
        print("[Index] No fare rows available to compute index.")
        return None

    if target_date:
        dates_to_compute = [target_date] if target_date in by_date else []
    elif backfill:
        dates_to_compute = sorted(by_date.keys())
    else:
        n_days = days or 3
        dates_to_compute = sorted(by_date.keys())[-n_days:]

    latest_result: Optional[Dict] = None
    all_rollups: List[Dict] = []

    for dt in dates_to_compute:
        date_rows = by_date[dt]
        rollups = compute_route_rollups_for_date(dt, date_rows)
        all_rollups.extend(rollups)

        res = calculate_apix_from_rows(dt, date_rows, base, advance_days=HEADLINE_WINDOW)
        if not res:
            continue
        if res["routes_used"] < min_routes and len(dates_to_compute) > 1:
            print(f"[Index] Skipping partial date {dt} (routes_used={res['routes_used']} < {min_routes})")
            continue

        save_index_to_db(res)
        if use_cloud and USE_SUPABASE:
            save_index_cloud(res)
        latest_result = res

    if all_rollups:
        save_route_daily_avg_local(all_rollups)
        if use_cloud and USE_SUPABASE:
            save_route_daily_avg_cloud(all_rollups)

    if latest_result:
        Path("data").mkdir(exist_ok=True)
        with open("data/latest_index.json", "w", encoding="utf-8") as f:
            summary = {k: v for k, v in latest_result.items() if k != "route_breakdown"}
            json.dump(summary, f, indent=2)
        with open("data/latest_index_full.json", "w", encoding="utf-8") as f:
            json.dump(latest_result, f, indent=2, ensure_ascii=False)

    return latest_result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Compute APIx from cloud/local fare data")
    parser.add_argument("--date", help="Specific YYYY-MM-DD date to compute")
    parser.add_argument("--days", type=int, default=3, help="Compute most recent N scraped dates")
    parser.add_argument("--backfill", action="store_true", help="Recompute all available dates")
    parser.add_argument("--sqlite-only", action="store_true", help="Read/write local SQLite only")
    parser.add_argument("--min-routes", type=int, default=4, help="Minimum routes required per date")
    args = parser.parse_args()

    res = run_index_pipeline(
        days=args.days,
        backfill=args.backfill,
        target_date=args.date,
        use_cloud=not args.sqlite_only,
        min_routes=args.min_routes,
    )
    if res:
        print(f"[Index] Latest APIx ({res['index_date']}): {res['apix_value']} across {res['routes_used']} routes.")
    else:
        print("[Index] No qualifying date data computed.")
