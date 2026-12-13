---
name: consume-intents
description: "Use when writing the code that handles a Junction (@priemskiyyy/junction) intent outside React: junction.subscribe(name, handler, { match, ready, fallback, scope, timeout, name }), who owns an intent and why it waits, the execution's commit, reject, retry, signal and assertCurrent, what a return, a throw or a stale await does to the intent, refresh() when state match or ready read changes, registration.update and dispose, and the one-handler-at-a-time slot. Not for React components, which use useIntent (react-intents), or account rules (bind-accounts)."
metadata:
  purpose: "Teach how a consumer owns an intent and how its handler runs on a lease: ownership before readiness, getters that are re-evaluated only on refresh, the final effect guarded by commit so a stale await never navigates, and answers that settle the intent honestly."
  type: core
  library: "@priemskiyyy/junction"
  library_version: "0.1.0"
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

A consumer is the code that owns an intent while it can fulfil it: a screen, or a service through `junction.subscribe()`. Junction picks one owner per intent, waits until that owner is ready, then runs its handler on a lease: one attempt, one handler at a time per Junction.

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

Registering delivers nothing at once; a later scheduler turn decides. A consumer registered before `start()` waits inertly.

| Option     | Default             | Meaning                                                                                   |
| ---------- | ------------------- | ----------------------------------------------------------------------------------------- |
| `match`    | always              | Whether this consumer owns the payload. Synchronous and pure                              |
| `ready`    | `true`              | Whether the owner can run now: `true` or a synchronous getter that returns `true`         |
| `fallback` | `false`             | Owns an intent only when no primary consumer matches it                                   |
| `scope`    | none                | An opaque string or number; changing it invalidates the running attempt, as a React `key` |
| `timeout`  | `timeout.execution` | How long one attempt may run before it is invalidated                                     |
| `name`     | none                | A label for diagnostics, never identity or precedence                                     |

## Core Patterns

### Let ownership decide, then readiness

For each waiting intent Junction evaluates every consumer of its name:

1. The candidates are the primary consumers whose `match` returns `true`; only when none does are the matching fallbacks the candidates.
2. One candidate is the owner. None waits as `no-consumer`; two or more wait as `ambiguous-consumer` until one stops matching or is disposed. A `match` that throws holds the intent as `selection-error`.
3. An owner that is not ready holds its intent as `consumer-not-ready` (`readiness-error` when `ready` throws). Another consumer that happens to be ready never takes it.

Only the exact value `true` counts: a `match` or `ready` that returns a truthy non-boolean does not match or is not ready. A ready owner of an account-bound intent still waits for its account (bind-accounts).

### Call `refresh()` when what the getters read changes

`match` and `ready` are evaluated when Junction runs a scheduler turn (after an admission, a registration, an update, an identity change, a settlement or a timer), not when your state changes. Subscribe `junction.refresh` to the state they read, or call it from the event that changes it, such as a navigation container's ready callback. `refresh()` also checks the running attempt's owner at once: one that stopped matching or being ready is invalidated.

Decide from the payload and your own state, never from `junction.inbox` or `junction.diagnostics`. Junction evaluates the getters again after it publishes a lease, so a `match` that reads the inbox sees its own intent leased and refuses it, and with a refresh on every inbox change it leases the intent again without end.

### Guard the final effect with `commit`

```ts
import { junction } from "src/junction";
import { api } from "src/api";
import { navigation } from "src/navigation";

export const documents = junction.subscribe(
  "openDocument",
  async ({ documentId }, { signal, reject, retry, commit }) => {
    const document = await api.fetchDocument({ documentId, signal });

    if (document.status === "missing") {
      return reject("document-missing");
    }

    if (document.status === "unavailable") {
      return retry({ after: 5_000 });
    }

    return commit(() => navigation.openDocument(documentId));
  },
);
```

The execution belongs to one attempt:

| Member                                       | Meaning                                                                                              |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `signal`                                     | Aborts when the attempt is invalidated or its handler answered. Cooperative: pass it to your own I/O |
| `commit(effect)`                             | Runs the final synchronous effect once, only while the attempt is current, and latches it as handled |
| `assertCurrent()`                            | Throws `STALE_EXECUTION` once the attempt is no longer current                                       |
| `reject(reason)`                             | Builds a rejection: the intent ends for good. `reason` has 1 to 160 characters                       |
| `retry({ after })`                           | Builds a retry after `after` whole milliseconds, within the intent's attempts and deadline           |
| `account`                                    | `{ id }` the attempt started under for an account-bound intent, `null` for a public one              |
| `intent`, `attempt`, `expires`, `provenance` | Ids, the attempt number from 1, the deadline, and which source and route it came from                |

`commit` checks the attempt is current (its owner still registered, matching and ready, its deadline not passed), marks the effect entered, runs it and latches the attempt; `assertCurrent()` runs the same check. The latch wins over anything after it, including the unmount the navigation itself causes, so the intent is handled and never replays. The effect must be synchronous (the types refuse one that returns a promise); work before it belongs in the handler, where `signal` and `assertCurrent()` apply. A second `commit` throws `ALREADY_SETTLED`, a stale one `STALE_EXECUTION`, both without running the effect.

