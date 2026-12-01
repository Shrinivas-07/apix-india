"""Unified local SQLite + Supabase persistence for flight_offers, raw_fares, and scrape_runs."""

from __future__ import annotations

import json
from datetime import datetime
from typing import Dict, List, Optional

from backend.core.cache import shared_cache
from backend.core.config import settings
from backend.services.supabase_client import get_client, save_fares_cloud
from pipelines.config import ensure_sqlite_v3_tables, get_sqlite_conn


def record_scrape_run_start(runner: str = "cli", airport_hub: Optional[str] = None, trigger_mode: str = "batch") -> int:
    ensure_sqlite_v3_tables()
    conn = get_sqlite_conn()
    cur = conn.execute(
        """
        INSERT INTO scrape_runs (started_at, status, runner, airport_hub, trigger_mode)
        VALUES (?, 'running', ?, ?, ?)
        """,
        (datetime.now().isoformat(), runner, airport_hub, trigger_mode),
    )
    run_id = int(cur.lastrowid)
    conn.commit()
    conn.close()
    return run_id


def record_scrape_run_finish(run_id: int, status: str, routes_attempted: int, records_saved: int, error_summary: Optional[str] = None) -> None:
    conn = get_sqlite_conn()
    conn.execute(
        """
        UPDATE scrape_runs
        SET finished_at = ?, status = ?, routes_attempted = ?, records_saved = ?, error_summary = ?
        WHERE id = ?
        """,
        (datetime.now().isoformat(), status, routes_attempted, records_saved, error_summary, run_id),
    )
    conn.commit()
    conn.close()


def save_flight_offers_local(offers: List[Dict], advance_days: Optional[int] = None) -> int:
    """Persists granular flight offers into SQLite flight_offers + legacy raw_fares compatibility table."""
    if not offers:
        return 0
    ensure_sqlite_v3_tables()
    conn = get_sqlite_conn()
    saved = 0

    for o in offers:
        adv = advance_days if advance_days is not None else o.get("advance_days")
        layovers_json = json.dumps(o.get("layover_airports") or [])
        conn.execute(
            """
            INSERT INTO flight_offers (
                origin, destination, travel_date, scraped_at, advance_days,
                carrier, airline_code, flight_number, dep_time_local, arr_time_local,
                duration_mins, stops, layover_airports, aircraft_type, aircraft_icao,
                dep_terminal, arr_terminal, cabin_class, fare_brand,
                baggage_checkin_kg, baggage_cabin_kg, co2_kg,
                base_fare, taxes, total_fare, currency, provider_source, is_outlier
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                o["origin"],
                o["destination"],
                o["travel_date"],
                o.get("scraped_at", datetime.now().isoformat()),
                adv,
                o.get("carrier", "Domestic Airline"),
                o.get("airline_code"),
                o.get("flight_number"),
                o.get("dep_time_local"),
                o.get("arr_time_local"),
                o.get("duration_mins"),
                int(o.get("stops", 0)),
                layovers_json,
                o.get("aircraft_type"),
                o.get("aircraft_icao"),
                o.get("dep_terminal"),
                o.get("arr_terminal"),
                o.get("cabin_class", "Economy"),
                o.get("fare_brand"),
                o.get("baggage_checkin_kg"),
                o.get("baggage_cabin_kg"),
                o.get("co2_kg"),
                int(o["base_fare"]),
                int(o.get("taxes", 0)),
                int(o["total_fare"]),
                o.get("currency", "INR"),
                o.get("provider_source", "google_flights"),
                int(bool(o.get("is_outlier", 0))),
            ),
        )
        conn.execute(
            """
            INSERT INTO raw_fares (
                carrier, origin, destination, travel_date, scraped_at,
                advance_days, total_fare, base_fare, taxes, currency,
                fare_class, source, is_outlier
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                o.get("carrier", "Domestic Airline"),
                o["origin"],
                o["destination"],
                o["travel_date"],
                o.get("scraped_at", datetime.now().isoformat()),
                adv,
                int(o["total_fare"]),
                int(o["base_fare"]),
                int(o.get("taxes", 0)),
                o.get("currency", "INR"),
                o.get("cabin_class", "Economy"),
                o.get("provider_source", "google_flights"),
                int(bool(o.get("is_outlier", 0))),
            ),
        )
        saved += 1

    if offers:
        conn.execute(
            "UPDATE routes SET last_scraped_at = ? WHERE origin = ? AND destination = ?",
            (datetime.now().isoformat(), offers[0]["origin"], offers[0]["destination"]),
        )
    conn.commit()
    conn.close()
    return saved


def save_flight_offers_cloud(offers: List[Dict], advance_days: Optional[int] = None, raise_on_error: bool = False) -> int:
    """
    Saves rich flight offers to Supabase `flight_offers` (if migrated) AND `raw_fares`
    for complete backward compatibility.
    """
    if not offers or not settings.use_supabase:
        return 0

    saved_raw = save_fares_cloud(offers, advance_days=advance_days, raise_on_error=raise_on_error)

    try:
        client = get_client()
        rich_rows = []
        for o in offers:
            adv = advance_days if advance_days is not None else o.get("advance_days")
            rich_rows.append(
                {
                    "origin": o["origin"],
                    "destination": o["destination"],
                    "travel_date": o["travel_date"],
                    "scraped_at": o.get("scraped_at", datetime.now().isoformat()),
                    "advance_days": adv,
                    "carrier": o.get("carrier", "Domestic Airline"),
                    "airline_code": o.get("airline_code"),
                    "flight_number": o.get("flight_number"),
                    "dep_time_local": o.get("dep_time_local"),
                    "arr_time_local": o.get("arr_time_local"),
                    "duration_mins": o.get("duration_mins"),
                    "stops": int(o.get("stops", 0)),
                    "layover_airports": o.get("layover_airports") or [],
                    "aircraft_type": o.get("aircraft_type"),
                    "aircraft_icao": o.get("aircraft_icao"),
                    "dep_terminal": o.get("dep_terminal"),
                    "arr_terminal": o.get("arr_terminal"),
                    "cabin_class": o.get("cabin_class", "Economy"),
                    "fare_brand": o.get("fare_brand"),
                    "baggage_checkin_kg": o.get("baggage_checkin_kg"),
                    "baggage_cabin_kg": o.get("baggage_cabin_kg"),
                    "co2_kg": o.get("co2_kg"),
                    "base_fare": int(o["base_fare"]),
                    "taxes": int(o.get("taxes", 0)),
                    "total_fare": int(o["total_fare"]),
                    "currency": o.get("currency", "INR"),
                    "provider_source": o.get("provider_source", "google_flights"),
                    "is_outlier": bool(o.get("is_outlier", False)),
                }
            )
        for i in range(0, len(rich_rows), 100):
            client.table("flight_offers").insert(rich_rows[i : i + 100]).execute()
    except Exception:
        # Before SQL 002 runs in Supabase, flight_offers doesn't exist in cloud yet; raw_fares succeeded cleanly
        pass

    shared_cache.invalidate("offers:")
    return saved_raw
