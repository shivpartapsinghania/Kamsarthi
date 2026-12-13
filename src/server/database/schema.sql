-- ====================================================================
-- KAAMSAATHI AI - CANONICAL POSTGRESQL / SUPABASE SCHEMA & RLS
-- Keep synchronized with /supabase/migrations/001_initial_schema.sql,
-- 002_rls_policies.sql, and 003_transactions.sql.
-- Target Engines: Supabase PostgreSQL 15+ with PostGIS & pgcrypto
-- ====================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "postgis";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. ENUMS
DO $$ BEGIN
    CREATE TYPE user_role_type AS ENUM ('worker', 'employer', 'admin');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE user_account_status_type AS ENUM ('active', 'under_review', 'suspended', 'appeal_pending');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE kyc_status_type AS ENUM ('unverified', 'pending', 'verified', 'rejected');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE job_status_type AS ENUM ('open', 'closed', 'paused');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE application_status_type AS ENUM ('applied', 'shortlisted', 'hired', 'rejected');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE diary_status_type AS ENUM ('recorded', 'employer_confirmed', 'disputed');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE complaint_status_type AS ENUM ('submitted', 'under_review', 'action_taken', 'dismissed');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE appeal_status_type AS ENUM ('submitted', 'under_review', 'appeal_approved', 'appeal_rejected');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- 2. CORE USERS TABLE (Mapped securely to Supabase auth.users via auth_user_id)
