---
name: debug-intents
description: "Use when a link, notification press or quick action does nothing, opens twice or opens the wrong screen in an app built on @priemskiyyy/junction, when finding out why an intent waits or was refused, or when adding devtools, logging or crash reporting for Junction without leaking link payloads. Not for fixing the code once the cause is known (declare-intents, consume-intents, bind-accounts)."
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

## Rules

- Find where the entry point stopped before changing code, one check at a time (see Triage in order).
- Check that the source saw the input before touching routes (see HIGH: Debugging the router before the source).
- Explain a waiting intent by its waiting reason, not by guessing (see Read the waiting reason).
- Subscribe to the diagnostic events in development builds before `start()` (see MEDIUM: Subscribing to events after `start()`).
- Send diagnostics, never the inbox or a status's `cause`, off the device (see Send diagnostics, never the inbox, to remote logs).

Every entry point leaves a trace: a source status, an admission, an inbox entry with a waiting reason, and diagnostic events.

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

- Call it in development builds, before `start()`, to see the whole timeline.
- Events are assembled only while a listener is subscribed.
- Observing changes nothing: it attaches, claims and runs nothing.

## Core Patterns

### Triage in order

Use this when an entry point did nothing and you need the first step where it stopped. Work down the rows and stop at the first one that explains it.

| Check                                                 | What it shows                                                                                                    | Next                                                                                                                        |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| No event at all after the tap                         | The operating system or the provider never handed it to JavaScript                                               | Fix native setup: associated domains, intent filters, the provider's dashboard and native init. Junction configures nothing |
| `junction.source(key).status.get()`                   | `idle` before `start()`, `attached` with its launch read and last error, `failed` or `disposed`                  | `failed` means its `attach` threw: read `error.cause`. `attached` says nothing about native setup                           |
| `junction.inspect(key, input)`                        | `matched` with the route and payload, `ignored` as `no-route` or `owned-by-other-source`, `rejected` with issues | Fix the pattern, the route's payload or the schema (declare-intents)                                                        |
| The admission, or its `observation` or `intent` event | `accepted`, `duplicate`, `ignored`, `rejected` with a reason, or `unconfirmed`                                   | `duplicate` means an interaction key repeated. `inbox-full` means 32 intents or 256 KiB of payloads are open                |
| The inbox entry                                       | `pending` with `waiting.reason`, `leased`, `retry-scheduled`, or `failed` or `interrupted` with `error.code`     | Read the waiting reason below. `failed` keeps the handler's thrown value as `error.cause`                                   |
| Nothing in the inbox and no effect                    | The intent ended: an `intent acknowledged`, `intent rejected`, `intent expired` or `intent cancelled` event      | A handler returned without committing, or a deadline was shorter than the wait                                              |

### Read the waiting reason

Use this when the inbox entry is `pending` and you need to know which rule holds it. The entry carries `waiting: { reason, consumers }`. `reason` names the rule, and `consumers` lists the `{ id, name }` of the consumers it is about.

| Reason                                 | Meaning                                                            | Usual cause                                                                               |
| -------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `no-consumer`                          | No consumer of this name matches                                   | The owning screen is not mounted, or its `match` refuses the payload                      |
| `ambiguous-consumer`                   | Two or more consumers match                                        | Two primary consumers without disjoint `match`, or the same screen mounted twice          |
| `consumer-not-ready`                   | The one owner is not ready                                         | `ready` captured once as a value, or no `refresh()` when its inputs changed               |
| `selection-error` or `readiness-error` | A `match` or a `ready` threw                                       | A getter that reads state not yet loaded                                                  |
| `identity-restoring`                   | An account-bound intent waits for the identity to settle           | The identity store never leaves `restoring`, or never notifies                            |
| `authentication`                       | It waits for someone to sign in                                    | Expected while signed out                                                                 |
| `account-mismatch`                     | It is bound to another account than the one signed in              | Expected: the user must sign in to that account                                           |
| `capacity`                             | Another handler holds the one execution slot                       | A handler awaiting a dialog or an unbounded request. The snapshot shows `running.blocked` |
| `storage`                              | The last write is unconfirmed, so a persistent intent cannot lease | A failing storage: read `junction.storage.status`                                         |

### Read the snapshot for a devtools panel

