"""Master scraper CLI orchestrator: scrapes routes x windows -> cleans -> persists to SQLite & Supabase."""

from __future__ import annotations

import argparse
import asyncio
import os
import random
import sys
import time
from datetime import datetime, timedelta
from typing import Dict, List, Optional, Tuple

sys.path.insert(0, ".")

from dotenv import load_dotenv

load_dotenv()

from backend.services.supabase_client import USE_SUPABASE, save_fares_cloud
from scraper.cleaner import clean_fares
from scraper.database import get_stats, save_fares, setup_database
from scraper.routes import ADVANCE_WINDOWS, ALL_ROUTES, ROUTES
from scraper.sites.google_flights import GoogleFlightsSession

DELAY_MIN_SEC = 3.0
DELAY_MAX_SEC = 6.0


async def scrape_one_window(
    session: GoogleFlightsSession,
    sem: asyncio.Semaphore,
    origin: str,
    destination: str,
    advance_days: int,
    dry_run: bool = False,
    is_ci: bool = False,
) -> Tuple[int, int, str]:
    """
    Scrapes one corridor for one advance booking horizon.
    Returns (local_saved, cloud_saved, status_label).
    """
    travel_date = (datetime.now() + timedelta(days=advance_days)).strftime("%Y-%m-%d")

    async with sem:
        try:
            raw_fares = await session.scrape(origin, destination, travel_date)
            cleaned = clean_fares(raw_fares, origin, destination)

            if dry_run:
                return len(cleaned), 0, "dry_run" if cleaned else "empty"

            local_saved = save_fares(cleaned, advance_days=advance_days)
            cloud_saved = 0
            if USE_SUPABASE and cleaned:
                try:
                    cloud_saved = save_fares_cloud(
                        cleaned,
                        advance_days=advance_days,
                        raise_on_error=is_ci,
                    )
                except Exception as exc:
                    print(f"  [Supabase] Cloud save failed for {origin}->{destination} T+{advance_days}: {exc}")

            await asyncio.sleep(random.uniform(DELAY_MIN_SEC, DELAY_MAX_SEC))
            status = "ok" if (cloud_saved > 0 or local_saved > 0) else "empty"
            return local_saved, cloud_saved, status
        except Exception as exc:
            print(f"  [ERROR] {origin}->{destination} T+{advance_days}: {exc}")
            return 0, 0, "error"


async def run_all(
    target_origin: Optional[str] = None,
    target_dest: Optional[str] = None,
    tier: str = "core",
    windows: Optional[List[int]] = None,
    concurrency: int = 2,
    dry_run: bool = False,
    fail_on_empty: bool = False,
) -> int:
    """Runs the scraping job across selected routes and advance purchase windows."""
    setup_database()
    is_ci = os.environ.get("CI", "false").lower() == "true"
    windows_to_run = windows or ADVANCE_WINDOWS

    base_routes = ALL_ROUTES if tier == "all" else ROUTES
    routes_to_run = base_routes

    if target_origin and target_dest:
        o, d = target_origin.upper(), target_dest.upper()
        routes_to_run = [
            r for r in ALL_ROUTES if r["origin"] == o and r["destination"] == d
        ]
        if not routes_to_run:
            routes_to_run = [{"origin": o, "destination": d, "weight": 0.0, "name": f"{o} -> {d}"}]

    start_time = time.time()
    total_local = 0
    total_cloud = 0
    failed: List[str] = []

    print("\n" + "=" * 60)
    print(f"  APIx SCRAPER v2.0 — {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print(f"  Tier        : {tier} ({len(routes_to_run)} routes)")
    print(f"  Windows     : {windows_to_run}")
    print(f"  Concurrency : {concurrency}")
    print(f"  Supabase    : {'ENABLED' if USE_SUPABASE else 'DISABLED'}")
    print(f"  Dry run     : {dry_run}")
    print("=" * 60)

    sem = asyncio.Semaphore(max(1, concurrency))
    headless = True

    async with GoogleFlightsSession(headless=headless) as session:
        tasks = []
        labels = []
        for route in routes_to_run:
            for adv in windows_to_run:
                labels.append(f"{route['origin']}->{route['destination']} T+{adv}")
                tasks.append(
                    scrape_one_window(
                        session,
                        sem,
                        route["origin"],
                        route["destination"],
                        adv,
                        dry_run=dry_run,
                        is_ci=is_ci,
                    )
                )

        results = await asyncio.gather(*tasks)

    for label, (loc, cld, status) in zip(labels, results):
        total_local += loc
        total_cloud += cld
        if status in {"empty", "error"}:
            failed.append(f"{label} ({status})")

    elapsed = round(time.time() - start_time)
    print("\n" + "=" * 60)
    print("  SCRAPE SUMMARY")
    print(f"  Duration    : {elapsed // 60}m {elapsed % 60}s")
    print(f"  Searches    : {len(labels)}")
    print(f"  Local saved : {total_local}")
    print(f"  Cloud saved : {total_cloud}")
    print(f"  Failed/Empty: {len(failed)}")
    if failed:
        for item in failed[:20]:
            print(f"    - {item}")
    print("=" * 60)

    if not dry_run:
        stats = get_stats()
        print("Local SQLite stats:", stats)

    if (is_ci or fail_on_empty) and not dry_run:
        if USE_SUPABASE and total_cloud == 0:
            print("[FATAL] Zero records saved to Supabase! Failing job so CI does not silently succeed.")
            return 1
        if not USE_SUPABASE and is_ci:
            print("[FATAL] SUPABASE_URL / SUPABASE_KEY not configured in CI!")
            return 1

    return 0


def parse_args(argv: List[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="APIx Flight Fare Scraper")
    parser.add_argument("route_args", nargs="*", help="Optional ORIGIN DEST pair, e.g. DEL BOM")
    parser.add_argument("--tier", choices=["core", "all"], default="core", help="Route basket tier")
    parser.add_argument("--windows", nargs="+", type=int, default=None, help="Advance windows e.g. 1 7 15 30 45")
    parser.add_argument("--concurrency", type=int, default=2, help="Concurrent browser tabs (default 2)")
    parser.add_argument("--dry-run", action="store_true", help="Scrape without database inserts")
    parser.add_argument("--fail-on-empty", action="store_true", help="Exit 1 if 0 cloud records saved")
    return parser.parse_args(argv)


if __name__ == "__main__":
    args = parse_args(sys.argv[1:])
    orig = args.route_args[0] if len(args.route_args) >= 2 else None
    dest = args.route_args[1] if len(args.route_args) >= 2 else None
    exit_code = asyncio.run(
        run_all(
            target_origin=orig,
            target_dest=dest,
            tier=args.tier,
            windows=args.windows,
            concurrency=args.concurrency,
            dry_run=args.dry_run,
            fail_on_empty=args.fail_on_empty,
        )
    )
    sys.exit(exit_code)
