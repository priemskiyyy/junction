# Junction skill spec

Typed application intents for React Native and TypeScript: entry points captured once by sources, routed and validated at the boundary, kept in one inbox, and handed to the consumer that owns them once it is ready.

## Domains

| Domain                  | Slug                 | Covers                                                                                                                         |
| ----------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Declaring intents       | `intent-definitions` | Intents with their Standard Schema and options, sources, URL and event routes, the URL grammar, admissions and inspect().      |
| Running a Junction      | `runtime`            | Construction, start at bootstrap, observable values, dispatch, recovery and dispose.                                           |
| Consuming intents       | `consumers`          | Ownership and readiness of consumers, refresh, executions, commit and settlement.                                              |
| Accounts                | `identity`           | The identity store, account-bound intents, binding and sign-out.                                                               |
| Surviving restarts      | `persistence`        | Persistent intents, the InboxStorage contract, durability, blocked storage and restoration.                                    |
| Entry point sources     | `sources`            | The shipped sources over Linking, Branch, AppsFlyer, Adjust, Detour, notifications and quick actions, and sources of your own. |
| Testing intent handling | `testing`            | Tests over mock sources and storage, time through now, and conformance suites.                                                 |
| Inspecting a Junction   | `tooling`            | Triage of an entry point that did nothing, waiting reasons, the diagnostics snapshot and events.                               |
| Adopting Junction       | `adoption`           | Moving hand-written link, provider and notification handling onto Junction and dividing URLs with the router.                  |
| React bindings          | `framework-bindings` | JunctionProvider, useIntent, useInbox and useSourceStatus in React and React Native.                                           |

## Skill Inventory

