# Diagnostic events

Every event is `{ type, source, intent, timestamp, context }`:

- `source` is `{ name }`, the source's key in the Junction, or `null`.
- `intent` is `{ id }` or `null`.
- `context` is typed by `type`. An event with nothing to add has `context: null`.

`JunctionDiagnosticEvent<"retry scheduled">` names one member of the union.

## Lifecycle and identity

| Type                | Context                                                                      |
| ------------------- | ---------------------------------------------------------------------------- |
| `junction started`  | `null`                                                                       |
| `junction disposed` | `null`                                                                       |
| `identity changed`  | `{ status }`: `restoring`, `anonymous` or `authenticated`, never the account |

## Sources

| Type                    | Context                                                                                               |
| ----------------------- | ----------------------------------------------------------------------------------------------------- |
| `source attached`       | `null`                                                                                                |
| `source failed`         | `null`: its `attach` threw or answered something other than an attachment                             |
| `source error`          | `null`: the source reported a provider error through `sink.fail`                                      |
| `source dispose failed` | `null`                                                                                                |
| `initial read settled`  | `{ initial, late }`: `received`, `empty`, `failed` or `timed-out`, and whether past `timeout.initial` |
| `callback ignored`      | `null`: a provider called back after its source stopped                                               |

## Admission

| Type                   | Context                                                                                       |
| ---------------------- | --------------------------------------------------------------------------------------------- |
| `observation ignored`  | `{ reason }`: `no-route` or `owned-by-other-source`                                           |
| `observation rejected` | `{ reason }`: a `RejectionReason` such as `invalid-url`, `invalid-payload`, `ambiguous-route` |
| `intent accepted`      | `null`                                                                                        |
| `intent duplicate`     | `null`                                                                                        |

## Delivery and execution

| Type                  | Context                                                                                                                |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `intent waiting`      | `{ reason, consumers }`: the `WaitingReason` and how many consumers it is about                                        |
| `attempt started`     | `{ attempt: { id, number }, consumer: { id } }`: the lease                                                             |
| `attempt invalidated` | `{ reason, code }`: `reason` is `interrupted` with an interruption code, or `expired` or `cancelled` with `code: null` |
| `effect committed`    | `null`: `commit` latched the attempt                                                                                   |
| `execution blocked`   | `null`: an invalidated or timed-out handler still holds the slot                                                       |

The interruption codes:

- `EFFECT_UNCERTAIN`
- `OWNER_DISPOSED`
- `OWNER_UNMATCHED`
- `OWNER_NOT_READY`
- `SCOPE_CHANGED`
- `IDENTITY_CHANGED`
- `TIMED_OUT`
- `PROCESS_RESTARTED`

A lease can be undone before its handler runs: by a failed lease write, an identity change or a consumer that appeared meanwhile. It is then followed by `intent waiting`, or directly by the next `attempt started`, which reuses its attempt number.

## Outcomes

| Type                  | Context                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------ |
| `intent acknowledged` | `{ ignored }`: what the handler did after its commit, which the latch ignored: `threw`, `answered` or `null` |
| `intent rejected`     | `{ reason }`: the handler's                                                                                  |
| `intent failed`       | `{ code }`: `HANDLER_FAILED`, `INVALID_HANDLER_RESULT` or `ATTEMPTS_EXHAUSTED`                               |
| `intent interrupted`  | `{ code }`: an interruption code                                                                             |
| `retry scheduled`     | `{ after }`, in milliseconds                                                                                 |
| `intent expired`      | `{ running }`: whether a handler was running, so its effect may have happened                                |
| `intent cancelled`    | `{ running }`                                                                                                |

## Storage

| Type                     | Context                                                                                                          |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `intent quarantined`     | `{ reason }`: `unknown-intent`, `not-persistent`, `unsupported-version`, `binding-mismatch` or `invalid-payload` |
| `storage hydrated`       | `{ restored, quarantined }`, counts                                                                              |
| `storage blocked`        | `{ code }`: `STORAGE_READ_FAILED`, `STORAGE_CORRUPT` or `STORAGE_VERSION_UNSUPPORTED`                            |
| `storage write failed`   | `null`                                                                                                           |
| `storage reset`          | `null`                                                                                                           |
| `storage dispose failed` | `null`                                                                                                           |
