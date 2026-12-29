import { createFakeChime } from "src/chime/createFakeChime.fixture";
import { notifications } from "src/chime/notifications";
import { createMockSource } from "src/mock/createMockSource";
import { createMockStorage } from "src/mock/createMockStorage";
import type { InboxStorage } from "src/types/InboxStorage";
import type { JunctionIdentity } from "src/types/JunctionIdentity";
import { INBOX_CAPACITY } from "src/utils/constants/limits";
import { intent } from "src/utils/intent";
import { Junction } from "src/utils/Junction";
import {
  authenticated,
  createIdentity,
  tick,
} from "src/utils/junction.fixture";
import { afterEach, expect, test, vi } from "vitest";
import { z } from "zod";

afterEach(() => {
  vi.useRealTimers();
});

const Document = z.object({
  workspaceId: z.string(),
  documentId: z.string(),
  accountId: z.string().optional(),
});

const createApplication = ({
  fake = createFakeChime(),
  identity = authenticated("ada"),
  storage,
}: {
  fake?: ReturnType<typeof createFakeChime>;
  identity?: JunctionIdentity;
  storage?: InboxStorage;
} = {}) => {
  const session = createIdentity(identity);

  const junction = new Junction({
    intents: {
      openDocument: intent(Document, {
        account: ({ accountId }) => accountId,
        persist: storage === undefined ? undefined : { schema: Document },
      }),
    },
    identity: session.identity,
    storage,
    sources: { presses: notifications({ chime: fake.chime }) },
    routes: ({ from }) => ({
      document: from.presses.event({
        intent: "openDocument",
        match: (press) => press.type === "document",
        payload: ({ data }) => data,
      }),
    }),
  });

  const opened: string[] = [];

  const open = () =>
    junction.subscribe("openDocument", ({ documentId }) => {
      opened.push(documentId);
    });

  return { ...fake, junction, session, opened, open };
};

test("a press that opened the app is handled once, whichever of the two starts first, and leaves both queues empty", async () => {
  const fake = createFakeChime();

  fake.press({ documentId: "before" });

  const { junction, opened, open, chime, press } = createApplication({ fake });

  await tick();

  expect(chime.interactions.get()).toHaveLength(1);

  junction.start();
  press({ documentId: "after" });
  await tick();

  expect(chime.interactions.get()).toEqual([]);
  expect(junction.inbox.get()).toHaveLength(2);

  open();
  await tick();

  expect(opened).toEqual(["before", "after"]);
  expect(junction.inbox.get()).toEqual([]);
});

test("a press waits in the inbox for the account that it is for, and never runs for another", async () => {
  const { junction, session, opened, open, chime, press } = createApplication({
    identity: authenticated("grace"),
  });

  junction.start();
  open();
  press({ accountId: "ada" });
  await tick();

  expect(chime.interactions.get()).toEqual([]);
  expect(junction.inbox.get()).toMatchObject([
    { state: "pending", waiting: { reason: "account-mismatch" } },
  ]);

  session.set({ status: "anonymous" });
  session.set(authenticated("ada"));
  await tick();

  expect(opened).toEqual(["d-1"]);
});

test("a press keeps the age that it had in the Chime, and ends with its notification", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);

  const { junction, opened, open, press } = createApplication();

  junction.start();
  press({ documentId: "old", at: 940_000 });
  press({ documentId: "short", at: 940_000, expires: { at: 1_005_000 } });
  await vi.advanceTimersByTimeAsync(0);

  expect(junction.inbox.get()).toMatchObject([
    { timestamp: 940_000, expires: { at: 1_540_000 } },
    { timestamp: 940_000, expires: { at: 1_005_000 } },
  ]);

  await vi.advanceTimersByTimeAsync(5_000);
  open();
  await vi.advanceTimersByTimeAsync(0);

  expect(opened).toEqual(["old"]);
});

test("a press that no route takes leaves the Chime, and the source names its type and its action", async () => {
  const { chime, press } = createFakeChime();

  const junction = new Junction({
    intents: {},
    sources: { presses: notifications({ chime }) },
  });

  junction.start();

  const { status } = junction.source("presses");

  press({ action: "archive" });
  await tick();

  expect(chime.interactions.get()).toEqual([]);
  expect(status.get()).toMatchObject({
    state: "attached",
    error: {
      code: "SOURCE_ERROR",
      cause: new Error('No route takes the action "archive" of "document".'),
    },
  });

  press();
  await tick();

  expect(status.get()).toMatchObject({
    error: { cause: new Error('No route takes a press of "document".') },
  });
});