| Skill                       | Package                                    | Domain               | Purpose                                                                                                                                                                                                                                                                                                                               |
| --------------------------- | ------------------------------------------ | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `declare-intents`           | `@priemskiyyy/junction`                    | `intent-definitions` | Teach how to declare every intent once, with the schema that is its trust boundary, and how routes turn what a source observed into exactly one intent's payload, so links are validated, typed and never claimed by two routes.                                                                                                      |
| `junction-runtime`          | `@priemskiyyy/junction`                    | `runtime`            | Teach the lifecycle of one Junction: created once at module scope, started at bootstrap before anything can miss a launch link, observed through subscriptions, recovered through results rather than exceptions, and disposed only by its owner.                                                                                     |
| `consume-intents`           | `@priemskiyyy/junction`                    | `consumers`          | Teach how a consumer owns an intent and how its handler runs on a lease: ownership before readiness, getters that are re-evaluated only on refresh, the final effect guarded by commit so a stale await never navigates, and answers that settle the intent honestly.                                                                 |
| `bind-accounts`             | `@priemskiyyy/junction`                    | `identity`           | Teach account-bound intents: the app supplies a read-only identity store, the account in a link is a target and never authority, an intent runs only while its account is signed in, and every identity change invalidates the running attempt.                                                                                       |
| `persist-intents`           | `@priemskiyyy/junction`                    | `persistence`        | Teach which intents to persist and how a storage must behave, so a restart restores waiting intents, never replays an effect that may have happened, and never starts empty over a snapshot it could not read.                                                                                                                        |
| `write-source`              | `@priemskiyyy/junction`                    | `sources`            | Teach how to translate one provider's callbacks onto Junction's source contract without initializing the SDK, inventing successes or claiming occurrences the provider never documented, and how to hold the result to the conformance suite.                                                                                         |
| `test-intents`              | `@priemskiyyy/junction`                    | `testing`            | Teach how to test intent handling through a real Junction with mock sources and storage, asserting outcomes through the inbox and admissions rather than internals or sleeps, with time and restarts under the test's control.                                                                                                        |
| `debug-intents`             | `@priemskiyyy/junction`                    | `tooling`            | Teach a triage order for an entry point that did nothing: native delivery, source status, routing with inspect, the admission, the waiting reason, the outcome; and how to watch Junction through diagnostics without leaking payloads into logs.                                                                                     |
| `migrate-to-junction`       | `@priemskiyyy/junction`                    | `adoption`           | Teach a migration order that never leaves two owners for one entry point: inventory, declare and inspect, start at bootstrap, consume in screens, divide URLs with the router, then delete the old listeners and pending-link state.                                                                                                  |
| `react-intents`             | `@priemskiyyy/junction-react`              | `framework-bindings` | Teach how a mounted component owns an intent through useIntent, with match and ready taken from its latest render, why the provider never starts or disposes the Junction, and how to observe the inbox and sources through selectors that render only on real changes.                                                               |
| `linking-source`            | `@priemskiyyy/junction-react-native`       | `sources`            | Teach how to hand the app's own Linking module to Junction so every Universal Link, App Link and custom-scheme URL, the launch one included, becomes one routed intent, and which duplicates, replays and platform limits the operating system leaves to the app.                                                                     |
| `branch-source`             | `@priemskiyyy/junction-branch`             | `sources`            | Teach how to hand the app's own react-native-branch module to Junction so every clicked Branch link, the launch and deferred ones included, becomes one routed intent, and why Junction has to be Branch's first subscriber to receive the link that launched the app.                                                                |
| `appsflyer-source`          | `@priemskiyyy/junction-appsflyer`          | `sources`            | Teach how to make Junction the owner of react-native-appsflyer 7's one deep link callback, registered before init() so no OneLink result is dropped, and how found, deferred and failed results reach routes, provenance and the source's status.                                                                                     |
| `appsflyer-v6-source`       | `@priemskiyyy/junction-appsflyer-v6`       | `sources`            | Teach how to attach Junction to react-native-appsflyer 6's onDeepLink before initSdk(), with the option that makes AppsFlyer deliver deep links at all, and how found, deferred and failed results reach routes, provenance and the source's status.                                                                                  |
| `adjust-source`             | `@priemskiyyy/junction-adjust`             | `sources`            | Teach how to hand Adjust's deferred deep link to Junction through the AdjustConfig the app already builds, in the one order react-native-adjust wires it, so the link a new install came through becomes exactly one deferred intent and never a second one through the operating system.                                             |
| `detour-source`             | `@priemskiyyy/junction-detour`             | `sources`            | Teach how to make Junction the one reader of the links Detour resolves, the deferred one after an install included, by starting it before DetourProvider mounts, routing Detour's detour:// URLs, and giving Detour's launch processing time, so every Detour link becomes exactly one intent with Detour's own claim about deferral. |
| `expo-notifications-source` | `@priemskiyyy/junction-expo-notifications` | `sources`            | Teach how to turn every press on a notification or one of its actions into one routed, validated intent, how the press that launched the app is read and why it can arrive twice, and when the per-notification-action occurrence policy deduplicates correctly and when it drops a real press.                                       |
| `expo-quick-actions-source` | `@priemskiyyy/junction-expo-quick-actions` | `sources`            | Teach how to route the quick action that launched the app and every later one through Junction by the item's id, and why a handler must tolerate the same action arriving twice, since expo-quick-actions never clears its launch action and iOS can perform it again.                                                                |
| `silo-storage` (planned)    | `packages/integrations/silo`               | `persistence`        | Keep persistent intents in Silo over MMKV or AsyncStorage through @priemskiyyy/junction-silo.                                                                                                                                                                                                                                         |

## Failure Mode Inventory

### declare-intents (6 failure modes)

| Mistake                                            | Priority | Source                                           |
| -------------------------------------------------- | -------- | ------------------------------------------------ |
| Trusting values a route passes through             | CRITICAL | docs/security.md#payloads                        |
| Two routes that match one input                    | HIGH     | src/utils/internal/routes/RouteTable.ts          |
| Routing a provider's link domain from Linking too  | HIGH     | docs/sources-and-routes.md#one-input-one-route   |
| An asynchronous or non-JSON schema                 | HIGH     | src/utils/internal/payload/validateWithSchema.ts |
| Reading a repeated query key with `single`         | MEDIUM   | src/types/QueryReader.ts                         |
| Expecting `dispatch()` to take the schema's output | MEDIUM   | docs/intents.md#the-schema                       |

### junction-runtime (6 failure modes)

| Mistake                                              | Priority | Source                                                |
| ---------------------------------------------------- | -------- | ----------------------------------------------------- |
| Creating or starting the Junction inside a component | CRITICAL | docs/react-native.md#create-and-start-it-at-bootstrap |
| Copying or polling a value instead of subscribing    | HIGH     | src/types/ObservableValue.ts                          |
| Expecting the listener to receive the value          | HIGH     | src/types/ObservableValue.ts                          |
| Treating an admission as handling                    | HIGH     | src/types/Admission.ts                                |
| Holding the first render on `start()`                | MEDIUM   | src/types/BootstrapReport.ts                          |
| Disposing on sign-out                                | MEDIUM   | src/utils/Junction.ts                                 |

