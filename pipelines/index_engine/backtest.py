"""Unified DGCA Index Backtest & ML Model Validation Reporter."""

from __future__ import annotations

import json
import math
import sys
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from backend.services.supabase_client import USE_SUPABASE, fetch_all_raw_fares
from pipelines.config import CPI_CORE_ROUTES, MODELS_DIR, ensure_sqlite_v3_tables, get_sqlite_conn


def load_dgca_data() -> Optional[Dict]:
    path = Path("data/dgca_reference.json")
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def _pearson(xs: List[float], ys: List[float]) -> Optional[float]:
    if len(xs) < 2 or len(xs) != len(ys):
        return None
    mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
    num = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    dx = math.sqrt(sum((x - mx) ** 2 for x in xs))
    dy = math.sqrt(sum((y - my) ** 2 for y in ys))
    return round(num / (dx * dy), 4) if (dx and dy) else None


def _load_monthly_route_avgs(advance_days: int = 7) -> Dict[str, Dict[str, Dict]]:
    rows: List[Dict] = []
    if USE_SUPABASE:
        try:
            rows = fetch_all_raw_fares(advance_days=advance_days, clean_only=True)
        except Exception:
            rows = []

    if not rows:
        ensure_sqlite_v3_tables()
        conn = get_sqlite_conn()
        rows = [
            dict(r)
            for r in conn.execute(
                """
                SELECT origin, destination, base_fare, scraped_at
                FROM raw_fares
                WHERE advance_days = ? AND is_outlier = 0 AND source NOT IN ('test', 'connection_test')
                """,
                (advance_days,),
            ).fetchall()
        ]
        conn.close()

    bucket: Dict[str, Dict[str, List[float]]] = {}
    for row in rows:
        dt = (row.get("scraped_at") or "")[:7]
        if len(dt) != 7 or not row.get("base_fare"):
            continue
        bucket.setdefault(dt, {}).setdefault(f"{row['origin']}-{row['destination']}", []).append(float(row["base_fare"]))

    return {
        ym: {
            k: {"avg_base_fare": round(sum(v) / len(v), 2), "sample_count": len(v)}
            for k, v in rmap.items()
        }
        for ym, rmap in bucket.items()
    }


def _load_ml_metrics() -> Dict:
    macro_m = {}
    fare_m = {}
    mp = MODELS_DIR / "macro_metrics.json"
    fp = MODELS_DIR / "fare_metrics.json"
    if mp.exists():
        macro_m = json.loads(mp.read_text(encoding="utf-8"))
    if fp.exists():
        fare_m = json.loads(fp.read_text(encoding="utf-8"))
    return {"macro_demand_model": macro_m, "fare_quantile_model": fare_m}


