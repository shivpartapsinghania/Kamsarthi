-- ====================================================================
-- KAAMSAATHI AI - MIGRATION 004:
-- SCHEDULER LOCKS, RSS SYNC TRACKING, & FINANCIAL LEDGER HARDENING
-- ====================================================================

-- 1. Distributed Locks & Execution History for Background Jobs
CREATE TABLE IF NOT EXISTS public.background_job_locks (
    job_id VARCHAR(64) PRIMARY KEY,
    locked_by VARCHAR(128) NOT NULL,
    locked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS public.background_job_executions (
    id VARCHAR(64) PRIMARY KEY,
    job_id VARCHAR(64) NOT NULL,
    trigger_source VARCHAR(32) NOT NULL DEFAULT 'external_cron',
    idempotency_key VARCHAR(128) UNIQUE,
    status VARCHAR(32) NOT NULL,
    result_summary TEXT,
    error_message TEXT,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ,
    duration_ms INT
);

CREATE INDEX IF NOT EXISTS idx_bg_exec_job_started ON public.background_job_executions(job_id, started_at DESC);

-- 2. Official Government Feed Sync Tracking
CREATE TABLE IF NOT EXISTS public.feed_sync_runs (
    id VARCHAR(64) PRIMARY KEY,
    feed_key VARCHAR(128) NOT NULL,
    feed_name VARCHAR(255) NOT NULL,
    feed_url TEXT,
    status VARCHAR(32) NOT NULL,
    items_fetched INT NOT NULL DEFAULT 0,
    items_inserted INT NOT NULL DEFAULT 0,
    duplicates_skipped INT NOT NULL DEFAULT 0,
    error_message TEXT,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_feed_sync_runs_synced ON public.feed_sync_runs(synced_at DESC);

-- Enable Admin-Only RLS on Operational Tables
ALTER TABLE public.background_job_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.background_job_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feed_sync_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bg_locks_admin_only ON public.background_job_locks;
CREATE POLICY bg_locks_admin_only ON public.background_job_locks
    FOR ALL TO authenticated
    USING (public.current_app_user_role() = 'admin')
    WITH CHECK (public.current_app_user_role() = 'admin');

DROP POLICY IF EXISTS bg_exec_admin_only ON public.background_job_executions;
CREATE POLICY bg_exec_admin_only ON public.background_job_executions
    FOR ALL TO authenticated
    USING (public.current_app_user_role() = 'admin')
    WITH CHECK (public.current_app_user_role() = 'admin');

DROP POLICY IF EXISTS feed_sync_admin_only ON public.feed_sync_runs;
CREATE POLICY feed_sync_admin_only ON public.feed_sync_runs
    FOR ALL TO authenticated
    USING (public.current_app_user_role() = 'admin')
    WITH CHECK (public.current_app_user_role() = 'admin');

-- 3. News Articles Verification & Duplicate Checksum Hardening
ALTER TABLE public.news_articles
    ADD COLUMN IF NOT EXISTS duplicate_checksum VARCHAR(64),
    ADD COLUMN IF NOT EXISTS verification_status VARCHAR(32) NOT NULL DEFAULT 'pending_admin_review',
    ADD COLUMN IF NOT EXISTS verified_by_admin_id VARCHAR(64),
    ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS sync_batch_id VARCHAR(64);

CREATE UNIQUE INDEX IF NOT EXISTS idx_news_duplicate_checksum
    ON public.news_articles(duplicate_checksum)
    WHERE duplicate_checksum IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_news_verification_status
    ON public.news_articles(verification_status, published_at DESC);

-- 4. Work Diary & Payment Record Financial Integrity Hardening
ALTER TABLE public.work_diaries
    ADD COLUMN IF NOT EXISTS confirmed_by_employer_id VARCHAR(64) REFERENCES public.users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ;

DO $$ BEGIN
    ALTER TABLE public.work_diaries ADD CONSTRAINT chk_diary_positive_wage CHECK (agreed_daily_wage > 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE public.work_diaries ADD CONSTRAINT chk_diary_valid_hours CHECK (hours_worked > 0 AND hours_worked <= 24);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE public.work_diaries ADD CONSTRAINT chk_diary_valid_overtime CHECK (overtime_hours >= 0 AND overtime_hours <= 16);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE public.work_diaries ADD CONSTRAINT chk_diary_nonneg_payment CHECK (payment_received >= 0 AND balance_pending >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.payment_records
    ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(128),
    ADD COLUMN IF NOT EXISTS confirmation_status VARCHAR(32) NOT NULL DEFAULT 'worker_reported',
    ADD COLUMN IF NOT EXISTS confirmed_by VARCHAR(64),
    ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_records_idempotency
    ON public.payment_records(idempotency_key)
    WHERE idempotency_key IS NOT NULL;

-- Additional query performance indexes
CREATE INDEX IF NOT EXISTS idx_applications_worker_applied ON public.job_applications(worker_id, applied_at DESC);
CREATE INDEX IF NOT EXISTS idx_applications_employer_applied ON public.job_applications(employer_id, applied_at DESC);
CREATE INDEX IF NOT EXISTS idx_work_diaries_worker_status ON public.work_diaries(worker_id, status);
CREATE INDEX IF NOT EXISTS idx_complaints_reporter_created ON public.complaints(reporter_id, created_at DESC);

-- 5. Hardened Atomic Payment Ledger RPC (Enforces Idempotency, Balance Check, & Role-Based Confirmation)
DROP FUNCTION IF EXISTS public.record_diary_payment_tx(VARCHAR, VARCHAR, VARCHAR, INT, TEXT, VARCHAR);

CREATE OR REPLACE FUNCTION public.record_diary_payment_tx(
    p_diary_id VARCHAR(64),
    p_actor_id VARCHAR(64),
    p_actor_role VARCHAR(32),
    p_amount INT,
    p_note TEXT,
    p_ip VARCHAR(64) DEFAULT '0.0.0.0',
    p_idempotency_key VARCHAR(128) DEFAULT NULL
)
RETURNS public.work_diaries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_entry public.work_diaries%ROWTYPE;
    v_new_received INT;
    v_new_pending INT;
    v_new_status diary_status_type;
    v_is_employer_or_admin BOOLEAN;
    v_conf_status VARCHAR(32);
BEGIN
    IF p_amount <= 0 THEN
        RAISE EXCEPTION 'INVALID_PAYMENT_AMOUNT';
    END IF;

    IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
        IF EXISTS (SELECT 1 FROM public.payment_records WHERE idempotency_key = p_idempotency_key) THEN
            RAISE EXCEPTION 'DUPLICATE_PAYMENT';
        END IF;
    END IF;

    SELECT * INTO v_entry FROM public.work_diaries WHERE id = p_diary_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'DIARY_NOT_FOUND';
    END IF;

    IF p_actor_role <> 'admin' AND v_entry.worker_id <> p_actor_id AND v_entry.employer_id <> p_actor_id THEN
        RAISE EXCEPTION 'RLS_VIOLATION';
    END IF;

    IF p_amount > v_entry.balance_pending THEN
        RAISE EXCEPTION 'PAYMENT_EXCEEDS_BALANCE';
    END IF;

    v_is_employer_or_admin := (
        p_actor_role = 'admin'
        OR (v_entry.employer_id IS NOT NULL AND v_entry.employer_id = p_actor_id)
    );

    v_new_received := v_entry.payment_received + p_amount;
    v_new_pending := GREATEST(0, v_entry.total_earned - v_new_received);
    v_new_status := CASE
        WHEN v_new_pending = 0 AND v_is_employer_or_admin THEN 'employer_confirmed'::diary_status_type
        ELSE v_entry.status
    END;
    v_conf_status := CASE
        WHEN v_is_employer_or_admin THEN 'employer_confirmed'
        ELSE 'worker_reported'
    END;

    UPDATE public.work_diaries
    SET payment_received = v_new_received,
        balance_pending = v_new_pending,
        status = v_new_status,
        confirmed_by_employer_id = CASE
            WHEN v_is_employer_or_admin AND v_new_pending = 0 THEN p_actor_id
            ELSE confirmed_by_employer_id
        END,
        confirmed_at = CASE
            WHEN v_is_employer_or_admin AND v_new_pending = 0 THEN NOW()
            ELSE confirmed_at
        END,
        notes = CASE
            WHEN p_note IS NOT NULL AND length(trim(p_note)) > 0
            THEN COALESCE(notes || ' | ', '') || 'Payment update (' || v_conf_status || '): +Rs ' || p_amount || ' (' || p_note || ')'
            ELSE notes
        END,
        updated_at = NOW()
    WHERE id = p_diary_id
    RETURNING * INTO v_entry;

    INSERT INTO public.payment_records (
        id, diary_id, worker_id, employer_id, amount, note, recorded_by,
        idempotency_key, confirmation_status, confirmed_by, confirmed_at
    )
    VALUES (
        'pay_' || replace(gen_random_uuid()::text, '-', ''),
        p_diary_id,
        v_entry.worker_id,
        v_entry.employer_id,
        p_amount,
        p_note,
        p_actor_id,
        NULLIF(trim(COALESCE(p_idempotency_key, '')), ''),
        v_conf_status,
        CASE WHEN v_is_employer_or_admin THEN p_actor_id ELSE NULL END,
        CASE WHEN v_is_employer_or_admin THEN NOW() ELSE NULL END
    );

    INSERT INTO public.audit_logs (id, actor_id, actor_role, action, details, ip_address)
    VALUES (
        'log_' || replace(gen_random_uuid()::text, '-', ''),
        p_actor_id,
        p_actor_role,
        CASE WHEN v_is_employer_or_admin THEN 'PAYMENT_CONFIRMED_BY_EMPLOYER' ELSE 'PAYMENT_REPORTED_BY_WORKER' END,
        'Recorded Rs ' || p_amount || ' (' || v_conf_status || ') for entry ' || p_diary_id || '. Remaining balance: Rs ' || v_new_pending,
        p_ip
    );

    RETURN v_entry;
END;
$$;

-- 6. Explicit Employer/Admin Confirmation RPC
CREATE OR REPLACE FUNCTION public.confirm_work_diary_tx(
    p_diary_id VARCHAR(64),
    p_actor_id VARCHAR(64),
    p_actor_role VARCHAR(32),
    p_ip VARCHAR(64) DEFAULT '0.0.0.0'
)
RETURNS public.work_diaries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_entry public.work_diaries%ROWTYPE;
BEGIN
    SELECT * INTO v_entry FROM public.work_diaries WHERE id = p_diary_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'DIARY_NOT_FOUND';
    END IF;

    IF p_actor_role <> 'admin' AND (v_entry.employer_id IS NULL OR v_entry.employer_id <> p_actor_id) THEN
        RAISE EXCEPTION 'RLS_VIOLATION';
    END IF;

    UPDATE public.work_diaries
    SET status = 'employer_confirmed',
        confirmed_by_employer_id = p_actor_id,
        confirmed_at = NOW(),
        updated_at = NOW()
    WHERE id = p_diary_id
    RETURNING * INTO v_entry;

    UPDATE public.payment_records
    SET confirmation_status = 'employer_confirmed',
        confirmed_by = p_actor_id,
        confirmed_at = NOW()
    WHERE diary_id = p_diary_id
      AND confirmation_status = 'worker_reported';

    INSERT INTO public.audit_logs (id, actor_id, actor_role, action, details, ip_address)
    VALUES (
        'log_' || replace(gen_random_uuid()::text, '-', ''),
        p_actor_id,
        p_actor_role,
        'WORK_DIARY_EMPLOYER_CONFIRMED',
        'Confirmed work diary & settlement status for entry ' || p_diary_id || '.',
        p_ip
    );

    RETURN v_entry;
END;
$$;
