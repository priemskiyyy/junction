---
name: branch-source
description: "Use when routing Branch links through Junction with @priemskiyyy/junction-branch and react-native-branch 7: turning a clicked Branch link, the one that launched the app or a deferred one after an install, into an intent routed by the link's data, making Junction the first `Branch.subscribe()` so it gets the launch link, telling launch and first sessions apart, watching Branch errors, and keeping Branch domains away from Linking routes. Not for plain app links (linking-source), declaring intents (declare-intents) or starting the Junction (junction-runtime)."
metadata:
  purpose: "Teach how to hand the app's own react-native-branch module to Junction so every clicked Branch link, the launch and deferred ones included, becomes one routed intent, and why Junction has to be Branch's first subscriber to receive the link that launched the app."
  type: core
  library: "@priemskiyyy/junction-branch"
  library_version: "0.1.0"
sources:
  - src/branch.ts
  - src/types/BranchInput.ts
  - src/types/BranchLike.ts
  - src/types/BranchOpenEventLike.ts
  - src/types/BranchSourceOptions.ts
  - src/utils/constants/branch.ts
  - src/branch.test.ts
  - src/fakeBranch.fixture.ts
  - README.md
  - priemskiyyy/junction:docs/sources/branch.md
requires:
  - "@priemskiyyy/junction#declare-intents"
  - "@priemskiyyy/junction#junction-runtime"
---

# Branch source

This skill builds on `@priemskiyyy/junction#declare-intents` and `@priemskiyyy/junction#junction-runtime`; read them first.

## Rules

