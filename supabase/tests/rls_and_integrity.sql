-- Standalone SQL RLS & Integrity Verification Check
-- Safe to run against a local/CI Supabase PostgreSQL database (`supabase db reset` / `psql`).
DO $$
DECLARE
  v_missing_rls TEXT;
  v_public_buckets INTEGER;
BEGIN
  SELECT string_agg(tablename, ', ')
  INTO v_missing_rls
  FROM pg_tables
  WHERE schemaname = 'public' AND rowsecurity = FALSE;

  IF v_missing_rls IS NOT NULL THEN
    RAISE EXCEPTION 'Tables missing Row Level Security: %', v_missing_rls;
  END IF;

  SELECT COUNT(*) INTO v_public_buckets
  FROM storage.buckets
  WHERE id IN ('medical-records', 'prescriptions', 'lab-reports', 'insurance-docs', 'clinical-attachments')
    AND public = TRUE;

  IF v_public_buckets > 0 THEN
    RAISE EXCEPTION 'Found % storage buckets marked public=true; all clinic buckets MUST remain private', v_public_buckets;
  END IF;
END $$;
