import type { Booking, Profile } from '../../lib/types';
import { readInput } from '../../lib/inputPolicy.ts';

export type BookingAction = 'approve' | 'reject' | 'cancel';
const rejectionPrefix = 'Ditolak: ';

export function bookingActions(booking: Booking, user: Pick<Profile, 'role'> | null, now = new Date()): BookingAction[] {
  if (user?.role !== 'admin') return [];
  if (booking.status === 'pending') {
    return new Date(booking.start_time) > now ? ['approve', 'reject'] : ['reject'];
  }
  return booking.status === 'approved' && new Date(booking.start_time) > now ? ['cancel'] : [];
}

export function bookingOutcome(booking: Pick<Booking, 'status' | 'cancellation_reason'>) {
  const rejected = booking.status === 'cancelled' && Boolean(booking.cancellation_reason?.startsWith(rejectionPrefix));
  return {
    rejected,
    label: rejected ? 'Ditolak' : 'Dibatalkan',
    reason: rejected ? booking.cancellation_reason!.slice(rejectionPrefix.length) : booking.cancellation_reason,
  };
}

export function bookingDecision(booking: Booking, user: Pick<Profile, 'role'> | null, action: BookingAction, reason = '', now = new Date()) {
  if (!bookingActions(booking, user, now).includes(action)) {
    throw new Error('Tindakan tidak diizinkan untuk status reservasi ini. Muat ulang daftar reservasi.');
  }
  if (action === 'approve') return { status: 'approved', cancellation_reason: null };
  const explanation = readInput('reason', reason);
  if (action === 'cancel' && explanation.startsWith(rejectionPrefix.trimEnd())) {
    throw new Error('Alasan pembatalan tidak boleh diawali dengan "Ditolak:".');
  }
  return { status: 'cancelled', cancellation_reason: action === 'reject' ? rejectionPrefix + explanation : explanation };
}

export function bookingSchedule(date: string, time: string, duration: number, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(date) || !/^\d{2}:\d{2}$/u.test(time) || !Number.isFinite(duration)) {
    throw new Error('Tanggal, waktu, atau durasi reservasi tidak valid.');
  }
  const start = new Date(`${date}T${time}:00+07:00`);
  const end = new Date(start.getTime() + duration * 3_600_000);
  const local = new Date(start.getTime() + 7 * 3_600_000);
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  if (!Number.isFinite(start.getTime()) || local.toISOString().slice(0, 10) !== date ||
      local.toISOString().slice(11, 16) !== time || start <= now || local.getUTCDay() < 1 || local.getUTCDay() > 5 ||
      minutes < 480 || minutes % 30 !== 0 || duration < 0.5 || duration > 10 || duration % 0.5 !== 0 || minutes + duration * 60 > 1080) {
    throw new Error('Pilih jadwal mendatang Senin–Jumat, pukul 08.00–18.00 WIB, dengan interval 30 menit.');
  }
  return { start_time: start.toISOString(), end_time: end.toISOString() };
}

export function nextBookingDate(now = new Date()) {
  const local = new Date(now.getTime() + 7 * 3_600_000);
  if (local.getUTCHours() >= 18) local.setUTCDate(local.getUTCDate() + 1);
  while ([0, 6].includes(local.getUTCDay())) local.setUTCDate(local.getUTCDate() + 1);
  return local.toISOString().slice(0, 10);
}

export function bookingForm(input: { date: string; time: string; duration: number; bookings: Booking[] }, now = new Date()) {
  const { date, time, duration, bookings } = input;
  const formatTime = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  const overlaps = (schedule: { start_time: string; end_time: string }) => bookings.filter((booking) =>
    booking.status !== 'cancelled' && new Date(booking.start_time) < new Date(schedule.end_time) && new Date(booking.end_time) > new Date(schedule.start_time));
  const [hours, minutes] = time.split(':').map(Number);
  const endMinutes = hours * 60 + minutes + duration * 60;
  const endTime = Number.isFinite(endMinutes) ? formatTime(endMinutes) : '--:--';
  try {
    const schedule = bookingSchedule(date, time, duration, now);
    const conflicts = overlaps(schedule);
    const suggestions: { start: string; end: string }[] = [];
    if (conflicts.length > 0) {
      for (let minute = 480; minute + duration * 60 <= 1080 && suggestions.length < 3; minute += 30) {
        const start = formatTime(minute);
        try {
          if (!overlaps(bookingSchedule(date, start, duration, now)).length) suggestions.push({ start, end: formatTime(minute + duration * 60) });
        } catch { continue; }
      }
    }
    return { valid: true, endTime, conflicts, suggestions };
  } catch {
    return { valid: false, endTime, conflicts: [], suggestions: [] };
  }
}