Use this when a devtools panel or a debug screen shows what Junction holds right now.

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

- `junction.diagnostics` is an observable value. `get()` computes a frozen snapshot on the first read after a change.
- `subscribe` notifies once per microtask, however many changes that microtask held.
- Consumer names make this list readable. Every registration takes the `name` option.

### Narrow events by type

Use this when a reporter or a devtools panel acts on particular diagnostic events.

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

- `event.type` is one of 31 strings, and narrowing it types `event.context`.
- Read [the event table](references/events.md) for every type and its context.

### Send diagnostics, never the inbox, to remote logs

Use this when deciding what a crash reporter or a remote log may receive.

| What                                      | What it carries                                                                           | Where it may go                  |
| ----------------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------- |
| Diagnostic events                         | Reasons, codes, counts and ids. Never a payload, a URL, an account id or a provider error | A crash reporter or a remote log |
| The diagnostics snapshot                  | The same, and an error's code and message, never its `cause`                              | A crash reporter or a remote log |
| The inbox                                 | Payloads: whatever the link carried                                                       | The device only                  |
| `source(key).status` and `storage.status` | Each error's `cause`, which can hold the provider's error                                 | The device only                  |

## Common Mistakes

### HIGH: Debugging the router before the source

Wrong:

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { linking } from "@priemskiyyy/junction-react-native";
import { Linking } from "react-native";
import { z } from "zod";

export const app = new Junction({
  intents: {
    openDocument: intent(z.object({ documentId: z.string().min(1) })),
  },
  sources: { links: linking({ sdk: Linking }) },
  routes: ({ from }) => ({
    documentLink: from.links.url({
      url: "https://app.example.com/documents/:documentId",
      intent: "openDocument",
      payload: ({ params }) => ({ documentId: params.documentId }),
    }),
    anyDocumentLink: from.links.event({
      intent: "openDocument",
      match: ({ url }) => url.includes("/documents/"),
      payload: ({ url }) => ({ documentId: url.split("/").at(-1) }),
    }),
  }),
});
```

Correct:

```ts
import { junction } from "src/junction";

export const stopTracingLinks = junction.diagnostics.events.subscribe(
  (event) => {
    if (event.source?.name !== "links") {
      return;
    }

    console.debug(`[links] ${event.type}`, event.context ?? "");
  },
);
```

With no `observation` or `intent` event at all after the tap, the operating system or the provider never delivered the link, and no route change helps: a looser route only makes every input both routes accept `rejected` as `ambiguous-route`. A source status of `attached` says only that the listener is installed. Source: docs/native-configuration.md.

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

Inbox entries hold payloads, which carry whatever the link carried: document ids, invitation tokens, account ids. The snapshot's `intents` carry only the id, name, state, attempts and waiting reason. Source: docs/diagnostics.md#what-it-never-carries.

### MEDIUM: Subscribing to events after `start()`

Events are delivered as they happen and never replayed. A listener subscribed after `start()` misses the launch read, the hydration and the launch link's admission. Subscribe before `start()` in development, or read the snapshot. Source: src/types/JunctionDiagnostics.ts.

### MEDIUM: Reading diagnostics from `match` or `ready`

A getter that consults the snapshot changes its answer when its own intent is leased. With a refresh on every diagnostics change, it leases that intent again without end. Diagnostics are for people and logs. Source: docs/consumers.md#getters-are-not-reactive.

### MEDIUM: Throwing from a diagnostics listener

A listener that throws stops neither the other listeners nor Junction. Its error is rethrown in a microtask as an uncaught error, once per event, into the app's global error handler and crash reporting. Catch inside reporting code. Source: docs/diagnostics.md#events.

## Completion

- One row of the triage table names the cause: native delivery, source status, routing, admission, waiting reason or outcome. If no row fits, subscribe to `junction.diagnostics.events` before `start()`, reproduce the tap and read the timeline.
- A grep finds the development subscription to `junction.diagnostics.events` running before `junction.start()`. If it runs after, move it into the bootstrap module above the `start()` call.
- A grep of reporters and loggers finds no `junction.inbox`, payload or status `cause` sent off the device. If one does, send `junction.diagnostics` data instead.

## References

- Read [the event table](references/events.md) when writing a devtools panel or a reporter that acts on event types.
