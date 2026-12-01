"""Exact-date flight search service + singleflight on-demand live fetch across all Indian airports."""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta
from typing import Dict, List, Optional

from backend.core.cache import shared_cache
from backend.services.airport_service import compute_distance, get_airport_by_iata
from backend.services.booking_link_service import build_flight_booking_links
from backend.services.supabase_client import fetch_all_raw_fares
from pipelines.config import CPI_CORE_ROUTES, ensure_sqlite_v3_tables, get_sqlite_conn
from pipelines.scrapers.airport_hub_runner import scrape_pair_date

# Singleflight lock registry preventing concurrent duplicate scrapes for the same (OD, date)
_INFLIGHT_LOCKS: Dict[str, asyncio.Lock] = {}


def _lock_for(key: str) -> asyncio.Lock:
    if key not in _INFLIGHT_LOCKS:
        _INFLIGHT_LOCKS[key] = asyncio.Lock()
    return _INFLIGHT_LOCKS[key]


def _enrich_offer_with_links(row: Dict) -> Dict:
    orig = (row.get("origin") or "").upper()
    dest = (row.get("destination") or "").upper()
    links = build_flight_booking_links(
        origin=orig,
        destination=dest,
        travel_date=row.get("travel_date"),
        carrier=row.get("carrier"),
        flight_number=row.get("flight_number"),
        dep_time=row.get("dep_time_local") or row.get("departure_time"),
        arr_time=row.get("arr_time_local") or row.get("arrival_time"),
        total_fare=row.get("total_fare"),
    )
    return {
        **row,
        "booking_links": links,
    }


def _query_local_exact_date(origin: str, destination: str, travel_date: str) -> List[Dict]:
    ensure_sqlite_v3_tables()
    conn = get_sqlite_conn()
    try:
        rows = conn.execute(
            """
            SELECT *
            FROM flight_offers
            WHERE origin = ? AND destination = ? AND substr(travel_date, 1, 10) = ? AND is_outlier = 0
            ORDER BY scraped_at DESC, total_fare ASC
            LIMIT 80
            """,
            (origin, destination, travel_date),
        ).fetchall()
        out = [dict(r) for r in rows]
        if out:
            return out

        raw = conn.execute(
            """
            SELECT id, carrier, origin, destination, travel_date, scraped_at, advance_days,
                   total_fare, base_fare, taxes, currency, fare_class AS cabin_class, source AS provider_source
            FROM raw_fares
            WHERE origin = ? AND destination = ? AND substr(travel_date, 1, 10) = ?
              AND is_outlier = 0 AND source NOT IN ('test', 'connection_test')
            ORDER BY scraped_at DESC, total_fare ASC
            LIMIT 80
            """,
            (origin, destination, travel_date),
        ).fetchall()
        return [dict(r) for r in raw]
    finally:
        conn.close()


