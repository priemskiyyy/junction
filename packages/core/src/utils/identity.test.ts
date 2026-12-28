import { createMockStorage } from "src/mock/createMockStorage";
import type { InboxEntry } from "src/types/InboxEntry";
import type { IntentExecution } from "src/types/IntentExecution";
import type { JunctionIdentity } from "src/types/JunctionIdentity";
import type { ObservableValue } from "src/types/ObservableValue";
import { createDeferred } from "src/utils/common/createDeferred";
import { intent } from "src/utils/intent";
import { Junction } from "src/utils/Junction";
import {
  DOCUMENT_URL,
  authenticated,
  createIdentity,
  createJunction,
  intents,
  tick,
} from "src/utils/junction.fixture";
import { JunctionError } from "src/utils/JunctionError";
import { afterEach, expect, test, vi } from "vitest";
import { z } from "zod";

afterEach(() => {
  vi.useRealTimers();
});

const getWaiting = (junction: {
  inbox: ObservableValue<InboxEntry<string, unknown>[]>;
}) =>
  junction.inbox.get().flatMap((entry) => {
    if (entry.state !== "pending") {
      return [];
    }

    return [entry.waiting.reason];
  });

test("an account-bound intent waits while the identity restores or nobody is signed in, and a public one runs", async () => {
  const { junction, identity } = createJunction({
    identity: { status: "restoring" },
  });

  const openDocument = vi.fn();
  const showAnnouncement = vi.fn();

  junction.start();
  junction.subscribe("openDocument", openDocument);
  junction.subscribe("showAnnouncement", showAnnouncement);
  await junction.dispatch("openDocument", {
    workspaceId: "w",
    documentId: "d",
  });
  await junction.dispatch("showAnnouncement", { announcementId: "a-1" });
  await tick();

  expect(getWaiting(junction)).toEqual(["identity-restoring"]);
  expect(showAnnouncement.mock.calls).toHaveLength(1);

  identity.set({ status: "anonymous" });
  await tick();

  expect(getWaiting(junction)).toEqual(["authentication"]);
  expect(openDocument).not.toHaveBeenCalled();

  identity.set(authenticated("account-3"));
  await tick();

  expect(openDocument.mock.calls).toEqual([
    [
      { workspaceId: "w", documentId: "d" },
      expect.objectContaining({ account: { id: "account-3" } }),
    ],
  ]);
});

test("a link for account B while A is signed in waits: Junction never switches accounts", async () => {
  const { junction, links, identity } = createJunction();
  const handler = vi.fn();

  junction.start();
  junction.subscribe("openDocument", handler);
  await links.emit({ input: { url: `${DOCUMENT_URL}?account=account-4` } });
  await tick();

  expect(getWaiting(junction)).toEqual(["account-mismatch"]);
  expect(junction.inbox.get()).toMatchObject([
    { binding: { kind: "bound", account: { id: "account-4" } } },
  ]);
  expect(handler).not.toHaveBeenCalled();

  identity.set(authenticated("account-4"));
  await tick();

  expect(handler.mock.calls).toHaveLength(1);
});

test("an account id outside 1 to 160 characters refuses the intent, so a link with an empty one never binds to nobody", async () => {
  const { junction, links } = createJunction();

  junction.start();

  await expect(
    links.emit({ input: { url: `${DOCUMENT_URL}?account=` } }),
  ).resolves.toEqual({
    status: "rejected",
    reason: "invalid-payload",
    retryable: false,
    issues: [
      {
        path: "",
        message: "An account id is a string of 1 to 160 characters.",
      },
    ],
  });
  await expect(
    junction.dispatch("openDocument", {
      workspaceId: "w",
      documentId: "d",
      accountId: "a".repeat(161),
    }),
  ).resolves.toMatchObject({ status: "rejected", reason: "invalid-payload" });
  expect(junction.inbox.get()).toEqual([]);
});

test("an account selector that answers something other than a string refuses the intent, and one that answers null never throws", async () => {
  const junction = new Junction({
    intents: {
      openAccount: intent(z.object({ accountId: z.number().nullable() }), {
        // @ts-expect-error A JavaScript selector can answer anything.
        account: ({ accountId }) => accountId,
      }),
    },
    identity: createIdentity(authenticated("a")).identity,
  });

  junction.start();

  await expect(
    junction.dispatch("openAccount", { accountId: 4711 }),
  ).resolves.toEqual({
    status: "rejected",
    reason: "invalid-payload",
    retryable: false,
    issues: [
      {
        path: "",
        message: "An account id is a string of 1 to 160 characters.",
      },
    ],
  });
  await expect(
    junction.dispatch("openAccount", { accountId: null }),
  ).resolves.toMatchObject({ status: "rejected", reason: "invalid-payload" });
});

