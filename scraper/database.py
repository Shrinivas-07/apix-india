"""Local SQLite persistence layer for development and CI artifact backup."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional

DB_PATH = Path("data/fares.db")


def get_connection() -> sqlite3.Connection:
    """Returns a SQLite connection with WAL mode enabled for reliability."""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA journal_mode=WAL;")
    return conn


def setup_database() -> None:
    """Creates tables and performance indexes if they do not exist."""
    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS raw_fares (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            carrier         TEXT,
            origin          TEXT NOT NULL,
            destination     TEXT NOT NULL,
            travel_date     TEXT NOT NULL,
            scraped_at      TEXT NOT NULL,
            advance_days    INTEGER,
            total_fare      INTEGER,
            base_fare       INTEGER,
            taxes           INTEGER,
            currency        TEXT DEFAULT 'INR',
            fare_class      TEXT DEFAULT 'Economy',
            source          TEXT,
            is_outlier      INTEGER DEFAULT 0,
            created_at      TEXT DEFAULT (datetime('now'))
        )
        """
    )

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS daily_index (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            index_date      TEXT NOT NULL UNIQUE,
            apix_value      REAL NOT NULL,
            routes_used     INTEGER,
            base_period     TEXT DEFAULT '2026-09',
            computed_at     TEXT DEFAULT (datetime('now')),
            notes           TEXT
        )
        """
    )

    cursor.execute(
        """
        CREATE TABLE IF NOT EXISTS route_daily_avg (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            route_date      TEXT NOT NULL,
            origin          TEXT NOT NULL,
            destination     TEXT NOT NULL,
            advance_days    INTEGER NOT NULL,
            avg_base_fare   REAL,
            min_fare        REAL,
            max_fare        REAL,
            sample_count    INTEGER,
            computed_at     TEXT DEFAULT (datetime('now')),
            UNIQUE(route_date, origin, destination, advance_days)
        )
        """
    )

    cursor.execute(
        "CREATE INDEX IF NOT EXISTS idx_raw_fares_route_date ON raw_fares(origin, destination, advance_days, scraped_at)"
    )
    cursor.execute(
        "CREATE INDEX IF NOT EXISTS idx_raw_fares_source ON raw_fares(source, is_outlier)"
    )

    conn.commit()
    conn.close()


def save_fares(fares: List[Dict], advance_days: Optional[int] = None) -> int:
    """Persists cleaned fare records into local SQLite raw_fares."""
    if not fares:
        return 0

    conn = get_connection()
    cursor = conn.cursor()
    saved = 0

    for fare in fares:
        adv = advance_days if advance_days is not None else fare.get("advance_days")
        try:
            cursor.execute(
                """
                INSERT INTO raw_fares
                (carrier, origin, destination, travel_date, scraped_at,
                 advance_days, total_fare, base_fare, taxes, currency,
                 fare_class, source, is_outlier)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    fare.get("carrier"),
                    fare.get("origin"),
                    fare.get("destination"),
                    fare.get("travel_date"),
                    fare.get("scraped_at", datetime.now().isoformat()),
                    adv,
                    fare.get("total_fare"),
                    fare.get("base_fare"),
                    fare.get("taxes"),
                    fare.get("currency", "INR"),
                    fare.get("fare_class", "Economy"),
                    fare.get("source"),
                    int(bool(fare.get("is_outlier", 0))),
                ),
            )
            saved += 1
        except Exception as exc:
            print(f"[DB] Error saving fare: {exc}")

    conn.commit()
    conn.close()
    print(f"[DB] Saved {saved} fares to local SQLite.")
    return saved


def save_route_daily_avg_local(rows: List[Dict]) -> int:
    """Upserts aggregated daily route averages in local SQLite."""
    if not rows:
        return 0
    conn = get_connection()
    cursor = conn.cursor()
    saved = 0
    for r in rows:
        try:
            cursor.execute(
                """
                INSERT OR REPLACE INTO route_daily_avg
                (route_date, origin, destination, advance_days,
                 avg_base_fare, min_fare, max_fare, sample_count, computed_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    r["route_date"],
                    r["origin"],
                    r["destination"],
                    r["advance_days"],
                    r["avg_base_fare"],
                    r["min_fare"],
                    r["max_fare"],
                    r["sample_count"],
                    r.get("computed_at", datetime.now().isoformat()),
                ),
            )
            saved += 1
        except Exception as exc:
            print(f"[DB] Error saving route_daily_avg: {exc}")
    conn.commit()
    conn.close()
    return saved


def get_all_fares(origin: Optional[str] = None, destination: Optional[str] = None, limit: int = 100) -> List[Dict]:
    """Reads recent fares from local SQLite."""
    conn = get_connection()
    cursor = conn.cursor()
    if origin and destination:
        cursor.execute(
            """
            SELECT * FROM raw_fares
            WHERE origin=? AND destination=?
            ORDER BY scraped_at DESC
            LIMIT ?
            """,
            (origin.upper(), destination.upper(), limit),
        )
    else:
        cursor.execute("SELECT * FROM raw_fares ORDER BY scraped_at DESC LIMIT ?", (limit,))

    rows = cursor.fetchall()
    columns = [desc[0] for desc in cursor.description]
    conn.close()
    return [dict(zip(columns, row)) for row in rows]


def get_stats() -> Dict:
    """Returns summary counts from local SQLite."""
    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("SELECT COUNT(*) FROM raw_fares")
    total_fares = cursor.fetchone()[0]

    cursor.execute("SELECT COUNT(DISTINCT origin || '-' || destination) FROM raw_fares")
    total_routes = cursor.fetchone()[0]

    cursor.execute("SELECT MIN(scraped_at), MAX(scraped_at) FROM raw_fares")
    date_range = cursor.fetchone()

    cursor.execute("SELECT AVG(base_fare), MIN(base_fare), MAX(base_fare) FROM raw_fares WHERE is_outlier=0")
    fare_stats = cursor.fetchone()
    conn.close()

    return {
        "total_fare_records": total_fares,
        "total_routes": total_routes,
        "earliest_scrape": date_range[0],
        "latest_scrape": date_range[1],
        "avg_base_fare": round(fare_stats[0] or 0),
        "min_base_fare": fare_stats[1],
        "max_base_fare": fare_stats[2],
    }
