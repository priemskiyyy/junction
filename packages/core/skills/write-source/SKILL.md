---
name: write-source
description: "Use when connecting an entry point that Junction ships no source for, such as a push, attribution, widget or shortcut SDK, with @priemskiyyy/junction: wrap the SDK the app already set up, push what it reports as actionable, read the entry point that launched the app, claim an occurrence only when the provider identifies one, and prove the source with the conformance suite. Not for the sources the project ships (each has its own skill) or for testing app code with createMockSource (test-intents)."
metadata:
  purpose: "Teach how to translate one provider's callbacks onto Junction's source contract without initializing the SDK, inventing successes or claiming occurrences the provider never documented, and how to hold the result to the conformance suite."
  type: core
  library: "@priemskiyyy/junction"
  library_version: "0.1.2"
sources:
  - src/types/IncomingSource.ts
  - src/types/SourceSink.ts
  - src/types/SourceObservation.ts
  - src/types/SourceAttachment.ts
  - src/utils/internal/sources/SourceLifetime.ts
  - src/testing/testIncomingSource.ts
  - src/testing/types/IncomingSourceFixture.ts
  - priemskiyyy/junction:docs/writing-a-source.md
requires:
  - declare-intents
---

# Writing a source

Read declare-intents first: a source's input is what its routes read.

## Rules

- Keep the factory cold, and take the SDK the app already set up (see Follow the six rules).
- Install the listener inside `attach`, before it returns (see Implement the contract).
- Push only what the provider positively reports as actionable, and report its errors with `sink.fail` (see HIGH: Pushing what the provider did not report as actionable).
- Pass an `interaction` key only for an identifier the provider documents as one occurrence (see HIGH: Inventing an interaction key).
- Push plain JSON under the provider's own names, never an SDK object (see HIGH: Pushing the SDK's object).
- Hold the source to `testIncomingSource` with a fake that models every control (see Hold the source to the conformance suite).

A source is a plain object over an SDK the app already set up. It translates what the SDK reports onto Junction's contract and nothing more: routing, validation, deduplication and delivery stay in Junction.

## Setup

```ts
// src/pushPresses.ts
import type { IncomingSource } from "@priemskiyyy/junction";

export type Press = { campaignId: string; params: Record<string, string> };

export type PushSdk = {
  addPressListener: (listener: (press: Press) => void) => () => void;
  getLaunchPress: () => Promise<Press | null>;
};

export const pushPresses = <TSdk extends PushSdk>(
  sdk: TSdk,
): IncomingSource<Press, TSdk> => ({
  name: "push-presses",
  native: sdk,
  resource: "push-presses",
  attach: (sink) => {
    const remove = sdk.addPressListener((press) => {
      sink.push({
        input: { campaignId: press.campaignId, params: press.params },
      });
    });

    return {
      initial: async () => {
        const press = await sdk.getLaunchPress();

        if (press === null) {
          return null;
        }

        return {
          input: { campaignId: press.campaignId, params: press.params },
        };
      },
      dispose: remove,
    };
  },
});
```

Give it a key in the Junction's `sources` and route it with `from.<key>.event(...)`, or with `from.<key>.url(...)` when its input carries `url: string`.

## Core Patterns

### Implement the contract

Use this when filling in each member of `IncomingSource`, as the setup does.

| Member                   | Contract                                                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `name`                   | Names the adapter in diagnostics                                                                                               |
| `native`                 | The SDK, returned typed by `junction.source(key).native`; a generic `TSdk extends PushSdk` keeps the app's full SDK type there |
| `resource`               | Names the exclusive native feed it listens to, or `null`                                                                       |
| `attach(sink)`           | Called once, synchronously, by `start()`. Installs the listener before it returns                                              |
| `sink.push(observation)` | Answers the `Admission`. An observation is `{ input, deferred?, age?, expires?, interaction? }`                                |
| `sink.fail(error)`       | Reports a provider error on the source's status and keeps the source attached                                                  |
| `initial()`              | The launch read: an observation, `null` for none, or a throw for a failed read                                                 |
| `dispose()`              | Removes every listener `attach` installed                                                                                      |

