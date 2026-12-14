---
name: junction-runtime
description: "Use when creating, starting or driving the one Junction of a React Native or TypeScript app with @priemskiyyy/junction: starting it at bootstrap so no launch link is missed, reading what start() reports, dispatching an intent from app code, watching the inbox, a source or the storage without polling, retrying or cancelling a failed intent, and disposing it. Not for declaring intents and routes (declare-intents), writing a handler (consume-intents) or React hooks (react-intents)."
metadata:
  purpose: "Teach the lifecycle of one Junction: created once at module scope, started at bootstrap before anything can miss a launch link, observed through subscriptions, recovered through results rather than exceptions, and disposed only by its owner."
  type: core
  library: "@priemskiyyy/junction"
  library_version: "0.1.1"
sources:
  - src/utils/Junction.ts
  - src/types/ObservableValue.ts
  - src/types/BootstrapReport.ts
  - src/types/RecoveryResult.ts
  - src/types/JunctionOptions.ts
  - src/utils/common/ValueStore.ts
  - priemskiyyy/junction:docs/mental-model.md
  - priemskiyyy/junction:docs/delivery-and-recovery.md
  - priemskiyyy/junction:docs/react-native.md
requires:
  - declare-intents
---

# The Junction runtime

Read declare-intents first: the runtime takes the intents, sources and routes it describes.

## Rules

- Create one Junction at module scope and call `start()` from the bootstrap module, never from a component (see CRITICAL: Creating or starting the Junction inside a component).
- Render without waiting for `start()`: what arrives waits in the inbox (see Read the bootstrap report only where it matters).
- Read a value with `get()` when you decide, or act on changes with `subscribe()`; never keep a copy or poll (see Observe with `get()` and `subscribe()`).
- Treat a `dispatch()` admission as admission, not handling (see Dispatch an intent from your own code).
- Recover failed and interrupted intents with `retry()` and `cancel()`, and branch on the result's `status` (see Recover failed and interrupted intents with results).
- Dispose only in tests and at app teardown, never on sign-out (see Dispose only when the owner ends).
- When code reacts per variant of a status, an admission or an outcome, cover every variant with early returns and end with `assertNever` (see Setup).

One `Junction` captures every entry point centrally and hands each intent to the consumer that owns it. The application creates it once, starts it at bootstrap and observes it. Components and services consume from it, and nothing but its owner disposes it.

## Setup

```ts
// src/bootstrap.ts
import { junction } from "src/junction";

junction.start();
```

Create the Junction in a module of its own, at module scope. Call `start()` from the module your app starts in, outside React. In React Native that is the bootstrap module, the one `index.js` imports.

- Constructing attaches nothing, reads nothing and schedules nothing.
- `start()` reads the identity store, attaches every source synchronously, runs each source's launch read and restores the stored inbox. It never rejects, and a second call answers the same promise.
- Each launch read is bounded by `timeout.initial`. A deferred link arrives later, through the provider's callback, unless the provider resolves it inside its launch read (Detour); `start()` then waits for it within that bound.
- An entry point that arrives before any screen is mounted waits in the inbox until its owner registers.

| Option              | Default    | Meaning                                                                                  |
| ------------------- | ---------- | ---------------------------------------------------------------------------------------- |
| `intents`           | required   | The declared intents (declare-intents)                                                   |
| `sources`           | none       | What to listen to (declare-intents)                                                      |
| `routes`            | none       | How inputs become intents (declare-intents)                                              |
| `identity`          | anonymous  | Who is signed in. Required once an intent is account-bound (bind-accounts)               |
| `storage`           | memory     | Where persistent intents survive a restart. Required once one persists (persist-intents) |
| `timeout.initial`   | 2 000 ms   | How long `start()` waits for one source's launch read                                    |
| `timeout.execution` | 30 000 ms  | How long one handler attempt may run before it is invalidated                            |
| `timeout.storage`   | 10 000 ms  | How long one storage read or write may take                                              |
| `now`               | `Date.now` | The one clock Junction reads                                                             |

