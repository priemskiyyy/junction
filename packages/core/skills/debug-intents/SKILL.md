---
name: debug-intents
description: "Use when a link, notification press or quick action reaches a Junction (@priemskiyyy/junction) app and nothing happens, opens twice or opens the wrong screen, or when adding devtools, logging or crash reporting for Junction: junction.inspect() for routing, the admission answer, junction.inbox entries and waiting reasons (no-consumer, ambiguous-consumer, consumer-not-ready, identity-restoring, authentication, account-mismatch, capacity, storage), source(name).status and storage.status, and junction.diagnostics: its snapshot and the typed events timeline, which never carry a payload, URL or account. Not for fixing the code once the cause is known (declare-intents, consume-intents, bind-accounts)."
metadata:
  purpose: "Teach a triage order for an entry point that did nothing: native delivery, source status, routing with inspect, the admission, the waiting reason, the outcome; and how to watch Junction through diagnostics without leaking payloads into logs."
  type: core
  library: "@priemskiyyy/junction"
  library_version: "0.1.0"
sources:
  - src/utils/internal/diagnostics/Diagnostics.ts
  - src/utils/constants/diagnostics.ts
  - src/types/JunctionSnapshot.ts
  - src/types/JunctionDiagnosticEvent.ts
  - src/types/WaitingReason.ts
  - src/types/SourceStatus.ts
  - priemskiyyy/junction:docs/diagnostics.md
  - priemskiyyy/junction:docs/native-configuration.md
requires:
  - junction-runtime
---

# Debugging intents

Read junction-runtime first.

Every entry point leaves a trace: a source status, an admission, an inbox entry with a waiting reason, and diagnostic events. Find where it stopped before changing code.

## Setup

```ts
import { junction } from "src/junction";

export const logJunction = () =>
  junction.diagnostics.events.subscribe((event) => {
    console.debug(
      `[junction] ${event.type}`,
      event.source?.name ?? "",
      event.intent?.id ?? "",
      event.context ?? "",
    );
  });
```

Subscribe in development builds, before `start()`, to see the whole timeline. Events are assembled only while a listener is subscribed, and observing changes nothing: it attaches, claims and runs nothing.

## Core Patterns

### Triage in order

| Check                                                  | What it shows                                                                                                    | Next                                                                                                                    |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| No event at all after the tap                          | The operating system or provider never handed it to JavaScript                                                   | Native setup: associated domains, intent filters, the provider's dashboard and native init. Junction configures nothing |
| `junction.source(key).status.get()`                    | `idle` (not started), `attached` with its launch read and last error, `failed`, `disposed`                       | `failed` means its `attach` threw: read `error.cause`. `attached` says nothing about native setup                       |
| `junction.inspect(key, input)`                         | `matched` with route and payload, `ignored` (`no-route`, `owned-by-other-source`), `rejected` with `issues`      | Fix the pattern, the route's payload or the schema (declare-intents)                                                    |
| The admission, or the `observation …`/`intent …` event | `accepted`, `duplicate`, `ignored`, `rejected` with reason, `unconfirmed`                                        | `duplicate` means an occurrence key repeated; `inbox-full` means 32 intents or 256 KiB of payloads are open             |
| The inbox entry                                        | `pending` with `waiting.reason`, `leased`, `retry-scheduled`, `failed` or `interrupted` with `error.code`        | See the waiting reasons below; `failed` keeps the handler's thrown value as `error.cause`                               |
| Nothing in the inbox and no effect                     | The intent ended: `intent acknowledged`, `intent rejected`, `intent expired` or `intent cancelled` in the events | A handler that returned without committing, or a deadline shorter than the wait                                         |

### Read the waiting reason

A `pending` entry's `waiting: { reason, consumers }` says which rule holds it; `consumers` lists the `{ id, name }` of the consumers it is about.

| `reason`                             | Meaning                                                            | Usual cause                                                                            |
| ------------------------------------ | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `no-consumer`                        | No consumer of this name matches                                   | The owning screen is not mounted, or its `match` refuses the payload                   |
| `ambiguous-consumer`                 | Two or more consumers match                                        | Two primaries without disjoint `match`, or the same screen mounted twice               |
| `consumer-not-ready`                 | The one owner is not ready                                         | `ready` captured once as a value, or no `refresh()` when its inputs changed            |
| `selection-error`, `readiness-error` | A `match` or `ready` threw                                         | A getter that reads state not yet loaded                                               |
| `identity-restoring`                 | An account-bound intent waits for the identity to settle           | The identity store never leaves `restoring`, or never notifies                         |
| `authentication`                     | It waits for someone to sign in                                    | Expected while signed out                                                              |
| `account-mismatch`                   | It is bound to another account than the one signed in              | Expected; the user must sign in to that account                                        |
| `capacity`                           | Another handler holds the one execution slot                       | A handler awaiting a dialog or an unbounded request; `running.blocked` in the snapshot |
| `storage`                            | The last write is unconfirmed, so a persistent intent cannot lease | A failing storage; see `junction.storage.status`                                       |

