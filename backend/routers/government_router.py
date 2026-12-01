"""Endpoints for 10+ year (2015-2026) Government DGCA aviation datasets & ATF fuel series."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Query

from backend.services.dgca_analytics_service import (
    get_dgca_carrier_history,
    get_dgca_overview,
    get_dgca_route_history,
)

router = APIRouter(prefix="/api/dgca", tags=["Government DGCA & ATF Macro"])


@router.get("/overview")
def dgca_overview():
    """Returns 2015-2026 DGCA system passengers, PLF, carrier share, airports, and ATF trend."""
    return get_dgca_overview()


@router.get("/route/{origin}/{destination}")
def dgca_route_history(origin: str, destination: str):
    """Returns 2015-2026 monthly city-pair passenger trend and seasonal demand index."""
    return get_dgca_route_history(origin, destination)


@router.get("/carriers")
def dgca_carrier_history(airline: Optional[str] = Query(default=None)):
    """Returns airline-wise domestic passenger volume, load factor (PLF), and seat-km trends."""
    return get_dgca_carrier_history(airline=airline)
