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
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: '      this.#invalidate(running.attempt, {\n        kind: "INTERRUPTED",\n        code: "IDENTITY_CHANGED",\n      });',
    replace: "",
    describes: "a handler that keeps running for a person who signed out",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: "    record.binding = unleased;\n",
    replace: "",
    describes: "an undone lease that keeps the account it never ran for",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: "    record.attempts -= 1;\n",
    replace: "",
    describes: "an undone lease that used up an attempt",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: '    if (ended?.kind === "CANCELLED") {',
    replace: "    if (false) {",
    describes: "a cancel during the lease write forgotten, so the intent runs",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: '      result === "committed" &&\n',
    replace: "",
    describes: "a persistent handler that runs although its lease write failed",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: '    if (record.current.state === "LEASED") {\n      this.#invalidate(record.current.attempt, { kind: "CANCELLED" });',
    replace: '    if (record.current.state === "LEASED") {',
    describes: "a cancel of a running intent that only says requested",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: "    this.#entries.delete(record.id);\n\n    if (record.interaction !== null) {",
    replace: "    this.#entries.delete(record.id);\n\n    if (false) {",
    describes: "an ended occurrence that never becomes a tombstone",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: "    this.#write(record.definition.persistent);\n    this.#diagnostics.changed();\n    this.#record(record, detail);",
    replace:
      "    this.#diagnostics.changed();\n    this.#record(record, detail);",
    describes:
      "an ending that is never written, so a restart brings the intent back",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: "    if (isWaitingState(previous) && isWaitingState(next)) {\n      return null;\n    }\n\n    return this.#write(record.definition.persistent);",
    replace:
      "    if (isWaitingState(previous) && isWaitingState(next)) {\n      return null;\n    }\n\n    return null;",
    describes: "a lease and a failure that are never written",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: '        (current.state === "RETRY_SCHEDULED" && current.at <= now);',
    replace: '        current.state === "RETRY_SCHEDULED";',
    describes: "a retry that does not wait",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: '      if (record.current.state === "RETRY_SCHEDULED") {\n        next = Math.min(next, record.current.at);\n      }',
    replace: "",
    describes: "a retry that nothing wakes up",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: "      if (record.expiresAt > now) {\n        next = Math.min(next, record.expiresAt);\n      }",
    replace: "",
    describes: "a deadline that nothing wakes up",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: '    registration.disposed = true;\n\n    if (this.#state === "DISPOSED") {',
    replace: '    if (this.#state === "DISPOSED") {',
    describes: "a consumer that is gone and still owns what it runs",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: '    if (this.#now() >= record.expiresAt) {\n      this.#invalidate(attempt, { kind: "EXPIRED" });',
    replace:
      '    if (this.#now() > record.expiresAt) {\n      this.#invalidate(attempt, { kind: "EXPIRED" });',
    describes: "an effect committed at the very moment of the deadline",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: "    if (at >= record.expiresAt) {\n      this.#end(record, {",
    replace: "    if (false) {\n      this.#end(record, {",
    describes: "a retry scheduled for after the deadline",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: '    if (record.attempts >= record.definition.attempts) {\n      return Object.freeze({ status: "refused", reason: "attempts-exhausted" });',
    replace:
      '    if (false) {\n      return Object.freeze({ status: "refused", reason: "attempts-exhausted" });',
    describes: "a recovery past the last attempt",
  },
  {
    file: "packages/core/src/utils/internal/inbox/getBinding.ts",
    find: '    target ??\n    (identity.status === "authenticated" ? identity.account.id : null);',
    replace:
      '    (identity.status === "authenticated" ? identity.account.id : null) ??\n    target;',
    describes: "a link for one person bound to whoever is signed in",
  },
  {
    file: "packages/core/src/utils/internal/identity/isSameIdentity.ts",
    find: "  return left.account.id === right.account.id;",
    replace: "  return true;",
    describes: "a switch from one person to the next that nobody notices",
  },
  {
    file: "packages/core/src/utils/internal/sources/SourceLifetime.ts",
    find: "      admission.resolve(\n        this.#contain(observation, {\n          timestamp,\n          startedAt: timestamp,\n          initial: false,\n        }),\n      );\n    }\n\n    // A listener that heard",
    replace:
      "      admission.resolve(\n        SILENCED,\n      );\n    }\n\n    // A listener that heard",
    describes: "a link pushed while its source attaches, lost",
  },
  {
    file: "packages/core/src/utils/internal/identity/IdentityBinding.ts",
    find: "    this.#current = next;\n    this.#revision += 1;",
    replace: "    this.#revision += 1;",
    describes: "an identity that is read once and never again",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: "    this.#identity.refresh();\n\n    const refusal",
    replace: "    const refusal",
    describes:
      "an intent bound to the account that left, because Junction had not heard yet",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: "    this.#identity.refresh();\n\n    if (attempt.invalidation() !== null)",
    replace: "    if (attempt.invalidation() !== null)",
    describes:
      "an effect for the account that left, because Junction had not heard yet",
  },
  {
    file: "packages/core/src/utils/Junction.ts",
    find: "    this.#hydration = hydration.promise;\n",
    replace:
      "    queueMicrotask(() => {\n      this.#hydration = hydration.promise;\n    });\n",
    describes:
      "a cancel from the notice that the storage restores, refused as not started",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: "      running.identity !== this.#identity.revision()",
    replace: "      false",
    describes: "a commit for the person before, from a listener of the change",
  },
  {
    file: "packages/core/src/utils/internal/identity/getOwnIdentity.ts",
    find: '  if (typeof id !== "string") {',
    replace: "  if (false) {",
    describes: "an account whose id is no string taken for a person",
  },
  {
    file: "packages/core/src/utils/Junction.ts",
    find: '    if (this.#state !== "STARTED") {\n      return "none";\n    }\n\n    this.#createWriter',
    replace: "    this.#createWriter",
    describes: "a writer made for a storage that is disposed already",
  },
  {
    file: "packages/core/src/utils/Junction.ts",
    find: '    if (this.#state === "DISPOSED") {\n      const rejection',
    replace: "    if (false) {\n      const rejection",
    describes: "a link accepted while the Junction is being disposed, and lost",
  },
  {
    file: "packages/core/src/utils/internal/sources/SourceLifetime.ts",
    find: "this.#readInitial(() => initial.call(attachment));",
    replace: "this.#readInitial(initial);",
    describes: "a launch read called without its object",
  },
  {
    file: "packages/core/src/utils/internal/identity/getOwnIdentity.ts",
    find: '  return Object.freeze({\n    status: "authenticated",\n    account: Object.freeze({ id }),\n  });',
    replace: "  return identity;",
    describes: "an identity compared with itself after it changed in place",
  },
  {
    file: "packages/core/src/utils/internal/identity/getOwnIdentity.ts",
    find: '  if (identity.status !== "authenticated") {\n    return RESTORING_IDENTITY;\n  }',
    replace:
      '  if (identity.status !== "authenticated") {\n    return identity;\n  }',
    describes: "a word that Junction does not know taken for somebody",
  },
  {
    file: "packages/core/src/utils/internal/execution/Attempt.ts",
    find: "    if (this.#invalidation !== null) {\n      this.#latch = null;",
    replace: "    if (false) {\n      this.#latch = null;",
    describes: "an effect that runs for somebody who left while it was told",
  },
  {
    file: "packages/core/src/utils/internal/execution/Attempt.ts",
    find: '      (invalidation.kind !== "CANCELLED" ||',
    replace:
      '      invalidation.kind !== "EXPIRED" &&\n      (invalidation.kind !== "CANCELLED" ||',
    describes: "a cancelled intent told as expired",
  },
  {
    file: "packages/core/src/utils/internal/execution/Attempt.ts",
    find: ' || current.kind !== "INTERRUPTED")',
    replace: ")",
    describes: "an intent that had expired told as cancelled",
  },
  {
    file: "packages/core/src/utils/internal/execution/Attempt.ts",
    find: "    if (this.#latch !== null) {",
    replace: "    if (false) {",
    describes: "a second effect in one attempt",
  },
  {
    file: "packages/core/src/utils/internal/execution/Attempt.ts",
    find: '    this.#latch = "UNCERTAIN";\n',
    replace: "",
    describes: "an effect that threw taken as one that never began",
  },
  {
    file: "packages/core/src/utils/internal/execution/getSettlement.ts",
    find: '  if (latch === "HANDLED") {\n    return getLatchedSettlement(outcome);\n  }\n\n  if (invalidation?.kind === "EXPIRED") {\n    return { kind: "EXPIRED" };\n  }',
    replace:
      '  if (invalidation?.kind === "EXPIRED") {\n    return { kind: "EXPIRED" };\n  }\n\n  if (latch === "HANDLED") {\n    return getLatchedSettlement(outcome);\n  }',
    describes: "an effect that happened told as expired",
  },
  {
    file: "packages/core/src/utils/internal/storage/StorageWriter.ts",
    find: "    this.#failed = null;\n    this.#written = Math.max(this.#written, write.upTo);",
    replace: "    this.#failed = null;\n    this.#written = this.#changes;",
    describes: "a change made during a write told as stored with it",
  },
  {
    file: "packages/core/src/utils/internal/storage/StorageWriter.ts",
    find: "    if (this.#inflight || this.#disposed || this.#written >= this.#changes) {",
    replace: "    if (this.#disposed || this.#written >= this.#changes) {",
    describes: "two writes on their way at once",
  },
  {
    file: "packages/core/src/utils/internal/storage/StorageWriter.ts",
    find: "    if (!this.#inflight) {\n      this.#onRelease();\n    }",
    replace: "    this.#onRelease();",
    describes: "a storage disposed under a write that is on its way",
  },
  {
    file: "packages/core/src/utils/internal/storage/getRestoredInbox.ts",
    find: '  if (definition.version !== stored.version) {\n    return "unsupported-version";\n  }',
    replace: "",
    describes: "a payload of an older version handed to a new handler",
  },
  {
    file: "packages/core/src/utils/internal/inbox/InteractionLedger.ts",
    find: "        now - settledAt < LEDGER_RETENTION",
    replace: "        now - settledAt < 0",
    describes: "an occurrence forgotten as soon as it ended",
  },
  {
    file: "packages/core/src/utils/internal/consumers/selectOwner.ts",
    find: '      return {\n        kind: "WAITING",\n        reason: "selection-error",\n        consumers: [registration],\n      };',
    replace: "      continue;",
    describes: "a consumer whose match throws passed over for the next one",
  },
  {
    file: "packages/core/src/utils/internal/sources/SourceLifetime.ts",
    find: "        const late = settled;\n\n        settled = true;\n\n        if (observation === null) {",
    replace:
      "        const late = settled;\n\n        if (late) {\n          return;\n        }\n\n        settled = true;\n\n        if (observation === null) {",
    describes: "a launch link that comes after its timeout, lost",
  },
  {
    file: "packages/core/src/utils/Junction.ts",
    find: '    // So may one that heard the storage\'s status, and a disposed inbox never starts.\n    if (this.#state !== "STARTED") {',
    replace:
      "    // So may one that heard the storage's status, and a disposed inbox never starts.\n    if (false) {",
    describes:
      "a Junction that comes back to life when it was disposed while its storage restored",
  },
  {
    file: "packages/core/src/utils/Junction.ts",
    find: "    for (const { candidate, admission } of staged) {\n      admission.resolve(this.#admitCandidate(candidate));\n    }",
    replace:
      '    for (const { admission } of staged) {\n      admission.resolve(getRejection("disposed", ""));\n    }',
    describes: "what arrived while the storage restored, lost",
  },
  {
    file: "packages/core/src/utils/internal/url/parseUrl.ts",
    find: '  if (authority.includes("@")) {',
    replace: "  if (false) {",
    describes: "a link that names one host and goes to another",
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
    file: "packages/core/src/utils/internal/url/isControlCharacter.ts",
    find: "(code >= 0x7f && code <= 0x9f)",
    replace: "code === 0x7f",
    describes: "a control character of the second block that a link may hold",
  },
  {
    file: "packages/core/src/utils/internal/url/parsePattern.ts",
    find: 'const raw = written[index] ?? "";',
    replace: "const raw = segment;",
    describes: "an encoded colon in a pattern taken for a parameter",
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
    file: "packages/core/src/utils/Junction.ts",
    find: "age === null ? receipt.startedAt : receipt.timestamp",
    replace: "receipt.startedAt",
    describes:
      "a launch read that waited, counted from its start whatever it says",
  },
  {
    file: "packages/core/src/utils/Junction.ts",
    find: "age === null ? receipt.startedAt : receipt.timestamp",
    replace: "receipt.timestamp",
    describes: "a slow launch read that earns a fresher deadline",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: "candidate.timestamp - candidate.age",
    replace: "candidate.timestamp",
    describes: "an old link that lives as long as a new one",
  },
  {
    file: "packages/core/src/utils/Junction.ts",
    find: "      timestamp: Math.max(candidate.timestamp, this.#checkpoint),",
    replace:
      "      timestamp: Math.max(candidate.timestamp - candidate.age, this.#checkpoint) + candidate.age,",
    describes: "an old link made younger by the clock of the storage",
  },
  {
    file: "packages/core/src/utils/internal/sources/getClaimedAge.ts",
    find: "  return Math.max(age, 0);",
    replace: "  return age;",
    describes: "a link that comes from the future and lives longer",
  },
  {
    file: "packages/core/src/utils/internal/sources/getClaimedAge.ts",
    find: " || !Number.isFinite(age)",
    replace: "",
    describes: "an age that is no number written into a deadline",
  },
  {
    file: "packages/core/src/utils/internal/sources/SourceLifetime.ts",
    find: "        this.#contain(observation, {\n          timestamp,\n          startedAt: timestamp,\n          initial: false,\n        }),\n      );\n    }\n\n    // A listener that heard",
    replace:
      "        this.#contain(observation, {\n          timestamp: this.#now(),\n          startedAt: timestamp,\n          initial: false,\n        }),\n      );\n    }\n\n    // A listener that heard",
    describes: "an age counted from the end of attach",
  },
  {
    file: "packages/adapters/react-native/src/linking.ts",
    find: "{ input: { url }, age: 0 }",
    replace: "{ input: { url } }",
    describes: "a link refused because a background task began the read",
  },
  {
    file: "packages/adapters/detour/src/detour.ts",
    find: ", age: 0 }",
    replace: " }",
    describes: "a Detour link refused because its provider mounted late",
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
    file: "packages/core/src/chime/notifications.ts",
    find: '!admission.retryable && admission.reason !== "disposed"',
    replace: 'admission.reason !== "disposed"',
    describes: "a press that the full inbox refused, completed in the Chime",
  },
  {
    file: "packages/core/src/chime/notifications.ts",
    find: '!admission.retryable && admission.reason !== "disposed"',
    replace: "!admission.retryable",
    describes: "a press that a disposed Junction never took, thrown away",
  },
  {
    file: "packages/core/src/chime/notifications.ts",
    find: "return !isDisposed;",
    replace: "return true;",
    describes: "a press lost with the Junction that took it and was disposed",
  },
  {
    file: "packages/core/src/chime/notifications.ts",
    find: "        if (signal.aborted) {",
    replace: "        if (false) {",
    describes: "a press kept in both queues, the inbox and the Chime",
  },
  {
    file: "packages/core/src/chime/notifications.ts",
    find: '  return { key: interaction.id, scope: "installation" };',
    replace: "  return undefined;",
    describes: "a press retried in the Chime and handled twice",
  },
  {
    file: "packages/core/src/chime/notifications.ts",
    find: 'idempotency.key, scope: "installation"',
    replace: 'idempotency.key, scope: "runtime"',
    describes: "a press of a Chime handled again after a restart",
  },
  {
    file: "packages/core/src/chime/notifications.ts",
    find: 'interaction.id, scope: "installation"',
    replace: 'interaction.id, scope: "runtime"',
    describes: "a press of a Chime handled again by the next Junction",
  },
  {
    file: "packages/core/src/chime/notifications.ts",
    find: " && idempotency.key.length <= IDENTIFIER_LENGTH",
    replace: "",
    describes: "a press of a Chime lost for its long message id",
  },
  {
    file: "packages/core/src/chime/notifications.ts",
    find: "          age: timestamp - press.captured.at,\n",
    replace: "",
    describes: "a press that grows younger on its way out of the Chime",
  },
  {
    file: "packages/core/src/chime/notifications.ts",
    find: "          sink.fail(getUnroutedError(press));\n",
    replace: "",
    describes: "a press that no route takes and nobody hears of",
  },
  {
    file: "packages/core/src/utils/internal/inbox/Inbox.ts",
    find: "      candidate.timestamp + candidate.lifetime,\n",
    replace: "",
    describes: "an intent that outlives what its provider says",
  },
  {
    file: "packages/core/src/utils/Junction.ts",
    find: "getClaimedLifetime(observation.expires) + receipt.timestamp - timestamp",
    replace: "getClaimedLifetime(observation.expires)",
    describes: "a slow launch read that eats the lifetime its provider gave",
  },
  {
    file: "packages/core/src/utils/internal/sources/getClaimedLifetime.ts",
    find: " || !Number.isFinite(lifetime)",
    replace: "",
    describes: "a lifetime that is no number written into a deadline",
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
  {
    file: "packages/adapters/react-native/src/linking.ts",
    find: "      dispose: () => subscription.remove(),",
    replace: "      dispose: () => {},",
    describes: "a Linking listener that stays after the end",
  },
  {
    file: "packages/adapters/react-native/src/linking.ts",
    find: "      sink.push({ input: { url } });",
    replace: "",
    describes: "a link that comes while the app runs, lost",
  },
  {
    file: "packages/adapters/branch/src/branch.ts",
    find: "        sink.fail(event.error);\n\n        return;",
    replace: "        return;",
    describes: "an error of Branch that nobody hears of",
  },
  {
    file: "packages/adapters/branch/src/branch.ts",
    find: "    return { dispose: () => unsubscribe() };",
    replace: "    return { dispose: () => {} };",
    describes: "a Branch listener that stays after the end",
  },
  {
    file: "packages/adapters/branch/src/branch.ts",
    find: "uri: event.uri ?? null",
    replace: "uri: null",
    describes: "a Branch link without its address",
  },
  {
    file: "packages/adapters/appsflyer/src/appsFlyer.ts",
    find: '        deferred: typeof deferred === "boolean" ? deferred : undefined,',
    replace: "        deferred: undefined,",
    describes: "a deferred AppsFlyer link not claimed as deferred",
  },
  {
    file: "packages/adapters/appsflyer/src/appsFlyer.ts",
    find: "        sink.fail(error);\n\n        return;",
    replace: "        return;",
    describes: "an error of AppsFlyer that nobody hears of",
  },
  {
    file: "packages/adapters/appsflyer/src/appsFlyer.ts",
    find: ".catch((error: unknown) => sink.fail(error));",
    replace: ".catch(() => {});",
    describes:
      "an AppsFlyer listener that was never registered, and nobody hears of it",
  },
  {
    file: "packages/adapters/appsflyer-v6/src/appsFlyer.ts",
    find: "        deferred: result.isDeferred,",
    replace: "",
    describes: "a deferred link of AppsFlyer 6 not claimed as deferred",
  },
  {
    file: "packages/adapters/appsflyer-v6/src/appsFlyer.ts",
    find: "        sink.fail(result.data);\n\n        return;",
    replace: "        return;",
    describes: "an error of AppsFlyer 6 that nobody hears of",
  },
  {
    file: "packages/adapters/appsflyer-v6/src/appsFlyer.ts",
    find: "    return { dispose: () => remove() };",
    replace: "    return { dispose: () => {} };",
    describes: "an AppsFlyer 6 listener that stays after the end",
  },
  {
    file: "packages/adapters/adjust/src/adjust.ts",
    find: "      if (deeplink === undefined) {\n        return;\n      }\n",
    replace: "",
    describes: "an install without a deferred link pushed as one",
  },
  {
    file: "packages/adapters/detour/src/detour.ts",
    find: "        if (url === undefined) {\n          return null;\n        }\n",
    replace: "",
    describes: "a launch without a Detour link read as a link",
  },
  {
    file: "packages/adapters/detour/src/detour.ts",
    find: "      dispose: () => subscription.remove(),",
    replace: "      dispose: () => {},",
    describes: "a Detour listener that stays after the end",
  },
  {
    file: "packages/adapters/expo-notifications/src/notifications.ts",
    find: "        const response = sdk.getLastNotificationResponse();",
    replace: "        const response = null;",
    describes: "the press that started the app, lost",
  },
  {
    file: "packages/adapters/expo-notifications/src/notifications.ts",
    find: "      dispose: () => subscription.remove(),",
    replace: "      dispose: () => {},",
    describes: "a notification listener that stays after the end",
  },
  {
    file: "packages/adapters/expo-notifications/src/utils/getPressObservation.ts",
    find: "JSON.stringify([request.identifier, actionIdentifier])",
    replace: "JSON.stringify([request.identifier])",
    describes: "two buttons of one notification taken for one press",
  },
  {
    file: "packages/adapters/expo-quick-actions/src/quickActions.ts",
    find: "      dispose: () => subscription.remove(),",
    replace: "      dispose: () => {},",
    describes: "a shortcut listener that stays after the end",
  },
  {
    file: "packages/adapters/expo-quick-actions/src/quickActions.ts",
    find: "      sink.push(getActionObservation(action));",
    replace: "",
    describes: "a shortcut pressed while the app runs, lost",
  },
  {
    file: "packages/integrations/silo/src/silo.ts",
    find: "    return value.flush();",
    replace:
      "    value.flush().catch(() => {});\n\n    return Promise.resolve();",
    describes: "a write told as stored before Silo has stored it",
  },
  {
    file: "packages/integrations/silo/src/silo.ts",
    find: "    await value.hydrated();\n",
    replace: "",
    describes: "an inbox read before Silo has read it",
  },
  {
    file: "packages/react/src/hooks/useIntent.ts",
    find: "    return slot.settle;",
    replace: "    return () => {};",
    describes: "a screen that is gone and whose attempt still runs",
  },
  {
    file: "packages/react/src/hooks/useIntent.ts",
    find: "  }, [slot, junction, name, scope, fallback, timeout, label]);",
    replace: "  }, [slot, junction, name, fallback, timeout, label]);",
    describes: "a screen whose scope changes and nobody notices",
  },
  {
    file: "packages/react/src/hooks/useIntent.ts",
    find: "return handleIntent(payload, execution);",
    replace: "return handler(payload, execution);",
    describes: "a screen that runs the handler of its first render",
  },
  {
    file: "packages/react/src/hooks/useIntent.ts",
    find: "    return slot.settle;",
    replace: "    return slot.close;",
    describes:
      "a Suspense fallback that interrupts the attempt of the screen behind it",
  },
  {
    file: "packages/react/src/hooks/useIntent.ts",
    find: "    [slot, junction, name, scope, fallback, timeout, label],",
    replace: "    [slot, junction, name, fallback, timeout, label],",
    describes: "a changed scope that keeps the lease of the old one",
  },
  {
    file: "packages/react/src/hooks/useIntent.ts",
    find: "  useEffect(() => slot.hide, [slot]);",
    replace: "",
    describes: "a hidden Activity that keeps its intents",
  },
  {
    file: "packages/react/src/hooks/internal/ConsumerSlot.ts",
    find: "    this.settle();\n",
    replace: "",
    describes:
      "a scope that changed behind a Suspense fallback and is never taken",
  },
  {
    file: "packages/react/src/hooks/internal/ConsumerSlot.ts",
    find: "    if (this.#consumer === null) {",
    replace: "    if (this.#consumer === null || !this.#isEnding) {",
    describes: "a screen that registers a second consumer when it shows again",
  },
  {
    file: "packages/react/src/hooks/internal/ConsumerSlot.ts",
    find: "    queueMicrotask(this.settle);\n",
    replace: "",
    describes:
      "a screen that leaves behind a Suspense fallback and still takes an intent",
  },
  {
    file: "packages/react/src/hooks/internal/ConsumerSlot.ts",
    find: "    this.#isEnding = false;\n",
    replace: "",
    describes: "a consumer that ends because the one before it ended",
  },
  {
    file: "packages/react/src/hooks/useIntent.ts",
    find: "slot.isOpen && isReady()",
    replace: "isReady()",
    describes: "a screen that takes an intent in the commit that hides it",
  },
  {
    file: "packages/react/src/hooks/useIntent.ts",
    find: "  useEffect(() => slot.hide, [slot]);",
    replace: "  useEffect(() => slot.close, [slot]);",
    describes:
      "an attempt that Strict Mode interrupts when a Suspense fallback goes away",
  },
  {
    file: "packages/react/src/hooks/internal/ConsumerSlot.ts",
    find: "isRunning || (!this.#isEnding && !this.#isHidden)",
    replace: "!this.#isEnding && !this.#isHidden",
    describes:
      "an attempt that a neighbor interrupts while Strict Mode shows the screen again",
  },
  {
    file: "packages/react/src/hooks/internal/ConsumerSlot.ts",
    find: "(!this.#isEnding && !this.#isHidden)",
    replace: "!this.#isHidden",
    describes: "a screen that is gone and takes the intent whose turn is next",
  },
  {
    file: "packages/react/src/hooks/internal/ConsumerSlot.ts",
    find: "    this.#isHidden = false;\n",
    replace: "",
    describes: "a consumer that ends after Strict Mode mounted it again",
  },
  {
    file: "packages/react/src/hooks/internal/ConsumerSlot.ts",
    find: " && !this.#signal.aborted",
    replace: "",
    describes: "a hidden screen that takes an intent because it once had one",
  },
  {
    file: "packages/react/src/hooks/internal/SelectionMemo.ts",
    find: "Object.is(this.#memo.snapshot, snapshot)",
    replace: "true",
    describes: "a selection that stays as it was first",
  },
  {
    file: "packages/react/src/hooks/internal/useObservableValue.ts",
    find: "[select])",
    replace: "[])",
    describes: "a selector that is never exchanged",
  },
];
