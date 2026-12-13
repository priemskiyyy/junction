---
name: migrate-to-junction
description: "Use when moving a React Native or Expo app's existing deep link, deferred link, notification press or quick action handling onto Junction (@priemskiyyy/junction): inventorying Linking.addEventListener, getInitialURL, Branch.subscribe, AppsFlyer onDeepLink, Adjust callbacks and notification response listeners, replacing a stored pending link with intents, choosing per URL whether Junction or React Navigation / Expo Router owns it, filtering the router's linking config or redirectSystemPath with junction.inspect(), removing the old listeners, and the web build. Not for a new app with no existing handling (start with declare-intents and junction-runtime)."
metadata:
  purpose: "Teach a migration order that never leaves two owners for one entry point: inventory, declare and inspect, start at bootstrap, consume in screens, divide URLs with the router, then delete the old listeners and pending-link state."
  type: core
  library: "@priemskiyyy/junction"
  library_version: "0.1.0"
sources:
  - priemskiyyy/junction:docs/routers.md
  - priemskiyyy/junction:docs/sources.md
  - priemskiyyy/junction:docs/react-native.md
  - priemskiyyy/junction:docs/getting-started.md
  - src/utils/Junction.ts
requires:
  - declare-intents
  - consume-intents
---

# Migrating to Junction

Read declare-intents and consume-intents first; React components consume with react-intents.

Apps usually handle entry points in several places: a `Linking` listener in the root component, a navigation `linking` config, a provider callback, a notification response hook, and a ref or store that keeps a link until the user signs in. Junction replaces all of them with one inbox. The migration's one rule: every entry point has exactly one owner at every step.

## Setup

Inventory every place the app receives an entry point, and what it does with it:

| Search for                                                                                               | Becomes                                               |
| -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `Linking.addEventListener("url"`, `Linking.getInitialURL`, `useURL`                                      | the `linking` source and URL routes                   |
| `NavigationContainer linking`, Expo Router's file routes and `+native-intent`                            | a decision per URL: Junction or the router owns it    |
| `Branch.subscribe`, AppsFlyer `onDeepLink`, Adjust's deferred deep link callback, `DetourProvider` links | the provider's source and event or URL routes         |
| `addNotificationResponseReceivedListener`, `useLastNotificationResponse`, `getLastNotificationResponse`  | the `notifications` source and event routes           |
| A ref, store or storage key holding a "pending deep link" until sign-in or navigation is ready           | an intent that waits: readiness, `account`, `persist` |

## Core Patterns

### Migrate in this order

1. **Declare.** One intent per thing the app can be asked to do, with a strict schema, and one route per URL shape or provider event (declare-intents).
2. **Prove the routes.** For every URL and payload in the inventory, `junction.inspect(source, input)` answers `matched` with the intended route. Do this in a unit test before wiring anything.
3. **Start at bootstrap.** Create the Junction at module scope and call `start()` from the bootstrap module, before any provider SDK's init (junction-runtime).
4. **Consume.** Register a consumer where each intent is fulfilled, with honest `ready` and `match`, and `commit` around the navigation.
5. **Cut over one entry point at a time.** In the same change that routes an entry point through Junction, delete its old listener and any pending-link state. Never ship both.
6. **Divide URLs with the router.** Per URL, Junction or the router acts, never both.

### Replace pending-link state with waiting intents

Code that keeps a URL in a ref until the user signs in, or until navigation is ready, is what the inbox does:

- Waiting for navigation: `ready: () => navigation.isReady()` and a `junction.refresh()` from the container's ready callback.
- Waiting for sign-in: a consumer mounted only while signed in, or `ready: () => isSignedIn()`.
- Waiting for one account: `account` on the intent (bind-accounts).
- Surviving the app being killed meanwhile: `persist` (persist-intents).

### Let the router skip the URLs Junction owns

When Junction owns some links and React Navigation others, give the navigation container a `linking` whose `getInitialURL` and `subscribe` leave out what Junction routes:

```ts
import { Linking } from "react-native";
import { junction } from "src/junction";

const isJunctionUrl = (url: string) =>
  junction.inspect("links", { url }).status === "matched";

export const linking = {
  prefixes: ["myapp://", "https://app.example.com"],
  getInitialURL: async () => {
    const url = await Linking.getInitialURL();

    if (url === null || isJunctionUrl(url)) {
      return null;
    }

    return url;
  },
  subscribe: (listener: (url: string) => void) => {
    const subscription = Linking.addEventListener("url", ({ url }) => {
      if (!isJunctionUrl(url)) {
        listener(url);
      }
    });

    return () => subscription.remove();
  },
};
```

