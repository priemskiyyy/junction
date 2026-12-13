---
name: test-intents
description: "Use when writing vitest tests for code that consumes Junction (@priemskiyyy/junction) intents: a test Junction over createMockSource and createMockStorage from @priemskiyyy/junction/mock, emitting links and notification presses with control.emit, launch reads held with initial: 'hold', waiting for delivery through the inbox instead of sleeping, held and failing writes and a restart over control.stored(), deadlines and retries through the now option, fake timers, and disposing every Junction. Not for conformance suites of a source or storage of your own (write-source, persist-intents)."
metadata:
  purpose: "Teach how to test intent handling through a real Junction with mock sources and storage, asserting outcomes through the inbox and admissions rather than internals or sleeps, with time and restarts under the test's control."
  type: core
  library: "@priemskiyyy/junction"
  library_version: "0.1.0"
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

In an app, build the test Junction from the same `intents` and `routes` the app declares (export them from the module that creates the app's Junction), and pass mock sources under the same source keys.

## Core Patterns

### Emit what the provider would

`createMockSource<TInput>(options)` answers `{ source, control }`:

| Option      | Meaning                                                                                                     |
| ----------- | ----------------------------------------------------------------------------------------------------------- |
| `name`      | The adapter name, `mock` by default                                                                         |
| `native`    | What `junction.source(key).native` returns                                                                  |
| `resource`  | The native feed it claims, none by default                                                                  |
| `initial`   | The launch read: an observation, `null` for an empty launch, `"hold"` to settle it later; left out for none |
| `onAttach`  | Runs inside `attach` with the sink: push to model a synchronous emission, throw to model a failed attach    |
| `onDispose` | Runs inside `dispose`: throw or reject to model a failed cleanup                                            |

`control.emit(observation)` pushes `{ input, deferred?, interaction? }` as the provider would and answers the admission. `control.fail(error)` reports a provider error. `control.initial.settle(observation)` and `control.initial.fail(error)` settle a held launch read. `control.attachments` and `control.listeners()` show what was attached and disposed. A mock source never deduplicates what it emits: two emits of one URL are two intents unless the observation carries an `interaction` key.

Type `TInput` as the real source's input: `{ url: string }` for Linking, `NotificationPressInput` from `@priemskiyyy/junction-expo-notifications` for notification presses, so routes compile exactly as in the app.

### Wait for outcomes, not for time

Registering, admitting and settling each schedule work on later turns. Assert with `vi.waitFor` on the inbox or on the app's effect, or resolve a promise from the handler. `await junction.start()` before emitting so the launch reads have settled. A fixed `setTimeout` sleep is either too short under load or slower than needed.

### Test the launch read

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

With no consumer registered, the intent stays in the inbox as `pending`, waiting for `no-consumer`, which is what a link that launched the app before any screen mounted looks like.

### Control writes and restarts

`createMockStorage(options?)` answers `{ storage, control }`. `stored` sets what its read answers (any value, a corrupt one included) and `read: "hold"` holds the read until `control.read.settle()` or `control.read.fail(error)`.

- `control.hold()` keeps each later write pending until the test calls `commit()` or `fail({ committed })` on it in `control.writes`; `control.release()` commits them all.
- `control.failNext({ committed })` fails the next write, after committing its snapshot or before.
- `control.stored()` is what a restarted app would read. Restart with `createMockStorage({ stored: control.stored() })` and a new Junction over it.
- `control.disposals()` counts `dispose` calls.

A restart over a stored lease brings the intent back `interrupted` with `PROCESS_RESTARTED`; assert that your app offers a retry rather than replaying.

### Drive time through `now`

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

Every clock read goes through `now`. Advance it and call `refresh()`; the turn it schedules ends what passed its deadline. With fake timers, fake `Date` as well: Junction arms real timers against its clock, and a frozen `Date` makes a retry that is due never look due.

## Common Mistakes

### HIGH: Testing against the app's started singleton

Importing the app's module-scope Junction into tests shares one inbox, one ledger and one set of consumers across tests, and starts real SDK listeners. Build a fresh Junction per test from the app's `intents` and `routes` over mock sources, and dispose it after. Source: docs/testing.md#a-mock-source.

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

`emit` resolves with the admission, not the handling. A handler that awaits anything, even an already resolved promise, has not committed when `emit` resolves; a test that passes only because today's handler is synchronous breaks when it gains an `await`. Source: src/mock/types/MockSource.ts.

### HIGH: Emitting before `start()`

A mock source pushes through the sink of its latest attachment, which exists only after `start()`. Emitting first throws `The mock source was never attached.`, and a mock source shared across tests pushes into the earlier test's disposed Junction instead. `await junction.start()` first. Source: src/mock/createMockSource.ts.

### MEDIUM: Expecting the mock to deduplicate

Two emits of the same URL are two accepted intents. Deduplication comes from `interaction` keys the real source passes, so emit with the same `interaction` the real provider sends when testing duplicates. Source: src/mock/types/MockSource.ts.

### MEDIUM: Faking timers without `Date`

`vi.useFakeTimers({ toFake: ["setTimeout"] })` while `now` stays `Date.now` leaves retries and deadlines on the real clock. Fake `Date` too, or pass `now`. Source: docs/testing.md#time.

## Completion

- Every test builds and disposes its own Junction over mock sources.
- Assertions wait with `vi.waitFor` or `expect.poll` on the inbox or the app's effect, never with fixed sleeps.
- Launch reads, duplicates, account waits, failures and restarts each have a test driven through `control`.
