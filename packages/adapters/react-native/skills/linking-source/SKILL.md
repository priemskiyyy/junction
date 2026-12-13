---
name: linking-source
description: "Use when connecting React Native's Linking or the expo-linking module to Junction (@priemskiyyy/junction-react-native): linking({ sdk }), the { url } input that from.<source>.url routes match, the launch URL read through getInitialURL once after the listener exists and what start() reports for it (received, empty, failed), why a second tap or a JavaScript reload becomes a new intent, keeping provider link domains (Branch, AppsFlyer OneLink) and the app's router away from the URLs it routes, leaving it out of web builds, one Linking source per Junction, and junction.source(key).native for openURL and the rest of Linking. Not for declaring intents and URL patterns (declare-intents), starting and observing the Junction (junction-runtime) or links a provider resolves (branch-source, appsflyer-source, appsflyer-v6-source)."
metadata:
  purpose: "Teach how to hand the app's own Linking module to Junction so every Universal Link, App Link and custom-scheme URL, the launch one included, becomes one routed intent, and which duplicates, replays and platform limits the operating system leaves to the app."
  type: core
  library: "@priemskiyyy/junction-react-native"
  library_version: "0.1.0"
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

The source listens to the `url` event of the Linking module the app passes, React Native's `Linking` or `expo-linking`, and reads the URL that launched the app once. It pushes `{ url }` exactly as the operating system delivered it, with no occurrence key and no claim about deferral. It never opens, checks or clears a URL.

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

Linking needs no initialization, so the only ordering rule is junction-runtime's: create the Junction at module scope and call `start()` from the module `index.js` imports, before the root component registers. `start()` installs the `url` listener synchronously and only then calls `getInitialURL()`, so a link that arrives between the two is not lost.

| Option | Meaning                                                                                                                                                       |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk`  | React Native's `Linking`, or `import * as Linking from "expo-linking"`. The source calls only `addEventListener("url")`, its `remove()` and `getInitialURL()` |

Routes read `{ url: string }` (`LinkingInput`): `from.<key>.url(...)` matches it against a pattern and hands `payload` the `params` and `query` it captured. An event route over the same source sees the same `{ url }`.

## Core Patterns

### Route every form a link arrives in

The operating system delivers a Universal Link or App Link as `https://…` and a custom scheme as `myapp://…`; each origin needs its own route, as in the setup. A URL no route matches is `ignored` as `no-route`. Expo Go's `exp://` URLs and development build URLs reach the routes unchanged, so they are ignored unless you route them. Check each URL you ship with `inspect()`, which needs neither `start()` nor a device:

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

Nothing in the query reaches the payload unless the route reads it with `query.single`, `query.all` or `query.has` (declare-intents).

### Know what the launch read reports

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

A link that brings a backgrounded app forward is a live `url` event (`provenance.initial: false`). Linking never sees a deferred link, one opened before the app was installed, so `provenance.deferred` is always `null`; use a provider source for deferred links.

### Expect every open to be a new intent

Linking reports no occurrence id, so the source passes no `interaction` and Junction cannot recognize a repeat:

- Two taps on the same link are two intents.
- A JavaScript reload, a development reload or `Updates.reloadAsync()` starts a new runtime whose `getInitialURL()` answers the launch URL again, so the launch link is admitted again.

Write handlers that are safe to run twice for the same link, such as a navigation to the screen the link names. Do not try to deduplicate by URL: a second tap on the same link is a real request.

### Give each URL one owner

- **Provider domains**: a Branch or AppsFlyer OneLink link also opens through Universal Links or App Links. Leave those domains out of the Linking routes, so the provider's source turns the tap into one intent. Branch and AppsFlyer sources route by params, not by URL, so origin ownership cannot settle it for you.
- **Your router**: React Navigation's `linking` and Expo Router's automatic handling must not also navigate from a URL Junction routes, or one tap navigates twice. Ask Junction which URLs it owns and pass the rest on:

```ts
import { junction } from "src/app";

export const isJunctionUrl = (url: string) =>
  junction.inspect("links", { url }).status === "matched";
```

- **One Linking source**: React Native's `Linking` and `expo-linking` are one native feed (`linking`). A Junction holds one source over it; a second throws `INVALID_CONFIGURATION`.

### Use expo-linking and the native module directly

Pass the `expo-linking` module as `sdk`; its listener and launch read are React Native's, so behaviour is the same. The source never calls Expo's `getLinkingURL()` or `clearInitialURL()`, which stay the app's, and clearing Expo's cached URL does not change what `getInitialURL()` answers.

For anything the source does not wrap, use the module through `junction.source(key).native`, typed as the module you passed. Those calls bypass Junction:

```ts
import { junction } from "src/app";

export const openDocumentInBrowser = (documentId: string) =>
  junction
    .source("links")
    .native.openURL(`https://app.example.com/documents/${documentId}`);
```

The source works on iOS and Android only. On the web the page's address belongs to the router: `getInitialURL()` answers it on every page load and expo-linking reports `window` messages as `url` events with it, so declare the web build's Junction without this source.

## Common Mistakes

### CRITICAL: Routing a provider's link domain through Linking too

Wrong: a Linking route for `https://example.app.link/:code` or a OneLink domain in a Junction that also has a Branch or AppsFlyer source.

Correct: route those links only through the provider's source, by its params, and keep the Linking routes to your own domains and schemes.

The same tap reaches both sources, and nothing deduplicates it: Linking has no occurrence key and the provider sources route by params, so the user gets two intents. Source: README.md#what-junction-does-not-normalize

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

Both claim the `linking` feed, so constructing the Junction throws `INVALID_CONFIGURATION`: one native feed has one owner. Source: src/linking.test.ts

### HIGH: Letting the router navigate from the same URL

Wrong: a `NavigationContainer` with `linking` prefixes that cover the URLs Junction routes, or Expo Router left to handle them.

Correct: give the router no `linking` for those URLs, or filter its `getInitialURL` and `subscribe` with `isJunctionUrl`.

Both act on one tap, so the app navigates twice and whichever navigation lands last wins. Source: README.md#what-junction-does-not-normalize

### HIGH: Shipping the source in a web build

Wrong: one Junction module, with `linking({ sdk: Linking })`, shared by the native and web builds.

Correct: a web build whose Junction leaves the Linking source out and lets the router own the address.

On the web `getInitialURL()` answers the page's own address, so every page load becomes an intent, and expo-linking reports every `window` message, from an embedded widget or a browser extension, as a `url` event. Source: README.md#what-junction-does-not-normalize

### MEDIUM: Expecting a repeat or a reload to be a duplicate

Wrong: a handler that charges, sends or creates something on the assumption that each link runs once.

Correct: a handler that is safe to repeat, or one that confirms with the user before an effect.

The source passes no interaction key, so a second tap, a development reload or `Updates.reloadAsync()` admits the link again as a new intent. Source: README.md#what-junction-does-not-normalize

## Completion

- `junction.inspect("links", { url })` answers `matched` with the intended route for every `https` and custom-scheme URL you ship, and `ignored` for provider domains.
- `start()` reports `received` for the links source when the app is launched from a link, and `empty` when it is launched from the home screen.
- The Junction holds one Linking source, the router does not act on URLs Junction routes, and the web build leaves the source out.
- Handlers produce the right result when the same link arrives twice.
