"""Laspeyres Airfare Price Index (APIx) calculation engine."""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from backend.services.supabase_client import (
    USE_SUPABASE,
    fetch_all_raw_fares,
    save_index_cloud,
    save_route_daily_avg_cloud,
)
from pipelines.config import CPI_CORE_ROUTES, ensure_sqlite_v3_tables, get_sqlite_conn

HEADLINE_WINDOW = 7
BASE_PERIOD_FILE = Path("data/base_period.json")
DEFAULT_BASE_FARES = {f"{r['origin']}-{r['destination']}": r["base_fare"] for r in CPI_CORE_ROUTES}


def get_or_create_base_period() -> Dict:
    if BASE_PERIOD_FILE.exists():
        try:
            base = json.loads(BASE_PERIOD_FILE.read_text(encoding="utf-8"))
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
    BASE_PERIOD_FILE.write_text(json.dumps(base, indent=2), encoding="utf-8")
    return base


def _load_fares_source(use_cloud: bool = True) -> List[Dict]:
    if use_cloud and USE_SUPABASE:
        rows = fetch_all_raw_fares(clean_only=True, use_cache=False)
        if rows:
            print(f"[Index] Loaded {len(rows)} clean rows from Supabase.")
            return rows

    ensure_sqlite_v3_tables()
    conn = get_sqlite_conn()
    try:
        rows = conn.execute(
            """
            SELECT origin, destination, advance_days, base_fare, scraped_at, source, carrier
            FROM raw_fares
            WHERE is_outlier = 0 AND source NOT IN ('test', 'connection_test')
            ORDER BY scraped_at ASC
            """
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def _group_fares_by_date(rows: List[Dict]) -> Dict[str, List[Dict]]:
    by_date: Dict[str, List[Dict]] = {}
    for row in rows:
        dt = (row.get("scraped_at") or "")[:10]
        if len(dt) == 10:
            by_date.setdefault(dt, []).append(row)
    return by_date


def compute_route_rollups_for_date(target_date: str, date_rows: List[Dict]) -> List[Dict]:
    grouped: Dict[tuple, List[float]] = {}
    for row in date_rows:
        adv = row.get("advance_days")
        base = row.get("base_fare")
        if adv is None or not base:
            continue
        grouped.setdefault((row["origin"], row["destination"], int(adv)), []).append(float(base))

    now_iso = datetime.now().isoformat()
    return [
        {
            "route_date": target_date,
            "origin": o,
            "destination": d,
            "advance_days": adv,
            "avg_base_fare": round(sum(vals) / len(vals), 2),
            "min_fare": min(vals),
            "max_fare": max(vals),
            "sample_count": len(vals),
            "computed_at": now_iso,
        }
        for (o, d, adv), vals in grouped.items()
    ]


def calculate_apix_from_rows(
    target_date: str,
    date_rows: List[Dict],
    base: Dict,
    advance_days: int = HEADLINE_WINDOW,
) -> Optional[Dict]:
    base_routes = base.get("routes", {})
    if not base_routes or not date_rows:
        return None

    real_rows = [r for r in date_rows if (r.get("source") or "") != "simulated"]
    pool = real_rows if len({f"{r['origin']}-{r['destination']}" for r in real_rows}) >= 4 else date_rows

    grouped: Dict[str, List[float]] = {}
    for r in pool:
        if r.get("advance_days") == advance_days and r.get("base_fare"):
            grouped.setdefault(f"{r['origin']}-{r['destination']}", []).append(float(r["base_fare"]))

    routes_with_data = [
        r for r in CPI_CORE_ROUTES
        if f"{r['origin']}-{r['destination']}" in grouped
        and f"{r['origin']}-{r['destination']}" in base_routes
    ]
    if not routes_with_data:
        return None

    total_w = sum(r["weight"] for r in routes_with_data)
    weighted_sum = 0.0
    breakdown = []

    for r in routes_with_data:
        key = f"{r['origin']}-{r['destination']}"
        fares = sorted(grouped[key])
        core_fares = fares[: max(3, int(len(fares) * 0.8))] if len(fares) >= 5 else fares
        today_fare = round(sum(core_fares) / len(core_fares), 2)
        base_fare = float(base_routes[key])
        norm_w = (r["weight"] / total_w) * 100.0
        route_idx = (today_fare / base_fare) * 100.0
        contrib = (norm_w / 100.0) * route_idx
        weighted_sum += contrib
        breakdown.append(
            {
                "route": key,
                "name": r["name"],
                "weight": round(norm_w, 2),
                "base_fare": base_fare,
                "today_fare": today_fare,
                "route_index": round(route_idx, 2),
                "contribution": round(contrib, 4),
                "sample_count": len(fares),
                "change_pct": round(((today_fare - base_fare) / base_fare) * 100.0, 2),
            }
        )

    breakdown.sort(key=lambda x: x["contribution"], reverse=True)
    return {
        "index_date": target_date,
        "apix_value": round(weighted_sum, 2),
        "advance_window": advance_days,
        "routes_used": len(routes_with_data),
        "total_weight_used": 100.0,
        "base_date": base.get("created_date", "2026-09-01"),
        "computed_at": datetime.now().isoformat(),
        "route_breakdown": breakdown,
    }


def _save_index_local(result: Dict) -> None:
    ensure_sqlite_v3_tables()
    conn = get_sqlite_conn()
    conn.execute(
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
    conn.close()


def _save_rollups_local(rows: List[Dict]) -> None:
    if not rows:
        return
    ensure_sqlite_v3_tables()
    conn = get_sqlite_conn()
    conn.executemany(
        """
        INSERT OR REPLACE INTO route_daily_avg
        (route_date, origin, destination, advance_days,
         avg_base_fare, min_fare, max_fare, sample_count, computed_at)
        VALUES (:route_date, :origin, :destination, :advance_days,
                :avg_base_fare, :min_fare, :max_fare, :sample_count, :computed_at)
        """,
        rows,
    )
    conn.commit()
    conn.close()


def run_index_pipeline(
    days: Optional[int] = None,
    backfill: bool = False,
    target_date: Optional[str] = None,
    use_cloud: bool = True,
    min_routes: int = 4,
) -> Optional[Dict]:
    base = get_or_create_base_period()
    rows = _load_fares_source(use_cloud=use_cloud)
    by_date = _group_fares_by_date(rows)
    if not by_date:
        return None

    if target_date:
        dates_to_compute = [target_date] if target_date in by_date else []
    elif backfill:
        dates_to_compute = sorted(by_date.keys())
    else:
        dates_to_compute = sorted(by_date.keys())[-(days or 3) :]

    latest_result: Optional[Dict] = None
    all_rollups: List[Dict] = []

    for dt in dates_to_compute:
        date_rows = by_date[dt]
        all_rollups.extend(compute_route_rollups_for_date(dt, date_rows))
        res = calculate_apix_from_rows(dt, date_rows, base, advance_days=HEADLINE_WINDOW)
        if not res:
            continue
        if res["routes_used"] < min_routes and len(dates_to_compute) > 1:
            continue
        _save_index_local(res)
        if use_cloud and USE_SUPABASE:
            save_index_cloud(res)
        latest_result = res

    if all_rollups:
        _save_rollups_local(all_rollups)
        if use_cloud and USE_SUPABASE:
            save_route_daily_avg_cloud(all_rollups)

    if latest_result:
        Path("data").mkdir(exist_ok=True)
        summary = {k: v for k, v in latest_result.items() if k != "route_breakdown"}
        Path("data/latest_index.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
        Path("data/latest_index_full.json").write_text(json.dumps(latest_result, indent=2, ensure_ascii=False), encoding="utf-8")

    return latest_result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Compute APIx National Index")
    parser.add_argument("--days", type=int, default=3)
    parser.add_argument("--backfill", action="store_true")
    parser.add_argument("--sqlite-only", action="store_true")
    args = parser.parse_args()
    out = run_index_pipeline(days=args.days, backfill=args.backfill, use_cloud=not args.sqlite_only)
    print(f"[Index] Result: {out['index_date']} APIx={out['apix_value']}" if out else "[Index] No data.")
