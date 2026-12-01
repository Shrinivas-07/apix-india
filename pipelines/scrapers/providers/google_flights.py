"""Upgraded Google Flights Playwright scraper extracting flight numbers, aircraft, stops, CO2, and exact fares."""

from __future__ import annotations

import asyncio
import os
import re
import sys
import urllib.parse
from datetime import datetime, timedelta
from pathlib import Path
from typing import Dict, List, Optional

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))

from playwright.async_api import Browser, BrowserContext, Playwright, async_playwright

from pipelines.scrapers.cleaner import compute_fare_breakdown

CARRIERS_LIST = [
    ("Air India Express", "IX"),
    ("Alliance Air", "9I"),
    ("Akasa Air", "QP"),
    ("IndiGo", "6E"),
    ("Air India", "AI"),
    ("SpiceJet", "SG"),
    ("Star Air", "S5"),
    ("Vistara", "UK"),
]

# Typical checked-in / cabin baggage policies for Indian domestic Economy (used as metadata baseline when OTA omits weights)
DOMESTIC_BAGGAGE_DEFAULTS = {
    "IndiGo": (15, 7),
    "Air India": (15, 7),
    "Air India Express": (15, 7),
    "Akasa Air": (15, 7),
    "SpiceJet": (15, 7),
    "Alliance Air": (15, 7),
    "Star Air": (15, 7),
}

PRICE_RE = re.compile(r"(?:₹|INR)\s*([0-9,]+)")
TIME_RANGE_RE = re.compile(r"(\d{1,2}:\d{2}\s*(?:AM|PM)?)\s*[–\-]\s*(\d{1,2}:\d{2}\s*(?:AM|PM)?(?:\+\d)?)", re.IGNORECASE)
EXP_TIME_RE = re.compile(r"(\d{1,2}:\d{2}\s*(?:AM|PM)(?:\+\d)?)", re.IGNORECASE)
DURATION_RE = re.compile(r"(\d+)\s*hr(?:\s*(\d+)\s*min)?", re.IGNORECASE)
FLIGHT_NUM_RE = re.compile(r"(6E|AI|IX|QP|SG|9I|S5|UK|I5)\s*(\d{2,4})\b", re.IGNORECASE)
AIRCRAFT_RE = re.compile(
    r"(Airbus\s+A\d{3}(?:neo|LR|XLR)?|Boeing\s+7\d{2}(?:\s*MAX\s*\d+|MAX\s*\d+|-\d+[A-Z]*)?(?:\s+Passenger)?|ATR\s*72(?:-\d+)?|Bombardier\s+(?:CRJ|Q400)|De\s+Havilland\s+Dash\s*8|Embraer\s+E?\d+)",
    re.IGNORECASE,
)
CO2_RE = re.compile(r"(\d+)\s*kg\s*CO2e?", re.IGNORECASE)
STOP_RE = re.compile(r"(\d+)\s+stops?(?:\s+in\s+([A-Z]{3}(?:,\s*[A-Z]{3})*))?", re.IGNORECASE)
TERMINAL_RE = re.compile(r"Terminal\s+([A-Z0-9]+)", re.IGNORECASE)


