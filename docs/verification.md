---
description: "How each claim of Junction is checked: unit and invariant tests, interleaving sweeps, type contracts against the real SDKs, conformance suites, mutation runs, the Intent Lab's flow tests, and what was never run."
---

# Verification matrix

Every claim these pages make is checked by something that runs. `pnpm check` runs the build, the typecheck with TypeScript 6 and 7, the lint rules and their probes, the formatting and every test; `pnpm check:release` adds the documentation, the packages as published and a mutation run.

| What                               | How it is checked                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The URL grammar                    | Unit tests of every refusal and every normalization, patterns and URLs alike.                                                                                                                                                                                                                                                                                              |
| Canonical payloads                 | Unit tests of the bounds, `-0`, class instances, sorted text and freezing.                                                                                                                                                                                                                                                                                                 |
| Routing and admission              | Tests of exclusive routes, origin ownership, the ledger's duplicates and conflicts, the limits and `inspect()`.                                                                                                                                                                                                                                                            |
| Ownership, readiness and execution | Tests of the selection table, invalidation by every cause, the commit latch, stale executions and the blocked slot.                                                                                                                                                                                                                                                        |
| Reentrancy                         | Tests of listeners that cancel, dispose, dispatch or sign out inside a scheduler turn, and handlers that do.                                                                                                                                                                                                                                                               |
| Delivery invariants                | An interleaving sweep, with fast-check, of random orders of observations, consumers, readiness, identity, outcomes and recovery, memory and persistent.                                                                                                                                                                                                                    |
| Every short order                  | All orders of three free steps after each of nine beginnings, all orders of six of the eight things that every link needs, and one more thing inside of each callback, over a storage that keeps, loses or does both, and over restarts. After each step the promises of these pages are asked, and in the end nothing may be left waiting. Every push plays shorter ones. |
| Long stories                       | Tear plays stories of 60 steps with the same promises each night.                                                                                                                                                                                                                                                                                                          |
| Persistence                        | The crash matrix as tests, one per crash point, restarts over the same storage, and a sweep of writes that commit, fail or both.                                                                                                                                                                                                                                           |
| Types                              | Contracts that compile the public API's positive and negative cases, and the packages as published, compiled by a consumer with TypeScript 5.8, 6 and 7 under Bundler and NodeNext resolution.                                                                                                                                                                             |
| Sources                            | Each against an in-process fake modelled on its SDK's source at the pinned version, the conformance suite, and contracts against the SDK's own declarations.                                                                                                                                                                                                               |
| Storages                           | The storage conformance suite, over the mock storage, a slow one and the Silo bridge with a fake of Silo's value handle.                                                                                                                                                                                                                                                   |
| The conformance suites             | A broken source or storage for each of their tests, which has to fail it.                                                                                                                                                                                                                                                                                                  |
| The tests themselves               | A mutation run: each guard that no crash would reveal is broken on purpose, and a test must go red; a mutant that hangs the suite counts as caught.                                                                                                                                                                                                                        |
| The React binding                  | Hook tests with Strict Mode, Suspense, Activity, server rendering and hydration.                                                                                                                                                                                                                                                                                           |
| The whole                          | The Intent Lab's flow tests drive every entry point through its buttons, and Playwright runs the page in a browser.                                                                                                                                                                                                                                                        |

## What was never run

No test runs on a device, a simulator or a provider's servers. Whether a Universal Link verifies, a deferred link matches or a notification is delivered is decided by the operating system and the provider; the fakes model what their SDKs hand the app once they do. The Expo lab is typechecked and bundled for web, iOS and Android, and was run by hand in Expo Go on a simulator.

On 2026-12-28 it also ran by hand, as Release builds, on an iPhone 12 Pro (iOS 18.3) and a Samsung Galaxy A14 (Android 15), with links sent by `devicectl` and `adb`. On both, a link that started the closed app waited in the inbox until somebody signed in and then opened its document, links to the running app opened theirs, and a link that no route takes was ignored. On Android, the first link after the back button was lost and the one after it arrived, which is the limit that the Linking source names. Notifications, shortcuts and the invite were simulated there too.

