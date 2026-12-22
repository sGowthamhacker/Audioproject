-- Ringtone Studio — Supabase Analytics, Merged Rollups, Fallback Tracking & Admin Manager Schema
-- Run this SQL once in your Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- Safe to re-run: all statements use IF NOT EXISTS / CREATE OR REPLACE / DROP IF EXISTS / ON CONFLICT DO NOTHING.
--
-- Storage design (keeps DB tiny even with 100,000+ user requests):
--   • usage_monthly_rollup    : 1 row per UTC month (~12 rows/year)
--   • usage_daily_rollup      : 1 row per UTC day   (~365 rows/year)
--   • provider_usage_monthly  : ~35 rows per UTC month (~420 rows/year)
--   • usage_events            : capped recent Activity Log only (auto-pruned to latest 300 rows)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Capped recent activity log table (auto-pruned by server; totals live in rollup tables below)
CREATE TABLE IF NOT EXISTS public.usage_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL CHECK (event_type IN ('source_load', 'song_analyze', 'ringtone_export', 'human_verify')),
  status text NOT NULL CHECK (status IN ('success', 'failed')),
  source_type text CHECK (source_type IS NULL OR source_type IN ('file', 'url', 'youtube')),
  export_format text CHECK (export_format IS NULL OR export_format IN ('mp3', 'm4r', 'wav')),
  track_title text,
  moods text[] DEFAULT '{}'::text[],
  duration_sec numeric(10, 2),
  latency_ms integer,
  visitor_hash text NOT NULL,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Upgrade existing usage_events table with provider / model / monthly cycle columns
ALTER TABLE public.usage_events
  ADD COLUMN IF NOT EXISTS provider text,
  ADD COLUMN IF NOT EXISTS model_used text,
  ADD COLUMN IF NOT EXISTS is_fallback boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS billing_month text;

UPDATE public.usage_events
SET billing_month = to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM')
WHERE billing_month IS NULL;

-- Fast indexes for /admin filtering, search, monthly cycles, and pruning
CREATE INDEX IF NOT EXISTS idx_usage_events_created_at ON public.usage_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_usage_events_billing_month ON public.usage_events (billing_month, event_type, status);
CREATE INDEX IF NOT EXISTS idx_usage_events_type_status ON public.usage_events (event_type, status);
CREATE INDEX IF NOT EXISTS idx_usage_events_visitor_hash ON public.usage_events (visitor_hash);
CREATE INDEX IF NOT EXISTS idx_usage_events_moods ON public.usage_events USING GIN (moods);
CREATE INDEX IF NOT EXISTS idx_usage_events_provider ON public.usage_events (provider);

