import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingActions, bookingDecision, bookingOutcome, bookingSchedule, bookingForm, nextBookingDate } from './policy.ts';
import { createReservationService } from './service.ts';

const admin = { id: 'admin-fixture', role: 'admin' };
const student = { id: 'student-fixture', role: 'student' };
const now = new Date('2030-01-07T00:00:00Z');
const pending = { id: 'booking-fixture', status: 'pending', start_time: '2030-01-07T02:00:00Z', cancellation_reason: null };

function database(result = { data: { id: pending.id }, error: null }) {
  const calls = [];
  const chain = {
    update(values) { calls.push(['update', values]); return this; },
    insert(values) { calls.push(['insert', values]); return this; },
    eq(key, value) { calls.push(['eq', key, value]); return this; },
    select(value) { calls.push(['select', value]); return this; },
    maybeSingle() { return Promise.resolve(result); },
    then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
  };
  return { calls, client: { from: (table) => { calls.push(['from', table]); return chain; } } };
}

test('pending reservations expose rejection to admins and never to students', () => {
  assert.deepEqual(bookingActions(pending, admin, now), ['approve', 'reject']);
  assert.deepEqual(bookingActions(pending, student, now), []);
  assert.deepEqual(bookingActions(pending, null, now), []);
  assert.deepEqual(bookingActions(pending, admin, new Date('2031-01-01')), ['reject']);
  for (const status of ['cancelled', 'completed', 'in_progress']) assert.deepEqual(bookingActions({ ...pending, status }, admin, now), []);
  assert.deepEqual(bookingActions({ ...pending, status: 'approved' }, admin, now), ['cancel']);
});

test('rejection has a required bounded reason and stays compatible with current database status/grants', () => {
  const values = bookingDecision(pending, admin, 'reject', ' Jadwal tidak sesuai ', now);
  assert.deepEqual(values, { status: 'cancelled', cancellation_reason: 'Ditolak: Jadwal tidak sesuai' });
  assert.deepEqual(bookingOutcome(values), { rejected: true, label: 'Ditolak', reason: 'Jadwal tidak sesuai' });
  assert.throws(() => bookingDecision(pending, admin, 'reject', ' ', now), /wajib/);
  assert.throws(() => bookingDecision(pending, admin, 'reject', 'x'.repeat(301), now), /maksimal/);
  assert.throws(() => bookingDecision(pending, student, 'reject', 'No', now), /diizinkan/);
  assert.throws(() => bookingDecision({ ...pending, status: 'approved' }, admin, 'reject', 'No', now), /diizinkan/);
  assert.equal(bookingDecision(pending, admin, 'reject', 'x'.repeat(300), now).cancellation_reason.length, 309);
  assert.equal(bookingOutcome({ status: 'cancelled', cancellation_reason: 'Perbaikan ruangan' }).rejected, false);
  assert.throws(() => bookingDecision({ ...pending, status: 'approved' }, admin, 'cancel', 'Ditolak: ambigu', now), /tidak boleh/);
});

test('schedule always uses Jakarta time and rejects invalid dates and forged durations', () => {
  const result = bookingSchedule('2030-01-07', '08:00', 0.5, now);
  assert.deepEqual(result, { start_time: '2030-01-07T01:00:00.000Z', end_time: '2030-01-07T01:30:00.000Z' });
  for (const [date, time, duration] of [['2030-02-30', '09:00', 1], ['2030-01-06', '09:00', 1], ['2030-01-07', '25:00', 1], ['2030-01-07', '08:15', 1], ['2030-01-07', '17:30', 1], ['2030-01-07', '08:00', 0.25], ['2030-01-07', '08:00', Infinity]]) {
    assert.throws(() => bookingSchedule(date, time, duration, now));
  }
  assert.throws(() => bookingSchedule('2030-01-07', '08:00', 1, new Date('2031-01-01')));
});

test('availability hides cancelled conflicts and suggests only future nonoverlapping slots', () => {
  const existing = { ...pending, end_time: '2030-01-07T03:00:00Z' };
  const result = bookingForm({ date: '2030-01-07', time: '09:00', duration: 1, bookings: [existing] }, now);
  assert.equal(result.conflicts.length, 1);
  assert.equal(result.endTime, '10:00');
  assert.deepEqual(result.suggestions[0], { start: '08:00', end: '09:00' });
  assert.equal(result.suggestions.length, 3);
  assert.equal(bookingForm({ date: '2030-01-07', time: '10:00', duration: 1, bookings: [existing] }, now).conflicts.length, 0);
  assert.equal(bookingForm({ date: '2030-01-07', time: '09:00', duration: 1, bookings: [{ ...existing, status: 'cancelled' }] }, now).conflicts.length, 0);
  assert.equal(bookingForm({ date: '', time: '', duration: 1, bookings: [] }, now).valid, false);
});

test('next available booking date uses Jakarta closing time and skips weekends', () => {
  assert.equal(nextBookingDate(new Date('2030-01-04T10:59:00Z')), '2030-01-04');
  assert.equal(nextBookingDate(new Date('2030-01-04T11:00:00Z')), '2030-01-07');
  assert.equal(nextBookingDate(new Date('2030-01-05T01:00:00Z')), '2030-01-07');
});

test('oversized reservations and unauthorized room edits never reach the database', async () => {
  const db = database();
  const service = createReservationService(db.client);
  await assert.rejects(service.create(student, { roomId: 'room', date: '2030-01-07', time: '09:00', duration: 1, purpose: 'x'.repeat(301) }), /maksimal/);
  await assert.rejects(service.saveRoom(student, { name: 'Room', location: 'Floor', capacity: 4, description: '' }), /admin/);
  await assert.rejects(service.saveRoom(admin, { name: 'Room', location: 'Floor', capacity: 4.5, description: '' }), /bilangan bulat/);
  assert.deepEqual(db.calls, []);
});

test('decisions compare existing status and never report success for zero affected rows', async () => {
  const db = database({ data: null, error: null });
  await assert.rejects(createReservationService(db.client).decide(admin, pending, 'reject', 'Tidak tersedia'), /tidak berubah/);
  assert.ok(db.calls.some(([method, field, value]) => method === 'eq' && field === 'status' && value === 'pending'));
  assert.deepEqual(db.calls.find(([method]) => method === 'update')[1], { status: 'cancelled', cancellation_reason: 'Ditolak: Tidak tersedia' });
});

test('overlapping submissions are blocked and the guard clears after a failed request', async () => {
  let finish;
  const unresolved = new Promise((resolve) => { finish = resolve; });
  const db = database();
  const original = db.client.from;
  db.client.from = (...args) => {
    const chain = original(...args);
    chain.maybeSingle = () => unresolved;
    return chain;
  };
  const service = createReservationService(db.client);
  const first = service.decide(admin, pending, 'reject', 'Alasan pertama');
  await assert.rejects(service.decide(admin, pending, 'reject', 'Alasan kedua'), /sedang diproses/);
  finish({ data: null, error: new Error('Database tidak tersedia') });
  await assert.rejects(first, /Database tidak tersedia/);
  await assert.rejects(service.decide(admin, pending, 'reject', 'Coba lagi'), /Database tidak tersedia/);
});
