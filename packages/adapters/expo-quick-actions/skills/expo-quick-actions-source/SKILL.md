---
name: expo-quick-actions-source
description: "Use when routing home screen quick actions through Junction with @priemskiyyy/junction-expo-quick-actions and expo-quick-actions 6: routing each action by its item id, reading the action that launched the app, keeping handlers safe when the launch action arrives a second time, giving each action one owner instead of the package's hooks, and publishing items through `native`. Not for designing the items' look and icons, declaring intents (declare-intents) or starting the Junction (junction-runtime)."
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

## Rules

- Give every route a `match` on `action.id` (see Route each action by its id).
- Write handlers that navigate, and let the screen they open perform the effect (see Read the launch action, and expect it again).
- Handle actions only through Junction, with no expo-quick-actions hook or listener of your own (see Handling actions with expo-quick-actions' hooks too).
- Call `junction.start()` at module scope, from the bootstrap module (see Setup).
- Publish items through `native`, and give every item's id a route (see Publish items through `native`).
- Check on a device that a chosen item admits its intent, since `attached` proves nothing (see Reading `attached` as proof that actions arrive).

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

- Start the Junction at module scope, from the bootstrap module.
- `start()` adds the listener synchronously, then reads `QuickActions.initial`, so the launch action is read once the listener exists.

| Option | Meaning                                                                                                                                         |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk`  | The module, `import * as QuickActions from "expo-quick-actions"`. The source reads only `initial`, and calls `addListener()` and its `remove()` |

Routes read `{ action: { id: string; params: Record<string, unknown> } }`. The input's `id` is the item's id, and its `params` are the item's params as your app gave them. They are `{}` when the item has none, where native answers `null`. A value the item did not carry is missing, and a required schema field refuses the intent.

## Core Patterns

### Route each action by its id

Use this when you add a quick action item and check its route before shipping.

```ts
import { junction } from "src/shortcuts";

const inspection = junction.inspect("shortcuts", {
  action: { id: "compose", params: { folderId: "inbox" } },
});

if (inspection.status !== "matched") {
  console.warn("The compose shortcut opens nothing", inspection);
}
```

- A quick action carries no `url`, so every route is an event route.
- Match on `action.id`, which names the item, and read `params` for the payload. The title is display text the input does not carry.
- Routes are exclusive. A route without `match` matches every action, so every action another route also matches is `rejected` as `ambiguous-route`.
- Check every item you publish with `inspect()`.

### Read the launch action, and expect it again

Use this when a handler must stay correct for the action that launched the app.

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

| The action                                                                    | Arrives through                         | `provenance.initial`     |
| ----------------------------------------------------------------------------- | --------------------------------------- | ------------------------ |
| The action that launched the app                                              | the launch read, `QuickActions.initial` | `true`                   |
| An action chosen while the app runs or waits in the background                | the listener                            | `false`                  |
| The launch action after a JavaScript reload, `Updates.reloadAsync()` included | the launch read again                   | `true`, as a new intent  |
| On iOS, the launch action the system performs again once the app runs         | the listener                            | `false`, a second intent |

- With no launch action, the launch read is `empty`. The module's `initial` is then `null` or `undefined`.
- The module reads its launch action once, when it loads, and has no way to clear it. That is why every reload delivers it again.
- On iOS the system can perform the launching action through the app delegate as well. expo-quick-actions hands that to the listeners JavaScript has by then, so the same action reaches a listening Junction twice.
- An action's id names the item, not the press, so the source claims no occurrence and both deliveries are admitted. Keep handlers safe to run twice: navigate to the screen the action names, and let that screen perform the effect.

### Keep one owner per action

Use this when the app already handles quick actions with expo-quick-actions' hooks or a listener.

| Handler beside the source  | What it does with each action                            |
| -------------------------- | -------------------------------------------------------- |
| `useQuickActionCallback()` | calls its callback with `initial` and every later action |
| `useQuickActionRouting()`  | navigates to `params.href` on its own                    |
| a listener of your own     | hears every action                                       |

- Each of them handles the same action again, beside Junction's intent.
- Route actions through Junction only, and drop `href` routing for items Junction routes.

### Publish items through `native`

Use this when the app sets its quick action items.

```ts
import { junction } from "src/shortcuts";

export const publishShortcuts = (folderId: string) =>
  junction.source("shortcuts").native.setItems([
    { id: "compose", title: "New document", params: { folderId } },
    { id: "search", title: "Search" },
  ]);
```

- `junction.source("shortcuts").native` is the module you passed, typed as yours. Calls on it bypass Junction.
- Items come from `setItems()` at runtime on both platforms.
- Static iOS items come from the `iosActions` option of expo-quick-actions' config plugin. The plugin supports no static Android items.

### Know where nothing arrives

Use this when the app also builds for the web, or a build may lack the module's native code.

| Where                                    | Launch read                          | Listener                         |
| ---------------------------------------- | ------------------------------------ | -------------------------------- |
| Web                                      | `empty`, there is no launch action   | never fires                      |
| A build without the module's native code | `empty`, as `initial` is `undefined` | `addListener()` installs nothing |

- Without the native code, the source's status still reads `attached`.
- `dispose()` removes the listener and touches the module no further.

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

Correct:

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

The hook calls back with `QuickActions.initial` when it mounts and with every later action, so each action runs once there and once as Junction's intent. Delete the hook and own the intent in one consumer, or with `useIntent` in a screen. Source: README.md#what-junction-does-not-normalize.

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

Wrong:

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { quickActions } from "@priemskiyyy/junction-expo-quick-actions";
import * as QuickActions from "expo-quick-actions";
import { z } from "zod";

export const junction = new Junction({
  intents: {
    newDocument: intent(z.object({ folderId: z.string() })),
    search: intent(z.object({})),
  },
  sources: { shortcuts: quickActions({ sdk: QuickActions }) },
  routes: ({ from }) => ({
    compose: from.shortcuts.event({
      intent: "newDocument",
      payload: ({ action }) => ({ folderId: action.params.folderId }),
    }),
    search: from.shortcuts.event({
      intent: "search",
      match: ({ action }) => action.id === "search",
      payload: () => ({}),
    }),
  }),
});
```

Correct:

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { quickActions } from "@priemskiyyy/junction-expo-quick-actions";
import * as QuickActions from "expo-quick-actions";
import { z } from "zod";

export const junction = new Junction({
  intents: {
    newDocument: intent(z.object({ folderId: z.string() })),
    search: intent(z.object({})),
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
```

A route without `match` claims every action, so each action another route also matches is `rejected` as `ambiguous-route`: here the search item opens nothing. The input carries only `id` and `params`, so a route cannot read the item's localized title either. Give every route a match on the item's id. Source: src/utils/getActionObservation.ts.

### MEDIUM: Reading `attached` as proof that actions arrive

Without the module's native code in the build, `initial` is `undefined` and `addListener()` returns a subscription that installs nothing. The source attaches, reads an `empty` launch and never delivers. Rebuild the app after installing expo-quick-actions, and check on a device that a chosen item admits its intent. Source: node_modules/expo-quick-actions/build/index.js.

## Completion

- A grep finds no `useQuickActionCallback` or `useQuickActionRouting` in the app, and no quick action listener of your own. If one remains, delete it and handle the intent in a consumer.
- One Junction holds the quick actions source, and `junction.start()` runs at module scope. If not, move the call to the bootstrap module.
- For every item you publish, `junction.inspect("shortcuts", { action: { id, params } })` answers `matched`. That covers items from `setItems()` and from `iosActions`. If it does not, add a route that matches the item's id.
- Quick action handlers only navigate. If one performs an effect, move the effect into the screen it opens.
- On a device, choosing an item admits its intent. If nothing arrives while the source reads `attached`, rebuild the app with expo-quick-actions' native code.
