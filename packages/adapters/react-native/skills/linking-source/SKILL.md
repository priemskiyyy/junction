---
name: linking-source
description: "Use when connecting React Native's Linking or expo-linking to Junction with @priemskiyyy/junction-react-native: turning Universal Links, App Links and custom-scheme URLs into intents, reading the URL that launched the app, handling a second tap or a reload of the same link, keeping provider link domains and the app's router off the URLs Junction routes, and leaving Linking out of web builds. Not for declaring intents and URL patterns (declare-intents), starting the Junction (junction-runtime) or links a provider resolves (branch-source, appsflyer-source)."
metadata:
  purpose: "Teach how to hand the app's own Linking module to Junction so every Universal Link, App Link and custom-scheme URL, the launch one included, becomes one routed intent, and which duplicates, replays and platform limits the operating system leaves to the app."
  type: core
  library: "@priemskiyyy/junction-react-native"
  library_version: "0.1.3"
sources:
  - src/linking.ts
  - src/types/LinkingInput.ts
  - src/types/LinkingLike.ts
  - src/types/LinkingSourceOptions.ts
  - src/utils/constants/linking.ts
  - src/linking.test.ts
  - src/fakeExpoLinking.fixture.ts
  - README.md
  - priemskiyyy/junction:docs/sources/linking.md
requires:
  - "@priemskiyyy/junction#declare-intents"
  - "@priemskiyyy/junction#junction-runtime"
---

# Linking source

This skill builds on `@priemskiyyy/junction#declare-intents` and `@priemskiyyy/junction#junction-runtime`; read them first.

## Rules

