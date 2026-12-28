---
name: react-intents
description: "Use when React or React Native components handle or show Junction intents with @priemskiyyy/junction-react: publish the app's Junction to the tree, handle an intent with useIntent in the screen that fulfils it, wait until navigation or the screen is ready, keep a fallback for intents that arrive before sign-in, show what waits or failed and offer a retry, and show whether a source works. Not for creating or starting the Junction (junction-runtime) or the handler's execution API (consume-intents)."
metadata:
  purpose: "Teach how a mounted component owns an intent through useIntent, with match and ready taken from its latest render, why the provider never starts or disposes the Junction, and how to observe the inbox and sources through selectors that render only on real changes."
  type: framework
  library: "@priemskiyyy/junction-react"
  library_version: "0.1.2"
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

## Rules

- Create and start the Junction at module scope, and let `JunctionProvider` only publish it (see Setup).
- Handle an intent with `useIntent(name, handler)` in the screen that fulfils it, never with an effect that watches `useInbox` (see Own an intent in the screen that fulfils it).
- Run the final navigation inside `commit`, after the last `await` (see Own an intent in the screen that fulfils it).
- Pass state that lives outside React as a getter, and call `junction.refresh()` when it changes (see Read outside state through a getter and refresh).
- Keep a `fallback` consumer in a shell that is always mounted (see Keep a fallback in a shell that is always mounted).
- Render with `useInbox(selector)` and `useSourceStatus(name)`, selecting a count, a boolean or one entry (see Render the inbox and the sources).
- React to a source's status with a module-scope subscription, never an effect (see Reporting a source failure from `useSourceStatus` in an effect).

## Setup

```tsx
// src/root.tsx
import { JunctionProvider } from "@priemskiyyy/junction-react";
import type { ReactNode } from "react";
import { junction } from "src/junction";

declare module "@priemskiyyy/junction-react" {
  interface Register {
    junction: typeof junction;
  }
}

type RootProps = { children: ReactNode };

export const Root = ({ children }: RootProps) => (
  <JunctionProvider junction={junction}>{children}</JunctionProvider>
);
```

- `src/junction.ts` creates the Junction and calls `junction.start()` there, at module scope (junction-runtime). The examples below use its `openDocument` intent, whose payload holds a workspace id and a document id, and its `links` source.
- The `Register` augmentation types every hook from your Junction: intent names, payloads, executions, inbox entries and source names. Without it, TypeScript refuses a typed Junction on the provider.
- `JunctionProvider` only publishes the Junction. It never starts or disposes it, so Strict Mode's double mount and every unmount leave it alone.

## Core Patterns

### Choose the hook for the job

Use this table when deciding how a component should act on Junction or show it: `useIntent` is the reaction, and the other hooks only read.

| To                                               | Use                                                               |
| ------------------------------------------------ | ----------------------------------------------------------------- |
| Handle an intent                                 | `useIntent(name, handler)`: the handler runs for each attempt     |
| Show what waits, failed or was interrupted       | `useInbox(selector)`, which claims and runs nothing               |
| Show whether a source works                      | `useSourceStatus(name)`, which attaches nothing                   |
| Retry, cancel, dispatch or inspect from an event | `useJunction()`, called in the event handler                      |
| React to a source's status changing              | the status's `subscribe`, once at module scope (junction-runtime) |

### Own an intent in the screen that fulfils it

Use this when a screen is where an intent's work ends, such as the pane that shows a workspace's documents.

