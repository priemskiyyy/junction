---
name: persist-intents
description: "Use when a Junction intent must survive the app being killed while it waits with @priemskiyyy/junction, such as a notification pressed while signed out: choose which intents persist, write a storage over MMKV, AsyncStorage or another key-value store, tell whether an admission is durable, react when the storage is blocked, restore intents after a restart without replaying effects, and test a storage. Not for keeping app state, which Junction never stores."
metadata:
  purpose: "Teach which intents to persist and how a storage must behave, so a restart restores waiting intents, never replays an effect that may have happened, and never starts empty over a snapshot it could not read."
  type: core
  library: "@priemskiyyy/junction"
  library_version: "0.1.1"
sources:
  - src/utils/internal/storage/StorageWriter.ts
  - src/types/InboxStorage.ts
  - src/types/StorageStatus.ts
  - src/utils/Junction.ts
  - src/testing/testInboxStorage.ts
  - priemskiyyy/junction:docs/persistence.md
  - priemskiyyy/junction:docs/writing-a-storage.md
requires:
  - junction-runtime
---

# Persisting intents

Read junction-runtime first.

## Rules

- Persist only the intents whose loss a user would notice, such as those waiting for sign-in, an account or a screen (see MEDIUM: Persisting every intent).
- Give `persist.schema` a schema that returns the payload unchanged (see Give `persist.schema` the payload back unchanged).
- Let a failed read throw, and replace the whole snapshot in one write (see Honour the storage contract).
- Watch `junction.storage.status` for `blocked`, and reset only after a decision (see Watch the storage status).
- Never retry a `PROCESS_RESTARTED` intent automatically unless its effect is idempotent (see Expect a restart to restore, never replay).
- Hold a storage you wrote to `testInboxStorage` (see Hold a storage to the contract).

By default the inbox lives in memory, which is enough for an entry point handled within seconds. Persist an intent when it may wait long enough for the operating system to end the app: a mention pressed while signed out, a link that waits for an account switch. Persistence is chosen per intent, over one `storage` for the Junction.

## Setup

```ts
// src/storage.ts
import type { InboxStorage } from "@priemskiyyy/junction";
import { keyValue } from "src/keyValue";

const KEY = "junction.inbox";

export const storage: InboxStorage = {
  read: () => {
    const text = keyValue.getString(KEY);

    if (text === undefined) {
      return undefined;
    }

    return JSON.parse(text);
  },
  replace: (snapshot) => keyValue.set(KEY, JSON.stringify(snapshot)),
};
```

```ts
// src/app.ts
import { intent, Junction } from "@priemskiyyy/junction";
import { z } from "zod";
import { identity } from "src/identity";
import { storage } from "src/storage";

const OpenMention = z.object({ mentionId: z.string().min(1) });

export const app = new Junction({
  intents: {
    openMention: intent(OpenMention, {
      account: true,
      expires: { in: 24 * 60 * 60_000 },
      persist: { schema: OpenMention },
    }),
    showAnnouncement: intent(z.object({ announcementId: z.string() })),
  },
  identity,
  storage,
});
```

- A persistent intent without `storage` throws `INVALID_CONFIGURATION`.
- Memory intents, `showAnnouncement` here, never touch storage.
- Silo (`@priemskiyyy/junction-silo`) will provide a storage over MMKV or AsyncStorage. Until it is published, write one as above.

## Core Patterns

### Give `persist.schema` the payload back unchanged

Use this when declaring `persist` on an intent.

```ts
import { intent } from "@priemskiyyy/junction";
import { z } from "zod";

const OpenMention = z.object({ mentionId: z.string().min(1) });

export const openMention = intent(OpenMention, {
  persist: { schema: OpenMention },
});
```

- `persist.schema` validates a stored payload when it comes back from storage.
- It must accept the canonical payload and return it unchanged. An admission it would refuse or change is rejected as `invalid-payload` at once, not after a restart: a schema that strips a field, defaults a missing one or rewrites a value.
- Reusing the intent's own schema works when that schema does not transform. With a `transform`, write a schema of the output.

