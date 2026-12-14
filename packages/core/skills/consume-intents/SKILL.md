---
name: consume-intents
description: "Use when writing the code that handles a Junction intent outside React with @priemskiyyy/junction: register a service as the consumer of an intent, decide which consumer owns it and when it may run, find out why an intent waits, navigate safely after an await, answer with a rejection or a retry, and keep ownership checks current when app state changes. Not for React components, which use useIntent (react-intents), or account rules (bind-accounts)."
metadata:
  purpose: "Teach how a consumer owns an intent and how its handler runs on a lease: ownership before readiness, getters that are re-evaluated only on refresh, the final effect guarded by commit so a stale await never navigates, and answers that settle the intent honestly."
  type: core
  library: "@priemskiyyy/junction"
  library_version: "0.1.1"
sources:
  - src/utils/Junction.ts
  - src/utils/internal/inbox/Inbox.ts
  - src/utils/internal/execution/Attempt.ts
  - src/utils/internal/execution/getSettlement.ts
  - src/utils/internal/consumers/selectOwner.ts
  - src/utils/internal/consumers/getReadiness.ts
  - src/types/ConsumerOptions.ts
  - src/types/IntentExecution.ts
  - priemskiyyy/junction:docs/consumers.md
  - priemskiyyy/junction:docs/ownership-and-readiness.md
  - priemskiyyy/junction:docs/execution.md
requires:
  - junction-runtime
---

# Consuming intents

Read junction-runtime first. In React and React Native components, use react-intents' `useIntent`, which wraps everything here.

## Rules

- Register a consumer where the intent can be fulfilled, for as long as it can (see Let ownership decide, then readiness).
- Give two consumers of one intent disjoint `match` functions, or make the general one a `fallback` (see HIGH: Two primary consumers that both match).
- Pass `ready` as a getter, and call `junction.refresh()` when the state the getters read changes (see Call `refresh()` when what the getters read changes).
- Decide ownership from the payload and your own state, never from the inbox or the diagnostics (see Call `refresh()` when what the getters read changes).
- Run the final effect inside `commit`, after the last `await` (see Guard the final effect with `commit`).
- Answer with `commit`, `reject` or `retry`, and never await user input in a handler (see Know what each answer does).
- Pass every option to `registration.update()` (see Update and dispose a registration).

A consumer is the code that owns an intent while it can fulfil it: a screen, or a service through `junction.subscribe()`. Junction picks one owner per intent and waits until that owner is ready. Then it runs the owner's handler on a lease: one attempt, and one handler at a time per Junction.

## Setup

```ts
import { junction } from "src/junction";
import { navigation } from "src/navigation";
import { workspaceStore } from "src/workspace";

export const registration = junction.subscribe(
  "openDocument",
  ({ documentId }, { commit }) =>
    commit(() => navigation.openDocument(documentId)),
  {
    name: "Workspace service",
    match: ({ workspaceId }) => workspaceId === workspaceStore.get(),
    ready: () => navigation.isReady(),
  },
);

export const stopWatching = workspaceStore.subscribe(junction.refresh);
```

- Registering delivers nothing at once; a later scheduler turn decides.
- A consumer registered before `start()` waits inertly.

| Option     | Default             | Meaning                                                                                        |
| ---------- | ------------------- | ---------------------------------------------------------------------------------------------- |
| `match`    | always              | Whether this consumer owns the payload. Synchronous and pure                                   |
| `ready`    | `true`              | Whether the owner can run now: `true`, or a synchronous getter that returns `true`             |
| `fallback` | `false`             | Owns an intent only when no primary consumer matches it                                        |
| `scope`    | none                | An opaque string or number; changing it invalidates the running attempt, as a React `key` does |
| `timeout`  | `timeout.execution` | How long one attempt may run before it is invalidated                                          |
| `name`     | none                | A label for diagnostics, never identity or precedence                                          |

## Core Patterns

### Let ownership decide, then readiness

