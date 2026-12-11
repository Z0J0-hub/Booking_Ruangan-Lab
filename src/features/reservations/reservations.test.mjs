import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingActions, bookingDecision, bookingOutcome, bookingSchedule, bookingForm, nextBookingDate } from './policy.ts';
import { createReservationService } from './service.ts';
import { createReservationStore } from './store.ts';

const admin = { id: 'admin-fixture', role: 'admin' };
const student = { id: 'student-fixture', role: 'student' };
const now = new Date('2030-01-07T00:00:00Z');
const pending = { id: 'booking-fixture', status: 'pending', start_time: '2030-01-07T02:00:00Z', end_time: '2030-01-07T03:00:00Z', cancellation_reason: null };

function database(result = { data: { id: pending.id }, error: null }) {
  const calls = [];
  const chain = {
    update(values) { calls.push(['update', values]); return this; },
    delete() { calls.push(['delete']); return this; },
    insert(values) { calls.push(['insert', values]); return this; },
    eq(key, value) { calls.push(['eq', key, value]); return this; },
    select(value) { calls.push(['select', value]); return this; },
    maybeSingle() { return Promise.resolve(result); },
    then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
  };
  return { calls, client: { from: (table) => { calls.push(['from', table]); return chain; } } };
}

test('admins can approve and reject pending reservations before, at, and after their scheduled time', () => {
  for (const instant of [now, new Date(pending.start_time), new Date(pending.end_time), new Date('2031-01-01')]) {
    assert.deepEqual(bookingActions(pending, admin, instant), ['approve', 'reject']);
    assert.deepEqual(bookingDecision(pending, admin, 'approve', '', instant), { status: 'approved', cancellation_reason: null });
    assert.equal(bookingDecision(pending, admin, 'reject', 'Tidak tersedia', instant).status, 'cancelled');
  }
  assert.deepEqual(bookingActions(pending, student, now), []);
  assert.deepEqual(bookingActions(pending, null, now), []);
  for (const status of ['cancelled', 'completed', 'in_progress']) assert.deepEqual(bookingActions({ ...pending, status }, admin, now), []);
  assert.deepEqual(bookingActions({ ...pending, status: 'approved' }, admin, now), []);
  assert.deepEqual(bookingActions({ ...pending, status: 'approved' }, admin, new Date(pending.start_time)), []);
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
  assert.throws(() => bookingDecision({ ...pending, status: 'approved' }, admin, 'cancel', 'Ditolak: ambigu', now), /diizinkan/);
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

test('room deletion requires admin, preserves history errors, and rejects stale deletion', async () => {
  const db = database();
  await assert.rejects(createReservationService(db.client).deleteRoom(student, 'room'), /admin/);
  await assert.rejects(createReservationService(db.client).saveRoom(admin, { name: 'Room', location: 'Floor', capacity: 4, description: '' }, 'existing-room'), /menambah atau menghapus/);
  await assert.rejects(createReservationService(db.client).create(admin, {}), /mahasiswa/);
  assert.deepEqual(db.calls, []);
  await createReservationService(db.client).deleteRoom(admin, 'unused-room');
  assert.ok(db.calls.some(([method, field, value]) => method === 'eq' && field === 'id' && value === 'unused-room'));
  await assert.rejects(createReservationService(database({ data: null, error: { code: '23514' } }).client).deleteRoom(admin, 'used-room'), /riwayat/);
  await assert.rejects(createReservationService(database({ data: null, error: null }).client).deleteRoom(admin, 'missing-room'), /tidak dihapus/);
});

test('approval of a past pending reservation persists and returns the saved record with its display data', async () => {
  const booking = { ...pending, start_time: '2020-01-06T02:00:00Z', room: { name: 'Ruang Diskusi' }, profile: { full_name: 'Mahasiswa' } };
  const saved = { id: booking.id, status: 'approved', cancellation_reason: null, updated_at: '2026-12-01T01:00:00Z' };
  const db = database({ data: saved, error: null });
  const result = await createReservationService(db.client).decide(admin, booking, 'approve');
  assert.deepEqual(result, { ...booking, ...saved });
  assert.deepEqual(db.calls.find(([method]) => method === 'update')[1], { status: 'approved', cancellation_reason: null });
  assert.ok(db.calls.some(([method, field, value]) => method === 'eq' && field === 'id' && value === booking.id));
  assert.ok(db.calls.some(([method, field, value]) => method === 'eq' && field === 'status' && value === 'pending'));
});

test('students and already processed reservations cannot submit either admin decision', async () => {
  const db = database();
  const service = createReservationService(db.client);
  for (const action of ['approve', 'reject']) {
    await assert.rejects(service.decide(student, pending, action, 'Tidak tersedia'), /diizinkan/);
    for (const status of ['approved', 'cancelled', 'completed', 'in_progress']) {
      await assert.rejects(service.decide(admin, { ...pending, status }, action, 'Tidak tersedia'), /diizinkan/);
    }
  }
  assert.deepEqual(db.calls, []);
});

test('saved decisions remain successful and visible when refreshing the list fails', async () => {
  for (const action of ['approve', 'reject']) {
    const saved = { ...pending, ...bookingDecision(pending, admin, action, 'Ruangan tidak tersedia', now) };
    let reads = 0;
    const store = createReservationStore({
      list: async () => {
        if (reads++ > 0) throw new Error('Jaringan terputus');
        return [pending];
      },
      decide: async () => saved,
    });
    await store.getState().load(admin);
    assert.equal(await store.getState().decide(pending, action, 'Ruangan tidak tersedia'), true);
    assert.deepEqual(store.getState().bookings, [saved]);
    assert.equal(store.getState().error, '');
    assert.match(store.getState().warning, /berhasil disimpan.*gagal dimuat ulang/);
    assert.equal(store.getState().actionLoading, null);
    assert.deepEqual(bookingActions(store.getState().bookings[0], admin, new Date('2031-01-01')), []);
  }
});

test('successful decisions reload other admins changes and clear earlier refresh warnings', async () => {
  const another = { ...pending, id: 'another-booking' };
  const approved = { ...pending, status: 'approved' };
  const rejected = { ...another, status: 'cancelled', cancellation_reason: 'Ditolak: Tidak tersedia' };
  let reads = 0;
  const store = createReservationStore({
    list: async () => {
      reads++;
      if (reads === 2) throw new Error('Jaringan terputus');
      return reads === 1 ? [pending, another] : [approved, rejected];
    },
    decide: async (_viewer, booking) => booking.id === pending.id ? approved : rejected,
  });
  await store.getState().load(admin);
  assert.equal(await store.getState().decide(pending, 'approve'), true);
  assert.ok(store.getState().warning);
  assert.equal(await store.getState().decide(another, 'reject', 'Tidak tersedia'), true);
  assert.deepEqual(store.getState().bookings, [approved, rejected]);
  assert.equal(store.getState().warning, '');
});

test('failed decisions preserve pending status, expose database errors, and allow retrying', async () => {
  let writes = 0;
  let reads = 0;
  const saved = { ...pending, status: 'approved' };
  const store = createReservationStore({
    list: async () => { reads++; return [writes > 1 ? saved : pending]; },
    decide: async () => {
      if (writes++ === 0) throw { message: 'Status sudah berubah' };
      return saved;
    },
  });
  await store.getState().load(admin);
  assert.equal(await store.getState().decide(pending, 'approve'), false);
  assert.deepEqual(store.getState().bookings, [pending]);
  assert.equal(store.getState().error, 'Status sudah berubah');
  assert.equal(store.getState().warning, '');
  assert.equal(store.getState().actionLoading, null);
  assert.equal(reads, 1);
  assert.equal(await store.getState().decide(pending, 'approve'), true);
  assert.deepEqual(store.getState().bookings, [saved]);
  assert.equal(store.getState().error, '');
});

test('decision interface blocks a second submission until saving and refreshing finish', async () => {
  const saved = { ...pending, status: 'approved' };
  let finish;
  let finishRefresh;
  let reads = 0;
  let writes = 0;
  const store = createReservationStore({
    list: () => reads++ === 0 ? Promise.resolve([pending]) : new Promise((resolve) => { finishRefresh = resolve; }),
    decide: () => { writes++; return new Promise((resolve) => { finish = resolve; }); },
  });
  await store.getState().load(admin);
  const first = store.getState().decide(pending, 'approve');
  assert.equal(store.getState().actionLoading, pending.id);
  assert.equal(await store.getState().decide(pending, 'reject', 'Tidak tersedia'), false);
  assert.equal(writes, 1);
  finish(saved);
  await new Promise(setImmediate);
  assert.equal(store.getState().actionLoading, pending.id);
  assert.equal(await store.getState().decide(pending, 'reject', 'Tidak tersedia'), false);
  assert.equal(writes, 1);
  finishRefresh([saved]);
  assert.equal(await first, true);
  assert.equal(store.getState().actionLoading, null);
});

test('late list and decision responses cannot restore data after leaving the reservation page', async () => {
  let finishLoad;
  const loadingStore = createReservationStore({
    list: () => new Promise((resolve) => { finishLoad = resolve; }),
    decide: async () => pending,
  });
  const loading = loadingStore.getState().load(admin);
  loadingStore.getState().clear();
  finishLoad([pending]);
  await loading;
  assert.deepEqual(loadingStore.getState().bookings, []);
  assert.equal(loadingStore.getState().loading, false);

  let finishDecision;
  const store = createReservationStore({
    list: async (viewer) => viewer.role === 'admin' ? [pending] : [],
    decide: () => new Promise((resolve) => { finishDecision = resolve; }),
  });
  await store.getState().load(admin);
  const deciding = store.getState().decide(pending, 'approve');
  store.getState().clear();
  await store.getState().load(student);
  finishDecision({ ...pending, status: 'approved' });
  assert.equal(await deciding, false);
  assert.deepEqual(store.getState().bookings, []);
  assert.equal(store.getState().actionLoading, null);
  assert.equal(store.getState().error, '');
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