### consume-intents (8 failure modes)

| Mistake                                      | Priority | Source                                       |
| -------------------------------------------- | -------- | -------------------------------------------- |
| Navigating after an `await` without `commit` | CRITICAL | docs/execution.md#the-final-effect           |
| A readiness value captured once              | HIGH     | src/utils/internal/consumers/getReadiness.ts |
| Two primary consumers that both match        | HIGH     | src/utils/internal/consumers/selectOwner.ts  |
| Swallowing a stale or uncertain commit       | HIGH     | src/utils/internal/execution/Attempt.ts      |
| Holding the slot with a long handler         | HIGH     | docs/execution.md#invalidated-attempts       |
| Reading the inbox from `match` or `ready`    | MEDIUM   | docs/consumers.md#getters-are-not-reactive   |
| Partial `update()`                           | MEDIUM   | src/types/IntentRegistration.ts              |
| Keeping the execution past its answer        | MEDIUM   | docs/execution.md#invalidated-attempts       |

### bind-accounts (5 failure modes)

| Mistake                                                   | Priority | Source                                         |
| --------------------------------------------------------- | -------- | ---------------------------------------------- |
| Signing in or switching accounts because a link names one | CRITICAL | docs/security.md#accounts                      |
| Checking the account in `match`                           | HIGH     | docs/identity.md#binding                       |
| An identity store that never notifies                     | HIGH     | src/utils/internal/identity/IdentityBinding.ts |
| Reporting `anonymous` while the session restores          | MEDIUM   | docs/identity.md#the-identity-store            |
| Leaving another account's intents on a shared device      | MEDIUM   | docs/identity.md#signing-out                   |

### persist-intents (6 failure modes)

| Mistake                                      | Priority | Source                                      |
| -------------------------------------------- | -------- | ------------------------------------------- |
| Treating a failed read as an empty inbox     | CRITICAL | docs/writing-a-storage.md#the-contract      |
| A `replace` that writes in pieces            | HIGH     | src/types/InboxStorage.ts                   |
| Retrying an interrupted intent automatically | HIGH     | docs/persistence.md#what-a-restart-restores |
| A `persist.schema` that transforms           | HIGH     | src/utils/internal/routes/prepareIntent.ts  |
| Calling `reset()` on every blocked status    | MEDIUM   | src/utils/Junction.ts                       |
| Persisting every intent                      | MEDIUM   | docs/persistence.md#when-it-is-written      |

### write-source (6 failure modes)

| Mistake                                                | Priority | Source                                       |
| ------------------------------------------------------ | -------- | -------------------------------------------- |
| Initializing the SDK inside the source                 | CRITICAL | docs/writing-a-source.md#the-rules           |
| Pushing what the provider did not report as actionable | HIGH     | docs/writing-a-source.md#the-rules           |
| Inventing an interaction key                           | HIGH     | src/types/SourceObservation.ts               |
| Pushing the SDK's object                               | HIGH     | src/utils/internal/routes/RouteTable.ts      |
| Installing the listener after `attach` returns         | MEDIUM   | src/types/IncomingSource.ts                  |
| Claiming a resource another source owns                | MEDIUM   | src/utils/internal/options/resolveOptions.ts |

### test-intents (5 failure modes)

| Mistake                                     | Priority | Source                        |
| ------------------------------------------- | -------- | ----------------------------- |
| Testing against the app's started singleton | HIGH     | docs/testing.md#a-mock-source |
| Asserting right after emit                  | HIGH     | src/mock/types/MockSource.ts  |
| Emitting before `start()`                   | HIGH     | src/mock/createMockSource.ts  |
| Expecting the mock to deduplicate           | MEDIUM   | src/mock/types/MockSource.ts  |
| Faking timers without `Date`                | MEDIUM   | docs/testing.md#time          |

### debug-intents (5 failure modes)

| Mistake                                     | Priority | Source                                     |
| ------------------------------------------- | -------- | ------------------------------------------ |
| Debugging the router before the source      | HIGH     | docs/native-configuration.md               |
| Logging the inbox to a remote service       | HIGH     | docs/diagnostics.md#what-it-never-carries  |
| Subscribing to events after `start()`       | MEDIUM   | src/types/JunctionDiagnostics.ts           |
| Reading diagnostics from `match` or `ready` | MEDIUM   | docs/consumers.md#getters-are-not-reactive |
| Throwing from a diagnostics listener        | MEDIUM   | docs/diagnostics.md#events                 |