### Know what each answer does

| The handler                    | The intent                                                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| returns nothing, or `commit()` | is acknowledged and leaves the inbox                                                                                |
| returns `reject(reason)`       | is rejected and leaves the inbox                                                                                    |
| returns `retry({ after })`     | runs again after `after` ms, or fails with `ATTEMPTS_EXHAUSTED`, or expires when no attempt can start in time       |
| throws or rejects              | fails with `HANDLER_FAILED` (the thrown value as `cause`) and stays failed until `junction.retry()` or its deadline |
| returns anything else          | fails with `INVALID_HANDLER_RESULT`; the types refuse it                                                            |
| commits an effect that throws  | is `interrupted` with `EFFECT_UNCERTAIN`, never re-run by itself; `commit` rethrows the error                       |

An attempt is invalidated, and its signal aborted, when its owner is disposed (`OWNER_DISPOSED`), changes `scope` (`SCOPE_CHANGED`), stops matching (`OWNER_UNMATCHED`) or being ready (`OWNER_NOT_READY`) on an update or refresh, when the identity changes (`IDENTITY_CHANGED`), when it outlives its timeout (`TIMED_OUT`), or when the intent expires, is cancelled or the Junction is disposed. When the handler then settles, a latched commit is still acknowledged; otherwise the intent ends `interrupted` with that code (or expired, or cancelled), visible in the inbox for `junction.retry()`. After `dispose()`, a settlement records nothing and the inbox keeps its last value.

### Update and dispose a registration

`registration.update(handler, options)` replaces the handler and every option at once; an option it leaves out returns to its default. A new handler never invalidates the running attempt, which keeps the handler it started with; a changed `scope`, or a `match` or `ready` that no longer holds, invalidates it. `dispose()` is idempotent and invalidates a running attempt the consumer owned; `update()` after `dispose()` throws `INVALID_CONFIGURATION`.

### Register where the intent can be fulfilled

Register a consumer for as long as it can fulfil the intent: a screen that shows a workspace's documents owns `openDocument` for that workspace while it is mounted. A shell mounted signed in or not can own an intent as a `fallback`, so the intent waits for that shell instead of for a screen that may never mount.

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

While the request is in flight the screen may unmount, the account may switch or the attempt may time out. The bare navigation then still runs, into the wrong screen or account; `commit` refuses with `STALE_EXECUTION` and nothing happens. Source: docs/execution.md#the-final-effect.

### HIGH: A readiness value captured once

Wrong: `junction.subscribe("openDocument", handler, { ready: navigation.isReady() })`. The boolean is read when the line runs and never again, so an owner registered before navigation was ready holds its intents as `consumer-not-ready` forever. Pass a getter, `ready: () => navigation.isReady()`, and call `junction.refresh()` when navigation becomes ready. Source: src/utils/internal/consumers/getReadiness.ts.

### HIGH: Two primary consumers that both match

Two screens registering `openDocument` without a `match` that tells them apart hold every such intent as `ambiguous-consumer`, never resolved by mount order. Give each a disjoint `match`, or make the general one a `fallback`. Source: src/utils/internal/consumers/selectOwner.ts.

### HIGH: Swallowing a stale or uncertain commit

`try { commit(effect) } catch {}` followed by your own navigation repeats exactly what `STALE_EXECUTION` refused. An effect that threw leaves the intent `interrupted` with `EFFECT_UNCERTAIN` whatever the handler does next, because it may have taken effect. Let the error propagate, or return after it. Source: src/utils/internal/execution/Attempt.ts.

### HIGH: Holding the slot with a long handler

One handler runs at a time per Junction, and the slot stays taken until the handler's promise settles, even after its attempt timed out or was invalidated (`execution blocked` in diagnostics). Every other intent waits as `capacity` meanwhile. Never await a confirmation dialog, a sign-in or an unbounded request in a handler: pass `signal` to I/O, answer `retry({ after })`, or `reject` and let the screen ask. Source: docs/execution.md#invalidated-attempts.

### MEDIUM: Reading the inbox from `match` or `ready`

A getter that consults `junction.inbox` or the diagnostics refuses the intent once it is leased and, with a refresh on inbox changes, leases it again without end. Decide from the payload and your own state. Source: docs/consumers.md#getters-are-not-reactive.

### MEDIUM: Partial `update()`

`registration.update(handler, { ready: true })` also resets `match`, `fallback`, `scope`, `timeout` and `name` to their defaults. Pass the full options every time. Source: src/types/IntentRegistration.ts.

### MEDIUM: Keeping the execution past its answer

An execution stored in a closure or a timer is stale once its answer is applied, a moment after the handler returns or its promise settles (or earlier, when the attempt is invalidated): `commit` and `assertCurrent()` then throw. Do the work inside the handler. Source: docs/execution.md#invalidated-attempts.

## Completion

- `junction.inbox.get()` shows the intent leaving the inbox once its owner is ready, or a `pending` entry whose `waiting.reason` says which rule holds it.
- Every effect that must not happen twice runs inside `commit`, after the last `await`.
- Every getter's inputs trigger `junction.refresh()` when they change.
- No handler awaits user input or an unbounded operation.
