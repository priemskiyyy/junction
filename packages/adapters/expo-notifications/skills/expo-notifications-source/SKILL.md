---
name: expo-notifications-source
description: "Use when routing notification presses through Junction with @priemskiyyy/junction-expo-notifications and expo-notifications 57: notifications({ sdk: Notifications, interaction?: 'per-notification-action' }), event routes over { notification: { id, category }, action: { id, text }, data } matched on action.id and Notifications.DEFAULT_ACTION_IDENTIFIER, the launch read through getLastNotificationResponse() after the listener exists, a launch press that reaches both the listener and the launch read, the opt-in interaction key JSON.stringify([notificationId, actionId]) kept for the installation and dropped past 160 characters, reused identifiers that turn a press into a duplicate or an interaction-conflict, calling clearLastNotificationResponse() once a press is handled, one owner per press, and web, where the launch read fails. Not for notifications that arrive without a press, scheduling or permissions, or declaring intents and starting the Junction (declare-intents, junction-runtime)."
metadata:
  purpose: "Teach how to turn every press on a notification or one of its actions into one routed, validated intent, how the press that launched the app is read and why it can arrive twice, and when the per-notification-action occurrence policy deduplicates correctly and when it drops a real press."
  type: core
  library: "@priemskiyyy/junction-expo-notifications"
  library_version: "0.1.0"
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

The source listens to expo-notifications' response listener: every press on a notification or on one of its actions while the app runs, and, as the launch read, the press Expo kept, which after a cold start is the one that launched the app. It pushes the notification's identifiers, the action with any text the user typed, and the notification's data. It never schedules, presents, dismisses or badges a notification, never observes notifications that arrive without a press, and never clears the response Expo keeps.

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

Start the Junction at module scope, from the bootstrap module, so the launch press is read before any screen exists. `start()` adds the response listener synchronously, then reads the kept response, so no press falls between the two.

