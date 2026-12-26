export type Booking = { id: string; guests: string[] };

/** Loads a booking from our server. Rejects without a connection. */
export type LoadBooking = (id: string) => Promise<Booking>;
