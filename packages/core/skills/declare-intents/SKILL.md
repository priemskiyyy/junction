---
name: declare-intents
description: "Use when declaring what a React Native or TypeScript app can be asked to do from outside with @priemskiyyy/junction: defining each intent with its schema and options, turning links and provider events into intents with routes, reading a link's query, making sure each input matches one route, and checking what a link becomes with junction.inspect() before shipping it. Not for starting the Junction (junction-runtime), handling an intent (consume-intents) or one provider's input shape (its source skill)."
metadata:
  purpose: "Teach how to declare every intent once, with the schema that is its trust boundary, and how routes turn what a source observed into exactly one intent's payload, so links are validated, typed and never claimed by two routes."
  type: core
  library: "@priemskiyyy/junction"
  library_version: "0.1.3"
sources:
  - src/utils/intent.ts
  - src/types/IntentOptions.ts
  - src/types/UrlRouteOptions.ts
  - src/types/EventRouteOptions.ts
  - src/chime/notifications.ts
  - src/types/QueryReader.ts
  - src/types/Admission.ts
  - src/utils/internal/routes/RouteTable.ts
  - src/utils/internal/routes/prepareIntent.ts
  - priemskiyyy/junction:docs/intents.md
  - priemskiyyy/junction:docs/sources-and-routes.md
  - priemskiyyy/junction:docs/url-grammar.md
  - priemskiyyy/junction:docs/sources/chime.md
requires: []
---

# Declaring intents and routes

## Rules

- Declare each intent once, with a strict schema that validates synchronously and produces plain JSON (see Declare each intent with a strict, synchronous schema).
- Treat every value a route passes as untrusted, and constrain it in the schema (see CRITICAL: Trusting values a route passes through).
- Route a URL with one pattern per form a link arrives in, and read its query explicitly (see Route a URL with one pattern per route).
- Route inputs that carry no URL with event routes whose `match` functions cannot overlap (see Route other inputs with event routes).
- Give each URL origin to one source, and keep provider link domains out of the Linking routes (see Keep every input to exactly one route).
- Prove every URL you ship with `junction.inspect()` before wiring anything (see Explain a link with `inspect()`).

An intent is something your app can be asked to do from outside: open a document, show a mention. It is declared once, in the Junction's `intents`, with the schema every payload must pass. A source listens to one provider SDK, and a route turns what that source observed into one intent's payload. Junction owns everything between: validation, deduplication, the inbox and delivery.

## Setup

```ts
// src/junction.ts
import { intent, Junction } from "@priemskiyyy/junction";
import { linking } from "@priemskiyyy/junction-react-native";
import { Linking } from "react-native";
import { z } from "zod";

const OpenDocument = z.object({
  workspaceId: z.string().min(1),
  documentId: z.string().min(1),
});

export const junction = new Junction({
  intents: {
    openDocument: intent(OpenDocument, { expires: { in: 5 * 60_000 } }),
    showAnnouncement: intent(z.object({ announcementId: z.string().min(1) })),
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
    documentScheme: from.links.url({
      url: "myapp://workspaces/:workspaceId/documents/:documentId",
      intent: "openDocument",
      payload: ({ params }) => ({
        workspaceId: params.workspaceId,
        documentId: params.documentId,
      }),
    }),
  }),
});
```

- Only `intents` is required.
- The keys of `intents`, of `sources` and of the object `routes` returns are names. Every route, consumer, dispatch and inbox entry is typed from them, so an undeclared name fails to compile.
- Constructing the Junction validates the declaration and attaches nothing. Starting it is junction-runtime.

## Core Patterns

### Declare each intent with a strict, synchronous schema

Use this when you add something the app can be asked to do: `intent(schema, options)` takes any Standard Schema, such as Zod, Valibot or ArkType, that validates synchronously and produces a JSON object.

```ts
import { intent } from "@priemskiyyy/junction";
import { z } from "zod";

export const openReport = intent(
  z.strictObject({ reportId: z.string().regex(/^[\w-]{1,64}$/) }),
  { expires: { in: 15 * 60_000 }, attempts: 2, version: 1 },
);
```