- Give every origin a link arrives from its own URL route, and check each URL you ship with `inspect()` (see Route every form a link arrives in).
- Write link handlers that are safe to run twice for the same link (see Expect every open to be a new intent).
- Keep Branch and AppsFlyer link domains out of the Linking routes (see Routing a provider's link domain through Linking too).
- Let the router skip the URLs Junction routes (see Letting the router navigate from the same URL).
- Hold one Linking source per Junction (see Two Linking sources in one Junction).
- Build the web Junction without this source (see Shipping the source in a web build).

The source listens to the `url` event of the Linking module the app passes: React Native's `Linking` or `expo-linking`. It also reads the URL that launched the app, once. It pushes `{ url }` exactly as the operating system delivered it, with no interaction key and no claim about deferral. It never opens, checks or clears a URL.

## Setup

```ts
// src/app.ts
import { intent, Junction } from "@priemskiyyy/junction";
import { linking } from "@priemskiyyy/junction-react-native";
import { Linking } from "react-native";
import { z } from "zod";

export const junction = new Junction({
  intents: {
    openDocument: intent(
      z.strictObject({ documentId: z.string().regex(/^[\w-]{1,64}$/) }),
    ),
  },
  sources: { links: linking({ sdk: Linking }) },
  routes: ({ from }) => ({
    documentLink: from.links.url({
      url: "https://app.example.com/documents/:documentId",
      intent: "openDocument",
      payload: ({ params }) => ({ documentId: params.documentId }),
    }),
    documentScheme: from.links.url({
      url: "myapp://documents/:documentId",
      intent: "openDocument",
      payload: ({ params }) => ({ documentId: params.documentId }),
    }),
  }),
});

junction.start();
```

Linking needs no initialization, so the only ordering rule is junction-runtime's. Create the Junction at module scope and call `start()` from the bootstrap module, before the root component registers. `start()` installs the `url` listener synchronously and only then calls `getInitialURL()`, so a link that arrives between the two is not lost.

| Option | Meaning                                                                                                                                                       |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk`  | React Native's `Linking`, or `import * as Linking from "expo-linking"`. The source calls only `addEventListener("url")`, its `remove()` and `getInitialURL()` |

Routes read `{ url: string }`, the `LinkingInput` type. A URL route matches it against a pattern and hands `payload` the `params` and `query` it captured. An event route over the same source sees the same `{ url }`.

## Core Patterns

### Route every form a link arrives in

Use this when you add a link shape the app should open.

```ts
import { junction } from "src/app";

const inspection = junction.inspect("links", {
  url: "myapp://documents/d-42?ref=mail",
});

if (
  inspection.status === "matched" &&
  inspection.intent.name === "openDocument"
) {
  console.log(inspection.route.id, inspection.intent.payload.documentId);
}
```

- The operating system delivers a Universal Link or an App Link as `https://…` and a custom scheme as `myapp://…`. Each origin needs its own route, as in the setup.
- A URL no route matches is `ignored` as `no-route`. Expo Go's `exp://` URLs and development build URLs reach the routes unchanged, so they are ignored unless you route them.
- Nothing in the query reaches the payload unless the route reads it with `query.single`, `query.all` or `query.has` (declare-intents).
- `inspect()` needs neither `start()` nor a device, so check every URL you ship with it.

### Know what the launch read reports

Use this when code depends on the link that launched the app.

```ts
import { junction } from "src/app";

const report = await junction.start();
const links = report.sources.find(({ name }) => name === "links");

if (links?.initial === "failed") {
  console.warn("The launch URL could not be read; later links still arrive");
}
```

| `getInitialURL()`              | `start()` reports | What happens                                                    |
| ------------------------------ | ----------------- | --------------------------------------------------------------- |
| resolves a URL                 | `received`        | Routed like any link; its intent has `provenance.initial: true` |
| resolves `null` or `undefined` | `empty`           | Nothing is admitted                                             |
| rejects                        | `failed`          | The error is on the source's status; the listener stays         |
| outlives `timeout.initial`     | `timed-out`       | The URL is still admitted as the launch when it resolves        |

- A link that brings a backgrounded app forward is a live `url` event, with `provenance.initial: false`.
- On Android a launch read that begins without an activity, as in a background task, waits until there is one. The source pushes the launch URL with `age: 0`, so its deadline counts from the answer and not from the background task.
- Linking never sees a deferred link, one opened before the app was installed, so `provenance.deferred` is always `null`. Use a provider source for deferred links.

### Expect every open to be a new intent

Use this when you write the handler of a link intent.

```ts
import { junction } from "src/app";
import { navigation } from "src/navigation";

export const documentLinks = junction.subscribe(
  "openDocument",
  ({ documentId }, { commit }) =>
    commit(() => navigation.openDocument(documentId)),
  { ready: () => navigation.isReady() },
);
```

- Linking reports no occurrence id, so the source passes no interaction key and Junction cannot recognize a repeat. Two taps on the same link are two intents.
- A JavaScript reload, a development reload or `Updates.reloadAsync()` starts a new runtime. Its `getInitialURL()` answers the launch URL again, so the launch link is admitted again.
- On Android a link can open a new activity while JavaScript goes on running, for example after the back button closed the app. React Native emits no `url` event for it, so Junction does not see it.
- A navigation to the screen the link names is safe to run twice. Do not deduplicate by URL: a second tap on the same link is a real request.

### Give each URL one owner

Use this when the app also has a provider source or a router that handles links.

```ts
import { junction } from "src/app";

export const isJunctionUrl = (url: string) =>
  junction.inspect("links", { url }).status === "matched";
```

- A Branch or AppsFlyer OneLink link also opens through Universal Links or App Links. Branch and AppsFlyer sources route by params, not by URL, so origin ownership cannot settle the overlap: leave those domains out of the Linking routes.
- React Navigation's `linking` and Expo Router's automatic handling must not also navigate from a URL Junction routes. Ask `isJunctionUrl` and pass the rest on.
- React Native's `Linking` and `expo-linking` are one native feed, `linking`. A Junction holds one source over it; a second throws `INVALID_CONFIGURATION`.

### Reach the rest of Linking through `native`

Use this when the app needs a Linking call the source does not wrap.

```ts
import { junction } from "src/app";

export const openDocumentInBrowser = (documentId: string) =>
  junction
    .source("links")
    .native.openURL(`https://app.example.com/documents/${documentId}`);
```

- `junction.source(key).native` is the module you passed, typed as that module. Calls on it bypass Junction.
- Passing `expo-linking` as `sdk` behaves the same: its listener and its launch read are React Native's.
- The source never calls Expo's `getLinkingURL()` or `clearInitialURL()`, which stay the app's. Clearing Expo's cached URL does not change what `getInitialURL()` answers.
- The source works on iOS and Android only.

## Common Mistakes

### CRITICAL: Routing a provider's link domain through Linking too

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
    referral: from.referrals.event({
      intent: "openDocument",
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
    documentLink: from.links.url({
      url: "https://app.example.com/documents/:documentId",
      intent: "openDocument",
      payload: ({ params }) => ({ documentId: params.documentId }),
    }),
    referral: from.referrals.event({
      intent: "openDocument",
      payload: ({ params }) => ({ documentId: params.document_id }),
    }),
  }),
});
```

The same tap reaches both sources, and nothing deduplicates it: Linking has no interaction key and the provider sources route by params, so the user gets two intents. Keep the Linking routes to your own domains and schemes. Source: README.md#what-junction-does-not-normalize.

### HIGH: Two Linking sources in one Junction

Wrong:

```ts
import { Junction } from "@priemskiyyy/junction";
import { linking } from "@priemskiyyy/junction-react-native";
import * as ExpoLinking from "expo-linking";
import { Linking } from "react-native";

export const junction = new Junction({
  intents: {},
  sources: {
    links: linking({ sdk: Linking }),
    expoLinks: linking({ sdk: ExpoLinking }),
  },
});
```

Correct:

```ts
import { Junction } from "@priemskiyyy/junction";
import { linking } from "@priemskiyyy/junction-react-native";
import * as Linking from "expo-linking";

export const junction = new Junction({
  intents: {},
  sources: { links: linking({ sdk: Linking }) },
});
```

Both claim the `linking` feed, so constructing the Junction throws `INVALID_CONFIGURATION`: one native feed has one owner. Source: src/linking.test.ts.

### HIGH: Letting the router navigate from the same URL

Wrong:

```ts
export const navigationLinking = {
  prefixes: ["https://app.example.com", "myapp://"],
  config: { screens: { Document: "documents/:documentId" } },
};
```

Correct:

```ts
import { Linking } from "react-native";
import { junction } from "src/app";

const isJunctionUrl = (url: string) =>
  junction.inspect("links", { url }).status === "matched";

export const navigationLinking = {
  prefixes: ["https://app.example.com", "myapp://"],
  config: { screens: { Settings: "settings" } },
  getInitialURL: async () => {
    const url = await Linking.getInitialURL();

    if (url === null || isJunctionUrl(url)) {
      return null;
    }

    return url;
  },
  subscribe: (listener: (url: string) => void) => {
    const subscription = Linking.addEventListener("url", ({ url }) => {
      if (isJunctionUrl(url)) {
        return;
      }

      listener(url);
    });

    return () => subscription.remove();
  },
};
```

Both act on one tap, so the app navigates twice and whichever navigation lands last wins. Filter the router's `getInitialURL` and `subscribe` with `isJunctionUrl`. Or give the router no `linking` for those URLs. Source: README.md#what-junction-does-not-normalize.

### HIGH: Shipping the source in a web build

Wrong:

```ts
// src/app.ts, bundled for iOS, Android and the web
import { intent, Junction } from "@priemskiyyy/junction";
import { linking } from "@priemskiyyy/junction-react-native";
import { Linking } from "react-native";
import { z } from "zod";

export const junction = new Junction({
  intents: { openDocument: intent(z.object({ documentId: z.string() })) },
  sources: { links: linking({ sdk: Linking }) },
});
```

Correct:

```ts
// src/app.web.ts, which the web bundler picks over src/app.ts
import { intent, Junction } from "@priemskiyyy/junction";
import { z } from "zod";

export const junction = new Junction({
  intents: { openDocument: intent(z.object({ documentId: z.string() })) },
});
```

On the web the page's address belongs to the router. `getInitialURL()` answers it on every page load, so every load becomes an intent, and expo-linking reports every `window` message, from an embedded widget or a browser extension, as a `url` event. Source: README.md#what-junction-does-not-normalize.

### MEDIUM: Expecting a repeat or a reload to be a duplicate

A handler that charges, sends or creates something on the assumption that each link runs once runs that effect again. The source passes no interaction key, so a second tap, a development reload or `Updates.reloadAsync()` admits the link again as a new intent. Make the handler safe to repeat, or navigate to a screen that confirms with the user before the effect. Source: README.md#what-junction-does-not-normalize.

## Completion

- For every `https` and custom-scheme URL you ship, `junction.inspect("links", { url })` answers `matched` with the intended route. For a provider domain it answers `ignored`. If either fails, fix the pattern or remove the provider domain's route.
- Launched from a link, the app's `start()` report shows `received` for the links source; launched from the home screen, `empty`. If it shows `failed`, read the error on `junction.source("links").status`.
- A grep finds one `linking(` call per Junction, no router `linking` that covers Junction's URLs unfiltered, and no Linking source in the web build. If one is found, apply the matching Common Mistake's fix.
- Opening the same link twice produces the right result both times. If it does not, make the handler navigate instead of performing the effect.
