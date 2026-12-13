---
name: adjust-source
description: "Use when routing the deferred deep link of an Adjust install through Junction with @priemskiyyy/junction-adjust and react-native-adjust 5: adjust({ sdk: config }) over the AdjustConfig the app passes to Adjust.initSdk(), URL routes over input.url, intents that are always deferred: true and never initial, junction.start() before Adjust.initSdk(config), config.disableDeferredDeeplinkOpening(), one source per deep link origin, react-native-adjust keeping only the first deferred deep link callback of the JavaScript runtime, a callback of the app's own that leaves Junction deaf, and dispose() that cannot detach. Not for links that open an installed app (the Linking source), Adjust attribution or event tracking, or declaring intents and starting the Junction (declare-intents, junction-runtime)."
metadata:
  purpose: "Teach how to hand Adjust's deferred deep link to Junction through the AdjustConfig the app already builds, in the one order react-native-adjust wires it, so the link a new install came through becomes exactly one deferred intent and never a second one through the operating system."
  type: core
  library: "@priemskiyyy/junction-adjust"
  library_version: "0.1.0"
sources:
  - src/adjust.ts
  - src/types/AdjustConfigLike.ts
  - src/types/AdjustDeferredDeeplinkLike.ts
  - src/types/AdjustInput.ts
  - src/fakeAdjust.fixture.ts
  - src/adjust.test.ts
  - src/adjust.contracts.ts
  - README.md
  - priemskiyyy/junction:docs/sources/adjust.md
requires:
  - "@priemskiyyy/junction#declare-intents"
  - "@priemskiyyy/junction#junction-runtime"
---

# Adjust source

This skill builds on `@priemskiyyy/junction#declare-intents` and `@priemskiyyy/junction#junction-runtime`; read them first.

The source sets react-native-adjust's deferred deep link callback on the `AdjustConfig` your app builds, and hears the deep link a new install came through once Adjust's attribution for it arrives. It pushes that link as `{ url }`, always claimed `deferred: true`. It never initializes Adjust, opens the link, reads attribution, calls `processDeeplink()` or changes consent, and it has no launch read: a link that opens an installed app belongs to the Linking source.

## Setup

```ts
// src/installs.ts
import { intent, Junction } from "@priemskiyyy/junction";
import { adjust } from "@priemskiyyy/junction-adjust";
import { Adjust, AdjustConfig } from "react-native-adjust";
import { z } from "zod";

const config = new AdjustConfig(
  "your-app-token",
  AdjustConfig.EnvironmentProduction,
);

config.disableDeferredDeeplinkOpening();

export const junction = new Junction({
  intents: {
    openDocument: intent(
      z.strictObject({ documentId: z.string().regex(/^[\w-]{1,64}$/) }),
    ),
  },
  sources: { installs: adjust({ sdk: config }) },
  routes: ({ from }) => ({
    document: from.installs.url({
      url: "myapp://onboarding/documents/:documentId",
      intent: "openDocument",
      payload: ({ params }) => ({ documentId: params.documentId }),
    }),
  }),
});

junction.start();

Adjust.initSdk(config);
```

Import this module from `index.js` before the app registers its root component. `start()` sets the callback synchronously, so `Adjust.initSdk(config)` on the next line wires it; in the other order native never wires it.

| Option | Meaning                                                                                                                                 |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk`  | The `AdjustConfig` your app passes to `Adjust.initSdk()`. The source calls only its `setDeferredDeeplinkCallback()`, once, in `start()` |

Routes read `{ url: string }`: the deep link the Adjust link carries, as Adjust hands it on. The intent's provenance is `initial: false` and `deferred: true`, and the bootstrap report shows this source's launch read as `none`.

## Core Patterns

### Route the deferred deep link with URL routes

The input carries `url`, so `from.<source>.url(...)` routes it exactly as it routes a Linking URL: one pattern per route, `params` from `:name` segments, the query read explicitly. The pattern matches the deep link configured on the Adjust link in the Adjust dashboard, not the Adjust link's own domain.

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { adjust } from "@priemskiyyy/junction-adjust";
import { AdjustConfig } from "react-native-adjust";
import { z } from "zod";

const config = new AdjustConfig(
  "your-app-token",
  AdjustConfig.EnvironmentSandbox,
);

export const invites = new Junction({
  intents: {
    acceptInvite: intent(
      z.strictObject({
        inviteId: z.string().regex(/^[\w-]{1,64}$/),
        referrer: z.string().max(64).optional(),
      }),
    ),
  },
  sources: { installs: adjust({ sdk: config }) },
  routes: ({ from }) => ({
    invite: from.installs.url({
      url: "myapp://onboarding/invites/:inviteId",
      intent: "acceptInvite",
      payload: ({ params, query }) => ({
        inviteId: params.inviteId,
        referrer: query.single("ref"),
      }),
    }),
  }),
});

const inspection = invites.inspect("installs", {
  url: "myapp://onboarding/invites/i-7?ref=spring",
});

if (inspection.status !== "matched") {
  console.warn("The Adjust deep link opens nothing", inspection);
}
```

