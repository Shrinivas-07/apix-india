"""Fare cleaning, distance-aware bounds validation, tax decomposition, and IQR outlier detection."""

from __future__ import annotations

import json
from datetime import datetime
from typing import Dict, List, Optional, Tuple

from pipelines.config import SEED_DIR, get_sqlite_conn, haversine_km

AIRPORTS_CACHE_MAP: Optional[Dict[str, Dict]] = None

FARE_BOUNDS: Dict[str, Dict[str, int]] = {
    "short":  {"min": 1100, "max": 14500},  # < 750 km
    "medium": {"min": 1700, "max": 24000},  # 750 - 1500 km
    "long":   {"min": 2300, "max": 36000},  # > 1500 km
}

AIRLINE_PREFIX_NAMES: Dict[str, tuple[str, str]] = {
    "6E": ("IndiGo", "6E"),
    "AI": ("Air India", "AI"),
    "IX": ("Air India Express", "IX"),
    "QP": ("Akasa Air", "QP"),
    "SG": ("SpiceJet", "SG"),
    "9I": ("Alliance Air", "9I"),
    "S5": ("Star Air", "S5"),
    "UK": ("Air India", "AI"),
    "I5": ("Air India Express", "IX"),
}


def _load_airport_map() -> Dict[str, Dict]:
    global AIRPORTS_CACHE_MAP
    if AIRPORTS_CACHE_MAP is not None:
        return AIRPORTS_CACHE_MAP

    ap_map: Dict[str, Dict] = {}
    json_path = SEED_DIR / "india_airports.json"
    if json_path.exists():
        try:
            data = json.loads(json_path.read_text(encoding="utf-8"))
            for item in data.get("airports", []):
                ap_map[item["iata"].upper()] = item
        except Exception:
            pass

    if not ap_map:
        try:
            conn = get_sqlite_conn()
            for r in conn.execute("SELECT * FROM airports").fetchall():
                ap_map[r["iata"].upper()] = dict(r)
            conn.close()
        except Exception:
            pass

    AIRPORTS_CACHE_MAP = ap_map
    return ap_map


def route_distance_km(origin: str, destination: str) -> int:
    """Computes real Haversine distance across any pair of Indian airports."""
    ap_map = _load_airport_map()
    a = ap_map.get(origin.upper())
    b = ap_map.get(destination.upper())
    if a and b:
        return haversine_km(float(a["latitude"]), float(a["longitude"]), float(b["latitude"]), float(b["longitude"]))
    return 1050


def get_route_bounds(origin: str, destination: str) -> Dict[str, int]:
    dist = route_distance_km(origin, destination)
    if dist < 750:
        return FARE_BOUNDS["short"]
    if dist > 1500:
        return FARE_BOUNDS["long"]
    return FARE_BOUNDS["medium"]


def compute_fare_breakdown(
    total_fare: float,
    origin: str,
    destination: str,
    fare_class: str = "Economy",
) -> Tuple[int, int]:
    """Decomposes gross fare into base fare + AERA departure UDF/ASF + GST (5%/12%)."""
    ap_map = _load_airport_map()
    dep_fee = int((ap_map.get(origin.upper()) or {}).get("dep_fee_inr") or 540)
    gst_rate = 0.05 if (fare_class or "Economy").lower() == "economy" else 0.12
    gross = max(float(total_fare), float(dep_fee + 200))
    base_fare = round((gross - dep_fee) / (1.0 + gst_rate))
    taxes = max(0, round(gross - base_fare))
    return base_fare, taxes


def _iqr_limits(values: List[int]) -> Optional[Tuple[float, float]]:
    if len(values) < 5:
        return None
    s = sorted(values)
    n = len(s)
    q1 = s[n // 4]
    q3 = s[(3 * n) // 4]
    iqr = max(q3 - q1, 300)
    return (q1 - 2.0 * iqr, q3 + 2.0 * iqr)


def clean_flight_offers(offers: List[Dict], origin: str, destination: str) -> List[Dict]:
    """Validates, enriches airline/baggage defaults, decomposes taxes, and flags IQR outliers."""
    if not offers:
        return []

    orig = origin.upper()
    dest = destination.upper()
    bounds = get_route_bounds(orig, dest)
    deduped: List[Dict] = []
    seen = set()

    for raw in offers:
        total = raw.get("total_fare")
        if total is None or not isinstance(total, (int, float)) or total <= 0:
            continue
        total_int = round(float(total))
        carrier = (raw.get("carrier") or "Domestic Airline").strip()
        travel_date = str(raw.get("travel_date") or "")[:10]
        flight_no = (raw.get("flight_number") or "").strip().upper() or None
        dep_time = (raw.get("dep_time_local") or raw.get("departure_time") or "").strip() or None
        fare_class = raw.get("cabin_class") or raw.get("fare_class") or "Economy"

        dedup_key = (carrier.lower(), flight_no or "", travel_date, total_int, dep_time or "")
        if dedup_key in seen:
            continue
        seen.add(dedup_key)

        base_fare = raw.get("base_fare")
        taxes = raw.get("taxes")
        if not base_fare or taxes is None:
            base_fare, taxes = compute_fare_breakdown(total_int, orig, dest, fare_class)

        airline_code = raw.get("airline_code")
        if not airline_code and flight_no and " " in flight_no:
            airline_code = flight_no.split(" ", 1)[0]
        elif not airline_code and flight_no and "-" in flight_no:
            airline_code = flight_no.split("-", 1)[0]

        item = {
            **raw,
            "origin": orig,
            "destination": dest,
            "travel_date": travel_date,
            "carrier": carrier,
            "airline_code": airline_code,
            "flight_number": flight_no,
            "dep_time_local": dep_time,
            "arr_time_local": (raw.get("arr_time_local") or raw.get("arrival_time") or "").strip() or None,
            "cabin_class": fare_class,
            "fare_class": fare_class,
            "base_fare": round(float(base_fare)),
            "taxes": round(float(taxes)),
            "total_fare": total_int,
            "currency": raw.get("currency", "INR"),
            "provider_source": raw.get("provider_source") or raw.get("source") or "google_flights",
            "scraped_at": raw.get("scraped_at") or datetime.now().isoformat(),
        }
        deduped.append(item)

    in_bounds = [o["base_fare"] for o in deduped if bounds["min"] <= o["base_fare"] <= bounds["max"]]
    fence = _iqr_limits(in_bounds)

    for o in deduped:
        b = o["base_fare"]
        bad = (b < bounds["min"] or b > bounds["max"]) or bool(fence and (b < fence[0] or b > fence[1]))
        o["is_outlier"] = 1 if bad else 0

    return deduped
