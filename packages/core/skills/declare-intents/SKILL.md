---
name: declare-intents
description: "Use when declaring what a React Native or TypeScript app can be asked to do from outside with Junction (@priemskiyyy/junction): intent(schema, options) with Zod, Valibot or ArkType, the account, expires, attempts, version and persist options, the sources object, routes built with from.<source>.url patterns and from.<source>.event, reading params and query.single/all/has, origin ownership and ambiguous routes, what an Admission answers, and junction.inspect() to explain a link without admitting it. Not for starting the Junction (junction-runtime), handling an intent (consume-intents) or one provider's input shape (its source skill)."
metadata:
  purpose: "Teach how to declare every intent once, with the schema that is its trust boundary, and how routes turn what a source observed into exactly one intent's payload, so links are validated, typed and never claimed by two routes."
  type: core
  library: "@priemskiyyy/junction"
  library_version: "0.1.0"
sources:
  - src/utils/intent.ts
  - src/types/IntentOptions.ts
  - src/types/UrlRouteOptions.ts
  - src/types/QueryReader.ts
  - src/types/Admission.ts
  - src/utils/internal/routes/RouteTable.ts
  - src/utils/internal/routes/prepareIntent.ts
  - priemskiyyy/junction:docs/intents.md
  - priemskiyyy/junction:docs/sources-and-routes.md
  - priemskiyyy/junction:docs/url-grammar.md
requires: []
---

# Declaring intents and routes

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

Only `intents` is required. The keys of `intents`, `sources` and the object `routes` returns are names: every route, consumer, dispatch and inbox entry is typed from them, so an undeclared name fails to compile. Constructing the Junction validates the declaration and attaches nothing; starting it is junction-runtime.

## Core Patterns

### Declare each intent with a strict, synchronous schema

`intent(schema, options?)` takes any Standard Schema (Zod, Valibot, ArkType) that validates synchronously and produces a JSON object. A schema that answers with a promise is refused when it runs, never awaited, so `z.object(...).refine(async ...)` refuses every payload.

| Option                | Default     | Meaning                                                                                                                                     |
| --------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `account`             | public      | `true`, or `(payload) => accountId \| undefined`: makes the intent account-bound. Needs `identity` on the Junction; see bind-accounts       |
| `expires: { in }`     | 600 000 ms  | How long an accepted intent may wait from its receipt, a whole number of milliseconds up to 2 147 483 647. Past it, the intent ends expired |
| `attempts`            | 3           | Attempts it may take, 1 to 10                                                                                                               |
| `version`             | 1           | The payload's version; a stored intent of another version is quarantined on restore, never migrated                                         |
| `persist: { schema }` | memory only | Keeps accepted intents across restarts; needs `storage` on the Junction; see persist-intents                                                |

A value outside its range throws `JunctionError` `INVALID_CONFIGURATION` when `intent()` runs.

The schema's input type is what a route's `payload` and `dispatch()` provide; its output type is what handlers receive. What the schema produces is then copied into a canonical payload: plain JSON only (a `Date`, a class instance, a function or a cycle refuses the intent), at most 16 KiB of UTF-8 and 16 levels deep, frozen, and compared through a canonical text with sorted keys, so equal payloads are equal.

### Route URLs with one pattern per route

`from.<source>.url({ url, intent, payload })` exists only for a source whose input carries `url: string`, such as Linking. The pattern is a scheme, a host, an optional port and a path; each `:name` segment captures exactly one nonempty segment into `params`, typed from the pattern:

- A parameter is a whole segment: `doc-:id` is misconfiguration.
- `myapp://documents/:id` (host `documents`) and `myapp:///documents/:id` (no host) are different patterns; declare the one your links use.
- Segment counts must be equal, so `/documents/42/` matches `/documents/:id/` and never `/documents/:id`.
- A query or a fragment in a pattern, an empty segment, or a repeated parameter throws `INVALID_CONFIGURATION` naming the route when the Junction is constructed.

Read the query explicitly. Nothing in it reaches a payload unless the route asks:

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

`query.single(key)` answers `undefined` when the key is absent and `""` for `?key` or `?key=`, and throws `AMBIGUOUS_QUERY` when the key repeats, which refuses the link as `route-failed` instead of picking one value. `query.all(key)` answers every value in order, `query.has(key)` whether it is there.

