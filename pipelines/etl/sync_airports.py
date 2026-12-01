"""Syncs all commercial Indian airports from OurAirports + DGCA airport throughput."""

from __future__ import annotations

import csv
import io
import json
import sys
import urllib.request
from pathlib import Path
from typing import Dict, List

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from pipelines.config import (
    INDIA_ISO_REGION_TO_STATE,
    METRO_DEP_FEES,
    SEED_DIR,
    ensure_sqlite_v3_tables,
    get_sqlite_conn,
)

OURAIRPORTS_URL = "https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/airports.csv"
AIRPORTS_JSON_PATH = SEED_DIR / "india_airports.json"

TIER_1_METRO = {"DEL", "BOM", "BLR", "MAA", "CCU", "HYD"}


def _clean_airport_city(row: Dict[str, str]) -> str:
    muni = (row.get("municipality") or "").strip()
    if muni:
        return muni
    name = (row.get("name") or "").strip()
    for suffix in (" International Airport", " Airport", " Airfield"):
        if name.endswith(suffix):
            return name[: -len(suffix)].strip()
    return name


def fetch_india_airports(include_non_scheduled_with_iata: bool = True) -> List[Dict]:
    """
    Downloads live OurAirports dataset, filters iso_country == 'IN', normalizes
    state/region metadata, and loads any already-synced DGCA annual passenger counts.
    """
    ensure_sqlite_v3_tables()

    # Load known DGCA annual passenger totals if already populated
    pax_by_iata: Dict[str, int] = {}
    conn = get_sqlite_conn()
    try:
        rows = conn.execute(
            """
            SELECT airport, COALESCE(SUM(passengers), 0) AS total_pax
            FROM dgca_airport_monthly
            WHERE year = (SELECT MAX(year) FROM dgca_airport_monthly)
            GROUP BY airport
            """
        ).fetchall()
        for r in rows:
            pax_by_iata[r["airport"].upper()] = int(r["total_pax"] or 0)
    except Exception:
        pax_by_iata = {}
    finally:
        conn.close()

    req = urllib.request.Request(OURAIRPORTS_URL, headers={"User-Agent": "FareSync-APIx/3.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        text = resp.read().decode("utf-8", errors="replace")

    reader = csv.DictReader(io.StringIO(text))
    airports: Dict[str, Dict] = {}

    for row in reader:
        if (row.get("iso_country") or "").strip().upper() != "IN":
            continue
        iata = (row.get("iata_code") or "").strip().upper()
        if len(iata) != 3 or not iata.isalpha():
            continue
        is_scheduled = (row.get("scheduled_service") or "").strip().lower() == "yes"
        if not is_scheduled and not include_non_scheduled_with_iata:
            continue
        try:
            lat = float(row["latitude_deg"])
            lon = float(row["longitude_deg"])
        except (KeyError, TypeError, ValueError):
            continue

        iso_region = (row.get("iso_region") or "").strip().upper()
        state_name, region = INDIA_ISO_REGION_TO_STATE.get(iso_region, ("India", "India"))
        elev = None
        try:
            if row.get("elevation_ft"):
                elev = int(float(row["elevation_ft"]))
        except ValueError:
            elev = None

        annual_pax = pax_by_iata.get(iata, 0)
        atype = (row.get("type") or "medium_airport").strip()
        if iata in TIER_1_METRO or annual_pax >= 10_000_000:
            hub_tier = 1
        elif atype == "large_airport" or annual_pax >= 1_000_000 or (is_scheduled and atype == "medium_airport"):
            hub_tier = 2 if (annual_pax >= 800_000 or iata in {"GOI", "GOX", "AMD", "PNQ", "COK", "JAI", "LKO", "GAU", "SXR", "ATQ", "BBI", "PAT", "VNS", "IXC", "IXB", "TRV", "NAG", "IDR", "CJB", "VJA"}) else 3
        else:
            hub_tier = 3

        dep_fee = METRO_DEP_FEES.get(iata, 540 if hub_tier == 2 else 460)
        record = {
            "iata": iata,
            "icao": (row.get("icao_code") or row.get("gps_code") or "").strip().upper() or None,
            "name": (row.get("name") or iata).strip(),
            "city": _clean_airport_city(row),
            "state_name": state_name,
            "iso_region": iso_region,
            "region": region,
            "airport_type": atype,
            "latitude": round(lat, 5),
            "longitude": round(lon, 5),
            "elevation_ft": elev,
            "hub_tier": hub_tier,
            "annual_pax": annual_pax,
            "dep_fee_inr": dep_fee,
            "is_scheduled": is_scheduled,
        }

        # Prefer scheduled airport over duplicate IATA entry if any exists
        prev = airports.get(iata)
        if prev is None or (record["is_scheduled"] and not prev["is_scheduled"]):
            airports[iata] = record

    result = sorted(
        airports.values(),
        key=lambda a: (not a["is_scheduled"], a["hub_tier"], -a["annual_pax"], a["iata"]),
    )
    return result


def sync_airports_to_storage(push_supabase: bool = True) -> List[Dict]:
    """Saves Indian airport directory to JSON seed, SQLite, and optionally Supabase."""
    airports = fetch_india_airports(include_non_scheduled_with_iata=True)
    scheduled_cnt = sum(1 for a in airports if a["is_scheduled"])

    AIRPORTS_JSON_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(AIRPORTS_JSON_PATH, "w", encoding="utf-8") as f:
        json.dump(
            {
                "source": "OurAirports (davidmegginson/ourairports-data) + DGCA throughput",
                "total_iata": len(airports),
                "scheduled_count": scheduled_cnt,
                "airports": airports,
            },
            f,
            indent=2,
        )

    conn = get_sqlite_conn()
    conn.executemany(
        """
        INSERT OR REPLACE INTO airports
        (iata, icao, name, city, state_name, iso_region, region, airport_type,
         latitude, longitude, elevation_ft, hub_tier, annual_pax, dep_fee_inr, is_scheduled, updated_at)
        VALUES (:iata, :icao, :name, :city, :state_name, :iso_region, :region, :airport_type,
                :latitude, :longitude, :elevation_ft, :hub_tier, :annual_pax, :dep_fee_inr, :is_scheduled, datetime('now'))
        """,
        [{**a, "is_scheduled": int(a["is_scheduled"])} for a in airports],
    )
    conn.commit()
    conn.close()

    if push_supabase:
        try:
            from backend.core.config import settings
            from backend.services.supabase_client import get_client

            if settings.use_supabase:
                client = get_client()
                for i in range(0, len(airports), 100):
                    client.table("airports").upsert(airports[i : i + 100], on_conflict="iata").execute()
                print(f"[Airports ETL] Upserted {len(airports)} airports to Supabase.")
        except Exception as exc:
            print(f"[Airports ETL] Supabase airports table not ready yet (local seed & SQLite saved): {exc}")

    print(f"[Airports ETL] Synced {len(airports)} IATA airports ({scheduled_cnt} scheduled) -> {AIRPORTS_JSON_PATH}")
    return airports


if __name__ == "__main__":
    sync_airports_to_storage(push_supabase=True)
