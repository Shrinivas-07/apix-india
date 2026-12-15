"""Airport-centric and tiered corridor orchestrator for Google Flights + optional Amadeus GDS."""

from __future__ import annotations

import argparse
import asyncio
import random
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path
from typing import Dict, List, Optional

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from pipelines.config import ADVANCE_WINDOWS, CPI_CORE_ROUTES, ensure_sqlite_v3_tables, get_sqlite_conn
from pipelines.scrapers.cleaner import clean_flight_offers
from pipelines.scrapers.providers.amadeus_api import fetch_amadeus_offers, is_amadeus_configured
from pipelines.scrapers.providers.google_flights import GoogleFlightsSession
from pipelines.scrapers.storage import (
    record_scrape_run_finish,
    record_scrape_run_start,
    save_flight_offers_cloud,
    save_flight_offers_local,
)


def select_routes_for_run(
    airport: Optional[str] = None,
    origin: Optional[str] = None,
    dest: Optional[str] = None,
    tier: str = "core",
    max_routes: int = 20,
) -> List[Dict[str, str]]:
    """Selects routes either around an airport hub, an explicit OD pair, or ranked DGCA corridors."""
    ensure_sqlite_v3_tables()

    if origin and dest:
        return [{"origin": origin.upper().strip(), "destination": dest.upper().strip()}]

    conn = get_sqlite_conn()
    try:
        if airport:
            ap = airport.upper().strip()
            rows = conn.execute(
                """
                SELECT origin, destination
                FROM routes
                WHERE origin = ? AND is_active = 1
                ORDER BY dgca_annual_pax DESC
                LIMIT ?
                """,
                (ap, max_routes),
            ).fetchall()
            if rows:
                return [{"origin": r["origin"], "destination": r["destination"]} for r in rows]
            # Fallback fan-out to top Tier-1 metro hubs if new airport has no DGCA history yet
            metros = [m for m in ("DEL", "BOM", "BLR", "HYD", "MAA", "CCU") if m != ap]
            return [{"origin": ap, "destination": m} for m in metros[:max_routes]]

        if tier == "core":
            return [{"origin": r["origin"], "destination": r["destination"]} for r in CPI_CORE_ROUTES]

        tier_cap = 1 if tier == "tier1" else 2 if tier == "regional" else 3
        rows = conn.execute(
            """
            SELECT origin, destination
            FROM routes
            WHERE is_active = 1 AND route_tier <= ?
            ORDER BY in_cpi_basket DESC, dgca_annual_pax DESC
            LIMIT ?
            """,
            (tier_cap, max_routes),
        ).fetchall()
        if rows:
            return [{"origin": r["origin"], "destination": r["destination"]} for r in rows]
    finally:
        conn.close()

    return [{"origin": r["origin"], "destination": r["destination"]} for r in CPI_CORE_ROUTES]


async def scrape_pair_date(
    origin: str,
    destination: str,
    travel_date: str,
    session: Optional[GoogleFlightsSession] = None,
    expand_top_n: int = 8,
    save_to_db: bool = True,
) -> List[Dict]:
    """Scrapes one exact (origin, destination, travel_date) using Amadeus if configured else Google Flights."""
    raw: List[Dict] = []
    if is_amadeus_configured():
        try:
            raw = await fetch_amadeus_offers(origin, destination, travel_date)
        except Exception as exc:
            print(f"[Amadeus] Fallback to Google Flights due to error: {exc}")

    if not raw:
        if session is not None:
            raw = await session.scrape(origin, destination, travel_date, expand_top_n=expand_top_n)
        else:
            async with GoogleFlightsSession(headless=True) as own_sess:
                raw = await own_sess.scrape(origin, destination, travel_date, expand_top_n=expand_top_n)

    cleaned = clean_flight_offers(raw, origin, destination)
    if not cleaned:
        return []

    try:
        td = datetime.strptime(travel_date[:10], "%Y-%m-%d").date()
        adv_days = max(0, (td - datetime.now().date()).days)
    except ValueError:
        adv_days = 7

    for item in cleaned:
        item["advance_days"] = adv_days

    if save_to_db:
        save_flight_offers_local(cleaned, advance_days=adv_days)
        try:
            save_flight_offers_cloud(cleaned, advance_days=adv_days, raise_on_error=False)
        except Exception as exc:
            print(f"[Cloud Sync] Warning for {origin}->{destination}: {exc}")

    return cleaned