`inspect()` calls no SDK and needs no `start()`, so a test can prove every deep link configured in the dashboard reaches the intended route. An attribution without a link (Android hands the callback an empty map) pushes nothing and reports no error.

### Expect a live, deferred intent and no launch read

Adjust reports the deferred deep link through its callback once the install's attribution arrives, which can be after the first screen rendered. The source has no `initial()`, so the intent always arrives as a live event: `provenance.initial` is `false`, `provenance.deferred` is `true`. Adjust gives no occurrence id, so every delivery is a new intent. When the same intent is also routed from another source, the provenance tells a deferred install apart:

```ts
import { junction } from "src/installs";
import { navigation } from "src/navigation";

export const documentHandler = junction.subscribe(
  "openDocument",
  ({ documentId }, { provenance, commit }) =>
    commit(() => {
      if (provenance.kind === "source" && provenance.deferred === true) {
        navigation.navigate("Welcome", { next: documentId });

        return;
      }

      navigation.openDocument(documentId);
    }),
  { ready: () => navigation.isReady() },
);
```

### Give Junction the one deferred deep link callback

react-native-adjust keeps the first deferred deep link callback set on any `AdjustConfig` for the life of the JavaScript runtime and ignores every later one; native wires that callback only if the config has it when `Adjust.initSdk()` runs. Three rules follow:

- Call `junction.start()` before `Adjust.initSdk(config)`, from the bootstrap module, never from an effect.
- Do not call `config.setDeferredDeeplinkCallback()` yourself. One set before Junction's leaves Junction deaf; one set after is ignored. Route the link through Junction and handle it in a consumer.
- Keep one Junction per runtime. A second Junction started in the same runtime sets a callback react-native-adjust ignores, and hears nothing.

### Keep the deep link to one owner

Adjust opens the deferred deep link through the operating system by default, so on that first launch the Linking source and any router that handles links receive it too. Junction drops the Linking copy as `owned-by-other-source` when the Adjust source owns the link's origin; a router navigates regardless. `config.disableDeferredDeeplinkOpening()` stops the second delivery and leaves the link to the Adjust source alone.

A URL origin (scheme, host and port) belongs to one source. Declaring routes for the deep link's origin from both the Linking source and the Adjust source throws `INVALID_CONFIGURATION` when the Junction is constructed; if only Linking declares it, the Adjust push is `ignored` as `owned-by-other-source`. Either give the deep links of your Adjust links an origin of their own and route it from the Adjust source (as `myapp://onboarding` above), or use no Adjust source, keep Adjust's opening on and let the Linking source route the link, which then carries no claim of deferral.

### Live with a callback that cannot be removed

react-native-adjust has no removal for this one callback, so `dispose()` removes nothing: Adjust keeps calling it, and Junction ignores what it delivers. Never call `Adjust.componentWillUnmount()` to detach it; that removes every callback your app set on Adjust. `junction.source("installs").native` is your `AdjustConfig`, typed as such; the source supports iOS and Android.

## Common Mistakes

### CRITICAL: Initializing Adjust before starting the Junction

Wrong:

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { adjust } from "@priemskiyyy/junction-adjust";
import { Adjust, AdjustConfig } from "react-native-adjust";
import { z } from "zod";

const config = new AdjustConfig(
  "your-app-token",
  AdjustConfig.EnvironmentProduction,
);

config.disableDeferredDeeplinkOpening();

Adjust.initSdk(config);

export const junction = new Junction({
  intents: { openDocument: intent(z.object({ documentId: z.string() })) },
  sources: { installs: adjust({ sdk: config }) },
});

