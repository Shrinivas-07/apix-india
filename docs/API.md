# FareSync APIx v3.0 — REST & WebSocket API Reference

Base URL (local): `http://127.0.0.1:8000`

---

## 1. All-India Airports & Hub Network
- `GET /api/airports?q=&tier=&scheduled_only=true&limit=200` — Searchable directory of **116 scheduled / 165 IATA** Indian airports with state, coordinates, annual DGCA footfall, and hub tier.
- `GET /api/airports/{iata}/hub` — Outbound DGCA corridors, latest scraped minimum fares, observed aircraft fleet mix, and 10-year monthly airport passenger history.
- `GET /api/network/routes?limit=150` — Top active commercial corridors discovered from DGCA data.

## 2. Exact-Date Flight Search & On-Demand Live Scrape
- `GET /api/flights/search?origin=DEL&destination=BOM&date=YYYY-MM-DD` *(alias: `/api/search`)* — Returns exact-date offers (`flight_number`, `aircraft_type`, timings, stops, layovers, CO2, baggage, base/tax split, verified booking links) and transparent `date_accuracy` badge (`exact_date_live`, `exact_date_cached`, or `window_estimate_*`).
- `POST /api/flights/live-fetch` — Body `{"origin":"DEL","destination":"AYJ","travel_date":"2026-12-20"}`. Triggers singleflight live Playwright/Amadeus scrape for any Indian airport pair & exact date, saving results to DB immediately.
- `GET /api/booking-links?origin=DEL&destination=BOM&date=YYYY-MM-DD&carrier=IndiGo` — Returns verified OTA deep links + formatted itinerary copy string for direct airline portals.

## 3. Government DGCA 10+ Year Data & ATF Macro Series
- `GET /api/dgca/overview` — 2015–2026 scheduled domestic system passengers, PLF, airline shares, top airports/corridors, and Brent/USD-INR ATF fuel benchmark.
- `GET /api/dgca/route/{origin}/{destination}` — Monthly city-pair passenger trend and seasonal demand index.
- `GET /api/dgca/carriers?airline=` — Carrier monthly passengers, PLF, and seat-km.

## 4. Calibrated Two-Stage ML Forecasting & Applied AI
- `GET /api/ml/metrics` — Out-of-sample validation metrics for both trained models.
- `GET /api/ml/predict/{origin}/{destination}?travel_date=YYYY-MM-DD` — 10-year DGCA demand pressure + Quantile (`P10/P50/P90`) fare curve & Buy/Wait guidance for any Indian airport pair.
- `GET /api/ai/predict/{origin}/{destination}?travel_date=YYYY-MM-DD` — Combined ML + route analytics Buy-Now-vs-Wait Oracle.
- `POST /api/ai/copilot` — Grounded Q&A aviation assistant.
- `POST /api/ai/simulate` — ATF fuel, demand, and capacity shock CPI simulator.

## 5. National APIx Index & SaaS Operations
- `GET /api/index/latest`, `GET /api/index/history?days=60`, `GET /api/backtest`, `GET /api/export/index.csv`
- `GET/POST/DELETE /api/alerts`, `GET/POST /api/developer/keys`, `GET /api/system/health`, `WS /ws/live`
