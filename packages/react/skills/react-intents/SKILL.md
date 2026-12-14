---
name: react-intents
description: "Use when React or React Native components consume or observe Junction (@priemskiyyy/junction-react): JunctionProvider and the Register augmentation (junction: typeof junction), useIntent(name, handler, options) in the screen that owns an intent, match and ready from props and state, ready getters for navigation readiness with junction.refresh(), scope, fallback shells, unmount interrupting the running attempt, useInbox with a selector, useSourceStatus, useJunction for dispatch, retry and cancel, Strict Mode and server rendering. Not for creating or starting the Junction (junction-runtime) or the handler's execution API (consume-intents)."
metadata:
  purpose: "Teach how a mounted component owns an intent through useIntent, with match and ready taken from its latest render, why the provider never starts or disposes the Junction, and how to observe the inbox and sources through selectors that render only on real changes."
  type: framework
  library: "@priemskiyyy/junction-react"
  library_version: "0.1.0"
  framework: react
sources:
  - src/hooks/useIntent.ts
  - src/hooks/useInbox.ts
  - src/hooks/useSourceStatus.ts
  - src/hooks/useJunction.ts
  - src/hooks/internal/useObservableValue.ts
  - src/context/JunctionProvider.tsx
  - src/types/Register.ts
  - README.md
requires:
  - "@priemskiyyy/junction#consume-intents"
---

# Junction in React

This skill builds on `@priemskiyyy/junction#consume-intents`: `useIntent` registers the consumer that skill describes, for as long as the component is mounted. React Native uses this package as it is.

## Setup

```tsx
// src/root.tsx
import { intent, Junction } from "@priemskiyyy/junction";
import { JunctionProvider } from "@priemskiyyy/junction-react";
import { linking } from "@priemskiyyy/junction-react-native";
import type { ReactNode } from "react";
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
    document: from.links.url({
      url: "https://app.example.com/workspaces/:workspaceId/documents/:documentId",
      intent: "openDocument",
      payload: ({ params }) => ({
        workspaceId: params.workspaceId,
        documentId: params.documentId,
      }),
    }),
  }),
});

declare module "@priemskiyyy/junction-react" {
  interface Register {
    junction: typeof junction;
  }
}

junction.start();

type RootProps = { children: ReactNode };

export const Root = ({ children }: RootProps) => (
  <JunctionProvider junction={junction}>{children}</JunctionProvider>
);
```

The `Register` augmentation types every hook from your Junction: intent names, payloads, executions, inbox entries and source names. Without it TypeScript refuses a typed Junction on the provider. Start the Junction where it is created, at module scope (junction-runtime); `JunctionProvider` only publishes it, never starts or disposes it, so Strict Mode's double mount and every unmount leave it alone.

## Core Patterns

### Own an intent in the screen that fulfils it

```tsx
import { useIntent } from "@priemskiyyy/junction-react";
import { api } from "src/api";
import { navigation } from "src/navigation";

type WorkspacePaneProps = { workspaceId: string; editing: boolean };

export const WorkspacePane = ({ workspaceId, editing }: WorkspacePaneProps) => {
  useIntent(
    "openDocument",
    async ({ documentId }, { signal, reject, retry, commit }) => {
      const document = await api.fetchDocument({ documentId, signal });

      if (document.status === "missing") {
        return reject("document-missing");
      }

      if (document.status === "unavailable") {
        return retry({ after: 5_000 });
      }

      return commit(() => navigation.openDocument(documentId));
    },
    {
      name: "Workspace pane",
      match: ({ workspaceId: target }) => target === workspaceId,
      ready: !editing,
    },
  );

  return null;
};
```

- The handler, `match` and `ready` are read from the latest commit whenever Junction needs them, so inline functions need no `useCallback`, and a render React abandons or suspends never becomes the live handler.
- After every commit the hook calls `junction.refresh()`. A `match` or `ready` that reads props or state is therefore current: when `editing` turns false, the waiting intent runs; when the pane switches workspace, its running attempt is interrupted with `OWNER_UNMATCHED`.
- `scope`, `fallback`, `timeout` and `name` identify the consumer: changing one registers it anew, which interrupts the running attempt, as a new `key` would.
- Unmounting disposes the consumer, interrupts its running attempt and aborts its signal; `commit` then refuses, so a handler that resolves after its screen is gone cannot navigate.
- Nothing registers during render or on the server, and delivery waits for Junction's next turn, so Strict Mode handles an intent once.
- The handler is how the component reacts to an intent. An intent admitted before the component mounted waits in the inbox and reaches the handler once the consumer registers. The handler may be async; a throw or a rejection fails the intent with `HANDLER_FAILED`. `useIntent` subscribes to no value, so an intent never re-renders the component.

