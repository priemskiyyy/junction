---
name: appsflyer-v6-source
description: "Use when routing AppsFlyer OneLinks through Junction with @priemskiyyy/junction-appsflyer-v6 and react-native-appsflyer 6: calling `junction.start()` before `initSdk()` with `onDeepLinkListener: true` so no link is dropped, routing a OneLink by its deep link values, telling a deferred install apart in a handler, watching AppsFlyer errors, keeping the OneLink domain away from Linking routes, and moving to version 7. Not for react-native-appsflyer 7 (appsflyer-source), declaring intents (declare-intents) or starting the Junction (junction-runtime)."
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

## Rules

- Call `junction.start()` before `appsFlyerSdk.initSdk()`, from the bootstrap module (see Starting the Junction after `initSdk()`).
- Pass `onDeepLinkListener: true` to `initSdk()` (see Calling `initSdk()` without `onDeepLinkListener: true`).
- Handle OneLinks only in Junction consumers, with no `onDeepLink` listener of your own that navigates (see Navigating from an `onDeepLink` listener of your own).
- Match each route on one deep link value and read the target from another (see Route by the OneLink's deep link values).
- Keep the OneLink domain out of the Linking routes (see Routing the OneLink domain through Linking too).
- Make every result field a link may lack optional in the schema (see Trusting the declared result fields).
- Watch AppsFlyer errors on the source's status; they never become intents (see Watch AppsFlyer errors on the source's status).

The source adds an `onDeepLink` listener to react-native-appsflyer 6. It pushes `{ params }` for every result Unified Deep Linking reports as `FOUND`, the launch link and a deferred one after an install included, with AppsFlyer's `isDeferred` as the claim about deferral. It reports `ERROR` results and unparsable payloads on the source's status and ignores `NOT_FOUND`. It never initializes or stops AppsFlyer, sets an identity or asks for consent.

## Setup

<!-- snippet: check -->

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

Run this from the bootstrap module, in this order:

1. `junction.start()` adds the `onDeepLink` listener synchronously. AppsFlyer requires that listener before `initSdk()`: a link resolved before it exists is gone.
2. `initSdk()` passes `onDeepLinkListener: true`, which makes AppsFlyer deliver Unified Deep Linking results at all. The option defaults to `false`.
3. With `manualStart: true`, call `appsFlyerSdk.startSdk()` when your app decides. The listener is already in place.

| Option | Meaning                                                                                                    |
| ------ | ---------------------------------------------------------------------------------------------------------- |
| `sdk`  | react-native-appsflyer 6's default export. The source calls only `onDeepLink()` and the remover it returns |

Routes read `{ params: Record<string, unknown> }`, the `AppsFlyerInput` type: the result's `data` under AppsFlyer's own names, such as these:

- `deep_link_value`
- `deep_link_sub1` to `deep_link_sub10`
- the campaign fields

There is no `url` field, so AppsFlyer is routed with `from.<key>.event(...)` only.

## Core Patterns

### Route by the OneLink's deep link values

Use this when you create OneLinks and need each one to reach exactly one route.

```ts
import { junction } from "src/app";

const inspection = junction.inspect("campaigns", {
  params: { deep_link_value: "i-7", deep_link_sub1: "invite" },
});

if (inspection.status !== "matched") {
  console.warn("The OneLink opens nothing", inspection);
}
```

- Put what the link is for in one value (here `deep_link_sub1`) and the target in another (`deep_link_value`), and match on the first, so routes cannot overlap. Two routes matching one result refuse it as `ambiguous-route`.
- The package's `UnifiedDeepLinkData` type declares three fields on every result: `campaign`, `media_source` and `deep_link_value`. Yet `params` is `Record<string, unknown>`, and every value is `unknown` until the schema proves it.
- A value the link did not carry is missing, and a required schema field refuses the intent as `invalid-payload`.
- `inspect()` checks a result without a device.

### Tell launch, deferred and direct links apart

Use this when a handler treats a link that came with an install differently, such as welcoming an invited user.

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

| react-native-appsflyer 6 hands `onDeepLink`          | The source                                                             |
| ---------------------------------------------------- | ---------------------------------------------------------------------- |
| `deepLinkStatus: "FOUND"`                            | pushes `{ params }` from `data`, with `deferred` from `isDeferred`     |
| `deepLinkStatus: "NOT_FOUND"`                        | ignores it                                                             |
| `deepLinkStatus: "ERROR"`                            | reports the message in `data` on the source's status as `SOURCE_ERROR` |
| an `AFParseJSONException`, for a payload not in JSON | reports it on the source's status as `SOURCE_ERROR`                    |

- **Launch**: AppsFlyer delivers the link that launched the app to `onDeepLink` once the SDK started, as a live result. `start()` reports this source's launch read as `none`, and the intent has `provenance.initial: false`.
- **Deferred**: react-native-appsflyer 6 always sends `isDeferred`. `provenance.deferred` is `true` for a link matched after an install and `false` for a direct one.
- **Repeats**: AppsFlyer reports no occurrence id, so every found result is a new intent.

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

- Errors and unparsable payloads leave the source attached; no route ever sees them.
- `subscribe` never calls its listener at once, so the module reads the status first and again on every change.
- `dispose()` calls the remover `onDeepLink()` returned and touches the module no further.

### Reach the rest of the SDK through `native`

Use this when the app needs AppsFlyer calls the source does not wrap, such as identity or event logging.

```ts
import { junction } from "src/app";

const appsFlyerSdk = junction.source("campaigns").native;

export const onSignIn = (userId: string) =>
  appsFlyerSdk.setCustomerUserId(userId);

export const logPurchase = (documentId: string) =>
  appsFlyerSdk.logEvent("af_purchase", { documentId });
```

