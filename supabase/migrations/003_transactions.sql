-- ====================================================================
-- KAAMSAATHI AI - MIGRATION 003: TRANSACTIONAL RPCs & POSTGIS QUERIES
-- Atomic server-side database operations for applications, payments,
-- appeals, and geospatial job discovery.
-- ====================================================================

-- 1. Atomic Job Application Transaction
CREATE OR REPLACE FUNCTION public.apply_to_job_tx(
    p_app_id VARCHAR(64),
    p_job_id VARCHAR(64),
    p_worker_id VARCHAR(64),
    p_daily_wage_bid INT,
    p_note TEXT,
    p_ip VARCHAR(64) DEFAULT '0.0.0.0'
)
RETURNS public.job_applications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_job public.jobs%ROWTYPE;
    v_worker public.users%ROWTYPE;
    v_profile public.worker_profiles%ROWTYPE;
    v_app public.job_applications%ROWTYPE;
BEGIN
    SELECT * INTO v_job FROM public.jobs WHERE id = p_job_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'JOB_NOT_FOUND';
    END IF;

    IF v_job.status <> 'open' THEN
        RAISE EXCEPTION 'JOB_NOT_OPEN';
    END IF;

    IF v_job.filled_count >= v_job.vacancies THEN
        RAISE EXCEPTION 'JOB_VACANCIES_FILLED';
    END IF;

    IF EXISTS (SELECT 1 FROM public.job_applications WHERE job_id = p_job_id AND worker_id = p_worker_id) THEN
        RAISE EXCEPTION 'DUPLICATE_APPLICATION';
    END IF;

    SELECT * INTO v_worker FROM public.users WHERE id = p_worker_id;
    IF NOT FOUND OR v_worker.role <> 'worker' THEN
        RAISE EXCEPTION 'WORKER_NOT_FOUND';
    END IF;

    SELECT * INTO v_profile FROM public.worker_profiles WHERE user_id = p_worker_id;

    INSERT INTO public.job_applications (
        id, job_id, job_title, employer_id, employer_name, worker_id,
        worker_name, worker_phone_masked, worker_occupation, worker_experience,
        worker_skills, daily_wage_bid, note, status
    ) VALUES (
        p_app_id, v_job.id, v_job.title, v_job.employer_id, v_job.employer_name,
        p_worker_id, v_worker.name, v_worker.phone_masked,
        COALESCE(v_profile.occupation, v_job.occupation),
        COALESCE(v_profile.experience_years, 0),
        COALESCE(v_profile.skills, ARRAY[v_job.occupation]),
        COALESCE(p_daily_wage_bid, v_job.wage_amount),
        COALESCE(p_note, 'Ready to start on agreed date.'),
        'applied'
    )
    RETURNING * INTO v_app;

    INSERT INTO public.audit_logs (id, actor_id, actor_role, action, details, ip_address)
    VALUES (
        'log_' || replace(gen_random_uuid()::text, '-', ''),
        p_worker_id,
        'worker',
        'JOB_APPLICATION_SUBMITTED',
        'Applied for ' || v_job.title || ' with bid Rs ' || COALESCE(p_daily_wage_bid, v_job.wage_amount),
        p_ip
    );

    RETURN v_app;
END;
$$;

-- 2. Atomic Work Diary Payment Ledger Update
CREATE OR REPLACE FUNCTION public.record_diary_payment_tx(
    p_diary_id VARCHAR(64),
    p_actor_id VARCHAR(64),
    p_actor_role VARCHAR(32),
    p_amount INT,
    p_note TEXT,
    p_ip VARCHAR(64) DEFAULT '0.0.0.0'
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
BEGIN
    IF p_amount <= 0 THEN
        RAISE EXCEPTION 'INVALID_PAYMENT_AMOUNT';
    END IF;

    SELECT * INTO v_entry FROM public.work_diaries WHERE id = p_diary_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'DIARY_NOT_FOUND';
    END IF;

    IF p_actor_role <> 'admin' AND v_entry.worker_id <> p_actor_id AND v_entry.employer_id <> p_actor_id THEN
        RAISE EXCEPTION 'RLS_VIOLATION';
    END IF;

    v_new_received := v_entry.payment_received + p_amount;
    v_new_pending := GREATEST(0, v_entry.total_earned - v_new_received);
    v_new_status := CASE WHEN v_new_pending = 0 THEN 'employer_confirmed' ELSE v_entry.status END;

    UPDATE public.work_diaries
    SET payment_received = v_new_received,
        balance_pending = v_new_pending,
        status = v_new_status,
        notes = CASE
            WHEN p_note IS NOT NULL AND length(trim(p_note)) > 0
            THEN COALESCE(notes || ' | ', '') || 'Payment update: +Rs ' || p_amount || ' (' || p_note || ')'
            ELSE notes
        END,
        updated_at = NOW()
    WHERE id = p_diary_id
    RETURNING * INTO v_entry;

    INSERT INTO public.payment_records (id, diary_id, worker_id, employer_id, amount, note, recorded_by)
    VALUES (
        'pay_' || replace(gen_random_uuid()::text, '-', ''),
        p_diary_id,
        v_entry.worker_id,
        v_entry.employer_id,
        p_amount,
        p_note,
        p_actor_id
    );

    INSERT INTO public.audit_logs (id, actor_id, actor_role, action, details, ip_address)
    VALUES (
        'log_' || replace(gen_random_uuid()::text, '-', ''),
        p_actor_id,
        p_actor_role,
        'PAYMENT_RECORDED',
        'Recorded Rs ' || p_amount || ' received for entry ' || p_diary_id || '. Remaining balance: Rs ' || v_new_pending,
        p_ip
    );

    RETURN v_entry;
END;
$$;

-- 3. PostGIS Nearby Jobs Search Function
CREATE OR REPLACE FUNCTION public.search_nearby_jobs(
    p_lat DOUBLE PRECISION,
    p_lng DOUBLE PRECISION,
    p_radius_km DOUBLE PRECISION DEFAULT NULL,
    p_city TEXT DEFAULT NULL,
    p_occupation TEXT DEFAULT NULL,
    p_limit INT DEFAULT 50,
    p_offset INT DEFAULT 0
)
RETURNS TABLE (
    job_id VARCHAR(64),
    distance_km DOUBLE PRECISION
)
LANGUAGE sql
STABLE
AS $$
    SELECT
        j.id AS job_id,
        ROUND((ST_DistanceSphere(
            COALESCE(j.geom, ST_SetSRID(ST_MakePoint(j.longitude, j.latitude), 4326)),
            ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)
        ) / 1000.0)::numeric, 1)::double precision AS distance_km
    FROM public.jobs j
    WHERE j.status = 'open'
      AND (p_city IS NULL OR lower(j.city) LIKE '%' || lower(p_city) || '%')
      AND (p_occupation IS NULL OR lower(j.occupation) LIKE '%' || lower(p_occupation) || '%')
      AND (
          p_radius_km IS NULL
          OR ST_DistanceSphere(
              COALESCE(j.geom, ST_SetSRID(ST_MakePoint(j.longitude, j.latitude), 4326)),
              ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)
          ) / 1000.0 <= p_radius_km
      )
    ORDER BY distance_km ASC, j.posted_at DESC
    LIMIT LEAST(GREATEST(p_limit, 1), 100)
    OFFSET GREATEST(p_offset, 0);
$$;
