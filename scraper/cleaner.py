"""Data cleaning, tax decomposition, and IQR outlier detection for scraped fares."""

from __future__ import annotations

from datetime import datetime
from typing import Dict, List

from scraper.routes import compute_fare_breakdown, get_route_bounds


def _iqr_limits(values: List[int]) -> tuple[float, float] | None:
    """Computes Tukey fence limits [Q1 - 2*IQR, Q3 + 2*IQR] for small samples."""
    if len(values) < 5:
        return None
    s = sorted(values)
    n = len(s)
    q1 = s[n // 4]
    q3 = s[(3 * n) // 4]
    iqr = max(q3 - q1, 250)  # minimum spread guard to prevent narrow-sample false flags
    return (q1 - 2.0 * iqr, q3 + 2.0 * iqr)


def clean_fares(fares: List[Dict], origin: str, destination: str) -> List[Dict]:
    """
    Validates, deduplicates, decomposes taxes, and flags statistical outliers.
    """
    if not fares:
        return []

    bounds = get_route_bounds(origin, destination)
    deduped: List[Dict] = []
    seen_keys = set()
    removed = 0

    for raw in fares:
        total = raw.get("total_fare")
        if total is None or not isinstance(total, (int, float)) or total <= 0:
            removed += 1
            continue

        total_int = round(float(total))
        carrier = (raw.get("carrier") or "Unknown").strip()
        travel_date = raw.get("travel_date")
        fare_class = raw.get("fare_class") or "Economy"

        dedup_key = (carrier.lower(), travel_date, total_int, raw.get("departure_time"))
        if dedup_key in seen_keys:
            removed += 1
            continue
        seen_keys.add(dedup_key)

        base_fare = raw.get("base_fare")
        taxes = raw.get("taxes")
        if not base_fare or taxes is None:
            base_fare, taxes = compute_fare_breakdown(total_int, origin, destination, fare_class)

        item = {
            **raw,
            "origin": origin.upper(),
            "destination": destination.upper(),
            "carrier": carrier,
            "total_fare": total_int,
            "base_fare": round(float(base_fare)),
            "taxes": round(float(taxes)),
            "currency": raw.get("currency", "INR"),
            "fare_class": fare_class,
            "scraped_at": raw.get("scraped_at") or datetime.now().isoformat(),
        }
        deduped.append(item)

    in_bound_bases = [
        f["base_fare"]
        for f in deduped
        if bounds["min"] <= f["base_fare"] <= bounds["max"]
    ]
    iqr_fence = _iqr_limits(in_bound_bases)

    outliers = 0
    for f in deduped:
        base = f["base_fare"]
        out_of_bounds = base < bounds["min"] or base > bounds["max"]
        out_of_iqr = bool(iqr_fence and (base < iqr_fence[0] or base > iqr_fence[1]))
        is_outlier = 1 if (out_of_bounds or out_of_iqr) else 0
        f["is_outlier"] = is_outlier
        if is_outlier:
            outliers += 1

    print(
        f"[Cleaner] {origin.upper()}->{destination.upper()}: "
        f"{len(fares)} raw -> {len(deduped)} clean "
        f"({removed} removed, {outliers} outliers flagged)"
    )
    return deduped


if __name__ == "__main__":
    sample = [
        {"carrier": "IndiGo", "travel_date": "2026-12-10", "total_fare": 4500},
        {"carrier": "IndiGo", "travel_date": "2026-12-10", "total_fare": 4500},
        {"carrier": "Air India", "travel_date": "2026-12-10", "total_fare": 4850},
        {"carrier": "Test", "travel_date": "2026-12-10", "total_fare": 500},
        {"carrier": "Bad", "travel_date": "2026-12-10", "total_fare": None},
    ]
    cleaned = clean_fares(sample, "DEL", "BOM")
    for row in cleaned:
        print(row["carrier"], row["total_fare"], row["base_fare"], row["taxes"], "outlier=", row["is_outlier"])