async def run_batch(
    airport: Optional[str] = None,
    origin: Optional[str] = None,
    dest: Optional[str] = None,
    exact_date: Optional[str] = None,
    tier: str = "core",
    windows: Optional[List[int]] = None,
    max_routes: int = 12,
    concurrency: int = 2,
    expand_top_n: int = 8,
    dry_run: bool = False,
) -> Dict:
    routes = select_routes_for_run(airport=airport, origin=origin, dest=dest, tier=tier, max_routes=max_routes)
    dates = [exact_date[:10]] if exact_date else [
        (datetime.now() + timedelta(days=w)).strftime("%Y-%m-%d") for w in (windows or ADVANCE_WINDOWS)
    ]

    run_id = record_scrape_run_start(
        runner="github_actions" if "--ci" in sys.argv else "cli",
        airport_hub=airport.upper() if airport else None,
        trigger_mode="hub" if airport else ("exact_date" if exact_date else "batch"),
    )

    sem = asyncio.Semaphore(max(1, concurrency))
    total_saved = 0
    errors: List[str] = []
    started = time.time()

    async def _worker(sess: GoogleFlightsSession, o: str, d: str, dt: str) -> int:
        async with sem:
            try:
                offers = await scrape_pair_date(
                    o,
                    d,
                    dt,
                    session=sess,
                    expand_top_n=expand_top_n,
                    save_to_db=not dry_run,
                )
                await asyncio.sleep(random.uniform(2.0, 4.0))
                return len(offers)
            except Exception as exc:
                errors.append(f"{o}->{d} {dt}: {exc}")
                return 0

    async with GoogleFlightsSession(headless=True) as session:
        tasks = [
            _worker(session, r["origin"], r["destination"], dt)
            for r in routes
            for dt in dates
        ]
        counts = await asyncio.gather(*tasks)
        total_saved = sum(counts)

    status = "success" if total_saved > 0 and not errors else ("partial" if total_saved > 0 else "failed")
    record_scrape_run_finish(
        run_id=run_id,
        status=status,
        routes_attempted=len(routes) * len(dates),
        records_saved=total_saved,
        error_summary="; ".join(errors[:5]) if errors else None,
    )

    elapsed = round(time.time() - started, 1)
    summary = {
        "routes": len(routes),
        "dates": len(dates),
        "searches": len(routes) * len(dates),
        "offers_collected": total_saved,
        "elapsed_sec": elapsed,
        "status": status,
    }
    print(f"[HubRunner] Finished in {elapsed}s -> {summary}")
    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="FareSync All-India Airport Hub & Route Flight Scraper")
    parser.add_argument("--airport", help="Origin hub IATA code (e.g. DEL, BOM, BLR, GOX)")
    parser.add_argument("--origin", help="Explicit origin IATA code")
    parser.add_argument("--dest", help="Explicit destination IATA code")
    parser.add_argument("--date", help="Exact YYYY-MM-DD travel date")
    parser.add_argument("--tier", choices=["core", "tier1", "regional", "all"], default="core")
    parser.add_argument("--windows", default="1,7,15,30", help="Comma-separated advance days")
    parser.add_argument("--max-routes", type=int, default=12)
    parser.add_argument("--concurrency", type=int, default=2)
    parser.add_argument("--expand", type=int, default=8, help="Top cards to expand for aircraft & flight #")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    wins = [int(x.strip()) for x in args.windows.split(",") if x.strip()]
    asyncio.run(
        run_batch(
            airport=args.airport,
            origin=args.origin,
            dest=args.dest,
            exact_date=args.date,
            tier=args.tier,
            windows=wins,
            max_routes=args.max_routes,
            concurrency=args.concurrency,
            expand_top_n=args.expand,
            dry_run=args.dry_run,
        )
    )