### Honour the storage contract

Use this when writing an `InboxStorage` over your own key-value store, as in the setup.

| Member                      | Contract                                                                                |
| --------------------------- | --------------------------------------------------------------------------------------- |
| `read()`                    | Returns the stored snapshot, or `undefined` or `null` for none, as a value or a promise |
| `replace(snapshot, { id })` | Replaces the whole snapshot atomically, so a crash leaves the old one or the new one    |
| `dispose()`                 | Optional. Called once when the Junction is disposed and no call is in flight            |

- A throw or a rejection from `read()` is a failed read, never an empty inbox: return `undefined` only for a key that is truly missing.
- A rejected `replace` may still have committed. `id` stays the same when the same snapshot is retried.
- Store the snapshot as it is, plain JSON. Junction serializes and coalesces writes.
- Only one Junction may write to one storage, which is documented, not detected.

### Read durability where it matters

Use this when the caller of `dispatch()` needs to know whether a persistent intent will survive a restart.

```ts
import { app } from "src/app";
import { assertNever } from "src/assertNever";

export const openMention = async (mentionId: string) => {
  const admission = await app.dispatch("openMention", { mentionId });

  if (admission.status === "accepted" || admission.status === "duplicate") {
    console.log("Stored with durability", admission.durability);

    return;
  }

  if (admission.status === "unconfirmed") {
    console.warn("The write failed and may still have committed");

    return;
  }

  if (admission.status === "rejected") {
    console.warn("Refused", admission.reason, admission.issues);

    return;
  }

  if (admission.status === "ignored") {
    return;
  }

  return assertNever(admission);
};
```

- A persistent admission answers `accepted` with `durability: "committed"` once the write holding it landed, and `unconfirmed` when that write failed. A `duplicate` waits for the storage the same way. `dispatch()` skips routing, so it never answers `ignored`. `assertNever` comes from junction-runtime's setup.
- A persistent handler runs only after its lease write committed. A settlement is final in memory at once, and its write follows.
- While the last write is unconfirmed, persistent intents wait as `storage` instead of leasing; memory intents run.
- `junction.storage.flush()` writes every change so far and retries a failed write, never a handler, and resolves the storage status.

### Watch the storage status

Use this when the UI or logging must know that the stored inbox could not be read.

```ts
import { app } from "src/app";

export const watchStorage = (onBlocked: (code: string) => void) => {
  const reportBlocked = () => {
    const status = app.storage.status.get();

    if (status.state === "blocked") {
      onBlocked(status.error.code);
    }
  };

  reportBlocked();

  return app.storage.status.subscribe(reportBlocked);
};
```

`subscribe` never calls its listener at once, so `watchStorage` reads the status first and again on every change.

`junction.storage.status` is an observable value:

| `state`     | Meaning                                                               |
| ----------- | --------------------------------------------------------------------- |
| `none`      | The Junction has no storage                                           |
| `idle`      | Before `start()`                                                      |
| `hydrating` | Reading the stored inbox                                              |
| `ready`     | Restored; `durability` is `committed`, `pending` or `unconfirmed`     |
| `blocked`   | The stored inbox could not be read or trusted; `error` holds the code |
| `disposed`  | The Junction was disposed                                             |

What blocks the storage, instead of starting empty:

| Error code                    | Cause                                   |
| ----------------------------- | --------------------------------------- |
| `STORAGE_READ_FAILED`         | The read threw or rejected              |
| `STORAGE_CORRUPT`             | The snapshot is corrupt                 |
| `STORAGE_VERSION_UNSUPPORTED` | The snapshot comes from a newer version |

- While blocked, persistent admissions are rejected as `storage-unavailable` with `retryable: true`, and memory intents run.
- `junction.storage.reset()` replaces the stored inbox with an empty one and resumes. Call it only as a deliberate decision: the stored intents are lost.

