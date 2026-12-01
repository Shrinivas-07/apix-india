"""Endpoints for calibrated Two-Stage ML Forecasting (10yr DGCA Macro + Quantile Fare Predictor)."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Query

from backend.services.ml_forecast_service import get_ml_model_metrics, predict_corridor_ml

router = APIRouter(prefix="/api/ml", tags=["ML Forecasting"])


@router.get("/metrics")
def ml_metrics():
    """Returns real out-of-sample cross-validation & backtest accuracy metrics for trained ML models."""
    return get_ml_model_metrics()


@router.get("/predict/{origin}/{destination}")
def ml_predict_route(
    origin: str,
    destination: str,
    travel_date: Optional[str] = Query(default=None),
):
    """Returns 10yr DGCA macro demand forecast + Quantile (P10/P50/P90) fare prediction & Buy/Wait advice."""
    return predict_corridor_ml(origin, destination, travel_date=travel_date)
