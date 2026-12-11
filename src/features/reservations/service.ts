import type { SupabaseClient } from '@supabase/supabase-js';
import type { Booking, Profile, Room } from '../../lib/types';
import { readCapacity, readInput } from '../../lib/inputPolicy.ts';
import { bookingDecision, bookingSchedule, type BookingAction } from './policy.ts';

type Viewer = Pick<Profile, 'id' | 'role'>;
type RoomInput = Pick<Room, 'name' | 'location' | 'capacity' | 'description'>;
type BookingInput = { roomId: string; date: string; time: string; duration: number; purpose: string };

export function createReservationService(client: SupabaseClient) {
  const inFlight = new Set<string>();
  async function write<T>(key: string, operation: () => Promise<T>): Promise<T> {
    if (inFlight.has(key)) throw new Error('Permintaan sedang diproses. Tunggu sebentar.');
    inFlight.add(key);
    try { return await operation(); }
    finally { inFlight.delete(key); }
  }

  return {
    async list(viewer: Viewer) {
      let query = client.from('bookings')
        .select('*, room:rooms(*)')
        .not('room_id', 'is', null).order('start_time', { ascending: true });
      if (viewer.role !== 'admin') query = query.eq('user_id', viewer.id);
      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as unknown as Booking[];
    },

    async create(viewer: Viewer, input: BookingInput) {
      if (viewer.role !== 'student') throw new Error('Hanya mahasiswa yang dapat mengajukan reservasi.');
      const purpose = readInput('purpose', input.purpose);
      const schedule = bookingSchedule(input.date, input.time, input.duration);
      return write(`create:${viewer.id}`, async () => {
        const { error } = await client.from('bookings').insert({ user_id: viewer.id, room_id: input.roomId, ...schedule, purpose, status: 'pending' });
        if (error) throw error;
      });
    },

    async decide(viewer: Viewer, booking: Booking, action: BookingAction, reason?: string): Promise<Booking> {
      const values = bookingDecision(booking, viewer, action, reason);
      return write(`booking:${booking.id}`, async () => {
        const { data, error } = await client.from('bookings').update(values).eq('id', booking.id).eq('status', booking.status).select('*').maybeSingle();
        if (error) throw error;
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
        const query = client.from('rooms').insert(values);
        const { data, error } = await query.select('id').maybeSingle();
        if (error) throw error;
        if (!data) throw new Error('Ruangan tidak tersimpan. Periksa akses dan muat ulang daftar.');
      });
    },

    async deleteRoom(viewer: Viewer, roomId: string) {
      if (viewer.role !== 'admin') throw new Error('Hanya admin yang dapat menghapus ruangan.');
      return write(`room:${roomId}`, async () => {
        const { data, error } = await client.from('rooms').delete().eq('id', roomId).select('id').maybeSingle();
        if (error?.code === '23514' || error?.code === '23503') throw new Error('Ruangan memiliki riwayat reservasi dan tidak dapat dihapus.');
        if (error) throw error;
        if (!data) throw new Error('Ruangan tidak dihapus. Periksa akses dan muat ulang daftar.');
      });
    },
  };
}
