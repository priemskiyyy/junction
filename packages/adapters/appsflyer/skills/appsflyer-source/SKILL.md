---
name: appsflyer-source
description: "Use when connecting react-native-appsflyer 7 (Unified Deep Linking) to Junction (@priemskiyyy/junction-appsflyer): appsFlyer({ sdk: AppsFlyer }), event routes over the { params } input with AppsFlyer's names (deep_link_value, deep_link_sub1 to deep_link_sub10), why only FOUND results are pushed, provenance.deferred from is_deferred, NOT_FOUND ignored and ERROR as SOURCE_ERROR on the source's status, the launch link arriving through the listener (start() reports none), calling junction.start() before AppsFlyer.init() with the other listeners registered right after init() and start() inside registerSessionReadyListener, AppsFlyer keeping one deep link callback so the app must not register its own, unregisterDeepLinkListener working on Android only, keeping the OneLink domain out of Linking routes, and junction.source(key).native for the rest of the SDK. Not for react-native-appsflyer 6 (appsflyer-v6-source), declaring intents (declare-intents) or starting the Junction (junction-runtime)."
metadata:
  purpose: "Teach how to make Junction the owner of react-native-appsflyer 7's one deep link callback, registered before init() so no OneLink result is dropped, and how found, deferred and failed results reach routes, provenance and the source's status."
  type: core
  library: "@priemskiyyy/junction-appsflyer"
  library_version: "0.1.0"
sources:
  - src/appsFlyer.ts
  - src/types/AppsFlyerDeepLinkLike.ts
  - src/types/AppsFlyerInput.ts
  - src/types/AppsFlyerLike.ts
  - src/types/AppsFlyerSourceOptions.ts
  - src/utils/constants/appsFlyer.ts
  - src/appsFlyer.test.ts
  - src/fakeAppsFlyer.fixture.ts
  - README.md
  - priemskiyyy/junction:docs/sources/appsflyer.md
requires:
  - "@priemskiyyy/junction#declare-intents"
  - "@priemskiyyy/junction#junction-runtime"
---

# AppsFlyer source

This skill builds on `@priemskiyyy/junction#declare-intents` and `@priemskiyyy/junction#junction-runtime`; read them first.

The source registers react-native-appsflyer 7's deep link callback and pushes `{ params }` for every result Unified Deep Linking reports as `FOUND`, the launch link and a deferred one after an install included, with AppsFlyer's own claim about deferral. It reports `ERROR` results on the source's status and ignores `NOT_FOUND`. It never initializes, starts or stops AppsFlyer, sets an identity or asks for consent.

## Setup

```ts
// src/app.ts
import { intent, Junction } from "@priemskiyyy/junction";
import { appsFlyer } from "@priemskiyyy/junction-appsflyer";
import { AppsFlyer } from "react-native-appsflyer";
import { z } from "zod";

const Id = z.string().regex(/^[\w-]{1,64}$/);

export const junction = new Junction({
  intents: {
    openDocument: intent(z.strictObject({ documentId: Id })),
    acceptInvite: intent(z.strictObject({ inviteId: Id })),
  },
  sources: { campaigns: appsFlyer({ sdk: AppsFlyer }) },
  routes: ({ from }) => ({
    documentCampaign: from.campaigns.event({
      intent: "openDocument",
      match: ({ params }) => params.deep_link_sub1 === "document",
      payload: ({ params }) => ({ documentId: params.deep_link_value }),
    }),
    inviteCampaign: from.campaigns.event({
      intent: "acceptInvite",
      match: ({ params }) => params.deep_link_sub1 === "invite",
      payload: ({ params }) => ({ inviteId: params.deep_link_value }),
    }),
  }),
});

junction.start();

AppsFlyer.init({ devKey: "YOUR_DEV_KEY", appId: "id123456789" });
AppsFlyer.registerSessionReadyListener(() => AppsFlyer.start());
```

Run this from the module `index.js` imports, in this order:

1. `junction.start()` registers the deep link callback, which react-native-appsflyer 7 requires before `init()` on both platforms: Android drops, for good, a result that arrives before a listener exists.
2. `init()` follows, not awaited: every other listener registers synchronously right after it, never inside `init().then(...)`.
3. `start()` runs only inside `registerSessionReadyListener`'s callback; native AppsFlyer never starts by itself.

| Option | Meaning                                                                                                                              |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `sdk`  | react-native-appsflyer 7's `AppsFlyer` export. The source calls only `registerDeepLinkListener()` and `unregisterDeepLinkListener()` |

Routes read `{ params: Record<string, unknown> }` (`AppsFlyerInput`): the result's `deepLink` values under AppsFlyer's names, such as `deep_link_value`, `deep_link_sub1` to `deep_link_sub10`, `is_deferred` and the campaign fields. There is no `url` field, so AppsFlyer is routed with `from.<key>.event(...)` only.

## Core Patterns

### Route by the OneLink's deep link values

Put what the link is for in one value (here `deep_link_sub1`) and the target in another (`deep_link_value`), and match on the first, so routes cannot overlap: two routes matching one result refuse it as `ambiguous-route`. Every value is `unknown` until the schema proves it; a value the link did not carry is missing, and a required schema field refuses the intent as `invalid-payload`. Check a result without a device:

```ts
import { junction } from "src/app";

const inspection = junction.inspect("campaigns", {
  params: { deep_link_value: "d-42", deep_link_sub1: "document" },
});

console.log(inspection.status === "matched" ? inspection.route.id : inspection);
```

### Tell launch, deferred and direct links apart

| AppsFlyer hands its deep link callback | The source                                                                   |
| -------------------------------------- | ---------------------------------------------------------------------------- |
| `status: "FOUND"`                      | pushes `{ params }`, with `deferred` from `is_deferred` when it is a boolean |
| `status: "NOT_FOUND"`                  | ignores it                                                                   |
| `status: "ERROR"`                      | reports its `error` on the source's status as `SOURCE_ERROR`                 |

- **Launch**: AppsFlyer delivers the link that launched the app to the callback once the SDK started, as a live result. `start()` reports this source's launch read as `none`, and the intent has `provenance.initial: false`.
- **Deferred**: `provenance.deferred` is `true` when `is_deferred` is `true` (matched after an install), `false` when it is `false`, and `null` when the result carries no boolean.
- **Repeats**: AppsFlyer reports no occurrence id, so every found result is a new intent, a second tap on one OneLink included.

A handler can treat a deferred link differently, such as opening the document behind an onboarding screen:

```ts
import { junction } from "src/app";
import { navigation } from "src/navigation";

export const documents = junction.subscribe(
  "openDocument",
  ({ documentId }, { provenance, commit }) =>
    commit(() => {
      if (provenance.kind === "source" && provenance.deferred === true) {
        navigation.navigate("Onboarding", { documentId });

        return;
      }

      navigation.openDocument(documentId);
    }),
  { ready: () => navigation.isReady() },
);
```

### Let the source own AppsFlyer's one deep link callback

react-native-appsflyer 7 keeps one deep link callback: each `registerDeepLinkListener()` replaces the previous one. The source's registration is the app's deep link listener, so:

- Do not call `AppsFlyer.registerDeepLinkListener()` anywhere else. Before `start()`, the source replaces it; after, it replaces the source, and Junction receives nothing. Route what that listener did through Junction.
- A OneLink also opens through Universal Links or App Links. Leave the OneLink domain out of the Linking source's routes, so a tap becomes one intent, from AppsFlyer; AppsFlyer is routed by values, not by URL, so origin ownership cannot resolve it.
- A Junction holds one source over the `appsflyer` feed; a second throws `INVALID_CONFIGURATION`.

The callback is set synchronously; the native registration settles later, and its rejection is reported on the source's status as `SOURCE_ERROR`. A build without the `RNAppsFlyer` native module throws when react-native-appsflyer is imported, before any source exists.

### Respect the platform limits and use the module directly

