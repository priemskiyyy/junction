import type { Booking, LoadBooking } from "src/api";
import type { BellPost } from "src/bellPost";
import { fromBellPost } from "src/fromBellPost";
import type { Session } from "src/session";
import { z } from "zod";
import { intent, Junction } from "@priemskiyyy/junction";
import type { InboxStorage } from "@priemskiyyy/junction";

const OpenBooking = z.object({ booking: z.string(), guide: z.string() });

export const createBookings = ({
  bellPost,
  session,
  storage,
  loadBooking,
  show,
}: {
  bellPost: BellPost;
  session: Session;
  storage: InboxStorage;
  loadBooking: LoadBooking;
  show: (booking: Booking) => void;
}) => {
  const junction = new Junction({
    intents: {
      openBooking: intent(OpenBooking, {
        account: ({ guide }) => guide,
        persist: { schema: OpenBooking },
        attempts: 10,
      }),
    },
    identity: {
      get: () => {
        const guide = session.guide();

        if (guide === null) {
          return { status: "anonymous" };
        }

        return { status: "authenticated", account: { id: guide } };
      },
      subscribe: session.onChange,
    },
    storage,
    sources: { bellPost: fromBellPost(bellPost) },
    routes: ({ from }) => ({
      pressed: from.bellPost.event({
        intent: "openBooking",
        payload: ({ booking, guide }) => ({ booking, guide }),
      }),
    }),
  });

  junction.subscribe("openBooking", async ({ booking }, { commit, retry }) => {
    let loaded: Booking;

    try {
      loaded = await loadBooking(booking);
    } catch {
      return retry({ after: 5_000 });
    }

    return commit(() => show(loaded));
  });

  return junction;
};
