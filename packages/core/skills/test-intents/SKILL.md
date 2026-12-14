---
name: test-intents
description: "Use when writing vitest tests for code that handles intents with @priemskiyyy/junction: simulating a link, a notification press or the link that launched the app with mock sources, waiting for a handler instead of sleeping, testing held or failing storage writes and an app restart, and moving deadlines and retries forward in time. Not for conformance suites of a source or storage of your own (write-source, persist-intents)."
metadata:
  purpose: "Teach how to test intent handling through a real Junction with mock sources and storage, asserting outcomes through the inbox and admissions rather than internals or sleeps, with time and restarts under the test's control."
  type: core
  library: "@priemskiyyy/junction"
  library_version: "0.1.1"
sources:
  - src/mock/createMockSource.ts
  - src/mock/createMockStorage.ts
  - src/mock/types/MockSource.ts
  - src/mock/types/MockSourceOptions.ts
  - src/mock/types/MockStorage.ts
  - src/mock/types/MockWrite.ts
  - priemskiyyy/junction:docs/testing.md
requires:
  - consume-intents
---

# Testing intent handling

Read consume-intents first.

## Rules

- Build a fresh Junction per test from the app's intents and routes over mock sources, and dispose it (see HIGH: Testing against the app's started singleton).
- Call `await junction.start()` before the first emit (see HIGH: Emitting before `start()`).
- Wait for the outcome with `vi.waitFor` or `expect.poll`, never with a sleep or an assertion right after `emit` (see Wait for outcomes, not for time).
- Type a mock source's input as the real source's input (see Emit what the provider would).
- Test what survives a restart by building a new Junction over `control.stored()` (see Control writes and restarts).
- Move time through the `now` option, and fake `Date` whenever you fake timers (see Drive time through `now`).

Test intent handling through a real Junction: the app's own intents and routes over mock sources, which emit what the test says, and a mock storage that settles writes as the test says. Assert what the app does and what the inbox and admissions say, never Junction's internals.

## Setup

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { createMockSource } from "@priemskiyyy/junction/mock";
import { afterEach, expect, test, vi } from "vitest";
import { z } from "zod";

const createTestJunction = () => {
  const links = createMockSource<{ url: string }>({ resource: "linking" });
  const junction = new Junction({
    intents: {
      openDocument: intent(z.object({ documentId: z.string().min(1) })),
    },
    sources: { links: links.source },
    routes: ({ from }) => ({
      document: from.links.url({
        url: "myapp://documents/:documentId",
        intent: "openDocument",
        payload: ({ params }) => ({ documentId: params.documentId }),
      }),
    }),
  });

  return { junction, links };
};

const junctions: { dispose: () => void }[] = [];

afterEach(() => {
  junctions.splice(0).forEach((junction) => junction.dispose());
});

test("a document link opens the document", async () => {
  const { junction, links } = createTestJunction();
  const opened: string[] = [];

  junctions.push(junction);
  junction.subscribe("openDocument", ({ documentId }, { commit }) =>
    commit(() => {
      opened.push(documentId);
    }),
  );

  await junction.start();

  const admission = await links.control.emit({
    input: { url: "myapp://documents/42" },
  });

  expect(admission.status).toBe("accepted");
  await vi.waitFor(() => expect(junction.inbox.get()).toEqual([]));
  expect(opened).toEqual(["42"]);
});
```

In an app, build the test Junction from the same `intents` and `routes` the app declares. Export them from the module that creates the app's Junction, and pass mock sources under the same source keys.

## Core Patterns

### Emit what the provider would

Use this when a test needs a link, a notification press or any other provider input to arrive.

```ts
import {
  intent,
  Junction,
  type SourceObservation,
} from "@priemskiyyy/junction";
import type { NotificationPressInput } from "@priemskiyyy/junction-expo-notifications";
import { createMockSource } from "@priemskiyyy/junction/mock";
import { expect, test } from "vitest";
import { z } from "zod";

