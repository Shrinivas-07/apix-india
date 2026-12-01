"""Endpoints for market analytics, database stats, live scraper telemetry, and system health."""

from __future__ import annotations

from datetime import datetime
from fastapi import APIRouter, Query

from backend.core.config import settings
from backend.services.analytics_service import get_full_analytics_payload
from backend.services.supabase_client import (
    fetch_all_raw_fares,
    get_latest_index_cloud,
    get_stats_cloud,
)
from pipelines.routes_catalog import ALL_ROUTES, ROUTES

router = APIRouter(prefix="/api", tags=["Analytics & Telemetry"])


@router.get("/stats")
def get_stats():
    """Database statistics and core/extended route basket metadata."""
    stats = get_stats_cloud()
    return {
        "status": "ok",
        "stats": stats,
        "routes": [
            {"code": f"{r['origin']}-{r['destination']}", "name": r["name"], "weight": r["weight"]}
            for r in ROUTES
        ],
        "extended_routes": [
            {"code": f"{r['origin']}-{r['destination']}", "name": r["name"], "weight": r["weight"]}
            for r in ALL_ROUTES
        ],
    }


@router.get("/analytics/summary")
def get_analytics_summary():
    """Returns full advance-window summary computed across all paginated rows."""
    full = get_full_analytics_payload()
    return {
        "total_records": full["total_records"],
        "window_summary": full["window_summary"],
        "period_days": 30,
    }


@router.get("/analytics/full")
def get_analytics_full():
    """Returns complete genuine analytics: DOW, windows, correlations, seasonal, festivals."""
    return get_full_analytics_payload()


@router.get("/live/feed")
def get_live_feed(limit: int = Query(default=20, ge=1, le=100)):
    """Returns recent market observations with route-level change context."""
    rows = fetch_all_raw_fares(clean_only=True)
    live = [r for r in rows if (r.get("source") or "") != "simulated"]
    pool = live if live else rows
    return {"count": len(pool[:limit]), "feed": pool[:limit]}


@router.get("/live/status")
def get_live_status():
    """Returns genuine data freshness status based on real non-simulated scrapes."""
    stats = get_stats_cloud()
    last_scrape = stats.get("latest_live_scrape")
    last_route = stats.get("latest_live_route")
    minutes_ago = None

    if last_scrape:
        try:
            dt = datetime.fromisoformat(last_scrape.replace("Z", "+00:00"))
            minutes_ago = max(0, round((datetime.now(dt.tzinfo) - dt).total_seconds() / 60))
        except Exception:
            minutes_ago = None

    if minutes_ago is not None and minutes_ago <= 90:
        freshness = "fresh"
    elif minutes_ago is not None and minutes_ago <= 1500:
        freshness = "daily_sync"
    else:
        freshness = "stale"

    return {
        "live_scraper_enabled": settings.enable_live_scraper,
        "last_scrape": last_scrape,
        "last_route": last_route,
        "minutes_ago": minutes_ago,
        "status": freshness,
        "schedule": "Daily 11:30 PM IST (GitHub Actions)",
        "interval_minutes": 1440,
        "total_records": stats.get("total_fare_records", 0),
        "live_scraped_records": stats.get("live_scraped_records", 0),
    }


@router.get("/system/health")
def get_system_health():
    """Deep health & observability endpoint for the public Status & Trust page."""
    stats = get_stats_cloud()
    latest_idx = get_latest_index_cloud()
    live_info = get_live_status()

    return {
        "status": "operational" if settings.use_supabase else "degraded",
        "version": settings.version,
        "database": "supabase" if settings.use_supabase else "sqlite",
        "key_mode": "service_role" if settings.supabase_service_key else "anon",
        "llm_enhanced": bool(settings.gemini_api_key or settings.openai_api_key),
        "latest_index": {
            "date": latest_idx.get("index_date") if latest_idx else None,
            "apix_value": float(latest_idx["apix_value"]) if latest_idx else None,
            "routes_used": latest_idx.get("routes_used") if latest_idx else 0,
        },
        "pipeline": live_info,
        "stats": stats,
        "checked_at": datetime.now().isoformat(),
    }
