-- ====================================================================
-- KAAMSAATHI AI - MIGRATION 002: SUPABASE AUTH-UID RLS POLICIES
-- Uses auth.uid() mapped to public.users.auth_user_id so user-scoped
-- Supabase clients enforce isolation natively in PostgreSQL.
-- ====================================================================

-- Resolve authenticated application user ID from Supabase auth.uid()
CREATE OR REPLACE FUNCTION public.current_app_user_id()
RETURNS VARCHAR(64)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
  SELECT (SELECT id FROM public.users WHERE auth_user_id = auth.uid() LIMIT 1);
$$;

-- Resolve authenticated application role
CREATE OR REPLACE FUNCTION public.current_app_user_role()
RETURNS VARCHAR(32)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
  SELECT (SELECT role::text FROM public.users WHERE auth_user_id = auth.uid() LIMIT 1);
$$;

-- Enable RLS across all sensitive tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.work_diaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_alert_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidence_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_appeals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uploaded_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kyc_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.government_info_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.government_schemes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_resources ENABLE ROW LEVEL SECURITY;

-- 1. USERS (Self-read/update or Admin)
DROP POLICY IF EXISTS users_select_policy ON public.users;
CREATE POLICY users_select_policy ON public.users
  FOR SELECT TO authenticated
  USING (
    id = public.current_app_user_id()
    OR auth_user_id = auth.uid()
    OR public.current_app_user_role() = 'admin'
  );

DROP POLICY IF EXISTS users_update_self_policy ON public.users;
CREATE POLICY users_update_self_policy ON public.users
  FOR UPDATE TO authenticated
  USING (id = public.current_app_user_id() OR public.current_app_user_role() = 'admin')
  WITH CHECK (
    (id = public.current_app_user_id() AND role::text = public.current_app_user_role())
    OR public.current_app_user_role() = 'admin'
  );

-- 2. WORKER PROFILES
DROP POLICY IF EXISTS worker_profiles_select_policy ON public.worker_profiles;
CREATE POLICY worker_profiles_select_policy ON public.worker_profiles
  FOR SELECT TO authenticated
  USING (
    user_id = public.current_app_user_id()
    OR public.current_app_user_role() = 'admin'
  );

DROP POLICY IF EXISTS worker_profiles_modify_self ON public.worker_profiles;
CREATE POLICY worker_profiles_modify_self ON public.worker_profiles
  FOR ALL TO authenticated
  USING (user_id = public.current_app_user_id() OR public.current_app_user_role() = 'admin')
  WITH CHECK (user_id = public.current_app_user_id() OR public.current_app_user_role() = 'admin');

-- 3. EMPLOYER PROFILES
DROP POLICY IF EXISTS employer_profiles_select_policy ON public.employer_profiles;
CREATE POLICY employer_profiles_select_policy ON public.employer_profiles
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS employer_profiles_modify_self ON public.employer_profiles;
CREATE POLICY employer_profiles_modify_self ON public.employer_profiles
  FOR ALL TO authenticated
  USING (user_id = public.current_app_user_id() OR public.current_app_user_role() = 'admin')
  WITH CHECK (user_id = public.current_app_user_id() OR public.current_app_user_role() = 'admin');

-- 4. JOBS (Open jobs public-readable; mutations restricted to owning employer/admin)
DROP POLICY IF EXISTS jobs_select_public ON public.jobs;
CREATE POLICY jobs_select_public ON public.jobs
  FOR SELECT
  USING (
    status = 'open'
    OR employer_id = public.current_app_user_id()
    OR public.current_app_user_role() = 'admin'
  );

DROP POLICY IF EXISTS jobs_insert_employer ON public.jobs;
CREATE POLICY jobs_insert_employer ON public.jobs
  FOR INSERT TO authenticated
  WITH CHECK (
    employer_id = public.current_app_user_id()
    AND public.current_app_user_role() IN ('employer', 'admin')
  );

DROP POLICY IF EXISTS jobs_update_employer ON public.jobs;
CREATE POLICY jobs_update_employer ON public.jobs
  FOR UPDATE TO authenticated
  USING (
    employer_id = public.current_app_user_id()
    OR public.current_app_user_role() = 'admin'
  );

-- 5. JOB APPLICATIONS
DROP POLICY IF EXISTS applications_select_policy ON public.job_applications;
CREATE POLICY applications_select_policy ON public.job_applications
  FOR SELECT TO authenticated
  USING (
    worker_id = public.current_app_user_id()
    OR employer_id = public.current_app_user_id()
    OR public.current_app_user_role() = 'admin'
  );

DROP POLICY IF EXISTS applications_insert_worker ON public.job_applications;
CREATE POLICY applications_insert_worker ON public.job_applications
  FOR INSERT TO authenticated
  WITH CHECK (
    worker_id = public.current_app_user_id()
    AND public.current_app_user_role() = 'worker'
  );

