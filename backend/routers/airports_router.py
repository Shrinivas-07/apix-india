"""Endpoints for searching all 116+ Indian airports and inspecting airport-centric hub corridors."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from backend.services.airport_service import (
    get_airport_hub_details,
    get_all_airports,
    list_network_routes,
)

router = APIRouter(prefix="/api", tags=["All-India Airports & Hubs"])


@router.get("/airports")
def list_airports(
    q: Optional[str] = Query(default=None, description="Search IATA, city, airport name, or state"),
    tier: Optional[int] = Query(default=None, ge=1, le=3),
    scheduled_only: bool = Query(default=True),
    limit: int = Query(default=200, ge=1, le=300),
):
    """Returns searchable directory of all commercial Indian airports (~116 scheduled / 165 IATA)."""
    airports = get_all_airports(q=q, tier=tier, scheduled_only=scheduled_only, limit=limit)
    return {
        "count": len(airports),
        "scheduled_only": scheduled_only,
        "airports": airports,
    }


@router.get("/airports/{iata}/hub")
def get_airport_hub(iata: str):
    """Returns outbound DGCA corridors, latest live fares, aircraft fleet mix, and traffic history for an airport."""
    detail = get_airport_hub_details(iata)
    if not detail:
        raise HTTPException(status_code=404, detail=f"Airport {iata.upper()} not found in India directory")
    return detail


@router.get("/network/routes")
def get_pan_india_network(
    limit: int = Query(default=150, ge=10, le=500),
    include_extended: bool = Query(default=True),
):
    """Returns top active pan-India commercial air corridors discovered from DGCA data."""
    routes = list_network_routes(limit=limit, include_extended=include_extended)
    return {"count": len(routes), "routes": routes}
