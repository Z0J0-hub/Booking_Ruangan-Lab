import { supabase } from '../../lib/supabase';
import { createApiClient } from '../../lib/apiClient';
import { createReservationService } from './service';
import { createReservationStore } from './store';

export const reservations = createReservationService(createApiClient(async () => {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session?.access_token || null;
}));
export const useReservations = createReservationStore(reservations);
export { bookingActions, bookingOutcome, bookingForm, nextBookingDate } from './policy';
export type { BookingAction } from './policy';
