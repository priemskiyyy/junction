---
description: "A source is a plain object over an SDK your app already set up. The contract, the rules every shipped source follows, and the conformance suite that holds a source of your own to them."
---

# Writing a source

A provider Junction does not ship is a source of your own: a plain object over the SDK your app already set up. It translates what the SDK reports onto Junction's contract, and nothing more.

```ts
import type { IncomingSource } from "@priemskiyyy/junction";

type Press = { campaignId: string; params: Record<string, string> };

type PushSdk = {
  addPressListener: (listener: (press: Press) => void) => () => void;
  getLaunchPress: () => Promise<Press | null>;
};

export const pushPresses = (sdk: PushSdk): IncomingSource<Press, PushSdk> => ({
  name: "push-presses",
  native: sdk,
  resource: "push-presses",
  attach: (sink) => {
    const remove = sdk.addPressListener((press) => {
      sink.push({ input: press });
    });

    return {
      initial: async () => {
        const press = await sdk.getLaunchPress();

        if (press === null) {
          return null;
        }

        return { input: press };
      },
      dispose: remove,
    };
  },
});
```

## The contract

- `name` names the adapter in diagnostics. `native` is the SDK, typed as your own, which `junction.source(key).native` returns. `resource` is the exclusive native feed it listens to, or `null`: two sources of one Junction may not claim the same one.
- `attach(sink)` is called once by `start()`, synchronously. It installs the listener before it returns, so an SDK that needs its listener early gets it, and it may push or fail from inside `attach`: what it pushes is admitted, and what it reports shows on the status, once it returns.
- `sink.push(observation)` answers with the admission. An observation is `{ input, deferred?, age?, expires?, interaction? }`: the input under the provider's own names, the provider's claim about deferral, how old it is and how long it stays valid when the source knows, and an occurrence key when the provider documents one.
- `sink.fail(error)` reports an error, such as the provider's, on the source's status and keeps it attached.
- `initial()` is the launch read: the entry point that launched the app, as an observation, `null` for none, a throw for a failed read. Junction calls it once, after the listener exists, counts the deadline from the moment the read starts unless the observation claims an `age`, and times it out with `timeout.initial`; a late answer is still admitted, as the launch.
- `dispose()` removes every listener `attach` installed. It never shuts the SDK down, and Junction ignores whatever arrives after it anyway.

A breach of the contract is contained:

- An `attach` that throws or answers something other than an attachment fails that source alone.
- A launch read that answers something other than an observation fails the read.
- A push that is not an observation, or whose fields throw when read, is refused as `invalid-input`.
- A `deferred` that is not a boolean, or an `age` or an `expires.in` that is not a finite number, is kept as no claim.

## When it came

An intent's deadline counts from the moment its entry point came. Junction takes the push for that moment, and the start of a launch read, so a slow read never earns a fresher deadline. A source that knows better says so with `age`, the milliseconds since it came, counted back from the push or from the answer of the launch read:

<!-- snippet: fragment -->

```ts
sink.push({ input: press, age: Date.now() - press.pressedAt });
```

- A launch read that waits for something, such as Android's activity or a provider that mounts later, answers `age: 0`: the link came with the answer. Without it, a link that comes more than its `expires.in` after the read began is refused as `expired`.
- An age past the intent's `expires.in` is `rejected` as `expired`, and a negative one counts as `0`, so a claim never gives a link more than its whole lifetime.
- It is a duration, so it needs no clock of Junction's. Take both moments from the same clock: a provider's server time and the phone's `Date.now()` can be minutes apart.
- When the provider says how long it stays valid, pass `expires: { in }`, the milliseconds that are left. The intent expires then, or at its own deadline when that comes first.
- It says nothing about the occurrence: a replay with the same interaction key is a duplicate at any age.

## The rules

1. **The factory is cold.** Creating the source reads nothing, subscribes to nothing and calls nothing.
2. **Take the SDK the app set up.** Never import the provider at runtime, and never initialize, configure or close it. Type it structurally, naming only what the source calls.
3. **Push only what the provider positively reports as actionable.** Report an error through `fail`; ignore a no-match, an unknown result and a progress callback. Never infer success from the absence of an error.
4. **Claim an occurrence only with evidence.** `interaction.key` is for an identifier the provider documents as one occurrence, so a replay of it is a duplicate. A link, a campaign, a timestamp or a counter is not one, and a notification can be pressed again. `scope: "installation"` keeps a key across restarts for a persistent intent, whose ledger is stored, and `"runtime"` only for this JavaScript runtime.
5. **Keep the input plain.** A bounded snapshot of plain data, never an SDK object: the route reads it, and a URL route needs `url: string`.
6. **Never change the provider.** No consent, identity, cache clearing or `openURL`.

## Test it

`testIncomingSource` from `@priemskiyyy/junction/testing` holds a source to the contract through a real Junction: coldness, attachment, the launch read, pushes, misses, and the listeners dispose removes.

<!-- snippet: fragment -->

```ts
import { testIncomingSource } from "@priemskiyyy/junction/testing";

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

The fake must model what the suite exercises: a fake that does not implement a behavior makes its test vacuous. `createMockSource` from `@priemskiyyy/junction/mock` is a correct source for testing your app, and one that misbehaves on purpose for testing Junction's containment.