test("a press that a route takes is no error", async () => {
  const { junction, press } = createApplication();

  junction.start();
  press();
  await tick();

  expect(junction.source("presses").status.get()).toMatchObject({
    state: "attached",
    error: null,
  });
});

test("a press that is too old is gone from both queues", async () => {
  const { junction, chime, press } = createApplication();

  junction.start();
  press({ at: Date.now() - 86_400_000 });
  await tick();

  expect(chime.interactions.get()).toEqual([]);
  expect(junction.inbox.get()).toEqual([]);
});

test("a handler that asks for another attempt gets it from Junction, and the Chime has let go of the press", async () => {
  const { junction, chime, press } = createApplication();
  const attempts: number[] = [];

  junction.subscribe("openDocument", (_document, { attempt, retry }) => {
    attempts.push(attempt.number);

    if (attempt.number === 1) {
      return retry({ after: 0 });
    }

    return undefined;
  });
  junction.start();
  press();
  await tick();
  await tick();

  expect(attempts).toEqual([1, 2]);
  expect(chime.interactions.get()).toEqual([]);
  expect(junction.inbox.get()).toEqual([]);
});

test("a press that the full inbox refuses stays in the Chime as failed, and a retry brings it in", async () => {
  const { junction, opened, open, chime, press } = createApplication();

  junction.start();

  for (let index = 0; index < INBOX_CAPACITY; index += 1) {
    press({ documentId: `d-${index}` });
  }

  await tick();

  const id = press({ documentId: "late" });

  await tick();

  expect(chime.interactions.get()).toEqual([{ id, state: "failed" }]);

  open();
  await tick();
  await chime.interactions.retry(id);
  await tick();

  expect(chime.interactions.get()).toEqual([]);
  expect(opened).toHaveLength(INBOX_CAPACITY + 1);
  expect(opened.at(-1)).toBe("late");
});

test("the app goes to the background while the storage writes: the press runs once, and the Chime keeps nothing of it", async () => {
  const { storage, control } = createMockStorage();

  const { junction, opened, open, chime, press, goBehind, comeBack } =
    createApplication({ storage });

  await junction.start();
  open();
  control.hold();

  const id = press();

  await tick();

  expect(chime.interactions.get()).toEqual([{ id, state: "handling" }]);

  goBehind();

  expect(chime.interactions.get()).toEqual([{ id, state: "uncertain" }]);

  control.release();
  await tick();
  comeBack();
  await tick();

  expect(chime.interactions.get()).toEqual([]);
  expect(opened).toEqual(["d-1"]);
});

test("a press retried in the Chime before Junction has answered is the same press", async () => {
  const { storage, control } = createMockStorage({ read: "hold" });

  const { junction, opened, open, chime, press, goBehind, comeBack } =
    createApplication({ storage });

  junction.start();
  open();

  const id = press();

  goBehind();
  await chime.interactions.retry(id, { uncertain: true });
  comeBack();
  control.read.settle();
  await tick();
  await tick();

  expect(opened).toEqual(["d-1"]);
  expect(chime.interactions.get()).toEqual([]);
  expect(junction.inbox.get()).toEqual([]);
});

test("a press that the SDK reports again after a restart is a duplicate, when the Chime knows it by the SDK's own id", async () => {
  const before = createMockStorage();
  const first = createApplication({ storage: before.storage });

  await first.junction.start();
  first.open();
  first.press({ key: "message-1" });
  await tick();
  first.junction.dispose();

  const after = createMockStorage({ stored: before.control.stored() });
  const second = createApplication({ storage: after.storage });

  await second.junction.start();
  second.open();
  second.press({ key: "message-1" });
  second.press({ key: "message-2" });
  await tick();

  expect(first.opened).toEqual(["d-1"]);
  expect(second.opened).toEqual(["d-1"]);
  expect(second.chime.interactions.get()).toEqual([]);
});

test("a second press of one notification is a press of its own", async () => {
  const { junction, opened, open, press } = createApplication();

  junction.start();
  open();
  press();
  press();
  await tick();
  await tick();

  expect(opened).toEqual(["d-1", "d-1"]);
});

