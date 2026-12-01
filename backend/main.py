"""FastAPI application entrypoint assembling routers, rate-limiter, and WebSocket stream."""

from __future__ import annotations

import asyncio
import json
import sys
from contextlib import asynccontextmanager
from datetime import datetime
from typing import List, Optional

sys.path.insert(0, ".")

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.core.config import settings
from backend.routers import (
    ai_router,
    airports_router,
    analytics_router,
    business_router,
    government_router,
    index_router,
    ml_router,
    routes_router,
)
from backend.services.analytics_service import compute_route_heatmap
from backend.services.saas_service import rate_limiter, resolve_api_key
from backend.services.supabase_client import fetch_all_raw_fares, get_latest_index_cloud

try:
    from backend.live_scraper import live_scraper_loop
except ImportError:
    async def live_scraper_loop(interval_minutes: int = 30):
        return None


class ConnectionManager:
    """Manages active WebSocket dashboard subscribers."""

    def __init__(self):
        self.active: List[WebSocket] = []

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.active.append(ws)

    def disconnect(self, ws: WebSocket) -> None:
        if ws in self.active:
            self.active.remove(ws)

    async def broadcast(self, data: dict) -> None:
        msg = json.dumps(data)
        dead = []
        for ws in list(self.active):
            try:
                await ws.send_text(msg)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)

    async def send_personal(self, ws: WebSocket, data: dict) -> None:
        try:
            await ws.send_text(json.dumps(data))
        except Exception:
            self.disconnect(ws)


ws_manager = ConnectionManager()


async def build_live_payload() -> dict:
    """Builds lightweight real-time WebSocket stream packet from cached/paginated Supabase data."""
    try:
        latest_index = get_latest_index_cloud()
        rows = fetch_all_raw_fares(clean_only=True)
        live_rows = [r for r in rows if (r.get("source") or "") != "simulated"]
        feed_pool = (live_rows or rows)[:10]

        heatmap = compute_route_heatmap(include_extended=False)
        route_summary = {r["route"]: r["avg_fare"] for r in heatmap}

        return {
            "type": "update",
            "timestamp": datetime.now().isoformat(),
            "apix": float(latest_index["apix_value"]) if latest_index else None,
            "index_date": latest_index["index_date"] if latest_index else None,
            "recent_fares": feed_pool,
            "route_avgs": route_summary,
            "client_count": len(ws_manager.active),
        }
    except Exception as exc:
        return {
            "type": "error",
            "message": str(exc),
            "timestamp": datetime.now().isoformat(),
        }


async def broadcast_loop(interval_seconds: int = 30) -> None:
    """Single clean WebSocket broadcast loop."""
    await asyncio.sleep(5)
    while True:
        if ws_manager.active:
            payload = await build_live_payload()
            await ws_manager.broadcast(payload)
        await asyncio.sleep(interval_seconds)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Starts optional scraper worker and single WebSocket broadcaster cleanly."""
    scraper_task: Optional[asyncio.Task] = None
    if settings.enable_live_scraper:
        print("[Startup] Live scraper ENABLED — starting background worker")
        scraper_task = asyncio.create_task(live_scraper_loop(interval_minutes=30))
    else:
        print("[Startup] Live scraper DISABLED on API node (GitHub Actions / external worker mode)")

    broadcast_task = asyncio.create_task(broadcast_loop(interval_seconds=30))
    yield

    if scraper_task:
        scraper_task.cancel()
    broadcast_task.cancel()


app = FastAPI(
    title=settings.app_name,
    description="Real-time Airfare Price Index, Predictive Fare Oracle, and Aviation Intelligence API.",
    version=settings.version,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def rate_limit_middleware(request: Request, call_next):
    """Sliding-window rate limiter supporting optional X-API-Key tier escalation."""
    if request.url.path == "/" or request.method == "OPTIONS":
        return await call_next(request)

    api_key = request.headers.get("X-API-Key") or request.query_params.get("api_key")
    key_meta = resolve_api_key(api_key) if api_key else None
    client_id = (
        f"key:{key_meta['id']}"
        if key_meta
        else f"ip:{request.client.host if request.client else 'unknown'}"
    )
    rpm_cap = key_meta["quota"]["rpm"] if key_meta else settings.rate_limit_per_min

    allowed, remaining, reset_in = rate_limiter.check(client_id, limit=rpm_cap)
    if not allowed:
        return JSONResponse(
            status_code=429,
            content={"detail": "Rate limit exceeded. Provision a higher-tier API key at /api."},
            headers={
                "X-RateLimit-Limit": str(rpm_cap),
                "X-RateLimit-Remaining": "0",
                "Retry-After": str(reset_in),
            },
        )

    response = await call_next(request)
    response.headers["X-RateLimit-Limit"] = str(rpm_cap)
    response.headers["X-RateLimit-Remaining"] = str(remaining)
    return response


@app.get("/", tags=["Health"])
def health_check():
    """Health check — confirms API runtime and database backend."""
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.version,
        "timestamp": datetime.now().isoformat(),
        "database": "supabase" if settings.use_supabase else "local",
    }


@app.websocket("/ws/live")
async def websocket_live(websocket: WebSocket):
    """WebSocket stream delivering live index & route price packets."""
    await ws_manager.connect(websocket)
    try:
        await ws_manager.send_personal(websocket, await build_live_payload())
        while True:
            try:
                data = await asyncio.wait_for(websocket.receive_text(), timeout=60.0)
                if data == "ping":
                    await ws_manager.send_personal(websocket, {"type": "pong"})
            except asyncio.TimeoutError:
                await ws_manager.send_personal(
                    websocket, {"type": "keepalive", "ts": datetime.now().isoformat()}
                )
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)


app.include_router(airports_router.router)
app.include_router(routes_router.router)
app.include_router(index_router.router)
app.include_router(analytics_router.router)
app.include_router(government_router.router)
app.include_router(ml_router.router)
app.include_router(ai_router.router)
app.include_router(business_router.router)
