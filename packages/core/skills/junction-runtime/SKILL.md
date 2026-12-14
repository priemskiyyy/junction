---
name: junction-runtime
description: "Use when creating, starting or driving the one Junction (@priemskiyyy/junction) of a React Native or TypeScript app: new Junction({ intents, sources, routes, identity, storage, timeout, now }) at module scope, junction.start() at bootstrap and its BootstrapReport, dispatch() and what its Admission means, observing junction.inbox, source(name).status and storage.status through get() and subscribe() instead of polling or copying values, source(name).native, refresh(), retry() and cancel() of a failed or interrupted intent, dispose(), and which calls throw JunctionError. Not for declaring intents and routes (declare-intents), writing a handler (consume-intents) or React hooks (react-intents)."
metadata:
  purpose: "Teach the lifecycle of one Junction: created once at module scope, started at bootstrap before anything can miss a launch link, observed through subscriptions, recovered through results rather than exceptions, and disposed only by its owner."
  type: core
  library: "@priemskiyyy/junction"
  library_version: "0.1.0"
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

One `Junction` captures every entry point centrally and hands each intent to the consumer that owns it. The application creates it once, starts it at bootstrap and observes it; components and services consume from it, and nothing but its owner disposes it.

## Setup

```ts
// src/bootstrap.ts
import { junction } from "src/junction";

junction.start();
```

Create the Junction in a module of its own, at module scope, and call `start()` from the module your app starts in (in React Native, the module `index.js` imports), outside React:

- Constructing attaches nothing, reads nothing and schedules nothing.
- `start()` reads the identity store, attaches every source synchronously, reads each source's launch entry point and restores the stored inbox. It never rejects, and each launch read is bounded by `timeout.initial`: a deferred link arrives later, through the provider's callback, unless the provider resolves it inside its launch read (Detour), which `start()` then waits for within that bound. A second call answers the same promise.
- An entry point that arrives before any screen is mounted waits in the inbox until its owner registers.

| Option              | Default    | Meaning                                                                                  |
| ------------------- | ---------- | ---------------------------------------------------------------------------------------- |
| `intents`           | required   | The declared intents (declare-intents)                                                   |
| `sources`, `routes` | none       | What to listen to and how inputs become intents (declare-intents)                        |
| `identity`          | anonymous  | Who is signed in; required once an intent is account-bound (bind-accounts)               |
| `storage`           | memory     | Where persistent intents survive a restart; required once one persists (persist-intents) |
| `timeout.initial`   | 2 000 ms   | How long `start()` waits for one source's launch read                                    |
| `timeout.execution` | 30 000 ms  | How long one handler attempt may run before it is invalidated                            |
| `timeout.storage`   | 10 000 ms  | How long one storage read or write may take                                              |
| `now`               | `Date.now` | The one clock Junction reads                                                             |

## Core Patterns

### Read the bootstrap report only where it matters

```ts
import { junction } from "src/junction";

const report = await junction.start();

for (const { name, initial } of report.sources) {
  if (initial === "failed" || initial === "timed-out") {
    console.warn(`The launch read of ${name} was ${initial}`);
  }
}
```

`start()` resolves with `{ state, storage, sources }` once the storage restored and each launch read settled or timed out. Each source's `initial` is `received`, `empty`, `failed`, `timed-out`, `none` (the source has no launch read, or delivers its launch through its listener) or `not-attached`. A launch read that lands after its timeout is still admitted as the launch. Rendering never needs to wait for `start()`: what arrives waits in the inbox.

### Observe with `get()` and `subscribe()`

`junction.inbox`, `junction.diagnostics`, `junction.source(name).status` and `junction.storage.status` are observable values: `get()` returns the current value and `subscribe(listener)` returns the unsubscribe function. The listener receives no argument and is never called at once, so read `get()` first and again inside it:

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

The inbox is a frozen array of every intent that has not ended, in admission order; an unchanged entry keeps its reference. Its entries are a union by `name`, so checking `entry.name` types `entry.payload`. A listener that throws stops no other listener and is rethrown in a microtask, so error reporting still sees it. In React, use react-intents' `useInbox` and `useSourceStatus` instead.

### Dispatch an intent from your own code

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

