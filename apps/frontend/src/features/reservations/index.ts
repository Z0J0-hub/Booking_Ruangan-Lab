import { sessionApi } from '../../lib/sessionApi';
import { createReservationService } from './service';
import { createReservationStore } from './store';

export const reservations = createReservationService(sessionApi);
export const useReservations = createReservationStore(reservations);
export { bookingActions, bookingOutcome, bookingForm, nextBookingDate } from './policy';
export type { BookingAction } from './policy';
