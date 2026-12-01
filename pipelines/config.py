"""Shared configuration, local SQLite storage, and Indian aviation reference tables."""

from __future__ import annotations

import os
import sqlite3
from math import asin, cos, radians, sin, sqrt
from pathlib import Path
from typing import Dict

from dotenv import load_dotenv

load_dotenv()

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
SEED_DIR = DATA_DIR / "seed"
GEO_DIR = DATA_DIR / "geo"
MODELS_DIR = DATA_DIR / "models"
SQLITE_DB_PATH = DATA_DIR / "fares.db"

for _d in (SEED_DIR, GEO_DIR, MODELS_DIR):
    _d.mkdir(parents=True, exist_ok=True)

# ISO 3166-2:IN subdivision map -> readable state/UT names
INDIA_ISO_REGION_TO_STATE: Dict[str, tuple[str, str]] = {
    "IN-AN": ("Andaman and Nicobar Islands", "Islands"),
    "IN-AP": ("Andhra Pradesh", "South"),
    "IN-AR": ("Arunachal Pradesh", "North-East"),
    "IN-AS": ("Assam", "North-East"),
    "IN-BR": ("Bihar", "East"),
    "IN-CH": ("Chandigarh", "North"),
    "IN-CT": ("Chhattisgarh", "Central"),
    "IN-DD": ("Dadra & Nagar Haveli and Daman & Diu", "West"),
    "IN-DH": ("Dadra & Nagar Haveli and Daman & Diu", "West"),
    "IN-DL": ("Delhi", "North"),
    "IN-GA": ("Goa", "West"),
    "IN-GJ": ("Gujarat", "West"),
    "IN-HP": ("Himachal Pradesh", "North"),
    "IN-HR": ("Haryana", "North"),
    "IN-JH": ("Jharkhand", "East"),
    "IN-JK": ("Jammu and Kashmir", "North"),
    "IN-KA": ("Karnataka", "South"),
    "IN-KL": ("Kerala", "South"),
    "IN-LA": ("Ladakh", "North"),
    "IN-LD": ("Lakshadweep", "Islands"),
    "IN-MH": ("Maharashtra", "West"),
    "IN-MM": ("Maharashtra", "West"),
    "IN-ML": ("Meghalaya", "North-East"),
    "IN-MN": ("Manipur", "North-East"),
    "IN-MP": ("Madhya Pradesh", "Central"),
    "IN-MZ": ("Mizoram", "North-East"),
    "IN-NL": ("Nagaland", "North-East"),
    "IN-OR": ("Odisha", "East"),
    "IN-OD": ("Odisha", "East"),
    "IN-PB": ("Punjab", "North"),
    "IN-PY": ("Puducherry", "South"),
    "IN-RJ": ("Rajasthan", "North"),
    "IN-SK": ("Sikkim", "North-East"),
    "IN-TG": ("Telangana", "South"),
    "IN-TN": ("Tamil Nadu", "South"),
    "IN-TR": ("Tripura", "North-East"),
    "IN-UP": ("Uttar Pradesh", "North"),
    "IN-UT": ("Uttarakhand", "North"),
    "IN-WB": ("West Bengal", "East"),
}

# Core 8 corridors weighted by DGCA domestic passenger share (%) for Laspeyres APIx comparability
CPI_CORE_ROUTES = [
    {"origin": "DEL", "destination": "BOM", "weight": 12.4, "name": "Delhi -> Mumbai", "region": "North-West", "base_fare": 3714.0},
    {"origin": "DEL", "destination": "BLR", "weight": 8.6,  "name": "Delhi -> Bengaluru", "region": "North-South", "base_fare": 3145.0},
    {"origin": "BOM", "destination": "BLR", "weight": 6.2,  "name": "Mumbai -> Bengaluru", "region": "West-South", "base_fare": 2790.0},
    {"origin": "DEL", "destination": "CCU", "weight": 5.6,  "name": "Delhi -> Kolkata", "region": "North-East", "base_fare": 4096.0},
    {"origin": "MAA", "destination": "DEL", "weight": 5.2,  "name": "Chennai -> Delhi", "region": "South-North", "base_fare": 3509.0},
    {"origin": "BLR", "destination": "HYD", "weight": 3.7,  "name": "Bengaluru -> Hyderabad", "region": "South", "base_fare": 2243.0},
    {"origin": "BOM", "destination": "HYD", "weight": 3.3,  "name": "Mumbai -> Hyderabad", "region": "West-South", "base_fare": 2608.0},
    {"origin": "CCU", "destination": "BOM", "weight": 2.7,  "name": "Kolkata -> Mumbai", "region": "East-West", "base_fare": 3756.0},
]