- Two sources of one Junction claiming the same `resource` throw `INVALID_CONFIGURATION`, so one feed never becomes two intents.
- Installing the listener before `attach` returns means an SDK that hands its first result only to listeners that exist early gets one.
- Junction calls `initial()` once, after the listener exists, and bounds it with `timeout.initial`; a late answer is still admitted as the launch. Leave it out when the provider delivers its launch through the listener.
- A breach is contained: an `attach` that throws fails that source alone, and a push that is not an observation is refused as `invalid-input` rather than thrown back into the provider's callback.

### Follow the six rules

Use this when deciding what the source may do with the SDK and what it pushes.

1. **The factory is cold.** Creating the source reads nothing, subscribes to nothing and calls nothing.
2. **Take the SDK the app set up.** Never import the provider at runtime, and never initialize, configure or close it. Type it structurally, naming only what the source calls.
3. **Push only what the provider positively reports as actionable.** Report an error through `fail`. Ignore a no-match, an unknown result and a progress callback. Never infer success from the absence of an error.
4. **Claim an occurrence only with evidence.** `interaction: { key, scope }` is for an identifier the provider documents as one occurrence, so a replay is a `duplicate`. A link, a campaign, a timestamp or a counter is not one.
5. **Keep the input plain.** Push a bounded snapshot of plain JSON under the provider's own names, at most 64 KiB, never an SDK object. A URL route needs `url: string`.
6. **Never change the provider.** No consent, identity, cache clearing or `openURL`.

The interaction key's scope and limits:

| `scope`          | The key is kept                                                 |
| ---------------- | --------------------------------------------------------------- |
| `"installation"` | Across restarts, for persistent intents, whose ledger is stored |
| `"runtime"`      | For this JavaScript runtime                                     |

A key has 1 to 160 characters, or the push is refused as `invalid-input`.

### Report deferral only when the provider claims it

Use this when the provider says whether a link came through an install.

```ts
import type { IncomingSource } from "@priemskiyyy/junction";

type InstallSdk = {
  onLink: (
    listener: (link: { url: string; isDeferred?: boolean }) => void,
  ) => () => void;
};

export const installLinks = (
  sdk: InstallSdk,
): IncomingSource<{ url: string }, InstallSdk> => ({
  name: "install-links",
  native: sdk,
  resource: "install-links",
  attach: (sink) => ({
    dispose: sdk.onLink(({ url, isDeferred }) => {
      sink.push({ input: { url }, deferred: isDeferred });
    }),
  }),
});
```

- `deferred: true` says the provider reports this link as deferred: installed through it and delivered on first launch. `false` says it reports the link as direct.
- Leave `deferred` out, or `undefined`, when the provider says nothing.
- It reaches the execution's `provenance`, never routing.

### Say how old an entry point is when the source knows

Use this when the launch read can wait for something, or the provider says when the press or the tap happened.

```ts
import type { IncomingSource } from "@priemskiyyy/junction";

type WidgetTap = { url: string; tappedAt: number };

type WidgetSdk = {
  onTap: (listener: (tap: WidgetTap) => void) => () => void;
  getLaunchUrl: () => Promise<string | null>;
};

export const widgetTaps = (
  sdk: WidgetSdk,
): IncomingSource<{ url: string }, WidgetSdk> => ({
  name: "widget-taps",
  native: sdk,
  resource: "widget-taps",
  attach: (sink) => {
    const remove = sdk.onTap(({ url, tappedAt }) => {
      sink.push({ input: { url }, age: Date.now() - tappedAt });
    });

    return {
      initial: async () => {
        const url = await sdk.getLaunchUrl();

        if (url === null) {
          return null;
        }

        return { input: { url }, age: 0 };
      },
      dispose: remove,
    };
  },
});
```

- `age` is the milliseconds since it came, counted back from the push or from the answer of the launch read. The intent's `expires.in` counts from then, and an age past it is `rejected` as `expired`.
- Leave it out when the source does not know. A push then counts from the push, and a launch read from the moment it began.
- Answer `age: 0` from a launch read that waits, as one does on Android until there is an activity. Without it, a link that comes more than `expires.in` after the read began is refused as `expired`.
- `expires: { in }` is the milliseconds until the provider says it stops being valid. The intent expires then, or at its own deadline when that comes first.
- Take both moments from one clock. A negative age counts as `0`, and one that is not a finite number as no claim.

### Hold the source to the conformance suite

Use this when the source is written, to prove it against Junction's contract.