- `native` is the module you passed, typed as react-native-appsflyer's own. Calls on it bypass Junction.
- react-native-appsflyer 6 adds an emitter listener for each `onDeepLink()` call, and every listener receives every result. Junction's listener does not replace yours, and yours does not replace Junction's.
- A Junction holds one source over the `appsflyer` feed; a second throws `INVALID_CONFIGURATION`.

### Move to react-native-appsflyer 7

Use this when the app upgrades react-native-appsflyer to version 7.

- Switch to `@priemskiyyy/junction-appsflyer`. Its factory and types keep these names, and its routes read the same `{ params }`, so the routes move unchanged.
- Register the deep link callback before `init()` by calling `junction.start()` first, and drop the `onDeepLinkListener` option.
- Call `AppsFlyer.start()` inside `registerSessionReadyListener`.
- Expect `provenance.deferred` to be `null` when a result carries no `is_deferred`.

## Common Mistakes

### CRITICAL: Calling `initSdk()` without `onDeepLinkListener: true`

Wrong:

<!-- snippet: check -->

```ts no-check
import appsFlyerSdk from "react-native-appsflyer";
import { junction } from "src/app";

junction.start();
appsFlyerSdk.initSdk({ devKey: "YOUR_DEV_KEY", appId: "id123456789" });
```

Correct:

<!-- snippet: check -->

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

The option defaults to `false`, and without it AppsFlyer delivers no Unified Deep Linking result. The source is attached and no OneLink ever becomes an intent. Source: README.md#what-junction-does-not-normalize.

### CRITICAL: Starting the Junction after `initSdk()`

Wrong:

<!-- snippet: check -->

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

Correct:

<!-- snippet: check -->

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

A link AppsFlyer resolves before the `onDeepLink` listener exists is gone, so the launch link or a deferred link after an install never becomes an intent. Source: README.md#what-junction-does-not-normalize.

### HIGH: Navigating from an `onDeepLink` listener of your own

Wrong:

<!-- snippet: check -->

```ts no-check
import appsFlyerSdk from "react-native-appsflyer";
import { navigation } from "src/navigation";

export const removeListener = appsFlyerSdk.onDeepLink(({ data }) => {
  if (data.deep_link_sub1 === "invite") {
    navigation.navigate("Invite", { inviteId: data.deep_link_value });
  }
});
```

Correct:

```ts
import { junction } from "src/app";
import { navigation } from "src/navigation";

export const invites = junction.subscribe(
  "acceptInvite",
  ({ inviteId }, { commit }) =>
    commit(() => navigation.navigate("Invite", { inviteId })),
  { ready: () => navigation.isReady() },
);
```

Every `onDeepLink` listener receives every result, so yours acts on the same link as Junction's and the app navigates twice. Move that handling into Junction consumers. Source: src/appsFlyer.test.ts.

### HIGH: Routing the OneLink domain through Linking too

Wrong:

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { appsFlyer } from "@priemskiyyy/junction-appsflyer-v6";
import { linking } from "@priemskiyyy/junction-react-native";
import { Linking } from "react-native";
import appsFlyerSdk from "react-native-appsflyer";
import { z } from "zod";

export const junction = new Junction({
  intents: { openDocument: intent(z.object({ documentId: z.string() })) },
  sources: {
    links: linking({ sdk: Linking }),
    campaigns: appsFlyer({ sdk: appsFlyerSdk }),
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
import { appsFlyer } from "@priemskiyyy/junction-appsflyer-v6";
import { linking } from "@priemskiyyy/junction-react-native";
import { Linking } from "react-native";
import appsFlyerSdk from "react-native-appsflyer";
import { z } from "zod";

export const junction = new Junction({
  intents: { openDocument: intent(z.object({ documentId: z.string() })) },
  sources: {
    links: linking({ sdk: Linking }),
    campaigns: appsFlyer({ sdk: appsFlyerSdk }),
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

### MEDIUM: Trusting the declared result fields

A route with `payload: ({ params }) => ({ campaign: params.campaign })`, for an intent whose schema requires `campaign`, refuses every link without one. The package's types say every result has a campaign, but the source passes AppsFlyer's `data` as it arrived. A field the link did not carry is missing, and a required schema field refuses the intent as `invalid-payload`. Make the fields a link may lack optional in the schema, or route on the deep link values your OneLinks always set. Source: README.md#how-an-event-is-mapped.

### MEDIUM: Expecting `NOT_FOUND` or an error to become an intent

A route meant to catch links AppsFlyer could not resolve never runs. The source pushes only `FOUND` results: `NOT_FOUND` is dropped, and `ERROR` and unparsable payloads reach the source's status, so no route sees them. Show a fallback that does not depend on an intent, and report `SOURCE_ERROR` from a subscription to `junction.source("campaigns").status`. Source: src/appsFlyer.ts.

## Completion

- In the bootstrap module, `junction.start()` runs before `initSdk()`. If it runs later, move it above `initSdk()`.
- `initSdk()` passes `onDeepLinkListener: true`. If it does not, add the option.
- A grep finds no `onDeepLink(` call that navigates. If one exists, delete it and route its handling through a consumer.
- A grep finds no Linking route for the OneLink domain. If one exists, delete it; the AppsFlyer source routes those links.
- `junction.inspect("campaigns", { params })` answers `matched` with the intended route for the values of every OneLink you create. If it answers `ignored` or `rejected`, fix the route's `match` or the OneLink's values.
- A test install from a OneLink admits the intent with `provenance.deferred: true`, and a direct open with `false`. If the intent never arrives, check the order of `start()` and `initSdk()`, the option, and the source's status.
