-- ============================================================================
-- MourTrading — Shared Real-Time Signals & Pro Subscriptions Schema
-- Run this script once in Supabase Dashboard -> SQL Editor.
-- Safe & idempotent: preserves existing rows and enables Realtime.
-- ============================================================================

-- 1. Upgrade `signals` table for Manual/Auto/Pro Signals + Live TP/SL Closure
ALTER TABLE public.signals DROP CONSTRAINT IF EXISTS signals_source_check;
ALTER TABLE public.signals
  ADD CONSTRAINT signals_source_check CHECK (source IN ('ADMIN', 'AUTO', 'AI'));

ALTER TABLE public.signals ADD COLUMN IF NOT EXISTS trade_type text NOT NULL DEFAULT 'SPOT_BUY';
ALTER TABLE public.signals ADD COLUMN IF NOT EXISTS direction text NOT NULL DEFAULT 'LONG';
ALTER TABLE public.signals ADD COLUMN IF NOT EXISTS access_tier text NOT NULL DEFAULT 'FREE';
ALTER TABLE public.signals ADD COLUMN IF NOT EXISTS close_price numeric;
ALTER TABLE public.signals ADD COLUMN IF NOT EXISTS closed_at timestamptz;
ALTER TABLE public.signals ALTER COLUMN created_by TYPE text USING created_by::text;

-- 2. Create `pro_requests` table for E-Wallet / Binance Pay payment proofs
CREATE TABLE IF NOT EXISTS public.pro_requests (
  id text PRIMARY KEY,
  email text NOT NULL,
  payer_email text,
  cycle text NOT NULL DEFAULT 'monthly' CHECK (cycle IN ('monthly', 'annual')),
  amount_usd numeric NOT NULL DEFAULT 5,
  wallet_method text NOT NULL DEFAULT 'Binance Pay',
  payment_reference text NOT NULL,
  note text,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pro_requests_email ON public.pro_requests (lower(email), created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pro_requests_status ON public.pro_requests (status, created_at DESC);

-- 3. Create `pro_subscriptions` table for 30-day / annual / lifetime Pro access
CREATE TABLE IF NOT EXISTS public.pro_subscriptions (
  id text PRIMARY KEY,
  email text UNIQUE NOT NULL,
  is_pro boolean NOT NULL DEFAULT true,
  plan text NOT NULL DEFAULT 'pro' CHECK (plan IN ('free', 'pro')),
  cycle text NOT NULL DEFAULT 'monthly' CHECK (cycle IN ('monthly', 'annual', 'lifetime')),
  activated_by text NOT NULL DEFAULT 'admin',
  activated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  note text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pro_subscriptions_email ON public.pro_subscriptions (lower(email));

-- 4. Row Level Security (RLS) policies for shared Clerk + Supabase client access
ALTER TABLE public.signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.signal_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pro_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pro_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "signals_select_all" ON public.signals;
DROP POLICY IF EXISTS "signals_admin_insert" ON public.signals;
DROP POLICY IF EXISTS "signals_admin_update" ON public.signals;
DROP POLICY IF EXISTS "signals_admin_delete" ON public.signals;
DROP POLICY IF EXISTS "signals_shared_all" ON public.signals;
CREATE POLICY "signals_shared_all" ON public.signals
  FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "signal_events_select_all" ON public.signal_events;
DROP POLICY IF EXISTS "signal_events_admin_write" ON public.signal_events;
DROP POLICY IF EXISTS "signal_events_shared_all" ON public.signal_events;
CREATE POLICY "signal_events_shared_all" ON public.signal_events
  FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "pro_requests_shared_all" ON public.pro_requests;
CREATE POLICY "pro_requests_shared_all" ON public.pro_requests
  FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "pro_subscriptions_shared_all" ON public.pro_subscriptions;
CREATE POLICY "pro_subscriptions_shared_all" ON public.pro_subscriptions
  FOR ALL USING (true) WITH CHECK (true);

-- 5. Enable Supabase Realtime publication for live multi-user sync
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'signals'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.signals;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'signal_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.signal_events;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'pro_requests'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.pro_requests;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'pro_subscriptions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.pro_subscriptions;
  END IF;
END $$;