test("a press repeated with its interaction key is a duplicate", async () => {
  const presses = createMockSource<NotificationPressInput>();
  const junction = new Junction({
    intents: { openThread: intent(z.object({ threadId: z.string().min(1) })) },
    sources: { presses: presses.source },
    routes: ({ from }) => ({
      open: from.presses.event({
        intent: "openThread",
        payload: ({ data }) => ({ threadId: data.threadId }),
      }),
    }),
  });
  const press = {
    input: {
      notification: { id: "n-1", category: null },
      action: { id: "expo.modules.notifications.actions.DEFAULT", text: null },
      data: { threadId: "t-1" },
    },
    interaction: { key: "n-1", scope: "runtime" },
  } satisfies SourceObservation<NotificationPressInput>;

  await junction.start();

  expect((await presses.control.emit(press)).status).toBe("accepted");
  expect((await presses.control.emit(press)).status).toBe("duplicate");
  junction.dispose();
});
```

- `createMockSource<TInput>(options)` answers `{ source, control }`. `control.emit(observation)` pushes `{ input, deferred?, interaction? }` as the provider would and answers the admission.
- A mock source never deduplicates what it emits. Two emits of one input are two intents unless the observation carries an interaction key.
- Type `TInput` as the real source's input, so routes compile exactly as in the app: `{ url: string }` for Linking, or `NotificationPressInput` from `@priemskiyyy/junction-expo-notifications` for notification presses.

| Option      | What it sets                                                                                                         |
| ----------- | -------------------------------------------------------------------------------------------------------------------- |
| `name`      | The adapter name, `mock` by default                                                                                  |
| `native`    | What `junction.source(key).native` returns                                                                           |
| `resource`  | The native feed it claims, none by default                                                                           |
| `initial`   | The launch read: an observation, `null` for an empty launch, or `"hold"` to settle it later. Left out, there is none |
| `onAttach`  | Runs inside `attach` with the sink: push to model a synchronous emission, throw to model a failed attach             |
| `onDispose` | Runs inside `dispose`: throw or reject to model a failed cleanup                                                     |

| Control                       | What it does                                                       |
| ----------------------------- | ------------------------------------------------------------------ |
| `emit(observation)`           | Pushes the observation and answers the admission                   |
| `fail(error)`                 | Reports a provider error                                           |
| `initial.settle(observation)` | Settles a held launch read                                         |
| `initial.fail(error)`         | Fails a held launch read                                           |
| `attachments`                 | Every attachment, with its sink and how many times it was disposed |
| `listeners()`                 | How many attachments are not disposed yet                          |

### Wait for outcomes, not for time

Use this when asserting what a handler did after an emit, a dispatch or a start.

```ts
import { expect, test } from "vitest";
import { links, testJunction } from "src/testJunction";

test("the handler receives the document id", async () => {
  const handled = new Promise<string>((resolve) => {
    testJunction.subscribe("openDocument", ({ documentId }, { commit }) =>
      commit(() => resolve(documentId)),
    );
  });

  await testJunction.start();
  await links.control.emit({ input: { url: "myapp://documents/42" } });

  expect(await handled).toBe("42");
  testJunction.dispose();
});
```

- Registering, admitting and settling each schedule work on later turns.
- Assert with `vi.waitFor` or `expect.poll` on the inbox or on the app's effect, or resolve a promise from the handler as above.
- Call `await junction.start()` before emitting, so the launch reads have settled.
- A fixed `setTimeout` sleep is either too short under load or slower than needed.

### Test the launch read

Use this when the app must handle the link or press that launched it.

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { createMockSource } from "@priemskiyyy/junction/mock";
import { expect, test } from "vitest";
import { z } from "zod";

test("the launch link is admitted as initial", async () => {
  const links = createMockSource<{ url: string }>({ initial: "hold" });
  const junction = new Junction({
    intents: { openDocument: intent(z.object({ documentId: z.string() })) },
    sources: { links: links.source },
    routes: ({ from }) => ({
      document: from.links.url({
        url: "myapp://documents/:documentId",
        intent: "openDocument",
        payload: ({ params }) => ({ documentId: params.documentId }),
      }),
    }),
  });

  const started = junction.start();

  links.control.initial.settle({ input: { url: "myapp://documents/7" } });

  const report = await started;

  expect(report.sources).toEqual([{ name: "links", initial: "received" }]);
  expect(junction.inbox.get()).toMatchObject([
    { name: "openDocument", payload: { documentId: "7" } },
  ]);
  junction.dispose();
});
```