### migrate-to-junction (6 failure modes)

| Mistake                                                     | Priority | Source                                                |
| ----------------------------------------------------------- | -------- | ----------------------------------------------------- |
| Keeping the old listener beside the source                  | CRITICAL | docs/routers.md                                       |
| Both the router and Junction acting on one URL              | HIGH     | docs/routers.md#junction-owns-the-links               |
| Keeping a pending-link ref "just in case"                   | HIGH     | docs/mental-model.md                                  |
| Starting Junction where the old listener was                | HIGH     | docs/react-native.md#create-and-start-it-at-bootstrap |
| Testing links only in Expo Go                               | MEDIUM   | docs/react-native.md#expo                             |
| Expecting a JavaScript reload not to replay the launch link | MEDIUM   | docs/react-native.md#a-javascript-reload              |

### react-intents (6 failure modes)

| Mistake                                          | Priority | Source                                   |
| ------------------------------------------------ | -------- | ---------------------------------------- |
| Creating or starting the Junction in a component | CRITICAL | README.md#set-up                         |
| Capturing navigation readiness as a value        | HIGH     | src/hooks/useIntent.ts                   |
| Two mounted screens owning the same intent       | HIGH     | README.md#consume-an-intent              |
| Navigating after an `await` without `commit`     | HIGH     | src/hooks/useIntent.ts                   |
| A selector that builds a new value every time    | MEDIUM   | src/hooks/internal/useObservableValue.ts |
| Changing `scope` or `name` every render          | MEDIUM   | src/hooks/useIntent.ts                   |

### linking-source (5 failure modes)

| Mistake                                              | Priority | Source                                     |
| ---------------------------------------------------- | -------- | ------------------------------------------ |
| Routing a provider's link domain through Linking too | CRITICAL | README.md#what-junction-does-not-normalize |
| Two Linking sources in one Junction                  | HIGH     | src/linking.test.ts                        |
| Letting the router navigate from the same URL        | HIGH     | README.md#what-junction-does-not-normalize |
| Shipping the source in a web build                   | HIGH     | README.md#what-junction-does-not-normalize |
| Expecting a repeat or a reload to be a duplicate     | MEDIUM   | README.md#what-junction-does-not-normalize |

### branch-source (5 failure modes)

| Mistake                                             | Priority | Source                                                              |
| --------------------------------------------------- | -------- | ------------------------------------------------------------------- |
| Subscribing to Branch before `junction.start()`     | CRITICAL | src/branch.test.ts                                                  |
| Routing Branch's link domains through Linking too   | HIGH     | README.md#what-junction-does-not-normalize                          |
| Detecting the launch link with `provenance.initial` | HIGH     | src/branch.test.ts                                                  |
| Routing plain deep links through the Branch source  | MEDIUM   | src/branch.ts                                                       |
| Routes without a discriminating `match`             | MEDIUM   | priemskiyyy/junction:docs/sources-and-routes.md#one-input-one-route |

### appsflyer-source (5 failure modes)

| Mistake                                               | Priority | Source                                     |
| ----------------------------------------------------- | -------- | ------------------------------------------ |
| Starting the Junction after `AppsFlyer.init()`        | CRITICAL | README.md#what-junction-does-not-normalize |
| Registering the app's own deep link callback          | HIGH     | src/appsFlyer.test.ts                      |
| Routing the OneLink domain through Linking too        | HIGH     | README.md#what-junction-does-not-normalize |
| Expecting `NOT_FOUND` or an error to become an intent | MEDIUM   | src/appsFlyer.ts                           |
| Detecting the launch link with `provenance.initial`   | MEDIUM   | src/appsFlyer.ts                           |

### appsflyer-v6-source (5 failure modes)

| Mistake                                                | Priority | Source                                     |
| ------------------------------------------------------ | -------- | ------------------------------------------ |
| Calling `initSdk()` without `onDeepLinkListener: true` | CRITICAL | README.md#what-junction-does-not-normalize |
| Starting the Junction after `initSdk()`                | CRITICAL | README.md#what-junction-does-not-normalize |
| Routing the OneLink domain through Linking too         | HIGH     | README.md#what-junction-does-not-normalize |
| Trusting the declared result fields                    | MEDIUM   | README.md#how-an-event-is-mapped           |
| Expecting `NOT_FOUND` or an error to become an intent  | MEDIUM   | src/appsFlyer.ts                           |

