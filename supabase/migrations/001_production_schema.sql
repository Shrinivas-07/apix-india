-- Production Supabase PostgreSQL schema upgrade for FareSync / APIx
-- Run in Supabase SQL Editor to enable scale observability, strict RLS, alerts, and SQL rollups.

-- 1. Performance indexes on existing core tables
CREATE INDEX IF NOT EXISTS idx_raw_fares_route_scraped
  ON public.raw_fares (origin, destination, advance_days, scraped_at DESC)
  WHERE is_outlier = false;

CREATE INDEX IF NOT EXISTS idx_raw_fares_source_scraped
  ON public.raw_fares (source, scraped_at DESC);

CREATE INDEX IF NOT EXISTS idx_daily_index_date
  ON public.daily_index (index_date DESC);

-- 2. Scraper observability log
CREATE TABLE IF NOT EXISTS public.scrape_runs (
  id BIGSERIAL PRIMARY KEY,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'running', -- running | success | partial | failed
  routes_attempted INTEGER DEFAULT 0,
  records_saved INTEGER DEFAULT 0,
  runner TEXT DEFAULT 'github_actions',
  error_summary TEXT
);

-- 3. B2C Fare Drop Alerts
CREATE TABLE IF NOT EXISTS public.fare_alerts (
  id TEXT PRIMARY KEY,
  origin CHAR(3) NOT NULL,
  destination CHAR(3) NOT NULL,
  target_fare INTEGER NOT NULL,
  contact TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'email',
  ai_auto_buy BOOLEAN DEFAULT true,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. B2B Developer API Keys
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

-- 5. Fast SQL aggregation RPC (eliminates Python full-table scans)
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

-- 6. Strict Row Level Security (public read on market tables, service_role only for writes)
ALTER TABLE public.raw_fares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_index ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.route_daily_avg ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read raw_fares" ON public.raw_fares;
CREATE POLICY "Public read raw_fares" ON public.raw_fares FOR SELECT USING (true);

DROP POLICY IF EXISTS "Public read daily_index" ON public.daily_index;
CREATE POLICY "Public read daily_index" ON public.daily_index FOR SELECT USING (true);

DROP POLICY IF EXISTS "Public read route_daily_avg" ON public.route_daily_avg;
CREATE POLICY "Public read route_daily_avg" ON public.route_daily_avg FOR SELECT USING (true);
