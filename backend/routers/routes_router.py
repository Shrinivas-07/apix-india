"""Endpoints for corridor heatmaps, route deep-dives, fares, and smart flight search."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from backend.services.analytics_service import (
    compute_route_heatmap,
    get_route_detail_analytics,
)
from backend.services.supabase_client import fetch_all_raw_fares
from scraper.routes import AIRPORT_DIRECTORY, get_route_config

router = APIRouter(prefix="/api", tags=["Routes & Search"])


@router.get("/routes")
def get_routes_heatmap(include_extended: bool = Query(default=True)):
    """Returns all corridors (8 core CPI + 12 extended pan-India) with real averages."""
    heatmap = compute_route_heatmap(include_extended=include_extended)
    return {
        "count": len(heatmap),
        "updated_at": datetime.now().isoformat(),
        "routes": heatmap,
    }


@router.get("/airports")
def list_airports():
    """Returns Indian airport metadata including coordinates for geospatial mapping."""
    return {
        "count": len(AIRPORT_DIRECTORY),
        "airports": list(AIRPORT_DIRECTORY.values()),
    }


@router.get("/route/{origin}/{destination}")
def get_route_detail(origin: str, destination: str):
    """Returns full analytics, lead-time curve, carrier breakdown, and calendar for a route."""
    detail = get_route_detail_analytics(origin, destination)
    if not detail:
        raise HTTPException(
            status_code=404,
            detail=f"Route {origin.upper()}-{destination.upper()} is not in the tracked network",
        )
    return detail


@router.get("/route/{origin}/{destination}/fares")
def get_route_fares(
    origin: str,
    destination: str,
    advance_days: int = Query(default=7, ge=0, le=90),
    limit: int = Query(default=50, ge=1, le=200),
):
    """Returns recent clean individual fare observations for a route & window."""
    orig, dest = origin.upper(), destination.upper()
    rows = fetch_all_raw_fares(
        origin=orig,
        destination=dest,
        advance_days=advance_days,
        clean_only=True,
    )
    if not rows:
        rows = fetch_all_raw_fares(origin=orig, destination=dest, clean_only=True)
    rows.sort(key=lambda r: (r.get("scraped_at", ""), -r.get("base_fare", 0)), reverse=True)
    return {
        "origin": orig,
        "destination": dest,
        "advance_days": advance_days,
        "count": len(rows[:limit]),
        "fares": rows[:limit],
    }


@router.get("/search")
def search_fares(
    origin: str,
    destination: str,
    date: Optional[str] = None,
    limit: int = Query(default=60, ge=1, le=200),
):
    """
    Searches real Supabase fares for a corridor.
    Falls back transparently to the nearest advance purchase window if exact future date was not yet scraped.
    """
    orig, dest = origin.upper(), destination.upper()
    all_route_fares = fetch_all_raw_fares(origin=orig, destination=dest, clean_only=True)

    # Prefer non-simulated live records first, then historical
    live = [r for r in all_route_fares if (r.get("source") or "") != "simulated"]
    pool = live if len(live) >= 5 else all_route_fares

    match_type = "all_windows"
    matched = pool

    if date:
        exact = [r for r in pool if (r.get("travel_date") or "")[:10] == date[:10]]
        if exact:
            matched = exact
            match_type = "exact_date"
        else:
            try:
                target_dt = datetime.strptime(date[:10], "%Y-%m-%d").date()
                days_out = max(1, (target_dt - datetime.now().date()).days)
                # Snap to closest tracked advance window (1, 7, 15, 30, 45)
                nearest_win = min([1, 7, 15, 30, 45], key=lambda w: abs(w - days_out))
                win_rows = [r for r in pool if r.get("advance_days") == nearest_win]
                if win_rows:
                    matched = win_rows
                    match_type = f"nearest_window_T+{nearest_win}"
            except Exception:
                pass

    # Deduplicate by carrier+total_fare so results show crisp distinct flight options
    seen = set()
    deduped = []
    for r in sorted(matched, key=lambda x: (x.get("total_fare") or 99999)):
        key = (r.get("carrier"), r.get("total_fare"))
        if key in seen:
            continue
        seen.add(key)
        deduped.append(r)
        if len(deduped) >= limit:
            break

    route_cfg = get_route_config(orig, dest)
    return {
        "origin": orig,
        "destination": dest,
        "route_name": route_cfg["name"] if route_cfg else f"{orig} -> {dest}",
        "date": date,
        "match_type": match_type,
        "count": len(deduped),
        "fares": deduped,
    }
