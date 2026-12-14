---
name: detour-source
description: "Use when routing Software Mansion Detour links through Junction with @priemskiyyy/junction-detour and @swmansion/react-native-detour 2: detour({ sdk: Detour }) over the Detour facade, URL routes on detour://<route> URLs with Detour's appended fromDeepLink and linkType parameters removed, deferred taken from linkType, the launch read through Detour.getInitialURL() that waits for the mounted DetourProvider's launch processing, raising timeout.initial for a deferred match over the network, junction.start() before DetourProvider mounts, the launch URL's single reader (never React Navigation's linking or your own getInitialURL() too), Detour's link domains kept out of Linking routes, linkProcessingMode 'all' over 'deferred-only', and leaving the source out of web builds. Not for links Detour does not handle (the Linking source) or declaring intents and starting the Junction (declare-intents, junction-runtime)."
metadata:
  purpose: "Teach how to make Junction the one reader of the links Detour resolves, the deferred one after an install included, by starting it before DetourProvider mounts, routing Detour's detour:// URLs, and giving Detour's launch processing time, so every Detour link becomes exactly one intent with Detour's own claim about deferral."
  type: core
  library: "@priemskiyyy/junction-detour"
  library_version: "0.1.0"
sources:
  - src/detour.ts
  - src/types/DetourLike.ts
  - src/types/DetourInput.ts
  - src/utils/getDetourObservation.ts
  - src/utils/constants/detour.ts
  - src/fakeDetour.fixture.ts
  - src/detour.test.ts
  - src/detour.contracts.ts
  - README.md
  - priemskiyyy/junction:docs/sources/detour.md
requires:
  - "@priemskiyyy/junction#declare-intents"
  - "@priemskiyyy/junction#junction-runtime"
---

# Detour source

This skill builds on `@priemskiyyy/junction#declare-intents` and `@priemskiyyy/junction#junction-runtime`; read them first.

The source listens to the `Detour` facade of `@swmansion/react-native-detour`: every link the mounted `DetourProvider` resolves, the link that opened the app and the deferred link Detour matched for a new install included. It pushes each as `{ url }` on Detour's `detour://` scheme, with `deferred` taken from Detour's `linkType`. It never mounts or configures Detour, sends analytics or clears the provider's link.

## Setup

```tsx
// src/links.tsx
import { intent, Junction } from "@priemskiyyy/junction";
import { detour } from "@priemskiyyy/junction-detour";
import { Detour, DetourProvider } from "@swmansion/react-native-detour";
import type { ReactNode } from "react";
import { z } from "zod";

export const junction = new Junction({
  intents: {
    openDocument: intent(
      z.strictObject({
        documentId: z.string().regex(/^[\w-]{1,64}$/),
        ref: z.string().max(64).optional(),
      }),
    ),
  },
  sources: { links: detour({ sdk: Detour }) },
  routes: ({ from }) => ({
    document: from.links.url({
      url: "detour://documents/:documentId",
      intent: "openDocument",
      payload: ({ params, query }) => ({
        documentId: params.documentId,
        ref: query.single("ref"),
      }),
    }),
  }),
  timeout: { initial: 10_000 },
});

junction.start();

type RootProps = { children: ReactNode };

export const Root = ({ children }: RootProps) => (
  <DetourProvider
    config={{
      appID: "your-detour-app-id",
      apiKey: "your-detour-api-key",
      linkProcessingMode: "all",
    }}
  >
    {children}
  </DetourProvider>
);
```

`junction.start()` runs when the module loads, before React renders `DetourProvider`. `timeout.initial` is raised because the launch read waits for the provider's launch processing, which for a new install includes Detour's network match.

| Option | Meaning                                                                                                                 |
| ------ | ----------------------------------------------------------------------------------------------------------------------- |
| `sdk`  | The SDK's `Detour` facade. The source calls only `addEventListener("url")`, its `remove()`, and `getInitialURL()`, once |

Routes read `{ url: string }`: `detour://` followed by the link's route in your app and the link's own query, without the `fromDeepLink` and `linkType` pair Detour appends.