- react-native-appsflyer 7 requires React Native's New Architecture and throws at import without it.
- `dispose()` calls `unregisterDeepLinkListener()`, which exists on Android only. On iOS it rejects in JavaScript, the source contains the rejection, AppsFlyer keeps the callback and Junction ignores what it delivers.

Everything else stays with the module, reached typed through `junction.source(key).native`; those calls bypass Junction:

```ts
import { junction } from "src/app";

const AppsFlyer = junction.source("campaigns").native;

export const onSignIn = (userId: string) =>
  AppsFlyer.setCustomerUserId({ customerId: userId });

export const logPurchase = (documentId: string) =>
  AppsFlyer.logEvent({ eventName: "af_purchase", eventValues: { documentId } });
```

## Common Mistakes

### CRITICAL: Starting the Junction after `AppsFlyer.init()`

Wrong:

```ts
import { AppsFlyer } from "react-native-appsflyer";
import { junction } from "src/app";

await AppsFlyer.init({ devKey: "YOUR_DEV_KEY", appId: "id123456789" });
junction.start();
AppsFlyer.registerSessionReadyListener(() => AppsFlyer.start());
```

Correct:

```ts
import { AppsFlyer } from "react-native-appsflyer";
import { junction } from "src/app";

junction.start();
AppsFlyer.init({ devKey: "YOUR_DEV_KEY", appId: "id123456789" });
AppsFlyer.registerSessionReadyListener(() => AppsFlyer.start());
```

A result that resolves before the deep link callback exists is dropped permanently, so the launch link or a deferred link after an install never becomes an intent. Awaiting `init()` also breaks AppsFlyer's rule that the other listeners register synchronously right after it. Source: README.md#what-junction-does-not-normalize

### HIGH: Registering the app's own deep link callback

Wrong:

```ts
import { AppsFlyer } from "react-native-appsflyer";
import { junction } from "src/app";

junction.start();
AppsFlyer.registerDeepLinkListener({
  onDeepLinking: ({ status }) => console.log(status),
});
```

Correct: no other `registerDeepLinkListener()`; route the results through Junction and observe errors on `junction.source("campaigns").status`.

AppsFlyer keeps one callback, so the second registration silently replaces the source's and Junction stops receiving deep links; registered first, it is the one replaced. Source: src/appsFlyer.test.ts

### HIGH: Routing the OneLink domain through Linking too

Wrong: a Linking route such as `from.links.url({ url: "https://example.onelink.me/:code", ... })` beside the AppsFlyer source.

Correct: no Linking route for the OneLink domain; the AppsFlyer source routes those links by their values.

The same tap reaches both sources and nothing deduplicates it, so one link becomes two intents. Source: README.md#what-junction-does-not-normalize

### MEDIUM: Expecting `NOT_FOUND` or an error to become an intent

Wrong: a route meant to catch links AppsFlyer could not resolve, or a fallback that waits for an intent after a failed lookup.

Correct: a fallback screen that does not depend on an intent, and a `junction.source("campaigns").status` subscription that reports `SOURCE_ERROR`.

The source pushes only `FOUND` results; `NOT_FOUND` is dropped and `ERROR` reaches the source's status, so no route ever sees them. Source: src/appsFlyer.ts

### MEDIUM: Detecting the launch link with `provenance.initial`

Wrong: a handler that shows a first-launch screen when `provenance.initial` is `true`, or code that waits for `start()` to report the campaigns source as `received`.

Correct: branch on `provenance.deferred`, or on a value the OneLink carries, read in the route.

The source has no launch read: AppsFlyer delivers the launch link through the callback, so `start()` reports `none` and every intent has `provenance.initial: false`. Source: src/appsFlyer.ts

## Completion

- `junction.start()` runs before `AppsFlyer.init()`, the other listeners register right after `init()` without awaiting it, and `start()` runs inside `registerSessionReadyListener`.
- No other `registerDeepLinkListener()` exists in the app, and no Linking route matches the OneLink domain.
- `junction.inspect("campaigns", { params })` answers `matched` with the intended route for the values of every OneLink you create.
- A test install from a OneLink admits the intent with `provenance.deferred: true`.
