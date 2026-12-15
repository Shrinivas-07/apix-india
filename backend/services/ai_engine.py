"""Applied AI suite: ML Fare Oracle, Anomaly Sentinel, Grounded Copilot, and Macro Simulator."""

from __future__ import annotations

import json
import math
import re
import urllib.request
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from backend.core.config import settings
from backend.services.analytics_service import (
    compute_dow_multipliers,
    compute_route_heatmap,
    get_full_analytics_payload,
    get_route_detail_analytics,
)
from backend.services.ml_forecast_service import predict_corridor_ml
from backend.services.supabase_client import (
    fetch_all_raw_fares,
    fetch_daily_index_all,
    get_latest_index_cloud,
    get_stats_cloud,
)
from pipelines.routes_catalog import AIRPORT_DIRECTORY, ALL_ROUTES, ROUTES, get_route_config

# Festival peak windows (month, day_start, day_end, name, multiplier)
FESTIVAL_WINDOWS = [
    (1, 1, 5, "New Year Peak", 1.18),
    (1, 13, 16, "Pongal / Makar Sankranti", 1.10),
    (3, 10, 18, "Holi Travel Surge", 1.15),
    (5, 1, 31, "Summer Vacation Peak", 1.12),
    (8, 28, 9, "Onam / Ganesh Chaturthi", 1.10),
    (10, 1, 25, "Navratri / Durga Puja", 1.22),
    (11, 1, 15, "Diwali Festive Peak", 1.28),
    (12, 20, 31, "Christmas & Year-End", 1.24),
]


def _festival_boost(dt: datetime) -> tuple[float, Optional[str]]:
    m, d = dt.month, dt.day
    for fm, d1, d2, label, mult in FESTIVAL_WINDOWS:
        if m == fm and d1 <= d <= d2:
            return mult, label
    return 1.0, None


