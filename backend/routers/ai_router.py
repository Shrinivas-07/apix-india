"""Endpoints for AI Fare Oracle, Aviation Copilot, Market Brief, and Macro Simulator."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from backend.core.cache import shared_cache
from backend.core.config import settings
from backend.services.ai_engine import (
    generate_market_brief,
    predict_route_oracle,
    run_copilot,
    simulate_macro_shock,
)

router = APIRouter(prefix="/api/ai", tags=["Applied AI Intelligence"])


class CopilotRequest(BaseModel):
    query: str = Field(..., min_length=2, max_length=500)
    context_route: Optional[str] = None


class SimulationRequest(BaseModel):
    atf_change_pct: float = Field(default=0.0, ge=-50.0, le=100.0)
    demand_shock_pct: float = Field(default=0.0, ge=-50.0, le=100.0)
    capacity_cut_pct: float = Field(default=0.0, ge=0.0, le=60.0)


@router.get("/predict/{origin}/{destination}")
def get_route_prediction(
    origin: str,
    destination: str,
    travel_date: Optional[str] = Query(default=None),
):
    """Returns ML Buy-Now-vs-Wait verdict and 30-day p10/p50/p90 price fan chart."""
    oracle = predict_route_oracle(origin, destination, travel_date=travel_date)
    if not oracle:
        raise HTTPException(
            status_code=404,
            detail=f"No fare telemetry found for {origin.upper()}-{destination.upper()}",
        )
    return oracle


@router.get("/brief")
def get_daily_ai_brief():
    """Returns live AI executive briefing of Indian domestic aviation inflation."""
    return shared_cache.get_or_compute(
        "ai:brief",
        generate_market_brief,
        ttl=settings.cache_ttl_seconds,
    )


@router.post("/copilot")
def post_copilot_query(payload: CopilotRequest):
    """Natural-language tool-calling copilot strictly grounded in live Supabase analytics."""
    return run_copilot(payload.query, context_route=payload.context_route)


@router.post("/simulate")
def post_macro_simulation(payload: SimulationRequest):
    """Simulates ATF jet fuel, demand, and airline capacity shocks on APIx & CPI-Transport."""
    return simulate_macro_shock(
        atf_change_pct=payload.atf_change_pct,
        demand_shock_pct=payload.demand_shock_pct,
        capacity_cut_pct=payload.capacity_cut_pct,
    )