junction.start();
```

Correct:

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { adjust } from "@priemskiyyy/junction-adjust";
import { Adjust, AdjustConfig } from "react-native-adjust";
import { z } from "zod";

const config = new AdjustConfig(
  "your-app-token",
  AdjustConfig.EnvironmentProduction,
);

config.disableDeferredDeeplinkOpening();

export const junction = new Junction({
  intents: { openDocument: intent(z.object({ documentId: z.string() })) },
  sources: { installs: adjust({ sdk: config }) },
});

junction.start();

Adjust.initSdk(config);
```

Native wires the deferred deep link callback only when the config already has it at `initSdk()`. Set later, the callback exists in JavaScript but is never called, and the source's status still reads `attached`. Source: README.md#what-junction-does-not-normalize.

### CRITICAL: Setting a deferred deep link callback of your own

Wrong:

```ts
import { AdjustConfig } from "react-native-adjust";
import { navigation } from "src/navigation";

const config = new AdjustConfig(
  "your-app-token",
  AdjustConfig.EnvironmentProduction,
);

config.setDeferredDeeplinkCallback(({ deeplink }) => {
  navigation.navigate("Link", { url: deeplink });
});
```

Correct: leave the callback to the source and own the intent in a consumer (`junction.subscribe("openDocument", ...)`, or `useIntent` in a screen).

react-native-adjust keeps the first callback for the life of the runtime. Yours, set first, makes the source's callback a no-op, so Junction never sees a deferred link; set after, yours is ignored. Source: src/fakeAdjust.fixture.ts.

### HIGH: Leaving deferred deep link opening on

Without `config.disableDeferredDeeplinkOpening()`, Adjust also opens the deep link through the operating system on the install's first launch. A router that handles links (React Navigation's `linking`, Expo Router) receives it beside Junction's intent, and so does the Linking source. Disable the opening, or use no Adjust source at all. Source: README.md#what-junction-does-not-normalize.

### HIGH: Routing the deep link's origin from Linking and Adjust both

Wrong:

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { adjust } from "@priemskiyyy/junction-adjust";
import { linking } from "@priemskiyyy/junction-react-native";
import { Linking } from "react-native";
import { AdjustConfig } from "react-native-adjust";
import { z } from "zod";

const config = new AdjustConfig(
  "your-app-token",
  AdjustConfig.EnvironmentProduction,
);

export const junction = new Junction({
  intents: { openDocument: intent(z.object({ documentId: z.string() })) },
  sources: {
    links: linking({ sdk: Linking }),
    installs: adjust({ sdk: config }),
  },
  routes: ({ from }) => ({
    document: from.links.url({
      url: "myapp://documents/:documentId",
      intent: "openDocument",
      payload: ({ params }) => ({ documentId: params.documentId }),
    }),
    deferredDocument: from.installs.url({
      url: "myapp://documents/:documentId",
      intent: "openDocument",
      payload: ({ params }) => ({ documentId: params.documentId }),
    }),
  }),
});
```

Correct: route `myapp://documents` from Linking and give the deep links of your Adjust links their own origin, such as `myapp://onboarding/documents/:documentId`, routed from the Adjust source.

This compiles and throws `JunctionError` `INVALID_CONFIGURATION` when the Junction is constructed: one origin belongs to one source. Dropping the Adjust route instead leaves every deferred link `ignored` as `owned-by-other-source`. Source: docs/sources-and-routes.md#one-input-one-route.

### MEDIUM: Waiting for the deferred link in the launch read

`await junction.start()` never brings the Adjust link, and its report shows the source's launch read as `none`: the source has no `initial()`, and the link arrives as a live event whenever the attribution does. Let the intent wait in the inbox for its consumer instead of holding a screen on `start()`, and do not branch on `provenance.initial` to find it. Source: src/adjust.ts.

### MEDIUM: Passing the Adjust module instead of the config

`adjust({ sdk: Adjust })` does not compile: the source takes the `AdjustConfig` instance, the object whose `setDeferredDeeplinkCallback()` it calls and that your app then passes to `Adjust.initSdk()`. Source: src/adjust.contracts.ts.

## Completion

- `junction.start()` runs in the bootstrap module before `Adjust.initSdk(config)`, on the same config the source was given.
- `config.disableDeferredDeeplinkOpening()` is called, and nothing else in the app calls `setDeferredDeeplinkCallback()` or `Adjust.componentWillUnmount()`.
- `junction.inspect("installs", { url })` answers `matched` for every deep link configured on your Adjust links, and their origin is declared by no Linking route.
- Consumers of these intents need no `provenance.initial`, and read `provenance.deferred` only where a first launch should differ.
