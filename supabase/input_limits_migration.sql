BEGIN;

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

COMMIT;
