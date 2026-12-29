---
name: migrate-to-junction
description: "Use when moving a React Native or Expo app's existing deep link, deferred link, notification press or quick action handling onto @priemskiyyy/junction: list every listener and stored pending link, replace them with intents, cut over one entry point at a time, decide per URL whether Junction or React Navigation or Expo Router acts, delete the old listeners, and build for the web. Not for a new app with no existing handling (start with declare-intents and junction-runtime)."
metadata:
  purpose: "Teach a migration order that never leaves two owners for one entry point: inventory, declare and inspect, start at bootstrap, consume in screens, divide URLs with the router, then delete the old listeners and pending-link state."
  type: core
  library: "@priemskiyyy/junction"
  library_version: "0.1.2"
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

Read declare-intents and consume-intents first. React components consume with react-intents.

## Rules

- Give every entry point exactly one owner at every step of the migration (see Cut over in this order).
- Delete the old listener in the change that adds its route (see CRITICAL: Keeping the old listener beside the source).
- Decide per URL whether Junction or the router acts, never both (see Divide URLs with the router).
- Replace a stored pending link with an intent that waits, then delete the store (see Replace stored pending links with intents that wait).
- Start the Junction from the bootstrap module, not where the old listener lived (see HIGH: Starting Junction where the old listener was).
- Build the web Junction without the Linking source (see Build the web without the Linking source).

Apps handle entry points in several places: a `Linking` listener in the root component, a navigation linking config, a provider callback, a notification response hook, and a ref or store that keeps a link until sign-in. Junction replaces them with one inbox. The migration has one rule: every entry point has exactly one owner at every step.

## Setup

List what the app handles today, and what each piece becomes:

| Today                                                                         | Becomes                                                 |
| ----------------------------------------------------------------------------- | ------------------------------------------------------- |
| `Linking.addEventListener("url")`, `Linking.getInitialURL`                    | The linking source and URL routes                       |
| Expo's `useURL`                                                               | The linking source and URL routes                       |
| `NavigationContainer` linking, Expo Router's file routes and `+native-intent` | A decision per URL (see Divide URLs with the router)    |
| `Branch.subscribe`, AppsFlyer `onDeepLink`                                    | The provider's source, with event or URL routes         |
| Adjust's deferred deep link callback, `DetourProvider` links                  | The provider's source, with event or URL routes         |
| `addNotificationResponseReceivedListener`, `useLastNotificationResponse`      | The notifications source and event routes               |
| `getLastNotificationResponse`                                                 | The notifications source and event routes               |
| `chime.interactions.consume()` of `@priemskiyyy/chime`                        | The Chime source and event routes                       |
| A ref, store or storage key holding a pending deep link                       | An intent that waits: readiness, `account` or `persist` |

## Core Patterns

### Cut over in this order

Use this when planning the migration, before changing any listener.

1. **Declare.** One intent per thing the app can do, with a strict schema, and one route per URL shape or provider event (declare-intents).
2. **Prove the routes.** `junction.inspect()` answers `matched` for every URL and payload in the inventory. Assert it in a unit test before wiring anything.
3. **Start at bootstrap.** Create the Junction at module scope and call `start()` from the bootstrap module, before any provider SDK initializes (junction-runtime).
4. **Consume.** Put a consumer where each intent is fulfilled, with an honest `ready` and `match`, and `commit` around navigation.
5. **Cut over one entry point at a time.** The same change routes it through Junction and deletes the old listener and pending-link state. Never ship both.
6. **Divide URLs with the router.** For each URL, either Junction or the router acts, never both.

```ts
import { describe, expect, it } from "vitest";
import { junction } from "src/junction";

describe("shipped links", () => {
  it("routes a document link", () => {
    expect(
      junction.inspect("links", {
        url: "https://app.example.com/workspaces/w-1/documents/d-1",
      }).status,
    ).toBe("matched");
  });
});
```

### Replace stored pending links with intents that wait

Use this when the old code keeps a link in a ref, a store or storage until the app can act on it.

| The old code waits for    | The intent waits through                                                       |
| ------------------------- | ------------------------------------------------------------------------------ |
| Navigation to be ready    | A `ready` getter, and `junction.refresh()` from the container's ready callback |
| Sign-in                   | A consumer mounted only while signed in, or `ready: () => isSignedIn()`        |
| A particular account      | `account` on the intent (bind-accounts)                                        |
| The app to survive a kill | `persist` (persist-intents)                                                    |

```ts
import { authStore } from "src/auth";
import { junction } from "src/junction";
import { navigation } from "src/navigation";

const isSignedIn = () => {
  const auth = authStore.get();

  return auth.state === "ready" && auth.user !== null;
};

export const documents = junction.subscribe(
  "openDocument",
  ({ documentId }, { commit }) =>
    commit(() => navigation.openDocument(documentId)),
  { ready: isSignedIn },
);

export const stopRefreshing = authStore.subscribe(junction.refresh);
```

### Divide URLs with the router

Use this when React Navigation's `linking` config handles URLs that Junction routes too.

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

- Pass it as `<NavigationContainer linking={linking}>`, together with the screens' `config`.
- `inspect()` admits nothing and calls no SDK, so the router may ask it about every URL.
- To give Junction every link, pass no `linking` at all.

### Rewrite URLs for Expo Router

Use this when the app uses Expo Router, which handles every URL itself.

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

- `+native-intent` can rewrite a URL before navigation, and `inspect()` says what Junction makes of it without dispatching anything.
- When the router owns every URL, leave the Linking source out or give it no URL routes. Junction still takes notification presses, quick actions and deferred links after an install.

### Give each provider callback one owner

