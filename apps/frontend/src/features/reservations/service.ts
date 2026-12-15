import type { ApiClient } from '../../lib/apiClient.ts';
import type { Booking, Profile, Room } from '../../lib/types';
import { readCapacity, readInput } from '../../lib/inputPolicy.ts';
import { bookingDecision, bookingSchedule, type BookingAction } from './policy.ts';

type Viewer = Pick<Profile, 'id' | 'role'>;
type RoomInput = Pick<Room, 'name' | 'location' | 'capacity' | 'description'>;
type BookingInput = { roomId: string; date: string; time: string; duration: number; purpose: string };

export type Dashboard = {
  upcomingBookings: Booking[];
  rooms: Room[];
  stats: { upcoming: number; pending: number; rooms: number };
};

export function createReservationService(api: ApiClient) {
  const inFlight = new Set<string>();
  async function write<T>(key: string, operation: () => Promise<T>): Promise<T> {
    if (inFlight.has(key)) throw new Error('Permintaan sedang diproses. Tunggu sebentar.');
    inFlight.add(key);
    try { return await operation(); }
    finally { inFlight.delete(key); }
  }

  return {
    async list(viewer: Viewer) {
      if (!viewer.id) throw new Error('Silakan masuk kembali.');
      return api<Booking[]>('/api/bookings');
    },
    async rooms() { return api<Room[]>('/api/rooms'); },
    async dashboard() { return api<Dashboard>('/api/dashboard'); },

    async create(viewer: Viewer, input: BookingInput) {
      if (viewer.role !== 'student') throw new Error('Hanya mahasiswa yang dapat mengajukan reservasi.');
      const purpose = readInput('purpose', input.purpose);
      const schedule = bookingSchedule(input.date, input.time, input.duration);
      return write(`create:${viewer.id}`, async () => {
        await api<Booking>('/api/bookings', { method: 'POST', body: { room_id: input.roomId, ...schedule, purpose } });
      });
    },

    async decide(viewer: Viewer, booking: Booking, action: BookingAction, reason?: string): Promise<Booking> {
      bookingDecision(booking, viewer, action, reason);
      return write(`booking:${booking.id}`, async () => {
        const data = await api<Booking>(`/api/bookings/${encodeURIComponent(booking.id)}`, {
          method: 'PATCH', body: { action, ...(action === 'approve' ? {} : { reason: reason?.trim() }) },
        });
        if (!data) throw new Error('Reservasi tidak berubah. Status mungkin sudah berubah atau akses tidak diizinkan. Muat ulang daftar.');
        return { ...booking, ...data } as Booking;
      });
    },

    async saveRoom(viewer: Viewer, input: RoomInput, roomId?: string) {
      if (viewer.role !== 'admin') throw new Error('Hanya admin yang dapat mengelola ruangan.');
      if (roomId) throw new Error('Admin hanya dapat menambah atau menghapus ruangan.');
      const values = { name: readInput('name', input.name), location: readInput('location', input.location),
        description: readInput('description', input.description), capacity: readCapacity(input.capacity) };
      return write(`room:${roomId || 'new'}`, async () => {
        const data = await api<Room>('/api/rooms', { method: 'POST', body: values });
        if (!data) throw new Error('Ruangan tidak tersimpan. Periksa akses dan muat ulang daftar.');
      });
    },

    async deleteRoom(viewer: Viewer, roomId: string) {
      if (viewer.role !== 'admin') throw new Error('Hanya admin yang dapat menghapus ruangan.');
      return write(`room:${roomId}`, async () => {
        const data = await api<{ id: string }>(`/api/rooms/${encodeURIComponent(roomId)}`, { method: 'DELETE' });
        if (!data) throw new Error('Ruangan tidak dihapus. Periksa akses dan muat ulang daftar.');
      });
    },
  };
}