Use this when deciding which code registers a consumer, or working out which consumer will run an intent.

```ts
import { junction } from "src/junction";
import { navigation } from "src/navigation";
import { workspaceStore } from "src/workspace";

export const workspaceDocuments = junction.subscribe(
  "openDocument",
  ({ documentId }, { commit }) =>
    commit(() => navigation.openDocument(documentId)),
  {
    name: "Workspace documents",
    match: ({ workspaceId }) => workspaceId === workspaceStore.get(),
  },
);

export const documentFallback = junction.subscribe(
  "openDocument",
  ({ workspaceId, documentId }, { commit }) =>
    commit(() => navigation.navigate("Document", { workspaceId, documentId })),
  { name: "Document fallback", fallback: true },
);
```

For each waiting intent, Junction evaluates every consumer of its name:

| What Junction finds                            | What happens to the intent                                                     |
| ---------------------------------------------- | ------------------------------------------------------------------------------ |
| Primary consumers whose `match` returns `true` | They are the candidates; matching fallbacks count only when no primary matches |
| No candidate                                   | It waits as `no-consumer`                                                      |
| Two or more candidates                         | It waits as `ambiguous-consumer` until one stops matching or is disposed       |
| A `match` that throws                          | It waits as `selection-error`                                                  |
| One candidate, the owner, that is not ready    | It waits as `consumer-not-ready`, or `readiness-error` when `ready` throws     |
| One candidate that is ready                    | The owner's handler runs on a lease                                            |

- An owner that is not ready keeps its intent: another consumer that happens to be ready never takes it. A ready owner of an account-bound intent still waits for its account (bind-accounts).
- Only the exact value `true` counts. A `match` or `ready` that returns a truthy non-boolean does not match, or is not ready.
- Register a consumer for as long as it can fulfil the intent: a screen that shows a workspace's documents owns `openDocument` for that workspace while it is mounted.
- A shell mounted whether or not the user is signed in can own an intent as a `fallback`, so the intent waits for that shell instead of for a screen that may never mount.

### Call `refresh()` when what the getters read changes

Use this when `match` or `ready` reads state that Junction does not observe, such as a store or the navigation container's readiness.

```ts
import { junction } from "src/junction";
import { workspaceStore } from "src/workspace";

export const stopRefreshing = workspaceStore.subscribe(junction.refresh);

export const onNavigationReady = () => junction.refresh();
```

- Junction evaluates `match` and `ready` when it runs a scheduler turn, not when your state changes. A turn follows an admission, a registration, an update, an identity change, a settlement or a timer.
- Subscribe `junction.refresh` to the state the getters read, or call it from the event that changes it, such as the navigation container's `onReady`.
- `refresh()` also checks the running attempt's owner at once: an owner that stopped matching or being ready has its attempt invalidated.
- Decide from the payload and your own state, never from `junction.inbox` or `junction.diagnostics`. Junction evaluates the getters again after it publishes a lease, so a `match` that reads the inbox sees its own intent leased and refuses it, and a refresh on every inbox change leases it again without end.

### Guard the final effect with `commit`

Use this when a handler does asynchronous work before its effect, such as fetching a document before navigating to it.

```ts
import { junction } from "src/junction";
import { api } from "src/api";
import { assertNever } from "src/assertNever";
import { navigation } from "src/navigation";

export const documents = junction.subscribe(
  "openDocument",
  async ({ documentId }, { signal, reject, retry, commit }) => {
    const document = await api.fetchDocument({ documentId, signal });

    if (document.status === "found") {
      return commit(() => navigation.openDocument(documentId));
    }

    if (document.status === "missing") {
      return reject("document-missing");
    }

    if (document.status === "unavailable") {
      return retry({ after: 5_000 });
    }

    return assertNever(document.status);
  },
);
```

