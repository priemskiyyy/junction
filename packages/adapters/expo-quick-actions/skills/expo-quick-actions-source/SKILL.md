---
name: expo-quick-actions-source
description: "Use when routing home screen quick actions through Junction with @priemskiyyy/junction-expo-quick-actions and expo-quick-actions 6: quickActions({ sdk: QuickActions }), event routes over { action: { id, params } } matched on action.id, params {} when the item has none, the launch read of QuickActions.initial after the listener exists, a launch action the module never clears, so a JavaScript reload or Updates.reloadAsync() delivers it again, the iOS launch action that can reach the listener as a second intent, no occurrence identity, one owner per action instead of useQuickActionCallback(), useQuickActionRouting() or a listener of your own, setItems() through junction.source(key).native, and web or builds without the native module, where nothing is delivered. Not for creating the items' look and icons, or declaring intents and starting the Junction (declare-intents, junction-runtime)."
metadata:
  purpose: "Teach how to route the quick action that launched the app and every later one through Junction by the item's id, and why a handler must tolerate the same action arriving twice, since expo-quick-actions never clears its launch action and iOS can perform it again."
  type: core
  library: "@priemskiyyy/junction-expo-quick-actions"
  library_version: "0.1.0"
sources:
  - src/quickActions.ts
  - src/utils/getActionObservation.ts
  - src/types/QuickActionInput.ts
  - src/types/QuickActionLike.ts
  - src/types/QuickActionsLike.ts
  - src/fakeQuickActions.fixture.ts
  - src/quickActions.test.ts
  - src/quickActions.contracts.ts
  - README.md
  - priemskiyyy/junction:docs/sources/expo-quick-actions.md
requires:
  - "@priemskiyyy/junction#declare-intents"
  - "@priemskiyyy/junction#junction-runtime"
---

# Expo quick actions source

This skill builds on `@priemskiyyy/junction#declare-intents` and `@priemskiyyy/junction#junction-runtime`; read them first.

The source listens to expo-quick-actions: the home screen action that launched the app, read from `QuickActions.initial`, and every action chosen while the app runs or waits in the background. It pushes the item's `id` and `params`, never its title, subtitle or icon. It never sets, clears or queries your app's items.

## Setup

```ts
// src/shortcuts.ts
import { intent, Junction } from "@priemskiyyy/junction";
import { quickActions } from "@priemskiyyy/junction-expo-quick-actions";
import * as QuickActions from "expo-quick-actions";
import { z } from "zod";

export const junction = new Junction({
  intents: {
    newDocument: intent(
      z.strictObject({ folderId: z.string().regex(/^[\w-]{1,64}$/) }),
    ),
    search: intent(z.strictObject({})),
  },
  sources: { shortcuts: quickActions({ sdk: QuickActions }) },
  routes: ({ from }) => ({
    compose: from.shortcuts.event({
      intent: "newDocument",
      match: ({ action }) => action.id === "compose",
      payload: ({ action }) => ({ folderId: action.params.folderId }),
    }),
    search: from.shortcuts.event({
      intent: "search",
      match: ({ action }) => action.id === "search",
      payload: () => ({}),
    }),
  }),
});

junction.start();
```

Start the Junction at module scope, from the bootstrap module. `start()` adds the listener synchronously, then reads `QuickActions.initial`, so the launch action is read once the listener exists.

| Option | Meaning                                                                                                                                         |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk`  | The module, `import * as QuickActions from "expo-quick-actions"`. The source reads only `initial`, and calls `addListener()` and its `remove()` |

Routes read `{ action: { id: string; params: Record<string, unknown> } }`: `id` is the item's `id` and `params` its `params` as your app gave them, `{}` when the item has none (native answers `null`). A value the item did not carry is missing, and a required schema field refuses the intent.

## Core Patterns

### Route each action by its id

A quick action carries no `url`, so every route is an event route. Match on `action.id`, which names the item, and read `params` for the payload; the title is display text the input does not carry. Routes are exclusive: a route without `match` matches every action, so every action another route also matches is `rejected` as `ambiguous-route`. Check every item you publish:

```ts
import { junction } from "src/shortcuts";

const inspection = junction.inspect("shortcuts", {
  action: { id: "compose", params: { folderId: "inbox" } },
});

