"""Endpoints for corridor heatmaps, route deep-dives, exact-date search, and on-demand live fetching."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from backend.services.analytics_service import (
    compute_route_heatmap,
    get_route_detail_analytics,
)
from backend.services.booking_link_service import build_flight_booking_links
from backend.services.flight_search_service import (
    search_exact_flights,
    trigger_live_route_fetch,
)
from backend.services.supabase_client import fetch_all_raw_fares

router = APIRouter(prefix="/api", tags=["Routes & Exact-Date Flight Search"])


class LiveFetchRequest(BaseModel):
    origin: str = Field(..., min_length=3, max_length=3)
    destination: str = Field(..., min_length=3, max_length=3)
    travel_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")


@router.get("/routes")
def get_routes_heatmap(include_extended: bool = Query(default=True)):
    """Returns core CPI corridors + extended pan-India corridors with averages & trends."""
    heatmap = compute_route_heatmap(include_extended=include_extended)
    return {
        "count": len(heatmap),
        "updated_at": datetime.now().isoformat(),
        "routes": heatmap,
    }


@router.get("/route/{origin}/{destination}")
def get_route_detail(origin: str, destination: str):
    """Returns full analytics, lead-time curve, carrier breakdown, and calendar for any Indian pair."""
    detail = get_route_detail_analytics(origin, destination)
    if not detail:
        raise HTTPException(
            status_code=404,
            detail=f"Airport pair {origin.upper()}-{destination.upper()} not recognized",
        )
    return detail


@router.get("/route/{origin}/{destination}/fares")
def get_route_fares(
    origin: str,
    destination: str,
    advance_days: int = Query(default=7, ge=0, le=90),
    limit: int = Query(default=50, ge=1, le=200),
):
    """Returns recent clean individual fare observations for a route & advance window."""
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
@router.get("/flights/search")
def search_flights(
    origin: str,
    destination: str,
    date: Optional[str] = None,
    limit: int = Query(default=60, ge=1, le=200),
):
    """
    Exact-date search across all 116+ Indian airports combining rich aircraft/flight_offers
    with verified OTA booking links and transparent exact vs benchmark date labeling.
    """
    orig, dest = origin.upper().strip(), destination.upper().strip()
    if orig == dest:
        raise HTTPException(status_code=400, detail="Origin and destination must differ")
    return search_exact_flights(orig, dest, travel_date=date, limit=limit)


@router.post("/flights/live-fetch")
async def post_live_fetch(payload: LiveFetchRequest):
    """
    On-demand singleflight Playwright/Amadeus scrape for ANY Indian airport corridor and exact date.
    Populates flight_offers + raw_fares with aircraft model, flight number, timings, and CO2.
    """
    orig, dest = payload.origin.upper().strip(), payload.destination.upper().strip()
    if orig == dest:
        raise HTTPException(status_code=400, detail="Origin and destination must differ")
    return await trigger_live_route_fetch(orig, dest, payload.travel_date)


@router.get("/booking-links")
def get_booking_links(
    origin: str,
    destination: str,
    date: Optional[str] = None,
    carrier: Optional[str] = None,
    flight_number: Optional[str] = None,
    fare: Optional[int] = None,
):
    """Generates verified OTA query URLs + official carrier portal handover text."""
    return build_flight_booking_links(
        origin=origin,
        destination=destination,
        travel_date=date,
        carrier=carrier,
        flight_number=flight_number,
        total_fare=fare,
    )