```tsx
import { useIntent } from "@priemskiyyy/junction-react";
import { api } from "src/api";
import { assertNever } from "src/assertNever";
import { navigation } from "src/navigation";

type WorkspacePaneProps = { workspaceId: string; editing: boolean };

export const WorkspacePane = ({ workspaceId, editing }: WorkspacePaneProps) => {
  useIntent(
    "openDocument",
    async ({ documentId }, { signal, reject, retry, commit }) => {
      const document = await api.fetchDocument({ documentId, signal });

      if (document.status === "found") {
        return commit(() => navigation.openDocument(documentId));
      }

      if (document.status === "missing") {
        return reject("document-missing");
      }

      if (document.status === "unavailable") {
        return retry({ after: 5_000 });
      }

      return assertNever(document.status);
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

- The handler, `match` and `ready` are read from the latest commit whenever Junction needs them. Inline functions need no `useCallback`, and a render React abandons or suspends never becomes the live handler.
- After every commit the hook calls `junction.refresh()`, so a `match` or `ready` that reads props or state is current. When `editing` turns false, the waiting intent runs. When the pane switches workspace, its running attempt is interrupted with `OWNER_UNMATCHED`.
- The handler may be async. A throw or a rejection fails the intent with `HANDLER_FAILED`, and so does `assertNever` (junction-runtime's setup) for a status the API sends unannounced, instead of navigating. A status added to the API's types fails the build first.
- `useIntent` subscribes to no value, so an intent never re-renders the component.

What the component's lifecycle does to the consumer. A Suspense fallback shown in place of the component changes nothing: it is still mounted, stays the consumer, and its running attempt goes on.

| When                                                      | What happens                                                                                                                                                                    |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An intent was admitted before the component mounted       | It waits in the inbox and reaches the handler once the consumer registers                                                                                                       |
| `scope`, `fallback`, `timeout` or `name` changes          | The consumer registers anew, which interrupts its running attempt, as a new `key` would                                                                                         |
| The component unmounts, or a hidden `<Activity>` hides it | The consumer is disposed, its running attempt is interrupted and its signal aborted; `commit` then refuses, so a handler that resolves after its screen is gone cannot navigate |
| The component renders, or renders on the server           | Nothing registers                                                                                                                                                               |
| Strict Mode mounts it twice                               | The intent is handled once, because delivery waits for Junction's next turn                                                                                                     |

### Read outside state through a getter and refresh

Use this when `ready` or `match` depends on state that changes without a render, such as a navigation container's readiness or a store the component does not subscribe to.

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

- A commit refreshes only what renders read. Outside state needs a getter, and a `junction.refresh()` when it changes: pass `onNavigationReady` to the navigation container's `onReady`.

### Keep a fallback in a shell that is always mounted

Use this when an intent may arrive while the screen that fulfils it is not mounted, such as before sign-in.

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

- A `fallback` owns an intent only when no primary consumer matches it, so a mounted `WorkspacePane` that matches still wins. Mounted whether the user is signed in or not, the shell makes an intent wait for it rather than for a screen that may never mount.

### Render the inbox and the sources

Use this when a component shows what waits, failed or was interrupted, or whether a source works.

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

- `useInbox()` returns every intent that has not ended. With a selector, the component renders again only when the selection changes by `Object.is`. Unchanged entries keep their reference, so selecting a count, a boolean or one entry renders only on real changes.
- `useJunction()` returns the provider's Junction, to dispatch, retry, cancel or inspect from an event handler. Any hook outside a provider throws `JunctionError` `INVALID_CONFIGURATION`.
- On the server and during hydration, `useInbox()` reads an empty inbox and `useSourceStatus()` reads `idle`, so the markup agrees. `useIntent()` registers nothing on the server.

What `useSourceStatus(name).state` says:

| `state`    | Meaning                                                            |
| ---------- | ------------------------------------------------------------------ |
| `idle`     | Not started yet, or read on the server or during hydration         |
| `attached` | Its listener is installed; `initial` says how its launch read went |
| `failed`   | The source could not attach; `error` says why                      |
| `disposed` | The Junction was disposed                                          |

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

The effect runs after the first render, too late for providers that hand the launch link to early listeners. Strict Mode's mount, unmount and mount disposes the Junction, which never starts again. Source: README.md#set-up.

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

`useInbox` only observes, so the entry stays `pending` as `no-consumer` until it expires. Meanwhile the effect navigates again whenever the entry changes and once per mounted copy, with no `commit` to guard it. `useIntent` claims the intent, runs the handler once per attempt and acknowledges it. Source: src/hooks/useInbox.ts.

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

The effect acts a commit late, once per mounted component, and never while no such component is mounted. A module-scope subscription reports each change once for the life of the app; `subscribe` never calls its listener at once, so the module reads `get()` first. Source: src/types/ObservableValue.ts.

### HIGH: Capturing navigation readiness as a value

Wrong:

```tsx
import { useIntent } from "@priemskiyyy/junction-react";
import { navigation } from "src/navigation";

