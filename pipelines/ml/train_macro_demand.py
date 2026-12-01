"""Stage 1 ML Model: Trains 10+ year DGCA monthly route passenger demand & pressure predictor."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import mean_absolute_error, mean_absolute_percentage_error, r2_score

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from pipelines.config import MODELS_DIR, ensure_sqlite_v3_tables, get_sqlite_conn
from pipelines.ml.features import cyclic_month_features

MACRO_MODEL_PATH = MODELS_DIR / "dgca_macro_demand.joblib"
MACRO_METRICS_PATH = MODELS_DIR / "macro_metrics.json"


def build_macro_training_frame() -> pd.DataFrame:
    """Joins 2015-2026 DGCA route traffic, system carrier PLF, ATF prices, and route distance."""
    ensure_sqlite_v3_tables()
    conn = get_sqlite_conn()

    df_routes = pd.read_sql_query(
        """
        SELECT t.year, t.month, t.origin, t.destination, t.passengers,
               COALESCE(r.distance_km, 1050) AS distance_km,
               COALESCE(r.route_tier, 3) AS route_tier
        FROM dgca_monthly_traffic t
        LEFT JOIN routes r ON r.origin = t.origin AND r.destination = t.destination
        WHERE t.passengers > 0
        """,
        conn,
    )
    df_sys = pd.read_sql_query(
        """
        SELECT year, month,
               SUM(passengers) AS sys_total_pax,
               AVG(NULLIF(passenger_load_factor, 0)) AS sys_avg_plf
        FROM dgca_carrier_monthly
        WHERE service_type = 'scheduled_domestic'
        GROUP BY year, month
        """,
        conn,
    )
    df_atf = pd.read_sql_query(
        """
        SELECT CAST(substr(price_date, 1, 4) AS INTEGER) AS year,
               CAST(substr(price_date, 6, 2) AS INTEGER) AS month,
               AVG(atf_inr_per_kl) AS atf_inr_per_kl
        FROM atf_fuel_prices
        GROUP BY 1, 2
        """,
        conn,
    )
    conn.close()

    if df_routes.empty:
        return df_routes

    df = df_routes.merge(df_sys, on=["year", "month"], how="left").merge(df_atf, on=["year", "month"], how="left")
    df["ym_idx"] = df["year"] * 12 + df["month"]
    df = df.sort_values(["origin", "destination", "ym_idx"]).reset_index(drop=True)

    # Strict temporal lag features (only past observations — zero target leakage)
    grp = df.groupby(["origin", "destination"], sort=False)
    df["pax_lag_1m"] = grp["passengers"].shift(1)
    df["pax_lag_12m"] = grp["passengers"].shift(12)
    df["pax_roll3_prev"] = grp["passengers"].transform(lambda s: s.shift(1).rolling(3, min_periods=1).mean())
    df["route_hist_mean"] = grp["passengers"].transform(lambda s: s.shift(1).expanding(min_periods=1).mean())

    df = df.dropna(subset=["pax_lag_1m", "pax_roll3_prev", "route_hist_mean"]).copy()
    df["pax_lag_12m"] = df["pax_lag_12m"].fillna(df["pax_roll3_prev"])
    df["sys_avg_plf"] = df["sys_avg_plf"].fillna(82.0)
    df["atf_inr_per_kl"] = df["atf_inr_per_kl"].fillna(92000.0)

    sin_cos = df["month"].apply(cyclic_month_features)
    df["month_sin"] = [x[0] for x in sin_cos]
    df["month_cos"] = [x[1] for x in sin_cos]
    df["yoy_ratio"] = np.clip(df["pax_lag_1m"] / np.maximum(df["pax_lag_12m"], 1.0), 0.25, 4.0)
    df["target_log_pax"] = np.log1p(df["passengers"])
    return df


def train_macro_demand_model() -> dict:
    df = build_macro_training_frame()
    if df.empty or len(df) < 500:
        raise RuntimeError("Insufficient DGCA historical rows. Run sync_dgca_history.py first.")

    feature_cols = [
        "year",
        "month_sin",
        "month_cos",
        "distance_km",
        "route_tier",
        "pax_lag_1m",
        "pax_lag_12m",
        "pax_roll3_prev",
        "route_hist_mean",
        "yoy_ratio",
        "sys_avg_plf",
        "atf_inr_per_kl",
    ]

    # Strict temporal train/test split: 2015-2024 train, 2025-2026 out-of-sample test
    cutoff_ym = 2025 * 12 + 1
    train_df = df[df["ym_idx"] < cutoff_ym]
    test_df = df[df["ym_idx"] >= cutoff_ym]
    if len(test_df) < 100:
        split_idx = int(len(df) * 0.85)
        train_df, test_df = df.iloc[:split_idx], df.iloc[split_idx:]

    model = HistGradientBoostingRegressor(
        max_iter=250,
        learning_rate=0.06,
        max_depth=7,
        min_samples_leaf=25,
        random_state=42,
    )
    model.fit(train_df[feature_cols], train_df["target_log_pax"])

    preds_test = np.expm1(model.predict(test_df[feature_cols]))
    actual_test = test_df["passengers"].to_numpy()
    mae = float(mean_absolute_error(actual_test, preds_test))
    mask = actual_test >= 1000
    mape = float(mean_absolute_percentage_error(actual_test[mask], preds_test[mask]) * 100.0) if mask.any() else 0.0
    r2 = float(r2_score(np.log1p(actual_test), np.log1p(np.maximum(0, preds_test))))

    # Retrain final production artifact on full 2015-2026 dataset
    prod_model = HistGradientBoostingRegressor(
        max_iter=250,
        learning_rate=0.06,
        max_depth=7,
        min_samples_leaf=25,
        random_state=42,
    )
    prod_model.fit(df[feature_cols], df["target_log_pax"])

    # Store per-route latest state vector for fast API inference
    latest_route_stats = {}
    for (orig, dest), grp in df.groupby(["origin", "destination"], sort=False):
        tail = grp.tail(12)
        last = tail.iloc[-1]
        latest_route_stats[f"{orig}-{dest}"] = {
            "distance_km": int(last["distance_km"]),
            "route_tier": int(last["route_tier"]),
            "last_year": int(last["year"]),
            "last_month": int(last["month"]),
            "pax_lag_1m": int(last["passengers"]),
            "route_hist_mean": round(float(grp["passengers"].mean())),
            "monthly_seasonality": {
                int(m): round(float(sub["passengers"].mean()))
                for m, sub in grp.groupby("month")
            },
        }

    artifact = {
        "model": prod_model,
        "feature_cols": feature_cols,
        "route_stats": latest_route_stats,
        "latest_atf_inr_per_kl": round(float(df["atf_inr_per_kl"].iloc[-1]), 2),
        "latest_sys_plf": round(float(df["sys_avg_plf"].iloc[-1]), 2),
    }
    MACRO_MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(artifact, MACRO_MODEL_PATH, compress=3)

    metrics = {
        "model_name": "DGCA 10-Year Macro Route Demand Forecaster",
        "training_rows": int(len(df)),
        "eval_train_rows": int(len(train_df)),
        "eval_test_rows": int(len(test_df)),
        "out_of_sample_period": f"{int(test_df['year'].min())}-{int(test_df['month'].min()):02d} to {int(test_df['year'].max())}-{int(test_df['month'].max()):02d}",
        "test_log_r2": round(r2, 4),
        "test_mae_pax": round(mae),
        "test_mape_pct_ge1k": round(mape, 2),
        "routes_modeled": len(latest_route_stats),
    }
    MACRO_METRICS_PATH.write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print("[Macro ML] Trained:", json.dumps(metrics, indent=2))
    return metrics


if __name__ == "__main__":
    train_macro_demand_model()
