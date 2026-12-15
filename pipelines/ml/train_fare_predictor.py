"""Stage 2 ML Model: Quantile Fare Prediction (P10/P50/P90) trained ONLY on verified real market fares + 10yr DGCA macro features + ATF."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Dict, List

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import mean_absolute_error, mean_absolute_percentage_error
from sklearn.model_selection import KFold

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from backend.services.supabase_client import fetch_all_raw_fares
from pipelines.config import MODELS_DIR, ensure_sqlite_v3_tables, get_sqlite_conn, haversine_km
from pipelines.ml.features import cyclic_dow_features, cyclic_month_features, festival_signal

FARE_MODEL_PATH = MODELS_DIR / "fare_quantile_model.joblib"
FARE_METRICS_PATH = MODELS_DIR / "fare_metrics.json"


def _load_real_training_fares() -> pd.DataFrame:
    """
    Loads ONLY verified real scraped fares (excludes 'simulated', 'test', and pre-Nov 2026
    Explore-redirect artifacts) from Supabase + local flight_offers/raw_fares.
    """
    ensure_sqlite_v3_tables()
    cloud_rows: List[Dict] = []

    try:
        cloud_rows = fetch_all_raw_fares(clean_only=True, use_cache=False)
    except Exception:
        cloud_rows = []

    conn = get_sqlite_conn()
    try:
        local_offers = pd.read_sql_query(
            """
            SELECT origin, destination, travel_date, scraped_at, advance_days,
                   carrier, stops, base_fare, total_fare, provider_source AS source
            FROM flight_offers
            WHERE is_outlier = 0 AND base_fare > 500
            """,
            conn,
        )
        local_raw = pd.read_sql_query(
            """
            SELECT origin, destination, travel_date, scraped_at, advance_days,
                   carrier, 0 AS stops, base_fare, total_fare, source
            FROM raw_fares
            WHERE is_outlier = 0 AND base_fare > 500
              AND source NOT IN ('test', 'connection_test', 'simulated')
            """,
            conn,
        )
    finally:
        conn.close()

    frames = []
    if cloud_rows:
        df_c = pd.DataFrame(cloud_rows)
        if "stops" not in df_c.columns:
            df_c["stops"] = 0
        frames.append(df_c)
    if not local_offers.empty:
        frames.append(local_offers)
    if not local_raw.empty:
        frames.append(local_raw)

    if not frames:
        return pd.DataFrame()

    df = pd.concat(frames, ignore_index=True)
    df["origin"] = df["origin"].astype(str).str.upper()
    df["destination"] = df["destination"].astype(str).str.upper()
    df["travel_date_str"] = df["travel_date"].astype(str).str.slice(0, 10)
    df["scraped_day"] = df["scraped_at"].astype(str).str.slice(0, 10)
    df["source_clean"] = df["source"].astype(str).str.lower()
    df["stops"] = pd.to_numeric(df["stops"], errors="coerce").fillna(0).clip(0, 2)

    # Strict quality filter: exclude synthetic 'simulated' rows and Sep-2026 Explore artifacts
    df = df[
        (~df["source_clean"].isin(["simulated", "test", "connection_test"]))
        & (df["scraped_day"] >= "2026-11-01")
    ].copy()

    df = df.drop_duplicates(
        subset=["origin", "destination", "travel_date_str", "carrier", "base_fare"]
    ).copy()
    return df


def train_fare_quantile_models() -> dict:
    df = _load_real_training_fares()
    if df.empty or len(df) < 80:
        raise RuntimeError(f"Need at least 80 verified live fare rows to train; found {len(df)}")

    conn = get_sqlite_conn()
    airports = {
        r["iata"]: (float(r["latitude"]), float(r["longitude"]))
        for r in conn.execute("SELECT iata, latitude, longitude FROM airports").fetchall()
    }
    dgca_route_month = pd.read_sql_query(
        """
        SELECT origin, destination, month, AVG(passengers) AS avg_month_pax
        FROM dgca_monthly_traffic
        WHERE year >= 2022 AND passengers > 0
        GROUP BY origin, destination, month
        """,
        conn,
    )
    atf_rows = pd.read_sql_query(
        """
        SELECT substr(price_date, 1, 7) AS ym, AVG(atf_inr_per_kl) AS atf_inr_per_kl
        FROM atf_fuel_prices
        GROUP BY 1
        """,
        conn,
    )
    conn.close()

    atf_map = {r["ym"]: float(r["atf_inr_per_kl"]) for _, r in atf_rows.iterrows()}
    default_atf = list(atf_map.values())[-1] if atf_map else 88000.0
    dgca_map = {
        (r["origin"], r["destination"], int(r["month"])): float(r["avg_month_pax"])
        for _, r in dgca_route_month.iterrows()
    }

    dt_travel = pd.to_datetime(df["travel_date_str"], errors="coerce")
    df = df[dt_travel.notna()].copy()
    dt_travel = dt_travel[dt_travel.notna()]

    df["travel_month"] = dt_travel.dt.month
    df["travel_dow"] = dt_travel.dt.dayofweek
    df["advance_days"] = pd.to_numeric(df["advance_days"], errors="coerce").fillna(7).clip(0, 90)
    df["base_fare"] = pd.to_numeric(df["base_fare"], errors="coerce")
    df = df[df["base_fare"].between(1200, 28000)].copy()

    # Trim extreme top connecting itineraries (>2.6x route median) that represent business/multi-leg outliers
    rt_med = df.groupby(["origin", "destination"])["base_fare"].transform("median")
    df = df[df["base_fare"] <= rt_med * 2.6].copy()

    dt_travel = pd.to_datetime(df["travel_date_str"])
    dists, dgca_pax_list, fest_list, atf_list = [], [], [], []
    m_sin, m_cos, d_sin, d_cos, carrier_lcc = [], [], [], [], []
    lcc = {"IndiGo", "Akasa Air", "SpiceJet", "Air India Express"}

    for row, tdt in zip(df.to_dict("records"), dt_travel):
        o, d = row["origin"], row["destination"]
        c1, c2 = airports.get(o), airports.get(d)
        dists.append(haversine_km(c1[0], c1[1], c2[0], c2[1]) if (c1 and c2) else 1050)
        dgca_pax_list.append(float(dgca_map.get((o, d, tdt.month), 18000.0)))
        boost, _ = festival_signal(tdt.date())
        fest_list.append(boost)
        ym = str(row.get("scraped_day") or "")[:7]
        atf_list.append(atf_map.get(ym, default_atf))
        ms, mc = cyclic_month_features(tdt.month)
        ds, dc = cyclic_dow_features(tdt.dayofweek)
        m_sin.append(ms)
        m_cos.append(mc)
        d_sin.append(ds)
        d_cos.append(dc)
        carrier_lcc.append(1 if str(row.get("carrier")) in lcc else 0)

    df["distance_km"] = dists
    df["dgca_month_pax_log"] = np.log1p(dgca_pax_list)
    df["festival_boost"] = fest_list
    df["atf_inr_per_kl"] = atf_list
    df["month_sin"] = m_sin
    df["month_cos"] = m_cos
    df["dow_sin"] = d_sin
    df["dow_cos"] = d_cos
    df["is_lcc"] = carrier_lcc
    df["is_weekend"] = (df["travel_dow"] >= 4).astype(int)
    df["route_key"] = df["origin"] + "-" + df["destination"]
    df["target_log_fare"] = np.log1p(df["base_fare"])

    feature_cols = [
        "advance_days",
        "distance_km",
        "route_prior_median",
        "dgca_month_pax_log",
        "festival_boost",
        "atf_inr_per_kl",
        "month_sin",
        "month_cos",
        "dow_sin",
        "dow_cos",
        "is_lcc",
        "is_weekend",
        "stops",
    ]

    # Honest 5-fold out-of-fold evaluation with leak-free fold route median priors
    kf = KFold(n_splits=5, shuffle=True, random_state=42)
    oof_p10 = np.zeros(len(df))
    oof_p50 = np.zeros(len(df))
    oof_p90 = np.zeros(len(df))
    df = df.reset_index(drop=True)

    for tr_idx, va_idx in kf.split(df):
        tr = df.iloc[tr_idx].copy()
        va = df.iloc[va_idx].copy()
        global_med = float(tr["base_fare"].median())
        tr_route_meds = tr.groupby("route_key")["base_fare"].median().to_dict()
        tr["route_prior_median"] = tr["route_key"].map(lambda k: tr_route_meds.get(k, global_med))
        va["route_prior_median"] = va["route_key"].map(lambda k: tr_route_meds.get(k, global_med))

        for q, arr in [(0.10, oof_p10), (0.50, oof_p50), (0.90, oof_p90)]:
            m = HistGradientBoostingRegressor(
                loss="quantile",
                quantile=q,
                max_iter=180,
                learning_rate=0.06,
                max_depth=5,
                min_samples_leaf=15,
                random_state=42,
            )
            m.fit(tr[feature_cols], tr["target_log_fare"])
            arr[va_idx] = np.expm1(m.predict(va[feature_cols]))

    y_true = df["base_fare"].to_numpy()
    mae = float(mean_absolute_error(y_true, oof_p50))
    mape = float(mean_absolute_percentage_error(y_true, oof_p50) * 100.0)
    coverage_80 = float(np.mean((y_true >= oof_p10) & (y_true <= oof_p90)) * 100.0)

    # Production fit across full verified live dataset
    global_med_full = float(df["base_fare"].median())
    route_medians_full = df.groupby("route_key")["base_fare"].median().to_dict()
    df["route_prior_median"] = df["route_key"].map(lambda k: route_medians_full.get(k, global_med_full))

    prod_models = {}
    for label, q in [("p10", 0.10), ("p50", 0.50), ("p90", 0.90)]:
        m_prod = HistGradientBoostingRegressor(
            loss="quantile",
            quantile=q,
            max_iter=200,
            learning_rate=0.06,
            max_depth=5,
            min_samples_leaf=15,
            random_state=42,
        )
        m_prod.fit(df[feature_cols], df["target_log_fare"])
        prod_models[label] = m_prod

    artifact = {
        "models": prod_models,
        "feature_cols": feature_cols,
        "route_medians": {k: round(float(v)) for k, v in route_medians_full.items()},
        "global_median_fare": round(global_med_full),
        "mae_inr": round(mae, 1),
        "mape_pct": round(mape, 2),
        "coverage_pct": round(coverage_80, 1),
        "trained_at": pd.Timestamp.now().isoformat(),
    }
    FARE_MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(artifact, FARE_MODEL_PATH, compress=3)

    metrics = {
        "model_name": "FareSync Hybrid Quantile Fare Predictor (Verified Live Fares + 10yr DGCA + ATF)",
        "total_live_samples": int(len(df)),
        "cv_folds": 5,
        "cv_mae_inr": round(mae, 1),
        "cv_mape_pct": round(mape, 2),
        "p10_p90_coverage_pct": round(coverage_80, 1),
        "routes_in_live_train": len(route_medians_full),
        "trained_at": artifact["trained_at"],
    }
    FARE_METRICS_PATH.write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print("[Fare ML] Trained cleanly:", json.dumps(metrics, indent=2))
    return metrics


if __name__ == "__main__":
    train_fare_quantile_models()