CREATE TABLE IF NOT EXISTS public.users (
    id VARCHAR(64) PRIMARY KEY,
    auth_user_id UUID UNIQUE,
    name VARCHAR(255) NOT NULL,
    phone_masked VARCHAR(32) NOT NULL,
    phone_hash VARCHAR(128) NOT NULL,
    role user_role_type NOT NULL DEFAULT 'worker',
    email VARCHAR(255) UNIQUE,
    avatar_url TEXT,
    preferred_language VARCHAR(8) NOT NULL DEFAULT 'hi',
    city VARCHAR(128) NOT NULL DEFAULT 'Bengaluru',
    state VARCHAR(128) NOT NULL DEFAULT 'Karnataka',
    verified_mobile BOOLEAN NOT NULL DEFAULT FALSE,
    verified_identity BOOLEAN NOT NULL DEFAULT FALSE,
    verified_business BOOLEAN NOT NULL DEFAULT FALSE,
    verified_skills BOOLEAN NOT NULL DEFAULT FALSE,
    kyc_status kyc_status_type NOT NULL DEFAULT 'pending',
    status user_account_status_type NOT NULL DEFAULT 'active',
    suspension_reason TEXT,
    kyc_details JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_auth_user_id ON public.users(auth_user_id);
CREATE INDEX IF NOT EXISTS idx_users_role ON public.users(role);
CREATE INDEX IF NOT EXISTS idx_users_phone_hash ON public.users(phone_hash);
CREATE INDEX IF NOT EXISTS idx_users_city_state ON public.users(city, state);
CREATE INDEX IF NOT EXISTS idx_users_status ON public.users(status);

-- 3. WORKER PROFILES
CREATE TABLE IF NOT EXISTS public.worker_profiles (
    user_id VARCHAR(64) PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
    occupation VARCHAR(128) NOT NULL,
    skills TEXT[] NOT NULL DEFAULT '{}',
    experience_years INT NOT NULL DEFAULT 0,
    expected_daily_wage INT NOT NULL DEFAULT 700,
    expected_monthly_wage INT,
    availability VARCHAR(32) NOT NULL DEFAULT 'immediate',
    rating NUMERIC(3,2) NOT NULL DEFAULT 5.00,
    completed_jobs_count INT NOT NULL DEFAULT 0,
    latitude NUMERIC(10, 6) NOT NULL DEFAULT 12.9716,
    longitude NUMERIC(10, 6) NOT NULL DEFAULT 77.5946,
    geom GEOMETRY(Point, 4326),
    city VARCHAR(128) NOT NULL DEFAULT 'Bengaluru',
    area VARCHAR(128) NOT NULL DEFAULT 'Central',
    state VARCHAR(128) NOT NULL DEFAULT 'Karnataka',
    pincode VARCHAR(16) NOT NULL DEFAULT '560001',
    bio TEXT,
    emergency_contacts JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_worker_occupation ON public.worker_profiles(occupation);
CREATE INDEX IF NOT EXISTS idx_worker_skills ON public.worker_profiles USING GIN(skills);
CREATE INDEX IF NOT EXISTS idx_worker_wage ON public.worker_profiles(expected_daily_wage);
CREATE INDEX IF NOT EXISTS idx_worker_geom ON public.worker_profiles USING GIST(geom);

-- 4. EMPLOYER PROFILES
CREATE TABLE IF NOT EXISTS public.employer_profiles (
    user_id VARCHAR(64) PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
    company_name VARCHAR(255) NOT NULL,
    business_type VARCHAR(128) NOT NULL,
    gstin VARCHAR(32),
    business_address TEXT NOT NULL,
    verified_at TIMESTAMPTZ,
    rating NUMERIC(3,2) NOT NULL DEFAULT 5.00,
    total_hires INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_employer_company ON public.employer_profiles(company_name);
CREATE INDEX IF NOT EXISTS idx_employer_gstin ON public.employer_profiles(gstin);

-- 5. JOBS TABLE (PostGIS Geospatial Discovery)
CREATE TABLE IF NOT EXISTS public.jobs (
    id VARCHAR(64) PRIMARY KEY,
    employer_id VARCHAR(64) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    employer_name VARCHAR(255) NOT NULL,
    employer_verified BOOLEAN NOT NULL DEFAULT FALSE,
    title VARCHAR(255) NOT NULL,
    occupation VARCHAR(128) NOT NULL,
    required_skills TEXT[] NOT NULL DEFAULT '{}',
    wage_amount INT NOT NULL,
    wage_type VARCHAR(32) NOT NULL DEFAULT 'daily',
    latitude NUMERIC(10, 6) NOT NULL,
    longitude NUMERIC(10, 6) NOT NULL,
    geom GEOMETRY(Point, 4326),
    city VARCHAR(128) NOT NULL,
    area VARCHAR(128) NOT NULL,
    state VARCHAR(128) NOT NULL,
    pincode VARCHAR(16) NOT NULL,
    landmark VARCHAR(255),
    vacancies INT NOT NULL DEFAULT 1,
    filled_count INT NOT NULL DEFAULT 0,
    working_hours VARCHAR(128) NOT NULL,
    duration VARCHAR(128) NOT NULL,
    perk_accommodation BOOLEAN NOT NULL DEFAULT FALSE,
    perk_food BOOLEAN NOT NULL DEFAULT FALSE,
    perk_transport BOOLEAN NOT NULL DEFAULT FALSE,
    perk_safety_gear BOOLEAN NOT NULL DEFAULT TRUE,
    description TEXT NOT NULL,
    status job_status_type NOT NULL DEFAULT 'open',
    is_sample_listing BOOLEAN NOT NULL DEFAULT FALSE,
    required_experience_years INT NOT NULL DEFAULT 0,
    posted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_jobs_geom ON public.jobs USING GIST(geom);
CREATE INDEX IF NOT EXISTS idx_jobs_status_occupation ON public.jobs(status, occupation);
CREATE INDEX IF NOT EXISTS idx_jobs_city_pincode ON public.jobs(city, pincode);
CREATE INDEX IF NOT EXISTS idx_jobs_wage ON public.jobs(wage_amount);
CREATE INDEX IF NOT EXISTS idx_jobs_employer ON public.jobs(employer_id);
CREATE INDEX IF NOT EXISTS idx_jobs_posted_at ON public.jobs(posted_at DESC);

-- 6. JOB APPLICATIONS
CREATE TABLE IF NOT EXISTS public.job_applications (
    id VARCHAR(64) PRIMARY KEY,
    job_id VARCHAR(64) NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
    job_title VARCHAR(255) NOT NULL,
    employer_id VARCHAR(64) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    employer_name VARCHAR(255) NOT NULL,
    worker_id VARCHAR(64) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    worker_name VARCHAR(255) NOT NULL,
    worker_phone_masked VARCHAR(32) NOT NULL,
    worker_occupation VARCHAR(128) NOT NULL,
    worker_experience INT NOT NULL DEFAULT 0,
    worker_skills TEXT[] NOT NULL DEFAULT '{}',
    daily_wage_bid INT,
    note TEXT,
    status application_status_type NOT NULL DEFAULT 'applied',
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(job_id, worker_id)
);

CREATE INDEX IF NOT EXISTS idx_applications_job ON public.job_applications(job_id);
CREATE INDEX IF NOT EXISTS idx_applications_worker ON public.job_applications(worker_id);
CREATE INDEX IF NOT EXISTS idx_applications_employer ON public.job_applications(employer_id);
CREATE INDEX IF NOT EXISTS idx_applications_status ON public.job_applications(status);

-- 7. WORK DIARIES, ATTENDANCE & PAYMENT RECORDS
CREATE TABLE IF NOT EXISTS public.work_diaries (
    id VARCHAR(64) PRIMARY KEY,
    worker_id VARCHAR(64) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    employer_id VARCHAR(64) REFERENCES public.users(id) ON DELETE SET NULL,
    employer_name VARCHAR(255) NOT NULL,
    job_title VARCHAR(255),
    work_date DATE NOT NULL,
    hours_worked NUMERIC(4,2) NOT NULL CHECK (hours_worked > 0 AND hours_worked <= 24),
    agreed_daily_wage INT NOT NULL CHECK (agreed_daily_wage > 0),
    overtime_hours NUMERIC(4,2) NOT NULL DEFAULT 0.00 CHECK (overtime_hours >= 0 AND overtime_hours <= 16),
    overtime_wage INT NOT NULL DEFAULT 0,
    total_earned INT NOT NULL,
    payment_received INT NOT NULL DEFAULT 0 CHECK (payment_received >= 0),
    balance_pending INT NOT NULL CHECK (balance_pending >= 0),
    status diary_status_type NOT NULL DEFAULT 'recorded',
    confirmed_by_employer_id VARCHAR(64) REFERENCES public.users(id) ON DELETE SET NULL,
    confirmed_at TIMESTAMPTZ,
    notes TEXT,
    dispute_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_work_diaries_worker ON public.work_diaries(worker_id, work_date DESC);
CREATE INDEX IF NOT EXISTS idx_work_diaries_worker_status ON public.work_diaries(worker_id, status);
CREATE INDEX IF NOT EXISTS idx_work_diaries_employer ON public.work_diaries(employer_id);
CREATE INDEX IF NOT EXISTS idx_work_diaries_pending ON public.work_diaries(balance_pending) WHERE balance_pending > 0;

CREATE TABLE IF NOT EXISTS public.attendance_records (
    id VARCHAR(64) PRIMARY KEY,
    diary_id VARCHAR(64) NOT NULL REFERENCES public.work_diaries(id) ON DELETE CASCADE,
    worker_id VARCHAR(64) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    work_date DATE NOT NULL,
    hours_worked NUMERIC(4,2) NOT NULL,
    overtime_hours NUMERIC(4,2) NOT NULL DEFAULT 0.00,
    status VARCHAR(32) NOT NULL DEFAULT 'present',
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attendance_worker ON public.attendance_records(worker_id, work_date DESC);

CREATE TABLE IF NOT EXISTS public.payment_records (
    id VARCHAR(64) PRIMARY KEY,
    diary_id VARCHAR(64) NOT NULL REFERENCES public.work_diaries(id) ON DELETE CASCADE,
    worker_id VARCHAR(64) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    employer_id VARCHAR(64) REFERENCES public.users(id) ON DELETE SET NULL,
    amount INT NOT NULL CHECK (amount > 0),
    payment_mode VARCHAR(32) NOT NULL DEFAULT 'cash_or_upi',
    note TEXT,
    recorded_by VARCHAR(64) NOT NULL,
    idempotency_key VARCHAR(128) UNIQUE,
    confirmation_status VARCHAR(32) NOT NULL DEFAULT 'worker_reported',
    confirmed_by VARCHAR(64),
    confirmed_at TIMESTAMPTZ,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_records_diary ON public.payment_records(diary_id);
CREATE INDEX IF NOT EXISTS idx_payment_records_worker ON public.payment_records(worker_id, recorded_at DESC);

-- 8. WORKER ALERT PREFERENCES & NOTIFICATIONS
CREATE TABLE IF NOT EXISTS public.worker_alert_preferences (
    user_id VARCHAR(64) PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    preferred_trades TEXT[] NOT NULL DEFAULT '{}',
    max_radius_km INT NOT NULL DEFAULT 25,
    min_daily_wage INT NOT NULL DEFAULT 700,
    alert_sound BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.job_notifications (
    id VARCHAR(64) PRIMARY KEY,
    worker_id VARCHAR(64) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    job_id VARCHAR(64) NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
    job_title VARCHAR(255) NOT NULL,
    occupation VARCHAR(128) NOT NULL,
    employer_name VARCHAR(255) NOT NULL,
    wage_amount INT NOT NULL,
    location_area VARCHAR(255) NOT NULL,
    distance_km NUMERIC(6,2) NOT NULL,
    match_reasons TEXT[] NOT NULL DEFAULT '{}',
    match_score_percent INT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_worker ON public.job_notifications(worker_id, is_read, created_at DESC);

-- 9. COMPLAINTS, EVIDENCE & APPEALS
CREATE TABLE IF NOT EXISTS public.complaints (
    id VARCHAR(64) PRIMARY KEY,
    complaint_id VARCHAR(32) NOT NULL UNIQUE,
    reporter_id VARCHAR(64) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    reporter_role user_role_type NOT NULL,
    target_type VARCHAR(64) NOT NULL,
    target_id VARCHAR(64) NOT NULL,
    target_name VARCHAR(255) NOT NULL,
    reason VARCHAR(128) NOT NULL,
    description TEXT NOT NULL,
    evidence_notes TEXT,
    status complaint_status_type NOT NULL DEFAULT 'submitted',
    admin_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_complaints_code ON public.complaints(complaint_id);
CREATE INDEX IF NOT EXISTS idx_complaints_reporter ON public.complaints(reporter_id);
CREATE INDEX IF NOT EXISTS idx_complaints_target ON public.complaints(target_id);
CREATE INDEX IF NOT EXISTS idx_complaints_status ON public.complaints(status);

CREATE TABLE IF NOT EXISTS public.evidence_items (
    id VARCHAR(64) PRIMARY KEY,
    complaint_id VARCHAR(64) NOT NULL,
    uploader_id VARCHAR(64) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    uploader_name VARCHAR(255) NOT NULL,
    title VARCHAR(255) NOT NULL,
    document_type VARCHAR(64) NOT NULL,
    storage_ref TEXT NOT NULL,
    sha256_checksum VARCHAR(64) NOT NULL,
    notes TEXT,
    verified_by_officer BOOLEAN NOT NULL DEFAULT FALSE,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_evidence_complaint ON public.evidence_items(complaint_id);
CREATE INDEX IF NOT EXISTS idx_evidence_uploader ON public.evidence_items(uploader_id);

CREATE TABLE IF NOT EXISTS public.account_appeals (
    id VARCHAR(64) PRIMARY KEY,
    appeal_id VARCHAR(32) NOT NULL UNIQUE,
    user_id VARCHAR(64) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    user_name VARCHAR(255) NOT NULL,
    user_role user_role_type NOT NULL,
    reason VARCHAR(255) NOT NULL,
    statement TEXT NOT NULL,
    evidence_notes TEXT,
    status appeal_status_type NOT NULL DEFAULT 'submitted',
    admin_remarks TEXT,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ,
    reviewed_by VARCHAR(64)
);

CREATE INDEX IF NOT EXISTS idx_appeals_user ON public.account_appeals(user_id);
CREATE INDEX IF NOT EXISTS idx_appeals_status ON public.account_appeals(status);

-- 10. SECURE UPLOADED DOCUMENTS & KYC VERIFICATIONS
CREATE TABLE IF NOT EXISTS public.uploaded_documents (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    document_type VARCHAR(64) NOT NULL,
    original_name VARCHAR(255) NOT NULL,
    sanitized_filename VARCHAR(255) NOT NULL,
    storage_path TEXT NOT NULL,
    storage_bucket VARCHAR(64) NOT NULL DEFAULT 'local_vault',
    mime_type VARCHAR(64) NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    sha256_checksum VARCHAR(64) NOT NULL,
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_uploaded_docs_user ON public.uploaded_documents(user_id);

CREATE TABLE IF NOT EXISTS public.kyc_verifications (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    provider VARCHAR(64) NOT NULL,
    doc_type VARCHAR(128) NOT NULL,
    masked_ref VARCHAR(128) NOT NULL,
    doc_hash VARCHAR(128) NOT NULL,
    status kyc_status_type NOT NULL DEFAULT 'pending',
    verified_at TIMESTAMPTZ,
    remarks TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kyc_user ON public.kyc_verifications(user_id);

-- 11. IMMUTABLE AUDIT LOGS
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id VARCHAR(64) PRIMARY KEY,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actor_id VARCHAR(64) NOT NULL,
    actor_role VARCHAR(32) NOT NULL,
    action VARCHAR(128) NOT NULL,
    details TEXT NOT NULL,
    ip_address VARCHAR(64) NOT NULL DEFAULT '0.0.0.0'
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON public.audit_logs(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs(actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON public.audit_logs(action);

-- 12. GOVERNMENT INFORMATION CENTRE, SCHEMES, NEWS & LEARNING
CREATE TABLE IF NOT EXISTS public.government_info_items (
    id VARCHAR(64) PRIMARY KEY,
    category VARCHAR(64) NOT NULL,
    title VARCHAR(500) NOT NULL,
    title_hindi VARCHAR(500),
    title_kannada VARCHAR(500),
    department VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    description_hindi TEXT,
    description_kannada TEXT,
    target_occupations TEXT[] NOT NULL DEFAULT '{}',
    state VARCHAR(128) NOT NULL DEFAULT 'All India',
    languages TEXT[] NOT NULL DEFAULT '{en,hi,kn}',
    eligibility_criteria TEXT[] NOT NULL DEFAULT '{}',
    benefits TEXT[] NOT NULL DEFAULT '{}',
    required_documents TEXT[] NOT NULL DEFAULT '{}',
    official_source_url TEXT NOT NULL,
    source_domain VARCHAR(255) NOT NULL,
    is_verified_govt_source BOOLEAN NOT NULL DEFAULT FALSE,
    published_date VARCHAR(32) NOT NULL,
    last_verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_stale BOOLEAN NOT NULL DEFAULT FALSE,
    staleness_days INT NOT NULL DEFAULT 0,
    duplicate_checksum VARCHAR(64) UNIQUE NOT NULL,
    application_steps TEXT[],
    helpline_number VARCHAR(128),
    video_metadata JSONB,
    verified_by_admin_id VARCHAR(64),
    admin_correction_notes TEXT,
    status VARCHAR(32) NOT NULL DEFAULT 'active'
);

CREATE INDEX IF NOT EXISTS idx_gov_info_category ON public.government_info_items(category);
CREATE INDEX IF NOT EXISTS idx_gov_info_state ON public.government_info_items(state);

CREATE TABLE IF NOT EXISTS public.government_schemes (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    hindi_name VARCHAR(255),
    kannada_name VARCHAR(255),
    category VARCHAR(64) NOT NULL,
    target_beneficiaries TEXT NOT NULL,
    description TEXT NOT NULL,
    eligibility TEXT[] NOT NULL DEFAULT '{}',
    benefits TEXT[] NOT NULL DEFAULT '{}',
    required_documents TEXT[] NOT NULL DEFAULT '{}',
    official_url TEXT NOT NULL,
    source_name VARCHAR(255) NOT NULL,
    last_verified VARCHAR(32) NOT NULL,
    state_coverage TEXT[] NOT NULL DEFAULT '{All India}'
);

CREATE TABLE IF NOT EXISTS public.news_articles (
    id VARCHAR(64) PRIMARY KEY,
    headline VARCHAR(500) NOT NULL,
    summary TEXT NOT NULL,
    category VARCHAR(64) NOT NULL,
    source VARCHAR(255) NOT NULL,
    source_url TEXT NOT NULL,
    published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    state VARCHAR(128) NOT NULL DEFAULT 'Central',
    is_official_pib BOOLEAN NOT NULL DEFAULT FALSE,
    duplicate_checksum VARCHAR(64) UNIQUE,
    verification_status VARCHAR(32) NOT NULL DEFAULT 'pending_admin_review',
    verified_by_admin_id VARCHAR(64),
    verified_at TIMESTAMPTZ,
    sync_batch_id VARCHAR(64)
);

CREATE INDEX IF NOT EXISTS idx_news_published ON public.news_articles(published_at DESC);
CREATE INDEX IF NOT EXISTS idx_news_verification_status ON public.news_articles(verification_status, published_at DESC);

CREATE TABLE IF NOT EXISTS public.learning_resources (
    id VARCHAR(64) PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    hindi_title VARCHAR(255),
    kannada_title VARCHAR(255),
    category VARCHAR(64) NOT NULL,
    channel_name VARCHAR(255) NOT NULL,
    duration_minutes INT NOT NULL DEFAULT 10,
    video_url TEXT NOT NULL,
    thumbnail_url TEXT NOT NULL,
    description TEXT NOT NULL,
    level VARCHAR(32) NOT NULL DEFAULT 'Beginner'
);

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

-- ====================================================================
-- ROW LEVEL SECURITY & AUTH.UID() HELPERS
-- ====================================================================
CREATE OR REPLACE FUNCTION public.current_app_user_id()
RETURNS VARCHAR(64)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
  SELECT (SELECT id FROM public.users WHERE auth_user_id = auth.uid() LIMIT 1);
$$;

CREATE OR REPLACE FUNCTION public.current_app_user_role()
RETURNS VARCHAR(32)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
  SELECT (SELECT role::text FROM public.users WHERE auth_user_id = auth.uid() LIMIT 1);
$$;

-- See /supabase/migrations/002_rls_policies.sql and 003_transactions.sql
-- for complete per-table RLS policies and transactional RPC definitions.
