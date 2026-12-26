/** A push message of ours. A guide can press it again as long as it is on the screen. */
export type Message = { id: string; booking: string; guide: string };

export type BellPostEvent =
  | { type: "delivered"; message: Message }
  | { type: "pressed"; message: Message; pressId: string }
  | { type: "dismissed"; message: Message }
  | { type: "failed"; reason: string };

/** The client of Bell Post, our push service. The app sets it up before anything else. */
export type BellPost = {
  /** Calls the listener for everything that happens from now on. Answers how to stop. */
  listen: (listener: (event: BellPostEvent) => void) => () => void;
  /**
   * The press that started the app, or `null`. Some phones report that press to the listeners as
   * well, a moment later and with the same `pressId`, which no other press ever has.
   */
  startedBy: () => Promise<{ message: Message; pressId: string } | null>;
};

/** Bell Post as it is on our desks: it says what a test tells it to say. */
export const createDeskBellPost = (
  started: { message: Message; pressId: string } | null = null,
) => {
  const listeners = new Set<(event: BellPostEvent) => void>();

  const client: BellPost = {
    listen: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    startedBy: () => Promise.resolve(started),
  };

  return {
    client,
    say: (event: BellPostEvent) => {
      for (const listener of [...listeners]) {
        listener(event);
      }
    },
    listeners: () => listeners.size,
  };
};
