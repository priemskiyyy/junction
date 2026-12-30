---
name: expo-notifications-source
description: "Use when routing notification presses through Junction with @priemskiyyy/junction-expo-notifications and expo-notifications 57 or 58: turning a tap on a notification or one of its action buttons, the press that launched the app included, into an intent routed by the action, reading a reply's typed text, handling a launch press that arrives twice, deduplicating presses by notification, and clearing the press Expo keeps. Not for notifications that arrive without a press, scheduling or permissions, declaring intents (declare-intents) or starting the Junction (junction-runtime)."
metadata:
  purpose: "Teach how to turn every press on a notification or one of its actions into one routed, validated intent, how the press that launched the app is read and why it can arrive twice, and when the per-notification-action occurrence policy deduplicates correctly and when it drops a real press."
  type: core
  library: "@priemskiyyy/junction-expo-notifications"
  library_version: "0.1.3"
sources:
  - src/notifications.ts
  - src/utils/getPressObservation.ts
  - src/utils/constants/notifications.ts
  - src/types/NotificationPressInput.ts
  - src/types/NotificationResponseLike.ts
  - src/types/NotificationsLike.ts
  - src/types/NotificationsSourceOptions.ts
  - src/fakeNotifications.fixture.ts
  - src/notifications.test.ts
  - src/notifications.contracts.ts
  - README.md
  - priemskiyyy/junction:docs/sources/expo-notifications.md
requires:
  - "@priemskiyyy/junction#declare-intents"
  - "@priemskiyyy/junction#junction-runtime"
---

# Expo notifications source

This skill builds on `@priemskiyyy/junction#declare-intents` and `@priemskiyyy/junction#junction-runtime`; read them first.

## Rules

- Do not use it in an app that has a Chime: `notifications({ chime })` from `@priemskiyyy/junction/chime` takes the presses from there, and both would listen to the same ones.
- Give every route a `match` on `action.id` (see Route each press by its action).
- Handle presses only through Junction, with no response listener or `useLastNotificationResponse()` of your own (see Handling presses in a listener of your own too).
- Write handlers that land on the same screen when the launch press arrives twice (see Read the launch press, and expect it twice).
- Call `Notifications.clearLastNotificationResponse()` inside `commit` once a press is handled (see Clear the kept press once it is handled).
- Turn on `per-notification-action` only when every notification has its own identifier (see Opt into `per-notification-action` only with identifiers that are never reused).
- Register the categories whose actions you route before showing notifications that use them (see Register categories through `native`).

The source listens to expo-notifications' response listener: every press on a notification or on one of its actions while the app runs. Its launch read is the press Expo kept, which after a cold start is the one that launched the app. It pushes the notification's identifiers, the action with any text the user typed, and the notification's data.

It never schedules, presents, dismisses or badges a notification. It never observes notifications that arrive without a press, and never clears the response Expo keeps.

## Setup

```ts
// src/presses.ts
import { intent, Junction } from "@priemskiyyy/junction";
import { notifications } from "@priemskiyyy/junction-expo-notifications";
import * as Notifications from "expo-notifications";
import { z } from "zod";

const ThreadId = z.string().regex(/^[\w-]{1,64}$/);

export const junction = new Junction({
  intents: {
    openThread: intent(z.strictObject({ threadId: ThreadId })),
    replyToThread: intent(
      z.strictObject({
        threadId: ThreadId,
        text: z.string().min(1).max(2_000),
      }),
    ),
  },
  sources: { presses: notifications({ sdk: Notifications }) },
  routes: ({ from }) => ({
    open: from.presses.event({
      intent: "openThread",
      match: ({ action }) =>
        action.id === Notifications.DEFAULT_ACTION_IDENTIFIER,
      payload: ({ data }) => ({ threadId: data.threadId }),
    }),
    reply: from.presses.event({
      intent: "replyToThread",
      match: ({ action }) => action.id === "reply",
      payload: ({ data, action }) => ({
        threadId: data.threadId,
        text: action.text,
      }),
    }),
  }),
});

junction.start();
```

- Start the Junction at module scope, from the bootstrap module, so the launch press is read before any screen exists.
- `start()` adds the response listener synchronously, then reads the kept response, so no press falls between the two.

| Option        | Meaning                                                                                                                                                                                   |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk`         | The module, `import * as Notifications from "expo-notifications"`. The source calls only `addNotificationResponseReceivedListener()`, its `remove()`, and `getLastNotificationResponse()` |
| `interaction` | Off by default. `"per-notification-action"` claims one action on one notification as one occurrence for the installation                                                                  |

Routes read `NotificationPressInput`:

| Field                   | From the `NotificationResponse`                                                                    |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| `notification.id`       | `notification.request.identifier`                                                                  |
| `notification.category` | `request.content.categoryIdentifier`: `null` when it has none                                      |
| `action.id`             | `actionIdentifier`: `Notifications.DEFAULT_ACTION_IDENTIFIER` for a tap on the notification itself |
| `action.text`           | `userText`, what the user typed into a text input action, `null` otherwise                         |
| `data`                  | `request.content.data`, `{}` when absent; its values are `unknown` until the schema proves them    |

## Core Patterns

### Route each press by its action

Use this when a notification has a tap target and action buttons, as in the setup.

```ts
import { junction } from "src/presses";