def predict_route_oracle(
    origin: str,
    destination: str,
    travel_date: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """
    Predictive 'Buy Now vs Wait' Fare Oracle using route elasticity, momentum,
    dispersion volatility, day-of-week pressure, and festival seasonality.
    """
    orig, dest = origin.upper(), destination.upper()
    detail = get_route_detail_analytics(orig, dest)
    ml_pred = None
    try:
        ml_pred = predict_corridor_ml(orig, dest, travel_date=travel_date)
    except Exception:
        ml_pred = None

    if not detail and not ml_pred:
        return None
    if not detail and ml_pred:
        pband = ml_pred["predicted_band_inr"]
        return {
            "route": ml_pred["route"],
            "name": f"{ml_pred['origin_city']} -> {ml_pred['destination_city']}",
            "travel_date": ml_pred["travel_date"],
            "days_to_departure": ml_pred["days_until_departure"],
            "action": ml_pred["action"],
            "headline": ml_pred["headline"],
            "confidence_pct": ml_pred["confidence_pct"],
            "current_expected_base_fare": pband["p50"],
            "five_day_expected_base_fare": pband["p50"] + ml_pred["expected_5d_delta_inr"],
            "expected_delta_inr": ml_pred["expected_5d_delta_inr"],
            "optimal_window_days": 15,
            "momentum_pct": 0.0,
            "volatility_pct": 9.5,
            "drivers": [
                f"10-year DGCA route demand pressure: {ml_pred['macro_dgca_forecast']['demand_pressure_score']}/100",
                f"Quantile range P10–P90: INR {pband['p10']:,} to INR {pband['p90']:,}",
            ],
            "forecast_series": [
                {"date": f["label"], "iso_date": f["date"], "advance_days": f["day_offset"], "p10": f["p10"], "p50": f["p50"], "p90": f["p90"]}
                for f in ml_pred["forecast_30d"]
            ],
            "macro_dgca_forecast": ml_pred["macro_dgca_forecast"],
        }

    curve = detail["lead_time_curve"]
    curve_map = {c["advance_days"]: c["avg_fare"] for c in curve}
    t1 = curve_map.get(1) or curve[0]["avg_fare"]
    t7 = curve_map.get(7) or t1
    t15 = curve_map.get(15) or t7
    t30 = curve_map.get(30) or t15

    # Determine target departure horizon
    today = datetime.now().date()
    if travel_date:
        try:
            td_date = datetime.strptime(travel_date[:10], "%Y-%m-%d").date()
            days_out = max(1, (td_date - today).days)
        except Exception:
            td_date = today + timedelta(days=7)
            days_out = 7
    else:
        days_out = 7
        td_date = today + timedelta(days=7)

    # Calculate recent momentum & volatility from historical series
    hist = detail.get("daily_history", [])
    momentum_pct = 0.0
    volatility_pct = 6.5
    if len(hist) >= 6:
        recent_slice = [h["avg_fare"] for h in hist[-3:]]
        prior_slice = [h["avg_fare"] for h in hist[-6:-3]]
        p_avg = sum(prior_slice) / len(prior_slice)
        r_avg = sum(recent_slice) / len(recent_slice)
        if p_avg > 0:
            momentum_pct = round(((r_avg - p_avg) / p_avg) * 100.0, 2)
        all_h = [h["avg_fare"] for h in hist]
        mean_h = sum(all_h) / len(all_h)
        if mean_h > 0:
            std_h = math.sqrt(sum((x - mean_h) ** 2 for x in all_h) / len(all_h))
            volatility_pct = round((std_h / mean_h) * 100.0, 1)

    dow_mults = {d["weekday"]: d["factor"] for d in compute_dow_multipliers()}
    dow_factor = dow_mults.get(td_date.weekday(), 1.0)
    fest_mult, fest_label = _festival_boost(datetime.combine(td_date, datetime.min.time()))

    # Interpolate current fair price vs 5-day-later expected price
    def _curve_at(d: int) -> float:
        pts = sorted(curve_map.items())
        if d <= pts[0][0]:
            return float(pts[0][1])
        if d >= pts[-1][0]:
            return float(pts[-1][1])
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            if x0 <= d <= x1:
                w = (d - x0) / max(x1 - x0, 1)
                return y0 + w * (y1 - y0)
        return float(t7)

    current_est = round(_curve_at(days_out) * dow_factor * fest_mult)
    later_days_out = max(1, days_out - 5)
    later_est = round(_curve_at(later_days_out) * dow_factor * fest_mult * (1.0 + max(-0.04, min(0.06, momentum_pct / 200.0))))
    expected_delta = later_est - current_est

    # Decision policy
    if days_out <= 10 or expected_delta > 180 or fest_mult > 1.12 or momentum_pct >= 2.5:
        action = "BUY_NOW"
        headline = f"Buy Now — fares projected to climb ₹{max(180, abs(expected_delta)):,} within 5 days"
        confidence = min(93, round(72 + min(15, abs(expected_delta) / 65) + min(6, detail["recent_count"] / 150)))
    elif days_out >= 22 and expected_delta < -120 and momentum_pct < 1.5:
        action = "WAIT"
        headline = f"Wait ~5 days — optimal booking window around T+15 to T+21 could save ~₹{abs(expected_delta):,}"
        confidence = min(88, round(66 + min(14, abs(expected_delta) / 60)))
    elif days_out >= 38 and t30 < _curve_at(days_out):
        action = "WAIT"
        headline = f"Hold briefly — T+30 fares average ₹{round((_curve_at(days_out) - t30)):,} below ultra-early rates"
        confidence = 74
    else:
        action = "FAIR_PRICE"
        headline = "Fair Market Value — prices sit inside normal historical range for this window"
        confidence = 71

    drivers = []
    if days_out <= 14:
        drivers.append(f"Steep T+{days_out} -> T+1 escalation: last-minute fares jump +{round(((t1 - t7) / max(t7, 1)) * 100)}%")
    else:
        drivers.append(f"Advance curve sweet spot: T+15 saves ~{round(((t1 - t15) / max(t1, 1)) * 100)}% vs T+1")

    drivers.append(
        f"7-day price momentum is {momentum_pct:+.1f}% with {volatility_pct}% route volatility"
    )
    if fest_label:
        drivers.append(f"{fest_label} window adds an estimated +{round((fest_mult - 1) * 100)}% surge premium")
    else:
        day_name = td_date.strftime("%A")
        diff_dow = round((dow_factor - 1.0) * 100, 1)
        drivers.append(f"{day_name} departures trade {diff_dow:+.1f}% vs weekly route average")

    # 30-day forward AI prediction fan chart (p10 / p50 / p90)
    forecast_series = []
    for offset in range(0, 31, 2):
        f_dt = today + timedelta(days=offset + 1)
        f_adv = offset + 1
        base_proj = _curve_at(f_adv) * dow_mults.get(f_dt.weekday(), 1.0)
        f_mult, f_tag = _festival_boost(datetime.combine(f_dt, datetime.min.time()))
        p50 = round(base_proj * f_mult)
        band = max(220, round(p50 * (volatility_pct / 100.0) * (1 + (30 - min(f_adv, 30)) / 90.0)))
        forecast_series.append(
            {
                "date": f_dt.strftime("%d %b"),
                "iso_date": f_dt.isoformat(),
                "advance_days": f_adv,
                "p10": max(900, p50 - band),
                "p50": p50,
                "p90": p50 + band,
                "festival": f_tag,
            }
        )

    optimal_window = min(curve, key=lambda c: c["avg_fare"])["advance_days"]
    return {
        "route": f"{orig}-{dest}",
        "name": detail["name"],
        "travel_date": td_date.isoformat(),
        "days_to_departure": days_out,
        "action": action,
        "headline": headline,
        "confidence_pct": confidence,
        "current_expected_base_fare": current_est,
        "five_day_expected_base_fare": later_est,
        "expected_delta_inr": expected_delta,
        "optimal_window_days": optimal_window,
        "momentum_pct": momentum_pct,
        "volatility_pct": volatility_pct,
        "drivers": drivers,
        "forecast_series": forecast_series,
        "macro_dgca_forecast": ml_pred.get("macro_dgca_forecast") if ml_pred else None,
        "ml_predicted_band_inr": ml_pred.get("predicted_band_inr") if ml_pred else None,
    }


def detect_anomalies(days: int = 90) -> List[Dict[str, Any]]:
    """
    Runs rolling Z-score + daily shock detection over daily_index records
    to annotate price surges and structural shifts automatically.
    """
    history = fetch_daily_index_all(days=days)
    if len(history) < 5:
        return []

    vals = [float(h["apix_value"]) for h in history]
    mean_v = sum(vals) / len(vals)
    std_v = math.sqrt(sum((v - mean_v) ** 2 for v in vals) / len(vals)) or 1.0

    anomalies: List[Dict[str, Any]] = []
    for i, row in enumerate(history):
        val = float(row["apix_value"])
        prev_val = float(history[i - 1]["apix_value"]) if i > 0 else val
        pct_move = round(((val - prev_val) / prev_val) * 100.0, 2) if prev_val else 0.0
        z = round((val - mean_v) / std_v, 2)

        if abs(z) >= 1.35 or abs(pct_move) >= 2.2:
            notes = row.get("notes")
            if isinstance(notes, str):
                try:
                    notes = json.loads(notes)
                except Exception:
                    notes = []
            top_driver = None
            if isinstance(notes, list) and notes:
                sorted_drivers = sorted(notes, key=lambda x: abs(x.get("change_pct", 0)), reverse=True)
                top_driver = sorted_drivers[0].get("route")

            if pct_move >= 2.2 or z >= 1.35:
                classification = "SURGE_SPIKE"
                summary = (
                    f"APIx surged to {val:.1f} ({pct_move:+.1f}% DoD, Z={z:+.2f})"
                    + (f" driven primarily by {top_driver}" if top_driver else "")
                )
            else:
                classification = "DEMAND_COOLING"
                summary = (
                    f"APIx cooled to {val:.1f} ({pct_move:+.1f}% DoD, Z={z:+.2f})"
                    + (f" led by softening on {top_driver}" if top_driver else "")
                )

            anomalies.append(
                {
                    "index_date": row["index_date"],
                    "apix_value": round(val, 2),
                    "pct_move": pct_move,
                    "z_score": z,
                    "severity": "high" if abs(z) >= 2.0 or abs(pct_move) >= 4.0 else "medium",
                    "classification": classification,
                    "top_driver_route": top_driver,
                    "summary": summary,
                }
            )

    anomalies.sort(key=lambda a: a["index_date"], reverse=True)
    return anomalies[:15]


def generate_market_brief() -> Dict[str, Any]:
    """Builds a real-time executive aviation intelligence brief."""
    latest = get_latest_index_cloud()
    history = fetch_daily_index_all(days=30)
    heatmap = compute_route_heatmap(include_extended=False)
    anomalies = detect_anomalies(days=60)
    stats = get_stats_cloud()

    apix_val = float(latest["apix_value"]) if latest else 100.0
    prev_val = float(history[-2]["apix_value"]) if len(history) >= 2 else apix_val
    dod_pct = round(((apix_val - prev_val) / prev_val) * 100.0, 2) if prev_val else 0.0

    top_riser = max(heatmap, key=lambda r: r["change_pct"]) if heatmap else None
    top_faller = min(heatmap, key=lambda r: r["change_pct"]) if heatmap else None
    cheapest = min(heatmap, key=lambda r: r["avg_fare"]) if heatmap else None

    bullets = [
        f"National APIx sits at {apix_val:.2f} ({dod_pct:+.2f}% vs prior index day) across {latest.get('routes_used', 8) if latest else 8} DGCA-weighted corridors.",
    ]
    if top_riser:
        bullets.append(
            f"Strongest inflation pressure: {top_riser['route']} ({top_riser['name']}) averaging ₹{top_riser['avg_fare']:,} ({top_riser['change_pct']:+.1f}% WoW)."
        )
    if top_faller and top_faller["change_pct"] < 0:
        bullets.append(
            f"Best cooling corridor: {top_faller['route']} at ₹{top_faller['avg_fare']:,} ({top_faller['change_pct']:+.1f}% WoW)."
        )
    elif cheapest:
        bullets.append(
            f"Most affordable metro corridor: {cheapest['route']} averaging ₹{cheapest['avg_fare']:,} base fare at T+7."
        )

    if anomalies:
        bullets.append(f"Latest anomaly sentinel flag ({anomalies[0]['index_date']}): {anomalies[0]['summary']}.")

    return {
        "generated_at": datetime.now().isoformat(),
        "apix_value": apix_val,
        "dod_pct": dod_pct,
        "index_date": latest["index_date"] if latest else None,
        "headline": (
            "Elevated domestic fare pressure"
            if apix_val >= 103
            else "Softening airfare cycle — buyer-friendly window"
            if apix_val <= 98
            else "Balanced domestic aviation pricing"
        ),
        "bullets": bullets,
        "top_riser": top_riser,
        "top_faller": top_faller,
        "records_analysed": stats.get("clean_market_records", 0),
        "live_scraped_records": stats.get("live_scraped_records", 0),
    }


def simulate_macro_shock(
    atf_change_pct: float = 0.0,
    demand_shock_pct: float = 0.0,
    capacity_cut_pct: float = 0.0,
) -> Dict[str, Any]:
    """
    Macro-policy elasticity simulator for RBI/MoSPI/Airlines:
    Estimates APIx & CPI-Transport sensitivity to jet fuel, demand, and fleet supply shocks.
    """
    latest = get_latest_index_cloud()
    base_apix = float(latest["apix_value"]) if latest else 100.0
    heatmap = compute_route_heatmap(include_extended=False)

    # Aviation economic pass-through coefficients:
    # Fuel ~38% of airline CASK; capacity cut causes non-linear yield expansion
    fuel_impact = atf_change_pct * 0.38
    demand_impact = demand_shock_pct * 0.62
    capacity_impact = capacity_cut_pct * 0.85

    total_pct_shock = round(fuel_impact + demand_impact + capacity_impact, 2)
    projected_apix = round(base_apix * (1.0 + total_pct_shock / 100.0), 2)

    # MoSPI CPI-Transport airfare sub-weight proxy impact in basis points
    cpi_bps = round(total_pct_shock * 0.14, 2)

    route_impacts = []
    for r in heatmap:
        # Longer routes carry higher ATF fuel burn exposure
        dist_factor = 1.15 if r["distance_km"] > 1400 else 0.92 if r["distance_km"] < 800 else 1.0
        route_pct = round(
            fuel_impact * dist_factor + demand_impact + capacity_impact * (1.1 if r["weight"] > 6 else 0.95),
            1,
        )
        proj_fare = round(r["avg_fare"] * (1.0 + route_pct / 100.0))
        route_impacts.append(
            {
                "route": r["route"],
                "name": r["name"],
                "current_fare": r["avg_fare"],
                "projected_fare": proj_fare,
                "delta_inr": proj_fare - r["avg_fare"],
                "impact_pct": route_pct,
            }
        )

    return {
        "baseline_apix": base_apix,
        "projected_apix": projected_apix,
        "apix_delta_pts": round(projected_apix - base_apix, 2),
        "total_pct_impact": total_pct_shock,
        "estimated_cpi_impact_bps": cpi_bps,
        "components": {
            "atf_passthrough_pct": round(fuel_impact, 2),
            "demand_pressure_pct": round(demand_impact, 2),
            "capacity_squeeze_pct": round(capacity_impact, 2),
        },
        "route_impacts": route_impacts,
    }


def _extract_codes_from_query(text: str) -> List[str]:
    upper = text.upper()
    found: List[str] = []
    for code, info in AIRPORT_DIRECTORY.items():
        if re.search(rf"\b{code}\b", upper) or info["city"].lower() in text.lower():
            if code not in found:
                found.append(code)
    return found


def _optional_llm_polish(user_query: str, grounded_json: Dict[str, Any]) -> Optional[str]:
    """
    If GEMINI_API_KEY or OPENAI_API_KEY is configured, synthesizes natural prose
    strictly grounded in the verified database JSON payload.
    """
    prompt = (
        "You are the FareSync Aviation Intelligence Copilot. Answer concisely in 3-5 bullet points "
        "using ONLY the verified metrics in the JSON below. Never invent numbers.\n\n"
        f"User question: {user_query}\n"
        f"Verified live data:\n{json.dumps(grounded_json, default=str)[:4500]}"
    )

    if settings.gemini_api_key:
        try:
            endpoint = (
                "https://generativelanguage.googleapis.com/v1beta/models/"
                f"gemini-2.0-flash:generateContent?key={settings.gemini_api_key}"
            )
            body = json.dumps({"contents": [{"parts": [{"text": prompt}]}]}).encode("utf-8")
            req = urllib.request.Request(
                endpoint,
                data=body,
                headers={"Content-Type": "application/json"},
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                return data["candidates"][0]["content"]["parts"][0]["text"].strip()
        except Exception:
            pass

    if settings.openai_api_key:
        try:
            body = json.dumps(
                {
                    "model": "gpt-4o-mini",
                    "messages": [{"role": "user", "content": prompt}],
                    "temperature": 0.2,
                }
            ).encode("utf-8")
            req = urllib.request.Request(
                "https://api.openai.com/v1/chat/completions",
                data=body,
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {settings.openai_api_key}",
                },
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                return data["choices"][0]["message"]["content"].strip()
        except Exception:
            pass

    return None


def run_copilot(query: str, context_route: Optional[str] = None) -> Dict[str, Any]:
    """
    Tool-calling Aviation Intelligence Copilot grounded in live Supabase analytics & ML oracle.
    """
    q_lower = query.lower().strip()
    codes = _extract_codes_from_query(query)
    if len(codes) < 2 and context_route and "-" in context_route:
        c_parts = context_route.upper().split("-")
        if len(codes) == 0:
            codes = c_parts[:2]

    # Intent 1: Macro What-If simulation
    if any(k in q_lower for k in ["fuel", "atf", "shock", "simulate", "cpi", "rbi", "policy"]):
        pct_match = re.search(r"(\d+(?:\.\d+)?)\s*%", query)
        pct = float(pct_match.group(1)) if pct_match else 10.0
        sim = simulate_macro_shock(atf_change_pct=pct)
        answer = (
            f"If Aviation Turbine Fuel (ATF) rises **+{pct}%**, our elasticity model projects "
            f"FareSync Index moving from **{sim['baseline_apix']}** to **{sim['projected_apix']}** "
            f"(**{sim['apix_delta_pts']:+.2f} pts**, {sim['total_pct_impact']:+.2f}%), adding roughly "
            f"**{sim['estimated_cpi_impact_bps']:+.2f} bps** pressure to CPI-Transport.\n\n"
            + "\n".join(
                f"• {r['route']}: ₹{r['current_fare']:,} → ₹{r['projected_fare']:,} ({r['impact_pct']:+.1f}%)"
                for r in sim["route_impacts"][:4]
            )
        )
        polished = _optional_llm_polish(query, sim)
        return {
            "intent": "macro_simulation",
            "answer": polished or answer,
            "highlights": [
                {"label": "Projected Index", "value": str(sim["projected_apix"])},
                {"label": "Index Impact", "value": f"{sim['apix_delta_pts']:+.2f} pts"},
                {"label": "CPI Pressure", "value": f"{sim['estimated_cpi_impact_bps']:+.2f} bps"},
            ],
            "chart_data": sim["route_impacts"][:6],
            "suggested_route": None,
            "followups": [
                "Simulate a 15% capacity cut across metro corridors",
                "Why did the FareSync Index spike in the latest reading?",
                "Which corridor is cheapest to fly right now?",
            ],
        }

    # Intent 2: Specific route buy/wait advice or cheapest day
    if len(codes) >= 2:
        orig, dest = codes[0], codes[1]
        if not get_route_config(orig, dest) and get_route_config(dest, orig):
            orig, dest = dest, orig

        oracle = predict_route_oracle(orig, dest)
        detail = get_route_detail_analytics(orig, dest)
        if oracle and detail:
            top_carrier = detail["carrier_summary"][0] if detail["carrier_summary"] else None
            cheap_days = [c for c in detail["price_calendar"] if c.get("is_cheap")][:3]
            cheap_str = ", ".join(f"{c['display']} (₹{c['fare']:,})" for c in cheap_days) or "T+15 to T+30 window"

            answer = (
                f"**{orig} → {dest} ({detail['name']}) — AI Verdict: {oracle['action'].replace('_', ' ')} "
                f"({oracle['confidence_pct']}% confidence)**\n\n"
                f"{oracle['headline']}.\n\n"
                f"• **Expected T+7 base fare:** ₹{oracle['current_expected_base_fare']:,}\n"
                f"• **Optimal booking window:** T+{oracle['optimal_window_days']} days ahead\n"
                + (
                    f"• **Cheapest carrier in DB:** {top_carrier['carrier']} (avg ₹{top_carrier['avg_fare']:,} across {top_carrier['count']} samples)\n"
                    if top_carrier
                    else ""
                )
                + f"• **Lowest upcoming calendar dates:** {cheap_str}"
            )
            polished = _optional_llm_polish(query, {"oracle": oracle, "top_carrier": top_carrier, "cheap_days": cheap_days})
            return {
                "intent": "route_advice",
                "answer": polished or answer,
                "highlights": [
                    {"label": "AI Signal", "value": oracle["action"].replace("_", " ")},
                    {"label": "Confidence", "value": f"{oracle['confidence_pct']}%"},
                    {"label": "Best Window", "value": f"T+{oracle['optimal_window_days']}"},
                ],
                "chart_data": oracle["forecast_series"][:8],
                "suggested_route": f"{orig}-{dest}",
                "followups": [
                    f"Compare {orig}-{dest} vs DEL-BLR",
                    f"What happens to {orig}-{dest} if jet fuel jumps 10%?",
                    "Show FareSync Index summary and anomalies",
                ],
            }

    # Intent 3: Index movement / anomaly explanation / overview
    brief = generate_market_brief()
    anomalies = detect_anomalies(days=60)
    full = get_full_analytics_payload()
    best_dow = min(full["dow_pattern"], key=lambda d: d["factor"]) if full.get("dow_pattern") else None
    best_win = max(full["window_summary"], key=lambda w: w["saving_pct"]) if full.get("window_summary") else None

    lines = [f"**{brief['headline']}** — FareSync Index is **{brief['apix_value']:.2f}** ({brief['dod_pct']:+.2f}% DoD)."]
    lines.extend(f"• {b}" for b in brief["bullets"])
    if best_dow:
        lines.append(
            f"• **Cheapest day to travel:** {best_dow['day']} ({best_dow['factor']:.2f}x weekly avg across {best_dow['samples']:,} records)."
        )
    if best_win:
        lines.append(
            f"• **Best advance window overall:** {best_win['window']} saves **{best_win['saving_pct']}%** vs last-minute T+1."
        )

    polished = _optional_llm_polish(query, {"brief": brief, "anomalies": anomalies[:3], "best_dow": best_dow, "best_win": best_win})
    return {
        "intent": "market_overview",
        "answer": polished or "\n".join(lines),
        "highlights": [
            {"label": "FareSync Index", "value": f"{brief['apix_value']:.2f}"},
            {"label": "Daily Change", "value": f"{brief['dod_pct']:+.2f}%"},
            {"label": "Records Analysed", "value": f"{brief['records_analysed']:,}"},
        ],
        "chart_data": anomalies[:5],
        "suggested_route": brief["top_riser"]["route"] if brief.get("top_riser") else "DEL-BOM",
        "followups": [
            "Should I buy DEL-BOM flights today or wait?",
            "Which day of the week is cheapest across India?",
            "Simulate a 12% ATF jet fuel price hike",
        ],
    }
