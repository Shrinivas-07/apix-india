-- FareSync / APIx India v3.0 Production Aviation Intelligence Schema
-- Run this idempotent migration once in Supabase SQL Editor -> New Query -> Run.
-- Safe to run on top of 001_production_schema.sql and existing live tables.

-- ============================================================================
-- 1. CORE EXISTING TABLES & SAFE COLUMN UPGRADES
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_raw_fares_route_scraped
  ON public.raw_fares (origin, destination, advance_days, scraped_at DESC)
  WHERE is_outlier = false;

CREATE INDEX IF NOT EXISTS idx_raw_fares_travel_date
  ON public.raw_fares (origin, destination, travel_date, scraped_at DESC)
  WHERE is_outlier = false;

CREATE INDEX IF NOT EXISTS idx_raw_fares_source_scraped
  ON public.raw_fares (source, scraped_at DESC);

CREATE INDEX IF NOT EXISTS idx_daily_index_date
  ON public.daily_index (index_date DESC);

CREATE TABLE IF NOT EXISTS public.scrape_runs (
  id BIGSERIAL PRIMARY KEY,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'running',
  routes_attempted INTEGER DEFAULT 0,
  records_saved INTEGER DEFAULT 0,
  runner TEXT DEFAULT 'github_actions',
  airport_hub CHAR(3),
  trigger_mode TEXT DEFAULT 'batch',
  error_summary TEXT
);

ALTER TABLE public.scrape_runs ADD COLUMN IF NOT EXISTS airport_hub CHAR(3);
ALTER TABLE public.scrape_runs ADD COLUMN IF NOT EXISTS trigger_mode TEXT DEFAULT 'batch';