export const DocumentLinks = () => {
  useIntent(
    "openDocument",
    ({ documentId }, { commit }) =>
      commit(() => navigation.openDocument(documentId)),
    { ready: navigation.isReady() },
  );

  return null;
};
```

Correct:

```tsx
import { useIntent } from "@priemskiyyy/junction-react";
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
```

The value is read during render and refreshed only by the next commit, so in a component that does not re-render when navigation becomes ready, the intent waits as `consumer-not-ready` until something unrelated re-renders it. The getter is read whenever Junction evaluates the consumer; call `junction.refresh()` from the container's `onReady` so it evaluates then. Source: src/hooks/useIntent.ts.

### HIGH: Two mounted screens owning the same intent

Wrong:

```tsx
import { useIntent } from "@priemskiyyy/junction-react";
import { navigation } from "src/navigation";

export const DocumentPane = () => {
  useIntent("openDocument", ({ documentId }, { commit }) =>
    commit(() => navigation.openDocument(documentId)),
  );

  return null;
};
```

Correct:

```tsx
import { useIntent } from "@priemskiyyy/junction-react";
import { navigation } from "src/navigation";

type DocumentPaneProps = { workspaceId: string };

export const DocumentPane = ({ workspaceId }: DocumentPaneProps) => {
  useIntent(
    "openDocument",
    ({ documentId }, { commit }) =>
      commit(() => navigation.openDocument(documentId)),
    { match: ({ workspaceId: target }) => target === workspaceId },
  );

  return null;
};
```

Mounted twice, in a split view or a stack that keeps the previous screen mounted, two instances with the same `match` hold every intent as `ambiguous-consumer`. Match on what tells them apart, such as the workspace or the focused pane, or move the consumer to one component that is mounted once. Source: README.md#consume-an-intent.

### HIGH: Navigating after an `await` without `commit`

Wrong:

```tsx
import { useIntent } from "@priemskiyyy/junction-react";
import { api } from "src/api";
import { navigation } from "src/navigation";

export const DocumentLinks = () => {
  useIntent("openDocument", async ({ documentId }, { signal }) => {
    await api.fetchDocument({ documentId, signal });

    navigation.openDocument(documentId);
  });

  return null;
};
```

Correct:

```tsx
import { useIntent } from "@priemskiyyy/junction-react";
import { api } from "src/api";
import { navigation } from "src/navigation";

export const DocumentLinks = () => {
  useIntent("openDocument", async ({ documentId }, { signal, commit }) => {
    await api.fetchDocument({ documentId, signal });

    return commit(() => navigation.openDocument(documentId));
  });

  return null;
};
```

The screen can unmount while the handler awaits, and unmounting interrupts the attempt. The bare navigation still runs, into a screen the user left; `commit` refuses with `STALE_EXECUTION`. Source: src/hooks/useIntent.ts.

### MEDIUM: A selector that builds a new value every time

`useInbox((inbox) => inbox.filter(({ state }) => state === "failed"))` returns a new array on every inbox change, so the component renders on every admission, lease and settlement. Select a count, `some(...)` or `find(...)`, or map the ids to one string. Source: src/hooks/internal/useObservableValue.ts.

### MEDIUM: Changing `scope` or `name` every render

`scope: Date.now()`, or a `name` built from `Math.random()`, registers the consumer anew on every commit. That disposes the previous registration and interrupts its running attempt with `OWNER_DISPOSED`. Use stable values from props. Source: src/hooks/useIntent.ts.

## Completion

- Searching the app for `new Junction(` and `.start()` finds one Junction, created and started at module scope outside every component. If one is in a component or an effect, move it to the module the bootstrap module imports.
- `tsc` passes and `useIntent("openDocument", ...)` types its payload from your intents. If names or payloads come out as `string` or `unknown`, augment `Register` with `junction: typeof junction` from the module that creates it.
- Opening a link with its screen mounted runs the handler once, and with the screen unmounted the entry waits in `junction.inbox.get()` as `no-consumer` or for the fallback. If it waits as `ambiguous-consumer`, give the mounted consumers disjoint `match` functions.
- No entry waits as `consumer-not-ready` once navigation is ready. If one does, make `ready` a getter and call `junction.refresh()` from the container's `onReady`.
- Searching for `useEffect` finds none that reads a `useInbox` or `useSourceStatus` value. If one does, move the reaction into a `useIntent` handler or a module-scope `subscribe`.
- A component that uses `useInbox` re-renders only when its selection changes. If it renders on every inbox change, select a count, a boolean or one entry instead of a fresh array or object.
