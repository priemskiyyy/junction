---
name: adjust-source
description: "Use when routing the deferred deep link of an Adjust install through Junction with @priemskiyyy/junction-adjust and react-native-adjust 5: handing Junction the AdjustConfig before `Adjust.initSdk()`, routing the deep link a new user installed through, telling a deferred install apart in a handler, stopping Adjust from also opening the link, and living with a callback that cannot be removed. Not for links that open an installed app (linking-source), Adjust attribution or event tracking, or declaring intents and starting the Junction (declare-intents, junction-runtime)."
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

## Rules

- Call `junction.start()` before `Adjust.initSdk(config)`, from the bootstrap module (see Initializing Adjust before starting the Junction).
- Never set a deferred deep link callback of your own; handle the intent in a consumer (see Setting a deferred deep link callback of your own).
- Call `config.disableDeferredDeeplinkOpening()` (see Leaving deferred deep link opening on).
- Give the deep links of your Adjust links an origin that only the Adjust source routes (see Keep the deep link to one owner).
- Expect a live intent with `provenance.deferred: true` and no launch read (see Expect a live, deferred intent and no launch read).

The source sets react-native-adjust's deferred deep link callback on the `AdjustConfig` your app builds. It hears the deep link a new install came through once Adjust's attribution for it arrives, and pushes that link as `{ url }`, always claimed `deferred: true`. It never initializes Adjust, opens the link, reads attribution, calls `processDeeplink()` or changes consent. It has no launch read: a link that opens an installed app belongs to the Linking source.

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

Import this module from `index.js` before the app registers its root component. `start()` sets the callback synchronously, so `Adjust.initSdk(config)` on the next line wires it; in the other order native never wires it. react-native-adjust keeps the first deferred deep link callback set on any `AdjustConfig` for the life of the JavaScript runtime and ignores every later one. Native wires that callback only if the config has it when `Adjust.initSdk()` runs. Three rules follow:

- Call `junction.start()` before `Adjust.initSdk(config)`, from the bootstrap module, never from an effect.
- Do not call `config.setDeferredDeeplinkCallback()` yourself. One set before Junction's leaves Junction deaf; one set after is ignored.
- Keep one Junction per runtime. A second Junction started in the same runtime sets a callback react-native-adjust ignores, and hears nothing.

| Option | Meaning                                                                                                                                 |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk`  | The `AdjustConfig` your app passes to `Adjust.initSdk()`. The source calls only its `setDeferredDeeplinkCallback()`, once, in `start()` |

Routes read `{ url: string }`: the deep link the Adjust link carries, as Adjust hands it on. `junction.source("installs").native` is your `AdjustConfig`, typed as such. The source supports iOS and Android.

## Core Patterns

### Route the deferred deep link with URL routes

Use this when you map the deep links configured on your Adjust links to intents.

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

- The input carries `url`, so URL routes work exactly as for a Linking URL: one pattern per route, `params` from `:name` segments, and the query read explicitly.
- The pattern matches the deep link configured on the Adjust link in the Adjust dashboard, not the Adjust link's own domain.
- `inspect()` calls no SDK and needs no `start()`, so a test can prove every deep link configured in the dashboard reaches the intended route.
- An attribution without a link pushes nothing and reports no error. Android hands the callback an empty map in that case.

### Expect a live, deferred intent and no launch read

Use this when a handler must treat a deferred install differently from the same intent arriving through another source.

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

- Adjust reports the deferred deep link through its callback once the install's attribution arrives, which can be after the first screen rendered.
- The source has no `initial()`, so the intent always arrives as a live event. Its provenance is `initial: false` and `deferred: true`, and the bootstrap report shows this source's launch read as `none`.
- Adjust gives no occurrence id, so every delivery is a new intent.

### Keep the deep link to one owner

Use this when the app also has a Linking source or a router that handles links.

| Routes for the deep link's origin are declared by | What happens                                                                                                          |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| the Adjust source only                            | One deferred intent, from the Adjust source                                                                           |
| the Linking source only                           | The Adjust push is `ignored` as `owned-by-other-source`; Linking routes the copy Adjust opens, with no deferral claim |
| both sources                                      | Constructing the Junction throws `INVALID_CONFIGURATION`                                                              |

- A URL origin is its scheme, host and port, and it belongs to one source.
- Adjust also opens the deferred deep link through the operating system by default, so on that first launch the Linking source and any router that handles links receive it too. Junction drops the Linking copy as `owned-by-other-source` when the Adjust source owns the origin; a router navigates regardless.
- `config.disableDeferredDeeplinkOpening()` stops that second delivery and leaves the link to the Adjust source alone.
- Either give the deep links of your Adjust links an origin of their own, routed from the Adjust source (`myapp://onboarding` in the setup), or use no Adjust source, keep Adjust's opening on and let the Linking source route the link.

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

