"""Unified Indian Aviation Network Catalog dynamically backed by synced airports + DGCA corridors."""

from __future__ import annotations

import json
from typing import Dict, List, Optional

from pipelines.config import CPI_CORE_ROUTES, SEED_DIR
from pipelines.scrapers.cleaner import compute_fare_breakdown, get_route_bounds, route_distance_km

ROUTES: List[Dict] = list(CPI_CORE_ROUTES)

EXTENDED_ROUTES: List[Dict] = [
    {"origin": "DEL", "destination": "GOI", "weight": 2.4, "name": "Delhi -> Goa", "region": "North-West", "base_fare": 4450.0},
    {"origin": "BOM", "destination": "GOI", "weight": 2.1, "name": "Mumbai -> Goa", "region": "West", "base_fare": 2650.0},
    {"origin": "DEL", "destination": "HYD", "weight": 2.5, "name": "Delhi -> Hyderabad", "region": "North-South", "base_fare": 3950.0},
    {"origin": "BOM", "destination": "CCU", "weight": 1.9, "name": "Mumbai -> Kolkata", "region": "West-East", "base_fare": 4380.0},
    {"origin": "MAA", "destination": "BOM", "weight": 2.2, "name": "Chennai -> Mumbai", "region": "South-West", "base_fare": 3320.0},
    {"origin": "DEL", "destination": "AMD", "weight": 1.8, "name": "Delhi -> Ahmedabad", "region": "North-West", "base_fare": 2980.0},
    {"origin": "BLR", "destination": "MAA", "weight": 1.5, "name": "Bengaluru -> Chennai", "region": "South", "base_fare": 2150.0},
    {"origin": "DEL", "destination": "COK", "weight": 1.4, "name": "Delhi -> Kochi", "region": "North-South", "base_fare": 4890.0},
    {"origin": "BOM", "destination": "AMD", "weight": 1.3, "name": "Mumbai -> Ahmedabad", "region": "West", "base_fare": 2350.0},
    {"origin": "DEL", "destination": "PNQ", "weight": 1.6, "name": "Delhi -> Pune", "region": "North-West", "base_fare": 3890.0},
    {"origin": "DEL", "destination": "SXR", "weight": 1.2, "name": "Delhi -> Srinagar", "region": "North", "base_fare": 3920.0},
    {"origin": "DEL", "destination": "GAU", "weight": 1.1, "name": "Delhi -> Guwahati", "region": "North-East", "base_fare": 4560.0},
]

CORE_ROUTE_KEYS = {f"{r['origin']}-{r['destination']}" for r in ROUTES}
ALL_ROUTES: List[Dict] = [{**r, "in_cpi_basket": True} for r in ROUTES] + [
    {**r, "in_cpi_basket": False} for r in EXTENDED_ROUTES
]


def _load_airport_directory() -> Dict[str, Dict]:
    json_path = SEED_DIR / "india_airports.json"
    out: Dict[str, Dict] = {}
    if json_path.exists():
        try:
            raw = json.loads(json_path.read_text(encoding="utf-8"))
            for a in raw.get("airports", []):
                if a.get("is_scheduled"):
                    out[a["iata"]] = {
                        "code": a["iata"],
                        "iata": a["iata"],
                        "city": a["city"],
                        "name": a["name"],
                        "state": a.get("state_name", "India"),
                        "region": a.get("region", "India"),
                        "tier": a.get("hub_tier", 3),
                        "lat": a["latitude"],
                        "lon": a["longitude"],
                        "annual_pax": a.get("annual_pax", 0),
                        "dep_fee": a.get("dep_fee_inr", 500),
                    }
        except Exception:
            pass
    return out


AIRPORT_DIRECTORY: Dict[str, Dict] = _load_airport_directory()


def get_route_config(origin: str, destination: str) -> Optional[Dict]:
    o, d = origin.upper().strip(), destination.upper().strip()
    for r in ALL_ROUTES:
        if r["origin"] == o and r["destination"] == d:
            return r
    ap1 = AIRPORT_DIRECTORY.get(o)
    ap2 = AIRPORT_DIRECTORY.get(d)
    if ap1 and ap2 and o != d:
        dist = route_distance_km(o, d)
        return {
            "origin": o,
            "destination": d,
            "weight": 0.0,
            "name": f"{ap1['city']} -> {ap2['city']}",
            "region": ap2.get("region", "India"),
            "base_fare": round(2100 + dist * 2.9),
            "in_cpi_basket": False,
        }
    return None