### Read the snapshot for a devtools panel

```ts
import { junction } from "src/junction";

export const describeJunction = () => {
  const { state, identity, storage, sources, consumers, intents, running } =
    junction.diagnostics.get();

  return {
    state,
    identity: identity.status,
    storage: storage.state,
    sources: sources.map(
      ({ name, adapter, status }) =>
        `${name} (${adapter.name}): ${status.state}`,
    ),
    consumers: consumers.map(
      ({ name, intent, fallback }) =>
        `${name ?? "unnamed"} owns ${intent.name}${fallback ? " as fallback" : ""}`,
    ),
    waiting: intents.flatMap(({ name, waiting }) =>
      waiting === null ? [] : [`${name}: ${waiting}`],
    ),
    blocked: running?.blocked === true,
  };
};
```

`junction.diagnostics` is an observable value: `get()` computes a frozen snapshot on the first read after a change, and `subscribe` notifies once per microtask, however many changes it held. Consumer `name`s, the option every registration takes, are what make this list readable.

### Narrow events by type

`event.type` is one of 31 strings, and narrowing it types `event.context`:

```ts
import type { JunctionDiagnosticEvent } from "@priemskiyyy/junction";
import { junction } from "src/junction";

const report = (event: JunctionDiagnosticEvent) => {
  if (event.type === "observation rejected") {
    console.warn("Refused input", event.source?.name, event.context.reason);
  }

  if (
    event.type === "attempt invalidated" &&
    event.context.reason === "interrupted"
  ) {
    console.warn("Attempt interrupted", event.intent?.id, event.context.code);
  }

  if (event.type === "intent failed") {
    console.error("Handler failed", event.intent?.id, event.context.code);
  }
};

export const stopReporting = junction.diagnostics.events.subscribe(report);
```

Read [the event table](references/events.md) for every type and its context.

### Send diagnostics, never the inbox, to remote logs

No payload, URL, account id or provider error reaches a diagnostic: events carry reasons, codes, counts and ids, and the snapshot keeps an error's code and message but never its `cause`. That makes diagnostics safe for a crash reporter or a remote log. The inbox carries payloads, and `source(key).status` and `storage.status` keep each error's `cause`: keep those on the device.

## Common Mistakes

### HIGH: Debugging the router before the source

When a link does nothing, check that the source saw it before changing routes: with no `observation …` or `intent …` event at all after the tap, the operating system or the provider never delivered it, and no route change helps. `source.status` reading `attached` says only that the listener is installed. Source: docs/native-configuration.md.

### HIGH: Logging the inbox to a remote service

Wrong:

```ts
import { junction } from "src/junction";

junction.inbox.subscribe(() => {
  console.info(JSON.stringify(junction.inbox.get()));
});
```

Correct:

```ts
import { junction } from "src/junction";

junction.diagnostics.subscribe(() => {
  const { intents } = junction.diagnostics.get();

  console.info(JSON.stringify(intents));
});
```

Inbox entries hold payloads, which carry whatever the link carried: document ids, invitation tokens, account ids. The snapshot's `intents` carry id, name, state, attempts and waiting reason only. Source: docs/diagnostics.md#what-it-never-carries.

### MEDIUM: Subscribing to events after `start()`

Events are delivered as they happen and never replayed, so a listener subscribed after `start()` misses the launch read, the hydration and the launch link's admission. Subscribe before `start()` in development, or read the snapshot. Source: src/types/JunctionDiagnostics.ts.

### MEDIUM: Reading diagnostics from `match` or `ready`

A getter that consults the snapshot changes its answer when its own intent is leased, and with a refresh on diagnostics changes leases it again without end. Diagnostics are for people and logs. Source: docs/consumers.md#getters-are-not-reactive.

### MEDIUM: Throwing from a diagnostics listener

A listener that throws stops no other listener and not Junction, but its error is rethrown in a microtask as an uncaught error, once per event, into the app's global error handler and crash reporting. Catch inside reporting code. Source: docs/diagnostics.md#events.

## Completion

- The cause is named by one row of the triage table: native delivery, source status, routing, admission, waiting reason or outcome.
- Development builds subscribe to `junction.diagnostics.events` before `start()`.
- Nothing outside the device receives inbox entries, payloads or status `cause`s.

## References

- Read [the event table](references/events.md) when writing a devtools panel or a reporter that switches on event types.
