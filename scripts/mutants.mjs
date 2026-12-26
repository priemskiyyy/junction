// Each one is a mistake that a test has to notice. `find` has to fit exactly one place in its file.
export const mutants = [
  {
    file: "packages/core/src/utils/internal/consumers/selectOwner.ts",
    find: "  const candidates = primaries.length > 0 ? primaries : fallbacks;",
    replace: "  const candidates = [...primaries, ...fallbacks];",
    describes: "a fallback competing with the primary that owns an intent",
  },
  {
    file: "packages/core/src/utils/internal/consumers/selectOwner.ts",
    find: "  if (others.length > 0) {",
    replace: "  if (false) {",
    describes: "two owners settled by registration order instead of waiting",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: '    if (readiness !== "READY") {',
    replace: "    if (false) {",
    describes: "an owner that is not ready running its intent anyway",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: "      record.binding.account.id !== identity.account.id",
    replace: "      false",
    describes: "an account-bound intent running for another account",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: '      this.#storage?.durability() === "unconfirmed"',
    replace: "      false",
    describes:
      "a persistent handler running on a lease storage did not confirm",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: "      this.#isSelected(attempt) &&\n      this.#invalidateIfStale(attempt) === null",
    replace: "      this.#invalidateIfStale(attempt) === null",
    describes: "an owner made ambiguous during the lease write running anyway",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: "      if (record.expiresAt > now) {\n        continue;\n      }",
    replace: "      if (true) {\n        continue;\n      }",
    describes: "an intent past its deadline kept waiting to run",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: "    if (known !== undefined) {\n      if (known.fingerprint",
    replace: "    if (false) {\n      if (known.fingerprint",
    describes: "a repeated occurrence admitted as a second intent",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: "      if (known.fingerprint !== fingerprint) {",
    replace: "      if (false) {",
    describes:
      "an occurrence reused for another payload taken as its duplicate",
  },
  {
    file: "packages/core/src/utils/internal/execution/Attempt.ts",
    find: "    if (invalidation !== null) {\n      throw getStaleError(invalidation);",
    replace: "    if (false) {\n      throw getStaleError(invalidation);",
    describes: "an invalidated attempt committing its effect",
  },
  {
    file: "packages/core/src/utils/internal/sources/SourceLifetime.ts",
    find: '      if (this.#state !== "ATTACHED") {\n        this.#record(CALLBACK_IGNORED);\n\n        return Promise.resolve(SILENCED);',
    replace:
      "      if (false) {\n        this.#record(CALLBACK_IGNORED);\n\n        return Promise.resolve(SILENCED);",
    describes: "a provider callback after dispose admitted as an intent",
  },
  {
    file: "packages/core/src/utils/internal/url/parseUrl.ts",
    find: '    if (segment === "." || segment === "..") {',
    replace: "    if (false) {",
    describes: "a dot segment moving a route's path",
  },
  {
    file: "packages/core/src/utils/internal/url/parseUrl.ts",
    find: "    if (hasCharacter(segment, isSeparatorCharacter)) {",
    replace: "    if (false) {",
    describes: "an encoded separator smuggled into a route parameter",
  },
  {
    file: "packages/core/src/utils/internal/payload/getCanonicalValue.ts",
    find: "  if (!Array.isArray(value) && !isPlainObject(value)) {",
    replace: "  if (false) {",
    describes: "a class instance accepted as payload data",
  },
  {
    file: "packages/core/src/utils/internal/storage/getRestoredInbox.ts",
    find: '  if (state.state === "leased") {\n    return {',
    replace:
      '  if (state.state === "leased") {\n    return { state: "ADMITTED" };\n    return {',
    describes: "an intent that was running at a restart replayed as unhandled",
  },
  {
    file: "packages/core/src/utils/Junction.ts",
    find: "      timestamp: Math.max(candidate.timestamp, this.#checkpoint),",
    replace: "      timestamp: candidate.timestamp,",
    describes:
      "an observation staged during hydration dated before the stored clock",
  },
  {
    file: "packages/react/src/hooks/useIntent.ts",
    find: "  useLayoutEffect(() => {\n    junction.refresh();\n  });",
    replace: "",
    describes: "a consumer's changed match or ready never evaluated again",
  },
  {
    file: "packages/adapters/react-native/src/linking.ts",
    find: "        const url = (await sdk.getInitialURL()) ?? null;",
    replace: "        const url = await sdk.getInitialURL();",
    describes: "an undefined launch URL read as a link",
  },
  {
    file: "packages/adapters/branch/src/branch.ts",
    find: "      if (event.params[CLICKED_BRANCH_LINK] !== true) {",
    replace: "      if (false) {",
    describes: "an organic open pushed as a clicked Branch link",
  },
  {
    file: "packages/adapters/appsflyer/src/appsFlyer.ts",
    find: '      if (status !== "FOUND") {',
    replace: "      if (false) {",
    describes: "a NOT_FOUND result pushed as a deep link",
  },
  {
    file: "packages/adapters/appsflyer-v6/src/appsFlyer.ts",
    find: '      if (result.deepLinkStatus !== "FOUND") {',
    replace: "      if (false) {",
    describes: "a NOT_FOUND result pushed as a deep link on AppsFlyer 6",
  },
  {
    file: "packages/adapters/expo-notifications/src/utils/getPressObservation.ts",
    find: "  if (!perAction || key.length > INTERACTION_KEY_LENGTH) {",
    replace: "  if (key.length > INTERACTION_KEY_LENGTH) {",
    describes: "every notification press deduplicated without the opt-in",
  },
  {
    file: "packages/adapters/expo-notifications/src/utils/getPressObservation.ts",
    find: "request.content.categoryIdentifier ?? null",
    replace: "request.content.categoryIdentifier",
    describes: "a press on Android without a category, told as undefined",
  },
  {
    file: "packages/adapters/expo-quick-actions/src/quickActions.ts",
    find: "        const action = sdk.initial ?? null;",
    replace: "        const action = sdk.initial;",
    describes: "an undefined launch shortcut read as an action",
  },
  {
    file: "packages/adapters/adjust/src/adjust.ts",
    find: "      sink.push({ input: { url: deeplink }, deferred: true });",
    replace: "      sink.push({ input: { url: deeplink } });",
    describes: "an Adjust deferred link not claimed as deferred",
  },
  {
    file: "packages/adapters/detour/src/utils/constants/detour.ts",
    find: "(deferred|verified|scheme)$/;",
    replace: "(deferred|verified|scheme)/;",
    describes: "a value that begins like Detour's taken for Detour's",
  },
  {
    file: "packages/adapters/detour/src/utils/getDetourObservation.ts",
    find: "types[types.length - 1]",
    replace: "types[0]",
    describes:
      "a link's own linkType parameter taken for the one Detour appends",
  },
  {
    file: "packages/integrations/silo/src/silo.ts",
    find: '    if (status.state === "error") {',
    replace: "    if (false) {",
    describes: "a Silo value that failed to hydrate read as an empty inbox",
  },
];