```ts
import { testIncomingSource } from "@priemskiyyy/junction/testing";
import { pushPresses, type Press } from "src/pushPresses";

const createFakePushSdk = () => {
  const listeners = new Set<(press: Press) => void>();
  let launch: Press | null = null;

  return {
    sdk: {
      addPressListener: (listener: (press: Press) => void) => {
        listeners.add(listener);

        return () => {
          listeners.delete(listener);
        };
      },
      getLaunchPress: async () => launch,
    },
    press: (press: Press) => listeners.forEach((listener) => listener(press)),
    launchWith: (press: Press) => {
      launch = press;
    },
    listeners: () => listeners.size,
  };
};

testIncomingSource({
  name: "push presses",
  createFixture: () => {
    const fake = createFakePushSdk();

    return {
      source: pushPresses(fake.sdk),
      native: fake.sdk,
      open: () => fake.press({ campaignId: "c-1", params: {} }),
      launch: () => fake.launchWith({ campaignId: "c-1", params: {} }),
      listeners: fake.listeners,
    };
  },
});
```

`testIncomingSource` registers vitest tests that run the source through a real Junction. They check that the factory is cold and that `attach` installs listeners, then the launch read, pushes, misses, and the listeners `dispose` removes. The fixture's controls:

| Control           | What it does on the fake                                                                                              |
| ----------------- | --------------------------------------------------------------------------------------------------------------------- |
| `open`            | Delivers one actionable entry point while attached                                                                    |
| `launch`          | Reports a launch before the source attaches; left out when there is no launch read                                    |
| `miss`            | Delivers an error, a no-match or a progress callback the source must not push                                         |
| `listeners`       | Counts the listeners installed on the fake                                                                            |
| `detaches: false` | For a provider with no way to remove a listener; the suite then checks only that a callback after dispose is harmless |

The fake must model what the suite exercises: a fake without a behavior makes its test vacuous.

## Common Mistakes

### CRITICAL: Initializing the SDK inside the source

Wrong:

```ts
import type { IncomingSource } from "@priemskiyyy/junction";

type Sdk = {
  init: (key: string) => void;
  onLink: (listener: (url: string) => void) => () => void;
};

export const links = (sdk: Sdk): IncomingSource<{ url: string }, Sdk> => ({
  name: "links",
  native: sdk,
  resource: "links",
  attach: (sink) => {
    sdk.init("api-key");

    return { dispose: sdk.onLink((url) => sink.push({ input: { url } })) };
  },
});
```

Correct:

```ts
import type { IncomingSource } from "@priemskiyyy/junction";

type Sdk = { onLink: (listener: (url: string) => void) => () => void };

export const links = (sdk: Sdk): IncomingSource<{ url: string }, Sdk> => ({
  name: "links",
  native: sdk,
  resource: "links",
  attach: (sink) => ({
    dispose: sdk.onLink((url) => sink.push({ input: { url } })),
  }),
});
```

The app owns the SDK's configuration, consent and keys, so a source that initializes it double-initializes it beside the app's own setup, or hides that setup inside a library. Attach to the SDK, and tell the app in your documentation to start the Junction before the SDK's init when the SDK hands early results only to existing listeners. Source: docs/writing-a-source.md#the-rules.

### HIGH: Pushing what the provider did not report as actionable

Wrong:

```ts
import type { IncomingSource } from "@priemskiyyy/junction";

type LinkResult = { status: "found" | "not-found" | "error"; url: string };

type Sdk = { onResult: (listener: (result: LinkResult) => void) => () => void };

export const links = (sdk: Sdk): IncomingSource<{ url: string }, Sdk> => ({
  name: "links",
  native: sdk,
  resource: "links",
  attach: (sink) => ({
    dispose: sdk.onResult(({ url }) => {
      sink.push({ input: { url } });
    }),
  }),
});
```

Correct:

```ts
import type { IncomingSource } from "@priemskiyyy/junction";

type LinkResult = { status: "found" | "not-found" | "error"; url: string };

type Sdk = { onResult: (listener: (result: LinkResult) => void) => () => void };

export const links = (sdk: Sdk): IncomingSource<{ url: string }, Sdk> => ({
  name: "links",
  native: sdk,
  resource: "links",
  attach: (sink) => ({
    dispose: sdk.onResult((result) => {
      if (result.status === "error") {
        sink.fail(result);

        return;
      }

      if (result.status === "found") {
        sink.push({ input: { url: result.url } });
      }
    }),
  }),
});
```

