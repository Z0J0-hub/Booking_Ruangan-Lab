import { randomUUID } from 'node:crypto';
import { setupSql, preflightSql } from '../1-2-threat-modeling/scenarios.mjs';

const id = name => `current_setting('stride.${name}')::uuid`;
const actor = name => `RESET ROLE; SET LOCAL ROLE ${name ? 'authenticated' : 'anon'};
  SELECT set_config('request.jwt.claim.sub', ${name ? id(name) + '::text' : "''"}, true);
  SELECT set_config('request.jwt.claims', ${name ? `jsonb_build_object('sub',${id(name)},'role','authenticated')::text` : "'{}'"}, true);`;
const expect = condition => `DO $$ BEGIN IF NOT (${condition}) THEN RAISE EXCEPTION 'Least privilege expectation failed' USING ERRCODE='P7501'; END IF; END $$;`;
const denied = sql => `DO $$ DECLARE n integer; BEGIN BEGIN ${sql}; GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN RAISE EXCEPTION 'Forbidden write succeeded' USING ERRCODE='P7501'; END IF;
  EXCEPTION WHEN insufficient_privilege OR check_violation OR foreign_key_violation THEN NULL; END; END $$;`;
const hidden = table => `DO $$ DECLARE n integer; BEGIN BEGIN SELECT count(*) INTO n FROM public.${table};
  IF n <> 0 THEN RAISE EXCEPTION 'Private data exposed' USING ERRCODE='P7501'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $$;`;
const booking = user => `INSERT INTO public.bookings(user_id,room_id,start_time,end_time,purpose)
  VALUES (${id(user)},${id('room')},current_setting('stride.start')::timestamptz+interval '4 hours',
  current_setting('stride.start')::timestamptz+interval '5 hours','Least privilege fixture')`;

