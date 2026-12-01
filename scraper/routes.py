"""Route basket, airport metadata, and Indian aviation tax/fee models."""

from __future__ import annotations

from math import asin, cos, radians, sin, sqrt
from typing import Dict, List, Optional, Tuple

# Core 8 corridors weighted by DGCA domestic passenger traffic share (%)
# These remain fixed for official Laspeyres CPI comparability.
ROUTES: List[Dict] = [
    {"origin": "DEL", "destination": "BOM", "weight": 12.4, "name": "Delhi -> Mumbai", "region": "North-West", "base_fare": 3714.0},
    {"origin": "DEL", "destination": "BLR", "weight": 8.6,  "name": "Delhi -> Bengaluru", "region": "North-South", "base_fare": 3145.0},
    {"origin": "BOM", "destination": "BLR", "weight": 6.2,  "name": "Mumbai -> Bengaluru", "region": "West-South", "base_fare": 2790.0},
    {"origin": "DEL", "destination": "CCU", "weight": 5.6,  "name": "Delhi -> Kolkata", "region": "North-East", "base_fare": 4096.0},
    {"origin": "MAA", "destination": "DEL", "weight": 5.2,  "name": "Chennai -> Delhi", "region": "South-North", "base_fare": 3509.0},
    {"origin": "BLR", "destination": "HYD", "weight": 3.7,  "name": "Bengaluru -> Hyderabad", "region": "South", "base_fare": 2243.0},
    {"origin": "BOM", "destination": "HYD", "weight": 3.3,  "name": "Mumbai -> Hyderabad", "region": "West-South", "base_fare": 2608.0},
    {"origin": "CCU", "destination": "BOM", "weight": 2.7,  "name": "Kolkata -> Mumbai", "region": "East-West", "base_fare": 3756.0},
]

# Extended Pan-India high-demand corridors (leisure, IT hubs, Tier-2, North-East)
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
ALL_ROUTES: List[Dict] = [
    {**r, "in_cpi_basket": True} for r in ROUTES
] + [
    {**r, "in_cpi_basket": False} for r in EXTENDED_ROUTES
]

ADVANCE_WINDOWS: List[int] = [1, 7, 15, 30, 45]
AIRLINES: List[str] = ["indigo", "airindia", "akasa", "spicejet"]
OTAS: List[str] = ["makemytrip"]

# Indian Airport Directory with coordinates & AERA-aligned per-departure airport fee estimates (INR)
# Fixed departure charges represent average UDF + ASF (Rs 200) + CUTE/PSF component.
AIRPORT_DIRECTORY: Dict[str, Dict] = {
    "DEL": {"code": "DEL", "city": "Delhi",       "name": "Indira Gandhi International",    "state": "Delhi",          "region": "North", "tier": 1, "lat": 28.5562, "lon": 77.1000, "dep_fee": 680},
    "BOM": {"code": "BOM", "city": "Mumbai",      "name": "Chhatrapati Shivaji Maharaj Intl", "state": "Maharashtra",  "region": "West",  "tier": 1, "lat": 19.0896, "lon": 72.8656, "dep_fee": 710},
    "BLR": {"code": "BLR", "city": "Bengaluru",   "name": "Kempegowda International",       "state": "Karnataka",      "region": "South", "tier": 1, "lat": 13.1986, "lon": 77.7066, "dep_fee": 650},
    "CCU": {"code": "CCU", "city": "Kolkata",     "name": "Netaji Subhas Chandra Bose Intl","state": "West Bengal",    "region": "East",  "tier": 1, "lat": 22.6547, "lon": 88.4467, "dep_fee": 640},
    "MAA": {"code": "MAA", "city": "Chennai",     "name": "Chennai International",          "state": "Tamil Nadu",     "region": "South", "tier": 1, "lat": 12.9941, "lon": 80.1709, "dep_fee": 590},
    "HYD": {"code": "HYD", "city": "Hyderabad",   "name": "Rajiv Gandhi International",     "state": "Telangana",      "region": "South", "tier": 1, "lat": 17.2403, "lon": 78.4294, "dep_fee": 690},
    "GOI": {"code": "GOI", "city": "Goa",         "name": "Goa Dabolim International",      "state": "Goa",            "region": "West",  "tier": 2, "lat": 15.3808, "lon": 73.8314, "dep_fee": 540},
    "AMD": {"code": "AMD", "city": "Ahmedabad",   "name": "Sardar Vallabhbhai Patel Intl",  "state": "Gujarat",        "region": "West",  "tier": 2, "lat": 23.0772, "lon": 72.6347, "dep_fee": 580},
    "PNQ": {"code": "PNQ", "city": "Pune",        "name": "Pune International",             "state": "Maharashtra",    "region": "West",  "tier": 2, "lat": 18.5822, "lon": 73.9197, "dep_fee": 520},
    "JAI": {"code": "JAI", "city": "Jaipur",      "name": "Jaipur International",           "state": "Rajasthan",      "region": "North", "tier": 2, "lat": 26.8242, "lon": 75.8122, "dep_fee": 560},
    "COK": {"code": "COK", "city": "Kochi",       "name": "Cochin International",           "state": "Kerala",         "region": "South", "tier": 2, "lat": 10.1520, "lon": 76.4019, "dep_fee": 550},
    "ATQ": {"code": "ATQ", "city": "Amritsar",    "name": "Sri Guru Ram Dass Jee Intl",     "state": "Punjab",         "region": "North", "tier": 2, "lat": 31.7096, "lon": 74.7973, "dep_fee": 510},
    "LKO": {"code": "LKO", "city": "Lucknow",     "name": "Chaudhary Charan Singh Intl",    "state": "Uttar Pradesh",  "region": "North", "tier": 2, "lat": 26.7606, "lon": 80.8893, "dep_fee": 530},
    "BBI": {"code": "BBI", "city": "Bhubaneswar", "name": "Biju Patnaik International",     "state": "Odisha",         "region": "East",  "tier": 2, "lat": 20.2444, "lon": 85.8178, "dep_fee": 490},
    "GAU": {"code": "GAU", "city": "Guwahati",    "name": "Lokpriya Gopinath Bordoloi Intl","state": "Assam",          "region": "East",  "tier": 2, "lat": 26.1061, "lon": 91.5859, "dep_fee": 520},
    "IXC": {"code": "IXC", "city": "Chandigarh",  "name": "Shaheed Bhagat Singh Intl",      "state": "Chandigarh",     "region": "North", "tier": 2, "lat": 30.6735, "lon": 76.7885, "dep_fee": 490},
    "VNS": {"code": "VNS", "city": "Varanasi",    "name": "Lal Bahadur Shastri Intl",       "state": "Uttar Pradesh",  "region": "North", "tier": 2, "lat": 25.4524, "lon": 82.8593, "dep_fee": 480},
    "PAT": {"code": "PAT", "city": "Patna",       "name": "Jay Prakash Narayan Intl",       "state": "Bihar",          "region": "East",  "tier": 2, "lat": 25.5913, "lon": 85.0880, "dep_fee": 480},
    "IXR": {"code": "IXR", "city": "Ranchi",      "name": "Birsa Munda Airport",            "state": "Jharkhand",      "region": "East",  "tier": 2, "lat": 23.3143, "lon": 85.3217, "dep_fee": 470},
    "SXR": {"code": "SXR", "city": "Srinagar",    "name": "Sheikh ul-Alam International",   "state": "Jammu & Kashmir","region": "North", "tier": 2, "lat": 33.9871, "lon": 74.7742, "dep_fee": 510},
}

