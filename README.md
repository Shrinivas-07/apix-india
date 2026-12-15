# FareSync India v3.0

Real-time **All-India Airfare Price Index (FareSync)**, **116+ Commercial Airport Hub Telemetry**, **10+ Year DGCA Aviation & Fuel Macro Explorer**, and **Calibrated ML Fare Intelligence Platform**.

---

## Core Architecture

```text
faresync/
├── .github/workflows/
│   ├── daily_scrape.yml         # Tiered daily flight scrape + index computation
│   └── monthly_govt_etl.yml     # Monthly OurAirports + DGCA + ATF ETL + ML retrain
├── supabase/migrations/
│   ├── 001_production_schema.sql
│   └── 002_india_aviation_platform.sql  # Airports, routes, flight_offers, DGCA 10yr, ATF, ML
├── pipelines/
│   ├── config.py                # Shared constants, SQLite schema, Haversine distance
│   ├── routes_catalog.py        # Dynamic pan-India corridor & airport directory catalog
│   ├── etl/
│   │   ├── sync_airports.py     # Syncs 116+ scheduled / 165 IATA Indian airports
│   │   ├── sync_dgca_history.py # Syncs 2015–2026 DGCA route, airport & carrier metrics
│   │   ├── sync_atf_prices.py   # Syncs Brent Crude × USD/INR India ATF parity benchmark
│   │   └── sync_geo_map.py      # Simplifies WGS84 India State GeoJSON for d3-geo UI
│   ├── scrapers/
│   │   ├── cleaner.py           # Distance-aware outlier detection & tax decomposition
│   │   ├── storage.py           # Dual SQLite + Supabase raw_fares & flight_offers writer
│   │   ├── airport_hub_runner.py# Airport-centric (--airport DEL) & exact-date runner
│   │   └── providers/
│   │       ├── google_flights.py# Expanded card DOM scraper (flight #, aircraft, CO2, stops)
│   │       └── amadeus_api.py   # Optional Amadeus Self-Service GDS v2 client
│   ├── index_engine/
│   │   ├── calculate_index.py   # Weighted Laspeyres CPI FareSync calculation engine
│   │   └── backtest.py          # DGCA reconciliation + ML out-of-sample metrics reporter
│   └── ml/
│       ├── features.py          # Indian festival calendar & cyclic time features
│       ├── train_macro_demand.py# Stage 1: 10yr DGCA monthly route demand forecaster
│       └── train_fare_predictor.py # Stage 2: Quantile fare predictor (P10 / P50 / P90)
├── backend/
│   ├── main.py                  # FastAPI entrypoint, CORS, rate limiter, WebSocket feed
│   ├── core/                    # Typed settings & TTL cache
│   ├── routers/                 # Airports, flights, index, DGCA, ML, AI copilot, SaaS
│   └── services/                # Search, live fetch singleflight, booking links, ML inference
├── data/
│   ├── geo/                     # Optimized WGS84 India states GeoJSON
│   ├── models/                  # Serialized joblib models + CV/out-of-sample metrics JSON
│   └── seed/                    # Synced OurAirports, DGCA summary & ATF macro JSON seeds
└── frontend/                    # React 19 + Vite + Recharts + d3-geo multi-page terminal
```

---

## Quick Start (100% Free Open Datasets + Live Scraper)

### 1. Environment Setup
```bash
cp .env.example .env
# Fill SUPABASE_URL and SUPABASE_KEY (plus optional SUPABASE_SERVICE_ROLE_KEY / AMADEUS_* / GEMINI_API_KEY)
```

### 2. Sync Datasets & Train ML Models
```bash
python -m pipelines.etl.sync_geo_map
python -m pipelines.etl.sync_airports
python -m pipelines.etl.sync_dgca_history
python -m pipelines.etl.sync_airports
python -m pipelines.etl.sync_atf_prices
python -m pipelines.ml.train_macro_demand
python -m pipelines.ml.train_fare_predictor
```

### 3. Scrape Specific Airport Hubs or Exact Dates
```bash
# Scrape top corridors departing Mumbai (BOM) with expanded aircraft & flight numbers
python -m pipelines.scrapers.airport_hub_runner --airport BOM --max-routes 10 --windows 7,15

# Scrape a specific pair & exact date
python -m pipelines.scrapers.airport_hub_runner --origin DEL --dest GOX --date 2026-12-20
```

### 4. Run Backend + Frontend Locally
```bash
# Terminal 1 — FastAPI backend
uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload

# Terminal 2 — React frontend
cd frontend && npm install && npm run dev
```
