---
name: bind-accounts
description: "Use when a Junction intent belongs to one signed-in account with @priemskiyyy/junction, such as a link or notification for one user's workspace or mention: tell Junction who is signed in, bind an intent to the account a link names, keep it waiting until that account signs in, authorize in the handler, survive sign-in, sign-out and account switches, and clear the leaving account's intents at sign-out. Not for intents that only need someone signed in, which is readiness (consume-intents)."
metadata:
  purpose: "Teach account-bound intents: the app supplies a read-only identity store, the account in a link is a target and never authority, an intent runs only while its account is signed in, and every identity change invalidates the running attempt."
  type: core
  library: "@priemskiyyy/junction"
  library_version: "0.1.2"
sources:
  - src/utils/internal/identity/IdentityBinding.ts
  - src/utils/internal/inbox/getBinding.ts
  - src/utils/internal/routes/prepareIntent.ts
  - src/types/JunctionIdentity.ts
  - src/types/IntentOptions.ts
  - priemskiyyy/junction:docs/identity.md
  - priemskiyyy/junction:docs/security.md
requires:
  - declare-intents
  - consume-intents
---

# Account-bound intents

Read declare-intents and consume-intents first.

## Rules

- Give the Junction an `identity` store that reports `restoring` until the app knows who is signed in (see Report restoring until the app knows).
- Make the store's `subscribe` fire on every sign-in, sign-out and switch (see HIGH: An identity store that never notifies).
- Declare `account` on every intent about one account, never a `match` that checks it (see Bind to the account the payload targets).
- Treat the account in a link as a target: never sign in or switch accounts because of it (see CRITICAL: Signing in or switching accounts because a link names one).
- Authorize in the handler with `execution.account.id`, and guard every effect after an `await` with `commit` (see Authorize in the handler, with the attempt's account).
- Cancel the leaving account's intents at sign-out (see Cancel the leaving account's intents at sign-out).

Some intents are about one account: open a document in Ada's workspace, show Grace's mention. Declared account-bound, such an intent runs only while its account is signed in, and Junction never switches accounts to run it. An intent that only needs someone signed in is not account-bound: that is readiness, `ready: () => isSignedIn()`.

## Setup

```ts
// src/identity.ts
import type { JunctionIdentity, ObservableValue } from "@priemskiyyy/junction";
import { authStore } from "src/auth";

export const identity = {
  get: () => {
    const auth = authStore.get();

    if (auth.state === "loading") {
      return { status: "restoring" };
    }

    if (auth.user === null) {
      return { status: "anonymous" };
    }

    return { status: "authenticated", account: { id: auth.user.id } };
  },
  subscribe: authStore.subscribe,
} satisfies ObservableValue<JunctionIdentity>;
```

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { linking } from "@priemskiyyy/junction-react-native";
import { Linking } from "react-native";
import { z } from "zod";
import { identity } from "src/identity";

