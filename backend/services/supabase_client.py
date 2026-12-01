"""Paginated Supabase client eliminating PostgREST's 1,000-row silent truncation."""

from __future__ import annotations

import json
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from backend.core.cache import shared_cache
from backend.core.config import settings
from pipelines.routes_catalog import ALL_ROUTES, ROUTES, get_route_bounds

SUPABASE_URL = settings.supabase_url
SUPABASE_KEY = settings.active_supabase_key
USE_SUPABASE = settings.use_supabase

NOISE_SOURCES = {"test", "connection_test"}


def get_client():
    """Returns configured Supabase client."""
    if not settings.use_supabase:
        raise ValueError(
            "Supabase not configured. Check SUPABASE_URL and SUPABASE_KEY in .env"
        )
    from supabase import Client, create_client

    client: Client = create_client(settings.supabase_url, settings.active_supabase_key)
    return client


def fetch_all_rows(
    table: str,
    select: str = "*",
    filters: Optional[Dict[str, str]] = None,
    order: Optional[str] = None,
    page_size: int = 900,
    max_rows: int = 50000,
) -> List[Dict[str, Any]]:
    """
    Transparently paginates Supabase PostgREST queries via .range() so responses
    never silently stop at Supabase's 1,000-row default max-rows limit.
    Note: postgrest-py 0.11 treats range(start, end) with end exclusive (returns end-start rows).
    """
    client = get_client()
    all_rows: List[Dict[str, Any]] = []
    offset = 0
    step = min(page_size, 900)

    while offset < max_rows:
        end = min(offset + step, max_rows)
        query = client.table(table).select(select)

        if filters:
            for col, expr in filters.items():
                op, val = expr.split(".", 1)
                if op == "eq" and val in {"true", "false"}:
                    query = query.eq(col, val == "true")
                elif op == "neq" and val in {"true", "false"}:
                    query = query.neq(col, val == "true")
                else:
                    query = getattr(query, op)(col, val)

        if order:
            col, direction = order.split(".", 1)
            query = query.order(col, desc=(direction == "desc"))
            if col != "id":
                query = query.order("id", desc=(direction == "desc"))

        res = query.range(offset, end).execute()
        batch = res.data or []
        all_rows.extend(batch)

        if len(batch) < step:
            break
        offset += len(batch)

    return all_rows


def supabase_get(table: str, params: Dict[str, str]) -> List[Dict[str, Any]]:
    """
    Backward-compatible helper matching legacy param dict format, now using
    pagination when requested limit exceeds 900 rows.
    """
    select = params.get("select", "*")
    order = params.get("order")
    requested_limit = int(params.get("limit", "900"))
    filters = {
        k: v
        for k, v in params.items()
        if k not in {"select", "order", "limit"}
    }
    rows = fetch_all_rows(
        table,
        select=select,
        filters=filters,
        order=order,
        page_size=min(requested_limit, 900),
        max_rows=requested_limit,
    )
    return rows[:requested_limit]


def _is_valid_market_fare(row: Dict[str, Any]) -> bool:
    """Filters out test probes and legacy Sep-2026 Explore-page 'Multiple' artifacts."""
    src = (row.get("source") or "").lower()
    if src in NOISE_SOURCES:
        return False
    # Exclude legacy Explore-page redirect scrapes that captured identical international prices
    if row.get("carrier") == "Multiple":
        return False
    origin = row.get("origin")
    dest = row.get("destination")
    base = row.get("base_fare")
    if not origin or not dest or not base:
        return False
    bounds = get_route_bounds(origin, dest)
    if base < bounds["min"] or base > bounds["max"]:
        return False
    return True