A route's `payload` must name every key the intent's input requires, or it fails to compile, but its values stay `unknown`: only the schema proves them. TypeScript checks no excess keys in this generic call, so a key the route passes that the schema does not declare is stripped by `z.object` and refused only by a strict schema such as `z.strictObject`.

Read [the URL grammar](references/url-grammar.md) before routing links with ports, custom schemes, encoded characters or hosts outside ASCII.

### Route other inputs with event routes

`from.<source>.event({ intent, match, payload })` exists for every source. `match` and `payload` receive the source's input; `match` defaults to always. Providers that do not hand over a URL (Branch, AppsFlyer, notifications, quick actions) are routed this way:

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

Each source skill documents its input shape and names.

### Keep every input to exactly one route

Routes are exclusive. Junction evaluates every route of the source: none matching is `ignored` as `no-route`, two matching is `rejected` as `ambiguous-route`, never given to the first. Give event routes `match` functions that cannot overlap.

A URL origin (scheme, host and port) belongs to the one source whose routes declare it. Declaring URL routes for one origin from two sources throws `INVALID_CONFIGURATION`; a URL from that origin arriving through the other source is `ignored` as `owned-by-other-source`. A URL that reaches two URL-routed sources (Linking and Adjust, for example) therefore becomes one intent, from the source that owns its origin. Sources routed by event routes, such as Branch and AppsFlyer, own no origin, so keep their link domains out of the Linking routes yourself.

### Read what an admission answers

Every observation and every `dispatch()` answers an `Admission`, which says what became of the input, not whether a handler ran:

| `status`      | Meaning                                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------------- |
| `accepted`    | A new intent: `intent.id` and `durability` (`memory`, or `committed` once storage confirmed it)             |
| `duplicate`   | The same occurrence key as an intent already admitted                                                       |
| `ignored`     | `reason`: `no-route` or `owned-by-other-source`                                                             |
| `rejected`    | `reason` (such as `invalid-url`, `invalid-payload`, `route-failed`, `inbox-full`), `issues` and `retryable` |
| `unconfirmed` | Admitted in memory, but the storage write that would make it durable failed and may still have committed    |

### Explain a link with `inspect()`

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

`inspect(source, input)` runs routing and validation and answers `matched` with the route and the validated payload, `ignored` or `rejected`, all frozen. It admits nothing, calls no SDK and works before `start()`, so a router, a share sheet or a test can ask what a URL means as often as it likes. Narrowing `intent.name` types `intent.payload`.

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

Two event routes without disjoint `match` functions, or an event route beside URL routes on the same source, refuse every input both accept as `ambiguous-route`. The failure is silent in the UI: the link opens nothing. Check with `inspect()` that each URL you ship is `matched` by the route you meant. Source: src/utils/internal/routes/RouteTable.ts.

### HIGH: Routing a provider's link domain from Linking too

A Branch, AppsFlyer OneLink or Detour domain declared in the Linking source's routes makes one tap two intents when both sources deliver it. Leave provider link domains out of Linking routes and route them through the provider's source. Source: docs/sources-and-routes.md#one-input-one-route.

### HIGH: An asynchronous or non-JSON schema

`z.date()`, `z.instanceof(...)`, an async `refine` or a schema whose output holds a `Date` refuses every intent as `invalid-payload`, because admission is synchronous and payloads must be plain JSON. Keep dates as ISO strings or epoch numbers. Source: src/utils/internal/payload/validateWithSchema.ts.

### MEDIUM: Reading a repeated query key with `single`

`query.single("tag")` on `?tag=a&tag=b` throws `AMBIGUOUS_QUERY` and refuses the link as `route-failed`. Use `query.all(key)` for keys that may repeat. Source: src/types/QueryReader.ts.

### MEDIUM: Expecting `dispatch()` to take the schema's output

With a `transform`, input and output types differ. Routes and `dispatch()` provide the input; handlers receive the output. Source: docs/intents.md#the-schema.

## Completion

- `new Junction(...)` constructs without throwing: no out-of-range option, invalid pattern, undeclared intent name or shared origin.
- `junction.inspect(source, input)` answers `matched` with the intended route id for every URL and payload you ship, and `rejected` with the expected issue for a malformed one.
- Every schema is strict about what the handler uses, synchronous, and produces plain JSON.

## References

- Read [the URL grammar](references/url-grammar.md) before routing URLs with ports, custom schemes, encoded characters or internationalized hosts, or when a link is refused as `invalid-url`.
