---
name: appsflyer-v6-source
description: "Use when connecting react-native-appsflyer 6 (Unified Deep Linking through onDeepLink) to Junction (@priemskiyyy/junction-appsflyer-v6): appsFlyer({ sdk: appsFlyerSdk }) over the module's default export, event routes over the { params } input with AppsFlyer's names (deep_link_value, deep_link_sub1 to deep_link_sub10), why only deepLinkStatus FOUND is pushed, provenance.deferred from isDeferred, NOT_FOUND ignored, ERROR and AFParseJSONException as SOURCE_ERROR on the source's status, the launch link arriving through the listener (start() reports none), calling junction.start() before initSdk() and passing onDeepLinkListener: true, other onDeepLink listeners acting on the same link, keeping the OneLink domain out of Linking routes, moving to react-native-appsflyer 7, and junction.source(key).native for the rest of the SDK. Not for react-native-appsflyer 7 (appsflyer-source), declaring intents (declare-intents) or starting the Junction (junction-runtime)."
metadata:
  purpose: "Teach how to attach Junction to react-native-appsflyer 6's onDeepLink before initSdk(), with the option that makes AppsFlyer deliver deep links at all, and how found, deferred and failed results reach routes, provenance and the source's status."
  type: core
  library: "@priemskiyyy/junction-appsflyer-v6"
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
  - priemskiyyy/junction:docs/sources/appsflyer-v6.md
requires:
  - "@priemskiyyy/junction#declare-intents"
  - "@priemskiyyy/junction#junction-runtime"
---

# AppsFlyer 6 source

This skill builds on `@priemskiyyy/junction#declare-intents` and `@priemskiyyy/junction#junction-runtime`; read them first.

The source adds an `onDeepLink` listener to react-native-appsflyer 6 and pushes `{ params }` for every result Unified Deep Linking reports as `FOUND`, the launch link and a deferred one after an install included, with AppsFlyer's `isDeferred` as the claim about deferral. It reports `ERROR` results and unparsable payloads on the source's status and ignores `NOT_FOUND`. It never initializes or stops AppsFlyer, sets an identity or asks for consent.

## Setup

```ts no-check
// src/app.ts
import { intent, Junction } from "@priemskiyyy/junction";
import { appsFlyer } from "@priemskiyyy/junction-appsflyer-v6";
import appsFlyerSdk from "react-native-appsflyer";
import { z } from "zod";

const Id = z.string().regex(/^[\w-]{1,64}$/);

export const junction = new Junction({
  intents: {
    openDocument: intent(z.strictObject({ documentId: Id })),
    acceptInvite: intent(z.strictObject({ inviteId: Id })),
  },
  sources: { campaigns: appsFlyer({ sdk: appsFlyerSdk }) },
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

appsFlyerSdk.initSdk({
  devKey: "YOUR_DEV_KEY",
  appId: "id123456789",
  onDeepLinkListener: true,
});
```

Run this from the module `index.js` imports. `junction.start()` adds the `onDeepLink` listener synchronously, and AppsFlyer requires that listener before `initSdk()`: a link resolved before it exists is gone. `onDeepLinkListener: true` is what makes AppsFlyer deliver Unified Deep Linking results at all; it defaults to `false`. With `manualStart: true`, call `appsFlyerSdk.startSdk()` when your app decides; the listener is already in place.

| Option | Meaning                                                                                                    |
| ------ | ---------------------------------------------------------------------------------------------------------- |
| `sdk`  | react-native-appsflyer 6's default export. The source calls only `onDeepLink()` and the remover it returns |

Routes read `{ params: Record<string, unknown> }` (`AppsFlyerInput`): the result's `data` under AppsFlyer's names, such as `deep_link_value`, `deep_link_sub1` to `deep_link_sub10` and the campaign fields. There is no `url` field, so AppsFlyer is routed with `from.<key>.event(...)` only.

## Core Patterns

### Route by the OneLink's deep link values

Put what the link is for in one value (here `deep_link_sub1`) and the target in another (`deep_link_value`), and match on the first, so routes cannot overlap: two routes matching one result refuse it as `ambiguous-route`. The package's `UnifiedDeepLinkData` declares `campaign`, `media_source` and `deep_link_value` on every result, but `params` is `Record<string, unknown>`: a value the link did not carry is missing, and a required schema field refuses the intent as `invalid-payload`. Check a result without a device:

```ts
import { junction } from "src/app";

const inspection = junction.inspect("campaigns", {
  params: { deep_link_value: "i-7", deep_link_sub1: "invite" },
});

console.log(inspection.status === "matched" ? inspection.route.id : inspection);
```

### Tell launch, deferred and failed results apart

| react-native-appsflyer 6 hands `onDeepLink`          | The source                                                             |
| ---------------------------------------------------- | ---------------------------------------------------------------------- |
| `deepLinkStatus: "FOUND"`                            | pushes `{ params }` from `data`, with `deferred` from `isDeferred`     |
| `deepLinkStatus: "NOT_FOUND"`                        | ignores it                                                             |
| `deepLinkStatus: "ERROR"`                            | reports the message in `data` on the source's status as `SOURCE_ERROR` |
| an `AFParseJSONException`, for a payload not in JSON | reports it on the source's status as `SOURCE_ERROR`                    |

- **Launch**: AppsFlyer delivers the link that launched the app to `onDeepLink` once the SDK started, as a live result. `start()` reports this source's launch read as `none`, and the intent has `provenance.initial: false`.
- **Deferred**: AppsFlyer 6 always sends `isDeferred`, so `provenance.deferred` is `true` for a link matched after an install and `false` for a direct one.
- **Repeats**: AppsFlyer reports no occurrence id, so every found result is a new intent.

