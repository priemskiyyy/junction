---
name: write-source
description: "Use when connecting an entry point Junction (@priemskiyyy/junction) does not ship a source for, such as a push, attribution, widget or shortcut SDK: the IncomingSource contract (name, native, resource, attach(sink) returning initial and dispose), sink.push with an observation's input, deferred and interaction key, sink.fail, the launch read, the six rules every shipped source follows (cold factory, the app's own SDK, push only positive results, occurrence keys only with evidence, plain input, never change the provider), and testIncomingSource with a fake SDK. Not for the sources the project ships (each has its own skill) or for testing app code with createMockSource (test-intents)."
metadata:
  purpose: "Teach how to translate one provider's callbacks onto Junction's source contract without initializing the SDK, inventing successes or claiming occurrences the provider never documented, and how to hold the result to the conformance suite."
  type: core
  library: "@priemskiyyy/junction"
  library_version: "0.1.0"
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

Give it a key in the Junction's `sources` and route it with `from.<key>.event(...)`, or `from.<key>.url(...)` when its input carries `url: string`.

## Core Patterns

### Implement the contract

- `name` names the adapter in diagnostics. `native` is the SDK, returned typed by `junction.source(key).native`; a generic `TSdk extends PushSdk` keeps the app's full SDK type there.
- `resource` names the exclusive native feed it listens to, or `null`. Two sources of one Junction claiming the same resource throw `INVALID_CONFIGURATION`, so one feed never becomes two intents.
- `attach(sink)` is called once, synchronously, by `start()`. It installs the listener before it returns, so an SDK that hands its first result only to listeners that exist early gets one.
- `sink.push(observation)` answers the `Admission`. An observation is `{ input, deferred?, interaction? }`.
- `sink.fail(error)` reports a provider error on the source's status and keeps it attached.
- `initial()` is the launch read: an observation, `null` for none, a throw for a failed read. Junction calls it once after the listener exists and bounds it with `timeout.initial`; a late answer is still admitted as the launch. Leave it out when the provider delivers its launch through the listener.
- `dispose()` removes every listener `attach` installed.

A breach is contained: an `attach` that throws fails that source alone, and a push that is not an observation is refused as `invalid-input` rather than thrown back into the provider's callback.

### Follow the six rules

1. **The factory is cold.** Creating the source reads nothing, subscribes to nothing and calls nothing.
2. **Take the SDK the app set up.** Never import the provider at runtime, and never initialize, configure or close it. Type it structurally, naming only what the source calls.
3. **Push only what the provider positively reports as actionable.** Report an error through `fail`; ignore a no-match, an unknown result and a progress callback. Never infer success from the absence of an error.
4. **Claim an occurrence only with evidence.** `interaction: { key, scope }` is for an identifier the provider documents as one occurrence, so a replay is a `duplicate`. A link, a campaign, a timestamp or a counter is not one. `scope: "installation"` keeps the key across restarts (for persistent intents, whose ledger is stored); `"runtime"` keeps it for this JavaScript runtime. A key has 1 to 160 characters, or the push is refused as `invalid-input`.
5. **Keep the input plain.** A bounded snapshot of plain JSON under the provider's own names (at most 64 KiB), never an SDK object. A URL route needs `url: string`.
6. **Never change the provider.** No consent, identity, cache clearing or `openURL`.

### Report deferral only when the provider claims it

`deferred: true` says the provider reports this link as deferred (installed through it, delivered on first launch); `false` says it reports it as direct. Leave it out when the provider says nothing. It reaches the execution's `provenance`, never routing.

### Hold the source to the conformance suite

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

`testIncomingSource` registers vitest tests that run the source through a real Junction: the factory is cold, `attach` installs listeners, the launch read, pushes, misses, and the listeners `dispose` removes. In the fixture:

- `open` makes the fake deliver one actionable entry point while attached.
- `launch`, left out when there is no launch read, makes the fake report a launch before the source attaches.
- `miss` makes the fake deliver an error, a no-match or a progress callback the source must not push.
- `listeners` counts the listeners installed on the fake.
- `detaches: false` is for a provider with no way to remove a listener; the suite then checks only that a callback after dispose is harmless.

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

The app owns the SDK's configuration, consent and keys. A source that initializes it double-initializes it beside the app's own setup, or hides that setup inside a library. Attach to the SDK; tell the app in your documentation to start the Junction before the SDK's init when the SDK hands early results only to existing listeners. Source: docs/writing-a-source.md#the-rules.

### HIGH: Pushing what the provider did not report as actionable

Pushing on an error callback, a "no match" result or every callback of a deep link listener invents entry points: Junction routes them and the user lands somewhere nobody linked. Push only on the provider's positive result, and `sink.fail(error)` on its error. Source: docs/writing-a-source.md#the-rules.

### HIGH: Inventing an interaction key

`interaction: { key: url, scope: "installation" }` turns a second tap on the same link into a `duplicate` that opens nothing, and a notification id does the same for a second press. Pass `interaction` only with an identifier the provider documents as one occurrence. Source: src/types/SourceObservation.ts.

### HIGH: Pushing the SDK's object

`sink.push({ input: { url, raw: event } })` with a class instance, a function or a cycle refuses the input as `invalid-input`; an oversized one does too. Copy the fields routes need into plain JSON. Source: src/utils/internal/routes/RouteTable.ts.

### MEDIUM: Installing the listener after `attach` returns

A listener installed in a promise or a timeout misses what the SDK delivers synchronously after `start()`, and fails `testIncomingSource`'s check that `start()` installs the listener synchronously. Install it before `attach` returns. Source: src/types/IncomingSource.ts.

### MEDIUM: Claiming a resource another source owns

Two sources over the same native feed (your own Linking source beside `linking()`) throw `INVALID_CONFIGURATION` when they share a `resource`. With different resources nothing detects the shared feed: URL routes for one origin on both still throw, but an event route on the second source turns each URL into a second intent. Use one source per native feed. Source: src/utils/internal/options/resolveOptions.ts.

## Completion

- `testIncomingSource` passes with a fake that implements every control the fixture names.
- Creating the source calls nothing on the SDK; `start()` installs exactly one listener and `dispose()` removes it.
- `junction.inspect(key, input)` with an input the provider delivers answers `matched` for its route.