## Core Patterns

### Route `detour://` URLs

Detour hands every link on as `detour://` and the route inside your app: the path of a Universal Link or App Link after its first segment, or the host and path of a scheme link. URL routes use that scheme, so `detour://documents/:documentId` has the origin `detour://documents`, which only the Detour source declares.

The source removes only the `fromDeepLink=true&linkType=...` pair Detour appends last. A link's own query, parameters named `linkType` or `fromDeepLink` included, reaches the route as Detour serialized it with `URLSearchParams`, and `query` decodes it as for any URL. `inspect()` takes the input the source pushes, so check a link without Detour's pair:

```ts
import { junction } from "src/links";

const inspection = junction.inspect("links", {
  url: "detour://documents/d-42?ref=mail",
});

if (
  inspection.status === "matched" &&
  inspection.intent.name === "openDocument"
) {
  console.log(
    inspection.intent.payload.documentId,
    inspection.intent.payload.ref,
  );
}
```

### Read the launch and deferral as Detour reports them

- The launch read is `Detour.getInitialURL()`. It settles once the mounted provider finished its launch processing, with the link that opened the app, the deferred link Detour matched for a new install, or nothing (`empty`). Its intent has `provenance.initial: true`.
- Every link the provider resolves while the app runs arrives through the listener, with `provenance.initial: false`.
- `provenance.deferred` is `true` for `linkType=deferred`, `false` for `verified` and `scheme`, and `null` for a URL that lacks the pair, about which the source claims nothing.
- Past `timeout.initial`, `start()` resolves with the launch read `timed-out`, and the link is still admitted as initial when the provider finishes. The default 2 seconds is often too short for a deferred match; 10 seconds delays only code that awaits `start()`.
- Detour reports no occurrence id, so every link is a new intent, and a link Detour refuses (a Universal Link past its click limit) never reaches the source.

### Make Junction the only reader, started first

Detour's facade keeps the first link it resolves during launch processing for `getInitialURL()`, hands that URL to the calls waiting when processing ends, or else to the first call after, and never again. After processing, it hands a link only to the listeners it has at that moment. Therefore:

- Start the Junction at module scope, before `DetourProvider` mounts. A listener added later misses what the provider resolved meanwhile, and while processing runs without a listener, a later link replaces the kept one.
- Give `Detour` to nothing else. React Navigation's `linking` with `Detour.getInitialURL`, or a `getInitialURL()` call of your own, either receives the launch link too (two navigations) or takes it from Junction, which then reads `empty`.
- Leave Detour's link domains out of the Linking source's routes. In `linkProcessingMode` `"all"` (the default) and `"web-only"`, the provider listens to React Native's Linking itself, so a Linking route for the same Universal Link makes each tap a second intent, from another origin.

### Keep `linkProcessingMode` at `"all"`

| Mode              | What reaches the source                                                                                              |
| ----------------- | -------------------------------------------------------------------------------------------------------------------- |
| `"all"`           | Deferred links, Universal Links and App Links at launch and while running, and scheme links                          |
| `"web-only"`      | The same without scheme links, which Detour drops                                                                    |
| `"deferred-only"` | Only the deferred link. Links opened in an installed app are not processed: no Linking listener, no launch URL check |

`"deferred-only"` is meant for Detour's own Expo Router intent handler. With Junction, a Detour link opened in an installed app skips Detour's short link resolution and click limit check and reaches a Linking source as its raw `https://` short URL, which no route of yours matches.

### Leave the source out of web builds

On web, `DetourProvider` renders its children without processing any link, and `getInitialURL()` never settles, so `start()` waits the whole `timeout.initial` and the source reads `timed-out`. Build the web Junction without the Detour source and its routes, for example from a platform-specific module (`links.web.tsx` beside `links.tsx`). `dispose()` removes the listener and touches the facade no further.

## Common Mistakes

### CRITICAL: Giving Detour to React Navigation's linking as well

Wrong:

```ts
import { Detour } from "@swmansion/react-native-detour";

export const linkingConfig = {
  prefixes: ["detour://"],
  getInitialURL: Detour.getInitialURL,
  subscribe: (listener: (url: string) => void) => {
    const subscription = Detour.addEventListener("url", ({ url }) =>
      listener(url),
    );

    return () => subscription.remove();
  },
};
```

Correct: leave `getInitialURL` and `subscribe` for Detour out of the navigation container's `linking`, and own the intents in consumers, such as `junction.subscribe("openDocument", ...)` or `useIntent` in a screen.

Detour hands the launch URL to the calls waiting when launch processing ends and never again: waiting beside Junction, React Navigation navigates to the launch link while Junction's intent does too; calling later, one of them reads nothing. Every live link reaches both listeners. Source: README.md#what-junction-does-not-normalize.

### HIGH: Routing Detour's link domain from the Linking source

Wrong:

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { detour } from "@priemskiyyy/junction-detour";
import { linking } from "@priemskiyyy/junction-react-native";
import { Detour } from "@swmansion/react-native-detour";
import { Linking } from "react-native";
import { z } from "zod";

export const junction = new Junction({
  intents: { openDocument: intent(z.object({ documentId: z.string() })) },
  sources: {
    links: linking({ sdk: Linking }),
    detourLinks: detour({ sdk: Detour }),
  },
  routes: ({ from }) => ({
    universal: from.links.url({
      url: "https://go.example.com/:appId/documents/:documentId",
      intent: "openDocument",
      payload: ({ params }) => ({ documentId: params.documentId }),
    }),
    detourDocument: from.detourLinks.url({
      url: "detour://documents/:documentId",
      intent: "openDocument",
      payload: ({ params }) => ({ documentId: params.documentId }),
    }),
  }),
});
```

Correct: keep the `detourDocument` route and drop the Linking route for your Detour link domain (`go.example.com` here); keep Linking routes for domains Detour does not serve.

The provider listens to Linking itself in `"all"` and `"web-only"` modes and hands the same tap on as `detour://documents/...`. The two URLs have different origins, so origin ownership cannot merge them, and one tap becomes two intents. Source: README.md#what-junction-does-not-normalize.

### HIGH: Starting the Junction late

A `junction.start()` that runs well after `DetourProvider` mounted, such as one in a screen shown after sign-in, leaves Detour without a listener meanwhile. A link resolved after launch processing then reaches no listener and is lost, and a second link resolved during processing replaces the kept launch link. Start the Junction at module scope, in the module that creates it or the bootstrap module `index.js` imports. Source: src/fakeDetour.fixture.ts.

### MEDIUM: Reading a timed-out launch read as no link

With the default `timeout.initial` of 2 seconds, a new install's network match often outlasts the launch read: `start()` reports `timed-out` and the source's status carries `INITIAL_READ_TIMED_OUT` until the link arrives and is admitted as initial. Raise `timeout.initial` (10 000 ms) rather than treating `timed-out` as "no deferred link", and never hold the first render on `start()`. Source: README.md#create-a-junction.

### MEDIUM: Switching to `linkProcessingMode: "deferred-only"`

The mode drops the provider's Linking listener and launch URL check, and with them the short link resolution and click limit check of every link opened in an installed app: only the deferred link reaches the source, and a Detour short link arrives at a Linking source unresolved. Keep `"all"`. Source: README.md#what-junction-does-not-normalize.

### MEDIUM: Shipping the Detour source in a web build

On web the provider processes no link and `getInitialURL()` never settles, so every web start spends `timeout.initial` on a launch read that ends `timed-out`. Leave the source out of the web Junction. Source: README.md#capabilities.

## Completion

- `junction.start()` runs at module scope before `DetourProvider` renders, and `timeout.initial` covers Detour's deferred match.
- Nothing but the Detour source reads `Detour.getInitialURL()` or adds a `Detour` listener, and no Linking route declares a Detour link domain.
- `junction.inspect("links", { url })` answers `matched` for the `detour://` form of every link you ship, written without Detour's appended pair.
- `DetourProvider` keeps `linkProcessingMode: "all"`, and the web build constructs its Junction without the Detour source.