-- 1b. Merged Monthly Rollup Table (1 row per UTC month — 12 rows/year total)
CREATE TABLE IF NOT EXISTS public.usage_monthly_rollup (
  month_key text PRIMARY KEY,           -- UTC 'YYYY-MM', e.g. '2026-12'
  total_requests bigint NOT NULL DEFAULT 0,
  songs_loaded bigint NOT NULL DEFAULT 0,
  songs_analyzed bigint NOT NULL DEFAULT 0,
  songs_analyzed_success bigint NOT NULL DEFAULT 0,
  songs_analyzed_failed bigint NOT NULL DEFAULT 0,
  ringtones_exported bigint NOT NULL DEFAULT 0,
  verifications bigint NOT NULL DEFAULT 0,
  errors bigint NOT NULL DEFAULT 0,
  unique_users bigint NOT NULL DEFAULT 0,
  latency_sum_ms bigint NOT NULL DEFAULT 0,
  latency_count bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 1c. Merged Daily Rollup Table (1 row per UTC day — 365 rows/year total)
CREATE TABLE IF NOT EXISTS public.usage_daily_rollup (
  day text PRIMARY KEY,                 -- UTC 'YYYY-MM-DD', e.g. '2026-12-21'
  month_key text NOT NULL,              -- UTC 'YYYY-MM'
  total_requests bigint NOT NULL DEFAULT 0,
  songs_loaded bigint NOT NULL DEFAULT 0,
  songs_analyzed bigint NOT NULL DEFAULT 0,
  songs_analyzed_success bigint NOT NULL DEFAULT 0,
  songs_analyzed_failed bigint NOT NULL DEFAULT 0,
  ringtones_exported bigint NOT NULL DEFAULT 0,
  verifications bigint NOT NULL DEFAULT 0,
  errors bigint NOT NULL DEFAULT 0,
  unique_users bigint NOT NULL DEFAULT 0,
  latency_sum_ms bigint NOT NULL DEFAULT 0,
  latency_count bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_usage_daily_rollup_month ON public.usage_daily_rollup (month_key);

-- One-time safe backfill from existing usage_events (skipped if month/day already exists)
INSERT INTO public.usage_monthly_rollup (
  month_key,
  total_requests,
  songs_loaded,
  songs_analyzed,
  songs_analyzed_success,
  songs_analyzed_failed,
  ringtones_exported,
  verifications,
  errors,
  unique_users,
  latency_sum_ms,
  latency_count,
  updated_at
)
SELECT
  COALESCE(NULLIF(billing_month, ''), to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM')) AS month_key,
  COUNT(*),
  COUNT(*) FILTER (WHERE event_type = 'source_load' AND status = 'success'),
  COUNT(*) FILTER (WHERE event_type = 'song_analyze'),
  COUNT(*) FILTER (WHERE event_type = 'song_analyze' AND status = 'success'),
  COUNT(*) FILTER (WHERE event_type = 'song_analyze' AND status = 'failed'),
  COUNT(*) FILTER (WHERE event_type = 'ringtone_export' AND status = 'success'),
  COUNT(*) FILTER (WHERE event_type = 'human_verify' AND status = 'success'),
  COUNT(*) FILTER (WHERE status = 'failed'),
  COUNT(DISTINCT visitor_hash),
  COALESCE(SUM(CASE WHEN latency_ms > 0 THEN latency_ms ELSE 0 END), 0),
  COUNT(*) FILTER (WHERE latency_ms > 0),
  now()
FROM public.usage_events
GROUP BY 1
ON CONFLICT (month_key) DO NOTHING;

INSERT INTO public.usage_daily_rollup (
  day,
  month_key,
  total_requests,
  songs_loaded,
  songs_analyzed,
  songs_analyzed_success,
  songs_analyzed_failed,
  ringtones_exported,
  verifications,
  errors,
  unique_users,
  latency_sum_ms,
  latency_count,
  updated_at
)
SELECT
  to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
  to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM') AS month_key,
  COUNT(*),
  COUNT(*) FILTER (WHERE event_type = 'source_load' AND status = 'success'),
  COUNT(*) FILTER (WHERE event_type = 'song_analyze'),
  COUNT(*) FILTER (WHERE event_type = 'song_analyze' AND status = 'success'),
  COUNT(*) FILTER (WHERE event_type = 'song_analyze' AND status = 'failed'),
  COUNT(*) FILTER (WHERE event_type = 'ringtone_export' AND status = 'success'),
  COUNT(*) FILTER (WHERE event_type = 'human_verify' AND status = 'success'),
  COUNT(*) FILTER (WHERE status = 'failed'),
  COUNT(DISTINCT visitor_hash),
  COALESCE(SUM(CASE WHEN latency_ms > 0 THEN latency_ms ELSE 0 END), 0),
  COUNT(*) FILTER (WHERE latency_ms > 0),
  now()
FROM public.usage_events
GROUP BY 1, 2
ON CONFLICT (day) DO NOTHING;

-- Atomic RPC: merge batched deltas into monthly rollup (1 call for N concurrent requests)
CREATE OR REPLACE FUNCTION public.increment_usage_monthly_rollup(
  p_month_key text,
  p_requests bigint DEFAULT 0,
  p_songs_loaded bigint DEFAULT 0,
  p_songs_analyzed bigint DEFAULT 0,
  p_songs_analyzed_success bigint DEFAULT 0,
  p_songs_analyzed_failed bigint DEFAULT 0,
  p_ringtones_exported bigint DEFAULT 0,
  p_verifications bigint DEFAULT 0,
  p_errors bigint DEFAULT 0,
  p_unique_users bigint DEFAULT 0,
  p_latency_sum_ms bigint DEFAULT 0,
  p_latency_count bigint DEFAULT 0
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.usage_monthly_rollup (
    month_key,
    total_requests,
    songs_loaded,
    songs_analyzed,
    songs_analyzed_success,
    songs_analyzed_failed,
    ringtones_exported,
    verifications,
    errors,
    unique_users,
    latency_sum_ms,
    latency_count,
    updated_at
  )
  VALUES (
    p_month_key,
    GREATEST(COALESCE(p_requests, 0), 0),
    GREATEST(COALESCE(p_songs_loaded, 0), 0),
    GREATEST(COALESCE(p_songs_analyzed, 0), 0),
    GREATEST(COALESCE(p_songs_analyzed_success, 0), 0),
    GREATEST(COALESCE(p_songs_analyzed_failed, 0), 0),
    GREATEST(COALESCE(p_ringtones_exported, 0), 0),
    GREATEST(COALESCE(p_verifications, 0), 0),
    GREATEST(COALESCE(p_errors, 0), 0),
    GREATEST(COALESCE(p_unique_users, 0), 0),
    GREATEST(COALESCE(p_latency_sum_ms, 0), 0),
    GREATEST(COALESCE(p_latency_count, 0), 0),
    now()
  )
  ON CONFLICT (month_key)
  DO UPDATE SET
    total_requests = public.usage_monthly_rollup.total_requests + GREATEST(COALESCE(p_requests, 0), 0),
    songs_loaded = public.usage_monthly_rollup.songs_loaded + GREATEST(COALESCE(p_songs_loaded, 0), 0),
    songs_analyzed = public.usage_monthly_rollup.songs_analyzed + GREATEST(COALESCE(p_songs_analyzed, 0), 0),
    songs_analyzed_success = public.usage_monthly_rollup.songs_analyzed_success + GREATEST(COALESCE(p_songs_analyzed_success, 0), 0),
    songs_analyzed_failed = public.usage_monthly_rollup.songs_analyzed_failed + GREATEST(COALESCE(p_songs_analyzed_failed, 0), 0),
    ringtones_exported = public.usage_monthly_rollup.ringtones_exported + GREATEST(COALESCE(p_ringtones_exported, 0), 0),
    verifications = public.usage_monthly_rollup.verifications + GREATEST(COALESCE(p_verifications, 0), 0),
    errors = public.usage_monthly_rollup.errors + GREATEST(COALESCE(p_errors, 0), 0),
    unique_users = public.usage_monthly_rollup.unique_users + GREATEST(COALESCE(p_unique_users, 0), 0),
    latency_sum_ms = public.usage_monthly_rollup.latency_sum_ms + GREATEST(COALESCE(p_latency_sum_ms, 0), 0),
    latency_count = public.usage_monthly_rollup.latency_count + GREATEST(COALESCE(p_latency_count, 0), 0),
    updated_at = now();
END;
$$;

-- Atomic RPC: merge batched deltas into daily rollup (1 call for N concurrent requests)
CREATE OR REPLACE FUNCTION public.increment_usage_daily_rollup(
  p_day text,
  p_month_key text,
  p_requests bigint DEFAULT 0,
  p_songs_loaded bigint DEFAULT 0,
  p_songs_analyzed bigint DEFAULT 0,
  p_songs_analyzed_success bigint DEFAULT 0,
  p_songs_analyzed_failed bigint DEFAULT 0,
  p_ringtones_exported bigint DEFAULT 0,
  p_verifications bigint DEFAULT 0,
  p_errors bigint DEFAULT 0,
  p_unique_users bigint DEFAULT 0,
  p_latency_sum_ms bigint DEFAULT 0,
  p_latency_count bigint DEFAULT 0
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.usage_daily_rollup (
    day,
    month_key,
    total_requests,
    songs_loaded,
    songs_analyzed,
    songs_analyzed_success,
    songs_analyzed_failed,
    ringtones_exported,
    verifications,
    errors,
    unique_users,
    latency_sum_ms,
    latency_count,
    updated_at
  )
  VALUES (
    p_day,
    p_month_key,
    GREATEST(COALESCE(p_requests, 0), 0),
    GREATEST(COALESCE(p_songs_loaded, 0), 0),
    GREATEST(COALESCE(p_songs_analyzed, 0), 0),
    GREATEST(COALESCE(p_songs_analyzed_success, 0), 0),
    GREATEST(COALESCE(p_songs_analyzed_failed, 0), 0),
    GREATEST(COALESCE(p_ringtones_exported, 0), 0),
    GREATEST(COALESCE(p_verifications, 0), 0),
    GREATEST(COALESCE(p_errors, 0), 0),
    GREATEST(COALESCE(p_unique_users, 0), 0),
    GREATEST(COALESCE(p_latency_sum_ms, 0), 0),
    GREATEST(COALESCE(p_latency_count, 0), 0),
    now()
  )
  ON CONFLICT (day)
  DO UPDATE SET
    month_key = EXCLUDED.month_key,
    total_requests = public.usage_daily_rollup.total_requests + GREATEST(COALESCE(p_requests, 0), 0),
    songs_loaded = public.usage_daily_rollup.songs_loaded + GREATEST(COALESCE(p_songs_loaded, 0), 0),
    songs_analyzed = public.usage_daily_rollup.songs_analyzed + GREATEST(COALESCE(p_songs_analyzed, 0), 0),
    songs_analyzed_success = public.usage_daily_rollup.songs_analyzed_success + GREATEST(COALESCE(p_songs_analyzed_success, 0), 0),
    songs_analyzed_failed = public.usage_daily_rollup.songs_analyzed_failed + GREATEST(COALESCE(p_songs_analyzed_failed, 0), 0),
    ringtones_exported = public.usage_daily_rollup.ringtones_exported + GREATEST(COALESCE(p_ringtones_exported, 0), 0),
    verifications = public.usage_daily_rollup.verifications + GREATEST(COALESCE(p_verifications, 0), 0),
    errors = public.usage_daily_rollup.errors + GREATEST(COALESCE(p_errors, 0), 0),
    unique_users = public.usage_daily_rollup.unique_users + GREATEST(COALESCE(p_unique_users, 0), 0),
    latency_sum_ms = public.usage_daily_rollup.latency_sum_ms + GREATEST(COALESCE(p_latency_sum_ms, 0), 0),
    latency_count = public.usage_daily_rollup.latency_count + GREATEST(COALESCE(p_latency_count, 0), 0),
    updated_at = now();
END;
$$;

-- Safe retention RPC: keeps only the latest N activity log rows so usage_events never fills Supabase
CREATE OR REPLACE FUNCTION public.prune_usage_events(p_keep_latest integer DEFAULT 300)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_keep integer := GREATEST(COALESCE(p_keep_latest, 300), 0);
  v_deleted integer := 0;
BEGIN
  IF v_keep = 0 THEN
    DELETE FROM public.usage_events;
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    RETURN v_deleted;
  END IF;

  WITH keep_ids AS (
    SELECT id
    FROM public.usage_events
    ORDER BY created_at DESC
    LIMIT v_keep
  )
  DELETE FROM public.usage_events e
  WHERE NOT EXISTS (SELECT 1 FROM keep_ids k WHERE k.id = e.id);
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

-- 2. Monthly provider/model/mood rollup counters (~35 rows/month total regardless of user count)
CREATE TABLE IF NOT EXISTS public.provider_usage_monthly (
  month_key text NOT NULL,              -- UTC 'YYYY-MM', e.g. '2026-12'
  category text NOT NULL CHECK (category IN ('audio_api', 'ai_model', 'utility_api', 'mood', 'source', 'format')),
  item_key text NOT NULL,
  display_label text NOT NULL,
  is_fallback boolean NOT NULL DEFAULT false,
  total_calls bigint NOT NULL DEFAULT 0,
  success_calls bigint NOT NULL DEFAULT 0,
  failed_calls bigint NOT NULL DEFAULT 0,
  total_latency_ms bigint NOT NULL DEFAULT 0,
  last_used_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (month_key, category, item_key)
);

CREATE INDEX IF NOT EXISTS idx_provider_usage_month ON public.provider_usage_monthly (month_key, category);
CREATE INDEX IF NOT EXISTS idx_provider_usage_item ON public.provider_usage_monthly (category, item_key);

-- Atomic batched delta RPC for provider_usage_monthly (merges multiple concurrent requests into 1 DB call)
CREATE OR REPLACE FUNCTION public.increment_provider_usage_delta(
  p_month_key text,
  p_category text,
  p_item_key text,
  p_display_label text,
  p_is_fallback boolean,
  p_total_delta bigint DEFAULT 1,
  p_success_delta bigint DEFAULT 0,
  p_failed_delta bigint DEFAULT 0,
  p_latency_delta bigint DEFAULT 0
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.provider_usage_monthly (
    month_key,
    category,
    item_key,
    display_label,
    is_fallback,
    total_calls,
    success_calls,
    failed_calls,
    total_latency_ms,
    last_used_at
  )
  VALUES (
    p_month_key,
    p_category,
    p_item_key,
    p_display_label,
    COALESCE(p_is_fallback, false),
    GREATEST(COALESCE(p_total_delta, 0), 0),
    GREATEST(COALESCE(p_success_delta, 0), 0),
    GREATEST(COALESCE(p_failed_delta, 0), 0),
    GREATEST(COALESCE(p_latency_delta, 0), 0),
    now()
  )
  ON CONFLICT (month_key, category, item_key)
  DO UPDATE SET
    display_label = EXCLUDED.display_label,
    is_fallback = EXCLUDED.is_fallback,
    total_calls = public.provider_usage_monthly.total_calls + GREATEST(COALESCE(p_total_delta, 0), 0),
    success_calls = public.provider_usage_monthly.success_calls + GREATEST(COALESCE(p_success_delta, 0), 0),
    failed_calls = public.provider_usage_monthly.failed_calls + GREATEST(COALESCE(p_failed_delta, 0), 0),
    total_latency_ms = public.provider_usage_monthly.total_latency_ms + GREATEST(COALESCE(p_latency_delta, 0), 0),
    last_used_at = now();
END;
$$;

-- Helper note: keep legacy single-call RPC working seamlessly
CREATE OR REPLACE FUNCTION public.increment_provider_usage(
  p_month_key text,
  p_category text,
  p_item_key text,
  p_display_label text,
  p_is_fallback boolean,
  p_is_success boolean,
  p_latency_ms bigint DEFAULT 0
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.provider_usage_monthly (
    month_key,
    category,
    item_key,
    display_label,
    is_fallback,
    total_calls,
    success_calls,
    failed_calls,
    total_latency_ms,
    last_used_at
  )
  VALUES (
    p_month_key,
    p_category,
    p_item_key,
    p_display_label,
    COALESCE(p_is_fallback, false),
    1,
    CASE WHEN p_is_success THEN 1 ELSE 0 END,
    CASE WHEN p_is_success THEN 0 ELSE 1 END,
    GREATEST(COALESCE(p_latency_ms, 0), 0),
    now()
  )
  ON CONFLICT (month_key, category, item_key)
  DO UPDATE SET
    display_label = EXCLUDED.display_label,
    is_fallback = EXCLUDED.is_fallback,
    total_calls = public.provider_usage_monthly.total_calls + 1,
    success_calls = public.provider_usage_monthly.success_calls + CASE WHEN p_is_success THEN 1 ELSE 0 END,
    failed_calls = public.provider_usage_monthly.failed_calls + CASE WHEN p_is_success THEN 0 ELSE 1 END,
    total_latency_ms = public.provider_usage_monthly.total_latency_ms + GREATEST(COALESCE(p_latency_ms, 0), 0),
    last_used_at = now();
END;
$$;

-- 3. Admin credential configuration table (stores only salted scrypt hash)
CREATE TABLE IF NOT EXISTS public.admin_config (
  id text PRIMARY KEY CHECK (id = 'default'),
  password_hash text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Admin server-side sessions table (stores only SHA-256 hash of HttpOnly session cookie)
CREATE TABLE IF NOT EXISTS public.admin_sessions (
  token_hash text PRIMARY KEY,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires_at ON public.admin_sessions (expires_at);

-- 4b. Auto-detected monthly request limits (quotas) per API and AI model
CREATE TABLE IF NOT EXISTS public.provider_limits (
  category text NOT NULL CHECK (category IN ('audio_api', 'ai_model', 'utility_api')),
  item_key text NOT NULL,
  monthly_limit bigint NOT NULL DEFAULT 0 CHECK (monthly_limit >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (category, item_key)
);

-- 5. Summary views backed by merged rollup tables (accurate forever even after pruning usage_events)
CREATE OR REPLACE VIEW public.admin_monthly_summary AS
SELECT
  month_key,
  total_requests,
  songs_loaded,
  songs_analyzed,
  ringtones_exported,
  errors AS failed_requests,
  unique_users
FROM public.usage_monthly_rollup
ORDER BY month_key DESC;

CREATE OR REPLACE VIEW public.admin_daily_summary AS
SELECT
  day,
  total_requests,
  songs_loaded,
  songs_analyzed,
  ringtones_exported,
  errors AS failed_requests,
  unique_users
FROM public.usage_daily_rollup
ORDER BY day DESC;

-- 6. Row Level Security (RLS)
-- Your server uses SUPABASE_SERVICE_ROLE_KEY which bypasses RLS automatically.
-- For strictest production lock-down, remove the anon policies below if you only use service_role.
ALTER TABLE public.usage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_monthly_rollup ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_daily_rollup ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_usage_monthly ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "allow_server_anon_all_usage_events" ON public.usage_events;
CREATE POLICY "allow_server_anon_all_usage_events"
  ON public.usage_events FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_server_anon_all_usage_monthly_rollup" ON public.usage_monthly_rollup;
CREATE POLICY "allow_server_anon_all_usage_monthly_rollup"
  ON public.usage_monthly_rollup FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_server_anon_all_usage_daily_rollup" ON public.usage_daily_rollup;
CREATE POLICY "allow_server_anon_all_usage_daily_rollup"
  ON public.usage_daily_rollup FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_server_anon_all_provider_usage_monthly" ON public.provider_usage_monthly;
CREATE POLICY "allow_server_anon_all_provider_usage_monthly"
  ON public.provider_usage_monthly FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_server_anon_all_provider_limits" ON public.provider_limits;
CREATE POLICY "allow_server_anon_all_provider_limits"
  ON public.provider_limits FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_server_anon_all_admin_config" ON public.admin_config;
CREATE POLICY "allow_server_anon_all_admin_config"
  ON public.admin_config FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_server_anon_all_admin_sessions" ON public.admin_sessions;
CREATE POLICY "allow_server_anon_all_admin_sessions"
  ON public.admin_sessions FOR ALL TO anon USING (true) WITH CHECK (true);

-- OPTIONAL ONE-TIME CLEANUP (run after confirming usage_monthly_rollup has your counts):
-- SELECT public.prune_usage_events(300);
