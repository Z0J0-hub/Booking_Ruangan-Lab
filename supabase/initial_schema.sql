-- Fresh Supabase project ONLY. Run once in SQL Editor as postgres.
-- Do not combine this file with library_booking_migration.sql.
-- No DROP/TRUNCATE: existing application tables cause a safe failure.
BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL,
  full_name text NOT NULL,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  phone text,
  student_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  location text NOT NULL CHECK (length(btrim(location)) BETWEEN 1 AND 160),
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 500),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id),
  room_id uuid NOT NULL REFERENCES public.rooms(id),
  start_time timestamptz NOT NULL,
  end_time timestamptz NOT NULL,
  purpose text NOT NULL CHECK (length(btrim(purpose)) BETWEEN 1 AND 500),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'in_progress', 'completed', 'cancelled')),
  cancellation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bookings_room_schedule_check CHECK (
    isfinite(start_time) AND isfinite(end_time)
    AND start_time < end_time
    AND (start_time AT TIME ZONE 'Asia/Jakarta')::date = (end_time AT TIME ZONE 'Asia/Jakarta')::date
    AND EXTRACT(ISODOW FROM (start_time AT TIME ZONE 'Asia/Jakarta')) BETWEEN 1 AND 5
    AND (start_time AT TIME ZONE 'Asia/Jakarta')::time >= TIME '08:00'
    AND (end_time AT TIME ZONE 'Asia/Jakarta')::time <= TIME '18:00'
    AND EXTRACT(MINUTE FROM (start_time AT TIME ZONE 'Asia/Jakarta'))::integer % 30 = 0
    AND EXTRACT(SECOND FROM (start_time AT TIME ZONE 'Asia/Jakarta')) = 0
    AND EXTRACT(EPOCH FROM (end_time - start_time)) >= 1800
    AND MOD(EXTRACT(EPOCH FROM (end_time - start_time)), 1800) = 0
  ),
  CONSTRAINT bookings_cancel_reason_check CHECK (
    status <> 'cancelled' OR NULLIF(btrim(cancellation_reason), '') IS NOT NULL
  ),
  CONSTRAINT bookings_room_time_no_overlap EXCLUDE USING gist (
    room_id WITH =,
    tstzrange(start_time, end_time, '[)') WITH &&
  ) WHERE (status <> 'cancelled')
);

CREATE INDEX bookings_user_start_idx ON public.bookings (user_id, start_time);

CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id uuid,
  changes jsonb NOT NULL,
  ip_address text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Passwords stay in Supabase Auth. Never trust a role from user metadata.
CREATE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, username, full_name, email, phone, student_id)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(btrim(NEW.raw_user_meta_data ->> 'username'), ''), NEW.id::text),
    COALESCE(NULLIF(btrim(NEW.raw_user_meta_data ->> 'full_name'), ''), 'Pengguna'),
    COALESCE(NEW.email, ''),
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'phone'), ''),
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'student_id'), '')
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Support accounts created before this schema was installed as well.
INSERT INTO public.profiles (id, username, full_name, email, phone, student_id)
SELECT id,
  COALESCE(NULLIF(btrim(raw_user_meta_data ->> 'username'), ''), id::text),
  COALESCE(NULLIF(btrim(raw_user_meta_data ->> 'full_name'), ''), 'Pengguna'),
  COALESCE(email, ''),
  NULLIF(btrim(raw_user_meta_data ->> 'phone'), ''),
  NULLIF(btrim(raw_user_meta_data ->> 'student_id'), '')
FROM auth.users;

CREATE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER rooms_updated_at BEFORE UPDATE ON public.rooms
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER bookings_updated_at BEFORE UPDATE ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE FUNCTION public.validate_room_booking_future()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF NEW.start_time <= now() THEN
    RAISE EXCEPTION 'Room bookings must start in the future.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

-- Updating status on a past booking does not reschedule it.
CREATE TRIGGER bookings_require_future_room_schedule
BEFORE INSERT OR UPDATE OF room_id, start_time, end_time ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.validate_room_booking_future();

-- SECURITY DEFINER avoids recursive RLS when checking the profiles table.
CREATE FUNCTION public.current_profile_role()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT role FROM public.profiles WHERE id = (SELECT auth.uid()) LIMIT 1;
$$;

CREATE FUNCTION public.record_booking_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, changes)
  VALUES (
    auth.uid(), TG_OP, TG_TABLE_NAME, NEW.id,
    jsonb_build_object('before', CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE NULL END,
                       'after', to_jsonb(NEW))
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER bookings_audit AFTER INSERT OR UPDATE ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.record_booking_audit();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.enforce_app_input_limits()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  limits jsonb;
  item record;
  value text;
  previous jsonb;
  required boolean;
  maximum integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN previous := to_jsonb(OLD); END IF;
  limits := CASE TG_TABLE_NAME
    WHEN 'profiles' THEN '{"username":[50,true],"full_name":[100,true],"email":[254,true],"phone":[20,false],"student_id":[32,false]}'::jsonb
    WHEN 'rooms' THEN '{"name":[100,true],"location":[160,true],"description":[300,false]}'::jsonb
    WHEN 'bookings' THEN '{"purpose":[300,true],"cancellation_reason":[309,false]}'::jsonb
    ELSE '{}'::jsonb
  END;
  FOR item IN SELECT entry.key, entry.value FROM jsonb_each(limits) AS entry
  LOOP
    IF TG_OP = 'UPDATE' AND previous -> item.key IS NOT DISTINCT FROM to_jsonb(NEW) -> item.key THEN
      CONTINUE;
    END IF;
    value := to_jsonb(NEW) ->> item.key;
    maximum := (item.value ->> 0)::integer;
    required := (item.value ->> 1)::boolean;
    IF item.key = 'cancellation_reason' AND value NOT LIKE 'Ditolak: %' THEN maximum := 300; END IF;
    IF (required AND (value IS NULL OR length(btrim(value)) = 0)) OR
       (value IS NOT NULL AND length(value) > maximum) THEN
      RAISE EXCEPTION 'Input % must contain at most % characters and satisfy required fields.', item.key, maximum USING ERRCODE = '23514';
    END IF;
    IF item.key = 'cancellation_reason' AND value LIKE 'Ditolak: %' AND length(btrim(substr(value, 10))) = 0 THEN
      RAISE EXCEPTION 'Rejection reason must not be empty.' USING ERRCODE = '23514';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_app_input_limits() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER profiles_input_limits BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.enforce_app_input_limits();

CREATE TRIGGER rooms_input_limits BEFORE INSERT OR UPDATE ON public.rooms
FOR EACH ROW EXECUTE FUNCTION public.enforce_app_input_limits();

CREATE TRIGGER bookings_input_limits BEFORE INSERT OR UPDATE ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.enforce_app_input_limits();


-- Same least-privilege controls as the incremental migration.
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