test("an untargeted intent accepted while signed out binds once, at its first attempt, and a retry keeps that account", async () => {
  vi.useFakeTimers();

  const { junction, identity } = createJunction({
    identity: { status: "anonymous" },
  });

  const accounts: string[] = [];

  junction.start();
  junction.subscribe("openDocument", (_payload, { account, retry }) => {
    accounts.push(account.id);

    return retry({ after: 1_000 });
  });
  await junction.dispatch("openDocument", {
    workspaceId: "w",
    documentId: "d",
  });
  await vi.advanceTimersByTimeAsync(0);

  expect(junction.inbox.get()).toMatchObject([
    { binding: { kind: "unbound" } },
  ]);

  identity.set(authenticated("account-3"));
  await vi.advanceTimersByTimeAsync(0);

  identity.set(authenticated("account-4"));
  await vi.advanceTimersByTimeAsync(1_000);

  expect(accounts).toEqual(["account-3"]);
  expect(junction.inbox.get()).toMatchObject([
    {
      binding: { kind: "bound", account: { id: "account-3" } },
      state: "pending",
      waiting: { reason: "account-mismatch" },
    },
  ]);
});

test("an untargeted intent accepted while signed in binds to that account at once", async () => {
  const { junction } = createJunction();

  junction.start();
  await junction.dispatch("openDocument", {
    workspaceId: "w",
    documentId: "d",
  });
  await tick();

  expect(junction.inbox.get()).toMatchObject([
    { binding: { kind: "bound", account: { id: "account-3" } } },
  ]);
});

test("A then B then A invalidates the attempt that started under the first A, although the account is the same again", async () => {
  const { junction, identity } = createJunction();
  const response = createDeferred();
  const navigate = vi.fn();

  junction.start();
  junction.subscribe("openDocument", async (_payload, { commit }) => {
    await response.promise;

    return commit(navigate);
  });
  await junction.dispatch("openDocument", {
    workspaceId: "w",
    documentId: "d",
  });
  await tick();

  identity.set(authenticated("account-4"));
  identity.set(authenticated("account-3"));
  response.resolve();
  await tick();

  expect(navigate).not.toHaveBeenCalled();
  expect(junction.inbox.get()).toMatchObject([
    { state: "interrupted", error: { code: "IDENTITY_CHANGED" } },
  ]);
});

test("an intent dispatched by a listener that hears of the account before Junction belongs to the account that came", async () => {
  const { junction, identity } = createJunction();

  // An application listens to its own store before the Junction starts.
  identity.identity.subscribe(() => {
    junction.dispatch("openDocument", { workspaceId: "w", documentId: "d" });
  });
  junction.start();
  identity.set(authenticated("account-4"));
  await tick();

  expect(junction.inbox.get()).toMatchObject([
    { binding: { kind: "bound", account: { id: "account-4" } } },
  ]);
});

test("the guard fails in a listener that hears of the account before Junction", async () => {
  const { junction, identity } = createJunction();
  const held = createDeferred();
  const navigate = vi.fn();
  const executions: IntentExecution<string, boolean>[] = [];
  const codes: string[] = [];

  identity.identity.subscribe(() => {
    try {
      executions[0]?.commit(navigate);
    } catch (error) {
      if (!(error instanceof JunctionError)) {
        throw error;
      }

      codes.push(error.code);
    }
  });
  junction.start();
  junction.subscribe("openDocument", (_payload, execution) => {
    executions.push(execution);

    return held.promise;
  });
  await junction.dispatch("openDocument", {
    workspaceId: "w",
    documentId: "d",
  });
  await tick();
  identity.set(authenticated("account-4"));

  expect(navigate).not.toHaveBeenCalled();
  expect(codes).toEqual(["STALE_EXECUTION"]);
  held.resolve();
});

