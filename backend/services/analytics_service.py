"""Full-dataset statistical analytics service powered by paginated Supabase data."""

from __future__ import annotations

import math
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from backend.core.cache import shared_cache
from backend.core.config import settings
from backend.services.supabase_client import (
    fetch_all_raw_fares,
    fetch_daily_index_all,
    get_latest_index_cloud,
)
from pipelines.index_engine.backtest import load_dgca_data, run_backtest
from pipelines.routes_catalog import (
    ALL_ROUTES,
    CORE_ROUTE_KEYS,
    ROUTES,
    compute_fare_breakdown,
    get_route_config,
    route_distance_km,
)

DOW_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

FESTIVAL_CALENDAR = [
    {"name": "Diwali",     "window": "Oct-Nov", "surge": 38, "routes": ["DEL-BOM", "DEL-BLR", "BOM-BLR"], "impact": "Very High"},
    {"name": "New Year",   "window": "Dec-Jan", "surge": 35, "routes": ["DEL-GOI", "BOM-GOI", "DEL-BOM"], "impact": "Very High"},
    {"name": "Durga Puja", "window": "Oct",     "surge": 33, "routes": ["DEL-CCU", "BOM-CCU", "CCU-BOM"], "impact": "High"},
    {"name": "Christmas",  "window": "Dec 25",  "surge": 29, "routes": ["DEL-GOI", "BOM-GOI", "DEL-COK"], "impact": "High"},
    {"name": "Holi",       "window": "Mar",     "surge": 26, "routes": ["DEL-BOM", "DEL-CCU", "DEL-JAI"], "impact": "High"},
    {"name": "Eid",        "window": "Mar-Apr", "surge": 21, "routes": ["DEL-BOM", "DEL-HYD", "BOM-HYD"], "impact": "Medium"},
    {"name": "Onam",       "window": "Aug-Sep", "surge": 19, "routes": ["DEL-COK", "BLR-COK", "BOM-COK"], "impact": "Medium"},
    {"name": "Pongal",     "window": "Jan 14",  "surge": 17, "routes": ["MAA-DEL", "MAA-BOM", "BLR-MAA"], "impact": "Medium"},
]


def _parse_dt(iso_str: str) -> Optional[datetime]:
    if not iso_str:
        return None
    try:
        return datetime.fromisoformat(iso_str.replace("Z", "+00:00")).replace(tzinfo=None)
    except Exception:
        return None


def _pearson(xs: List[float], ys: List[float]) -> Optional[float]:
    if len(xs) < 3 or len(xs) != len(ys):
        return None
    mx = sum(xs) / len(xs)
    my = sum(ys) / len(ys)
    num = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    dx = math.sqrt(sum((x - mx) ** 2 for x in xs))
    dy = math.sqrt(sum((y - my) ** 2 for y in ys))
    if dx == 0 or dy == 0:
        return None
    return round(num / (dx * dy), 2)


def compute_dow_multipliers(rows: Optional[List[Dict[str, Any]]] = None) -> List[Dict[str, Any]]:
    """Computes genuine Day-of-Week fare multipliers from travel_date across clean fares."""
    fares = rows if rows is not None else fetch_all_raw_fares(clean_only=True)
    buckets: Dict[int, List[float]] = {i: [] for i in range(7)}

    for r in fares:
        td = r.get("travel_date")
        bf = r.get("base_fare")
        if not td or not bf:
            continue
        try:
            dow = datetime.strptime(td[:10], "%Y-%m-%d").weekday()
            buckets[dow].append(float(bf))
        except Exception:
            continue

    all_vals = [v for vals in buckets.values() for v in vals]
    overall_avg = (sum(all_vals) / len(all_vals)) if all_vals else 3500.0

    result = []
    for idx, name in enumerate(DOW_NAMES):
        vals = buckets[idx]
        avg_v = (sum(vals) / len(vals)) if vals else overall_avg
        factor = round(avg_v / overall_avg, 3) if overall_avg else 1.0
        result.append(
            {
                "day": name,
                "weekday": idx,
                "factor": factor,
                "avg_fare": round(avg_v),
                "samples": len(vals),
                "cheap": factor < 1.0,
            }
        )
    return result