export const leastPrivilegeCases = [
  ['signup-role', expect(`(SELECT role='student' FROM public.profiles WHERE id=${id('user_a')})`)],
  ['student-own-data', actor('user_a') + expect(`(SELECT count(*)=1 FROM public.profiles)`) + expect(`(SELECT count(*)=1 FROM public.bookings)`)],
  ['student-other-data', actor('user_b') + expect(`NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=${id('user_a')})`) + expect(`NOT EXISTS(SELECT 1 FROM public.bookings WHERE id=${id('booking_a')})`)],
  ['student-create-own', actor('user_a') + booking('user_a') + ';' + expect(`(SELECT count(*)=2 FROM public.bookings)`)],
  ['student-forge-owner', actor('user_a') + denied(booking('user_b'))],
  ['student-promote', actor('user_a') + denied(`UPDATE public.profiles SET role='admin' WHERE id=${id('user_a')}`) + expect(`public.current_profile_role()='student'`)],
  ['student-upsert-profile', actor('user_a') + denied(`INSERT INTO public.profiles(id,username,full_name,email,role) VALUES (${id('user_a')},'x','x','x','admin') ON CONFLICT(id) DO UPDATE SET role='admin'`)],
  ['student-decide', actor('user_a') + denied(`UPDATE public.bookings SET status='approved' WHERE id=${id('booking_a')}`)],
  ['student-edit-other', actor('user_a') + denied(`UPDATE public.bookings SET status='approved' WHERE id=${id('booking_b')}`)],
  ['student-delete-booking', actor('user_a') + denied(`DELETE FROM public.bookings WHERE id=${id('booking_a')}`)],
  ['student-manage-room', actor('user_a') + denied(`INSERT INTO public.rooms(name,location,capacity) VALUES ('Forbidden','Fixture',4)`) + denied(`UPDATE public.rooms SET capacity=5 WHERE id=${id('room')}`) + denied(`DELETE FROM public.rooms WHERE id=${id('room')}`)],
  ['student-delete-unused-room', `INSERT INTO public.rooms(id,name,location,capacity) VALUES (${id('case_room')},'Unused','Fixture',4);` + actor('user_a') + denied(`DELETE FROM public.rooms WHERE id=${id('case_room')}`) + expect(`EXISTS(SELECT 1 FROM public.rooms WHERE id=${id('case_room')})`)],
  ['admin-read-decisions-only', actor('admin') + expect(`(SELECT count(*)=2 FROM public.bookings WHERE id IN (${id('booking_a')},${id('booking_b')}))`) + expect(`(SELECT count(*)=1 FROM public.profiles)`) + hidden('audit_logs')],
  ['admin-approve', actor('admin') + `UPDATE public.bookings SET status='approved' WHERE id=${id('booking_a')};` + expect(`(SELECT status='approved' FROM public.bookings WHERE id=${id('booking_a')})`)],
  ['admin-reject', actor('admin') + `UPDATE public.bookings SET status='cancelled',cancellation_reason='Ditolak: Fixture' WHERE id=${id('booking_a')};` + expect(`(SELECT status='cancelled' FROM public.bookings WHERE id=${id('booking_a')})`)],
  ['admin-invalid-transition', actor('admin') + denied(`UPDATE public.bookings SET status='completed' WHERE id=${id('booking_a')}`) + denied(`UPDATE public.bookings SET status='cancelled',cancellation_reason='Arbitrary cancellation' WHERE id=${id('booking_a')}`)],
  ['admin-no-redecision', actor('admin') + `UPDATE public.bookings SET status='approved' WHERE id=${id('booking_a')};` + denied(`UPDATE public.bookings SET status='cancelled',cancellation_reason='Ditolak: Late' WHERE id=${id('booking_a')}`) + expect(`(SELECT status='approved' FROM public.bookings WHERE id=${id('booking_a')})`)],
  ['admin-no-booking-edit', actor('admin') + denied(`UPDATE public.bookings SET purpose='tampered' WHERE id=${id('booking_a')}`) + denied(`UPDATE public.bookings SET user_id=${id('admin')} WHERE id=${id('booking_a')}`) + denied(`DELETE FROM public.bookings WHERE id=${id('booking_a')}`) + denied(booking('admin'))],
  ['admin-no-profile-edit', actor('admin') + denied(`UPDATE public.profiles SET role='admin' WHERE id=${id('user_a')}`)],
  ['admin-add-delete-room', actor('admin') + `INSERT INTO public.rooms(id,name,location,capacity) VALUES (${id('case_room')},'LP unused room','Fixture',4); DELETE FROM public.rooms WHERE id=${id('case_room')};` + expect(`NOT EXISTS(SELECT 1 FROM public.rooms WHERE id=${id('case_room')})`)],
  ['admin-no-room-edit', actor('admin') + denied(`UPDATE public.rooms SET capacity=5 WHERE id=${id('room')}`)],
  ['room-history-retained', actor('admin') + denied(`DELETE FROM public.rooms WHERE id=${id('room')}`) + expect(`EXISTS(SELECT 1 FROM public.rooms WHERE id=${id('room')})`) + expect(`(SELECT count(*)=2 FROM public.bookings WHERE room_id=${id('room')})`)],
  ['audit-immutable', actor('admin') + denied(`INSERT INTO public.audit_logs(action,resource_type,changes) VALUES ('forged','bookings','{}')`) + denied(`UPDATE public.audit_logs SET action='forged' WHERE resource_id=${id('booking_a')}`) + denied(`DELETE FROM public.audit_logs WHERE resource_id=${id('booking_a')}`)],
  ['anonymous-no-access', actor(null) + hidden('profiles') + hidden('rooms') + hidden('bookings') + hidden('audit_logs')],
  ['trigger-functions-private', expect(`NOT has_function_privilege('authenticated','public.handle_new_user()','EXECUTE') AND NOT has_function_privilege('anon','public.current_profile_role()','EXECUTE') AND NOT has_function_privilege('authenticated','public.record_booking_audit()','EXECUTE')`)],
];

// Requires an outer transaction. Every synthetic scenario is reverted even on
// success; caller must also ROLLBACK the outer transaction to remove fixtures.
export async function testLeastPrivilege(client, onResult = () => {}) {
  await client.query(preflightSql);
  for (const name of ['user_a','user_b','admin','room','booking_a','booking_b','case_booking','case_room']) {
    await client.query('SELECT set_config($1,$2,true)', ['stride.' + name, randomUUID()]);
  }
  await client.query(setupSql);
  const results = [];
  for (const [name, sql] of leastPrivilegeCases) {
    await client.query('SAVEPOINT least_privilege_case');
    try { await client.query(sql); results.push({ name, status: 'passed' }); }
    catch (error) { results.push({ name, status: 'failed', code: /^[A-Z0-9_]+$/.test(error.code || '') ? error.code : 'SQL_ERROR' }); }
    finally { await client.query('ROLLBACK TO SAVEPOINT least_privilege_case'); await client.query('RELEASE SAVEPOINT least_privilege_case'); }
    await onResult(results.at(-1));
  }
  return results;
}
