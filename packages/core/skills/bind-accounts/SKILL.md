---
name: bind-accounts
description: "Use when a Junction (@priemskiyyy/junction) intent belongs to one signed-in account, such as a link or notification for one user's workspace or mention: the identity option as an ObservableValue<JunctionIdentity> over your auth store, restoring, anonymous and authenticated, intent(schema, { account }) with true or a selector reading the payload, how an intent binds and why it waits as identity-restoring, authentication or account-mismatch, IDENTITY_CHANGED on sign-in, sign-out and switches, execution.account, and cancelling a leaving account's intents at sign-out. Not for intents that only need someone signed in, which is readiness (consume-intents)."
metadata:
  purpose: "Teach account-bound intents: the app supplies a read-only identity store, the account in a link is a target and never authority, an intent runs only while its account is signed in, and every identity change invalidates the running attempt."
  type: core
  library: "@priemskiyyy/junction"
  library_version: "0.1.0"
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

`identity` is required once any intent is account-bound; TypeScript refuses the Junction without it. `start()` subscribes to it, then reads it, before any source attaches. A `get()` that throws, or an authenticated `account.id` that is not a string, reads as `restoring`, so account-bound intents wait instead of running for a guess.

## Core Patterns

### Report restoring until the app knows

`status` is `restoring` while the app has not decided who is signed in, `anonymous` when nobody is, and `authenticated` with the `account`. `subscribe` must call its listener on every change: Junction reads `get()` only at `start()` and when that listener fires, and compares status and account id, so returning a new object for the same account is not a change.

### Bind to the account the payload targets

- `account: (payload) => payload.accountId` binds the intent to the account the payload names. The selector's answer comes from outside, so it must be a string of 1 to 160 characters or `undefined`; anything else refuses the intent as `invalid-payload`.
- Without a target (the selector answers `undefined`, or `account: true`), the intent binds to the account signed in when it is accepted, or, while nobody is, stays unbound and binds to whoever is signed in at its first attempt.
- A bound intent never rebinds, and a retry keeps its account.

The account in a link is a target, not authority: it says whose intent this is and never signs anyone in. Until the account is signed in, the intent waits as `identity-restoring`, `authentication` or `account-mismatch`, and no ready consumer, fallbacks included, can run it for another account. Every entry's `binding` shows `{ kind: "public" }`, `{ kind: "unbound" }` or `{ kind: "bound", account: { id } }`.

### Authorize in the handler, with the attempt's account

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

For an account-bound intent `execution.account` is `{ id }`, typed non-null, and fixed for the attempt. Binding decides whose intent it is; whether that account may see the resource is still your API's decision.

### Expect every identity change to invalidate the running attempt

Any change of status or account invalidates the running attempt at once with `IDENTITY_CHANGED`, public intents included. Signing out and back in to the same account passes through `anonymous`, so an attempt started before never finishes under a session it did not start in. Guard every effect after an `await` with `commit` or `assertCurrent()`.

### Cancel the leaving account's intents at sign-out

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

Bound intents stay bound until they expire, waiting as `account-mismatch` while someone else is signed in. On a shared device, cancel the ones bound to the account that left. A running one answers `requested` and ends cancelled once its handler settles, unless its effect was already committed, which is acknowledged.

## Common Mistakes

### CRITICAL: Signing in or switching accounts because a link names one

Wrong: a handler or route that calls `auth.switchAccount(payload.accountId)` so a link for another account can open. Anyone can write a link naming any account. Declare the intent account-bound and let it wait as `account-mismatch` until the user signs in to that account themselves; show the waiting entry if you want to prompt them. Source: docs/security.md#accounts.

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

with `match: ownsMention` on the consumer. A `match` that refuses another account's payload only makes this consumer not the owner: a fallback that matches still runs it, for the wrong account, and a retry or a second screen can too. Declare `account` on the intent instead; the binding holds for every consumer and every attempt. Source: docs/identity.md#binding.

### HIGH: An identity store that never notifies

`subscribe: () => () => {}` compiles, but Junction then reads the identity once, at `start()`. If the session was still loading, account-bound intents wait as `identity-restoring` forever; if the user signs in later, Junction never learns of it. Subscribe to the auth store's real change event. Source: src/utils/internal/identity/IdentityBinding.ts.

### MEDIUM: Reporting `anonymous` while the session restores

Reporting `anonymous` and then `authenticated` at startup is an identity change: it invalidates whatever attempt is running at that moment with `IDENTITY_CHANGED`, public intents included, and untargeted intents accepted meanwhile stay unbound. Report `restoring` until the app knows. Source: docs/identity.md#the-identity-store.

### MEDIUM: Leaving another account's intents on a shared device

Bound intents keep their payloads in the inbox, and persistent ones in storage, until they expire. Cancel the leaving account's intents at sign-out. Source: docs/identity.md#signing-out.

## Completion

- Every intent about one account declares `account`, and the Junction has an `identity` whose `subscribe` fires on sign-in, sign-out and switches.
- A link for account B while A is signed in shows in the inbox as `pending` with `waiting.reason === "account-mismatch"`, and runs once B signs in.
- Handlers authorize with `execution.account.id` and commit after their last `await`.
- Sign-out cancels the leaving account's bound intents.