| Option        | Meaning                                                                                                                                                                                   |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk`         | The module, `import * as Notifications from "expo-notifications"`. The source calls only `addNotificationResponseReceivedListener()`, its `remove()`, and `getLastNotificationResponse()` |
| `interaction` | Off by default. `"per-notification-action"` claims one action on one notification as one occurrence for the installation                                                                  |

Routes read `NotificationPressInput`:

| Field                   | From the `NotificationResponse`                                                                     |
| ----------------------- | --------------------------------------------------------------------------------------------------- |
| `notification.id`       | `notification.request.identifier`                                                                   |
| `notification.category` | `request.content.categoryIdentifier`: `null` when it has none, or absent on Android, which omits it |
| `action.id`             | `actionIdentifier`: `Notifications.DEFAULT_ACTION_IDENTIFIER` for a tap on the notification itself  |
| `action.text`           | `userText`, what the user typed into a text input action, `null` otherwise                          |
| `data`                  | `request.content.data`, `{}` when absent; its values are `unknown` until the schema proves them     |

## Core Patterns

### Route each press by its action

A press carries no `url`, so `from.presses.url(...)` does not exist: every route is an event route, and routes are exclusive. Match on `action.id`, and on `notification.category` when two categories share an action identifier, so that no press matches two routes. A route without `match` matches every press, the action presses included, so every press another route also matches is `rejected` as `ambiguous-route`.

A value the notification did not carry is missing from `data`, and a required schema field refuses the intent as `invalid-payload`. In the setup, a `reply` press whose `action.text` is `null` is refused by `z.string()`, and an empty one by `.min(1)`, rather than sending an empty reply.

### Read the launch press, and expect it twice

The launch read is `getLastNotificationResponse()`, called once the listener exists; its intent has `provenance.initial: true`. Live presses, in the foreground or bringing the app back from the background, arrive through the listener with `provenance.initial: false`.

Native keeps the last response and also emits it to the listeners JavaScript has, so a press handled just as `start()` adds the listener reaches both the listener and the launch read. By default those are two intents. With `interaction: "per-notification-action"` the second is a `duplicate` of the first. Expo's own `useLastNotificationResponse()` compares notification identifiers for the same reason.

### Opt into `per-notification-action` only with identifiers that are never reused

With the option, every press is claimed with the key `JSON.stringify([notification.id, action.id])` and scope `"installation"`. A pair whose key is longer than 160 characters is pushed without a key, so it is never deduplicated. What the claim does:

- The same key with the same intent and payload is a `duplicate` while the first intent is open and for a day after it ended (the ledger keeps at most 1 024 settled keys). A notification that stays (Android's `autoDismiss: false`) and is pressed again opens nothing.
- The same key with another intent or payload is `rejected` as `interaction-conflict`: a later notification scheduled with your own reused `identifier` whose data routes to another payload, or a second reply with other text on a notification that stays. Data the route does not read changes nothing.
- The key survives a restart only for a persistent intent, whose ledger is stored; otherwise it lasts as long as the JavaScript runtime.

A notification identifier names a notification, not a press, which is why the policy is opt-in. Turn it on when every notification has an identifier of its own and a second press on one notification should do nothing.

### Clear the kept press once it is handled

Expo keeps the last response in the native module until the app clears it, and every later `getLastNotificationResponse()` answers it again, a second Junction's launch read in the same runtime included. On iOS a reload replaces the native module, and the new one starts without it. The source never clears it. Clear it in the handler, inside `commit`, once the press did what it should:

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

`clearLastNotificationResponse()` is synchronous, so it belongs in the committed effect: an attempt that went stale clears nothing, and the press stays readable until an attempt handles it.

### Use `native` for what the source does not wrap

`junction.source("presses").native` is the module you passed, typed as yours. Categories, channels, permissions and the notification handler stay with your app; register the categories whose actions you route before the notifications that use them are shown:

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

On web, expo-notifications delivers no press and `getLastNotificationResponse()` throws, so the launch read ends `failed` and the source's status carries `INITIAL_READ_FAILED` while it stays attached. `dispose()` removes the listener.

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

Correct: route the press through the source and handle the intent in one consumer (`junction.subscribe("openThread", ...)`, or `useIntent` in a screen).

A press your app also handles with its own response listener or `useLastNotificationResponse()` runs twice: once there, once as Junction's intent. Source: README.md#what-junction-does-not-normalize.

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

Correct: give `open` `match: ({ action }) => action.id === Notifications.DEFAULT_ACTION_IDENTIFIER`.

`match` defaults to always, so an archive press matches both routes and is `rejected` as `ambiguous-route`: the button does nothing. Source: docs/sources-and-routes.md#one-input-one-route.

### HIGH: Turning on `per-notification-action` with reused identifiers

`notifications({ sdk: Notifications, interaction: "per-notification-action" })` beside `scheduleNotificationAsync({ identifier: "reminder", ... })` makes the next reminder, pressed while the first one's key is kept, a `duplicate` when it routes to the same intent and payload and an `interaction-conflict` when it routes to another: either way the press opens nothing. The key is kept while the first intent is open and for a day after it ended. Give every notification its own identifier, or leave the option off. Source: README.md#what-junction-does-not-normalize.

### MEDIUM: Expecting exactly one intent for the launch press

Without the option, a press native handles just as `start()` adds the listener is admitted twice, once from the listener and once from the launch read, and a handler that pushes a screen pushes it twice. Turn on `per-notification-action` when your identifiers allow it, or make the handler land on the same screen when it runs twice. Source: src/notifications.test.ts.

### MEDIUM: Never clearing the kept press

Without `Notifications.clearLastNotificationResponse()`, the kept press stays readable until the native module is replaced, and any later launch read, such as another Junction started in the same runtime, admits it again. Clear it inside `commit` once the press is handled. Source: README.md#what-junction-does-not-normalize.

## Completion

- One Junction holds the notifications source, started at module scope, and no other response listener or `useLastNotificationResponse()` routes presses.
- Every route has a `match` on `action.id`, and `junction.inspect("presses", input)` answers `matched` with the intended route for a tap and for each registered action.
- `per-notification-action` is on only where every notification has its own identifier, and the duplicate launch press is either deduplicated by it or harmless in the handler.
- Handlers of press intents call `Notifications.clearLastNotificationResponse()` inside `commit`.