- With no consumer registered, the intent stays in the inbox as `pending`, waiting as `no-consumer`. That is what a link that launched the app before any screen mounted looks like.

### Control writes and restarts

Use this when testing what the app does while storage writes hold or fail, or what survives a restart.

```ts
import { intent, Junction, type InboxStorage } from "@priemskiyyy/junction";
import { createMockStorage } from "@priemskiyyy/junction/mock";
import { expect, test } from "vitest";
import { z } from "zod";

const OpenMention = z.object({ mentionId: z.string().min(1) });

const createMentions = (storage: InboxStorage) =>
  new Junction({
    intents: {
      openMention: intent(OpenMention, { persist: { schema: OpenMention } }),
    },
    storage,
  });

test("a waiting mention survives a restart", async () => {
  const first = createMockStorage();
  const before = createMentions(first.storage);

  await before.start();
  await before.dispatch("openMention", { mentionId: "m-1" });
  before.dispose();

  const after = createMentions(
    createMockStorage({ stored: first.control.stored() }).storage,
  );

  await after.start();

  expect(after.inbox.get().map(({ id }) => id)).toEqual(
    before.inbox.get().map(({ id }) => id),
  );
  after.dispose();
});
```

- `createMockStorage(options?)` answers `{ storage, control }`.
- Restart with `createMockStorage({ stored: control.stored() })` and a new Junction over it, as above.
- A restart over a stored lease brings the intent back `interrupted` with `PROCESS_RESTARTED`. Assert that your app offers a retry rather than replaying.

| Option or control                 | What it does                                                                                                      |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `stored` option                   | Sets what its read answers: any value, a corrupt one included                                                     |
| `read: "hold"` option             | Holds the read until `control.read.settle()` or `control.read.fail(error)`                                        |
| `control.hold()`                  | Keeps each later write pending until the test calls `commit()` or `fail({ committed })` on it in `control.writes` |
| `control.release()`               | Commits every held write                                                                                          |
| `control.failNext({ committed })` | Fails the next write, after committing its snapshot or before                                                     |
| `control.stored()`                | What a restarted app would read                                                                                   |
| `control.disposals()`             | How many times `dispose` was called                                                                               |

### Drive time through `now`

Use this when testing deadlines, expiry or retry delays.

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { expect, test } from "vitest";
import { z } from "zod";

test("an announcement nobody takes expires", async () => {
  let clock = 0;
  const junction = new Junction({
    intents: { showAnnouncement: intent(z.object({ id: z.string() })) },
    now: () => clock,
  });

  await junction.start();
  await junction.dispatch("showAnnouncement", { id: "a-1" });
  expect(junction.inbox.get()).toHaveLength(1);

  clock += 11 * 60_000;
  junction.refresh();

  await expect.poll(() => junction.inbox.get()).toEqual([]);
  junction.dispose();
});
```

- Every clock read goes through `now`. Advance it and call `refresh()`: the turn it schedules ends what passed its deadline.
- With fake timers, fake `Date` as well. Junction arms real timers against its clock, and a frozen `Date` makes a retry that is due never look due.

## Common Mistakes

### HIGH: Testing against the app's started singleton

Wrong:

```ts
import { expect, test } from "vitest";
import { junction } from "src/junction";