### Expect a restart to restore, never replay

Use this when deciding what the app does with intents that come back after a restart.

```ts
import { app } from "src/app";

export const restartedIntents = () =>
  app.inbox
    .get()
    .filter(
      (entry) =>
        entry.state === "interrupted" &&
        entry.error.code === "PROCESS_RESTARTED",
    );
```

`start()` reads the storage while sources attach; what arrives meanwhile is admitted after the stored inbox.

| A stored intent that was                                    | Comes back                                                                                                               |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Waiting                                                     | Waiting, with its id, payload, account and deadline                                                                      |
| Leased                                                      | Interrupted with `PROCESS_RESTARTED`: its effect may have happened, so it waits for `junction.retry(id)` or `cancel(id)` |
| Of another `version`, or a payload `persist.schema` refuses | Quarantined, with an `intent quarantined` diagnostic; a replay of its occurrence answers `duplicate`                     |

- Deadlines survive unchanged; a clock set back since the last write extends none.
- No ordering of local storage and arbitrary effects gives exactly-once side effects. Where an effect must not happen twice, make it idempotent.

### Bound every call

Use this when a storage may be slow or never answer.

| Call        | Bound                                                                |
| ----------- | -------------------------------------------------------------------- |
| Every read  | `timeout.storage`, 10 000 ms by default; past it, the storage blocks |
| Every write | `timeout.storage`; past it, the write counts as failed               |
| `dispose()` | None; it runs only once nothing is in flight                         |

- A blocked read means a storage that never answers cannot hold every launch link back.
- A write past its bound stays the one write in flight, so a newer snapshot never lands before an older one.

### Hold a storage to the contract

Use this when you wrote an `InboxStorage` of your own.

```ts
import type { InboxStorage } from "@priemskiyyy/junction";
import { testInboxStorage } from "@priemskiyyy/junction/testing";

const createMapStorage = (backend: Map<string, string>): InboxStorage => ({
  read: () => {
    const text = backend.get("junction");

    return text === undefined ? undefined : JSON.parse(text);
  },
  replace: (snapshot) => {
    backend.set("junction", JSON.stringify(snapshot));
  },
});

testInboxStorage({
  name: "map",
  createFixture: () => {
    const backend = new Map<string, string>();

    return {
      storage: createMapStorage(backend),
      reopen: () => createMapStorage(backend),
    };
  },
});
```

- `testInboxStorage` registers vitest tests that run real Junctions over the storage and restart them over the same backend.
- `reopen` returns another storage over that backend, as a restarted app opens it.
- To test how your app behaves when writes hold or fail, use `createMockStorage` (test-intents).

## Common Mistakes

### CRITICAL: Treating a failed read as an empty inbox

Wrong:

```ts
import type { InboxStorage } from "@priemskiyyy/junction";
import { keyValue } from "src/keyValue";

export const storage: InboxStorage = {
  read: () => {
    try {
      return JSON.parse(keyValue.getString("junction.inbox") ?? "null");
    } catch {
      return undefined;
    }
  },
  replace: (snapshot) =>
    keyValue.set("junction.inbox", JSON.stringify(snapshot)),
};
```

Correct:

```ts
import type { InboxStorage } from "@priemskiyyy/junction";
import { keyValue } from "src/keyValue";

export const storage: InboxStorage = {
  read: () => {
    const text = keyValue.getString("junction.inbox");

    return text === undefined ? undefined : JSON.parse(text);
  },
  replace: (snapshot) =>
    keyValue.set("junction.inbox", JSON.stringify(snapshot)),
};
```

Swallowing the error makes Junction start empty and overwrite the snapshot it could not read on its first write, losing every stored intent. Let the throw through: the storage blocks, memory intents keep running, and `reset()` stays your decision. Source: docs/writing-a-storage.md#the-contract.