- `commit` checks that the attempt is current: its owner still registered, matching and ready, and its deadline not passed. It then marks the effect entered, runs it and latches the attempt. `assertCurrent()` runs the same check.
- The latch wins over anything after it, including the unmount the navigation itself causes, so the intent is handled and never replays.
- The effect must be synchronous, and the types refuse one that returns a promise. Work before it belongs in the handler, where `signal` and `assertCurrent()` apply.
- A second `commit` throws `ALREADY_SETTLED` and a stale one throws `STALE_EXECUTION`, both without running the effect.

End the answers with `assertNever`, the helper from junction-runtime's setup: a status the API adds later fails the build until it gets its own answer, and one that slips through at runtime fails the intent with `HANDLER_FAILED` instead of navigating.

The execution belongs to one attempt:

| Member             | Meaning                                                                                              |
| ------------------ | ---------------------------------------------------------------------------------------------------- |
| `signal`           | Aborts when the attempt is invalidated or its handler answered. Cooperative: pass it to your own I/O |
| `commit(effect)`   | Runs the final synchronous effect once, only while the attempt is current, and latches it as handled |
| `assertCurrent()`  | Throws `STALE_EXECUTION` once the attempt is no longer current                                       |
| `reject(reason)`   | Builds a rejection: the intent ends for good. `reason` has 1 to 160 characters                       |
| `retry({ after })` | Builds a retry after `after` whole milliseconds, within the intent's attempts and deadline           |
| `account`          | The `{ id }` the attempt started under for an account-bound intent, `null` for a public one          |
| `intent`           | The intent's id and name                                                                             |
| `attempt`          | The attempt's id and its number, counted from 1                                                      |
| `expires`          | The intent's deadline                                                                                |
| `provenance`       | Which source and route the intent came from                                                          |

### Know what each answer does

Use this when choosing what a handler returns, or reading why an intent ended.

| The handler                    | The intent                                                                                                           |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| returns nothing, or `commit()` | is acknowledged and leaves the inbox                                                                                 |
| returns `reject(reason)`       | is rejected and leaves the inbox                                                                                     |
| returns `retry({ after })`     | runs again after `after` milliseconds, fails with `ATTEMPTS_EXHAUSTED`, or expires when no attempt can start in time |
| throws or rejects              | fails with `HANDLER_FAILED`, the thrown value as `cause`, and stays failed until `junction.retry()` or its deadline  |
| returns anything else          | fails with `INVALID_HANDLER_RESULT`; the types refuse it                                                             |
| commits an effect that throws  | is interrupted with `EFFECT_UNCERTAIN` and never re-run by itself; `commit` rethrows the error                       |

An attempt is invalidated, and its signal aborted, in these cases:

| Cause                                                 | The intent, once the handler settles without a latched commit |
| ----------------------------------------------------- | ------------------------------------------------------------- |
| Its owner is disposed                                 | is interrupted with `OWNER_DISPOSED`                          |
| Its owner changes `scope`                             | is interrupted with `SCOPE_CHANGED`                           |
| Its owner stops matching on an update or a refresh    | is interrupted with `OWNER_UNMATCHED`                         |
| Its owner stops being ready on an update or a refresh | is interrupted with `OWNER_NOT_READY`                         |
| The identity changes                                  | is interrupted with `IDENTITY_CHANGED`                        |
| The attempt outlives its timeout                      | is interrupted with `TIMED_OUT`                               |
| The intent expires or is cancelled                    | ends expired or cancelled                                     |
| The Junction is disposed                              | stays as it was: nothing more is recorded                     |

- A latched commit is still acknowledged when the handler settles.
- An interrupted intent stays visible in the inbox for `junction.retry()`.
- After `dispose()`, a settlement records nothing and the inbox keeps its last value.

### Update and dispose a registration

Use this when a consumer's handler or options change while it stays registered, or when it can no longer fulfil the intent.