def fetch_all_raw_fares(
    days: Optional[int] = None,
    origin: Optional[str] = None,
    destination: Optional[str] = None,
    advance_days: Optional[int] = None,
    clean_only: bool = True,
    use_cache: bool = True,
) -> List[Dict[str, Any]]:
    """
    Fetches full paginated fare records from Supabase raw_fares.
    Uses TTL cache for unfiltered/recent analytical scans.
    """
    cache_key = f"raw_fares:{days}:{origin}:{destination}:{advance_days}:{clean_only}"

    def _load() -> List[Dict[str, Any]]:
        filters: Dict[str, str] = {"is_outlier": "eq.false"}
        if origin:
            filters["origin"] = f"eq.{origin.upper()}"
        if destination:
            filters["destination"] = f"eq.{destination.upper()}"
        if advance_days is not None:
            filters["advance_days"] = f"eq.{advance_days}"
        if days is not None:
            cutoff = (datetime.now() - timedelta(days=days)).isoformat()
            filters["scraped_at"] = f"gte.{cutoff}"

        rows = fetch_all_rows(
            "raw_fares",
            select="id,carrier,origin,destination,travel_date,scraped_at,advance_days,total_fare,base_fare,taxes,currency,fare_class,source,is_outlier",
            filters=filters,
            order="scraped_at.desc",
            page_size=1000,
            max_rows=50000,
        )
        if clean_only:
            return [r for r in rows if _is_valid_market_fare(r)]
        return rows

    if use_cache:
        return shared_cache.get_or_compute(cache_key, _load, ttl=settings.cache_ttl_seconds)
    return _load()


def save_fares_cloud(
    fares: List[Dict[str, Any]],
    advance_days: Optional[int] = None,
    raise_on_error: bool = False,
) -> int:
    """
    Persists fare records to Supabase raw_fares table.
    Strictly filters payload keys to match Supabase schema columns.
    """
    if not fares:
        return 0

    client = get_client()
    saved = 0
    records = []

    for fare in fares:
        adv = advance_days if advance_days is not None else fare.get("advance_days")
        record = {
            "carrier": fare.get("carrier", "Unknown"),
            "origin": fare.get("origin"),
            "destination": fare.get("destination"),
            "travel_date": fare.get("travel_date"),
            "scraped_at": fare.get("scraped_at", datetime.now().isoformat()),
            "advance_days": adv,
            "total_fare": fare.get("total_fare"),
            "base_fare": fare.get("base_fare"),
            "taxes": fare.get("taxes"),
            "currency": fare.get("currency", "INR"),
            "fare_class": fare.get("fare_class", "Economy"),
            "source": fare.get("source"),
            "is_outlier": bool(fare.get("is_outlier", False)),
        }
        if record["origin"] and record["destination"] and record["total_fare"]:
            records.append(record)

    batch_size = 100
    for i in range(0, len(records), batch_size):
        batch = records[i : i + batch_size]
        try:
            client.table("raw_fares").insert(batch).execute()
            saved += len(batch)
        except Exception as exc:
            print(f"[SupaDB] Batch insert error: {exc}")
            if raise_on_error:
                raise

    shared_cache.invalidate("raw_fares:")
    shared_cache.invalidate("analytics:")
    shared_cache.invalidate("stats:")
    print(f"[SupaDB] Saved {saved}/{len(fares)} fares to Supabase")
    return saved


def get_fares_cloud(
    origin: Optional[str] = None,
    destination: Optional[str] = None,
    advance_days: Optional[int] = None,
    limit: int = 500,
) -> List[Dict[str, Any]]:
    """Reads recent cleaned fares from Supabase with optional filters."""
    rows = fetch_all_raw_fares(
        origin=origin,
        destination=destination,
        advance_days=advance_days,
        clean_only=True,
    )
    return rows[:limit]


def save_index_cloud(index_result: Dict[str, Any], raise_on_error: bool = False) -> bool:
    """Upserts computed APIx record into daily_index table keyed by index_date."""
    client = get_client()
    record = {
        "index_date": index_result["index_date"],
        "apix_value": index_result["apix_value"],
        "routes_used": index_result["routes_used"],
        "base_period": index_result.get("base_date") or index_result.get("base_period", "2026-09"),
        "computed_at": index_result["computed_at"],
        "notes": index_result.get("route_breakdown", []),
    }

    try:
        client.table("daily_index").upsert(record, on_conflict="index_date").execute()
        shared_cache.invalidate("index:")
        print(f"[SupaDB] APIx {index_result['apix_value']} saved for {index_result['index_date']}")
        return True
    except Exception as exc:
        print(f"[SupaDB] Error saving index: {exc}")
        if raise_on_error:
            raise
        return False