| Option                | Default     | Meaning                                                                                                                                                                           |
| --------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `account`             | public      | `true`, or a function of the payload that returns an account id or `undefined`. It makes the intent account-bound and needs `identity`; see bind-accounts                         |
| `expires: { in }`     | 600 000 ms  | How long an accepted intent may wait from its receipt, or from when its source says it came, a whole number of milliseconds up to 2 147 483 647. Past it, the intent ends expired |
| `attempts`            | 3           | How many attempts it may take, from 1 to 10                                                                                                                                       |
| `version`             | 1           | The payload's version. A stored intent of another version is quarantined on restore, never migrated                                                                               |
| `persist: { schema }` | memory only | Keeps accepted intents across restarts and needs `storage` on the Junction; see persist-intents                                                                                   |

- A schema that answers with a promise is refused when it runs, never awaited, so `z.object(...).refine(async ...)` refuses every payload.
- A value outside its range throws `JunctionError` `INVALID_CONFIGURATION` when `intent()` runs.
- The schema's input type is what a route's `payload` and `dispatch()` provide. Its output type is what handlers receive.
- What the schema produces is copied into a canonical payload: plain JSON only, at most 16 KiB of UTF-8 and 16 levels deep, frozen. A `Date`, a class instance, a function or a cycle refuses the intent. Payloads are compared through a canonical text with sorted keys, so equal payloads are equal.

### Route a URL with one pattern per route

Use this when a source's input carries `url: string`, such as Linking: `from.<source>.url({ url, intent, payload })` exists only for those sources.

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { linking } from "@priemskiyyy/junction-react-native";
import { Linking } from "react-native";
import { z } from "zod";

export const comments = new Junction({
  intents: {
    openComment: intent(
      z.strictObject({
        commentId: z.string().min(1),
        highlight: z.string().optional(),
        tags: z.array(z.string()),
      }),
    ),
  },
  sources: { links: linking({ sdk: Linking }) },
  routes: ({ from }) => ({
    comment: from.links.url({
      url: "myapp://comments/:commentId",
      intent: "openComment",
      payload: ({ params, query }) => ({
        commentId: params.commentId,
        highlight: query.single("highlight"),
        tags: query.all("tag"),
      }),
    }),
  }),
});
```

- The pattern is a scheme, a host, an optional port and a path. Each `:name` segment captures exactly one nonempty segment into `params`, typed from the pattern. A parameter is a whole segment, so `doc-:id` is misconfiguration.
- `myapp://documents/:id` has the host `documents` and `myapp:///documents/:id` has no host. They are different patterns; declare the one your links use.
- Segment counts must be equal, so `/documents/42/` matches `/documents/:id/` and never `/documents/:id`.
- A query or a fragment in a pattern, an empty segment or a repeated parameter throws `INVALID_CONFIGURATION` naming the route when the Junction is constructed.

Read [the URL grammar](references/url-grammar.md) when routing links with ports, custom schemes, encoded characters or hosts outside ASCII, or when a link is rejected as `invalid-url`.

### Read the query explicitly

Use this when a link carries values in its query: nothing in the query reaches a payload unless the route asks for it, as `highlight` and `tags` do above.

| Call                | Answers                                                                                                                                  |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `query.single(key)` | `undefined` when the key is absent, and `""` for `?key` or `?key=`. A repeated key throws `AMBIGUOUS_QUERY` instead of picking one value |
| `query.all(key)`    | Every value of the key, in order                                                                                                         |
| `query.has(key)`    | Whether the key is there                                                                                                                 |

- A thrown `AMBIGUOUS_QUERY` makes the link `rejected` as `route-failed`.
- A route's `payload` must name every key the intent's input requires, or it fails to compile. Its values stay `unknown`: only the schema proves them.
- TypeScript checks no excess keys in this generic call. A key the route passes and the schema does not declare is stripped by `z.object`, and refused only by a strict schema such as `z.strictObject`.

### Route other inputs with event routes

Use this when a provider hands over no URL, as Branch, AppsFlyer, notifications and quick actions do: `from.<source>.event({ intent, match, payload })` exists for every source.

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { notifications } from "@priemskiyyy/junction-expo-notifications";
import * as Notifications from "expo-notifications";
import { z } from "zod";