```ts
import { junction } from "src/app";
import { navigation } from "src/navigation";

export const invites = junction.subscribe(
  "acceptInvite",
  ({ inviteId }, { provenance, commit }) =>
    commit(() => {
      if (provenance.kind === "source" && provenance.deferred) {
        navigation.navigate("Welcome", { inviteId });

        return;
      }

      navigation.navigate("Invite", { inviteId });
    }),
  { ready: () => navigation.isReady() },
);
```

Errors leave the source attached; observe them on its status:

```ts
import { junction } from "src/app";

const campaigns = junction.source("campaigns");

export const stopWatchingAppsFlyer = campaigns.status.subscribe(() => {
  const status = campaigns.status.get();

  if (status.state === "attached" && status.error?.code === "SOURCE_ERROR") {
    console.warn("AppsFlyer could not resolve a deep link", status.error.cause);
  }
});
```

### Keep one handler per link

react-native-appsflyer 6 adds an emitter listener for each `onDeepLink()` call, so every listener receives every result. Junction's does not replace yours, and yours does not replace Junction's:

- An `onDeepLink` listener of your own that navigates acts on the same link as Junction, and the app navigates twice. Move that handling into Junction consumers.
- A OneLink also opens through Universal Links or App Links. Leave the OneLink domain out of the Linking source's routes, so a tap becomes one intent, from AppsFlyer; AppsFlyer is routed by values, not by URL, so origin ownership cannot resolve it.
- A Junction holds one source over the `appsflyer` feed; a second throws `INVALID_CONFIGURATION`.

`dispose()` calls the remover `onDeepLink()` returned and touches the module no further.

### Use the module directly, and move to version 7

Everything else stays with the module, reached typed through `junction.source(key).native`; those calls bypass Junction:

```ts
import { junction } from "src/app";

const appsFlyerSdk = junction.source("campaigns").native;

export const onSignIn = (userId: string) =>
  appsFlyerSdk.setCustomerUserId(userId);

export const logPurchase = (documentId: string) =>
  appsFlyerSdk.logEvent("af_purchase", { documentId });
```

On react-native-appsflyer 7, use `@priemskiyyy/junction-appsflyer`. Its factory and types keep these names and its routes read the same `{ params }`, so the routes move unchanged. What changes is the app's setup (the deep link callback before `init()`, `start()` inside `registerSessionReadyListener`, no `onDeepLinkListener` option) and `provenance.deferred`, which version 7 reports as `null` when a result carries no `is_deferred`.

## Common Mistakes

### CRITICAL: Calling `initSdk()` without `onDeepLinkListener: true`

Wrong:

```ts no-check
import appsFlyerSdk from "react-native-appsflyer";
import { junction } from "src/app";

junction.start();
appsFlyerSdk.initSdk({ devKey: "YOUR_DEV_KEY", appId: "id123456789" });
```

Correct:

```ts no-check
import appsFlyerSdk from "react-native-appsflyer";
import { junction } from "src/app";

junction.start();
appsFlyerSdk.initSdk({
  devKey: "YOUR_DEV_KEY",
  appId: "id123456789",
  onDeepLinkListener: true,
});
```

The option defaults to `false`, and without it AppsFlyer delivers no Unified Deep Linking result: the source is attached and no OneLink ever becomes an intent. Source: README.md#what-junction-does-not-normalize

### CRITICAL: Starting the Junction after `initSdk()`

Wrong:

```ts no-check
import appsFlyerSdk from "react-native-appsflyer";
import { junction } from "src/app";

await appsFlyerSdk.initSdk({
  devKey: "YOUR_DEV_KEY",
  appId: "id123456789",
  onDeepLinkListener: true,
});
junction.start();
```

Correct: `junction.start()` first, then `initSdk()`, as in the setup.

A link AppsFlyer resolves before the `onDeepLink` listener exists is gone, so the launch link or a deferred link after an install never becomes an intent. Source: README.md#what-junction-does-not-normalize

### HIGH: Routing the OneLink domain through Linking too

Wrong: a Linking route such as `from.links.url({ url: "https://example.onelink.me/:code", ... })` beside the AppsFlyer source.

Correct: no Linking route for the OneLink domain; the AppsFlyer source routes those links by their values.

The same tap reaches both sources and nothing deduplicates it, so one link becomes two intents. Source: README.md#what-junction-does-not-normalize

### MEDIUM: Trusting the declared result fields

Wrong: `payload: ({ params }) => ({ campaign: params.campaign })` for an intent whose schema requires `campaign`, because the package's types say every result has one.

Correct: make fields a link may lack optional in the schema, or route on the deep link values your OneLinks always set.

The source passes AppsFlyer's `data` as it arrived; a field the link did not carry is missing, and a required schema field refuses the intent as `invalid-payload`. Source: README.md#how-an-event-is-mapped

### MEDIUM: Expecting `NOT_FOUND` or an error to become an intent

Wrong: a route meant to catch links AppsFlyer could not resolve.

Correct: a fallback that does not depend on an intent, and a `junction.source("campaigns").status` subscription for `SOURCE_ERROR`.

The source pushes only `FOUND` results; `NOT_FOUND` is dropped, and `ERROR` and unparsable payloads reach the source's status, so no route ever sees them. Source: src/appsFlyer.ts

## Completion

- `junction.start()` runs before `initSdk()`, and `initSdk()` passes `onDeepLinkListener: true`.
- No other `onDeepLink` listener navigates, and no Linking route matches the OneLink domain.
- `junction.inspect("campaigns", { params })` answers `matched` with the intended route for the values of every OneLink you create.
- A test install from a OneLink admits the intent with `provenance.deferred: true`, and a direct open with `false`.