if (inspection.status !== "matched") {
  console.warn("The compose shortcut opens nothing", inspection);
}
```

### Read the launch action, and expect it again

- The launch read is `QuickActions.initial`: the action that launched the app, with `provenance.initial: true`, or nothing (`empty`, for `null` or `undefined`). Later actions arrive through the listener with `provenance.initial: false`.
- The module reads its launch action once, when it loads, and has no way to clear it. A JavaScript reload, `Updates.reloadAsync()` included, delivers the same action again as a new launch read.
- On iOS, the system can also perform the launching action through the app delegate once the app runs, and expo-quick-actions hands that to the listeners JavaScript has by then. When Junction already listens, the same action becomes a second intent.
- An action's id names the item, not the press, so the source claims no occurrence and both deliveries are admitted.

Keep quick action handlers safe to run twice: navigate to the screen the action names, and let that screen perform the effect.

```ts
import { navigation } from "src/navigation";
import { junction } from "src/shortcuts";

export const composeShortcut = junction.subscribe(
  "newDocument",
  ({ folderId }, { commit }) =>
    commit(() => navigation.navigate("Compose", { folderId })),
  { ready: () => navigation.isReady() },
);
```

### Keep one owner per action

`useQuickActionCallback()` calls its callback with `initial` and with every later action, `useQuickActionRouting()` navigates to `params.href` on its own, and a listener of your own hears every action. Beside the source, each one handles the same action again. Route actions through Junction only, and drop `href` routing for items Junction routes.

### Publish items through `native`

`junction.source("shortcuts").native` is the module you passed, typed as yours, so the app sets its items there; calls on it bypass Junction:

```ts
import { junction } from "src/shortcuts";

export const publishShortcuts = (folderId: string) =>
  junction.source("shortcuts").native.setItems([
    { id: "compose", title: "New document", params: { folderId } },
    { id: "search", title: "Search" },
  ]);
```

Items come from `setItems()` at runtime on both platforms, or from static iOS items through the expo-quick-actions config plugin's `iosActions`; the plugin supports no static Android items.

### Know where nothing arrives

On web, expo-quick-actions has no launch action and delivers none: the launch read is `empty` and the listener never fires. A build without the module's native code behaves the same, since `initial` is then `undefined` and `addListener()` installs nothing, while the source's status still reads `attached`. `dispose()` removes the listener and touches the module no further.

## Common Mistakes

### CRITICAL: Handling actions with expo-quick-actions' hooks too

Wrong:

```tsx
import { useQuickActionCallback } from "expo-quick-actions/hooks";
import { navigation } from "src/navigation";

export const ShortcutHandler = () => {
  useQuickActionCallback((action) => {
    if (action.id === "compose") {
      navigation.navigate("Compose");
    }
  });

  return null;
};
```

Correct: delete the hook and own the intent in one consumer (`junction.subscribe("newDocument", ...)`, or `useIntent` in a screen).

The hook calls back with `QuickActions.initial` when it mounts and with every later action, so each action runs once there and once as Junction's intent. Source: README.md#what-junction-does-not-normalize.

### HIGH: Performing the effect straight from the action

Wrong:

```ts
import { navigation } from "src/navigation";
import { junction } from "src/shortcuts";

export const composeShortcut = junction.subscribe(
  "newDocument",
  async ({ folderId }, { signal, commit }) => {
    await fetch(`https://api.example.com/folders/${folderId}/documents`, {
      method: "POST",
      signal,
    });

    return commit(() => navigation.navigate("Documents", { folderId }));
  },
);
```

Correct:

```ts
import { navigation } from "src/navigation";
import { junction } from "src/shortcuts";

export const composeShortcut = junction.subscribe(
  "newDocument",
  ({ folderId }, { commit }) =>
    commit(() => navigation.navigate("Compose", { folderId })),
);
```

The launch action reaches Junction a second time after any reload, and on iOS possibly through the listener as well, each time as a new intent. A handler that creates a document creates two; one that navigates to the compose screen only navigates there again. Source: src/quickActions.test.ts.

### HIGH: Routing on the title or leaving out `match`

The input carries only `id` and `params`, so a route cannot read the item's (localized) title, and a route without `match` claims every action: each action another route also matches is `rejected` as `ambiguous-route`. Give every route `match: ({ action }) => action.id === "<item id>"`. Source: src/utils/getActionObservation.ts.

### MEDIUM: Reading `attached` as proof that actions arrive

Without the module's native code in the build, `initial` is `undefined` and `addListener()` returns a subscription that installs nothing, so the source attaches, reads an `empty` launch and never delivers. Rebuild the app after installing expo-quick-actions, and check on a device that a chosen item admits its intent. Source: node_modules/expo-quick-actions/build/index.js.

## Completion

- One Junction holds the quick actions source, started at module scope, and no `useQuickActionCallback()`, `useQuickActionRouting()` or listener of your own handles the same items.
- Every item you publish with `setItems()` or `iosActions` has a route matching its `id`, and `junction.inspect("shortcuts", { action: { id, params } })` answers `matched` for it.
- Quick action handlers navigate rather than perform effects, so a second delivery of the launch action is harmless.
