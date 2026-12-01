import { supabase } from '../../lib/supabase';
import { createReservationService } from './service';

export const reservations = createReservationService(supabase);
export { bookingActions, bookingOutcome, bookingForm, nextBookingDate } from './policy';
export type { BookingAction } from './policy';