const inspection = junction.inspect("presses", {
  notification: { id: "n-1", category: "message" },
  action: { id: "reply", text: "On my way" },
  data: { threadId: "t-7" },
});

if (inspection.status !== "matched") {
  console.warn("The reply button opens nothing", inspection);
}
```

- A press carries no `url`, so `from.presses.url(...)` does not exist. Every route is an event route, and routes are exclusive.
- Match on `action.id`, and on `notification.category` when two categories share an action identifier, so that no press matches two routes.
- A route without `match` matches every press, the action presses included, so every press another route also matches is `rejected` as `ambiguous-route`.
- A value the notification did not carry is missing from `data`, and a required schema field refuses the intent as `invalid-payload`. In the setup, `z.string()` refuses a reply press with no typed text, and `.min(1)` refuses an empty one, rather than sending an empty reply.

### Read the launch press, and expect it twice

Use this when a handler must stay correct for the press that launched the app.

| The press                                                      | Arrives through                                  | `provenance.initial`                          |
| -------------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------- |
| The press Expo kept, which launched the app after a cold start | the launch read, `getLastNotificationResponse()` | `true`                                        |
| A press in the foreground, or one that brings the app back     | the listener                                     | `false`                                       |
| A press native handles just as `start()` adds the listener     | both                                             | two intents, or a `duplicate` with the option |

- The launch read runs once the listener exists.
- Native keeps the last response and also emits it to the listeners JavaScript has, which is why one press can reach both the listener and the launch read.
- By default those are two intents. With `interaction: "per-notification-action"` the second is a `duplicate` of the first.
- Expo's own `useLastNotificationResponse()` compares notification identifiers for the same reason.

### Opt into `per-notification-action` only with identifiers that are never reused

Use this when every notification your app shows has an identifier of its own and a second press on one notification should do nothing.

```ts
import { notifications } from "@priemskiyyy/junction-expo-notifications";
import * as Notifications from "expo-notifications";

export const presses = notifications({
  sdk: Notifications,
  interaction: "per-notification-action",
});
```

| A later press with the same key       | Answer                                                                                                                             |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| routes to the same intent and payload | `duplicate`, while the first intent is open and for a day after it ended                                                           |
| routes to another intent or payload   | `rejected` as `interaction-conflict`, such as a reused `identifier` or a second reply with other text on a notification that stays |

- Every press is claimed with the key `JSON.stringify([notification.id, action.id])` and scope `"installation"`. A pair whose key is longer than 160 characters is pushed without a key, so it is never deduplicated.
- The ledger keeps at most 1 024 settled keys. A notification that stays (Android's `autoDismiss: false`) and is pressed again opens nothing; data the route does not read changes nothing.
- The key survives a restart only for a persistent intent, whose ledger is stored. Otherwise it lasts as long as the JavaScript runtime.
- A notification identifier names a notification, not a press, which is why the policy is opt-in.

### Clear the kept press once it is handled

Use this in every handler of a press intent.

```ts
import * as Notifications from "expo-notifications";
import { navigation } from "src/navigation";
import { junction } from "src/presses";

export const threadPresses = junction.subscribe(
  "openThread",
  ({ threadId }, { commit }) =>
    commit(() => {
      navigation.navigate("Thread", { threadId });
      Notifications.clearLastNotificationResponse();
    }),
  { ready: () => navigation.isReady() },
);
```

- Expo keeps the last response in the native module until the app clears it. Every later `getLastNotificationResponse()` answers it again, a second Junction's launch read in the same runtime included.
- On iOS a reload replaces the native module, and the new one starts without it. The source never clears it.
- `clearLastNotificationResponse()` is synchronous, so it belongs in the committed effect: an attempt that went stale clears nothing, and the press stays readable until an attempt handles it.

### Register categories through `native`

Use this when you route action buttons, which need their category registered before a notification that uses it is shown.

```ts
import { junction } from "src/presses";

export const registerCategories = () =>
  junction.source("presses").native.setNotificationCategoryAsync("message", [
    {
      identifier: "reply",
      buttonTitle: "Reply",
      textInput: { submitButtonTitle: "Send", placeholder: "Message" },
    },
  ]);
```

- `junction.source("presses").native` is the module you passed, typed as yours.
- Categories, channels, permissions and the notification handler stay with your app.
- On web, expo-notifications delivers no press and `getLastNotificationResponse()` throws. The launch read ends `failed`, and the source's status carries `INITIAL_READ_FAILED` while it stays attached.
- `dispose()` removes the listener.

## Common Mistakes

### CRITICAL: Handling presses in a listener of your own too

Wrong:

```ts
import * as Notifications from "expo-notifications";
import { navigation } from "src/navigation";

export const subscription =
  Notifications.addNotificationResponseReceivedListener((response) => {
    const { threadId } = response.notification.request.content.data ?? {};

    if (typeof threadId === "string") {
      navigation.navigate("Thread", { threadId });
    }
  });