### adjust-source (6 failure modes)

| Mistake                                                     | Priority | Source                                         |
| ----------------------------------------------------------- | -------- | ---------------------------------------------- |
| Initializing Adjust before starting the Junction            | CRITICAL | README.md#what-junction-does-not-normalize     |
| Setting a deferred deep link callback of your own           | CRITICAL | src/fakeAdjust.fixture.ts                      |
| Leaving deferred deep link opening on                       | HIGH     | README.md#what-junction-does-not-normalize     |
| Routing the deep link's origin from Linking and Adjust both | HIGH     | docs/sources-and-routes.md#one-input-one-route |
| Waiting for the deferred link in the launch read            | MEDIUM   | src/adjust.ts                                  |
| Passing the Adjust module instead of the config             | MEDIUM   | src/adjust.contracts.ts                        |

### detour-source (6 failure modes)

| Mistake                                              | Priority | Source                                     |
| ---------------------------------------------------- | -------- | ------------------------------------------ |
| Giving Detour to React Navigation's linking as well  | CRITICAL | README.md#what-junction-does-not-normalize |
| Routing Detour's link domain from the Linking source | HIGH     | README.md#what-junction-does-not-normalize |
| Starting the Junction late                           | HIGH     | src/fakeDetour.fixture.ts                  |
| Reading a timed-out launch read as no link           | MEDIUM   | README.md#create-a-junction                |
| Switching to `linkProcessingMode: "deferred-only"`   | MEDIUM   | README.md#what-junction-does-not-normalize |
| Shipping the Detour source in a web build            | MEDIUM   | README.md#capabilities                     |

### expo-notifications-source (5 failure modes)

| Mistake                                                      | Priority | Source                                         |
| ------------------------------------------------------------ | -------- | ---------------------------------------------- |
| Handling presses in a listener of your own too               | CRITICAL | README.md#what-junction-does-not-normalize     |
| A route without `match` beside another route                 | HIGH     | docs/sources-and-routes.md#one-input-one-route |
| Turning on `per-notification-action` with reused identifiers | HIGH     | README.md#what-junction-does-not-normalize     |
| Expecting exactly one intent for the launch press            | MEDIUM   | src/notifications.test.ts                      |
| Never clearing the kept press                                | MEDIUM   | README.md#what-junction-does-not-normalize     |

### expo-quick-actions-source (4 failure modes)

| Mistake                                             | Priority | Source                                         |
| --------------------------------------------------- | -------- | ---------------------------------------------- |
| Handling actions with expo-quick-actions' hooks too | CRITICAL | README.md#what-junction-does-not-normalize     |
| Performing the effect straight from the action      | HIGH     | src/quickActions.test.ts                       |
| Routing on the title or leaving out `match`         | HIGH     | src/utils/getActionObservation.ts              |
| Reading `attached` as proof that actions arrive     | MEDIUM   | node_modules/expo-quick-actions/build/index.js |

## Tensions

- **One Junction for the process, consumers per screen** (junction-runtime, react-intents, migrate-to-junction): The Junction is created and started once at module scope and never disposed by a component, while its consumers live and die with the screens that own intents. An agent that moves start() into a root effect to keep things "in React" starts too late for providers that hand the launch link to early listeners, and Strict Mode disposes a Junction that never starts again.
- **Readiness is pulled, not pushed** (consume-intents, react-intents, debug-intents): match and ready are getters Junction evaluates on its own turns; state outside them changes without telling Junction, so the app must call refresh(). An agent that passes a boolean captured once, or reads the inbox or diagnostics inside a getter to decide, leaves intents waiting as consumer-not-ready forever or leases them again without end.
- **An account in a link is a target, never authority** (bind-accounts, declare-intents, consume-intents): Account-bound intents run only for the account they name, but a link can name any account and never signs anyone in. An agent that switches accounts to satisfy a link, or checks the account in match, lets anyone's link act as another user or run for the wrong one through a fallback.
- **One owner per entry point** (declare-intents, migrate-to-junction, linking-source, branch-source, appsflyer-source, detour-source): A URL origin belongs to one source, a provider callback to one listener, and a URL to either Junction or the router. Keeping an old Linking listener, a provider subscription or a router linking config beside the source turns one tap into two navigations; routing a provider's link domain from Linking too makes it two intents.
- **Never replay an effect that may have happened** (consume-intents, persist-intents, test-intents): An interrupted intent, after an uncertain effect or a restart during its lease, waits for the app's decision instead of running again. An agent that retries every interrupted intent at startup repeats payments, messages or navigations persistence was meant to protect; make effects idempotent or ask the user.