FARE_BOUNDS: Dict[str, Dict[str, int]] = {
    "short":  {"min": 1200, "max": 12500},  # < 750 km
    "medium": {"min": 1800, "max": 22000},  # 750 - 1500 km
    "long":   {"min": 2400, "max": 32000},  # > 1500 km
}


def route_distance_km(origin: str, destination: str) -> int:
    """Great-circle haversine distance between two Indian airports in km."""
    a = AIRPORT_DIRECTORY.get(origin.upper())
    b = AIRPORT_DIRECTORY.get(destination.upper())
    if not a or not b:
        return 1100
    lat1, lon1, lat2, lon2 = map(radians, [a["lat"], a["lon"], b["lat"], b["lon"]])
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    h = sin(dlat / 2) ** 2 + cos(lat1) * cos(lat2) * sin(dlon / 2) ** 2
    return round(2 * 6371 * asin(sqrt(h)))


def classify_route(origin: str, destination: str) -> str:
    """Classifies sector distance tier for outlier guardrails."""
    dist = route_distance_km(origin, destination)
    if dist < 750:
        return "short"
    if dist > 1500:
        return "long"
    return "medium"


def get_route_bounds(origin: str, destination: str) -> Dict[str, int]:
    """Returns realistic base-fare min/max bounds for a corridor."""
    return FARE_BOUNDS[classify_route(origin, destination)]


def get_route_config(origin: str, destination: str) -> Optional[Dict]:
    """Finds route metadata from core or extended basket."""
    o = origin.upper()
    d = destination.upper()
    for r in ALL_ROUTES:
        if r["origin"] == o and r["destination"] == d:
            return r
    return None


def compute_fare_breakdown(
    total_fare: float,
    origin: str,
    destination: str,
    fare_class: str = "Economy",
) -> Tuple[int, int]:
    """
    Decomposes an Indian domestic total ticket price into market base fare and taxes.
    Uses airport-specific statutory fees (UDF + ASF + CUTE) + GST (5% Economy / 12% Business).
    """
    total = round(float(total_fare))
    if total <= 0:
        return 0, 0

    orig_info = AIRPORT_DIRECTORY.get(origin.upper(), {})
    airport_fee = orig_info.get("dep_fee", 580)
    gst_rate = 0.12 if fare_class.lower() in {"business", "first"} else 0.05

    # Solve: total = base_fare * (1 + gst_rate) + airport_fee
    if total <= airport_fee + 400:
        base_fare = round(total * 0.82)
    else:
        base_fare = round((total - airport_fee) / (1.0 + gst_rate))

    base_fare = max(400, min(base_fare, total))
    taxes = max(0, total - base_fare)
    return base_fare, taxes
