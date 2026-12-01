"""Background live scraper loop (disabled by default on API servers to prevent OOM)."""

from __future__ import annotations

import asyncio
import logging
import sys
from datetime import datetime, timedelta

sys.path.insert(0, ".")

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("live_scraper")

LIVE_ROUTES = [
    {"origin": "DEL", "destination": "BOM", "weight": 12.4},
    {"origin": "DEL", "destination": "BLR", "weight": 8.6},
    {"origin": "BOM", "destination": "BLR", "weight": 6.2},
    {"origin": "DEL", "destination": "CCU", "weight": 5.6},
]
LIVE_WINDOWS = [1, 7]
SEARCH_DELAY = 20


async def run_live_cycle() -> int:
    """Runs one live cycle using a shared browser session; never fabricates stale index rows."""
    try:
        import psutil

        mem = psutil.virtual_memory()
        if mem.available < 250 * 1024 * 1024:
            log.warning("[Live] Available memory < 250MB — skipping live browser scrape on API node.")
            return 0
    except ImportError:
        pass

    from backend.services.supabase_client import save_fares_cloud
    from pipelines.index_engine.calculate_index import run_index_pipeline
    from pipelines.scrapers.cleaner import clean_flight_offers
    from pipelines.scrapers.providers.google_flights import GoogleFlightsSession

    total_saved = 0
    try:
        async with GoogleFlightsSession(headless=True) as session:
            for route in LIVE_ROUTES:
                for window in LIVE_WINDOWS:
                    travel_date = (datetime.now() + timedelta(days=window)).strftime("%Y-%m-%d")
                    raw = await session.scrape(route["origin"], route["destination"], travel_date)
                    cleaned = clean_flight_offers(raw, route["origin"], route["destination"])
                    if cleaned:
                        total_saved += save_fares_cloud(cleaned, advance_days=window)
                    await asyncio.sleep(SEARCH_DELAY)
    except Exception as exc:
        log.error(f"[Live] Browser scrape failed (expected if Chromium absent on web dyno): {exc}")
        return 0

    if total_saved > 0:
        today_str = datetime.now().strftime("%Y-%m-%d")
        run_index_pipeline(target_date=today_str, use_cloud=True, min_routes=4)
    else:
        log.info("[Live] 0 fares scraped — skipping index recomputation to avoid stale date overwrite.")

    return total_saved


async def live_scraper_loop(interval_minutes: int = 30) -> None:
    """Periodic background loop when explicitly enabled on a worker-capable host."""
    log.info(f"[Live] Background worker initialized (interval={interval_minutes}m)")
    await asyncio.sleep(30)
    while True:
        try:
            await run_live_cycle()
        except Exception as exc:
            log.error(f"[Live] Cycle failed: {exc}")
        await asyncio.sleep(interval_minutes * 60)
