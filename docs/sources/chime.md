---
description: "The Chime source: presses and actions from the notification queue of a Chime, typed by its schema, handed over once and waiting in Junction's inbox alone."
---

# Chime

If [Chime](https://github.com/priemskiyyy/chime) owns the notifications of your app, take the presses from it. `notifications` from `@priemskiyyy/junction/chime` is a source over `chime.interactions`: every press and every foreground action, the one that opened the app included, already checked by the schema of the Chime. There is nothing more to install. `chime` below is your own Chime.

Do not use the [expo-notifications source](/sources/expo-notifications) next to a Chime. Both would listen to the same presses, and the queue of the Chime would fill up with presses that nobody takes.

## Create a Junction

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { notifications } from "@priemskiyyy/junction/chime";
import { z } from "zod";

export const junction = new Junction({
  intents: {
    openConversation: intent(z.object({ conversationId: z.string() })),
    sendReply: intent(
      z.object({
        conversationId: z.string(),
        text: z.string().min(1),
        notificationId: z.string().nullable(),
      }),
    ),
  },
  sources: { presses: notifications({ chime }) },
  routes: ({ from }) => ({
    message: from.presses.event({
      intent: "openConversation",
      match: (press) => press.type === "message" && press.action !== "reply",
      payload: ({ data }) => ({ conversationId: data.conversationId }),
    }),
    reply: from.presses.event({
      intent: "sendReply",
      match: (press) => press.type === "message" && press.action === "reply",
      payload: ({ data, input, ref }) => ({
        conversationId: data.conversationId,
        text: input,
        notificationId: ref?.id ?? null,
      }),
    }),
    reminder: from.presses.event({
      intent: "openConversation",
      match: (press) => press.type === "reminder",
      payload: ({ data }) => ({ conversationId: data.conversationId }),
    }),
  }),
});

junction.subscribe(
  "sendReply",
  async ({ conversationId, text, notificationId }) => {
    await api.sendReply({ conversationId, text });

    if (notificationId !== null) {
      await chime.displayed.dismiss(notificationId);
    }
  },
);

junction.start();
```

The Chime of this example has the notifications `message`, with the buttons Open and Reply, and `reminder`.

`match` narrows the press that `payload` gets, so `data` and `input` have the types of that notification. Write `match` with one parameter, `(press) => press.type === "message"`: TypeScript narrows nothing for a parameter that is taken apart.

Android shows a notification as "sending" after a reply until the app takes it away, so the handler dismisses it. A handler gets the payload and not the notification, so the payload carries its id. `ref` is `null` for a push that the system showed by itself, which a Chime cannot dismiss.

Start the two in any order. The Chime keeps the press that opened the app until the source attaches.

## A route for every press

A press that no route takes opens the app, and then nothing happens. TypeScript does not find it. Let one route of each notification take everything that the others do not, as `message` does with `press.action !== "reply"`: it takes the press, the button Open and every button that you add later. A route with `press.kind === "press"` would lose them.

When a press has no route, the source says which one. `junction.source("presses").status` stays `attached`, and the `cause` of its `error` reads `No route takes the action "open" of "message".` The source goes on, so the error changes nothing for a press that has nothing to do.

## Options

| Option  | Type           | Description                                                                                       |
| ------- | -------------- | ------------------------------------------------------------------------------------------------- |
| `chime` | `ChimeLike`    | Your Chime. The source calls `interactions.consume()` and `interactions.discard()`, nothing else. |
| `now`   | `() => number` | The `now` of your Chime, when you gave it one. `Date.now` by default.                             |

## One queue that waits

Both libraries have a queue, and only one of them may decide. The source is the one consumer of the Chime and always ready, so the Chime passes a press on at once and Junction's inbox is where it waits: for a screen, for a sign-in, for a retry. Do not call `chime.interactions.consume()` yourself. It throws `INTERACTION_CONSUMER_CONFLICT`, or, when it came first, the status of the source is `failed`.

| What happens                                                | What becomes of the press                                                                                                                                                                                            |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Junction accepts it or knows it already                     | The Chime completes it. From here on `junction.retry()` and `junction.cancel()` decide.                                                                                                                              |
| No route takes it                                           | The Chime completes it, and the status of the source [names it](#a-route-for-every-press).                                                                                                                           |
| The intent persists                                         | The Chime completes it after the storage has written it. When the write fails, Junction keeps it in memory, where it waits with `storage`.                                                                           |
| The inbox is full, or the storage is blocked                | It stays in the Chime as `failed`. `chime.interactions.retry(id)` hands it over again.                                                                                                                               |
| The payload is refused                                      | The Chime completes it, because another try changes nothing. The diagnostics of Junction say why.                                                                                                                    |
| The app goes to the background before Junction has answered | The Chime calls it `uncertain`. When Junction answers, the source discards it there, so only Junction keeps it.                                                                                                      |
| Someone retries it in the Chime meanwhile                   | Junction knows it by the Chime's id of the press: a duplicate.                                                                                                                                                       |
| The SDK reports it again after a reload                     | A duplicate for a day, for a persistent intent and when the Chime gives an idempotency key, as it does for a message id of Firebase.                                                                                 |
| `junction.dispose()` before Junction has answered           | It stays in the Chime as `uncertain`, and the others as `pending`, for the next Junction. `chime.interactions.retry(id, { uncertain: true })` hands it over again: a duplicate when the intent was stored after all. |
| The Chime holds it while the app is in the background       | It is handed over when the app is in front.                                                                                                                                                                          |

## Deadlines

The intent's `expires.in` counts from the moment the Chime saw the press, not from the moment it was handed over. A notification with an `expires` of its own ends the intent at that time when it comes first.

## Accounts

The source gives the Chime no `scope`. Say on the intent whose press it is:

```ts
import { intent } from "@priemskiyyy/junction";
import { z } from "zod";

export const openConversation = intent(
  z.object({ conversationId: z.string(), recipientId: z.string() }),
  { account: ({ recipientId }) => recipientId },
);
```

Put the recipient into the data of the notification, or take it from the `audience` of the press. With `account: true` the intent belongs to whoever is signed in when the press is handed over. That is the wrong person when somebody presses a notification that was sent to the one who signed in before.

## What it does not do

- **Dismissals and background actions** never reach the queue of a Chime, so they never reach Junction.
- **Data that is not plain JSON** is refused as `invalid-input`. Let the schema of the Chime keep a date as a string or a number, and turn it into a `Date` in the handler.
- **The launch press is a live event**: `provenance.initial` is `false`, because the Chime does not say which press opened the app.

## Tests

- **Ran**: the source through a real Junction against an in-process fake of the queue of Chime 0.1.1, the conformance suite, and type contracts.
- **Ran by hand in Node**: Junction 0.1.3 as it is packed, over the real Chime 0.1.1 and 0.2.0 with its mock adapter. A press became an intent, also one that waited in the background.
- **Ran by hand**: an app with a Chime and a Junction on an iPhone and an Android phone, with notifications that the app showed itself, see [the run](/verification#a-chime-and-a-junction-on-two-phones).
- **Did not run**: a push from a server.