```ts
import { junction } from "src/junction";
import { navigation } from "src/navigation";
import { workspaceStore } from "src/workspace";

const options = {
  name: "Workspace service",
  match: ({ workspaceId }: { workspaceId: string }) =>
    workspaceId === workspaceStore.get(),
};

const registration = junction.subscribe(
  "openDocument",
  ({ documentId }, { commit }) =>
    commit(() => navigation.openDocument(documentId)),
  options,
);

export const waitForNavigation = () =>
  registration.update(
    ({ documentId }, { commit }) =>
      commit(() => navigation.openDocument(documentId)),
    { ...options, ready: () => navigation.isReady() },
  );

export const stopDocuments = () => registration.dispose();
```

- `update(handler, options)` replaces the handler and every option at once; an option it leaves out returns to its default.
- A new handler never invalidates the running attempt, which keeps the handler it started with. A changed `scope`, or a `match` or `ready` that no longer holds, invalidates it.
- `dispose()` is idempotent and invalidates a running attempt the consumer owned. `update()` after `dispose()` throws `INVALID_CONFIGURATION`.

## Common Mistakes

### CRITICAL: Navigating after an `await` without `commit`

Wrong:

```ts
import { junction } from "src/junction";
import { api } from "src/api";
import { navigation } from "src/navigation";

junction.subscribe("openDocument", async ({ documentId }, { signal }) => {
  await api.fetchDocument({ documentId, signal });
  navigation.openDocument(documentId);
});
```

Correct:

```ts
import { junction } from "src/junction";
import { api } from "src/api";
import { navigation } from "src/navigation";

junction.subscribe(
  "openDocument",
  async ({ documentId }, { signal, commit }) => {
    await api.fetchDocument({ documentId, signal });

    return commit(() => navigation.openDocument(documentId));
  },
);
```

While the request is in flight, the screen may unmount, the account may switch or the attempt may time out, and the bare navigation still runs, into the wrong screen or account. `commit` refuses with `STALE_EXECUTION` and nothing happens. Source: docs/execution.md#the-final-effect.

### HIGH: A readiness value captured once

Wrong:

```ts
import { junction } from "src/junction";
import { navigation } from "src/navigation";

export const documents = junction.subscribe(
  "openDocument",
  ({ documentId }, { commit }) =>
    commit(() => navigation.openDocument(documentId)),
  { ready: navigation.isReady() },
);
```

Correct:

```ts
import { junction } from "src/junction";
import { navigation } from "src/navigation";

export const documents = junction.subscribe(
  "openDocument",
  ({ documentId }, { commit }) =>
    commit(() => navigation.openDocument(documentId)),
  { ready: () => navigation.isReady() },
);

export const onNavigationReady = () => junction.refresh();
```

The boolean is read when the line runs and never again, so an owner registered before navigation was ready holds its intents as `consumer-not-ready` forever. The getter is read on every turn, and `onNavigationReady`, passed to the container's `onReady`, runs one. Source: src/utils/internal/consumers/getReadiness.ts.

### HIGH: Two primary consumers that both match

Wrong:

```ts
import { junction } from "src/junction";
import { navigation } from "src/navigation";

export const documents = junction.subscribe(
  "openDocument",
  ({ documentId }, { commit }) =>
    commit(() => navigation.openDocument(documentId)),
);

export const previews = junction.subscribe(
  "openDocument",
  ({ documentId }, { commit }) =>
    commit(() => navigation.navigate("Preview", { documentId })),
);
```

Correct:

```ts
import { junction } from "src/junction";
import { navigation } from "src/navigation";
import { workspaceStore } from "src/workspace";

export const documents = junction.subscribe(
  "openDocument",
  ({ documentId }, { commit }) =>
    commit(() => navigation.openDocument(documentId)),
  { match: ({ workspaceId }) => workspaceId === workspaceStore.get() },
);

export const previews = junction.subscribe(
  "openDocument",
  ({ documentId }, { commit }) =>
    commit(() => navigation.navigate("Preview", { documentId })),
  { fallback: true },
);
```