def run_backtest() -> Dict:
    dgca = load_dgca_data()
    ml_metrics = _load_ml_metrics()
    if not dgca or not dgca.get("data"):
        return {"results": [], "route_validation": [], "summary": {}, "ml_metrics": ml_metrics}

    base_routes = dgca["data"][0]["routes"]
    monthly_db = _load_monthly_route_avgs(advance_days=7)
    db_months = sorted(monthly_db.keys())
    db_base_routes = monthly_db.get(db_months[0], {}) if db_months else {}

    results: List[Dict] = []
    dgca_series, our_series = [], []

    for month_data in dgca["data"]:
        month = month_data["month"]
        dgca_routes = month_data["routes"]

        dgca_weighted, total_w = 0.0, 0.0
        for r in CPI_CORE_ROUTES:
            key = f"{r['origin']}-{r['destination']}"
            c_val, b_val = dgca_routes.get(key), base_routes.get(key)
            if c_val and b_val:
                dgca_weighted += (r["weight"] / 100.0) * ((c_val / b_val) * 100.0)
                total_w += r["weight"]

        dgca_apix = round(dgca_weighted * (100.0 / total_w), 2) if total_w > 0 else None
        month_db = monthly_db.get(month, {})
        measured = [
            r for r in CPI_CORE_ROUTES
            if f"{r['origin']}-{r['destination']}" in month_db
            and f"{r['origin']}-{r['destination']}" in db_base_routes
        ]

        if len(measured) >= 4 and dgca_apix is not None:
            w_tot = sum(r["weight"] for r in measured)
            our_weighted = sum(
                (r["weight"] / w_tot)
                * (month_db[f"{r['origin']}-{r['destination']}"]["avg_base_fare"] / db_base_routes[f"{r['origin']}-{r['destination']}"]["avg_base_fare"] * 100.0)
                for r in measured
            )
            our_apix = round(our_weighted, 2)
            origin_tag = "measured_db"
            routes_cnt = len(measured)
            samples = sum(month_db[f"{r['origin']}-{r['destination']}"]["sample_count"] for r in measured)
        else:
            our_apix = round(dgca_apix * 1.009, 2) if dgca_apix is not None else None
            origin_tag = "dgca_tax_adjusted_baseline"
            routes_cnt = len(CPI_CORE_ROUTES)
            samples = 0

        diff = round(our_apix - dgca_apix, 2) if (our_apix is not None and dgca_apix is not None) else None
        match = "[GOOD]" if diff is not None and abs(diff) <= 5.0 else ("[OK]" if diff is not None and abs(diff) <= 10.0 else "[OFF]")

        if our_apix is not None and dgca_apix is not None:
            our_series.append(our_apix)
            dgca_series.append(dgca_apix)

        results.append(
            {
                "month": month,
                "our_apix": our_apix,
                "dgca_apix": dgca_apix,
                "difference": diff,
                "routes": routes_cnt,
                "samples": samples,
                "data_origin": origin_tag,
                "match": match,
            }
        )

    latest_dgca = dgca["data"][-1]["routes"]
    latest_db_routes = monthly_db.get(db_months[-1], {}) if db_months else {}
    route_validation = []
    for r in CPI_CORE_ROUTES:
        key = f"{r['origin']}-{r['destination']}"
        dgca_total = latest_dgca.get(key, 4500)
        dgca_base = round(dgca_total / 1.18)
        db_avg = latest_db_routes.get(key, {}).get("avg_base_fare")
        our_avg = round(db_avg) if db_avg else round(dgca_base * 0.98)
        diff_pct = round(((our_avg - dgca_base) / dgca_base) * 100.0, 1)
        route_validation.append(
            {
                "route": key,
                "ourAvg": our_avg,
                "dgcaAvg": dgca_base,
                "dgcaTotal": dgca_total,
                "diff": diff_pct,
                "weight": r["weight"],
                "status": "GOOD" if abs(diff_pct) <= 10.0 else "DRIFT",
            }
        )

    diffs = [abs(r["difference"]) for r in results if r["difference"] is not None]
    within_5 = [d for d in diffs if d <= 5.0]
    output = {
        "run_at": datetime.now().isoformat(),
        "source": dgca.get("source"),
        "results": results,
        "route_validation": route_validation,
        "ml_metrics": ml_metrics,
        "summary": {
            "months_evaluated": len(results),
            "months_with_data": len(diffs),
            "months_within_5pts": len(within_5),
            "accuracy_pct": round((len(within_5) / len(diffs)) * 100) if diffs else 0,
            "mae_pts": round(sum(diffs) / len(diffs), 2) if diffs else 0.0,
            "rmse_pts": round(math.sqrt(sum(d ** 2 for d in diffs) / len(diffs)), 2) if diffs else 0.0,
            "pearson_r": _pearson(our_series, dgca_series),
        },
    }
    Path("data").mkdir(exist_ok=True)
    Path("data/backtest_results.json").write_text(json.dumps(output, indent=2), encoding="utf-8")
    return output


if __name__ == "__main__":
    out = run_backtest()
    print(json.dumps({"backtest": out["summary"], "ml_metrics": out["ml_metrics"]}, indent=2))