test("the guard fails the moment the identity store changes, before anything renders again", async () => {
  const { junction, identity } = createJunction();
  const held = createDeferred();
  const executions: IntentExecution<string, boolean>[] = [];

  junction.start();
  junction.subscribe("openDocument", (_payload, execution) => {
    executions.push(execution);

    return held.promise;
  });
  await junction.dispatch("openDocument", {
    workspaceId: "w",
    documentId: "d",
  });
  await tick();

  expect(() => executions[0]?.assertCurrent()).not.toThrow();

  identity.set({ status: "anonymous" });

  expect(executions[0]?.signal.aborted).toBe(true);
  expect(() => executions[0]?.assertCurrent()).toThrow(
    new JunctionError({
      code: "STALE_EXECUTION",
      message:
        "The attempt is no longer current. The identity changed while the attempt ran.",
    }),
  );
  held.resolve();
});

test("the execution's account is the one the attempt started under, whatever happens next", async () => {
  const { junction, identity } = createJunction();
  const held = createDeferred();
  const executions: IntentExecution<string, boolean>[] = [];

  junction.start();
  junction.subscribe("openDocument", (_payload, execution) => {
    executions.push(execution);

    return held.promise;
  });
  await junction.dispatch("openDocument", {
    workspaceId: "w",
    documentId: "d",
  });
  await tick();

  identity.set(authenticated("account-4"));

  expect(executions[0]?.account).toEqual({ id: "account-3" });
  held.resolve();
});

test("an identity store that throws reads as restoring, so account-bound intents wait", async () => {
  const junction = new Junction({
    intents,
    identity: {
      get: () => {
        throw new Error("the store broke");
      },
      subscribe: () => () => {},
    },
  });

  junction.start();
  junction.subscribe("openDocument", vi.fn());
  await junction.dispatch("openDocument", {
    workspaceId: "w",
    documentId: "d",
  });
  await tick();

  expect(getWaiting(junction)).toEqual(["identity-restoring"]);
});

test("an identity whose account id is not a string reads as restoring, so no binding is stored that a restore could not read", async () => {
  const junction = new Junction({
    intents,
    identity: {
      get: () => ({
        status: "authenticated",
        // @ts-expect-error A JavaScript identity store can hold a numeric id.
        account: { id: 4711 },
      }),
      subscribe: () => () => {},
    },
  });

  junction.start();
  junction.subscribe("openDocument", vi.fn());
  await junction.dispatch("openDocument", {
    workspaceId: "w",
    documentId: "d",
  });
  await tick();

  expect(junction.inbox.get()).toMatchObject([
    { binding: { kind: "unbound" }, waiting: { reason: "identity-restoring" } },
  ]);
});

test("an untargeted intent whose first lease was undone before its handler ran binds again at its next attempt", async () => {
  const OpenDocument = z.object({ documentId: z.string() }).strict();
  const storage = createMockStorage();
  const store = createIdentity({ status: "anonymous" });
  const handled: string[] = [];

  const junction = new Junction({
    intents: {
      openDocument: intent(OpenDocument, {
        account: true,
        persist: { schema: OpenDocument },
      }),
    },
    identity: store.identity,
    storage: storage.storage,
  });

  await junction.start();
  junction.subscribe("openDocument", (_payload, { account }) => {
    handled.push(account.id);
  });
  await junction.dispatch("openDocument", { documentId: "d" });
  storage.control.hold();
  store.set(authenticated("ada"));
  await tick();
  store.set({ status: "anonymous" });
  store.set(authenticated("grace"));
  storage.control.release();
  await tick();
  await tick();

  expect(handled).toEqual(["grace"]);
});

test("an identity store whose unsubscribe throws is contained when the Junction is disposed", async () => {
  const junction = new Junction({
    intents,
    identity: {
      get: () => ({ status: "anonymous" }),
      subscribe: () => () => {
        throw new Error("unsubscribe threw");
      },
    },
  });

  await junction.start();

  expect(() => junction.dispose()).not.toThrow();
  await tick();
});

test("a listener that hears of the change before anybody else finds the guard failing already, so nothing is committed for the account that left", async () => {
  const { junction, identity } = createJunction();
  const effect = vi.fn();
  const errors: unknown[] = [];
  const running: { commit: () => void }[] = [];

  junction.subscribe(
    "openDocument",
    (_payload, { commit }) =>
      new Promise(() => {
        running.push({ commit: () => commit(effect) });
      }),
  );
  junction.start();
  await junction.dispatch("openDocument", {
    workspaceId: "w",
    documentId: "d",
  });
  await tick();
  junction.diagnostics.events.subscribe(({ type }) => {
    if (type !== "identity changed") {
      return;
    }

    try {
      running[0]?.commit();
    } catch (error) {
      errors.push(error);
    }
  });
  identity.set(authenticated("account-4"));

  expect(effect.mock.calls).toEqual([]);
  expect(errors).toMatchObject([{ code: "STALE_EXECUTION" }]);
  junction.dispose();
});