def _query_local_nearest_window(origin: str, destination: str, target_date: str) -> List[Dict]:
    ensure_sqlite_v3_tables()
    try:
        td = datetime.strptime(target_date[:10], "%Y-%m-%d").date()
        days_out = max(1, (td - datetime.now().date()).days)
    except ValueError:
        days_out = 7
    nearest_win = min([1, 7, 15, 30, 45], key=lambda w: abs(w - days_out))

    conn = get_sqlite_conn()
    try:
        rows = conn.execute(
            """
            SELECT *
            FROM flight_offers
            WHERE origin = ? AND destination = ? AND is_outlier = 0
            ORDER BY ABS(COALESCE(advance_days, 7) - ?) ASC, scraped_at DESC, total_fare ASC
            LIMIT 60
            """,
            (origin, destination, nearest_win),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def search_exact_flights(
    origin: str,
    destination: str,
    travel_date: Optional[str] = None,
    limit: int = 50,
    max_cache_age_hours: int = 12,
) -> Dict:
    """
    Searches exact travel_date across local flight_offers + Supabase cloud offers.
    Transparently reports whether results match exact_date_live, exact_date_cached,
    or nearest_window_estimate (never mislabeling dates).
    """
    orig = origin.upper().strip()
    dest = destination.upper().strip()
    date_str = (travel_date or (datetime.now() + timedelta(days=7)).strftime("%Y-%m-%d"))[:10]

    orig_ap = get_airport_by_iata(orig)
    dest_ap = get_airport_by_iata(dest)
    dist_km = compute_distance(orig, dest)

    # 1. Exact date local offers (rich aircraft, flight #, timings, terminals)
    exact_rows = _query_local_exact_date(orig, dest, date_str)

    # 2. Check Supabase cloud raw_fares/flight_offers for exact travel_date match too
    try:
        cloud_rows = fetch_all_raw_fares(origin=orig, destination=dest, clean_only=True)
        cloud_exact = [
            {
                **r,
                "provider_source": r.get("source") or "supabase",
                "cabin_class": r.get("fare_class") or "Economy",
            }
            for r in cloud_rows
            if (r.get("travel_date") or "")[:10] == date_str
        ]
        if cloud_exact:
            # Merge keeping rich fields from local flight_offers first
            existing_sigs = {
                (x.get("carrier"), x.get("total_fare"), x.get("dep_time_local"))
                for x in exact_rows
            }
            for cr in cloud_exact:
                if (cr.get("carrier"), cr.get("total_fare"), None) not in existing_sigs:
                    exact_rows.append(cr)
    except Exception:
        pass

    match_type = "none"
    is_exact_date = False
    is_fresh_live = False
    latest_scrape_ts = None
    pool: List[Dict] = []

    if exact_rows:
        # Filter out stale duplicate timestamps from old scrapes: use latest scrape batch within 48h
        non_sim = [r for r in exact_rows if (r.get("provider_source") or r.get("source") or "") != "simulated"]
        pool = non_sim or exact_rows
        is_exact_date = True
        latest_scrape_ts = max((r.get("scraped_at") or "") for r in pool)
        try:
            dt_scrape = datetime.fromisoformat(latest_scrape_ts.replace("Z", "+00:00")).replace(tzinfo=None)
            age_hours = (datetime.now() - dt_scrape).total_seconds() / 3600.0
            is_fresh_live = age_hours <= max_cache_age_hours and bool(non_sim)
            match_type = "exact_date_live" if is_fresh_live else "exact_date_cached"
        except Exception:
            match_type = "exact_date_cached"
    else:
        # Try advance-window benchmark estimate transparently tagged as NOT exact date
        win_local = _query_local_nearest_window(orig, dest, date_str)
        if win_local:
            pool = win_local
            match_type = "window_estimate_local"
        else:
            try:
                cloud_all = fetch_all_raw_fares(origin=orig, destination=dest, clean_only=True)
                live_cloud = [r for r in cloud_all if (r.get("source") or "") != "simulated"]
                pool = live_cloud or cloud_all
                if pool:
                    td = datetime.strptime(date_str, "%Y-%m-%d").date()
                    days_out = max(1, (td - datetime.now().date()).days)
                    nearest_win = min([1, 7, 15, 30, 45], key=lambda w: abs(w - days_out))
                    win_filtered = [r for r in pool if r.get("advance_days") == nearest_win]
                    pool = win_filtered or pool
                    match_type = f"window_estimate_T+{nearest_win}"
            except Exception:
                pool = []

    # Deduplicate keeping richest metadata & lowest fare per flight/carrier
    deduped: List[Dict] = []
    seen = set()
    # Sort so richer flight_number/aircraft offers win tie-breaks, then lowest fare
    sorted_pool = sorted(
        pool,
        key=lambda x: (
            x.get("total_fare") or 99999,
            0 if x.get("flight_number") else 1,
            0 if x.get("aircraft_type") else 1,
        ),
    )
    for row in sorted_pool:
        key = (
            row.get("carrier"),
            row.get("flight_number") or "",
            row.get("total_fare"),
            row.get("dep_time_local") or "",
        )
        if key in seen:
            continue
        seen.add(key)
        deduped.append(_enrich_offer_with_links(row))
        if len(deduped) >= limit:
            break

    corridor_links = build_flight_booking_links(orig, dest, travel_date=date_str)
    route_name = (
        f"{orig_ap['city']} -> {dest_ap['city']}"
        if (orig_ap and dest_ap)
        else f"{orig} -> {dest}"
    )

    return {
        "origin": orig,
        "destination": dest,
        "origin_airport": orig_ap,
        "destination_airport": dest_ap,
        "route_name": route_name,
        "distance_km": dist_km,
        "travel_date": date_str,
        "date_accuracy": match_type,
        "is_exact_date": is_exact_date,
        "is_fresh_live": is_fresh_live,
        "can_live_fetch": True,
        "latest_scraped_at": latest_scrape_ts,
        "count": len(deduped),
        "flights": deduped,
        "fares": deduped,  # backward compatibility alias
        "corridor_booking_links": corridor_links,
    }


async def trigger_live_route_fetch(origin: str, destination: str, travel_date: str) -> Dict:
    """
    On-demand singleflight Playwright/Amadeus fetch for ANY Indian airport pair & exact date.
    Never overwrites/fabricates if live scrape fails; returns updated exact_date search result.
    """
    orig = origin.upper().strip()
    dest = destination.upper().strip()
    date_str = travel_date[:10]
    lock_key = f"{orig}-{dest}-{date_str}"

    async with _lock_for(lock_key):
        # Double-check freshness inside lock in case another caller just finished
        current = search_exact_flights(orig, dest, date_str, max_cache_age_hours=2)
        if current["is_exact_date"] and current["is_fresh_live"] and current["count"] >= 3:
            return {**current, "live_fetch_status": "cache_hit"}

        offers = await scrape_pair_date(orig, dest, date_str, expand_top_n=8, save_to_db=True)
        shared_cache.invalidate("raw_fares:")
        shared_cache.invalidate("analytics:")
        shared_cache.invalidate("stats:")

        updated = search_exact_flights(orig, dest, date_str, max_cache_age_hours=24)
        updated["live_fetch_status"] = "scraped_live" if offers else "empty_or_blocked"
        updated["newly_scraped_count"] = len(offers)
        return updated
