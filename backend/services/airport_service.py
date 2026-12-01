"""Indian Airport Directory & Hub Network Service (116 scheduled / 165 IATA airports)."""

from __future__ import annotations

import json
from typing import Dict, List, Optional

from backend.core.cache import shared_cache
from pipelines.config import CPI_CORE_ROUTES, SEED_DIR, ensure_sqlite_v3_tables, get_sqlite_conn, haversine_km

AIRPORTS_JSON = SEED_DIR / "india_airports.json"


def _load_airports_raw() -> List[Dict]:
    ensure_sqlite_v3_tables()
    conn = get_sqlite_conn()
    try:
        rows = conn.execute(
            """
            SELECT iata, icao, name, city, state_name, iso_region, region, airport_type,
                   latitude, longitude, elevation_ft, hub_tier, annual_pax, dep_fee_inr, is_scheduled
            FROM airports
            ORDER BY is_scheduled DESC, hub_tier ASC, annual_pax DESC, iata ASC
            """
        ).fetchall()
        if rows:
            return [{**dict(r), "code": r["iata"], "is_scheduled": bool(r["is_scheduled"])} for r in rows]
    finally:
        conn.close()

    if AIRPORTS_JSON.exists():
        data = json.loads(AIRPORTS_JSON.read_text(encoding="utf-8"))
        return [{**a, "code": a["iata"]} for a in data.get("airports", [])]
    return []


def get_all_airports(
    q: Optional[str] = None,
    tier: Optional[int] = None,
    scheduled_only: bool = True,
    limit: int = 200,
) -> List[Dict]:
    """Returns searchable Indian airports across the country."""
    airports = shared_cache.get_or_compute("airports:all", _load_airports_raw, ttl=600)

    filtered = airports
    if scheduled_only:
        filtered = [a for a in filtered if a.get("is_scheduled", True)]
    if tier in (1, 2, 3):
        filtered = [a for a in filtered if a.get("hub_tier") == tier]

    if q and q.strip():
        needle = q.strip().lower()
        scored = []
        for a in filtered:
            iata = (a.get("iata") or "").lower()
            city = (a.get("city") or "").lower()
            name = (a.get("name") or "").lower()
            state = (a.get("state_name") or "").lower()
            if iata == needle:
                scored.append((0, a))
            elif iata.startswith(needle) or city.startswith(needle):
                scored.append((1, a))
            elif needle in city or needle in name or needle in state or needle in iata:
                scored.append((2, a))
        scored.sort(key=lambda x: (x[0], -(x[1].get("annual_pax") or 0)))
        filtered = [x[1] for x in scored]

    return filtered[:limit]


def get_airport_by_iata(iata: str) -> Optional[Dict]:
    code = iata.upper().strip()
    airports = shared_cache.get_or_compute("airports:all", _load_airports_raw, ttl=600)
    for a in airports:
        if a["iata"] == code:
            return a
    return None


def compute_distance(origin: str, destination: str) -> int:
    a = get_airport_by_iata(origin)
    b = get_airport_by_iata(destination)
    if a and b:
        return haversine_km(a["latitude"], a["longitude"], b["latitude"], b["longitude"])
    return 1050


