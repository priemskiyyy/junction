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
      z.object({ conversationId: z.string(), text: z.string().min(1) }),
    ),
  },
  sources: { presses: notifications({ chime }) },
  routes: ({ from }) => ({
    message: from.presses.event({
      intent: "openConversation",
      match: (press) => press.type === "message" && press.kind === "press",
      payload: ({ data }) => ({ conversationId: data.conversationId }),
    }),
    reply: from.presses.event({
      intent: "sendReply",
      match: (press) => press.type === "message" && press.action === "reply",
      payload: ({ data, input }) => ({
        conversationId: data.conversationId,
        text: input,
      }),
    }),
  }),
});

junction.start();
```

`match` narrows the press that `payload` gets, so `data` and `input` have the types of that notification. Write `match` with one parameter, `(press) => press.type === "message"`: TypeScript narrows nothing for a parameter that is taken apart.

Start the two in any order. The Chime keeps the press that opened the app until the source attaches.

## Options

| Option  | Type           | Description                                                                                       |
| ------- | -------------- | ------------------------------------------------------------------------------------------------- |
| `chime` | `ChimeLike`    | Your Chime. The source calls `interactions.consume()` and `interactions.discard()`, nothing else. |
| `now`   | `() => number` | The `now` of your Chime, when you gave it one. `Date.now` by default.                             |

## One queue that waits

Both libraries have a queue, and only one of them may decide. The source is the one consumer of the Chime and always ready, so the Chime passes a press on at once and Junction's inbox is where it waits: for a screen, for a sign-in, for a retry. Do not call `chime.interactions.consume()` yourself. It throws `INTERACTION_CONSUMER_CONFLICT`, or, when it came first, the status of the source is `failed`.

| What happens                                                 | What becomes of the press                                                                                                            |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Junction accepts it, knows it already or has no route for it | The Chime completes it. From here on `junction.retry()` and `junction.cancel()` decide.                                              |
| The intent persists                                          | The Chime completes it after the storage has written it.                                                                             |
| The inbox is full, or the storage is blocked                 | It stays in the Chime as `failed`. `chime.interactions.retry(id)` hands it over again.                                               |
| The payload is refused                                       | The Chime completes it, because another try changes nothing. The diagnostics of Junction say why.                                    |
| The app goes to the background before Junction has answered  | The Chime calls it `uncertain`. When Junction answers, the source discards it there, so only Junction keeps it.                      |
| Someone retries it in the Chime meanwhile                    | Junction knows it by the Chime's id of the press: a duplicate.                                                                       |
| The SDK reports it again after a reload                      | A duplicate for a day, for a persistent intent and when the Chime gives an idempotency key, as it does for a message id of Firebase. |
| `junction.dispose()` before Junction has answered            | It stays in the Chime as `uncertain`, and the others as `pending`, for the next Junction.                                            |
| The Chime holds it while the app is in the background        | It is handed over when the app is in front.                                                                                          |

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
- **Did not run**: a device.