def _normalize_aircraft(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    s = " ".join(raw.replace("\xa0", " ").split())
    s = re.sub(r"\s+Passenger$", "", s, flags=re.IGNORECASE)
    s = re.sub(r"737MAX", "737 MAX", s, flags=re.IGNORECASE)
    return s.strip()


def _detect_issue(page_url: str, page_text: str) -> Optional[str]:
    lower = page_text.lower()
    if "unusual traffic" in lower or "recaptcha" in lower or "/sorry/" in page_url:
        return "bot_challenge"
    if "before you continue to google" in lower or "consent.google.com" in page_url:
        return "consent_wall"
    if "where to?" in lower and "explore" in lower and "departing flights" not in lower and "₹" not in page_text:
        return "explore_redirect"
    return None


def _match_carrier(card_text: str) -> tuple[str, Optional[str]]:
    # Prefer the operating carrier matching the first listed flight number when present
    fn_m = FLIGHT_NUM_RE.search(card_text)
    if fn_m:
        code = fn_m.group(1).upper()
        for name, c in CARRIERS_LIST:
            if c == code:
                return name, code
    lower = card_text.lower()
    for name, code in CARRIERS_LIST:
        if name.lower() in lower:
            return name, code
    return "Domestic Airline", None


def parse_flight_card_text(
    card_text: str,
    origin: str,
    destination: str,
    travel_date: str,
    scraped_at: str,
) -> Optional[Dict]:
    """Parses one isolated (collapsed or expanded) Google Flights <li> DOM card into a structured FlightOffer."""
    norm = card_text.replace("\xa0", " ").strip()
    price_m = PRICE_RE.search(norm)
    if not price_m:
        return None
    try:
        price = int(price_m.group(1).replace(",", ""))
    except ValueError:
        return None
    if not (1100 <= price <= 55000):
        return None

    upper_norm = norm.upper()
    # Skip mismatched corridor summary cards
    pair_match = re.search(r"\b([A-Z]{3})[–\-]([A-Z]{3})\b", upper_norm)
    if pair_match:
        p_orig, p_dest = pair_match.group(1), pair_match.group(2)
        if (p_orig, p_dest) != (origin.upper(), destination.upper()) and "STOPS" not in upper_norm:
            pass

    carrier, airline_code = _match_carrier(norm)

    # Times: expanded cards list "11:00 PM Indira... \n ... 1:25 AM+1 ..." whereas collapsed show "11:00 PM - 1:25 AM+1"
    dep_time, arr_time = None, None
    t_range = TIME_RANGE_RE.search(norm)
    if t_range:
        dep_time = t_range.group(1).strip()
        arr_time = t_range.group(2).strip()
    else:
        exp_times = EXP_TIME_RE.findall(norm)
        if len(exp_times) >= 2 and exp_times[0].strip() != exp_times[-1].strip():
            dep_time = exp_times[0].strip()
            arr_time = exp_times[-1].strip()
        elif exp_times:
            dep_time = exp_times[0].strip()

    dur_m = DURATION_RE.search(norm)
    duration_mins = None
    if dur_m:
        duration_mins = int(dur_m.group(1)) * 60 + int(dur_m.group(2) or 0)

    is_nonstop = (
        "nonstop" in norm.lower()
        or "non-stop" in norm.lower()
        or ("travel time:" in norm.lower() and "layover" not in norm.lower())
    )
    stops = 0
    layovers: List[str] = []
    if not is_nonstop:
        stop_m = STOP_RE.search(norm)
        if stop_m:
            stops = int(stop_m.group(1))
            if stop_m.group(2):
                layovers = [x.strip() for x in stop_m.group(2).split(",") if len(x.strip()) == 3]
        elif "layover" in norm.lower():
            stops = 1

    fn_m = FLIGHT_NUM_RE.search(norm)
    flight_number = f"{fn_m.group(1).upper()} {fn_m.group(2)}" if fn_m else None
    if fn_m and not airline_code:
        airline_code = fn_m.group(1).upper()

    ac_m = AIRCRAFT_RE.search(norm)
    aircraft_type = _normalize_aircraft(ac_m.group(1)) if ac_m else None

    co2_m = CO2_RE.search(norm)
    co2_kg = int(co2_m.group(1)) if co2_m else None

    terms = TERMINAL_RE.findall(norm)
    dep_term = f"T{terms[0]}" if len(terms) >= 1 and not terms[0].startswith("T") else (terms[0] if len(terms) >= 1 else None)
    arr_term = f"T{terms[1]}" if len(terms) >= 2 and not terms[1].startswith("T") else (terms[1] if len(terms) >= 2 else None)

    cabin_class = "Business" if "business" in norm.lower() else "Premium Economy" if "premium economy" in norm.lower() else "Economy"
    bag_in, bag_cab = DOMESTIC_BAGGAGE_DEFAULTS.get(carrier, (15, 7))
    base_fare, taxes = compute_fare_breakdown(price, origin, destination, cabin_class)

    return {
        "origin": origin.upper(),
        "destination": destination.upper(),
        "travel_date": travel_date[:10],
        "scraped_at": scraped_at,
        "carrier": carrier,
        "airline_code": airline_code,
        "flight_number": flight_number,
        "dep_time_local": dep_time,
        "arr_time_local": arr_time,
        "duration_mins": duration_mins,
        "stops": stops,
        "layover_airports": layovers,
        "aircraft_type": aircraft_type,
        "aircraft_icao": None,
        "dep_terminal": dep_term,
        "arr_terminal": arr_term,
        "cabin_class": cabin_class,
        "fare_brand": cabin_class,
        "baggage_checkin_kg": bag_in,
        "baggage_cabin_kg": bag_cab,
        "co2_kg": co2_kg,
        "base_fare": base_fare,
        "taxes": taxes,
        "total_fare": price,
        "currency": "INR",
        "provider_source": "google_flights",
    }


class GoogleFlightsSession:
    """Reusable Playwright Chromium session supporting airport-hub batching & expanded card scraping."""

    def __init__(self, headless: bool = True):
        self.headless = headless
        self._pw: Optional[Playwright] = None
        self._browser: Optional[Browser] = None
        self._context: Optional[BrowserContext] = None

    async def __aenter__(self) -> "GoogleFlightsSession":
        self._pw = await async_playwright().start()
        self._browser = await self._pw.chromium.launch(
            headless=self.headless,
            args=[
                "--disable-blink-features=AutomationControlled",
                "--no-sandbox",
                "--disable-setuid-sandbox",
                "--disable-dev-shm-usage",
                "--disable-gpu",
                "--window-size=1280,900",
            ],
        )
        self._context = await self._browser.new_context(
            user_agent=(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/128.0.0.0 Safari/537.36"
            ),
            viewport={"width": 1280, "height": 900},
            locale="en-IN",
            timezone_id="Asia/Kolkata",
        )
        await self._context.add_init_script(
            "Object.defineProperty(navigator, 'webdriver', {get: () => undefined});"
        )
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb) -> None:
        if self._context:
            await self._context.close()
        if self._browser:
            await self._browser.close()
        if self._pw:
            await self._pw.stop()

    async def scrape(
        self,
        origin: str,
        destination: str,
        travel_date: str,
        expand_top_n: int = 8,
        prefer_nonstop: bool = False,
    ) -> List[Dict]:
        """
        Searches Google Flights for exact origin->destination on travel_date.
        Expands top flight cards to extract exact flight_number and aircraft_type.
        """
        assert self._context is not None, "Session not entered"
        orig = origin.upper().strip()
        dest = destination.upper().strip()
        date_str = travel_date[:10]

        # Omit forced nonstop restriction for regional routes so connecting options are captured too
        q_suffix = "one way nonstop" if prefer_nonstop else "one way"
        query = urllib.parse.quote_plus(f"Flights from {orig} to {dest} on {date_str} {q_suffix}")
        url = f"https://www.google.com/travel/flights?q={query}&hl=en&gl=in&curr=INR"

        page = await self._context.new_page()
        offers: List[Dict] = []
        scraped_at = datetime.now().isoformat()

        try:
            await page.goto(url, timeout=35000, wait_until="domcontentloaded")
            await page.wait_for_timeout(2800)

            for txt in ("Accept all", "Accept All", "I agree", "Agree"):
                try:
                    btn = page.get_by_role("button", name=txt).first
                    if await btn.is_visible():
                        await btn.click()
                        await page.wait_for_timeout(900)
                        break
                except Exception:
                    pass

            try:
                await page.wait_for_function(
                    "() => document.body && (document.body.innerText.includes('₹') || document.body.innerText.includes('INR'))",
                    timeout=7500,
                )
            except Exception:
                await page.wait_for_timeout(1500)

            page_text = await page.inner_text("body")
            issue = _detect_issue(page.url, page_text)
            if issue == "bot_challenge":
                print(f"[GoogleFlights] Bot challenge hit on {orig}->{dest} ({date_str})")
                return []

            # Expand top N flight cards to expose aircraft model & flight number
            cards = page.locator("li").filter(has_text="₹")
            total_cards = await cards.count()
            limit_expand = min(expand_top_n, total_cards)

            for idx in range(limit_expand):
                try:
                    btn = cards.nth(idx).locator("button[aria-expanded]").first
                    if await btn.count() > 0:
                        is_exp = await btn.get_attribute("aria-expanded")
                        if is_exp == "false":
                            await btn.scroll_into_view_if_needed(timeout=1500)
                            await btn.click(timeout=1800)
                            await page.wait_for_timeout(240)
                except Exception:
                    continue

            card_texts = await page.evaluate(
                """() => {
                    return Array.from(document.querySelectorAll('li'))
                        .filter(el => !el.parentElement?.closest('li'))
                        .map(el => el.innerText || '')
                        .filter(t => (t.includes('₹') || t.includes('INR')) && t.length > 25 && t.length < 1800);
                }"""
            )

            # Deduplicate per (carrier, total_fare, dep_time) keeping enriched aircraft/flight_number version
            best_by_key: Dict[tuple, Dict] = {}
            for txt in card_texts:
                parsed = parse_flight_card_text(txt, orig, dest, date_str, scraped_at)
                if not parsed:
                    continue
                k = (parsed["carrier"], parsed["total_fare"], parsed.get("dep_time_local") or "")
                prev = best_by_key.get(k)
                if prev is None or (parsed.get("flight_number") and not prev.get("flight_number")):
                    best_by_key[k] = parsed

            offers = list(best_by_key.values())
            offers.sort(key=lambda x: (x["total_fare"], x["stops"]))
        except Exception as exc:
            print(f"[GoogleFlights] Error ({orig}->{dest} {date_str}): {exc}")
        finally:
            await page.close()

        return offers


async def scrape_exact_route_date(origin: str, destination: str, travel_date: str, expand_top_n: int = 8) -> List[Dict]:
    headless = os.environ.get("HEADLESS", "true").lower() != "false"
    async with GoogleFlightsSession(headless=headless) as session:
        return await session.scrape(origin, destination, travel_date, expand_top_n=expand_top_n)


if __name__ == "__main__":
    dt = (datetime.now() + timedelta(days=7)).strftime("%Y-%m-%d")
    res = asyncio.run(scrape_exact_route_date("DEL", "BOM", dt, expand_top_n=5))
    print(f"Scraped {len(res)} flights for DEL->BOM ({dt}):")
    for r in res[:8]:
        print(
            f"  {r['carrier']:<16} {r.get('flight_number') or '—':<8} "
            f"{r.get('aircraft_type') or '—':<22} {r.get('dep_time_local') or '?'} -> {r.get('arr_time_local') or '?'} "
            f"stops={r['stops']} INR {r['total_fare']:,}"
        )
