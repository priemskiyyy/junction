---
name: persist-intents
description: "Use when a Junction (@priemskiyyy/junction) intent must survive the app being killed while it waits, such as a notification pressed while signed out: intent(schema, { persist: { schema } }), the storage option and the InboxStorage contract (read, replace(snapshot, { id }), dispose), writing a storage over MMKV, AsyncStorage or another key-value store, durability committed versus unconfirmed, junction.storage.status, flush() and reset(), what a restart restores (waiting, interrupted PROCESS_RESTARTED, quarantined), the timeout.storage bound, and testInboxStorage. Not for keeping app state, which Junction never stores."
metadata:
  purpose: "Teach which intents to persist and how a storage must behave, so a restart restores waiting intents, never replays an effect that may have happened, and never starts empty over a snapshot it could not read."
  type: core
  library: "@priemskiyyy/junction"
  library_version: "0.1.0"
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

A persistent intent without `storage` throws `INVALID_CONFIGURATION`. Memory intents, `showAnnouncement` here, never touch storage. Silo (`@priemskiyyy/junction-silo`) will provide a storage over MMKV or AsyncStorage; until it is published, write one as above.

## Core Patterns

### Give `persist.schema` the payload back unchanged

`persist.schema` validates a stored payload when it comes back from storage. It must accept the canonical payload and return it unchanged: an admission it would refuse or change (a schema that strips a field, defaults a missing one or rewrites a value) is rejected as `invalid-payload` at once, not after a restart. Reusing the intent's own schema works when that schema does not transform; with a `transform`, write a schema of the output.

### Honour the storage contract

- `read()` returns the stored snapshot, or `undefined` or `null` for none, as a value or a promise. A throw or a rejection is a failed read, never an empty inbox: return `undefined` only for a key that is truly missing.
- `replace(snapshot, { id })` replaces the whole snapshot atomically, so a crash leaves the old one or the new one. A rejection may still have committed. `id` stays the same when the same snapshot is retried.
- `dispose()`, optional, is called once when the Junction is disposed and no call is in flight.
- Store the snapshot as it is, plain JSON. Junction serializes and coalesces writes; only one Junction may write to one storage, which is documented, not detected.

### Read durability where it matters

```ts
import { app } from "src/app";

const admission = await app.dispatch("openMention", { mentionId: "m-1" });

if (admission.status === "accepted" && admission.durability === "committed") {
  console.log("Survives a restart", admission.intent.id);
}

if (admission.status === "unconfirmed") {
  console.warn("The write failed and may still have committed");
}
```

A persistent admission answers `accepted` with `durability: "committed"` once the write holding it landed, and `unconfirmed` when that write failed. A persistent handler runs only after its lease write committed. A settlement is final in memory at once, and its write follows.

While the last write is unconfirmed, persistent intents wait as `storage` instead of leasing; memory intents run. `junction.storage.flush()` writes every change so far and retries a failed write (never a handler), and resolves the storage status.

### Watch the storage status

`junction.storage.status` is an observable value: `none` without a storage, `idle` before `start()`, `hydrating` while it reads, `ready` with `durability` (`committed`, `pending` or `unconfirmed`), `blocked` with its error, and `disposed`.

```ts
import { app } from "src/app";

export const watchStorage = (onBlocked: (code: string) => void) =>
  app.storage.status.subscribe(() => {
    const status = app.storage.status.get();

    if (status.state === "blocked") {
      onBlocked(status.error.code);
    }
  });
```

A failed read (`STORAGE_READ_FAILED`), a corrupt snapshot (`STORAGE_CORRUPT`) or one from a newer version (`STORAGE_VERSION_UNSUPPORTED`) blocks the storage instead of starting empty. While blocked, persistent admissions are rejected as `storage-unavailable` (`retryable: true`) and memory intents run. `junction.storage.reset()` replaces the stored inbox with an empty one and resumes. Call it only as a deliberate decision: the stored intents are lost.

### Expect a restart to restore, never replay

`start()` reads the storage while sources attach; what arrives meanwhile is admitted after the stored inbox.

- A waiting intent comes back waiting, with its id, payload, account and deadline.
- An intent whose lease was stored comes back `interrupted` with `PROCESS_RESTARTED`: its effect may have happened, so it waits for your `junction.retry(id)` or `cancel(id)`.
- An intent of another `version`, or a payload `persist.schema` refuses, is quarantined with an `intent quarantined` diagnostic, and a replay of its occurrence answers `duplicate`.
- Deadlines survive unchanged; a clock set back since the last write extends none.

No ordering of local storage and arbitrary effects gives exactly-once side effects. Where an effect must not happen twice, make it idempotent.

### Bound every call

Every read and write has the bound `timeout.storage`, 10 000 ms by default; `dispose()` has none, and runs only once nothing is in flight. A read past it blocks the storage, so a storage that never answers cannot hold every launch link back; a write past it counts as failed, and stays the one write in flight so a newer snapshot never lands before an older one.

### Hold a storage to the contract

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

`testInboxStorage` registers vitest tests that run real Junctions over the storage and restart them over the same backend. `reopen` returns another storage over that backend, as a restarted app opens it. To test how your app behaves when writes hold or fail, use `createMockStorage` (test-intents).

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

Writing intents to separate keys, or appending, breaks the atomicity the contract requires: a crash between two writes leaves part of the old snapshot beside part of the new, and the ledger that marks settled occurrences no longer matches the intents. Replace the whole snapshot under one key in one write. Source: src/types/InboxStorage.ts.

### HIGH: Retrying an interrupted intent automatically

A loop that calls `junction.retry()` on every `PROCESS_RESTARTED` entry at startup replays effects that may already have happened, the double payment or double message persistence exists to prevent. Retry only intents whose effect is idempotent, or ask the user. Source: docs/persistence.md#what-a-restart-restores.

### HIGH: A `persist.schema` that transforms

A `persist.schema` that changes the canonical payload (a `transform` that rewrites a value, a `.default()` for a key the payload lacks, an object schema that strips a field the intent's schema produces) rejects those admissions as `invalid-payload`. A default or transform that leaves the payload unchanged passes. Source: src/utils/internal/routes/prepareIntent.ts.

### MEDIUM: Calling `reset()` on every blocked status

Resetting automatically turns a transient read failure into the permanent loss of every stored intent. Report the block, and reset after a decision or once the stored intents are known to be expendable. Source: src/utils/Junction.ts.

### MEDIUM: Persisting every intent

A persistent intent cannot run until its lease write commits, and waits as `storage` while writes fail. Persist the ones whose loss a user would notice: those that wait for sign-in, an account or a screen. Source: docs/persistence.md#when-it-is-written.

## Completion

- Every persistent intent has `persist.schema` that returns the payload unchanged, and the Junction has a `storage`.
- `testInboxStorage` passes for a storage you wrote.
- After killing the app with a waiting persistent intent, the next launch's `junction.inbox.get()` holds it with the same id.
- The UI or logging reacts to `junction.storage.status` reaching `blocked`, and nothing resets it automatically.
