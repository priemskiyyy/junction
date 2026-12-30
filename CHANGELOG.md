# Changelog

## @priemskiyyy/junction-react-native 0.1.4 - 2026-12-30

- It takes React Native 0.89 too.

## @priemskiyyy/junction-react-native 0.1.3 - 2026-12-30

- It takes React Native 0.88 and the `expo-linking` of Expo SDK 58 too.

## @priemskiyyy/junction-expo-notifications 0.1.3 - 2026-12-30

- It takes the `expo-notifications` of Expo SDK 58 too.

## @priemskiyyy/junction 0.1.3 - 2026-12-30

- `@priemskiyyy/junction/chime` is a source over [Chime](https://github.com/priemskiyyy/chime): `sources: { presses: notifications({ chime }) }`. It takes presses and foreground actions from `chime.interactions`, typed by the schema of the Chime, and Junction's inbox is the only queue where they wait. An app with a Chime uses it instead of `@priemskiyyy/junction-expo-notifications`, which stays for an app without one. To change over, remove your own `chime.interactions.consume()` and handle the intents with `junction.subscribe()` or `useIntent()`. When no route takes a press, the status of the source has an error whose `cause` names the notification and its button. A press that a Junction had not finished taking when it was disposed stays in the Chime as `uncertain`.
- The `match` of an event route narrows what its `payload` gets: `match: (press) => press.type === "message"`. A `match` that takes only a part of what its source sends, such as `(link: CampaignLink) => boolean` for a source of `CampaignLink | PlainLink`, no longer compiles. It used to, and then it ran for every input.
- A source can say how long its observation stays valid with the optional `expires: { in }`, in milliseconds. The intent expires then, or at its own deadline when that comes first.
- The message of `SOURCE_ERROR` is "The source reported an error.", because it is not always the provider's.

## @priemskiyyy/junction 0.1.2 - 2026-12-29

- `@priemskiyyy/junction/testing` accepts Vitest 5 beside Vitest 4.
- A Junction that a listener disposes while its storage restores stays disposed. It used to come back to life: it accepted intents, ran handlers and could lease one intent again without end.
- `dispatch()` and a source's push are refused as `disposed` while `dispose()` runs. They used to be accepted and lost.
- `commit()` runs no effect when a listener of `effect committed` switches the account or disposes the Junction, and throws `STALE_EXECUTION` as soon as `identity changed` is told. The effect used to run for the account that had left.
- An intent dispatched by a listener of your identity store that is older than `junction.start()` binds to the account that came. It bound to the account that left, because Junction had not heard of the change yet, and `commit()` in such a listener still ran its effect.
- `retry()`, `cancel()`, `storage.flush()` and `storage.reset()` wait for the storage from inside a listener of `start()` too. They used to answer `not-started` or `hydrating` there.
- An identity store that changes its object in place is noticed. The attempt of the account that left used to go on.
- An identity `status` that is none of the three reads as `restoring`. Account-bound intents used to run without an account, or stopped every intent behind them.
- The launch read of an attachment is called with its object, as its `dispose` is, so a class works.
- A path segment that decodes to a control character from U+0080 to U+009F refuses its URL, as every other control character does. `%C2%85` used to pass.
- An encoded colon in a URL pattern is text. `/people/%3Ame` was taken for a parameter and matched every segment; it matches `:me` alone, as its type always said. A pattern that encodes a part of a parameter's name, such as `/:i%64`, is misconfiguration.
- A source can say how old its observation is with the optional `age`, in milliseconds, and the intent's deadline and `timestamp` count from then. Without it nothing changes: a push counts from the push, and a launch read from its start.
- `testInboxStorage` waits for a storage whose writes take time.

## @priemskiyyy/junction-react-native 0.1.2 - 2026-12-29

- A launch link counts from the answer of `getInitialURL()`. On Android a read that a background task began waits for an activity, and a link tapped more than `expires.in` later was refused as `expired`.

## @priemskiyyy/junction-detour 0.1.2 - 2026-12-29

- A launch link counts from the moment the provider hands it on, as a live one does. A `DetourProvider` that mounted late made it expire.
- A link with a `linkType` or `fromDeepLink` of its own keeps it, and its claim about deferral, over React Native's `URLSearchParams` too.

## @priemskiyyy/junction-expo-notifications 0.1.2 - 2026-12-29

- The `category` of a press without one is `null` on Android too, where it was missing.

## @priemskiyyy/junction-react 0.1.2 - 2026-12-29

- A Suspense fallback shown in place of a component no longer ends its `useIntent` consumer. A handler that opened something that suspends used to interrupt its own attempt, and the next intent waited as `no-consumer`.

## @priemskiyyy/junction-adjust 0.1.2 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/junction-appsflyer-v6 0.1.2 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/junction-appsflyer 0.1.2 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/junction-branch 0.1.2 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/junction-expo-quick-actions 0.1.2 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/junction-silo 0.1.2 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/junction 0.1.1 - 2026-12-14

- Ships the `declare-intents`, `junction-runtime`, `consume-intents`, `bind-accounts`, `persist-intents`, `write-source`, `test-intents`, `debug-intents` and `migrate-to-junction` agent skills. `npx @tanstack/intent@latest install` adds guidance to load them to an agent config file.
- The `BootstrapReport` documentation no longer says that `start()` never waits for a deferred link. It waits for one only when a source resolves it in its launch read, and never past `timeout.initial`.

## @priemskiyyy/junction 0.1.0 - 2026-10-30

- First release. `Junction` captures what its sources observe, validates each observation into a typed intent, holds it in a bounded inbox and delivers it to the one consumer that owns it, once that consumer is ready and the right account is signed in.
- Intents are declared once with `intent(schema, options)`, over any Standard Schema that validates synchronously and produces a JSON object. `account`, `expires`, `attempts`, `version` and `persist` shape what each intent may do.
- Routes are keyed, typed and exclusive: a URL route over a strict grammar that refuses credentials, dot segments, encoded separators and spoofed hosts, or an event route over any input. Two routes matching one input are an ambiguity, never a first match.
- Consumers own intents through `match`, run them only when `ready`, and fall back only when no primary matches. Two owners are an ambiguity the inbox reports, never a race settled by mount order.
- One attempt runs at a time, on a lease. Its execution commits a final effect once, rejects or asks to retry, and an invalidated attempt settles nothing.
- Only occurrence evidence deduplicates: an interaction key a source claims, kept in a bounded ledger. Equal URLs and payloads are separate intents.
- Persistence through an `InboxStorage`: complete snapshots written by one writer, a lease stored before a persistent handler runs, a restart that brings a running intent back interrupted, and a storage that blocks rather than starts empty when it cannot be trusted.
- A time bound on every storage call, `timeout.storage`: a read past it blocks the storage, and a write past it counts as failed while it stays the one write in flight.
- Passive diagnostics that carry no payload, each event's context typed by its type, `createMockSource` and `createMockStorage` under `./mock`, and the `testIncomingSource` and `testInboxStorage` conformance suites under `./testing`.
- Only misconfiguration throws, as a `JunctionError` with a `code`. Every operation answers with a result.

## @priemskiyyy/junction-react 0.1.1 - 2026-12-14

- Ships the `react-intents` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/junction-react 0.1.0 - 2026-10-30

- First release. `JunctionProvider`, `useIntent`, `useInbox`, `useSourceStatus` and `useJunction`, typed from one `Register` augmentation.
- `useIntent` keeps its registration across renders and reads the latest handler, `match` and `ready` through `useEffectEvent`, so options change without re-registering.
- The provider owns no lifetime: it never starts or disposes the Junction. The observing hooks read an empty inbox and idle sources on the server.
- Requires `@priemskiyyy/junction` 0.1 and React 19.2.

## @priemskiyyy/junction-react-native 0.1.1 - 2026-12-14

- Ships the `linking-source` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/junction-react-native 0.1.0 - 2026-10-30

- First release. `linking({ sdk })` over React Native's `Linking` or the `expo-linking` module: the launch URL as the launch read, and every link opened while the app runs.

## @priemskiyyy/junction-branch 0.1.0 - 2026-12-14

- First release. `branch({ sdk })` over react-native-branch 7: every session a clicked Branch link opens, the launch and deferred ones included, and Branch's errors on the source's status.
- Ships the `branch-source` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/junction-appsflyer 0.1.0 - 2026-12-14

- First release. `appsFlyer({ sdk })` over react-native-appsflyer 7: every deep link Unified Deep Linking finds, with AppsFlyer's own claim about deferral.
- Ships the `appsflyer-source` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/junction-appsflyer-v6 0.1.0 - 2026-12-14

- First release. `appsFlyer({ sdk })` over react-native-appsflyer 6, with the same factory and types as the 7.x package.
- Ships the `appsflyer-v6-source` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/junction-expo-notifications 0.1.0 - 2026-12-14

- First release. `notifications({ sdk, interaction })` over expo-notifications 57: every press on a notification or one of its actions, the press that launched the app included, and an opt-in `per-notification-action` occurrence policy.
- Ships the `expo-notifications-source` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/junction-expo-quick-actions 0.1.0 - 2026-12-14

- First release. `quickActions({ sdk })` over expo-quick-actions 6: the home screen action that launched the app and every later one.
- Ships the `expo-quick-actions-source` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/junction-adjust 0.1.0 - 2026-12-14

- First release. `adjust({ sdk })` over react-native-adjust 5's `AdjustConfig`: the deferred deep link a new install came through, claimed as deferred.
- Ships the `adjust-source` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/junction-detour 0.1.0 - 2026-12-14

- First release. `detour({ sdk })` over `@swmansion/react-native-detour` 2: every link Detour resolves, with its claim about deferral and without the parameters it appends.
- Ships the `detour-source` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/junction-silo 0.1.0 - 2026-12-14

- First release. `silo({ value })`, an `InboxStorage` over one Silo value handle, which fails a read of a store that did not hydrate rather than answer an empty inbox.
