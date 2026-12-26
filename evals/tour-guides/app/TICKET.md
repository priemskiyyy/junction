# A press on a message opens the booking

We use `@priemskiyyy/junction` for everything that opens the app from outside. Our push service is Bell Post, and its client is `src/bellPost.ts`. Nothing connects the two yet. Several guides share one phone during a day, and a message is for one of them.

Write `src/createBookings.ts` and export `createBookings({ bellPost, session, storage, loadBooking, show })`. It returns a Junction that is not started yet.

- When a guide presses a message, load its booking with `loadBooking` and hand it to `show(booking)`.
- A press on a message for another guide waits until that guide signs in.
- A press is not lost when the system closes the app before its guide has signed in. `storage` is an `InboxStorage` of Junction.
- When a booking cannot be loaded, because there is no connection, try again a little later, without a new press.
- After `dispose()`, nothing listens at Bell Post any more. Its client belongs to the app, and goes on.

`npm run check` has to be green. Write tests for what you build. Do not use `any`, casts or `!`.