Pass it as `<NavigationContainer linking={linking}>` with the screens' `config`. `inspect()` admits nothing and calls no SDK, so the router may ask it about every URL. To give Junction every link, pass no `linking` at all.

### Let Expo Router map Junction's routes

Expo Router handles every URL the app opens. Its `+native-intent` file can rewrite a URL before navigation, and `inspect()` says what Junction's routes make of it without dispatching:

```ts
import { junction } from "src/junction";

export const redirectSystemPath = ({ path }: { path: string }) => {
  const inspection = junction.inspect("links", { url: path });

  if (
    inspection.status !== "matched" ||
    inspection.intent.name !== "openDocument"
  ) {
    return path;
  }

  return `/workspaces/${inspection.intent.payload.workspaceId}/documents/${inspection.intent.payload.documentId}`;
};
```

When the router owns every URL, leave the Linking source out, or give it no URL routes, and let Junction take what the router never sees: notification presses, quick actions and deferred links after an install.

### Give each provider callback to its source

A provider callback has one owner. Remove the app's own `Branch.subscribe`, `onDeepLink` or response listener when its source takes over, and leave the provider's link domains out of the Linking routes and the router. Each source skill names the provider's own ordering rule: Branch's first subscriber gets the launch link, AppsFlyer keeps one deep link callback, Adjust's callback must be set before `initSdk`.

### Leave the Linking source out of web builds

On the web the page's URL belongs to the router: `getInitialURL()` answers the page's own address, and expo-linking reports every `window` message as a `url` event. Build the web Junction without the Linking source (a platform file such as `junction.web.ts`); notification and other sources work where their SDK does.

## Common Mistakes

### CRITICAL: Keeping the old listener beside the source

Wrong:

```ts
import { Linking } from "react-native";
import { navigation } from "src/navigation";

Linking.addEventListener("url", ({ url }) => {
  const documentId = url.split("/").at(-1);

  if (documentId !== undefined) {
    navigation.openDocument(documentId);
  }
});
```

left in place after `linking({ sdk: Linking })` and a `documentLink` route were added. Every tap now navigates twice, once unvalidated, and whichever lands last wins. Delete the old listener in the change that adds the route. Source: docs/routers.md.

### HIGH: Both the router and Junction acting on one URL

A `NavigationContainer linking` config with `prefixes` that cover a URL Junction also routes opens the screen through the router at once and again through the consumer when it is ready. Filter the router's `getInitialURL` and `subscribe` with `inspect()`, or drop Junction's URL routes for that path. Source: docs/routers.md#junction-owns-the-links.

### HIGH: Keeping a pending-link ref "just in case"

A ref or store that still records the last URL, replayed after sign-in, duplicates the intent Junction kept waiting. Remove it: the inbox is the pending state, visible through `junction.inbox`. Source: docs/mental-model.md.

### HIGH: Starting Junction where the old listener was

The old listener usually lived in the root component's effect. Moving `start()` there starts it after the first render, too late for providers that hand the launch link only to early listeners. Start it from the bootstrap module. Source: docs/react-native.md#create-and-start-it-at-bootstrap.

### MEDIUM: Testing links only in Expo Go

Expo Go opens a project's links as `exp://<host>/--/<path>` under its own scheme, so the app's real scheme and associated domains reach only a development or store build. Verify links on a development build. Source: docs/react-native.md#expo.

### MEDIUM: Expecting a JavaScript reload not to replay the launch link

A development reload or `Updates.reloadAsync()` starts a new runtime: `getInitialURL()` answers the launch URL again, and Linking has no occurrence key, so the launch intent is admitted again. That is expected in development; an app that applies updates while open should expect it in production too. Source: docs/react-native.md#a-javascript-reload.

## Completion

- Every inventoried entry point has one owner: grep finds no `Linking.addEventListener`, provider callback or notification response listener outside a source or the router's filtered `linking`.
- A unit test asserts `junction.inspect()` for every URL shape the app ships.
- No pending-link ref or store remains.
- The web build constructs its Junction without the Linking source.