Both match every payload, so every such intent waits as `ambiguous-consumer`, and mount order never resolves it. A disjoint `match`, or `fallback: true` on the general consumer, leaves one candidate. Source: src/utils/internal/consumers/selectOwner.ts.

### HIGH: Swallowing a stale or uncertain commit

Wrong:

```ts
import { junction } from "src/junction";
import { api } from "src/api";
import { navigation } from "src/navigation";

junction.subscribe(
  "openDocument",
  async ({ documentId }, { signal, commit }) => {
    await api.fetchDocument({ documentId, signal });

    try {
      return commit(() => navigation.openDocument(documentId));
    } catch {
      navigation.openDocument(documentId);
    }
  },
);
```

Correct:

```ts
import { junction } from "src/junction";
import { api } from "src/api";
import { navigation } from "src/navigation";

junction.subscribe(
  "openDocument",
  async ({ documentId }, { signal, commit }) => {
    await api.fetchDocument({ documentId, signal });

    return commit(() => navigation.openDocument(documentId));
  },
);
```

The navigation in the `catch` repeats exactly what `STALE_EXECUTION` refused. An effect that threw leaves the intent interrupted with `EFFECT_UNCERTAIN` whatever the handler does next, because it may have taken effect, so let the error propagate, or return after it. Source: src/utils/internal/execution/Attempt.ts.

### HIGH: Holding the slot with a long handler

Wrong:

```ts
import { dialogs } from "src/dialogs";
import { junction } from "src/junction";
import { navigation } from "src/navigation";

junction.subscribe("openDocument", async ({ documentId }, { commit }) => {
  const confirmed = await dialogs.confirm("Open the shared document?");

  if (!confirmed) {
    return;
  }

  return commit(() => navigation.openDocument(documentId));
});
```

Correct:

```ts
import { junction } from "src/junction";
import { navigation } from "src/navigation";

junction.subscribe("openDocument", ({ documentId }, { commit }) =>
  commit(() => navigation.navigate("ConfirmDocument", { documentId })),
);
```

One handler runs at a time per Junction, and the slot stays taken until the handler's promise settles, even after its attempt timed out or was invalidated (`execution blocked` in diagnostics), so every other intent waits as `capacity`. Never await a confirmation dialog, a sign-in or an unbounded request: pass `signal` to I/O, answer `retry({ after })`, or `reject` or navigate and let the screen ask. Source: docs/execution.md#invalidated-attempts.

### MEDIUM: Reading the inbox from `match` or `ready`

A getter that consults `junction.inbox` or the diagnostics refuses the intent once it is leased and, with a refresh on inbox changes, leases it again without end. Decide from the payload and your own state. Source: docs/consumers.md#getters-are-not-reactive.

### MEDIUM: Partial `update()`

`registration.update(handler, { ready: true })` also resets every option it leaves out to its default. Here those are `match`, `fallback` and `scope`. `timeout` and `name` reset too, so pass the full options every time. Source: src/types/IntentRegistration.ts.

### MEDIUM: Keeping the execution past its answer

An execution stored in a closure or a timer is stale once its answer is applied, a moment after the handler returns or its promise settles, or earlier when the attempt is invalidated. `commit` and `assertCurrent()` then throw, so do the work inside the handler. Source: docs/execution.md#invalidated-attempts.

## Completion

- `junction.inbox.get()` shows the intent leaving the inbox once its owner is ready. If a `pending` entry stays, its `waiting.reason` names the rule that holds it; fix that rule (see Let ownership decide, then readiness).
- A search of every handler finds each navigation and other effect that must not happen twice inside `commit`, after the last `await`. If one runs outside, move it into `commit`.
- Changing what a getter reads, such as the workspace or navigation readiness, moves a waiting intent on the next turn. If it stays `consumer-not-ready` or `no-consumer`, subscribe `junction.refresh` to that state.
- No handler awaits a dialog, a sign-in or a request without `signal`, and the diagnostics show no `execution blocked`. If they do, navigate to a screen that asks, or answer with `retry` or `reject`.