def compute_route_heatmap(include_extended: bool = True) -> List[Dict[str, Any]]:
    """
    Computes route averages & 7-day trend using full paginated Supabase data.
    Never mixes noise rows or truncates at 1,000 records.
    """
    def _compute() -> List[Dict[str, Any]]:
        rows = fetch_all_raw_fares(clean_only=True)
        if not rows:
            return []

        # Separate real live scrapes from historical baseline so averages remain coherent
        live_rows = [r for r in rows if (r.get("source") or "") != "simulated"]
        live_routes = {f"{r['origin']}-{r['destination']}" for r in live_rows}
        use_live_only = len(live_routes) >= 4 and len(live_rows) >= 60

        pool = live_rows if use_live_only else rows
        parsed_dates = [_parse_dt(r.get("scraped_at", "")) for r in pool]
        valid_dts = [d for d in parsed_dates if d is not None]
        anchor_dt = max(valid_dts) if valid_dts else datetime.now()

        c_recent = anchor_dt - timedelta(days=7)
        c_prev = anchor_dt - timedelta(days=14)

        recent_map: Dict[str, List[float]] = {}
        prev_map: Dict[str, List[float]] = {}
        all_route_map: Dict[str, List[float]] = {}
        sample_count_map: Dict[str, int] = {}
        last_scraped_map: Dict[str, str] = {}

        for r, dt in zip(pool, parsed_dates):
            key = f"{r['origin']}-{r['destination']}"
            bf = float(r["base_fare"])
            all_route_map.setdefault(key, []).append(bf)
            sample_count_map[key] = sample_count_map.get(key, 0) + 1
            if key not in last_scraped_map and r.get("scraped_at"):
                last_scraped_map[key] = r["scraped_at"]
            if dt is None:
                continue
            if dt >= c_recent:
                recent_map.setdefault(key, []).append(bf)
            elif dt >= c_prev:
                prev_map.setdefault(key, []).append(bf)

        # Fallback historical comparison map across all rows if live-only lacks a 14d history window
        hist_recent: Dict[str, List[float]] = {}
        hist_prev: Dict[str, List[float]] = {}
        if not prev_map:
            all_dts = [_parse_dt(r.get("scraped_at", "")) for r in rows]
            h_anchor = max([d for d in all_dts if d is not None] or [datetime.now()])
            h_c1 = h_anchor - timedelta(days=7)
            h_c2 = h_anchor - timedelta(days=14)
            for r, dt in zip(rows, all_dts):
                if not dt:
                    continue
                key = f"{r['origin']}-{r['destination']}"
                if dt >= h_c1:
                    hist_recent.setdefault(key, []).append(float(r["base_fare"]))
                elif dt >= h_c2:
                    hist_prev.setdefault(key, []).append(float(r["base_fare"]))

        target_routes = ALL_ROUTES if include_extended else ROUTES
        heatmap: List[Dict[str, Any]] = []

        for route in target_routes:
            key = f"{route['origin']}-{route['destination']}"
            rec = recent_map.get(key) or all_route_map.get(key)
            prv = prev_map.get(key) or hist_prev.get(key)

            if rec:
                curr_avg = round(sum(rec) / len(rec))
                prev_avg = round(sum(prv) / len(prv)) if prv else round(route.get("base_fare", curr_avg))
                origin_tag = "live" if key in live_routes and use_live_only else "historical"
                samples = sample_count_map.get(key, len(rec))
            else:
                curr_avg = round(route.get("base_fare", 3500))
                prev_avg = curr_avg
                origin_tag = "network_estimate"
                samples = 0

            change_pct = round(((curr_avg - prev_avg) / prev_avg) * 100.0, 1) if prev_avg > 0 else 0.0
            dist = route_distance_km(route["origin"], route["destination"])

            heatmap.append(
                {
                    "route": key,
                    "name": route["name"],
                    "origin": route["origin"],
                    "destination": route["destination"],
                    "region": route.get("region", "India"),
                    "weight": route["weight"],
                    "in_cpi_basket": key in CORE_ROUTE_KEYS,
                    "distance_km": dist,
                    "fare_per_km": round(curr_avg / max(dist, 1), 2),
                    "avg_fare": curr_avg,
                    "prev_fare": prev_avg,
                    "change_pct": change_pct,
                    "trend": "up" if change_pct > 0 else "down" if change_pct < 0 else "flat",
                    "sample_count": samples,
                    "data_origin": origin_tag,
                    "last_scraped": last_scraped_map.get(key),
                }
            )

        heatmap.sort(key=lambda x: (not x["in_cpi_basket"], -x["weight"]))
        return heatmap

    return shared_cache.get_or_compute(
        f"analytics:heatmap:{include_extended}", _compute, ttl=settings.cache_ttl_seconds
    )