export const app = new Junction({
  intents: {
    openMention: intent(
      z.object({
        mentionId: z.string().min(1),
        accountId: z.string().min(1).optional(),
      }),
      { account: ({ accountId }) => accountId },
    ),
    openInbox: intent(z.object({}), { account: true }),
  },
  identity,
  sources: { links: linking({ sdk: Linking }) },
  routes: ({ from }) => ({
    mention: from.links.url({
      url: "https://app.example.com/mentions/:mentionId",
      intent: "openMention",
      payload: ({ params, query }) => ({
        mentionId: params.mentionId,
        accountId: query.single("account"),
      }),
    }),
  }),
});
```

- `identity` is required once any intent is account-bound; TypeScript refuses the Junction without it.
- `start()` subscribes to the store, then reads it, before any source attaches.
- A `get()` that throws, a status Junction does not know, or an authenticated `account.id` that is not a string, reads as `restoring`. Account-bound intents then wait instead of running for a guess.

## Core Patterns

### Report restoring until the app knows

Use this when writing the identity store over your auth state, as in the setup.

| `status`        | Report it when                                       |
| --------------- | ---------------------------------------------------- |
| `restoring`     | The app has not decided yet who is signed in         |
| `anonymous`     | Nobody is signed in                                  |
| `authenticated` | Someone is signed in; `account` holds their `{ id }` |

- `subscribe` must call its listener on every change. Junction reads `get()` at `start()`, when that listener fires, and again when an intent is admitted and at each guard of an attempt, so your own older listener can dispatch for the account that came. Nothing else wakes an intent that waits.
- Junction compares the status and the account id, so returning a new object for the same account is not a change.

### Bind to the account the payload targets

Use this when an intent is about one account, as `openMention` and `openInbox` are in the setup.

- `account: (payload) => payload.accountId` binds the intent to the account the payload names. The selector's answer comes from outside, so it must be a string of 1 to 160 characters or `undefined`; anything else refuses the intent as `invalid-payload`.
- Without a target (the selector answers `undefined`, or `account: true`), the intent binds to the account signed in when it is accepted. While nobody is signed in, it stays unbound and binds to whoever is signed in at its first attempt.
- A bound intent never rebinds, and a retry keeps its account.
- The account in a link is a target, not authority: it says whose intent this is and never signs anyone in.

Until its account is signed in, the intent waits, and no ready consumer, fallbacks included, can run it for another account:

| Waiting reason       | Why                                            |
| -------------------- | ---------------------------------------------- |
| `identity-restoring` | The identity store still reports `restoring`   |
| `authentication`     | Nobody is signed in                            |
| `account-mismatch`   | Another account than the intent's is signed in |

Every inbox entry's `binding` shows which case applies:

| `binding`                            | Meaning                       |
| ------------------------------------ | ----------------------------- |
| `{ kind: "public" }`                 | The intent runs for anyone    |
| `{ kind: "unbound" }`                | It binds at its first attempt |
| `{ kind: "bound", account: { id } }` | It runs only for that account |

### Authorize in the handler, with the attempt's account

Use this when the handler calls an API on behalf of the account the intent belongs to.

```ts
import { junction } from "src/junction";
import { navigation } from "src/navigation";

junction.subscribe(
  "openComment",
  async ({ commentId }, { account, signal, reject, commit }) => {
    const response = await fetch(`/api/comments/${commentId}/access`, {
      headers: { "x-account": account.id },
      signal,
    });

    if (!response.ok) {
      return reject("not-authorized");
    }

    return commit(() => navigation.navigate("Comment", { commentId }));
  },
);
```

- For an account-bound intent, `execution.account` is `{ id }`, typed non-null, and fixed for the attempt.
- Binding decides whose intent it is; whether that account may see the resource is still your API's decision.
- Any change of status or account invalidates the running attempt at once with `IDENTITY_CHANGED`, public intents included. Signing out and back in to the same account passes through `anonymous`, so an attempt never finishes under a session it did not start in.
- Guard every effect after an `await` with `commit` or `assertCurrent()`.

### Cancel the leaving account's intents at sign-out

Use this when a device can be shared between accounts.

```ts
import { junction } from "src/junction";

export const cancelIntentsOf = async (accountId: string) => {
  for (const entry of junction.inbox.get()) {
    if (
      entry.binding.kind === "bound" &&
      entry.binding.account.id === accountId
    ) {
      await junction.cancel(entry.id);
    }
  }
};
```

- Bound intents stay bound until they expire, waiting as `account-mismatch` while someone else is signed in.
- On a shared device, cancel the ones bound to the account that left.
- A running one answers `requested` and ends cancelled once its handler settles. An effect it already committed is acknowledged instead.
- A `refused` answer means the intent already ended or the Junction is not running, so nothing is left to cancel and the loop goes on.

## Common Mistakes

### CRITICAL: Signing in or switching accounts because a link names one

Wrong:

```ts
import { authStore } from "src/auth";
import { junction } from "src/junction";
import { navigation } from "src/navigation";

junction.subscribe("openComment", ({ commentId, accountId }, { commit }) =>
  commit(() => {
    if (accountId !== undefined) {
      authStore.set({ state: "ready", user: { id: accountId } });
    }

    navigation.navigate("Comment", { commentId });
  }),
);
```

Correct:

```ts
import { intent } from "@priemskiyyy/junction";
import { z } from "zod";

