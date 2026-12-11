-- Existing room-booking schema: apply once after inventory/review, as postgres.
-- No application rows are deleted. All changes are transactional.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- Replace every policy on these four application tables: permissive policies OR
-- together, so leaving an older broad policy would undo the restriction.
DO $$
DECLARE item record;
BEGIN
  FOR item IN SELECT tablename, policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename IN ('profiles','rooms','bookings','audit_logs')
  LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', item.policyname, item.tablename);
  END LOOP;
  -- Table REVOKE alone does not remove pre-existing column grants.
  FOR item IN SELECT table_name, string_agg(quote_ident(column_name), ',') AS columns
    FROM information_schema.columns WHERE table_schema = 'public'
      AND table_name IN ('profiles','rooms','bookings','audit_logs') GROUP BY table_name
  LOOP
    EXECUTE format('REVOKE ALL (%s) ON public.%I FROM PUBLIC, anon, authenticated', item.columns, item.table_name);
  END LOOP;
END $$;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profiles, public.rooms, public.bookings, public.audit_logs FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT ON public.profiles, public.rooms, public.bookings TO authenticated;
GRANT INSERT (id, name, location, capacity, description) ON public.rooms TO authenticated;
GRANT DELETE ON public.rooms TO authenticated;
GRANT INSERT (id, user_id, room_id, start_time, end_time, purpose, status, cancellation_reason) ON public.bookings TO authenticated;
GRANT UPDATE (status, cancellation_reason) ON public.bookings TO authenticated;

CREATE OR REPLACE FUNCTION public.current_profile_role()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT role FROM public.profiles WHERE id = (SELECT auth.uid()) LIMIT 1 $$;
REVOKE ALL ON FUNCTION public.current_profile_role() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.current_profile_role() TO authenticated;

CREATE POLICY profiles_select_self ON public.profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()));
CREATE POLICY rooms_read ON public.rooms FOR SELECT TO authenticated USING (true);
CREATE POLICY rooms_insert_admin ON public.rooms FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.current_profile_role()) = 'admin');
CREATE POLICY rooms_delete_admin ON public.rooms FOR DELETE TO authenticated
  USING ((SELECT public.current_profile_role()) = 'admin');
CREATE POLICY bookings_read ON public.bookings FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.current_profile_role()) = 'admin');
CREATE POLICY bookings_insert_student ON public.bookings FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.current_profile_role()) = 'student'
    AND user_id = (SELECT auth.uid()) AND status = 'pending' AND cancellation_reason IS NULL);
CREATE POLICY bookings_decide_admin ON public.bookings FOR UPDATE TO authenticated
  USING ((SELECT public.current_profile_role()) = 'admin' AND status = 'pending')
  WITH CHECK ((SELECT public.current_profile_role()) = 'admin'
    AND status IN ('approved','cancelled'));

-- UPDATE column grants restrict WHAT may change; this trigger restricts the
-- transition. UI checks alone cannot prevent a forged direct REST request.
CREATE OR REPLACE FUNCTION public.enforce_booking_decision()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user IN ('anon','authenticated') THEN
    IF public.current_profile_role() IS DISTINCT FROM 'admin' OR OLD.status <> 'pending' OR
      NOT ((NEW.status = 'approved' AND NEW.cancellation_reason IS NULL) OR
           (NEW.status = 'cancelled' AND NEW.cancellation_reason LIKE 'Ditolak: %'
             AND length(btrim(substr(NEW.cancellation_reason, 10))) BETWEEN 1 AND 300
             AND length(NEW.cancellation_reason) <= 309)) THEN
      RAISE EXCEPTION 'Only approval or rejection of a pending reservation is allowed.' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS bookings_least_privilege_decision ON public.bookings;
CREATE TRIGGER bookings_least_privilege_decision BEFORE UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.enforce_booking_decision();
REVOKE ALL ON FUNCTION public.enforce_booking_decision() FROM PUBLIC, anon, authenticated;

-- Prevent deletion of a room with history, even if an older FK uses CASCADE.
CREATE OR REPLACE FUNCTION public.preserve_room_booking_history()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.bookings WHERE room_id = OLD.id) THEN
    RAISE EXCEPTION 'A room with reservation history cannot be deleted.' USING ERRCODE = '23514';
  END IF;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS rooms_preserve_booking_history ON public.rooms;
CREATE TRIGGER rooms_preserve_booking_history BEFORE DELETE ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION public.preserve_room_booking_history();
REVOKE ALL ON FUNCTION public.preserve_room_booking_history() FROM PUBLIC, anon, authenticated;

-- Ignore client-supplied role, including forged signup metadata.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profiles (id, username, full_name, email, phone, student_id, role)
  VALUES (NEW.id,
    COALESCE(NULLIF(btrim(NEW.raw_user_meta_data ->> 'username'), ''), NEW.id::text),
    COALESCE(NULLIF(btrim(NEW.raw_user_meta_data ->> 'full_name'), ''), 'Pengguna'),
    COALESCE(NEW.email, ''), NULLIF(btrim(NEW.raw_user_meta_data ->> 'phone'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'student_id'), ''), 'student');
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
DO $$
DECLARE item text;
BEGIN
  FOREACH item IN ARRAY ARRAY['set_updated_at','validate_room_booking_future','record_booking_audit','enforce_app_input_limits']
  LOOP
    IF to_regprocedure('public.' || item || '()') IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION public.%I() FROM PUBLIC, anon, authenticated', item);
    END IF;
  END LOOP;
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;