Code that reacts per variant of a status, an admission or an outcome covers every variant and ends with `assertNever`, so a variant added later fails the build:

```ts
// src/assertNever.ts
export const assertNever = (value: never): never => {
  throw new Error(`Unhandled: ${JSON.stringify(value)}`);
};
```

## Core Patterns

### Read the bootstrap report only where it matters

Use this when a script, a test or startup logging needs to know how the launch reads went.

```ts
import { junction } from "src/junction";

const report = await junction.start();

for (const { name, initial } of report.sources) {
  if (initial === "failed" || initial === "timed-out") {
    console.warn(`The launch read of ${name} was ${initial}`);
  }
}
```

`start()` resolves with `{ state, storage, sources }` once the storage is restored and each launch read settled or timed out. Each source reports its `initial`:

| `initial`      | Meaning                                                                     |
| -------------- | --------------------------------------------------------------------------- |
| `received`     | The launch read answered an entry point                                     |
| `empty`        | The launch read answered none                                               |
| `failed`       | The launch read threw or rejected                                           |
| `timed-out`    | The launch read outlived `timeout.initial`                                  |
| `none`         | The source has no launch read, or delivers its launch through its listener  |
| `not-attached` | The source failed to attach, or the Junction was disposed while it attached |

- A launch read that lands after its timeout is still admitted as the launch.
- Rendering never needs to wait for `start()`: what arrives waits in the inbox.

### Observe with `get()` and `subscribe()`

Use this when code outside React must show or act on the inbox, a source's status, the storage's status or the diagnostics. Each is an observable value: `get()` returns the current value and `subscribe(listener)` returns the unsubscribe function.

```ts
import { junction } from "src/junction";

export const watchFailures = (show: (count: number) => void) => {
  const countFailures = () =>
    junction.inbox
      .get()
      .filter(({ state }) => state === "failed" || state === "interrupted")
      .length;

  show(countFailures());

  return junction.inbox.subscribe(() => show(countFailures()));
};
```

- The listener receives no argument and is never called at once, so read `get()` first and again inside it.
- The inbox is a frozen array of every intent that has not ended, in admission order. An unchanged entry keeps its reference.
- Inbox entries are a union by `name`, so checking `entry.name` types `entry.payload`.
- A listener that throws stops no other listener, and its error is rethrown in a microtask so error reporting still sees it.

The observable values:

- `junction.inbox`
- `junction.diagnostics`
- `junction.source(name).status`
- `junction.storage.status`

In React, use react-intents' `useInbox` and `useSourceStatus` instead.

### Dispatch an intent from your own code

Use this when the app itself raises an intent, such as a share sheet that opens a document.

```ts
import { junction } from "src/junction";

export const openShared = async (workspaceId: string, documentId: string) => {
  const admission = await junction.dispatch(
    "openDocument",
    { workspaceId, documentId },
    { interaction: { key: `share-sheet:${documentId}` } },
  );

  if (admission.status === "rejected") {
    console.warn(admission.reason, admission.issues);
  }
};
```

- `dispatch()` skips routing, never validation, account binding or limits.
- It resolves with the admission, not the handling: the intent runs later, for its owner.
- Before `start()` it answers `rejected` with `not-started`.
- The optional `interaction.key`, 1 to 160 characters, makes a repeat of the same occurrence a `duplicate`. Without one, every dispatch is a new intent.

### Recover failed and interrupted intents with results

Use this when a failed or interrupted intent waits in the inbox for the app's decision. It stays there until the app decides, or until its deadline passes.

```ts
import { junction } from "src/junction";

export const retryInterrupted = async () => {
  for (const entry of junction.inbox.get()) {
    if (entry.state !== "interrupted") {
      continue;
    }

    const result = await junction.retry(entry.id, { after: 1_000 });

    if (result.status === "refused") {
      console.warn(entry.id, result.reason);
    }
  }
};
```

- `retry(id, { after })` moves the intent back to waiting, with its id, payload, account and deadline unchanged. Retrying an interrupted intent is your call about an effect that may have happened.
- `cancel(id)` ends a waiting, failed or interrupted intent and answers `applied`. A running one is invalidated and answers `requested`.
- Both wait for a restoring storage, so they find the intents it brings back.