## Cross-References

- `declare-intents` → `debug-intents`: inspect() is the first check when a link is ignored or refused, before any route changes.
- `junction-runtime` → `react-intents`: useInbox and useSourceStatus are the React form of the inbox and source subscriptions.
- `consume-intents` → `bind-accounts`: An intent that needs one account declares account on the intent instead of checking it in match.
- `persist-intents` → `test-intents`: createMockStorage holds and fails writes for testing an app's persistence; testInboxStorage checks a storage of your own.
- `write-source` → `test-intents`: A new source is held to testIncomingSource, and application tests emit through createMockSource.
- `migrate-to-junction` → `linking-source`: The Linking source and the router's filtered linking config divide URLs during a migration.
- `branch-source` → `linking-source`: A provider's link domains stay out of the Linking routes so one link becomes one intent.

## Reference Files

- `declare-intents`: `references/url-grammar.md`
- `debug-intents`: `references/events.md`

## Remaining Gaps

- `silo-storage` (open): Write the Silo storage skill once Silo is published. @priemskiyyy/junction-silo is unreleased and depends on the unpublished Silo, so its examples cannot be checked against real declarations. persist-intents teaches the InboxStorage contract and a storage of your own until then.
- `linking-source` (open): Confirm on a device that a JavaScript reload replays the launch URL and that expo-linking on the web reports window messages as url events. Both are stated by docs/react-native.md and modelled by the package's fakes; no test runs on a device or in a browser with expo-linking.

## Skill File Structure

- `packages/core/skills/declare-intents/SKILL.md`
- `packages/core/skills/junction-runtime/SKILL.md`
- `packages/core/skills/consume-intents/SKILL.md`
- `packages/core/skills/bind-accounts/SKILL.md`
- `packages/core/skills/persist-intents/SKILL.md`
- `packages/core/skills/write-source/SKILL.md`
- `packages/core/skills/test-intents/SKILL.md`
- `packages/core/skills/debug-intents/SKILL.md`
- `packages/core/skills/migrate-to-junction/SKILL.md`
- `packages/react/skills/react-intents/SKILL.md`
- `packages/adapters/react-native/skills/linking-source/SKILL.md`
- `packages/adapters/branch/skills/branch-source/SKILL.md`
- `packages/adapters/appsflyer/skills/appsflyer-source/SKILL.md`
- `packages/adapters/appsflyer-v6/skills/appsflyer-v6-source/SKILL.md`
- `packages/adapters/adjust/skills/adjust-source/SKILL.md`
- `packages/adapters/detour/skills/detour-source/SKILL.md`
- `packages/adapters/expo-notifications/skills/expo-notifications-source/SKILL.md`
- `packages/adapters/expo-quick-actions/skills/expo-quick-actions-source/SKILL.md`
- `packages/integrations/silo/skills/silo-storage/SKILL.md` (planned)

## Coverage and batch history

### Batch 1: 2026-12-14, all packages 0.1.0, source revision f5c47f3

