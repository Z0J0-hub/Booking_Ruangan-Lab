BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.record_profile_role_change()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, changes)
  VALUES (auth.uid(), 'PROFILE_ROLE_CHANGED', 'profiles', NEW.id,
    jsonb_build_object('before_role', OLD.role, 'after_role', NEW.role));
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.record_profile_role_change() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS monitoring_profile_role_changed ON public.profiles;
CREATE TRIGGER monitoring_profile_role_changed
AFTER UPDATE OF role ON public.profiles
FOR EACH ROW WHEN (OLD.role IS DISTINCT FROM NEW.role)
EXECUTE FUNCTION public.record_profile_role_change();

CREATE OR REPLACE FUNCTION public.monitoring_activity_summary()
RETURNS TABLE (registrations integer, role_changes integer, bookings_created integer,
  bookings_approved integer, bookings_rejected integer, booking_users integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF public.current_profile_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT (SELECT count(*)::integer FROM auth.users WHERE created_at >= now() - interval '24 hours'),
      count(*) FILTER (WHERE resource_type = 'profiles' AND action = 'PROFILE_ROLE_CHANGED')::integer,
      count(*) FILTER (WHERE resource_type = 'bookings' AND action = 'INSERT')::integer,
      count(*) FILTER (WHERE resource_type = 'bookings' AND action = 'UPDATE'
        AND changes #>> '{before,status}' = 'pending'
        AND changes #>> '{after,status}' = 'approved')::integer,
      count(*) FILTER (WHERE resource_type = 'bookings' AND action = 'UPDATE'
        AND changes #>> '{before,status}' = 'pending'
        AND changes #>> '{after,status}' = 'cancelled'
        AND changes #>> '{after,cancellation_reason}' LIKE 'Ditolak:%')::integer,
      count(DISTINCT user_id) FILTER (WHERE resource_type = 'bookings')::integer
    FROM public.audit_logs
    WHERE created_at >= now() - interval '24 hours';
END;
$$;

REVOKE ALL ON FUNCTION public.monitoring_activity_summary() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.monitoring_activity_summary() TO authenticated;
COMMIT;
