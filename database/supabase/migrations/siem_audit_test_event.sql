BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE booking_siem.audit_outbox
  DROP CONSTRAINT IF EXISTS audit_outbox_event_check,
  ADD CONSTRAINT audit_outbox_event_check CHECK (event IN (
    'role_changed', 'booking_created', 'booking_approved', 'booking_rejected', 'booking_updated', 'siem_test'
  ));

CREATE OR REPLACE FUNCTION booking_siem.audit_category(resource text, action text, changes jsonb)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT CASE
    WHEN resource = 'siem' AND action = 'SIEM_TEST' AND changes @> '{"test": true}'::jsonb THEN 'siem_test'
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
COMMIT;
