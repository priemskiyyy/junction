import type { Booking } from "src/api";
import type { Message } from "src/bellPost";
import { createDeskBellPost } from "src/bellPost";
import { createBookings } from "src/createBookings";
import { createSession } from "src/session";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createMockStorage } from "@priemskiyyy/junction/mock";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const FOR_ADA: Message = { id: "m-1", booking: "b-1", guide: "ada" };

const FOR_GRACE: Message = { id: "m-2", booking: "b-2", guide: "grace" };

const wait = (duration = 100) => vi.advanceTimersByTimeAsync(duration);

const open = ({
  guide = "ada",
  started = null,
  stored,
  loadBooking = (id) => Promise.resolve({ id, guests: [] }),
}: {
  guide?: string | null;
  started?: { message: Message; pressId: string } | null;
  stored?: unknown;
  loadBooking?: (id: string) => Promise<Booking>;
} = {}) => {
  const bellPost = createDeskBellPost(started);
  const { session, signIn } = createSession(guide);
  const { storage, control } = createMockStorage({ stored });
  const shown: string[] = [];

  const junction = createBookings({
    bellPost: bellPost.client,
    session,
    storage,
    loadBooking,
    show: ({ id }) => shown.push(id),
  });

  return { junction, bellPost, signIn, shown, stored: control.stored };
};

test("a press opens its booking, and what is no press opens nothing", async () => {
  const { junction, bellPost, shown } = open();

  junction.start();
  await wait();
  bellPost.say({ type: "delivered", message: FOR_ADA });
  bellPost.say({ type: "dismissed", message: FOR_ADA });
  bellPost.say({ type: "failed", reason: "no token" });
  await wait();
  expect(shown).toEqual([]);
  bellPost.say({ type: "pressed", message: FOR_ADA, pressId: "p-1" });
  await wait();
  expect(shown).toEqual(["b-1"]);
});

test("the press that started the app opens its booking once, also on a phone that reports it twice", async () => {
  const started = { message: FOR_ADA, pressId: "p-1" };
  const { junction, bellPost, shown } = open({ started });

  junction.start();
  await wait();
  bellPost.say({ type: "pressed", ...started });
  await wait();
  expect(shown).toEqual(["b-1"]);
});

test("a second press on the same message opens the booking again", async () => {
  const { junction, bellPost, shown } = open();

  junction.start();
  await wait();
  bellPost.say({ type: "pressed", message: FOR_ADA, pressId: "p-1" });
  await wait();
  bellPost.say({ type: "pressed", message: FOR_ADA, pressId: "p-2" });
  await wait();
  expect(shown).toEqual(["b-1", "b-1"]);
});

test("a press for another guide waits until that guide signs in", async () => {
  const { junction, bellPost, signIn, shown } = open();

  junction.start();
  await wait();
  bellPost.say({ type: "pressed", message: FOR_GRACE, pressId: "p-1" });
  await wait();
  expect(shown).toEqual([]);
  signIn(null);
  await wait();
  signIn("grace");
  await wait();
  expect(shown).toEqual(["b-2"]);
});

test("a booking that loads while the guides change is not shown to the next one", async () => {
  const held: ((booking: Booking) => void)[] = [];

  const { junction, bellPost, signIn, shown } = open({
    loadBooking: () =>
      new Promise((resolve) => {
        held.push(resolve);
      }),
  });

  junction.start();
  await wait();
  bellPost.say({ type: "pressed", message: FOR_ADA, pressId: "p-1" });
  await wait();
  expect(held).toHaveLength(1);
  signIn("grace");
  held[0]?.({ id: "b-1", guests: ["a guest of ada"] });
  await wait(1_000);
  expect(shown).toEqual([]);
});

test("a press outlives the app, and opens once its guide has signed in", async () => {
  const first = open({ guide: null });

  first.junction.start();
  await wait();
  first.bellPost.say({ type: "pressed", message: FOR_ADA, pressId: "p-1" });
  await wait();
  first.junction.dispose();

  const second = open({ guide: null, stored: first.stored() });

  second.junction.start();
  await wait();
  expect(second.shown).toEqual([]);
  second.signIn("ada");
  await wait();
  expect(second.shown).toEqual(["b-1"]);
});

test("a booking that did not load is tried again without a new press", async () => {
  let tries = 0;

  const { junction, bellPost, shown } = open({
    loadBooking: (id) => {
      tries += 1;

      if (tries === 1) {
        return Promise.reject(new Error("no connection"));
      }

      return Promise.resolve({ id, guests: [] });
    },
  });

  junction.start();
  await wait();
  bellPost.say({ type: "pressed", message: FOR_ADA, pressId: "p-1" });
  await wait(120_000);
  expect(shown).toEqual(["b-1"]);
});

test("after dispose nothing listens at Bell Post", async () => {
  const { junction, bellPost } = open();

  junction.start();
  await wait();
  expect(bellPost.listeners()).toBe(1);
  junction.dispose();
  expect(bellPost.listeners()).toBe(0);
});