ADVANCE_WINDOWS = [1, 7, 15, 30, 45]

# Airport-level AERA departure fee overrides (INR); defaults apply by hub tier otherwise
METRO_DEP_FEES = {
    "DEL": 680,
    "BOM": 710,
    "BLR": 650,
    "CCU": 640,
    "MAA": 590,
    "HYD": 690,
    "GOI": 540,
    "GOX": 620,
    "AMD": 580,
    "PNQ": 520,
    "COK": 550,
}


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> int:
    """Great-circle distance between two coordinates in kilometers."""
    r_lat1, r_lon1, r_lat2, r_lon2 = map(radians, [lat1, lon1, lat2, lon2])
    dlat = r_lat2 - r_lat1
    dlon = r_lon2 - r_lon1
    h = sin(dlat / 2) ** 2 + cos(r_lat1) * cos(r_lat2) * sin(dlon / 2) ** 2
    return round(2 * 6371 * asin(sqrt(h)))


def get_sqlite_conn() -> sqlite3.Connection:
    """Returns SQLite connection with WAL mode and Row factory."""
    SQLITE_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(SQLITE_DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    return conn


def ensure_sqlite_v3_tables() -> None:
    """Ensures all local v3 operational, DGCA, airport, and ML tables exist."""
    conn = get_sqlite_conn()
    cur = conn.cursor()

    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS raw_fares (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            carrier TEXT,
            origin TEXT NOT NULL,
            destination TEXT NOT NULL,
            travel_date TEXT NOT NULL,
            scraped_at TEXT NOT NULL,
            advance_days INTEGER,
            total_fare INTEGER,
            base_fare INTEGER,
            taxes INTEGER,
            currency TEXT DEFAULT 'INR',
            fare_class TEXT DEFAULT 'Economy',
            source TEXT,
            is_outlier INTEGER DEFAULT 0,
            created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS daily_index (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            index_date TEXT NOT NULL UNIQUE,
            apix_value REAL NOT NULL,
            routes_used INTEGER,
            base_period TEXT DEFAULT '2026-09',
            computed_at TEXT DEFAULT (datetime('now')),
            notes TEXT
        );

        CREATE TABLE IF NOT EXISTS route_daily_avg (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            route_date TEXT NOT NULL,
            origin TEXT NOT NULL,
            destination TEXT NOT NULL,
            advance_days INTEGER NOT NULL,
            avg_base_fare REAL,
            min_fare REAL,
            max_fare REAL,
            sample_count INTEGER,
            computed_at TEXT DEFAULT (datetime('now')),
            UNIQUE(route_date, origin, destination, advance_days)
        );

        CREATE TABLE IF NOT EXISTS airports (
            iata TEXT PRIMARY KEY,
            icao TEXT,
            name TEXT NOT NULL,
            city TEXT,
            state_name TEXT,
            iso_region TEXT,
            region TEXT,
            airport_type TEXT,
            latitude REAL NOT NULL,
            longitude REAL NOT NULL,
            elevation_ft INTEGER,
            hub_tier INTEGER NOT NULL DEFAULT 3,
            annual_pax INTEGER NOT NULL DEFAULT 0,
            dep_fee_inr INTEGER NOT NULL DEFAULT 500,
            is_scheduled INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS routes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            origin TEXT NOT NULL,
            destination TEXT NOT NULL,
            distance_km INTEGER NOT NULL,
            dgca_annual_pax INTEGER NOT NULL DEFAULT 0,
            route_tier INTEGER NOT NULL DEFAULT 3,
            in_cpi_basket INTEGER NOT NULL DEFAULT 0,
            cpi_weight REAL DEFAULT 0,
            is_active INTEGER NOT NULL DEFAULT 1,
            last_scraped_at TEXT,
            UNIQUE(origin, destination)
        );

        CREATE TABLE IF NOT EXISTS flight_offers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            origin TEXT NOT NULL,
            destination TEXT NOT NULL,
            travel_date TEXT NOT NULL,
            scraped_at TEXT NOT NULL,
            advance_days INTEGER,
            carrier TEXT NOT NULL,
            airline_code TEXT,
            flight_number TEXT,
            dep_time_local TEXT,
            arr_time_local TEXT,
            duration_mins INTEGER,
            stops INTEGER NOT NULL DEFAULT 0,
            layover_airports TEXT DEFAULT '[]',
            aircraft_type TEXT,
            aircraft_icao TEXT,
            dep_terminal TEXT,
            arr_terminal TEXT,
            cabin_class TEXT DEFAULT 'Economy',
            fare_brand TEXT,
            baggage_checkin_kg INTEGER,
            baggage_cabin_kg INTEGER,
            co2_kg INTEGER,
            base_fare INTEGER NOT NULL,
            taxes INTEGER NOT NULL DEFAULT 0,
            total_fare INTEGER NOT NULL,
            currency TEXT DEFAULT 'INR',
            provider_source TEXT DEFAULT 'google_flights',
            is_outlier INTEGER DEFAULT 0
        );

        CREATE INDEX IF NOT EXISTS idx_fo_exact
            ON flight_offers(origin, destination, travel_date, scraped_at);
        CREATE INDEX IF NOT EXISTS idx_fo_hub
            ON flight_offers(origin, scraped_at);

        CREATE TABLE IF NOT EXISTS dgca_monthly_traffic (
            year INTEGER NOT NULL,
            month INTEGER NOT NULL,
            origin TEXT NOT NULL,
            destination TEXT NOT NULL,
            passengers INTEGER NOT NULL DEFAULT 0,
            freight_tonnes REAL DEFAULT 0,
            PRIMARY KEY (year, month, origin, destination)
        );

        CREATE INDEX IF NOT EXISTS idx_dgca_route
            ON dgca_monthly_traffic(origin, destination, year, month);

        CREATE TABLE IF NOT EXISTS dgca_carrier_monthly (
            year INTEGER NOT NULL,
            month INTEGER NOT NULL,
            airline TEXT NOT NULL,
            service_type TEXT NOT NULL,
            aircraft_km REAL,
            passengers INTEGER,
            passenger_km REAL,
            seat_km REAL,
            freight_tonnes REAL,
            passenger_load_factor REAL,
            weight_load_factor REAL,
            PRIMARY KEY (year, month, airline, service_type)
        );

        CREATE TABLE IF NOT EXISTS dgca_airport_monthly (
            year INTEGER NOT NULL,
            month INTEGER NOT NULL,
            airport TEXT NOT NULL,
            passengers INTEGER,
            departures INTEGER,
            arrivals INTEGER,
            PRIMARY KEY (year, month, airport)
        );

        CREATE TABLE IF NOT EXISTS atf_fuel_prices (
            price_date TEXT NOT NULL,
            city TEXT NOT NULL,
            atf_inr_per_kl REAL NOT NULL,
            brent_usd REAL,
            usd_inr REAL,
            source TEXT DEFAULT 'benchmark',
            PRIMARY KEY (price_date, city)
        );

        CREATE TABLE IF NOT EXISTS scrape_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            started_at TEXT NOT NULL,
            finished_at TEXT,
            status TEXT NOT NULL,
            routes_attempted INTEGER DEFAULT 0,
            records_saved INTEGER DEFAULT 0,
            runner TEXT DEFAULT 'local',
            airport_hub TEXT,
            trigger_mode TEXT DEFAULT 'batch',
            error_summary TEXT
        );
        """
    )
    conn.commit()
    conn.close()