export const openComment = intent(
  z.object({
    commentId: z.string().min(1),
    accountId: z.string().min(1).optional(),
  }),
  { account: ({ accountId }) => accountId },
);
```

Anyone can write a link naming any account. Declared account-bound, the intent waits as `account-mismatch` until the user signs in to that account themselves; show the waiting entry if you want to prompt them. Source: docs/security.md#accounts.

### HIGH: Checking the account in `match`

Wrong:

```ts
import { intent } from "@priemskiyyy/junction";
import { z } from "zod";
import { authStore } from "src/auth";

export const openMention = intent(
  z.object({ mentionId: z.string(), accountId: z.string() }),
);

export const ownsMention = ({ accountId }: { accountId: string }) => {
  const auth = authStore.get();

  return auth.state === "ready" && auth.user?.id === accountId;
};
```

Correct:

```ts
import { intent } from "@priemskiyyy/junction";
import { z } from "zod";

export const openMention = intent(
  z.object({ mentionId: z.string(), accountId: z.string() }),
  { account: ({ accountId }) => accountId },
);
```

With `match: ownsMention`, another account's payload only makes this consumer not the owner: a fallback that matches still runs it for the wrong account, and a retry or a second screen can too. The binding holds for every consumer and every attempt. Source: docs/identity.md#binding.

### HIGH: An identity store that never notifies

Wrong:

```ts
import type { JunctionIdentity, ObservableValue } from "@priemskiyyy/junction";
import { authStore } from "src/auth";

export const identity = {
  get: () => {
    const auth = authStore.get();

    if (auth.state === "loading") {
      return { status: "restoring" };
    }

    if (auth.user === null) {
      return { status: "anonymous" };
    }

    return { status: "authenticated", account: { id: auth.user.id } };
  },
  subscribe: () => () => {},
} satisfies ObservableValue<JunctionIdentity>;
```

Correct: the setup's store, whose `subscribe` is the auth store's own change event.

```ts
import type { JunctionIdentity, ObservableValue } from "@priemskiyyy/junction";
import { authStore } from "src/auth";

export const identity = {
  get: () => {
    const auth = authStore.get();

    if (auth.state === "loading") {
      return { status: "restoring" };
    }

    if (auth.user === null) {
      return { status: "anonymous" };
    }

    return { status: "authenticated", account: { id: auth.user.id } };
  },
  subscribe: authStore.subscribe,
} satisfies ObservableValue<JunctionIdentity>;
```

A no-op `subscribe` compiles, but no sign-in or sign-out then reaches Junction when it happens. If the session was still loading at `start()`, account-bound intents wait as `identity-restoring` until something else, such as another intent, makes Junction read the store again. Source: src/utils/internal/identity/IdentityBinding.ts.

### MEDIUM: Reporting `anonymous` while the session restores

Reporting `anonymous` and then `authenticated` at startup is an identity change. It invalidates whatever attempt is running at that moment with `IDENTITY_CHANGED`, public intents included, and untargeted intents accepted meanwhile stay unbound. Report `restoring` until the app knows. Source: docs/identity.md#the-identity-store.

### MEDIUM: Leaving another account's intents on a shared device

Bound intents keep their payloads in the inbox, and persistent ones in storage, until they expire. Cancel the leaving account's intents at sign-out. Source: docs/identity.md#signing-out.

## Completion

- Searching the intents finds `account` on every intent about one account, and the Junction has an `identity`. If an intent checks the account in `match` instead, move the check to `account`.
- Signing in, signing out and switching accounts each call the identity store's listener. If one does not, subscribe to the auth store's real change event.
- A link for account B while A is signed in shows in `junction.inbox.get()` as `pending` with `waiting.reason === "account-mismatch"`, and runs once B signs in. If it runs for A, the intent is missing `account`.
- Handlers authorize with `execution.account.id` and commit after their last `await`. If an effect runs after an `await` outside `commit`, move it inside.
- Signing out leaves no entry bound to the leaving account in `junction.inbox.get()`. If one stays, call `cancelIntentsOf` from the sign-out flow.