def get_route_detail_analytics(origin: str, destination: str) -> Optional[Dict[str, Any]]:
    """
    Comprehensive route analytics computed from actual stored fares + deterministic DOW calendar.
    Supports both core 8 routes and extended 12 routes.
    """
    orig = origin.upper()
    dest = destination.upper()
    route_cfg = get_route_config(orig, dest)
    if not route_cfg:
        return None

    rows = fetch_all_raw_fares(origin=orig, destination=dest, clean_only=True)
    # Prefer live scrapes if >= 10 exist on this sector, while keeping full history for curves
    live_rows = [r for r in rows if (r.get("source") or "") != "simulated"]

    windows: Dict[int, List[float]] = {}
    for r in rows:
        adv = r.get("advance_days")
        if adv is None or not r.get("base_fare"):
            continue
        windows.setdefault(int(adv), []).append(float(r["base_fare"]))

    lead_curve: List[Dict[str, Any]] = []
    if windows:
        for adv in sorted(windows.keys()):
            vals = windows[adv]
            s_vals = sorted(vals)
            median_v = s_vals[len(s_vals) // 2]
            lead_curve.append(
                {
                    "advance_days": adv,
                    "avg_fare": round(sum(vals) / len(vals)),
                    "median_fare": round(median_v),
                    "min_fare": round(min(vals)),
                    "max_fare": round(max(vals)),
                    "sample_count": len(vals),
                }
            )
    else:
        base_f = float(route_cfg.get("base_fare", 3800))
        for adv, factor in [(1, 1.32), (7, 1.08), (15, 0.94), (30, 0.87), (45, 0.85)]:
            avg_v = round(base_f * factor)
            lead_curve.append(
                {
                    "advance_days": adv,
                    "avg_fare": avg_v,
                    "median_fare": avg_v,
                    "min_fare": round(avg_v * 0.78),
                    "max_fare": round(avg_v * 1.30),
                    "sample_count": 0,
                }
            )

    # Carrier summary from real records (prefer live if available)
    carrier_pool = live_rows if len(live_rows) >= 5 else rows
    carrier_map: Dict[str, List[float]] = {}
    for r in carrier_pool:
        c = (r.get("carrier") or "Domestic Airline").strip()
        if c.lower() in {"multiple", "unknown"}:
            continue
        carrier_map.setdefault(c, []).append(float(r["base_fare"]))

    total_carrier_samples = sum(len(v) for v in carrier_map.values()) or 1
    carrier_summary = [
        {
            "carrier": c,
            "avg_fare": round(sum(vals) / len(vals)),
            "min_fare": round(min(vals)),
            "max_fare": round(max(vals)),
            "count": len(vals),
            "share_pct": round((len(vals) / total_carrier_samples) * 100.0, 1),
        }
        for c, vals in carrier_map.items()
    ]
    carrier_summary.sort(key=lambda x: x["avg_fare"])

    # Daily historical trend for this route (last 30 distinct scrape days)
    daily_map: Dict[str, List[float]] = {}
    for r in rows:
        dt = (r.get("scraped_at") or "")[:10]
        if len(dt) == 10:
            daily_map.setdefault(dt, []).append(float(r["base_fare"]))
    daily_history = [
        {"date": dt, "avg_fare": round(sum(vals) / len(vals)), "samples": len(vals)}
        for dt, vals in sorted(daily_map.items())[-30:]
    ]

    # Deterministic 45-day price calendar built from actual lead curve + real DOW multipliers
    dow_list = compute_dow_multipliers()
    dow_factor_map = {d["weekday"]: d["factor"] for d in dow_list}
    curve_lookup = {c["advance_days"]: c["avg_fare"] for c in lead_curve}

    def _interp_fare(adv: int) -> float:
        pts = sorted(curve_lookup.items())
        if not pts:
            return float(route_cfg.get("base_fare", 3800))
        if adv <= pts[0][0]:
            return float(pts[0][1])
        if adv >= pts[-1][0]:
            return float(pts[-1][1])
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            if x0 <= adv <= x1:
                t = (adv - x0) / max(x1 - x0, 1)
                return y0 + t * (y1 - y0)
        return float(pts[0][1])

    today = datetime.now().date()
    price_calendar = []
    # Also attach any real scraped fares matching future travel_date
    exact_future: Dict[str, List[float]] = {}
    for r in live_rows:
        td = (r.get("travel_date") or "")[:10]
        if td:
            exact_future.setdefault(td, []).append(float(r["base_fare"]))

    raw_cal_fares: List[int] = []
    for adv in range(1, 46):
        dt = today + timedelta(days=adv)
        dt_str = dt.isoformat()
        if dt_str in exact_future:
            est = round(sum(exact_future[dt_str]) / len(exact_future[dt_str]))
            origin_kind = "live"
        else:
            est = round(_interp_fare(adv) * dow_factor_map.get(dt.weekday(), 1.0))
            origin_kind = "model_from_history"
        raw_cal_fares.append(est)
        price_calendar.append(
            {
                "date": dt_str,
                "display": dt.strftime("%d %b"),
                "day": DOW_NAMES[dt.weekday()],
                "advance": adv,
                "fare": est,
                "is_weekend": dt.weekday() >= 5,
                "origin_kind": origin_kind,
            }
        )

    med_cal = sorted(raw_cal_fares)[len(raw_cal_fares) // 2] if raw_cal_fares else 3800
    for cell in price_calendar:
        cell["is_cheap"] = cell["fare"] <= round(med_cal * 0.94)

    dist_km = route_distance_km(orig, dest)
    return {
        "route": f"{orig}-{dest}",
        "name": route_cfg["name"],
        "origin": orig,
        "destination": dest,
        "region": route_cfg.get("region", "India"),
        "weight": route_cfg["weight"],
        "in_cpi_basket": f"{orig}-{dest}" in CORE_ROUTE_KEYS,
        "distance_km": dist_km,
        "lead_time_curve": lead_curve,
        "carrier_summary": carrier_summary,
        "daily_history": daily_history,
        "price_calendar": price_calendar,
        "recent_fares": (live_rows or rows)[:25],
        "recent_count": len(rows),
        "live_count": len(live_rows),
        "data_origin": "live" if live_rows else ("historical" if rows else "network_estimate"),
    }


def get_full_analytics_payload() -> Dict[str, Any]:
    """Computes full analytics suite from all Supabase rows (cached)."""
    def _build() -> Dict[str, Any]:
        rows = fetch_all_raw_fares(clean_only=True)
        heatmap = compute_route_heatmap(include_extended=True)
        dow = compute_dow_multipliers(rows)

        # Advance window summary across entire dataset
        win_map: Dict[int, List[float]] = {}
        for r in rows:
            adv = r.get("advance_days")
            if adv is not None and r.get("base_fare"):
                win_map.setdefault(int(adv), []).append(float(r["base_fare"]))

        t1_avg = (sum(win_map[1]) / len(win_map[1])) if win_map.get(1) else None
        window_summary = []
        for adv in sorted(win_map.keys()):
            vals = win_map[adv]
            avg_v = sum(vals) / len(vals)
            saving_pct = (
                round(((t1_avg - avg_v) / t1_avg) * 100.0, 1)
                if t1_avg and t1_avg > 0
                else 0.0
            )
            window_summary.append(
                {
                    "advance_days": adv,
                    "window": f"T+{adv}",
                    "avg_fare": round(avg_v),
                    "min_fare": round(min(vals)),
                    "max_fare": round(max(vals)),
                    "count": len(vals),
                    "saving_pct": max(0.0, saving_pct),
                }
            )

        # Cross-route correlation computed from actual daily T+7 route averages
        daily_route: Dict[str, Dict[str, List[float]]] = {}
        for r in rows:
            if r.get("advance_days") != 7:
                continue
            dt = (r.get("scraped_at") or "")[:10]
            key = f"{r['origin']}-{r['destination']}"
            daily_route.setdefault(key, {}).setdefault(dt, []).append(float(r["base_fare"]))

        daily_avg_series: Dict[str, Dict[str, float]] = {
            rt: {dt: sum(vals) / len(vals) for dt, vals in dt_map.items()}
            for rt, dt_map in daily_route.items()
        }

        fare_lookup = {h["route"]: h for h in heatmap}
        core_keys = [f"{r['origin']}-{r['destination']}" for r in ROUTES]
        correlations = []
        for i, r1 in enumerate(core_keys):
            for r2 in core_keys[i + 1 :]:
                s1 = daily_avg_series.get(r1, {})
                s2 = daily_avg_series.get(r2, {})
                common = sorted(set(s1.keys()) & set(s2.keys()))
                corr = _pearson([s1[d] for d in common], [s2[d] for d in common])
                if corr is None:
                    corr = 0.0
                correlations.append(
                    {
                        "route1": r1,
                        "route2": r2,
                        "correlation": corr,
                        "x": fare_lookup.get(r1, {}).get("avg_fare", 3500),
                        "y": fare_lookup.get(r2, {}).get("avg_fare", 3500),
                        "z": abs(fare_lookup.get(r1, {}).get("change_pct", 2)) + 2,
                        "overlap_days": len(common),
                    }
                )
        correlations.sort(key=lambda c: abs(c["correlation"]), reverse=True)

        # Monthly seasonal profile built from DGCA reference + live index
        dgca = load_dgca_data() or {}
        monthly_pattern = []
        dgca_list = dgca.get("data", [])
        if dgca_list:
            base_r = dgca_list[0]["routes"]
            for m in dgca_list:
                w_sum, w_tot = 0.0, 0.0
                for rt in ROUTES:
                    k = f"{rt['origin']}-{rt['destination']}"
                    if m["routes"].get(k) and base_r.get(k):
                        w_sum += rt["weight"] * (m["routes"][k] / base_r[k]) * 100.0
                        w_tot += rt["weight"]
                idx_v = round(w_sum / w_tot, 1) if w_tot else 100.0
                demand = "Very High" if idx_v >= 112 else "High" if idx_v >= 106 else "Medium" if idx_v >= 100 else "Low"
                monthly_pattern.append(
                    {"month": m["month"], "index": idx_v, "demand": demand}
                )

        return {
            "total_records": len(rows),
            "dow_pattern": dow,
            "window_summary": window_summary,
            "route_correlations": correlations,
            "monthly_pattern": monthly_pattern,
            "festivals": FESTIVAL_CALENDAR,
            "route_fares": {h["route"]: h["avg_fare"] for h in heatmap},
        }

    return shared_cache.get_or_compute(
        "analytics:full", _build, ttl=settings.cache_ttl_seconds
    )
