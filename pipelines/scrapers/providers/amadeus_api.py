"""Optional official Amadeus Self-Service Flight Offers Search adapter (zero-CAPTCHA GDS feed)."""

from __future__ import annotations

import os
import re
from datetime import datetime
from typing import Dict, List, Optional

import httpx

IATA_EQUIPMENT_NAMES = {
    "320": "Airbus A320",
    "32A": "Airbus A320 (Sharklets)",
    "32N": "Airbus A320neo",
    "321": "Airbus A321",
    "32Q": "Airbus A321neo",
    "737": "Boeing 737",
    "738": "Boeing 737-800",
    "7M8": "Boeing 737 MAX 8",
    "77W": "Boeing 777-300ER",
    "788": "Boeing 787-8 Dreamliner",
    "789": "Boeing 787-9 Dreamliner",
    "AT7": "ATR 72-600",
    "DH8": "Bombardier Q400",
    "E75": "Embraer E175",
    "359": "Airbus A350-900",
}

CARRIER_NAMES = {
    "6E": "IndiGo",
    "AI": "Air India",
    "IX": "Air India Express",
    "QP": "Akasa Air",
    "SG": "SpiceJet",
    "9I": "Alliance Air",
    "S5": "Star Air",
}

ISO_DUR_RE = re.compile(r"PT(?:(\d+)H)?(?:(\d+)M)?")


def _parse_iso_duration(dur: str) -> Optional[int]:
    m = ISO_DUR_RE.match(dur or "")
    if not m:
        return None
    return int(m.group(1) or 0) * 60 + int(m.group(2) or 0)


def is_amadeus_configured() -> bool:
    return bool(os.getenv("AMADEUS_CLIENT_ID") and os.getenv("AMADEUS_CLIENT_SECRET"))


async def fetch_amadeus_offers(
    origin: str,
    destination: str,
    travel_date: str,
    max_results: int = 25,
) -> List[Dict]:
    """Queries official Amadeus v2 Flight Offers Search if AMADEUS_CLIENT_ID/SECRET are set."""
    client_id = os.getenv("AMADEUS_CLIENT_ID", "").strip()
    client_secret = os.getenv("AMADEUS_CLIENT_SECRET", "").strip()
    if not client_id or not client_secret:
        return []

    base_url = os.getenv("AMADEUS_BASE_URL", "https://test.api.amadeus.com").rstrip("/")
    async with httpx.AsyncClient(timeout=20) as client:
        tok_res = await client.post(
            f"{base_url}/v1/security/oauth2/token",
            data={
                "grant_type": "client_credentials",
                "client_id": client_id,
                "client_secret": client_secret,
            },
        )
        tok_res.raise_for_status()
        token = tok_res.json()["access_token"]

        offers_res = await client.get(
            f"{base_url}/v2/shopping/flight-offers",
            headers={"Authorization": f"Bearer {token}"},
            params={
                "originLocationCode": origin.upper(),
                "destinationLocationCode": destination.upper(),
                "departureDate": travel_date[:10],
                "adults": 1,
                "currencyCode": "INR",
                "max": max_results,
            },
        )
        offers_res.raise_for_status()
        payload = offers_res.json()

    aircraft_dict = payload.get("dictionaries", {}).get("aircraft", {})
    scraped_at = datetime.now().isoformat()
    parsed: List[Dict] = []

    for offer in payload.get("data", []):
        itins = offer.get("itineraries") or []
        if not itins:
            continue
        itin = itins[0]
        segs = itin.get("segments") or []
        if not segs:
            continue
        first_seg, last_seg = segs[0], segs[-1]

        carrier_code = first_seg.get("carrierCode", "")
        flight_num = f"{carrier_code} {first_seg.get('number', '')}".strip()
        eq_code = (first_seg.get("aircraft") or {}).get("code", "")
        aircraft_name = (
            IATA_EQUIPMENT_NAMES.get(eq_code)
            or aircraft_dict.get(eq_code)
            or (f"Aircraft {eq_code}" if eq_code else None)
        )

        price_obj = offer.get("price") or {}
        total_fare = round(float(price_obj.get("grandTotal") or price_obj.get("total") or 0))
        base_fare = round(float(price_obj.get("base") or 0))
        taxes = max(0, total_fare - base_fare) if base_fare else None

        traveler_fares = (offer.get("travelerPricings") or [{}])[0].get("fareDetailsBySegment") or [{}]
        fare_brand = traveler_fares[0].get("brandedFareLabel") or traveler_fares[0].get("cabin")
        bag_info = traveler_fares[0].get("includedCheckedBags") or {}
        checkin_kg = bag_info.get("weight") or (15 if bag_info.get("quantity", 0) >= 1 else None)

        dep_at = (first_seg.get("departure") or {}).get("at", "")
        arr_at = (last_seg.get("arrival") or {}).get("at", "")
        layovers = [s.get("arrival", {}).get("iataCode") for s in segs[:-1] if s.get("arrival", {}).get("iataCode")]

        parsed.append(
            {
                "origin": origin.upper(),
                "destination": destination.upper(),
                "travel_date": travel_date[:10],
                "scraped_at": scraped_at,
                "carrier": CARRIER_NAMES.get(carrier_code, carrier_code),
                "airline_code": carrier_code,
                "flight_number": flight_num,
                "dep_time_local": dep_at[11:16] if len(dep_at) >= 16 else None,
                "arr_time_local": arr_at[11:16] if len(arr_at) >= 16 else None,
                "duration_mins": _parse_iso_duration(itin.get("duration", "")),
                "stops": max(0, len(segs) - 1),
                "layover_airports": layovers,
                "aircraft_type": aircraft_name,
                "aircraft_icao": eq_code or None,
                "dep_terminal": (first_seg.get("departure") or {}).get("terminal"),
                "arr_terminal": (last_seg.get("arrival") or {}).get("terminal"),
                "cabin_class": "Economy",
                "fare_brand": fare_brand,
                "baggage_checkin_kg": checkin_kg,
                "baggage_cabin_kg": 7,
                "base_fare": base_fare or None,
                "taxes": taxes,
                "total_fare": total_fare,
                "currency": "INR",
                "provider_source": "amadeus_gds",
            }
        )

    return parsed
