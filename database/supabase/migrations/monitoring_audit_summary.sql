BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.monitoring_audit_summary()
RETURNS TABLE (event_action text, event_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF public.current_profile_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT action, created_at FROM public.audit_logs
    ORDER BY created_at DESC, id DESC
    LIMIT 8;
END;
$$;

REVOKE ALL ON FUNCTION public.monitoring_audit_summary() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.monitoring_audit_summary() TO authenticated;
COMMIT;