DROP POLICY IF EXISTS applications_update_employer ON public.job_applications;
CREATE POLICY applications_update_employer ON public.job_applications
  FOR UPDATE TO authenticated
  USING (
    employer_id = public.current_app_user_id()
    OR public.current_app_user_role() = 'admin'
  );

-- 6. WORK DIARIES, ATTENDANCE & PAYMENTS
DROP POLICY IF EXISTS diary_select_policy ON public.work_diaries;
CREATE POLICY diary_select_policy ON public.work_diaries
  FOR SELECT TO authenticated
  USING (
    worker_id = public.current_app_user_id()
    OR employer_id = public.current_app_user_id()
    OR public.current_app_user_role() = 'admin'
  );

DROP POLICY IF EXISTS diary_insert_policy ON public.work_diaries;
CREATE POLICY diary_insert_policy ON public.work_diaries
  FOR INSERT TO authenticated
  WITH CHECK (
    worker_id = public.current_app_user_id()
    AND public.current_app_user_role() = 'worker'
  );

DROP POLICY IF EXISTS diary_update_policy ON public.work_diaries;
CREATE POLICY diary_update_policy ON public.work_diaries
  FOR UPDATE TO authenticated
  USING (
    worker_id = public.current_app_user_id()
    OR employer_id = public.current_app_user_id()
    OR public.current_app_user_role() = 'admin'
  );

DROP POLICY IF EXISTS attendance_isolation_policy ON public.attendance_records;
CREATE POLICY attendance_isolation_policy ON public.attendance_records
  FOR ALL TO authenticated
  USING (worker_id = public.current_app_user_id() OR public.current_app_user_role() = 'admin')
  WITH CHECK (worker_id = public.current_app_user_id() OR public.current_app_user_role() = 'admin');

DROP POLICY IF EXISTS payments_isolation_policy ON public.payment_records;
CREATE POLICY payments_isolation_policy ON public.payment_records
  FOR SELECT TO authenticated
  USING (
    worker_id = public.current_app_user_id()
    OR employer_id = public.current_app_user_id()
    OR public.current_app_user_role() = 'admin'
  );

DROP POLICY IF EXISTS payments_insert_policy ON public.payment_records;
CREATE POLICY payments_insert_policy ON public.payment_records
  FOR INSERT TO authenticated
  WITH CHECK (
    worker_id = public.current_app_user_id()
    OR employer_id = public.current_app_user_id()
    OR public.current_app_user_role() = 'admin'
  );

-- 7. PREFERENCES & NOTIFICATIONS
DROP POLICY IF EXISTS prefs_isolation_policy ON public.worker_alert_preferences;
CREATE POLICY prefs_isolation_policy ON public.worker_alert_preferences
  FOR ALL TO authenticated
  USING (user_id = public.current_app_user_id() OR public.current_app_user_role() = 'admin')
  WITH CHECK (user_id = public.current_app_user_id() OR public.current_app_user_role() = 'admin');

DROP POLICY IF EXISTS notifications_isolation_policy ON public.job_notifications;
CREATE POLICY notifications_isolation_policy ON public.job_notifications
  FOR ALL TO authenticated
  USING (worker_id = public.current_app_user_id() OR public.current_app_user_role() = 'admin')
  WITH CHECK (worker_id = public.current_app_user_id() OR public.current_app_user_role() = 'admin');

-- 8. COMPLAINTS, EVIDENCE & APPEALS
DROP POLICY IF EXISTS complaints_select_policy ON public.complaints;
CREATE POLICY complaints_select_policy ON public.complaints
  FOR SELECT TO authenticated
  USING (
    reporter_id = public.current_app_user_id()
    OR public.current_app_user_role() = 'admin'
  );

DROP POLICY IF EXISTS complaints_insert_policy ON public.complaints;
CREATE POLICY complaints_insert_policy ON public.complaints
  FOR INSERT TO authenticated
  WITH CHECK (reporter_id = public.current_app_user_id());

DROP POLICY IF EXISTS complaints_update_admin ON public.complaints;
CREATE POLICY complaints_update_admin ON public.complaints
  FOR UPDATE TO authenticated
  USING (public.current_app_user_role() = 'admin');

DROP POLICY IF EXISTS evidence_select_policy ON public.evidence_items;
CREATE POLICY evidence_select_policy ON public.evidence_items
  FOR SELECT TO authenticated
  USING (
    uploader_id = public.current_app_user_id()
    OR EXISTS (
      SELECT 1 FROM public.complaints c
      WHERE (c.id = evidence_items.complaint_id OR c.complaint_id = evidence_items.complaint_id)
        AND c.reporter_id = public.current_app_user_id()
    )
    OR public.current_app_user_role() = 'admin'
  );

