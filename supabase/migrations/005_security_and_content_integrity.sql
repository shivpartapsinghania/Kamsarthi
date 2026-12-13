-- ====================================================================
-- KAAMSAATHI AI - MIGRATION 005
-- Restrict privileged transaction RPCs and remove caller-controlled RLS identity fallbacks.
-- Also withdraw known demo content that was incorrectly presented as verified.
-- ====================================================================

-- Supabase RLS identity must come only from the authenticated JWT (auth.uid()).
-- Custom GUC values can be set by a SQL caller and must never establish identity.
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

REVOKE ALL ON FUNCTION public.current_app_user_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.current_app_user_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_app_user_id() TO anon, authenticated, service_role, postgres;
GRANT EXECUTE ON FUNCTION public.current_app_user_role() TO anon, authenticated, service_role, postgres;

-- These SECURITY DEFINER functions accept actor IDs/roles as arguments. They are
-- intended for the trusted server-side PostgreSQL connection only, never PostgREST.
REVOKE ALL ON FUNCTION public.apply_to_job_tx(VARCHAR, VARCHAR, VARCHAR, INT, TEXT, VARCHAR) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_diary_payment_tx(VARCHAR, VARCHAR, VARCHAR, INT, TEXT, VARCHAR, VARCHAR) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.confirm_work_diary_tx(VARCHAR, VARCHAR, VARCHAR, VARCHAR) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_to_job_tx(VARCHAR, VARCHAR, VARCHAR, INT, TEXT, VARCHAR) TO service_role, postgres;
GRANT EXECUTE ON FUNCTION public.record_diary_payment_tx(VARCHAR, VARCHAR, VARCHAR, INT, TEXT, VARCHAR, VARCHAR) TO service_role, postgres;
GRANT EXECUTE ON FUNCTION public.confirm_work_diary_tx(VARCHAR, VARCHAR, VARCHAR, VARCHAR) TO service_role, postgres;

-- Pin privileged function name resolution to trusted schemas to prevent object-shadowing.
ALTER FUNCTION public.apply_to_job_tx(VARCHAR, VARCHAR, VARCHAR, INT, TEXT, VARCHAR)
  SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.record_diary_payment_tx(VARCHAR, VARCHAR, VARCHAR, INT, TEXT, VARCHAR, VARCHAR)
  SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.confirm_work_diary_tx(VARCHAR, VARCHAR, VARCHAR, VARCHAR)
  SET search_path = pg_catalog, public, auth;

-- Nearby job search is read-only and returns only public open-job identifiers/distances.
REVOKE ALL ON FUNCTION public.search_nearby_jobs(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, TEXT, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_nearby_jobs(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, TEXT, INT, INT) TO anon, authenticated, service_role, postgres;

-- Withdraw known seeded news until an administrator verifies the underlying releases.
UPDATE public.news_articles
SET verification_status = 'pending_admin_review', verified_by_admin_id = NULL, verified_at = NULL
WHERE id IN ('news_301', 'news_302');

-- Known demo learning records used an unrelated YouTube video ID. Do not expose them as lessons.
UPDATE public.learning_resources
SET video_url = '', channel_name = 'Pending source verification'
WHERE id IN ('lrn_401', 'lrn_402');

-- This seeded record cited YouTube as a government source. Downgrade it for correction.
UPDATE public.government_info_items
SET official_source_url = 'https://dgfasli.gov.in/',
    source_domain = 'dgfasli.gov.in',
    is_verified_govt_source = FALSE,
    video_metadata = NULL,
    status = 'correction_needed'
WHERE id = 'gov_item_109';

-- Other bundled government-information seed entries also require an explicit
-- administrator review before KaamSaathi labels their claims as verified.
UPDATE public.government_info_items
SET is_verified_govt_source = FALSE,
    verified_by_admin_id = NULL,
    admin_correction_notes = COALESCE(admin_correction_notes || E'\n', '') || 'Seed content requires independent admin verification before being marked verified.'
WHERE id IN ('gov_item_101', 'gov_item_102', 'gov_item_103', 'gov_item_104', 'gov_item_105',
             'gov_item_106', 'gov_item_107', 'gov_item_108', 'gov_item_110');

-- Fail the migration if any public API role can execute actor-parameterized RPCs.
DO $$
BEGIN
  IF has_function_privilege('anon', 'public.apply_to_job_tx(character varying, character varying, character varying, integer, text, character varying)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.apply_to_job_tx(character varying, character varying, character varying, integer, text, character varying)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Privileged apply_to_job_tx remains executable by a public API role';
  END IF;

  IF has_function_privilege('anon', 'public.record_diary_payment_tx(character varying, character varying, character varying, integer, text, character varying, character varying)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.record_diary_payment_tx(character varying, character varying, character varying, integer, text, character varying, character varying)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Privileged record_diary_payment_tx remains executable by a public API role';
  END IF;

  IF has_function_privilege('anon', 'public.confirm_work_diary_tx(character varying, character varying, character varying, character varying)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.confirm_work_diary_tx(character varying, character varying, character varying, character varying)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Privileged confirm_work_diary_tx remains executable by a public API role';
  END IF;
END;
$$;