A refusal names its reason:

- `unknown`
- `not-started`
- `disposed`
- `not-recoverable`
- `running`
- `expired`
- `attempts-exhausted`

### Re-evaluate consumers when outside state changes

Use this when a consumer's `match` or `ready` reads state that Junction does not observe; consume-intents explains why.

```ts
import { junction } from "src/junction";
import { workspaceStore } from "src/workspace";

export const stopWatchingWorkspace = workspaceStore.subscribe(junction.refresh);
```

- `junction.refresh()` evaluates every consumer's `match` and `ready` again.
- It also checks the running attempt's owner at once.

### Reach the SDK through `source(name).native`

Use this when you need a provider call the source does not wrap.

```ts
import { junction } from "src/junction";

export const openHelp = () =>
  junction.source("links").native.openURL("https://app.example.com/help");
```

- `native` is the SDK the source was given, typed as your own. Calls on it bypass Junction entirely.
- `source(name).status` reads one of four states: idle before `start()`, attached with how its launch read went, failed, or disposed.
- `attached` means the listener is installed, not that links or dashboards are configured.

### Dispose only when the owner ends

Use this in tests and when the whole app tears down, never on sign-out or when a root component unmounts.

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { expect, test } from "vitest";
import { z } from "zod";

test("a disposed Junction never starts again", async () => {
  const junction = new Junction({
    intents: { showAnnouncement: intent(z.object({ id: z.string() })) },
  });

  junction.dispose();

  expect((await junction.start()).state).toBe("disposed");
  expect(await junction.dispatch("showAnnouncement", { id: "a-1" })).toEqual(
    expect.objectContaining({ status: "rejected", reason: "disposed" }),
  );
});
```

- `dispose()` detaches every source, invalidates the running attempt and silences every late callback, synchronously.
- It never shuts an SDK down, and the inbox keeps its last value.
- A disposed Junction never starts again. `start()` then resolves a `disposed` report. `dispatch()` answers `rejected` with `disposed`.

### Expect results, not exceptions

Use this when deciding what to catch: Junction throws only for misconfiguration and for a handler that misuses its execution. Everything else answers with a result, a state or a diagnostic.

| `JunctionError` code    | Thrown when                                                          |
| ----------------------- | -------------------------------------------------------------------- |
| `INVALID_CONFIGURATION` | The Junction is misconfigured; see the list below                    |
| `STALE_EXECUTION`       | A handler uses its execution after the attempt stopped being current |
| `ALREADY_SETTLED`       | A handler commits a second time                                      |

`INVALID_CONFIGURATION` is thrown for:

- an undeclared intent or source name;
- an option outside its range;
- two sources claiming one native feed;
- a persistent intent without `storage`;
- `update()` on a disposed consumer;
- a hook outside its provider.

## Common Mistakes

### CRITICAL: Creating or starting the Junction inside a component

Wrong:

```tsx
import { useEffect } from "react";
import { junction } from "src/junction";

export const App = () => {
  useEffect(() => {
    junction.start();
  }, []);

  return null;
};
```

Correct:

```ts
// src/bootstrap.ts, imported by index.js before the app registers
import { junction } from "src/junction";

junction.start();
```

An effect runs after the first render, after the bootstrap code that initializes provider SDKs and subscribes to them. A provider that hands its launch link only to a listener that exists before its init (AppsFlyer before `init()`, Adjust before `initSdk()`), or to its first subscriber (Branch), then delivers it to nobody, or to the other subscriber. A `new Junction(...)` in a component body is worse: every render builds another runtime, and each started one listens to the same SDK. Source: docs/react-native.md#create-and-start-it-at-bootstrap.

### HIGH: Copying or polling a value instead of subscribing

Wrong:

```ts
import { junction } from "src/junction";

let waiting = junction.inbox.get().length;

setInterval(() => {
  waiting = junction.inbox.get().length;
}, 1_000);
```

Correct:

```ts
import { badge } from "src/badge";
import { junction } from "src/junction";