### Read outside state through a getter and refresh

A commit refreshes only what renders read. State outside React (a navigation container's readiness, a store the component does not subscribe to) changes without a render, so pass a getter and refresh when it changes:

```tsx
import { useIntent } from "@priemskiyyy/junction-react";
import { junction } from "src/junction";
import { navigation } from "src/navigation";

export const DocumentLinks = () => {
  useIntent(
    "openDocument",
    ({ documentId }, { commit }) =>
      commit(() => navigation.openDocument(documentId)),
    { ready: () => navigation.isReady() },
  );

  return null;
};

export const onNavigationReady = () => junction.refresh();
```

Pass `onNavigationReady` to the navigation container's `onReady`.

### Keep a fallback in a shell that is always mounted

```tsx
import { useIntent } from "@priemskiyyy/junction-react";
import { navigation } from "src/navigation";

export const AppShell = () => {
  useIntent(
    "openDocument",
    ({ workspaceId, documentId }, { commit }) =>
      commit(() =>
        navigation.navigate("Document", { workspaceId, documentId }),
      ),
    { name: "App shell", fallback: true, ready: () => navigation.isReady() },
  );

  return null;
};
```

A `fallback` owns an intent only when no primary consumer matches it. Mounted signed in or not, the shell makes an intent wait for it rather than for a screen that may never mount, and a mounted `WorkspacePane` that matches still wins.

### Observe through selectors that return stable values

```tsx
import {
  useInbox,
  useJunction,
  useSourceStatus,
} from "@priemskiyyy/junction-react";
import { Pressable, Text } from "react-native";

export const RetryBanner = () => {
  const junction = useJunction();
  const interrupted = useInbox((inbox) =>
    inbox.find(({ state }) => state === "interrupted"),
  );

  if (interrupted === undefined) {
    return null;
  }

  return (
    <Pressable onPress={() => junction.retry(interrupted.id)}>
      <Text>Retry {interrupted.name}</Text>
    </Pressable>
  );
};

export const LinksNotice = () => {
  const links = useSourceStatus("links");

  if (links.state !== "failed") {
    return null;
  }

  return <Text>Links are unavailable</Text>;
};
```

- `useInbox()` returns every intent that has not ended. With a selector it renders again only when the selection changes by `Object.is`; unchanged entries keep their reference, so selecting a count, a boolean or one entry renders only on real changes.
- `useSourceStatus(name)` returns `idle`, `attached` with how its launch read went, `failed` or `disposed`.
- `useJunction()` returns the provider's Junction for `dispatch`, `retry`, `cancel` and `inspect`. Any hook outside a provider throws `JunctionError` `INVALID_CONFIGURATION`.
- On the server and during hydration `useInbox()` reads an empty inbox and `useSourceStatus()` reads `idle`, so markup agrees; `useIntent()` registers nothing on the server.

## Common Mistakes

### CRITICAL: Creating or starting the Junction in a component

Wrong:

```tsx
import { Junction } from "@priemskiyyy/junction";
import { JunctionProvider } from "@priemskiyyy/junction-react";
import { useEffect, useState, type ReactNode } from "react";
import { intents, session } from "src/junction";

type RootProps = { children: ReactNode };

export const Root = ({ children }: RootProps) => {
  const [junction] = useState(
    () => new Junction({ intents, identity: session }),
  );

  useEffect(() => {
    junction.start();

    return () => junction.dispose();
  }, [junction]);

  return <JunctionProvider junction={junction}>{children}</JunctionProvider>;
};
```

Correct:

```tsx
import { JunctionProvider } from "@priemskiyyy/junction-react";
import type { ReactNode } from "react";
import { junction } from "src/junction";

type RootProps = { children: ReactNode };

export const Root = ({ children }: RootProps) => (
  <JunctionProvider junction={junction}>{children}</JunctionProvider>
);
```

The effect runs after the first render, too late for providers that hand the launch link to early listeners, and Strict Mode's mount, unmount and mount disposes the Junction, which never starts again. Create and start it at module scope, and publish it. Source: README.md#set-up.

### HIGH: Handling an intent from `useInbox` in an effect

Wrong:

```tsx
import { useInbox } from "@priemskiyyy/junction-react";
import { useEffect } from "react";
import { navigation } from "src/navigation";

export const DocumentLinks = () => {
  const entry = useInbox((inbox) =>
    inbox.find(({ name }) => name === "openDocument"),
  );

  useEffect(() => {
    if (entry?.name === "openDocument") {
      navigation.openDocument(entry.payload.documentId);
    }
  }, [entry]);

  return null;
};
```

Correct:

```tsx
import { useIntent } from "@priemskiyyy/junction-react";
import { navigation } from "src/navigation";

export const DocumentLinks = () => {
  useIntent("openDocument", ({ documentId }, { commit }) =>
    commit(() => navigation.openDocument(documentId)),
  );

  return null;
};
```

`useInbox` only observes, so the entry stays `pending` as `no-consumer` until it expires, the effect navigates again whenever the entry changes and once per mounted copy, and nothing guards the navigation with `commit`. `useIntent` claims the intent, runs the handler once per attempt and acknowledges it. Source: src/hooks/useInbox.ts.

### HIGH: Reporting a source failure from `useSourceStatus` in an effect

Wrong:

```tsx
import { useSourceStatus } from "@priemskiyyy/junction-react";
import { useEffect } from "react";

export const LinksReporter = () => {
  const links = useSourceStatus("links");

  useEffect(() => {
    if (links.state === "failed") {
      console.error("Links are unavailable", links.error);
    }
  }, [links]);

  return null;
};
```

Correct:

```ts
// src/reporting.ts, imported by the bootstrap module
import { junction } from "src/junction";

const links = junction.source("links");

const reportLinksFailure = () => {
  const status = links.status.get();

  if (status.state === "failed") {
    console.error("Links are unavailable", status.error);
  }
};

reportLinksFailure();

export const stopReportingLinks = links.status.subscribe(reportLinksFailure);
```

The effect acts a commit late, once per mounted component, and never while no such component is mounted. A module-scope subscription reports each change once for the life of the app. `subscribe` never calls its listener at once, so the module reads `get()` first. Source: src/types/ObservableValue.ts.

### HIGH: Capturing navigation readiness as a value

Wrong: `useIntent("openDocument", handler, { ready: navigation.isReady() })` in a component that does not re-render when navigation becomes ready. The value is read during render and refreshed only by the next commit, so the intent waits as `consumer-not-ready` until something unrelated re-renders the component. Pass `ready: () => navigation.isReady()` and call `junction.refresh()` from the container's `onReady`. Source: src/hooks/useIntent.ts.

### HIGH: Two mounted screens owning the same intent

Two mounted instances of a pane (a split view, a stack that keeps the previous screen mounted) with the same `match` hold every intent as `ambiguous-consumer`. Match on what tells them apart (the workspace, the focused pane), or move the consumer to one component that is mounted once. Source: README.md#consume-an-intent.

### HIGH: Navigating after an `await` without `commit`

The screen can unmount while the handler awaits, and unmounting interrupts the attempt. A bare `navigation.navigate(...)` after the `await` still runs, into a screen the user left; `commit(() => navigation.navigate(...))` refuses with `STALE_EXECUTION`. Source: src/hooks/useIntent.ts.

### MEDIUM: A selector that builds a new value every time

`useInbox((inbox) => inbox.filter(({ state }) => state === "failed"))` returns a new array on every inbox change, so the component renders on every admission, lease and settlement. Select a count, `some(...)` or `find(...)`, or map ids to a string. Source: src/hooks/internal/useObservableValue.ts.

### MEDIUM: Changing `scope` or `name` every render

`scope: Date.now()`, or a `name` built from `Math.random()`, registers the consumer anew on every commit, which disposes the previous registration and interrupts its running attempt with `OWNER_DISPOSED`. Use stable values from props. Source: src/hooks/useIntent.ts.

## Completion

- One Junction, created and started at module scope, is published by `JunctionProvider`, and `Register` is augmented with `typeof junction`.
- Each intent has one primary consumer per screen that fulfils it, with `match` from props, and a `fallback` in an always-mounted shell where intents may wait for sign-in.
- Every `ready` that reads state outside React is a getter whose inputs call `junction.refresh()` when they change.
- `useInbox` selectors return primitives or entries, never fresh arrays or objects.