```

Correct:

```ts
import * as Notifications from "expo-notifications";
import { navigation } from "src/navigation";
import { junction } from "src/presses";

export const threadPresses = junction.subscribe(
  "openThread",
  ({ threadId }, { commit }) =>
    commit(() => {
      navigation.navigate("Thread", { threadId });
      Notifications.clearLastNotificationResponse();
    }),
  { ready: () => navigation.isReady() },
);
```

A press your app also handles with its own response listener or `useLastNotificationResponse()` runs twice: once there, once as Junction's intent. Route the press through the source and handle the intent in one consumer, or with `useIntent` in a screen. Source: README.md#what-junction-does-not-normalize.

### HIGH: A route without `match` beside another route

Wrong:

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { notifications } from "@priemskiyyy/junction-expo-notifications";
import * as Notifications from "expo-notifications";
import { z } from "zod";

export const junction = new Junction({
  intents: {
    openThread: intent(z.object({ threadId: z.string() })),
    archiveThread: intent(z.object({ threadId: z.string() })),
  },
  sources: { presses: notifications({ sdk: Notifications }) },
  routes: ({ from }) => ({
    open: from.presses.event({
      intent: "openThread",
      payload: ({ data }) => ({ threadId: data.threadId }),
    }),
    archive: from.presses.event({
      intent: "archiveThread",
      match: ({ action }) => action.id === "archive",
      payload: ({ data }) => ({ threadId: data.threadId }),
    }),
  }),
});
```

Correct:

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { notifications } from "@priemskiyyy/junction-expo-notifications";
import * as Notifications from "expo-notifications";
import { z } from "zod";

export const junction = new Junction({
  intents: {
    openThread: intent(z.object({ threadId: z.string() })),
    archiveThread: intent(z.object({ threadId: z.string() })),
  },
  sources: { presses: notifications({ sdk: Notifications }) },
  routes: ({ from }) => ({
    open: from.presses.event({
      intent: "openThread",
      match: ({ action }) =>
        action.id === Notifications.DEFAULT_ACTION_IDENTIFIER,
      payload: ({ data }) => ({ threadId: data.threadId }),
    }),
    archive: from.presses.event({
      intent: "archiveThread",
      match: ({ action }) => action.id === "archive",
      payload: ({ data }) => ({ threadId: data.threadId }),
    }),
  }),
});
```

`match` defaults to always, so an archive press matches both routes and is `rejected` as `ambiguous-route`: the button does nothing. Source: docs/sources-and-routes.md#one-input-one-route.

### HIGH: Turning on `per-notification-action` with reused identifiers

Wrong:

```ts
import { notifications } from "@priemskiyyy/junction-expo-notifications";
import * as Notifications from "expo-notifications";

export const presses = notifications({
  sdk: Notifications,
  interaction: "per-notification-action",
});

export const scheduleReminder = (threadId: string) =>
  Notifications.scheduleNotificationAsync({
    identifier: "reminder",
    content: { title: "Reply to the thread", data: { threadId } },
    trigger: null,
  });
```

Correct:

```ts
import { notifications } from "@priemskiyyy/junction-expo-notifications";
import * as Notifications from "expo-notifications";

export const presses = notifications({
  sdk: Notifications,
  interaction: "per-notification-action",
});

export const scheduleReminder = (threadId: string) =>
  Notifications.scheduleNotificationAsync({
    content: { title: "Reply to the thread", data: { threadId } },
    trigger: null,
  });
```

The next reminder, pressed while the first one's key is kept, is a `duplicate` when it routes to the same intent and payload and an `interaction-conflict` when it routes to another: either way the press opens nothing. The key is kept while the first intent is open and for a day after it ended; leave `identifier` out so Expo generates a new one, or leave the option off. Source: README.md#what-junction-does-not-normalize.

### MEDIUM: Expecting exactly one intent for the launch press

Without the option, a press native handles just as `start()` adds the listener is admitted twice, once from the listener and once from the launch read. A handler that pushes a screen pushes it twice. Turn on `per-notification-action` when your identifiers allow it, or make the handler land on the same screen when it runs twice. Source: src/notifications.test.ts.

### MEDIUM: Never clearing the kept press

Without `Notifications.clearLastNotificationResponse()`, the kept press stays readable until the native module is replaced. Any later launch read, such as another Junction started in the same runtime, admits it again. Clear it inside `commit` once the press is handled. Source: README.md#what-junction-does-not-normalize.

## Completion

- Grep finds no `addNotificationResponseReceivedListener` or `useLastNotificationResponse` outside the source. If one remains, delete it and move its handling into a consumer.
- `junction.inspect("presses", input)` answers `matched` with the intended route for a tap and for each registered action. If it answers `rejected` as `ambiguous-route`, give every route a match on `action.id`.
- `per-notification-action` is on only where grep finds no fixed `identifier` in `scheduleNotificationAsync` calls. If one exists, remove the identifier or turn the option off.
- Pressing a notification on a cold start lands on one screen, even when the press arrives twice. If it pushes the screen twice, turn on the option or make the handler idempotent.
- Every handler of a press intent calls `Notifications.clearLastNotificationResponse()` inside `commit`. If one does not, add it to the committed effect.