const showWaiting = () => badge.setCount(junction.inbox.get().length);

showWaiting();

export const stopShowingWaiting = junction.inbox.subscribe(showWaiting);
```

A copy taken at load is stale after the first admission, and a poll misses changes between ticks and runs forever. Act inside the listener, or read `get()` at the moment you decide: the subscription runs once per change and ends with `stopShowingWaiting()`. Source: src/types/ObservableValue.ts.

### HIGH: Expecting `subscribe` to call the listener at once

Wrong:

```ts
import { junction } from "src/junction";

export const stopWatchingStorage = junction.storage.status.subscribe(() => {
  const status = junction.storage.status.get();

  if (status.state === "blocked") {
    console.error("Stored intents are unavailable", status.error.code);
  }
});
```

Correct:

```ts
import { junction } from "src/junction";

const reportBlockedStorage = () => {
  const status = junction.storage.status.get();

  if (status.state === "blocked") {
    console.error("Stored intents are unavailable", status.error.code);
  }
};

reportBlockedStorage();

export const stopWatchingStorage =
  junction.storage.status.subscribe(reportBlockedStorage);
```

No `subscribe` replays the current value, so code that only checks inside the listener misses a state reached before it subscribed, and stays empty until the first change. A listener that takes the value, `subscribe((entries) => ...)`, does not compile: read `get()` inside it. Source: src/types/ObservableValue.ts.

### HIGH: Treating an admission as handling

Wrong:

```ts
import { junction } from "src/junction";
import { navigation } from "src/navigation";

export const openShared = async (workspaceId: string, documentId: string) => {
  const admission = await junction.dispatch("openDocument", {
    workspaceId,
    documentId,
  });

  if (admission.status === "accepted") {
    navigation.openDocument(documentId);
  }
};
```

Correct:

```ts
import { assertNever } from "src/assertNever";
import { junction } from "src/junction";

export const openShared = async (workspaceId: string, documentId: string) => {
  const admission = await junction.dispatch("openDocument", {
    workspaceId,
    documentId,
  });

  if (admission.status === "accepted" || admission.status === "duplicate") {
    return;
  }

  if (admission.status === "ignored") {
    return;
  }

  if (admission.status === "rejected") {
    console.warn(
      "The document was refused",
      admission.reason,
      admission.issues,
    );

    return;
  }

  if (admission.status === "unconfirmed") {
    console.warn("The request may not survive a restart", admission.intent.id);

    return;
  }

  return assertNever(admission);
};
```

`accepted` means the intent waits in the inbox, not that a screen opened: its owner's handler navigates when it runs. Watch the inbox entry or the handler's effect for the outcome. Give every admission status a branch: `dispatch()` skips routing, so `ignored` never comes back from it and its branch only completes the union. Source: src/types/Admission.ts.

### MEDIUM: Holding the first render on `start()`

`await junction.start()` before rendering adds up to `timeout.initial` (2 s) for a slow launch read. It adds up to `timeout.storage` (10 s) for a storage read. Nothing needs it: intents wait for their owners. Await it in tests and scripts. Source: src/types/BootstrapReport.ts.

### MEDIUM: Disposing on sign-out

A disposed Junction never starts again, so disposing it on sign-out ends every entry point for the rest of the process. Sign-out is an identity change; cancel the leaving account's intents instead (bind-accounts). Source: src/utils/Junction.ts.

## Completion

- `grep -rn "new Junction(" src` finds one match, at module scope, and `start()` runs from the bootstrap module before the app registers its root component. If a component creates or starts it, move both to module scope.
- Every value read outside React is read with `get()` at the moment of the decision, or kept current by a `subscribe()` whose unsubscribe its owner calls. If a `setInterval` or a module-level copy reads `get()`, replace it with a subscription.
- Every caller of `dispatch()`, `retry()` or `cancel()` branches on the result's status. If one ignores it, handle `rejected`, `unconfirmed` or `refused`.
- `grep -rn "dispose()" src` finds calls only in tests and app teardown. If sign-out disposes, cancel the leaving account's intents instead.
