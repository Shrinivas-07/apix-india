"""Verified Indian OTA deep links and safe direct-airline booking handover builder."""

from __future__ import annotations

import urllib.parse
from datetime import datetime, timedelta
from typing import Dict, List, Optional

AIRLINE_PORTALS: Dict[str, Dict[str, str]] = {
    "IndiGo": {
        "code": "6E",
        "url": "https://www.goindigo.in/",
        "accent": "#38bdf8",
    },
    "Air India": {
        "code": "AI",
        "url": "https://www.airindia.com/",
        "accent": "#f43f5e",
    },
    "Air India Express": {
        "code": "IX",
        "url": "https://www.airindiaexpress.com/",
        "accent": "#ec4899",
    },
    "Akasa Air": {
        "code": "QP",
        "url": "https://www.akasaair.com/",
        "accent": "#f59e0b",
    },
    "SpiceJet": {
        "code": "SG",
        "url": "https://www.spicejet.com/",
        "accent": "#fb923c",
    },
    "Alliance Air": {
        "code": "9I",
        "url": "https://www.allianceair.in/",
        "accent": "#a78bfa",
    },
    "Star Air": {
        "code": "S5",
        "url": "https://www.starair.in/",
        "accent": "#22d3ee",
    },
}


def build_flight_booking_links(
    origin: str,
    destination: str,
    travel_date: Optional[str] = None,
    carrier: Optional[str] = None,
    flight_number: Optional[str] = None,
    dep_time: Optional[str] = None,
    arr_time: Optional[str] = None,
    total_fare: Optional[int] = None,
) -> Dict:
    """
    Generates verified OTA metasearch deep links using each provider's exact date syntax,
    plus clean direct airline portal handover metadata (avoiding broken stateless SPA query URLs).
    """
    orig = origin.upper().strip()
    dest = destination.upper().strip()

    try:
        dt = (
            datetime.strptime(travel_date[:10], "%Y-%m-%d")
            if travel_date
            else datetime.now() + timedelta(days=7)
        )
    except ValueError:
        dt = datetime.now() + timedelta(days=7)

    ymd = dt.strftime("%Y-%m-%d")
    yymmdd = dt.strftime("%y%m%d")
    ddmmyyyy = dt.strftime("%d%m%Y")
    dd_slash_mm = dt.strftime("%d/%m/%Y")

    gf_q = urllib.parse.quote(f"Flights to {dest} from {orig} on {ymd} oneway")

    ota_links: List[Dict] = [
        {
            "name": "Google Flights",
            "tag": "Verified Deep Link",
            "accent": "#38bdf8",
            "url": f"https://www.google.com/travel/flights?q={gf_q}&curr=INR&hl=en&gl=in",
            "verified_query": True,
        },
        {
            "name": "Skyscanner India",
            "tag": "Verified Deep Link",
            "accent": "#0ea5e9",
            "url": f"https://www.skyscanner.co.in/transport/flights/{orig.lower()}/{dest.lower()}/{yymmdd}/?adultsv2=1&cabinclass=economy&rtn=0",
            "verified_query": True,
        },
        {
            "name": "Ixigo",
            "tag": "Verified Deep Link",
            "accent": "#10b981",
            "url": f"https://www.ixigo.com/search/result/flight?from={orig}&to={dest}&date={ddmmyyyy}&returnDate=&adults=1&children=0&infants=0&class=e",
            "verified_query": True,
        },
        {
            "name": "Cleartrip",
            "tag": "Verified Deep Link",
            "accent": "#f97316",
            "url": f"https://www.cleartrip.com/flights/results?adults=1&childs=0&infants=0&class=Economy&depart_date={dd_slash_mm}&from={orig}&to={dest}&intl=n",
            "verified_query": True,
        },
        {
            "name": "MakeMyTrip",
            "tag": "OTA Comparison",
            "accent": "#818cf8",
            "url": f"https://www.makemytrip.com/flight/search?itinerary={orig}-{dest}-{dd_slash_mm}&tripType=O&paxType=A-1_C-0_I-0&intl=false&cabinClass=E",
            "verified_query": True,
        },
    ]

    airline_name = (carrier or "").strip()
    direct_portals: List[Dict] = []
    # Put matching operating carrier first if present
    ordered_airlines = list(AIRLINE_PORTALS.items())
    if airline_name in AIRLINE_PORTALS:
        ordered_airlines = [(airline_name, AIRLINE_PORTALS[airline_name])] + [
            (k, v) for k, v in ordered_airlines if k != airline_name
        ]

    for name, meta in ordered_airlines[:5]:
        direct_portals.append(
            {
                "name": name,
                "code": meta["code"],
                "tag": "Official Carrier Portal" if name == airline_name else "Airline Direct",
                "accent": meta["accent"],
                "url": meta["url"],
                "is_primary": name == airline_name,
            }
        )

    parts = [airline_name or "Flight"]
    if flight_number:
        parts.append(flight_number)
    parts.append(f"{orig} -> {dest}")
    parts.append(ymd)
    if dep_time:
        parts.append(f"{dep_time} - {arr_time}" if arr_time else dep_time)
    if total_fare:
        parts.append(f"INR {total_fare:,}")

    return {
        "travel_date": ymd,
        "itinerary_copy_text": " | ".join(parts),
        "ota_links": ota_links,
        "airline_portals": direct_portals,
    }
