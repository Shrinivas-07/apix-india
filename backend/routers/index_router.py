"""Endpoints for National FareSync index, history, anomalies, backtesting, and CSV export."""

from __future__ import annotations

import csv
import io
import json
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse

from backend.core.cache import shared_cache
from backend.core.config import settings
from backend.services.ai_engine import detect_anomalies
from backend.services.supabase_client import (
    fetch_daily_index_all,
    get_index_history_cloud,
    get_latest_index_cloud,
)
from pipelines.index_engine.backtest import run_backtest

router = APIRouter(prefix="/api", tags=["Index & Benchmarks"])


@router.get("/index/latest")
def get_latest_index():
    """Returns the latest valid FareSync Index reading with full route breakdown."""
    data = get_latest_index_cloud()
    if not data:
        raise HTTPException(
            status_code=404,
            detail="No index computed yet. Run: python index/calculate_index.py",
        )

    breakdown = []
    if data.get("notes"):
        try:
            breakdown = (
                json.loads(data["notes"])
                if isinstance(data["notes"], str)
                else data["notes"]
            )
        except Exception:
            breakdown = []

    return {
        "index_date": data["index_date"],
        "apix_value": float(data["apix_value"]),
        "routes_used": data.get("routes_used", 8),
        "computed_at": data.get("computed_at"),
        "base_period": data.get("base_period", "2026-09"),
        "route_breakdown": breakdown,
    }


@router.get("/index/history")
def get_index_history(days: int = Query(default=30, ge=1, le=365)):
    """Returns chronological FareSync Index values for the requested day horizon."""
    history = get_index_history_cloud(days=days) or []
    return {
        "days": days,
        "count": len(history),
        "history": history,
        "latest": history[-1] if history else None,
        "earliest": history[0] if history else None,
    }


@router.get("/anomalies")
def get_index_anomalies(days: int = Query(default=90, ge=7, le=365)):
    """Returns statistical Z-score surge & cooling events detected on FareSync Index."""
    anomalies = shared_cache.get_or_compute(
        f"ai:anomalies:{days}",
        lambda: detect_anomalies(days=days),
        ttl=settings.cache_ttl_seconds,
    )
    return {"count": len(anomalies), "anomalies": anomalies}


@router.get("/backtest")
def get_backtest_validation():
    """Runs or returns cached dynamic DGCA benchmark back-test results."""
    return shared_cache.get_or_compute(
        "index:backtest",
        run_backtest,
        ttl=settings.cache_ttl_seconds * 2,
    )


@router.get("/export/index.csv")
def export_index_csv(days: int = Query(default=90, ge=1, le=365)):
    """Exports historical FareSync Index time-series as downloadable CSV for NSO/RBI workflows."""
    rows = fetch_daily_index_all(days=days)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["index_date", "apix_value", "routes_used", "base_period", "computed_at"])
    for r in rows:
        writer.writerow([
            r.get("index_date"),
            r.get("apix_value"),
            r.get("routes_used"),
            r.get("base_period", "2026-09"),
            r.get("computed_at"),
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=faresync_india_index.csv"},
    )
