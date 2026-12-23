BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'booking_siem_reader') THEN
    CREATE ROLE booking_siem_reader NOLOGIN;
  END IF;
END;
$$;

CREATE SCHEMA IF NOT EXISTS booking_siem;
REVOKE ALL ON SCHEMA booking_siem FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA booking_siem TO booking_siem_reader;

CREATE TABLE IF NOT EXISTS booking_siem.audit_outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_at timestamptz NOT NULL,
  event text NOT NULL CHECK (event IN ('role_changed', 'booking_created', 'booking_approved', 'booking_rejected', 'booking_updated'))
);

REVOKE ALL ON TABLE booking_siem.audit_outbox FROM PUBLIC, anon, authenticated, booking_siem_reader;
ALTER TABLE booking_siem.audit_outbox ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS booking_siem.export_setup (
  name text PRIMARY KEY
);

REVOKE ALL ON TABLE booking_siem.export_setup FROM PUBLIC, anon, authenticated, booking_siem_reader;
ALTER TABLE booking_siem.export_setup ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION booking_siem.audit_category(resource text, action text, changes jsonb)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT CASE
    WHEN resource = 'profiles' AND action = 'PROFILE_ROLE_CHANGED' THEN 'role_changed'
    WHEN resource = 'bookings' AND action = 'INSERT' THEN 'booking_created'
    WHEN resource = 'bookings' AND action = 'UPDATE' THEN
      CASE
        WHEN changes #>> '{before,status}' = 'pending' AND changes #>> '{after,status}' = 'approved' THEN 'booking_approved'
        WHEN changes #>> '{before,status}' = 'pending' AND changes #>> '{after,status}' = 'cancelled'
          AND changes #>> '{after,cancellation_reason}' LIKE 'Ditolak:%' THEN 'booking_rejected'
        ELSE 'booking_updated'
      END
  END;
$$;

REVOKE ALL ON FUNCTION booking_siem.audit_category(text, text, jsonb) FROM PUBLIC, anon, authenticated, booking_siem_reader;

CREATE OR REPLACE FUNCTION booking_siem.capture_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE event_name text;
BEGIN
  event_name := booking_siem.audit_category(NEW.resource_type, NEW.action, NEW.changes);
  IF event_name IS NOT NULL THEN
    INSERT INTO booking_siem.audit_outbox (event_at, event) VALUES (NEW.created_at, event_name);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION booking_siem.capture_audit() FROM PUBLIC, anon, authenticated, booking_siem_reader;
DROP TRIGGER IF EXISTS booking_siem_capture ON public.audit_logs;
CREATE TRIGGER booking_siem_capture AFTER INSERT ON public.audit_logs
FOR EACH ROW EXECUTE FUNCTION booking_siem.capture_audit();

WITH first_run AS (
  INSERT INTO booking_siem.export_setup (name) VALUES ('initial_seven_days')
  ON CONFLICT DO NOTHING RETURNING name
)
INSERT INTO booking_siem.audit_outbox (event_at, event)
SELECT log.created_at, category.event
FROM first_run
CROSS JOIN public.audit_logs log
CROSS JOIN LATERAL (SELECT booking_siem.audit_category(log.resource_type, log.action, log.changes) AS event) category
WHERE log.created_at >= now() - interval '7 days' AND category.event IS NOT NULL
ORDER BY log.created_at, log.id;

CREATE OR REPLACE FUNCTION booking_siem.read_batch()
RETURNS TABLE (id text, event_at timestamptz, event text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT outbox.id::text, outbox.event_at, outbox.event
  FROM booking_siem.audit_outbox outbox ORDER BY outbox.id LIMIT 200;
$$;

CREATE OR REPLACE FUNCTION booking_siem.ack_batch(event_ids bigint[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF cardinality(event_ids) BETWEEN 1 AND 200 THEN
    DELETE FROM booking_siem.audit_outbox WHERE id = ANY (event_ids);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION booking_siem.read_batch(), booking_siem.ack_batch(bigint[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION booking_siem.read_batch(), booking_siem.ack_batch(bigint[]) TO booking_siem_reader;
COMMIT;
