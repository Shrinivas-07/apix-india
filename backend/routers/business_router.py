"""Endpoints for B2C Fare Drop Alerts and B2B/Institutional Developer API Keys."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from backend.services.saas_service import (
    TIER_QUOTAS,
    create_fare_alert,
    delete_fare_alert,
    generate_api_key,
    list_api_keys,
    list_fare_alerts,
)

router = APIRouter(prefix="/api", tags=["Business & SaaS"])


class CreateAlertRequest(BaseModel):
    origin: str = Field(..., min_length=3, max_length=3)
    destination: str = Field(..., min_length=3, max_length=3)
    target_fare: int = Field(..., ge=800, le=100000)
    contact: str = Field(..., min_length=3, max_length=120)
    channel: str = Field(default="email", pattern="^(email|whatsapp|webhook)$")
    ai_auto_buy: bool = True


class CreateApiKeyRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    organization: str = Field(default="Individual", max_length=100)
    tier: str = Field(default="free", pattern="^(free|pro|enterprise)$")


@router.get("/alerts")
def get_alerts(route: Optional[str] = Query(default=None)):
    """Lists active fare drop alerts."""
    alerts = list_fare_alerts(route=route)
    return {"count": len(alerts), "alerts": alerts}


@router.post("/alerts")
def post_alert(payload: CreateAlertRequest):
    """Creates a price-drop + AI Buy-Signal alert subscription."""
    if payload.origin.upper() == payload.destination.upper():
        raise HTTPException(status_code=400, detail="Origin and destination must differ")
    alert = create_fare_alert(
        origin=payload.origin,
        destination=payload.destination,
        target_fare=payload.target_fare,
        contact=payload.contact,
        channel=payload.channel,
        ai_auto_buy=payload.ai_auto_buy,
    )
    return {"status": "created", "alert": alert}


@router.delete("/alerts/{alert_id}")
def remove_alert(alert_id: str):
    """Cancels a fare drop alert."""
    ok = delete_fare_alert(alert_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Alert not found")
    return {"status": "deleted", "id": alert_id}


@router.get("/developer/tiers")
def get_developer_tiers():
    """Returns commercial API tiers & quotas for the SaaS Developer Portal."""
    return {"tiers": TIER_QUOTAS}


@router.get("/developer/keys")
def get_developer_keys():
    """Lists provisioned API keys (raw secret omitted)."""
    keys = list_api_keys()
    return {"count": len(keys), "keys": keys}


@router.post("/developer/keys")
def post_developer_key(payload: CreateApiKeyRequest):
    """Generates a new API key (raw key shown once on creation)."""
    created = generate_api_key(
        name=payload.name,
        org=payload.organization,
        tier=payload.tier,
    )
    return {"status": "created", "key": created}