Use this when replacing a provider's own callback, such as Branch, AppsFlyer, Adjust or notification responses, with its source.

- Remove the app's own `Branch.subscribe`, `onDeepLink` or response listener when its source takes over.
- Keep the provider's link domains out of the Linking routes and out of the router.
- Each source skill states its ordering rule:

| Provider  | Ordering rule                             |
| --------- | ----------------------------------------- |
| Branch    | The first subscriber gets the launch link |
| AppsFlyer | The SDK keeps one deep link callback      |
| Adjust    | Its callback must be set before `initSdk` |

### Build the web without the Linking source

Use this when the same app also builds for the web.

```ts
// src/junction.web.ts
import { intent, Junction } from "@priemskiyyy/junction";
import { z } from "zod";

export const junction = new Junction({
  intents: {
    showAnnouncement: intent(z.object({ announcementId: z.string() })),
  },
});
```

- On the web, `getInitialURL()` answers the page's own address, and expo-linking reports every window message as a `url` event.
- A platform file, `junction.web.ts`, builds the web Junction without the Linking source.
- Other sources work wherever their SDK does.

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

Correct: the route alone, with the listener deleted in the same change.

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { linking } from "@priemskiyyy/junction-react-native";
import { Linking } from "react-native";
import { z } from "zod";

export const junction = new Junction({
  intents: {
    openDocument: intent(
      z.object({
        workspaceId: z.string().min(1),
        documentId: z.string().min(1),
      }),
    ),
  },
  sources: { links: linking({ sdk: Linking }) },
  routes: ({ from }) => ({
    documentLink: from.links.url({
      url: "https://app.example.com/workspaces/:workspaceId/documents/:documentId",
      intent: "openDocument",
      payload: ({ params }) => ({
        workspaceId: params.workspaceId,
        documentId: params.documentId,
      }),
    }),
  }),
});
```

With both in place, every tap navigates twice: once validated by Junction and once unvalidated by the old code, and whichever runs last wins. Source: docs/routers.md.

### HIGH: The router and Junction both acting on one URL

Wrong:

```ts
export const linking = {
  prefixes: ["myapp://", "https://app.example.com"],
  config: {
    screens: { Document: "workspaces/:workspaceId/documents/:documentId" },
  },
};
```

Correct:

```ts
import { Linking } from "react-native";
import { junction } from "src/junction";

const isJunctionUrl = (url: string) =>
  junction.inspect("links", { url }).status === "matched";

export const linking = {
  prefixes: ["myapp://", "https://app.example.com"],
  config: {
    screens: { Document: "workspaces/:workspaceId/documents/:documentId" },
  },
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

When Junction also routes the document URL, the router opens the screen at once and the consumer opens it again once ready. Filter `getInitialURL` and `subscribe` with `inspect()`, or drop Junction's URL routes for that path. Source: docs/routers.md#junction-owns-the-links.

### HIGH: Keeping a pending-link ref just in case

Wrong:

```ts
import { authStore } from "src/auth";
import { navigation } from "src/navigation";

export const pendingDocument: { current: string | null } = { current: null };

export const stopReplaying = authStore.subscribe(() => {
  const auth = authStore.get();

  if (auth.state !== "ready" || auth.user === null) {
    return;
  }

  if (pendingDocument.current !== null) {
    navigation.openDocument(pendingDocument.current);
    pendingDocument.current = null;
  }
});
```

Correct:

```ts
import { authStore } from "src/auth";
import { junction } from "src/junction";
import { navigation } from "src/navigation";

const isSignedIn = () => {
  const auth = authStore.get();

  return auth.state === "ready" && auth.user !== null;
};

export const documents = junction.subscribe(
  "openDocument",
  ({ documentId }, { commit }) =>
    commit(() => navigation.openDocument(documentId)),
  { ready: isSignedIn },
);

export const stopRefreshing = authStore.subscribe(junction.refresh);
```

Replayed after sign-in, the stored link duplicates the intent that was already waiting for it. The inbox is the pending state, visible through `junction.inbox`. Source: docs/mental-model.md.

### HIGH: Starting Junction where the old listener was

Wrong:

```tsx
import { useEffect } from "react";
import { junction } from "src/junction";

export const App = () => {
  useEffect(() => {
    junction.start();
  }, []);

  return null;
};
```

Correct:

```ts
// index.ts
import { junction } from "src/junction";

junction.start();
```

A root component's effect runs after the first render, too late for providers that hand their launch result only to early listeners. Start from the bootstrap module. Source: docs/react-native.md#create-and-start-it-at-bootstrap.

### MEDIUM: Testing links in Expo Go

Expo Go opens links as `exp://<host>/--/<path>`. The real scheme and associated domains reach only a development or store build. Source: docs/react-native.md#expo.

### MEDIUM: Expecting a reload not to replay the launch link

A reload, in development or through `Updates.reloadAsync()`, starts a new JavaScript runtime. `getInitialURL()` answers the launch URL again, and Linking has no occurrence key, so the link is admitted again. That is expected in development, and in production for apps that update while open. Source: docs/react-native.md#a-javascript-reload.

## Completion

- A search for `Linking.addEventListener`, provider callbacks and notification response listeners finds them only inside a source or the filtered `linking` config. If one remains elsewhere, delete it in the change that routes its entry point.
- A unit test asserts `junction.inspect()` for every URL shape the app ships. If one answers `ignored` or `rejected`, fix its route before cutting over.
- No pending-link ref or store remains. If one does, replace it with the waiting rule from Replace stored pending links with intents that wait, and delete it.
- The web build constructs its Junction without the Linking source. If it includes it, move the web Junction into `junction.web.ts`.