test("a store that signs somebody in by changing its one object lets the intent run that waited for them", async () => {
  // One object for every state, as a mutable store has it, which no type of a union allows to write.
  const session: JunctionIdentity = JSON.parse(
    '{"status":"anonymous","account":{"id":"account-3"}}',
  );

  const listeners: (() => void)[] = [];

  const junction = new Junction({
    intents,
    identity: {
      get: () => session,
      subscribe: (listener) => {
        listeners.push(listener);

        return () => {};
      },
    },
  });

  const accounts: string[] = [];

  junction.subscribe("openDocument", (_payload, { account }) => {
    accounts.push(account.id);
  });
  junction.start();
  await junction.dispatch("openDocument", {
    workspaceId: "w",
    documentId: "d",
  });
  await tick();
  Object.assign(session, { status: "authenticated" });
  listeners.forEach((listener) => listener());
  await tick();

  expect(accounts).toEqual(["account-3"]);
});

test("a store that changes its identity object in place still invalidates the attempt of the account that left", async () => {
  const session: JunctionIdentity & { status: "authenticated" } = {
    status: "authenticated",
    account: { id: "account-3" },
  };

  const listeners: (() => void)[] = [];

  const junction = new Junction({
    intents,
    identity: {
      get: () => session,
      subscribe: (listener) => {
        listeners.push(listener);

        return () => {};
      },
    },
  });

  const held = createDeferred();
  const effect = vi.fn();

  junction.subscribe("openDocument", async (_payload, { commit }) => {
    await held.promise;

    return commit(effect);
  });
  junction.start();
  await junction.dispatch("openDocument", {
    workspaceId: "w",
    documentId: "d",
  });
  await tick();

  session.account.id = "account-4";
  listeners.forEach((listener) => listener());
  held.resolve();
  await tick();

  expect(effect.mock.calls).toEqual([]);
  expect(junction.inbox.get()).toMatchObject([
    {
      state: "interrupted",
      binding: { kind: "bound", account: { id: "account-3" } },
    },
  ]);
});

test("a status that Junction does not know reads as restoring: account-bound intents wait, and nothing behind them is held up", async () => {
  const junction = new Junction({
    intents,
    identity: {
      // A store in JavaScript can have words of its own.
      get: () => JSON.parse('{"status":"loading"}'),
      subscribe: () => () => {},
    },
  });

  const opened = vi.fn();
  const announced = vi.fn();

  junction.subscribe("openDocument", opened);
  junction.subscribe("showAnnouncement", announced);
  junction.start();
  await junction.dispatch("openDocument", {
    workspaceId: "w",
    documentId: "d",
  });
  await junction.dispatch("openDocument", {
    workspaceId: "w",
    documentId: "d",
    accountId: "account-3",
  });
  await junction.dispatch("showAnnouncement", { announcementId: "a-1" });
  await tick();

  expect(opened.mock.calls).toEqual([]);
  expect(getWaiting(junction)).toEqual([
    "identity-restoring",
    "identity-restoring",
  ]);
  expect(announced.mock.calls).toHaveLength(1);
  expect(junction.diagnostics.get().identity).toEqual({ status: "restoring" });
});

test("a commit that comes too late runs nothing and the timeline tells of no effect", async () => {
  const { junction, identity } = createJunction();
  const held = createDeferred();
  const effect = vi.fn();
  const events: string[] = [];

  junction.subscribe("openDocument", async (_payload, { commit }) => {
    await held.promise;

    return commit(effect);
  });
  junction.start();
  await junction.dispatch("openDocument", {
    workspaceId: "w",
    documentId: "d",
  });
  await tick();
  junction.diagnostics.events.subscribe(({ type }) => events.push(type));
  identity.set({ status: "anonymous" });
  held.resolve();
  await tick();

  expect(effect.mock.calls).toEqual([]);
  expect(events).toEqual([
    "identity changed",
    "attempt invalidated",
    "intent interrupted",
  ]);
});