DROP POLICY IF EXISTS evidence_insert_policy ON public.evidence_items;
CREATE POLICY evidence_insert_policy ON public.evidence_items
  FOR INSERT TO authenticated
  WITH CHECK (
    uploader_id = public.current_app_user_id()
    AND (
      public.current_app_user_role() = 'admin'
      OR EXISTS (
        SELECT 1 FROM public.complaints c
        WHERE (c.id = evidence_items.complaint_id OR c.complaint_id = evidence_items.complaint_id)
          AND (c.reporter_id = public.current_app_user_id() OR c.target_id = public.current_app_user_id())
      )
    )
  );

DROP POLICY IF EXISTS appeals_isolation_policy ON public.account_appeals;
CREATE POLICY appeals_isolation_policy ON public.account_appeals
  FOR SELECT TO authenticated
  USING (user_id = public.current_app_user_id() OR public.current_app_user_role() = 'admin');

DROP POLICY IF EXISTS appeals_insert_policy ON public.account_appeals;
CREATE POLICY appeals_insert_policy ON public.account_appeals
  FOR INSERT TO authenticated
  WITH CHECK (user_id = public.current_app_user_id());

DROP POLICY IF EXISTS appeals_update_admin ON public.account_appeals;
CREATE POLICY appeals_update_admin ON public.account_appeals
  FOR UPDATE TO authenticated
  USING (public.current_app_user_role() = 'admin');

-- 9. UPLOADED DOCUMENTS & KYC VERIFICATIONS
DROP POLICY IF EXISTS docs_isolation_policy ON public.uploaded_documents;
CREATE POLICY docs_isolation_policy ON public.uploaded_documents
  FOR ALL TO authenticated
  USING (user_id = public.current_app_user_id() OR public.current_app_user_role() = 'admin')
  WITH CHECK (user_id = public.current_app_user_id() OR public.current_app_user_role() = 'admin');

DROP POLICY IF EXISTS kyc_isolation_policy ON public.kyc_verifications;
CREATE POLICY kyc_isolation_policy ON public.kyc_verifications
  FOR ALL TO authenticated
  USING (user_id = public.current_app_user_id() OR public.current_app_user_role() = 'admin')
  WITH CHECK (user_id = public.current_app_user_id() OR public.current_app_user_role() = 'admin');

-- 10. AUDIT LOGS (Immutable: Admin read-only, no updates/deletes)
DROP POLICY IF EXISTS audit_logs_admin_read ON public.audit_logs;
CREATE POLICY audit_logs_admin_read ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.current_app_user_role() = 'admin');

DROP POLICY IF EXISTS audit_logs_append_only ON public.audit_logs;
CREATE POLICY audit_logs_append_only ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (actor_id = public.current_app_user_id() OR public.current_app_user_role() = 'admin');

-- 11. PUBLIC GOVERNMENT & LEARNING CONTENT (Public read, Admin write)
DROP POLICY IF EXISTS gov_info_public_read ON public.government_info_items;
CREATE POLICY gov_info_public_read ON public.government_info_items FOR SELECT USING (true);
DROP POLICY IF EXISTS gov_info_admin_write ON public.government_info_items;
CREATE POLICY gov_info_admin_write ON public.government_info_items FOR ALL TO authenticated
  USING (public.current_app_user_role() = 'admin')
  WITH CHECK (public.current_app_user_role() = 'admin');

DROP POLICY IF EXISTS gov_schemes_public_read ON public.government_schemes;
CREATE POLICY gov_schemes_public_read ON public.government_schemes FOR SELECT USING (true);
DROP POLICY IF EXISTS gov_schemes_admin_write ON public.government_schemes;
CREATE POLICY gov_schemes_admin_write ON public.government_schemes FOR ALL TO authenticated
  USING (public.current_app_user_role() = 'admin')
  WITH CHECK (public.current_app_user_role() = 'admin');

DROP POLICY IF EXISTS news_public_read ON public.news_articles;
CREATE POLICY news_public_read ON public.news_articles FOR SELECT USING (true);
DROP POLICY IF EXISTS news_admin_write ON public.news_articles;
CREATE POLICY news_admin_write ON public.news_articles FOR ALL TO authenticated
  USING (public.current_app_user_role() = 'admin')
  WITH CHECK (public.current_app_user_role() = 'admin');

DROP POLICY IF EXISTS learning_public_read ON public.learning_resources;
CREATE POLICY learning_public_read ON public.learning_resources FOR SELECT USING (true);
DROP POLICY IF EXISTS learning_admin_write ON public.learning_resources;
CREATE POLICY learning_admin_write ON public.learning_resources FOR ALL TO authenticated
  USING (public.current_app_user_role() = 'admin')
  WITH CHECK (public.current_app_user_role() = 'admin');