Pushing on an error callback, a "no match" result or every callback of a deep link listener invents entry points: Junction routes them and the user lands somewhere nobody linked. Push only on the provider's positive result, and call `sink.fail(error)` on its error. Every other status, `not-found` here and any status a later SDK adds, falls through on purpose: a source ignores a no-match and an unknown result rather than guess. Source: docs/writing-a-source.md#the-rules.

### HIGH: Inventing an interaction key

Wrong:

```ts
import type { IncomingSource } from "@priemskiyyy/junction";

type Sdk = { onLink: (listener: (url: string) => void) => () => void };

export const links = (sdk: Sdk): IncomingSource<{ url: string }, Sdk> => ({
  name: "links",
  native: sdk,
  resource: "links",
  attach: (sink) => ({
    dispose: sdk.onLink((url) =>
      sink.push({
        input: { url },
        interaction: { key: url, scope: "installation" },
      }),
    ),
  }),
});
```

Correct:

```ts
import type { IncomingSource } from "@priemskiyyy/junction";

type Sdk = { onLink: (listener: (url: string) => void) => () => void };

export const links = (sdk: Sdk): IncomingSource<{ url: string }, Sdk> => ({
  name: "links",
  native: sdk,
  resource: "links",
  attach: (sink) => ({
    dispose: sdk.onLink((url) => sink.push({ input: { url } })),
  }),
});
```

The URL as a key turns a second tap on the same link into a `duplicate` that opens nothing, and a notification id does the same for a second press. Pass `interaction` only with an identifier the provider documents as one occurrence. Source: src/types/SourceObservation.ts.

### HIGH: Pushing the SDK's object

Wrong:

```ts
import type { IncomingSource } from "@priemskiyyy/junction";

type LinkEvent = { url: string; open: () => void };

type Sdk = { onLink: (listener: (event: LinkEvent) => void) => () => void };

export const links = (
  sdk: Sdk,
): IncomingSource<{ url: string; raw: LinkEvent }, Sdk> => ({
  name: "links",
  native: sdk,
  resource: "links",
  attach: (sink) => ({
    dispose: sdk.onLink((event) =>
      sink.push({ input: { url: event.url, raw: event } }),
    ),
  }),
});
```

Correct:

```ts
import type { IncomingSource } from "@priemskiyyy/junction";

type LinkEvent = { url: string; open: () => void };

type Sdk = { onLink: (listener: (event: LinkEvent) => void) => () => void };

export const links = (sdk: Sdk): IncomingSource<{ url: string }, Sdk> => ({
  name: "links",
  native: sdk,
  resource: "links",
  attach: (sink) => ({
    dispose: sdk.onLink((event) => sink.push({ input: { url: event.url } })),
  }),
});
```

An input holding a class instance, a function or a cycle is refused as `invalid-input`, and so is an oversized one. Copy the fields routes need into plain JSON. Source: src/utils/internal/routes/RouteTable.ts.

### MEDIUM: Installing the listener after `attach` returns

A listener installed in a promise or a timeout misses what the SDK delivers synchronously after `start()`. It also fails `testIncomingSource`'s check that `start()` installs the listener synchronously. Install it before `attach` returns. Source: src/types/IncomingSource.ts.

### MEDIUM: Claiming a resource another source owns

Two sources over the same native feed, such as your own Linking source beside `linking()`, throw `INVALID_CONFIGURATION` when they share a `resource`. With different resources nothing detects the shared feed: URL routes for one origin on both still throw, but an event route on the second source turns each URL into a second intent. Use one source per native feed. Source: src/utils/internal/options/resolveOptions.ts.

## Completion

- `testIncomingSource` passes with a fake that implements every control the fixture names. If a test fails, fix the rule it names; if it passes trivially, give the fake the behavior that test drives.
- Creating the source calls nothing on the SDK, `start()` installs exactly one listener and `dispose()` removes it, as the fixture's `listeners` count shows. If not, move SDK calls into `attach` and return a `dispose` that removes what it installed.
- `junction.inspect(key, input)` with an input the provider delivers answers `matched` for its route. If it answers `ignored` or `rejected`, align the input's field names with the routes.