test("a shared document is accepted", async () => {
  await junction.start();

  const admission = await junction.dispatch("openDocument", {
    workspaceId: "w-1",
    documentId: "42",
  });

  expect(admission.status).toBe("accepted");
});
```

Correct:

```ts
import { Junction } from "@priemskiyyy/junction";
import { createMockSource } from "@priemskiyyy/junction/mock";
import { expect, test } from "vitest";
import { intents, session } from "src/junction";

test("a shared document is accepted", async () => {
  const links = createMockSource<{ url: string }>({ resource: "linking" });
  const junction = new Junction({
    intents,
    identity: session,
    sources: { links: links.source },
  });

  await junction.start();

  const admission = await junction.dispatch("openDocument", {
    workspaceId: "w-1",
    documentId: "42",
  });

  expect(admission.status).toBe("accepted");
  junction.dispose();
});
```

The app's module-scope Junction shares one inbox, one ledger and one set of consumers across tests, and starts real SDK listeners. Build a fresh Junction per test from the app's `intents` and `routes`, with mock sources under the same keys, and dispose it after. Source: docs/testing.md#a-mock-source.

### HIGH: Asserting right after emit

Wrong:

```ts
import { expect } from "vitest";
import { api } from "src/api";
import { links, testJunction } from "src/testJunction";

const opened: string[] = [];

testJunction.subscribe(
  "openDocument",
  async ({ documentId }, { signal, commit }) => {
    await api.fetchDocument({ documentId, signal });

    return commit(() => {
      opened.push(documentId);
    });
  },
);

await testJunction.start();
await links.control.emit({ input: { url: "myapp://documents/42" } });
expect(opened).toEqual(["42"]);
```

Correct:

```ts
import { expect, vi } from "vitest";
import { api } from "src/api";
import { links, testJunction } from "src/testJunction";

const opened: string[] = [];

testJunction.subscribe(
  "openDocument",
  async ({ documentId }, { signal, commit }) => {
    await api.fetchDocument({ documentId, signal });

    return commit(() => {
      opened.push(documentId);
    });
  },
);

await testJunction.start();
await links.control.emit({ input: { url: "myapp://documents/42" } });
await vi.waitFor(() => expect(opened).toEqual(["42"]));
```

`emit` resolves with the admission, not the handling. A handler that awaits anything, even an already resolved promise, has not committed when `emit` resolves, so a test that passes only because today's handler is synchronous breaks when it gains an `await`. Source: src/mock/types/MockSource.ts.

### HIGH: Emitting before `start()`

Wrong:

```ts
import { links, testJunction } from "src/testJunction";

await links.control.emit({ input: { url: "myapp://documents/42" } });
await testJunction.start();
```

Correct:

```ts
import { links, testJunction } from "src/testJunction";

await testJunction.start();
await links.control.emit({ input: { url: "myapp://documents/42" } });
```

A mock source pushes through the sink of its latest attachment, which exists only after `start()`. Emitting first throws `The mock source was never attached.`, and a mock source shared across tests pushes into the earlier test's disposed Junction instead. Source: src/mock/createMockSource.ts.

### MEDIUM: Expecting the mock to deduplicate

Two emits of the same URL are two accepted intents. Deduplication comes from the interaction keys the real source passes, so emit with the same `interaction` the real provider sends when testing duplicates. Source: src/mock/types/MockSource.ts.

### MEDIUM: Faking timers without `Date`

`vi.useFakeTimers({ toFake: ["setTimeout"] })` while `now` stays `Date.now` leaves retries and deadlines on the real clock. Fake `Date` too, or pass `now`. Source: docs/testing.md#time.

## Completion

- A grep of the test files finds no import of the app's own Junction module, and every test disposes the Junction it built. If one imports it, build a fresh Junction from the app's `intents` and `routes` over mock sources instead.
- A grep of the test files finds no `setTimeout` sleep or assertion straight after `emit`. If one waits on time, wait with `vi.waitFor` or `expect.poll` on the inbox or the app's effect.
- Launch reads, duplicates, account waits, failures and restarts each have a test driven through `control`, and vitest passes. If one is missing, add it with the matching pattern above.