- **Scope:** 18 skills: nine in core (declaring intents and routes, the runtime, consumers, accounts, persistence, writing a source, testing, debugging, migrating), the React binding, and one per shipped source: Linking, Branch, AppsFlyer 7, AppsFlyer 6, Adjust, Detour, expo-notifications and expo-quick-actions. The Silo storage is a planned entry in skill_tree.yaml: `@priemskiyyy/junction-silo` is unreleased and depends on the unpublished Silo, so its examples cannot be checked against real declarations; persist-intents teaches the storage contract until then.
- **Sources:** every claim was read against the package sources and docs listed in each skill, and the adapter claims against the SDK declarations in node_modules. Behaviour the skills lean on was confirmed in source: `match` and `ready` counting only `=== true`, the refresh that checks the running owner (`OWNER_UNMATCHED`, `OWNER_NOT_READY`), `update()` resetting omitted options, the identity read as `restoring` when `get()` throws, the interaction key bound of 160 characters, the 64 KiB input and 16 KiB payload bounds, URL pattern refusals in `parsePattern`, `retry(id)` defaulting `after` to 0, and every diagnostic type and context in `DiagnosticContexts`.
- **Decisions:**
  - Skills are organized around where agents misuse Junction: observable values read with `get()` and kept current with `subscribe()` instead of copied or polled; lifecycle ownership (one Junction created and started at module scope, before provider SDK init, never started or disposed by a component, the provider only publishing it); getters that are pulled on Junction's turns and need `refresh()`; the final effect guarded by `commit`; account binding instead of account checks in `match`; one owner per URL, provider callback and native feed.
  - Each shipped source has its own skill in its own package, so the guidance installs with the adapter; AppsFlyer 6 and 7 differ in their SDK calls and ordering rule and get one each.
  - Prerequisites in another package use the consumer form `@priemskiyyy/junction#<skill>`.
  - Examples import application modules as `src/...` and share one `src/junction.ts` with `openDocument`, `openComment` and `showAnnouncement`, so names and payloads stay checked across skills.
  - The URL grammar and the diagnostic event table live in `references/` of declare-intents and debug-intents, because they are dense and needed only for unusual links or event reporters.
  - Every wrong pattern is valid code that misbehaves at runtime, and is checked, or is described in prose. The four appsflyer-v6-source fences that call `initSdk()` are marked `no-check` for `intent maintainer validate` only: it resolves `react-native-appsflyer` from the repository root, where the workspace installs version 7, so it cannot see the version 6 API. The strict check below still compiles them against 6.18.0. The React Navigation filter is written as a plain `linking` object over React Native's `Linking`, because React Navigation is not a dependency of the repository.
- **Checks:**
  - Every ts and tsx fence (107: 97 ts, 10 tsx) compiled under strict options (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`) against the workspace packages, each adapter's own SDK and the React binding registered; 0 diagnostics. Mutations (a misspelled input key, a misspelled import path, a misspelled intent name in `useIntent`, a misspelled mock option, a misspelled SDK method, including `initSdkk` in a fence marked `no-check`, and type errors against the AppsFlyer 7 and 6 SDKs) were reported.
  - `intent maintainer validate` passes from the repository root and in each of the ten packages; run inside its package, it also compiles the four appsflyer-v6-source fences marked `no-check` against version 6 without errors.
  - The test-intents, write-source and persist-intents examples ran under vitest: 6 files, 15 tests passed and 1 skipped (the source suite's miss, which the example source has none of). The wrong example of asserting right after `emit` failed as the skill says. Separate vitest probes confirmed that a handler with any `await` has not committed when `emit` resolves, that a `ready: false` captured once holds an intent as `consumer-not-ready` until `update`, that emitting before `start()` throws, that `query.single` on a repeated key refuses as `route-failed` and reads `?key` as `""`, that `dispatch` before `start()` is `not-started`, and that an inbox listener receives no argument and is not called at once. A probe also showed that `report.sources` names the source key, not the adapter, and the test-intents example was corrected.
  - An independent review of every claim against the sources reported 18 findings, all confirmed and corrected: a cancelled attempt with a latched commit is acknowledged; settlements after `dispose()` record nothing; an execution goes stale when its answer is applied, not when the handler returns; payloads are compared through a sorted canonical text rather than stored with sorted keys; query values are strings; `start()` waits for a deferred link when a launch read resolves one (Detour), within `timeout.initial`; `timeout.storage` bounds reads and writes, not `dispose()`; a `persist.schema` default or transform is refused only when it changes the payload; two sources over one feed with different resources still meet origin ownership; a missing AppsFlyer native module throws at import; a later Branch subscriber can redeem the launch link with `checkCachedEvents: true`, and `skipCachedEvents()` does not delete it; Android omits an empty notification category; a route without `match` is ambiguous only where another route also matches (twice); the interaction ledger keeps at most 1 024 settled keys; an `interaction-conflict` compares the routed payload, not the raw data; and iOS replaces the notifications module, with its kept press, on a reload. None were rejected. docs/persistence.md, docs/writing-a-storage.md, docs/react-native.md, packages/core/README.md and the `BootstrapReport` comment made the storage bound and deferred-link claims too, and were corrected with them, as were the Adjust README (a link Adjust opens itself is ignored by the Linking source when Adjust owns its origin; a router navigates again) and the expo-notifications README (a reload replaces the module that keeps the last press).
- **Remaining work:** the Silo storage skill once Silo is published; device checks of the claims no test can make (a JavaScript reload replaying the launch URL, Universal Link and App Link verification, provider dashboards).