def get_airport_hub_details(iata: str) -> Optional[Dict]:
    """
    Returns full airport hub telemetry: airport metadata, outbound DGCA corridors,
    latest observed fares + aircraft fleet mix, and 10-year monthly airport passenger trend.
    """
    ap = get_airport_by_iata(iata)
    if not ap:
        return None
    code = ap["iata"]

    ensure_sqlite_v3_tables()
    conn = get_sqlite_conn()
    try:
        outbound_rows = conn.execute(
            """
            SELECT r.destination, r.distance_km, r.dgca_annual_pax, r.route_tier,
                   r.in_cpi_basket, r.cpi_weight, r.last_scraped_at,
                   a.city AS dest_city, a.name AS dest_name, a.state_name AS dest_state,
                   a.latitude AS dest_lat, a.longitude AS dest_lon
            FROM routes r
            LEFT JOIN airports a ON a.iata = r.destination
            WHERE r.origin = ? AND r.is_active = 1
            ORDER BY r.dgca_annual_pax DESC
            LIMIT 40
            """,
            (code,),
        ).fetchall()

        offer_stats = conn.execute(
            """
            SELECT destination,
                   MIN(total_fare) AS min_fare,
                   ROUND(AVG(total_fare)) AS avg_fare,
                   COUNT(*) AS offer_count,
                   MAX(scraped_at) AS latest_scrape
            FROM flight_offers
            WHERE origin = ? AND is_outlier = 0
            GROUP BY destination
            """,
            (code,),
        ).fetchall()
        offer_map = {r["destination"]: dict(r) for r in offer_stats}

        # Fallback from raw_fares if flight_offers not populated yet for a corridor
        raw_stats = conn.execute(
            """
            SELECT destination,
                   MIN(total_fare) AS min_fare,
                   ROUND(AVG(total_fare)) AS avg_fare,
                   COUNT(*) AS offer_count,
                   MAX(scraped_at) AS latest_scrape
            FROM raw_fares
            WHERE origin = ? AND is_outlier = 0 AND source != 'test'
            GROUP BY destination
            """,
            (code,),
        ).fetchall()
        raw_map = {r["destination"]: dict(r) for r in raw_stats}

        fleet_rows = conn.execute(
            """
            SELECT COALESCE(aircraft_type, 'Narrowbody Jet') AS aircraft_type,
                   COUNT(*) AS flights,
                   MIN(total_fare) AS min_fare
            FROM flight_offers
            WHERE origin = ? AND is_outlier = 0 AND aircraft_type IS NOT NULL
            GROUP BY aircraft_type
            ORDER BY flights DESC
            LIMIT 12
            """,
            (code,),
        ).fetchall()

        carrier_rows = conn.execute(
            """
            SELECT carrier, COUNT(*) AS flights, ROUND(AVG(total_fare)) AS avg_fare, MIN(total_fare) AS min_fare
            FROM flight_offers
            WHERE origin = ? AND is_outlier = 0
            GROUP BY carrier
            ORDER BY flights DESC
            """,
            (code,),
        ).fetchall()

        ap_history = conn.execute(
            """
            SELECT year, month, passengers, departures, arrivals
            FROM dgca_airport_monthly
            WHERE airport = ?
            ORDER BY year ASC, month ASC
            """,
            (code,),
        ).fetchall()
    finally:
        conn.close()

    corridors = []
    for row in outbound_rows:
        d_code = row["destination"]
        live_stat = offer_map.get(d_code) or raw_map.get(d_code) or {}
        corridors.append(
            {
                "route": f"{code}-{d_code}",
                "origin": code,
                "destination": d_code,
                "dest_city": row["dest_city"] or d_code,
                "dest_name": row["dest_name"] or d_code,
                "dest_state": row["dest_state"] or "India",
                "dest_lat": row["dest_lat"],
                "dest_lon": row["dest_lon"],
                "distance_km": row["distance_km"],
                "dgca_annual_pax": row["dgca_annual_pax"],
                "route_tier": row["route_tier"],
                "in_cpi_basket": bool(row["in_cpi_basket"]),
                "min_fare": live_stat.get("min_fare"),
                "avg_fare": live_stat.get("avg_fare"),
                "offer_count": live_stat.get("offer_count", 0),
                "latest_scrape": live_stat.get("latest_scrape") or row["last_scraped_at"],
            }
        )

    monthly_trend = [
        {
            "ym": f"{r['year']}-{r['month']:02d}",
            "passengers": r["passengers"],
            "departures": r["departures"],
            "arrivals": r["arrivals"],
        }
        for r in ap_history
    ]

    return {
        "airport": ap,
        "outbound_corridor_count": len(corridors),
        "outbound_corridors": corridors,
        "fleet_mix": [dict(r) for r in fleet_rows],
        "carrier_presence": [dict(r) for r in carrier_rows],
        "monthly_traffic_history": monthly_trend,
    }


def list_network_routes(limit: int = 200, include_extended: bool = True) -> List[Dict]:
    """Returns top active routes nationwide merged with CPI core weights."""
    ensure_sqlite_v3_tables()
    conn = get_sqlite_conn()
    try:
        sql = """
            SELECT r.origin, r.destination, r.distance_km, r.dgca_annual_pax,
                   r.route_tier, r.in_cpi_basket, r.cpi_weight,
                   a1.city AS origin_city, a2.city AS dest_city, a2.region AS dest_region
            FROM routes r
            LEFT JOIN airports a1 ON a1.iata = r.origin
            LEFT JOIN airports a2 ON a2.iata = r.destination
            WHERE r.is_active = 1
        """
        if not include_extended:
            sql += " AND r.in_cpi_basket = 1"
        sql += " ORDER BY r.in_cpi_basket DESC, r.dgca_annual_pax DESC LIMIT ?"
        rows = conn.execute(sql, (limit,)).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()