On 2026-12-30 the Linking source ran on the same two phones with Expo SDK 58.1.5 and React Native 0.88.2, in a Release build of a private app. A link sent from outside was handled exactly once on both: with the app open, with another app in front, and as the start of the app after its process had been killed. `@priemskiyyy/junction-expo-notifications` is only checked against the types of SDK 58 and was not run with it.

That evening the Linking source also ran on both phones with React Native 0.89.1, on the beta of Expo SDK 59 (59.0.7) and as a Release build again, on Android with R8. One link arrived with the app open, and one as the start of the app after its process had ended, each of them once.

### A Chime and a Junction on two phones

On 2026-12-29 the [Chime source](/sources/chime) ran by hand on the same two phones, as Release builds. The app was the Expo example of Chime at `7f36327` with a Junction at `f34ff30` beside it: opening a conversation needed an account and persisted, sending a reply needed neither. The app showed the notifications itself. "Killed" is `am kill` on the Galaxy and `SIGKILL` on the iPhone. On both phones, unless it says otherwise:

- A press with the app in the background was handled once, for the account that was signed in.
- The button Open was handled once. On the Galaxy also with the process killed, where the press started the app.
- A reply while nobody was signed in ran at once and without an account, with its text and the id of its notification. On Android the notification was gone after the handler dismissed it.
- A press while nobody was signed in waited as `authentication` and was handled once after the sign-in, with the same id.
- A press with the process killed started the app and was handled once. Killed and opened again, the app had nothing waiting and handled nothing.
- A press that waited for a sign-in when the process was killed was handled once after the next start, with the same id and as attempt 1. Killed and opened once more, nothing came back.
- Two notifications pressed 3 to 10 seconds apart were handled once each, in the order of the presses: with the process killed on both phones, and with the app in the background on the iPhone. The iPhone had folded the two into a group, the Galaxy showed two entries.

Not tried: a push from a server, a press on the lock screen, presses closer together, and a press that no route takes. Closing the app in the app switcher did not end its process on the Galaxy, so this says nothing about an app that was closed there.

On the same day the app ran once more on both phones, as a Release build with Chime 0.2.0 and a Junction at `4c99fdb`, which is `b1363ac` on `main`. On both, each of these presses was handled once, as attempt 1 and with the right content:

- A press with the app in the background.
- A press after the app was ended: there was no process before it and a new one after it.
- A press while nobody was signed in. It waited as `authentication` and was handled after the sign-in.

Not tried on a phone: `junction.dispose()` while a write is on its way, and a write that fails. What becomes of a press then was tested with a real Chime over its mock adapter, by hand, and with the fake in the tests of the source.

## Ten minutes with a phone

What a person with an iPhone and an Android phone can check, in an app of your own with one route, one handler that shows the payload, and `junction.diagnostics.events` on the screen. Each line says what these pages promise.

1. Close the app, tap a Universal Link or an App Link. The handler runs once, and `provenance.initial` is `true`.
2. Leave the app open, go to the browser and tap the same link. It runs once more: two taps are two intents.
3. Sign out, tap a link for an account, sign in as that account. It runs after the sign-in, and not before.
4. The same, but sign in as somebody else. It waits as `account-mismatch`.
5. With `persist` and a storage: sign out, tap a link, close the app from the app switcher, open it, sign in. The link is still there and runs once.
6. Press a notification with the app closed, and another one with the app open. Each press runs once.
7. On Android, open the app, leave it with the back button, and tap a link. If nothing happens, that is the limit that the Linking source names.
8. Install the app through a deferred link of your provider. The intent says `deferred: true`.

Write down the phone, its system and the version of the SDK with each answer.