`dispatch()` skips routing, never validation, account binding or limits, and resolves with the admission, not the handling: the intent runs later, for its owner. Before `start()` it answers `rejected` with `not-started`. The optional `interaction.key` (1 to 160 characters) makes a repeat of the same occurrence a `duplicate`; without one, every dispatch is a new intent.

### Recover failed and interrupted intents with results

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

A failed or interrupted intent stays in the inbox until the app decides, or its deadline passes. `retry(id, { after })` moves it back to waiting with its id, payload, account and deadline unchanged; retrying an interrupted intent is your call about an effect that may have happened. `cancel(id)` ends a waiting, failed or interrupted intent and answers `applied`; a running one is invalidated and answers `requested`. A refusal names its reason: `unknown`, `not-started`, `disposed`, `not-recoverable`, `running`, `expired` or `attempts-exhausted`. Both wait for a restoring storage, so they find the intents it brings back.

### Re-evaluate consumers when outside state changes

`junction.refresh()` evaluates every consumer's `match` and `ready` again and checks the running attempt's owner at once. Call it when state those getters read changes, such as `workspaceStore.subscribe(junction.refresh)`; consume-intents explains why.

### Reach the SDK through `source(name).native`

`junction.source("links").native` is the SDK the source was given, typed as your own. Calls on it bypass Junction entirely. `source(name).status` reads `idle`, `attached` with how its launch read went, `failed` or `disposed`; `attached` means the listener is installed, not that links or dashboards are configured.

### Dispose only when the owner ends

`dispose()` detaches every source, invalidates the running attempt and silences every late callback, synchronously. It never shuts an SDK down, the inbox keeps its last value, and a disposed Junction never starts again: `start()` then resolves a `disposed` report and `dispatch()` answers `rejected` with `disposed`. Dispose in tests and when the whole app tears down, not on sign-out or when a root component unmounts.

### Expect results, not exceptions

Junction throws only `JunctionError` `INVALID_CONFIGURATION` for misconfiguration (an undeclared intent or source name, an option outside its range, two sources claiming one native feed, a persistent intent without `storage`, `update()` on a disposed consumer, a hook outside its provider), and `STALE_EXECUTION` or `ALREADY_SETTLED` into a handler that misuses its execution. Everything else answers with a result, a state or a diagnostic.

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

An effect runs after the first render, after the bootstrap code that initializes provider SDKs and subscribes to them, so a provider that hands its launch link only to a listener that exists before its init (AppsFlyer before `init()`, Adjust before `initSdk()`) or to its first subscriber (Branch) delivers it to nobody, or to the other subscriber. A `new Junction(...)` in a component body is worse: every render builds another runtime, and each started one listens to the same SDK. Source: docs/react-native.md#create-and-start-it-at-bootstrap.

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

### HIGH: Expecting the listener to receive the value

`junction.inbox.subscribe((entries) => ...)` does not compile: the listener takes no argument. Read `get()` inside it. No `subscribe` replays the current value, so code that only initializes in the listener stays empty until the first change. Source: src/types/ObservableValue.ts.

### HIGH: Treating an admission as handling

`await junction.dispatch(...)` resolving `accepted` means the intent waits in the inbox, not that a screen opened. Watch the inbox entry (or a handler's side effect) for the outcome, and branch on `rejected` and `unconfirmed`. Source: src/types/Admission.ts.

### MEDIUM: Holding the first render on `start()`

`await junction.start()` before rendering adds up to `timeout.initial` (2 s) for a slow launch read and up to `timeout.storage` (10 s) for a storage read. Nothing needs it: intents wait for their owners. Await it in tests and scripts. Source: src/types/BootstrapReport.ts.

### MEDIUM: Disposing on sign-out

A disposed Junction never starts again, so disposing it on sign-out ends every entry point for the rest of the process. Sign-out is an identity change; cancel the leaving account's intents instead (bind-accounts). Source: src/utils/Junction.ts.

## Completion

- One `new Junction(...)` exists, at module scope, and `start()` runs from the bootstrap module before the app registers its root component.
- Every value read outside React is read with `get()` at the moment of the decision or kept current by a `subscribe()` whose unsubscribe its owner calls.
- `dispatch()`, `retry()` and `cancel()` callers branch on the result's `status`.
- `dispose()` is called only by tests and app teardown.