def save_route_daily_avg_cloud(rows: List[Dict[str, Any]]) -> int:
    """Upserts pre-aggregated daily route averages to Supabase route_daily_avg."""
    if not rows:
        return 0
    client = get_client()
    saved = 0
    batch_size = 100
    for i in range(0, len(rows), batch_size):
        batch = rows[i : i + batch_size]
        try:
            client.table("route_daily_avg").upsert(
                batch, on_conflict="route_date,origin,destination,advance_days"
            ).execute()
            saved += len(batch)
        except Exception as exc:
            print(f"[SupaDB] route_daily_avg upsert warning: {exc}")
            break
    return saved


def fetch_daily_index_all(days: int = 365) -> List[Dict[str, Any]]:
    """Returns chronological daily_index records from Supabase."""
    def _load() -> List[Dict[str, Any]]:
        rows = fetch_all_rows(
            "daily_index",
            select="index_date,apix_value,routes_used,base_period,computed_at,notes",
            order="index_date.asc",
            page_size=1000,
            max_rows=2000,
        )
        if not rows:
            return []
        # Filter out broken single-route stale fallback artifacts if healthier records exist
        valid_rows = [
            r for r in rows
            if (r.get("routes_used") or 0) >= 4
        ]
        selected = valid_rows if valid_rows else rows
        return selected[-days:]

    return shared_cache.get_or_compute(
        f"index:history:{days}", _load, ttl=settings.cache_ttl_seconds
    )


def get_index_history_cloud(days: int = 30) -> List[Dict[str, Any]]:
    """Returns last N valid index days from Supabase."""
    rows = fetch_daily_index_all(days=days)
    return [
        {
            "index_date": r["index_date"],
            "apix_value": float(r["apix_value"]),
            "routes_used": r.get("routes_used"),
            "computed_at": r.get("computed_at"),
        }
        for r in rows
    ]


def get_latest_index_cloud() -> Optional[Dict[str, Any]]:
    """Returns the latest valid multi-route daily_index record."""
    rows = fetch_daily_index_all(days=365)
    return rows[-1] if rows else None


def get_route_averages_cloud(days: int = 7) -> List[Dict[str, Any]]:
    """Paginated fetch of recent clean fares for route averaging."""
    return fetch_all_raw_fares(days=days, clean_only=True)


def get_stats_cloud() -> Dict[str, Any]:
    """Comprehensive database and freshness summary excluding test probe rows."""
    def _load() -> Dict[str, Any]:
        client = get_client()
        total_res = (
            client.table("raw_fares")
            .select("id", count="exact")
            .neq("source", "test")
            .neq("source", "connection_test")
            .limit(1)
            .execute()
        )
        live_res = (
            client.table("raw_fares")
            .select("id", count="exact")
            .neq("source", "simulated")
            .neq("source", "test")
            .neq("source", "connection_test")
            .limit(1)
            .execute()
        )
        latest_live = (
            client.table("raw_fares")
            .select("scraped_at,origin,destination,source")
            .neq("source", "simulated")
            .neq("source", "test")
            .neq("source", "connection_test")
            .order("scraped_at", desc=True)
            .limit(1)
            .execute()
        )
        latest_idx = get_latest_index_cloud()

        all_clean = fetch_all_raw_fares(clean_only=True)
        unique_pairs = {f"{r['origin']}-{r['destination']}" for r in all_clean}
        latest_row = (latest_live.data or [None])[0]

        return {
            "total_fare_records": total_res.count or len(all_clean),
            "clean_market_records": len(all_clean),
            "live_scraped_records": live_res.count or 0,
            "unique_routes": len(unique_pairs) or len(ROUTES),
            "tracked_basket_routes": len(ROUTES),
            "extended_network_routes": len(ALL_ROUTES),
            "latest_apix": float(latest_idx["apix_value"]) if latest_idx else None,
            "latest_index_date": latest_idx["index_date"] if latest_idx else None,
            "latest_live_scrape": latest_row["scraped_at"] if latest_row else None,
            "latest_live_route": (
                f"{latest_row['origin']}-{latest_row['destination']}" if latest_row else None
            ),
        }

    return shared_cache.get_or_compute("stats:cloud", _load, ttl=120)
