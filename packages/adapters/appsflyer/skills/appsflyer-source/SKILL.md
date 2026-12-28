---
name: appsflyer-source
description: "Use when routing AppsFlyer OneLinks through Junction with @priemskiyyy/junction-appsflyer and react-native-appsflyer 7: ordering `junction.start()`, `AppsFlyer.init()` and `AppsFlyer.start()` so no link is dropped, routing a OneLink by its deep link values, telling a deferred install apart in a handler, watching AppsFlyer errors, and keeping the OneLink domain away from Linking routes. Not for react-native-appsflyer 6 (appsflyer-v6-source), declaring intents (declare-intents) or starting the Junction (junction-runtime)."
metadata:
  purpose: "Teach how to make Junction the owner of react-native-appsflyer 7's one deep link callback, registered before init() so no OneLink result is dropped, and how found, deferred and failed results reach routes, provenance and the source's status."
  type: core
  library: "@priemskiyyy/junction-appsflyer"
  library_version: "0.1.2"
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

## Rules

- Call `junction.start()` before `AppsFlyer.init()`, from the bootstrap module (see Starting the Junction after `AppsFlyer.init()`).
- Register AppsFlyer's other listeners right after `init()`, without awaiting it, and call `AppsFlyer.start()` inside `registerSessionReadyListener` (see Setup).
- Never call `AppsFlyer.registerDeepLinkListener()` yourself (see Registering the app's own deep link callback).
- Match each route on one deep link value and read the target from another (see Route by the OneLink's deep link values).
- Keep the OneLink domain out of the Linking routes (see Routing the OneLink domain through Linking too).
- Branch on `provenance.deferred`, never on `provenance.initial` (see Tell launch, deferred and direct links apart).
- Watch AppsFlyer errors on the source's status; they never become intents (see Watch AppsFlyer errors on the source's status).

The source registers react-native-appsflyer 7's deep link callback. It pushes `{ params }` for every result Unified Deep Linking reports as `FOUND`, the launch link and a deferred one after an install included, with AppsFlyer's own claim about deferral. It reports `ERROR` results on the source's status and ignores `NOT_FOUND`. It never initializes, starts or stops AppsFlyer, sets an identity or asks for consent.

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

Run this from the bootstrap module, in this order:

1. `junction.start()` registers the deep link callback, which react-native-appsflyer 7 requires before `init()` on both platforms. Android drops, for good, a result that arrives before a listener exists.
2. `init()` follows, not awaited. Every other listener registers synchronously right after it, never inside `init().then(...)`.
3. `AppsFlyer.start()` runs only inside `registerSessionReadyListener`'s callback; native AppsFlyer never starts by itself.

| Option | Meaning                                                                                                                              |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `sdk`  | react-native-appsflyer 7's `AppsFlyer` export. The source calls only `registerDeepLinkListener()` and `unregisterDeepLinkListener()` |

Routes read `{ params: Record<string, unknown> }`, the `AppsFlyerInput` type: the result's `deepLink` values under AppsFlyer's own names, such as these:

- `deep_link_value`
- `deep_link_sub1` to `deep_link_sub10`
- `is_deferred`
- the campaign fields

There is no `url` field, so AppsFlyer is routed with `from.<key>.event(...)` only.

## Core Patterns

### Route by the OneLink's deep link values

Use this when you create OneLinks and need each one to reach exactly one route.

```ts
import { junction } from "src/app";

const inspection = junction.inspect("campaigns", {
  params: { deep_link_value: "d-42", deep_link_sub1: "document" },
});

if (inspection.status !== "matched") {
  console.warn("The OneLink opens nothing", inspection);
}
```

- Put what the link is for in one value (here `deep_link_sub1`) and the target in another (`deep_link_value`), and match on the first, so routes cannot overlap. Two routes matching one result refuse it as `ambiguous-route`.
- Every value is `unknown` until the schema proves it.
- A value the link did not carry is missing, and a required schema field refuses the intent as `invalid-payload`.
- `inspect()` checks a result without a device.

### Tell launch, deferred and direct links apart

Use this when a handler treats a link that came with an install differently, such as opening the document behind an onboarding screen.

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

| AppsFlyer hands its deep link callback | The source                                                                   |
| -------------------------------------- | ---------------------------------------------------------------------------- |
| `status: "FOUND"`                      | pushes `{ params }`, with `deferred` from `is_deferred` when it is a boolean |
| `status: "NOT_FOUND"`                  | ignores it                                                                   |
| `status: "ERROR"`                      | reports its `error` on the source's status as `SOURCE_ERROR`                 |

| The result's `is_deferred` | `provenance.deferred`            |
| -------------------------- | -------------------------------- |
| `true`                     | `true`, matched after an install |
| `false`                    | `false`                          |
| missing or not a boolean   | `null`, no claim                 |

- **Launch**: AppsFlyer delivers the link that launched the app to the callback once the SDK started, as a live result. `start()` reports this source's launch read as `none`, and the intent has `provenance.initial: false`.
- **Repeats**: AppsFlyer reports no occurrence id, so every found result is a new intent, a second tap on one OneLink included.

### Watch AppsFlyer errors on the source's status

Use this when you want to log or show that AppsFlyer could not resolve a link.

```ts
import { junction } from "src/app";

const campaigns = junction.source("campaigns");

const reportAppsFlyerError = () => {
  const status = campaigns.status.get();

  if (status.state === "attached" && status.error?.code === "SOURCE_ERROR") {
    console.warn("AppsFlyer could not resolve a deep link", status.error.cause);
  }
};

reportAppsFlyerError();

export const stopWatchingAppsFlyer =
  campaigns.status.subscribe(reportAppsFlyerError);
```

- Errors leave the source attached; no route ever sees them.
- `subscribe` never calls its listener at once, so the module reads the status first and again on every change.
- The callback is set synchronously, and the native registration settles later. A rejected registration is reported on the source's status as `SOURCE_ERROR` too.

### Reach the rest of the SDK through `native`

Use this when the app needs AppsFlyer calls the source does not wrap, such as identity or event logging.

```ts
import { junction } from "src/app";

const AppsFlyer = junction.source("campaigns").native;

export const onSignIn = (userId: string) =>
  AppsFlyer.setCustomerUserId({ customerId: userId });

export const logPurchase = (documentId: string) =>
  AppsFlyer.logEvent({ eventName: "af_purchase", eventValues: { documentId } });
```

- `native` is the module you passed, typed as react-native-appsflyer's own. Calls on it bypass Junction.
- react-native-appsflyer 7 requires React Native's New Architecture and throws at import without it. A build without the `RNAppsFlyer` native module also throws when the package is imported, before any source exists.
- `dispose()` calls `unregisterDeepLinkListener()`, which exists on Android only. On iOS it rejects in JavaScript, the source contains the rejection, AppsFlyer keeps the callback and Junction ignores what it delivers.
- AppsFlyer holds one deep link listener, and `dispose()` takes away whichever it holds by then. Dispose a Junction before you start the next one, or the new one hears nothing.
- A Junction holds one source over the `appsflyer` feed; a second throws `INVALID_CONFIGURATION`.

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

A result that resolves before the deep link callback exists is dropped permanently, so the launch link or a deferred link after an install never becomes an intent. Awaiting `init()` also breaks AppsFlyer's rule that the other listeners register synchronously right after it. Source: README.md#what-junction-does-not-normalize.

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

Correct:

```ts
import { junction } from "src/app";

const campaigns = junction.source("campaigns");

export const stopLoggingAppsFlyer = campaigns.status.subscribe(() => {
  console.log(campaigns.status.get().state);
});
```

react-native-appsflyer 7 keeps one deep link callback: each `registerDeepLinkListener()` replaces the previous one. Registered after `start()`, yours silently replaces the source's and Junction receives nothing; registered before, yours is the one replaced. Route what that listener did through Junction, and observe errors on the source's status. Source: src/appsFlyer.test.ts.

### HIGH: Routing the OneLink domain through Linking too

Wrong:

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { appsFlyer } from "@priemskiyyy/junction-appsflyer";
import { linking } from "@priemskiyyy/junction-react-native";
import { Linking } from "react-native";
import { AppsFlyer } from "react-native-appsflyer";
import { z } from "zod";

export const junction = new Junction({
  intents: { openDocument: intent(z.object({ documentId: z.string() })) },
  sources: {
    links: linking({ sdk: Linking }),
    campaigns: appsFlyer({ sdk: AppsFlyer }),
  },
  routes: ({ from }) => ({
    oneLink: from.links.url({
      url: "https://example.onelink.me/:documentId",
      intent: "openDocument",
      payload: ({ params }) => ({ documentId: params.documentId }),
    }),
    documentCampaign: from.campaigns.event({
      intent: "openDocument",
      match: ({ params }) => params.deep_link_sub1 === "document",
      payload: ({ params }) => ({ documentId: params.deep_link_value }),
    }),
  }),
});
```

Correct:

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { appsFlyer } from "@priemskiyyy/junction-appsflyer";
import { linking } from "@priemskiyyy/junction-react-native";
import { Linking } from "react-native";
import { AppsFlyer } from "react-native-appsflyer";
import { z } from "zod";

export const junction = new Junction({
  intents: { openDocument: intent(z.object({ documentId: z.string() })) },
  sources: {
    links: linking({ sdk: Linking }),
    campaigns: appsFlyer({ sdk: AppsFlyer }),
  },
  routes: ({ from }) => ({
    appLink: from.links.url({
      url: "https://app.example.com/documents/:documentId",
      intent: "openDocument",
      payload: ({ params }) => ({ documentId: params.documentId }),
    }),
    documentCampaign: from.campaigns.event({
      intent: "openDocument",
      match: ({ params }) => params.deep_link_sub1 === "document",
      payload: ({ params }) => ({ documentId: params.deep_link_value }),
    }),
  }),
});
```

A OneLink also opens through Universal Links or App Links, so the same tap reaches both sources and nothing deduplicates it: one link becomes two intents. AppsFlyer is routed by values, not by URL, so origin ownership cannot resolve it. Source: README.md#what-junction-does-not-normalize.

### MEDIUM: Expecting `NOT_FOUND` or an error to become an intent

A route meant to catch links AppsFlyer could not resolve, or a fallback that waits for an intent after a failed lookup, never runs. The source pushes only `FOUND` results: `NOT_FOUND` is dropped and `ERROR` reaches the source's status, so no route sees them. Show a fallback screen that does not depend on an intent, and report `SOURCE_ERROR` from a status subscription. Source: src/appsFlyer.ts.

### MEDIUM: Detecting the launch link with `provenance.initial`

A handler that shows a first-launch screen on `provenance.initial: true` never fires. Neither does code that waits for `start()` to report `received` for the campaigns source. The source has no launch read: AppsFlyer delivers the launch link through the callback, so `start()` reports `none` and every intent has `provenance.initial: false`. Branch on `provenance.deferred`, or on a value the OneLink carries, read in the route. Source: src/appsFlyer.ts.

## Completion

- In the bootstrap module, `junction.start()` runs before `AppsFlyer.init()`. If it runs later, move it above `init()`.
- The other listeners register right after `init()`, which is not awaited, and `AppsFlyer.start()` runs inside `registerSessionReadyListener`. If not, restore the order shown in the setup.
- A grep finds no `registerDeepLinkListener(` in the app. If one exists, delete it and route its handling through a consumer.
- A grep finds no Linking route for the OneLink domain. If one exists, delete it; the AppsFlyer source routes those links.
- `junction.inspect("campaigns", { params })` answers `matched` with the intended route for the values of every OneLink you create. If it answers `ignored` or `rejected`, fix the route's `match` or the OneLink's values.
- A test install from a OneLink admits the intent with `provenance.deferred: true`. If the intent never arrives, check the order of `start()` and `init()` and the source's status.