### HIGH: A `replace` that writes in pieces

Wrong:

```ts
import type { InboxSnapshot } from "@priemskiyyy/junction";
import { keyValue } from "src/keyValue";

export const replace = (snapshot: InboxSnapshot) => {
  keyValue.set("junction.intents", JSON.stringify(snapshot.intents));
  keyValue.set("junction.ledger", JSON.stringify(snapshot.ledger));
};
```

Correct:

```ts
import type { InboxSnapshot } from "@priemskiyyy/junction";
import { keyValue } from "src/keyValue";

export const replace = (snapshot: InboxSnapshot) =>
  keyValue.set("junction.inbox", JSON.stringify(snapshot));
```

Separate keys, or appending, break the atomicity the contract requires: a crash between two writes leaves part of the old snapshot beside part of the new, and the ledger that marks settled occurrences no longer matches the intents. Source: src/types/InboxStorage.ts.

### HIGH: Retrying an interrupted intent automatically

Wrong:

```ts
import { app } from "src/app";

export const retryRestarted = async () => {
  for (const entry of app.inbox.get()) {
    if (entry.state === "interrupted") {
      await app.retry(entry.id);
    }
  }
};
```

Correct:

```ts
import { app } from "src/app";

export const restartedIntents = () =>
  app.inbox
    .get()
    .filter(
      (entry) =>
        entry.state === "interrupted" &&
        entry.error.code === "PROCESS_RESTARTED",
    );
```

Retrying every `PROCESS_RESTARTED` entry at startup replays effects that may already have happened, the double payment or double message persistence exists to prevent. Show these entries and let the user retry with `app.retry(entry.id)`, or retry automatically only an intent whose effect is idempotent. Source: docs/persistence.md#what-a-restart-restores.

### HIGH: A `persist.schema` that transforms

Wrong:

```ts
import { intent } from "@priemskiyyy/junction";
import { z } from "zod";

const OpenMention = z.object({ mentionId: z.string().min(1) });

export const openMention = intent(OpenMention, {
  persist: {
    schema: OpenMention.transform(({ mentionId }) => ({
      mentionId: mentionId.toLowerCase(),
    })),
  },
});
```

Correct:

```ts
import { intent } from "@priemskiyyy/junction";
import { z } from "zod";

const OpenMention = z.object({ mentionId: z.string().min(1) });

export const openMention = intent(OpenMention, {
  persist: { schema: OpenMention },
});
```

A `persist.schema` that changes the canonical payload rejects those admissions as `invalid-payload`: a `transform` that rewrites a value, as here, a `.default()` for a key the payload lacks, or an object schema that strips a field the intent's schema produces. A default or transform that leaves the payload unchanged passes. Source: src/utils/internal/routes/prepareIntent.ts.

### MEDIUM: Calling `reset()` on every blocked status

Resetting automatically turns a transient read failure into the permanent loss of every stored intent. Report the block, and reset after a decision or once the stored intents are known to be expendable. Source: src/utils/Junction.ts.

### MEDIUM: Persisting every intent

A persistent intent cannot run until its lease write commits, and waits as `storage` while writes fail. Persist the ones whose loss a user would notice: those that wait for sign-in, an account or a screen. Source: docs/persistence.md#when-it-is-written.

## Completion

- Every persistent intent has a `persist.schema` that returns the payload unchanged, and the Junction has a `storage`. If an admission is rejected as `invalid-payload` only with `persist`, make `persist.schema` accept the intent's output as it is.
- `testInboxStorage` passes for a storage you wrote. If it fails, fix the contract rule its failing test names.
- After killing the app with a waiting persistent intent, the next launch's `junction.inbox.get()` holds it with the same id. If it is gone, check that `read()` returns what `replace` wrote and that the intent declares `persist`.
- The UI or logging reacts to `junction.storage.status` reaching `blocked`, and a search finds no automatic `reset()`. If one exists, replace it with a report and a deliberate reset.