CREATE TABLE IF NOT EXISTS public.fare_alerts (
  id TEXT PRIMARY KEY,
  origin CHAR(3) NOT NULL,
  destination CHAR(3) NOT NULL,
  travel_date DATE,
  target_fare INTEGER NOT NULL,
  contact TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'email',
  ai_auto_buy BOOLEAN DEFAULT true,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.fare_alerts ADD COLUMN IF NOT EXISTS travel_date DATE;

CREATE TABLE IF NOT EXISTS public.api_keys (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  organization TEXT NOT NULL DEFAULT 'Individual',
  tier TEXT NOT NULL DEFAULT 'free',
  prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  calls_today INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. ALL-INDIA AIRPORT DIRECTORY & ROUTE NETWORK
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.airports (
  iata CHAR(3) PRIMARY KEY,
  icao VARCHAR(8),
  name TEXT NOT NULL,
  city TEXT,
  state_name TEXT,
  iso_region VARCHAR(12),
  region TEXT,
  airport_type TEXT,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  elevation_ft INTEGER,
  hub_tier SMALLINT NOT NULL DEFAULT 3, -- 1 = Metro Hub, 2 = State/City Hub, 3 = UDAN/Regional
  annual_pax BIGINT NOT NULL DEFAULT 0,
  dep_fee_inr INTEGER NOT NULL DEFAULT 500,
  is_scheduled BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_airports_tier_pax
  ON public.airports (hub_tier ASC, annual_pax DESC);

CREATE TABLE IF NOT EXISTS public.routes (
  id BIGSERIAL PRIMARY KEY,
  origin CHAR(3) NOT NULL,
  destination CHAR(3) NOT NULL,
  distance_km INTEGER NOT NULL,
  dgca_annual_pax BIGINT NOT NULL DEFAULT 0,
  route_tier SMALLINT NOT NULL DEFAULT 3,
  in_cpi_basket BOOLEAN NOT NULL DEFAULT false,
  cpi_weight NUMERIC DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_scraped_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (origin, destination)
);

CREATE INDEX IF NOT EXISTS idx_routes_origin_pax
  ON public.routes (origin, dgca_annual_pax DESC)
  WHERE is_active = true;

-- ============================================================================
-- 3. RICH GRANULAR FLIGHT OFFERS (EXACT DATE + AIRCRAFT + TERMINALS + BAGGAGE)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.flight_offers (
  id BIGSERIAL PRIMARY KEY,
  origin CHAR(3) NOT NULL,
  destination CHAR(3) NOT NULL,
  travel_date DATE NOT NULL,
  scraped_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  advance_days INTEGER,
  carrier TEXT NOT NULL,
  airline_code VARCHAR(8),
  flight_number VARCHAR(20),
  dep_time_local VARCHAR(16),
  arr_time_local VARCHAR(20),
  duration_mins INTEGER,
  stops SMALLINT NOT NULL DEFAULT 0,
  layover_airports TEXT[] DEFAULT '{}',
  aircraft_type TEXT,
  aircraft_icao VARCHAR(16),
  dep_terminal VARCHAR(16),
  arr_terminal VARCHAR(16),
  cabin_class TEXT NOT NULL DEFAULT 'Economy',
  fare_brand TEXT,
  baggage_checkin_kg INTEGER,
  baggage_cabin_kg INTEGER,
  co2_kg INTEGER,
  base_fare INTEGER NOT NULL,
  taxes INTEGER NOT NULL DEFAULT 0,
  total_fare INTEGER NOT NULL,
  currency VARCHAR(6) NOT NULL DEFAULT 'INR',
  provider_source TEXT NOT NULL DEFAULT 'google_flights',
  is_outlier BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_flight_offers_exact_lookup
  ON public.flight_offers (origin, destination, travel_date, scraped_at DESC)
  WHERE is_outlier = false;

CREATE INDEX IF NOT EXISTS idx_flight_offers_hub_departures
  ON public.flight_offers (origin, scraped_at DESC)
  WHERE is_outlier = false;

-- ============================================================================
-- 4. 10+ YEAR GOVERNMENT DGCA & MACRO AVIATION TABLES (2015 - PRESENT)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.dgca_monthly_traffic (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  origin CHAR(3) NOT NULL,
  destination CHAR(3) NOT NULL,
  passengers BIGINT NOT NULL DEFAULT 0,
  freight_tonnes NUMERIC DEFAULT 0,
  PRIMARY KEY (year, month, origin, destination)
);

CREATE INDEX IF NOT EXISTS idx_dgca_route_ym
  ON public.dgca_monthly_traffic (origin, destination, year DESC, month DESC);

CREATE TABLE IF NOT EXISTS public.dgca_carrier_monthly (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  airline TEXT NOT NULL,
  service_type TEXT NOT NULL,
  aircraft_km NUMERIC,
  passengers BIGINT,
  passenger_km NUMERIC,
  seat_km NUMERIC,
  freight_tonnes NUMERIC,
  passenger_load_factor NUMERIC,
  weight_load_factor NUMERIC,
  PRIMARY KEY (year, month, airline, service_type)
);

CREATE TABLE IF NOT EXISTS public.dgca_airport_monthly (
  year SMALLINT NOT NULL,
  month SMALLINT NOT NULL,
  airport CHAR(3) NOT NULL,
  passengers BIGINT,
  departures INTEGER,
  arrivals INTEGER,
  PRIMARY KEY (year, month, airport)
);

CREATE TABLE IF NOT EXISTS public.atf_fuel_prices (
  price_date DATE NOT NULL,
  city TEXT NOT NULL,
  atf_inr_per_kl NUMERIC NOT NULL,
  brent_usd NUMERIC,
  usd_inr NUMERIC,
  source TEXT NOT NULL DEFAULT 'benchmark',
  PRIMARY KEY (price_date, city)
);

-- ============================================================================
-- 5. CALIBRATED ML FORECASTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ml_forecasts (
  origin CHAR(3) NOT NULL,
  destination CHAR(3) NOT NULL,
  target_date DATE NOT NULL,
  advance_days INTEGER,
  model_version TEXT NOT NULL,
  predicted_p10 INTEGER,
  predicted_p50 INTEGER,
  predicted_p90 INTEGER,
  demand_pressure_score NUMERIC,
  predicted_plf NUMERIC,
  recommended_action TEXT,
  confidence INTEGER,
  mae_inr NUMERIC,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (origin, destination, target_date, model_version)
);

-- ============================================================================
-- 6. FAST POSTGRES SQL RPCs (SUB-50MS ANALYTICS & EXACT-DATE QUERIES)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_route_daily_summary(days_back INTEGER DEFAULT 30)
RETURNS TABLE (
  route_date DATE,
  origin TEXT,
  destination TEXT,
  advance_days INTEGER,
  avg_base_fare NUMERIC,
  min_fare INTEGER,
  max_fare INTEGER,
  sample_count BIGINT
)
LANGUAGE SQL STABLE AS $$
  SELECT
    (scraped_at::date) AS route_date,
    origin,
    destination,
    advance_days,
    ROUND(AVG(base_fare), 2) AS avg_base_fare,
    MIN(base_fare) AS min_fare,
    MAX(base_fare) AS max_fare,
    COUNT(*) AS sample_count
  FROM public.raw_fares
  WHERE is_outlier = false
    AND source NOT IN ('test', 'connection_test')
    AND scraped_at >= NOW() - (days_back || ' days')::INTERVAL
  GROUP BY 1, 2, 3, 4
  ORDER BY 1 DESC, 2, 3, 4;
$$;

CREATE OR REPLACE FUNCTION public.get_exact_date_flights(
  p_origin TEXT,
  p_dest TEXT,
  p_travel_date DATE,
  p_max_age_hours INTEGER DEFAULT 24
)
RETURNS SETOF public.flight_offers
LANGUAGE SQL STABLE AS $$
  SELECT fo.*
  FROM public.flight_offers fo
  WHERE fo.origin = UPPER(p_origin)
    AND fo.destination = UPPER(p_dest)
    AND fo.travel_date = p_travel_date
    AND fo.is_outlier = false
    AND fo.scraped_at >= NOW() - (p_max_age_hours || ' hours')::INTERVAL
  ORDER BY fo.total_fare ASC, fo.scraped_at DESC
  LIMIT 60;
$$;

CREATE OR REPLACE FUNCTION public.get_airport_hub_snapshot(p_origin TEXT)
RETURNS TABLE (
  destination CHAR(3),
  city TEXT,
  distance_km INTEGER,
  dgca_annual_pax BIGINT,
  latest_min_fare INTEGER,
  offer_count BIGINT,
  last_scraped TIMESTAMPTZ
)
LANGUAGE SQL STABLE AS $$
  SELECT
    r.destination,
    a.city,
    r.distance_km,
    r.dgca_annual_pax,
    MIN(fo.total_fare) AS latest_min_fare,
    COUNT(fo.id) AS offer_count,
    MAX(fo.scraped_at) AS last_scraped
  FROM public.routes r
  LEFT JOIN public.airports a ON a.iata = r.destination
  LEFT JOIN public.flight_offers fo
    ON fo.origin = r.origin
   AND fo.destination = r.destination
   AND fo.is_outlier = false
   AND fo.scraped_at >= NOW() - INTERVAL '7 days'
  WHERE r.origin = UPPER(p_origin)
    AND r.is_active = true
  GROUP BY r.destination, a.city, r.distance_km, r.dgca_annual_pax
  ORDER BY r.dgca_annual_pax DESC, MIN(fo.total_fare) ASC NULLS LAST
  LIMIT 40;
$$;

-- ============================================================================
-- 7. ROW LEVEL SECURITY POLICIES
-- ============================================================================
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'raw_fares', 'daily_index', 'route_daily_avg',
    'airports', 'routes', 'flight_offers',
    'dgca_monthly_traffic', 'dgca_carrier_monthly', 'dgca_airport_monthly',
    'atf_fuel_prices', 'ml_forecasts', 'scrape_runs'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "Public read %s" ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE POLICY "Public read %s" ON public.%I FOR SELECT USING (true);', tbl, tbl);
  END LOOP;
END $$;
