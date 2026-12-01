"""Google Flights scraper using isolated DOM <li> card extraction and shared Playwright context."""

from __future__ import annotations

import asyncio
import os
import re
import urllib.parse
from datetime import datetime, timedelta
from typing import Dict, List, Optional

from playwright.async_api import Browser, BrowserContext, Playwright, async_playwright

from scraper.routes import compute_fare_breakdown

CARRIERS_LIST = [
    "Air India Express",
    "Alliance Air",
    "Akasa Air",
    "IndiGo",
    "Air India",
    "SpiceJet",
    "Vistara",
    "Star Air",
]

PRICE_RE = re.compile(r"(?:₹|INR)\s*([0-9,]+)")
TIME_RANGE_RE = re.compile(r"(\d{1,2}:\d{2}\s*(?:AM|PM)?)\s*[–\-]\s*(\d{1,2}:\d{2}\s*(?:AM|PM)?(?:\+\d)?)", re.IGNORECASE)
DURATION_RE = re.compile(r"\b(\d+\s*hr(?:\s*\d+\s*min)?)\b", re.IGNORECASE)


def _detect_block_or_explore(page_url: str, page_text: str) -> Optional[str]:
    lower = page_text.lower()
    if "unusual traffic" in lower or "recaptcha" in lower or "/sorry/" in page_url:
        return "bot_challenge"
    if "before you continue to google" in lower or "consent.google.com" in page_url:
        return "consent_wall"
    if "where to?" in lower and "explore" in lower and "departing flights" not in lower:
        return "explore_redirect"
    return None


def _match_carrier(card_text: str) -> str:
    lower = card_text.lower()
    for c in CARRIERS_LIST:
        if c.lower() in lower:
            return c
    return "Domestic Airline"


def _parse_card_texts(
    card_texts: List[str],
    origin: str,
    destination: str,
    travel_date: str,
    prefer_nonstop: bool = True,
) -> List[Dict]:
    """Parses each isolated <li> card independently to prevent cross-flight price bleed."""
    scraped_at = datetime.now().isoformat()
    nonstop_fares: List[Dict] = []
    connecting_fares: List[Dict] = []
    seen = set()

    for card in card_texts:
        price_m = PRICE_RE.search(card)
        if not price_m:
            continue
        try:
            price = int(price_m.group(1).replace(",", "").strip())
        except ValueError:
            continue
        if not (1400 <= price <= 50000):
            continue

        # Verify card belongs to requested corridor when route tag appears
        upper_card = card.upper()
        if "–" in upper_card and f"{origin}–{destination}" not in upper_card and f"{origin}-{destination}" not in upper_card:
            # Allow if no airport pair line is present, skip mismatched airport pair lines
            if re.search(r"\b[A-Z]{3}[–\-][A-Z]{3}\b", upper_card):
                continue

        carrier = _match_carrier(card)
        is_nonstop = "nonstop" in card.lower() or "non-stop" in card.lower()
        stops = 0 if is_nonstop else 1

        times_m = TIME_RANGE_RE.search(card)
        dep_time = times_m.group(1).strip() if times_m else None
        arr_time = times_m.group(2).strip() if times_m else None
        dur_m = DURATION_RE.search(card)
        duration = dur_m.group(1) if dur_m else None

        dedup_key = (carrier, price, dep_time, stops)
        if dedup_key in seen:
            continue
        seen.add(dedup_key)

        base_fare, taxes = compute_fare_breakdown(price, origin, destination, "Economy")
        record = {
            "carrier": carrier,
            "origin": origin,
            "destination": destination,
            "travel_date": travel_date,
            "scraped_at": scraped_at,
            "total_fare": price,
            "base_fare": base_fare,
            "taxes": taxes,
            "currency": "INR",
            "fare_class": "Economy",
            "source": "google_flights",
            "departure_time": dep_time,
            "arrival_time": arr_time,
            "duration": duration,
            "stops": stops,
        }
        if is_nonstop:
            nonstop_fares.append(record)
        else:
            connecting_fares.append(record)

    selected = nonstop_fares if (prefer_nonstop and len(nonstop_fares) >= 3) else (nonstop_fares + connecting_fares)
    selected.sort(key=lambda x: x["total_fare"])
    return selected


class GoogleFlightsSession:
    """Reusable Playwright Chromium session to scrape multiple routes reliably and fast."""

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
                "--window-size=1280,800",
            ],
        )
        self._context = await self._browser.new_context(
            user_agent=(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/126.0.0.0 Safari/537.36"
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

    async def scrape(self, origin: str, destination: str, travel_date: str) -> List[Dict]:
        assert self._context is not None, "Session not entered"
        origin = origin.upper().strip()
        destination = destination.upper().strip()
        query = f"Flights from {origin} to {destination} on {travel_date} one way nonstop"
        encoded_query = urllib.parse.quote_plus(query)
        search_url = (
            f"https://www.google.com/travel/flights?q={encoded_query}&hl=en&gl=in&curr=INR"
        )

        print(f"\n[GoogleFlights] Searching {origin} -> {destination} on {travel_date}")
        page = await self._context.new_page()
        fares: List[Dict] = []

        try:
            await page.goto(search_url, timeout=35000, wait_until="domcontentloaded")
            await page.wait_for_timeout(3200)

            for txt in ["Accept all", "Accept All", "I agree", "Agree", "Got it"]:
                try:
                    btn = page.get_by_role("button", name=txt).first
                    if await btn.is_visible():
                        await btn.click()
                        await page.wait_for_timeout(1000)
                        break
                except Exception:
                    pass

            try:
                await page.wait_for_function(
                    "() => document.body && (document.body.innerText.includes('₹') || document.body.innerText.includes('INR'))",
                    timeout=7500,
                )
            except Exception:
                await page.wait_for_timeout(2000)

            await page.evaluate("window.scrollBy(0, 650)")
            await page.wait_for_timeout(1000)

            page_text = await page.inner_text("body")
            issue = _detect_block_or_explore(page.url, page_text)
            if issue:
                print(f"[GoogleFlights] Warning for {origin}->{destination}: detected {issue}")
                if issue == "bot_challenge":
                    return []

            card_texts = await page.evaluate(
                """() => {
                    return Array.from(document.querySelectorAll('li'))
                        .map(el => el.innerText || '')
                        .filter(t => (t.includes('₹') || t.includes('INR')) && t.length > 25 && t.length < 450);
                }"""
            )
            fares = _parse_card_texts(card_texts, origin, destination, travel_date, prefer_nonstop=True)
        except Exception as exc:
            print(f"[GoogleFlights] Scrape error ({origin}->{destination} {travel_date}): {exc}")
        finally:
            await page.close()

        print(f"[GoogleFlights] Collected {len(fares)} isolated fares for {origin}->{destination} ({travel_date}).")
        return fares


async def scrape_google_flights(origin: str, destination: str, travel_date: str) -> List[Dict]:
    headless = os.environ.get("HEADLESS", "true").lower() != "false"
    async with GoogleFlightsSession(headless=headless) as session:
        return await session.scrape(origin, destination, travel_date)


if __name__ == "__main__":
    dt = (datetime.now() + timedelta(days=7)).strftime("%Y-%m-%d")
    results = asyncio.run(scrape_google_flights("DEL", "BOM", dt))
    for i, r in enumerate(results[:12], 1):
        print(
            f"  {i:2}. {r['carrier']:<18} Total INR {r['total_fare']:,} "
            f"(base {r['base_fare']:,}) stops={r.get('stops')} {r.get('departure_time') or ''}"
        )