Correct:

```ts
import { junction } from "src/installs";
import { navigation } from "src/navigation";

export const deferredDocuments = junction.subscribe(
  "openDocument",
  ({ documentId }, { commit }) =>
    commit(() => navigation.openDocument(documentId)),
  { ready: () => navigation.isReady() },
);
```

react-native-adjust keeps the first callback for the life of the runtime. Yours, set first, makes the source's callback a no-op, so Junction never sees a deferred link; set after, yours is ignored. Leave the callback to the source and own the intent in a consumer, or with `useIntent` in a screen. Source: src/fakeAdjust.fixture.ts.

### HIGH: Leaving deferred deep link opening on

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

export const junction = new Junction({
  intents: { openDocument: intent(z.object({ documentId: z.string() })) },
  sources: { installs: adjust({ sdk: config }) },
});

junction.start();

Adjust.initSdk(config);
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

Adjust then also opens the deep link through the operating system on the install's first launch. A router that handles links, such as React Navigation's `linking` or Expo Router, receives it beside Junction's intent, and so does the Linking source. Disable the opening, or use no Adjust source at all. Source: README.md#what-junction-does-not-normalize.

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

Correct:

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
      url: "myapp://onboarding/documents/:documentId",
      intent: "openDocument",
      payload: ({ params }) => ({ documentId: params.documentId }),
    }),
  }),
});
```

The wrong version compiles and throws `JunctionError` `INVALID_CONFIGURATION` when the Junction is constructed: one origin belongs to one source. Dropping the Adjust route instead leaves every deferred link `ignored` as `owned-by-other-source`. Source: docs/sources-and-routes.md#one-input-one-route.

### MEDIUM: Waiting for the deferred link in the launch read

`await junction.start()` never brings the Adjust link, and its report shows the source's launch read as `none`: the source has no `initial()`, and the link arrives as a live event whenever the attribution does. Let the intent wait in the inbox for its consumer instead of holding a screen on `start()`, and do not branch on `provenance.initial` to find it. Source: src/adjust.ts.

### MEDIUM: Passing the Adjust module instead of the config

`adjust({ sdk: Adjust })` does not compile. The source takes the `AdjustConfig` instance, the object whose `setDeferredDeeplinkCallback()` it calls and that your app then passes to `Adjust.initSdk()`: write `adjust({ sdk: config })`. Source: src/adjust.contracts.ts.

### MEDIUM: Detaching the callback with `Adjust.componentWillUnmount()`

react-native-adjust has no removal for this one callback, so `dispose()` removes nothing: Adjust keeps calling it, and Junction ignores what it delivers. `Adjust.componentWillUnmount()` does not detach the source; it removes every callback your app set on Adjust. Never call it to stop the source. Source: README.md#what-junction-does-not-normalize.

## Completion

- In the bootstrap module, `junction.start()` runs before `Adjust.initSdk(config)`, on the same config the source was given. If it does not, move `start()` above `initSdk()`.
- A grep finds `config.disableDeferredDeeplinkOpening()` and no `setDeferredDeeplinkCallback(` or `Adjust.componentWillUnmount(` outside the source. If one is found, remove it and handle the intent in a consumer.
- `junction.inspect("installs", { url })` answers `matched` for every deep link configured on your Adjust links, and no Linking route declares their origin. If it does not, fix the pattern or move the deep links to an origin of their own.
- Consumers of these intents need no `provenance.initial`, and read `provenance.deferred` only where a first launch should differ. If a consumer waits for the launch read, let the intent wait in the inbox instead.