- Call `junction.start()` from the bootstrap module, before any other `Branch.subscribe()` (see Subscribe to Branch first).
- Give every Branch link a custom key such as `action`, and match each route on its own value (see Route by a custom key in the link's data).
- Leave Branch's link domains out of the Linking source's routes (see Routing Branch's link domains through Linking too).
- Read the launch link and the first session from `params` in the route, never from `provenance` (see Read the launch and deferred links from the params).
- Watch Branch errors on the source's status; they never become intents (see Watch Branch errors on the source's status).
- Call identity, logout and referring params on `junction.source(key).native` (see Reach Branch through `native`).

The source subscribes to react-native-branch's `onOpenComplete`. It pushes `{ params, uri }` for every session Branch reports as opened by a clicked Branch link, the launch link and a deferred one after an install included. It reports Branch's errors on the source's status and ignores organic opens and plain deep links. It never opens a URL, reads referring params, sets an identity or changes tracking.

## Setup

```ts
// src/app.ts
import { intent, Junction } from "@priemskiyyy/junction";
import { branch } from "@priemskiyyy/junction-branch";
import Branch from "react-native-branch";
import { z } from "zod";

const Id = z.string().regex(/^[\w-]{1,64}$/);

export const junction = new Junction({
  intents: {
    openDocument: intent(z.strictObject({ documentId: Id })),
    acceptInvite: intent(z.strictObject({ inviteId: Id })),
  },
  sources: { referrals: branch({ sdk: Branch }) },
  routes: ({ from }) => ({
    documentReferral: from.referrals.event({
      intent: "openDocument",
      match: ({ params }) => params.action === "open-document",
      payload: ({ params }) => ({ documentId: params.document_id }),
    }),
    inviteReferral: from.referrals.event({
      intent: "acceptInvite",
      match: ({ params }) => params.action === "accept-invite",
      payload: ({ params }) => ({ inviteId: params.invite_id }),
    }),
  }),
});

junction.start();
```

- Branch initializes natively, in `AppDelegate` and `MainApplication`, from its key and link domains in `branch.json` or the native manifests. Junction initializes nothing.
- The ordering rule is in JavaScript: `junction.start()` must be the app's first `Branch.subscribe()`. Run it from the bootstrap module, before any other code subscribes.
- With `deferInitForPluginRuntime` in `branch.json`, that first subscription is also what releases Branch's native initialization.

| Option | Meaning                                                                                                  |
| ------ | -------------------------------------------------------------------------------------------------------- |
| `sdk`  | react-native-branch's default export. The source calls only `subscribe()` and the unsubscribe it returns |

Routes read `{ params: Record<string, unknown>, uri: string | null }`, the `BranchInput` type. `params` holds the link's custom data keys beside Branch's own names:

- `+clicked_branch_link`
- `+is_first_session`
- `~referring_link`
- `~campaign`
- `+rn_cached_initial_event`

`uri` is the URI the app opened with, and `null` when Branch reports none, as for a deferred link. There is no `url` field, so Branch is routed with `from.<key>.event(...)` only.

## Core Patterns

### Route by a custom key in the link's data

Use this when you create Branch links and need each one to reach exactly one route.

```ts
import { junction } from "src/app";

const inspection = junction.inspect("referrals", {
  params: {
    "+clicked_branch_link": true,
    action: "open-document",
    document_id: "d-42",
  },
  uri: "https://example.app.link/abc",
});

if (inspection.status !== "matched") {
  console.warn("The Branch link opens nothing", inspection);
}
```

- Give every link a custom key that names what it is for (here `action`) and match on it, so routes cannot overlap. Two routes matching one session refuse it as `ambiguous-route`.
- Every value in `params` is `unknown` until the schema proves it.
- A key the link did not carry is missing, and a required schema field then refuses the intent as `invalid-payload`.
- `inspect()` checks a link's params without a device.

### Read the launch and deferred links from the params

Use this when a route or handler must know whether a link launched the app or came with an install.

| Branch reports to `onOpenComplete`        | The source                                          |
| ----------------------------------------- | --------------------------------------------------- |
| params with `+clicked_branch_link: true`  | pushes `{ params, uri }`, `uri` `null` when absent  |
| params with `+clicked_branch_link: false` | ignores it: an organic open or a plain deep link    |
| an `error`                                | reports it on the source's status as `SOURCE_ERROR` |

- **Launch**: Branch caches the session that launched the app and hands it to the first subscriber, marked `+rn_cached_initial_event: true`. It arrives through the listener, so `start()` reports this source's launch read as `none` and the intent has `provenance.initial: false`. A route that must know it was the launch link reads `params["+rn_cached_initial_event"]`.
- **Deferred**: a link clicked before the app was installed arrives as a clicked link on the first session, usually with `uri: null`. The source claims nothing about deferral, so `provenance.deferred` is `null`. Read `params["+is_first_session"]` when a route needs to know.
- **Replays**: Branch keeps the last session in native statics. A JavaScript reload or `Updates.reloadAsync()` hands the launch link to the new runtime's first subscriber again, as a new intent.
- **Repeats**: Branch reports no occurrence id, so a second tap on one link is a new intent too.

### Watch Branch errors on the source's status

Use this when you want to log or show that Branch could not open a session.

```ts
import { junction } from "src/app";

const referrals = junction.source("referrals");

const reportBranchError = () => {
  const status = referrals.status.get();

  if (status.state === "attached" && status.error?.code === "SOURCE_ERROR") {
    console.warn("Branch could not open a session", status.error.cause);
  }
};

reportBranchError();

export const stopWatchingBranch = referrals.status.subscribe(reportBranchError);
```

- Branch errors leave the source attached; they never reach a route.
- `subscribe` never calls its listener at once, so the module reads the status first and again on every change.

### Subscribe to Branch first

Use this when other code in the app also subscribes to Branch.

```ts
import Branch from "react-native-branch";
import { junction } from "src/app";

junction.start();

export const unsubscribeCampaigns = Branch.subscribe({
  onOpenComplete: ({ params }) => console.log(params),
});
```

- react-native-branch 7 redeems its cached launch session for the app's first `Branch.subscribe()` by default. A later subscriber gets live sessions only, so route through Junction what another subscriber would have handled.
- A later subscriber that passes `checkCachedEvents: true` redeems the launch link again, beside Junction.
- `Branch.skipCachedEvents()` called before `start()` turns off that default check, so Junction's subscription never receives the launch link.
- A Junction holds one source over Branch's `branch` feed; a second throws `INVALID_CONFIGURATION`.

### Reach Branch through `native`

Use this when the app needs Branch features the source does not wrap: identity, logout, referring params or tracking.

```ts
import { junction } from "src/app";

const Branch = junction.source("referrals").native;

export const onSignIn = (userId: string) => Branch.setIdentity(userId);

export const onSignOut = () => Branch.logout();

export const firstReferral = () => Branch.getFirstReferringParams();
```

- `native` is the module you passed, typed as react-native-branch's own. Calls on it bypass Junction.
- `dispose()` unsubscribes. When it runs before Branch finished checking its cached session, which only the first subscription does, react-native-branch 7 still wires that subscription's listeners afterwards and can never remove them. Junction ignores whatever they deliver.
- The source works on iOS and Android.

## Common Mistakes

### CRITICAL: Subscribing to Branch before `junction.start()`

Wrong:

```ts
import Branch from "react-native-branch";
import { junction } from "src/app";

Branch.subscribe({
  onOpenComplete: ({ params }) => console.log(params),
});

junction.start();
```

Correct:

```ts
import Branch from "react-native-branch";
import { junction } from "src/app";

junction.start();

Branch.subscribe({
  onOpenComplete: ({ params }) => console.log(params),
});
```

Branch hands its cached launch session to the first subscriber only, so the link that launched the app reaches the other subscriber and never becomes an intent. Links opened while the app runs still arrive, which hides the bug until someone taps a link with the app closed. Source: src/branch.test.ts.

### HIGH: Routing Branch's link domains through Linking too

Wrong:

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { branch } from "@priemskiyyy/junction-branch";
import { linking } from "@priemskiyyy/junction-react-native";
import { Linking } from "react-native";
import Branch from "react-native-branch";
import { z } from "zod";

export const junction = new Junction({
  intents: { openDocument: intent(z.object({ documentId: z.string() })) },
  sources: {
    links: linking({ sdk: Linking }),
    referrals: branch({ sdk: Branch }),
  },
  routes: ({ from }) => ({
    branchLink: from.links.url({
      url: "https://example.app.link/:documentId",
      intent: "openDocument",
      payload: ({ params }) => ({ documentId: params.documentId }),
    }),
    documentReferral: from.referrals.event({
      intent: "openDocument",
      match: ({ params }) => params.action === "open-document",
      payload: ({ params }) => ({ documentId: params.document_id }),
    }),
  }),
});
```

Correct:

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { branch } from "@priemskiyyy/junction-branch";
import { linking } from "@priemskiyyy/junction-react-native";
import { Linking } from "react-native";
import Branch from "react-native-branch";
import { z } from "zod";

export const junction = new Junction({
  intents: { openDocument: intent(z.object({ documentId: z.string() })) },
  sources: {
    links: linking({ sdk: Linking }),
    referrals: branch({ sdk: Branch }),
  },
  routes: ({ from }) => ({
    appLink: from.links.url({
      url: "https://app.example.com/documents/:documentId",
      intent: "openDocument",
      payload: ({ params }) => ({ documentId: params.documentId }),
    }),
    documentReferral: from.referrals.event({
      intent: "openDocument",
      match: ({ params }) => params.action === "open-document",
      payload: ({ params }) => ({ documentId: params.document_id }),
    }),
  }),
});
```

A Branch link also opens through Universal Links or App Links, so the same tap reaches both sources and nothing deduplicates it: one link becomes two intents. Branch is routed by params, not by URL, so origin ownership cannot resolve it; keep `*.app.link` and your custom Branch domain out of the Linking routes. Source: README.md#what-junction-does-not-normalize.

### HIGH: Detecting the launch link with `provenance.initial`

Wrong:

```ts
import { junction } from "src/app";
import { navigation } from "src/navigation";

export const documents = junction.subscribe(
  "openDocument",
  ({ documentId }, { provenance, commit }) =>
    commit(() => {
      if (provenance.kind === "source" && provenance.initial) {
        navigation.navigate("Welcome");
      }

      navigation.openDocument(documentId);
    }),
);
```

Correct:

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { branch } from "@priemskiyyy/junction-branch";
import Branch from "react-native-branch";
import { z } from "zod";
import { navigation } from "src/navigation";

export const junction = new Junction({
  intents: {
    openDocument: intent(
      z.strictObject({ documentId: z.string(), launch: z.boolean() }),
    ),
  },
  sources: { referrals: branch({ sdk: Branch }) },
  routes: ({ from }) => ({
    documentReferral: from.referrals.event({
      intent: "openDocument",
      match: ({ params }) => params.action === "open-document",
      payload: ({ params }) => ({
        documentId: params.document_id,
        launch: params["+rn_cached_initial_event"] === true,
      }),
    }),
  }),
});

export const documents = junction.subscribe(
  "openDocument",
  ({ documentId, launch }, { commit }) =>
    commit(() => {
      if (launch) {
        navigation.navigate("Welcome", { documentId });

        return;
      }

      navigation.openDocument(documentId);
    }),
);
```

Branch delivers its launch link through the subscription, so its intent always has `provenance.initial: false` and `start()` reports `none`: the welcome screen never shows. Carry what the route knows into the payload instead. Source: src/branch.test.ts.

### MEDIUM: Routing plain deep links through the Branch source

An event route that matches `params["+non_branch_link"]` to handle `myapp://` links never runs. Branch reports a plain deep link with `+clicked_branch_link: false`, and the source drops it before any route sees it. Route plain deep links and your own domains with the Linking source's URL routes. Source: src/branch.ts.

### MEDIUM: Routes without a discriminating `match`

Two event routes on the Branch source with no `match`, or with matches that both accept a link, refuse the session as `ambiguous-route`, so the link opens nothing. Give the links one custom key, such as `action`, and match each route on a different value. Source: priemskiyyy/junction:docs/sources-and-routes.md#one-input-one-route.

## Completion

- Launching the app from a Branch link with the app closed admits the intent. If it does not, find the `Branch.subscribe()` that runs before `junction.start()` and move `start()` ahead of it in the bootstrap module.
- `junction.inspect("referrals", { params, uri })` answers `matched` with the intended route for the params of every Branch link you create. If it answers `ignored` or `rejected`, fix the route's `match` or the link's custom key.
- Grep finds no Linking route for `app.link` or your custom Branch domain. If one exists, delete it; the Branch source routes those links.
- Branch errors are observed through `junction.source("referrals").status`. If code waits for an intent after a Branch error, subscribe to the status instead.
- Code that needs to know about a launch or a first session reads `+rn_cached_initial_event` or `+is_first_session` in the route. If it reads `provenance.initial`, move the check into the route's payload.