test("a key of the SDK that is too long for Junction loses no press", async () => {
  const { junction, opened, open, press } = createApplication();

  junction.start();
  open();
  press({ key: "k".repeat(161) });
  await tick();

  expect(opened).toEqual(["d-1"]);
});

test("a Junction disposed before it could take a press leaves it to the next one", async () => {
  const { storage } = createMockStorage({ read: "hold" });
  const fake = createFakeChime();
  const first = createApplication({ fake, storage });

  first.junction.start();

  const id = fake.press();

  fake.press({ documentId: "waiting" });
  await tick();
  first.junction.dispose();
  await tick();

  expect(fake.chime.interactions.get()).toMatchObject([
    { id, state: "uncertain" },
    { state: "pending" },
  ]);

  const second = createApplication({ fake });

  second.junction.start();
  second.open();
  await fake.chime.interactions.retry(id, { uncertain: true });
  await tick();
  await tick();

  expect(second.opened.sort()).toEqual(["d-1", "waiting"]);
  expect(fake.chime.interactions.get()).toEqual([]);
});

test("a press whose write fails after the Junction was disposed stays in the Chime, and the next Junction gets it", async () => {
  const { storage, control } = createMockStorage();
  const fake = createFakeChime();
  const first = createApplication({ fake, storage });

  await first.junction.start();
  control.hold();

  const id = fake.press();

  await tick();
  first.junction.dispose();
  control.writes.at(-1)?.fail({ committed: false });
  control.release();
  await tick();

  expect(fake.chime.interactions.get()).toEqual([{ id, state: "uncertain" }]);

  const second = createApplication({ fake, storage });

  second.open();
  await second.junction.start();
  await fake.chime.interactions.retry(id, { uncertain: true });
  await tick();

  expect(second.opened).toEqual(["d-1"]);
  expect(fake.chime.interactions.get()).toEqual([]);
});

test("a press whose write lands after the Junction was disposed is handled once, also when it is retried in the Chime", async () => {
  const { storage, control } = createMockStorage();
  const fake = createFakeChime();
  const first = createApplication({ fake, storage });

  await first.junction.start();
  control.hold();

  const id = fake.press();

  await tick();
  first.junction.dispose();
  control.release();
  await tick();

  const second = createApplication({ fake, storage });

  second.open();
  await second.junction.start();
  await tick();
  await fake.chime.interactions.retry(id, { uncertain: true });
  await tick();

  expect(second.opened).toEqual(["d-1"]);
  expect(fake.chime.interactions.get()).toEqual([]);
});

test("a press that a disposed Junction had only in memory stays in the Chime", async () => {
  const { junction, chime, press } = createApplication();

  await junction.start();

  const id = press();

  junction.dispose();
  await tick();

  expect(chime.interactions.get()).toEqual([{ id, state: "uncertain" }]);
});

test("the app goes to the background while a write fails: Junction keeps the press, and the Chime keeps nothing of it", async () => {
  const { storage, control } = createMockStorage();

  const { junction, opened, open, chime, press, goBehind, comeBack } =
    createApplication({ storage });

  await junction.start();
  control.hold();
  press();
  await tick();
  goBehind();
  control.writes.at(-1)?.fail({ committed: false });
  control.release();
  await tick();
  comeBack();

  expect(chime.interactions.get()).toEqual([]);

  open();
  await junction.storage.flush();
  await tick();

  expect(opened).toEqual(["d-1"]);
});

test("a Chime that has another consumer fails the source and says so, and that consumer keeps the presses", async () => {
  const fake = createFakeChime();
  const consumer = vi.fn();

  fake.chime.interactions.consume(consumer, { ready: true });

  const { junction, press } = createApplication({ fake });

  await junction.start();

  expect(junction.source("presses").status.get()).toMatchObject({
    state: "failed",
    error: { code: "SOURCE_FAILED" },
  });

  press();

  expect(consumer).toHaveBeenCalledOnce();
});

test("a Junction takes the presses of one owner, a Chime or expo-notifications", () => {
  const { chime } = createFakeChime();

  expect(
    () =>
      new Junction({
        intents: {},
        sources: {
          chime: notifications({ chime }),
          expo: createMockSource({ resource: "notifications" }).source,
        },
      }),
  ).toThrow(expect.objectContaining({ code: "INVALID_CONFIGURATION" }));
});