export const app = new Junction({
  intents: {
    openDocument: intent(z.object({ documentId: z.string().min(1) })),
    replyToThread: intent(
      z.object({ threadId: z.string().min(1), text: z.string().min(1) }),
    ),
  },
  sources: { presses: notifications({ sdk: Notifications }) },
  routes: ({ from }) => ({
    open: from.presses.event({
      intent: "openDocument",
      match: ({ action }) =>
        action.id === Notifications.DEFAULT_ACTION_IDENTIFIER,
      payload: ({ data }) => ({ documentId: data.documentId }),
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
```

- `match` and `payload` receive the source's input. `match` defaults to always, and one that compares a field narrows the input of `payload`: write `(press) => press.type === "message"`, not `({ type }) => type === "message"`.
- An app with a Chime from `@priemskiyyy/chime` takes its presses from there: `sources: { presses: notifications({ chime }) }`, with `notifications` from `@priemskiyyy/junction/chime`. Do not call `chime.interactions.consume()` yourself, and do not add the expo-notifications source. Let one route of each notification take what the others do not, such as `press.type === "message" && press.action !== "reply"`: a press without a route does nothing, and only the `error` of `junction.source("presses").status` names it.
- Give the event routes of one source `match` functions that cannot overlap.
- Each source skill documents its input shape and names.

### Keep every input to exactly one route

Use this when a source has several routes, or when two sources can deliver the same URL. Routes are exclusive: Junction evaluates every route of the source and never hands an input to the first match.

| The input                                       | Admission                            |
| ----------------------------------------------- | ------------------------------------ |
| matches no route                                | `ignored` as `no-route`              |
| matches two or more routes                      | `rejected` as `ambiguous-route`      |
| is a URL from an origin another source declares | `ignored` as `owned-by-other-source` |

- A URL origin, its scheme, host and port, belongs to the one source whose routes declare it. Declaring URL routes for one origin from two sources throws `INVALID_CONFIGURATION`.
- A URL that reaches two URL-routed sources, such as Linking and Adjust, therefore becomes one intent, from the source that owns its origin.
- Sources routed by event routes, such as Branch and AppsFlyer, own no origin. Keep their link domains out of the Linking routes yourself.

### Read what an admission answers

Use this when you handle what an observation or a `dispatch()` answered: an `Admission` says what became of the input, not whether a handler ran.

| `status`      | Meaning                                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------------------------ |
| `accepted`    | A new intent, with `intent.id` and `durability`: `memory`, or `committed` once storage confirmed it          |
| `duplicate`   | The same interaction key as an intent already admitted                                                       |
| `ignored`     | Its `reason` is `no-route` or `owned-by-other-source`                                                        |
| `rejected`    | Its `reason`, its `issues`, and whether it is `retryable`                                                    |
| `unconfirmed` | Admitted in memory, but the storage write that would make it durable failed, and it may still have committed |

Common rejection reasons:

- `invalid-url`: the URL breaks the URL grammar, on a source with URL routes.
- `invalid-payload`: the schema refused the payload.
- `route-failed`: a route's `match` or `payload` threw.
- `inbox-full`: 32 intents, or 256 KiB of payloads, are already open.

### Explain a link with `inspect()`

Use this when a router, a share sheet or a test needs to know what an input means without admitting it.

```ts
import { junction } from "src/junction";

const inspection = junction.inspect("links", {
  url: "https://app.example.com/workspaces/w-7/documents/d-42",
});

if (
  inspection.status === "matched" &&
  inspection.intent.name === "openDocument"
) {
  console.log(inspection.route.id, inspection.intent.payload.documentId);
}
```

- `inspect(source, input)` runs routing and validation. It answers `matched` with the route and the validated payload, or `ignored`, or `rejected`, all frozen.
- It admits nothing, calls no SDK and works before `start()`, so ask it as often as you like.
- Narrowing `intent.name` types `intent.payload`.

## Common Mistakes

### CRITICAL: Trusting values a route passes through

Wrong:

```ts
import { intent } from "@priemskiyyy/junction";
import { z } from "zod";

export const openDocument = intent(
  z.object({ documentId: z.string(), workspaceId: z.any() }),
);
```

Correct:

```ts
import { intent } from "@priemskiyyy/junction";
import { z } from "zod";

export const openDocument = intent(
  z.strictObject({
    documentId: z.string().regex(/^[\w-]{1,64}$/),
    workspaceId: z.string().regex(/^[\w-]{1,64}$/),
  }),
);
```

Everything a link carries was written by someone else, and the schema is the only check between it and your handler: route parameters and query values are strings that carry any text. Constrain what the handler will put in an API path or a navigation. Source: docs/security.md#payloads.

### HIGH: Two routes that match one input

Wrong:

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { notifications } from "@priemskiyyy/junction-expo-notifications";
import * as Notifications from "expo-notifications";
import { z } from "zod";

export const app = new Junction({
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

export const app = new Junction({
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

Two event routes without disjoint `match` functions, or an event route beside URL routes on the same source, refuse every input both accept as `ambiguous-route`. The failure is silent in the UI: the link opens nothing, so check with `inspect()` that each input you ship is `matched` by the route you meant. Source: src/utils/internal/routes/RouteTable.ts.

### HIGH: Routing a provider's link domain from Linking too

Wrong:

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { branch } from "@priemskiyyy/junction-branch";
import { linking } from "@priemskiyyy/junction-react-native";
import { Linking } from "react-native";
import Branch from "react-native-branch";
import { z } from "zod";

export const junction = new Junction({
  intents: { openInvite: intent(z.object({ code: z.string() })) },
  sources: {
    links: linking({ sdk: Linking }),
    referrals: branch({ sdk: Branch }),
  },
  routes: ({ from }) => ({
    inviteLink: from.links.url({
      url: "https://example.app.link/:code",
      intent: "openInvite",
      payload: ({ params }) => ({ code: params.code }),
    }),
    inviteReferral: from.referrals.event({
      intent: "openInvite",
      payload: ({ params }) => ({ code: params.code }),
    }),
  }),
});
```

Correct:

```ts
import { intent, Junction } from "@priemskiyyy/junction";
import { branch } from "@priemskiyyy/junction-branch";
import { linking } from "@priemskiyyy/junction-react-native";
import { Linking } from "react-native";
import Branch from "react-native-branch";
import { z } from "zod";

export const junction = new Junction({
  intents: { openInvite: intent(z.object({ code: z.string() })) },
  sources: {
    links: linking({ sdk: Linking }),
    referrals: branch({ sdk: Branch }),
  },
  routes: ({ from }) => ({
    inviteLink: from.links.url({
      url: "https://app.example.com/invites/:code",
      intent: "openInvite",
      payload: ({ params }) => ({ code: params.code }),
    }),
    inviteReferral: from.referrals.event({
      intent: "openInvite",
      payload: ({ params }) => ({ code: params.code }),
    }),
  }),
});
```

A Branch, AppsFlyer OneLink or Detour domain declared in the Linking routes makes one tap two intents when both sources deliver it. Leave provider link domains out of the Linking routes and route them through the provider's source. Source: docs/sources-and-routes.md#one-input-one-route.

### HIGH: An asynchronous or non-JSON schema

Wrong:

```ts
import { intent } from "@priemskiyyy/junction";
import { z } from "zod";

export const redeemCode = intent(
  z.object({ code: z.string() }).refine(async ({ code }) => code.length === 8),
);
```

Correct:

```ts
import { intent } from "@priemskiyyy/junction";
import { z } from "zod";

export const redeemCode = intent(
  z.object({ code: z.string() }).refine(({ code }) => code.length === 8),
);
```

Admission is synchronous, so an async `refine` compiles and then refuses every intent as `invalid-payload`. Payloads are plain JSON, so a schema whose output holds a `Date` is refused the same way: `z.date()` and `z.instanceof(...)` never pass, and TypeScript already refuses `z.date()`. Keep dates as ISO strings or epoch numbers. Source: src/utils/internal/payload/validateWithSchema.ts.

### MEDIUM: Reading a repeated query key with `single`

On `?tag=a&tag=b`, `query.single("tag")` throws `AMBIGUOUS_QUERY`. The link is then `rejected` as `route-failed`. Use `query.all(key)` for keys that may repeat. Source: src/types/QueryReader.ts.

### MEDIUM: Expecting `dispatch()` to take the schema's output

With a `transform`, input and output types differ. Routes and `dispatch()` provide the input; handlers receive the output. Source: docs/intents.md#the-schema.

## Completion

- `new Junction(...)` constructs without throwing. If it throws `INVALID_CONFIGURATION`, read the message: it names the out-of-range option, the invalid pattern, the undeclared intent or the shared origin.
- A unit test asserts that `junction.inspect(source, input)` answers `matched` with the intended route id for every URL and payload you ship, and `rejected` with the expected issue for a malformed one. If an input is `ignored` or `rejected` unexpectedly, fix the pattern, the route's `payload` or the schema.
- Every schema is strict about what the handler uses, synchronous, and produces plain JSON. If an intent is `rejected` as `invalid-payload`, read the admission's `issues`.

## References

- Read [the URL grammar](references/url-grammar.md) before routing URLs with ports, custom schemes, encoded characters or internationalized hosts, or when a link is rejected as `invalid-url`.
