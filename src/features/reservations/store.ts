import { create } from 'zustand';
import type { Booking, Profile } from '../../lib/types';
import type { BookingAction } from './policy.ts';
import type { createReservationService } from './service.ts';

type Viewer = Pick<Profile, 'id' | 'role'>;
type ReservationService = Pick<ReturnType<typeof createReservationService>, 'list' | 'decide'>;

interface ReservationState {
  bookings: Booking[];
  loading: boolean;
  actionLoading: string | null;
  error: string;
  warning: string;
  load(viewer: Viewer): Promise<void>;
  clear(): void;
  decide(booking: Booking, action: BookingAction, reason?: string): Promise<boolean>;
}

function message(error: unknown, fallback: string) {
  return error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
    ? error.message : fallback;
}

export function createReservationStore(service: ReservationService) {
  let viewer: Viewer | null = null;
  let generation = 0;
  const empty = { bookings: [], loading: false, actionLoading: null, error: '', warning: '' };

  return create<ReservationState>((set, get) => ({
    ...empty,

    async load(nextViewer) {
      const current = ++generation;
      viewer = nextViewer;
      set({ ...empty, loading: true });
      try {
        const bookings = await service.list(nextViewer);
        if (generation === current) set({ bookings });
      } catch (error) {
        if (generation === current) set({ error: message(error, 'Reservasi gagal dimuat.') });
      } finally {
        if (generation === current) set({ loading: false });
      }
    },

    clear() {
      generation++;
      viewer = null;
      set(empty);
    },

    async decide(booking, action, reason) {
      if (!viewer || get().loading || get().actionLoading) return false;
      const current = generation;
      const currentViewer = viewer;
      set({ actionLoading: booking.id, error: '', warning: '' });
      try {
        const saved = await service.decide(currentViewer, booking, action, reason);
        if (generation !== current) return false;
        set({ bookings: get().bookings.map((item) => item.id === saved.id ? saved : item) });
        try {
          const bookings = await service.list(currentViewer);
          if (generation === current) set({ bookings });
        } catch {
          if (generation === current) set({ warning: 'Keputusan berhasil disimpan, tetapi daftar reservasi gagal dimuat ulang. Muat ulang halaman untuk memperbarui daftar.' });
        }
        return generation === current;
      } catch (error) {
        if (generation === current) set({ error: message(error, 'Reservasi gagal diperbarui.') });
        return false;
      } finally {
        if (generation === current) set({ actionLoading: null });
      }
    },
  }));
}
