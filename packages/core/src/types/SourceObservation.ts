/**
 * One thing a source observed: the normalized input, what the provider says
 * about deferral, how old it is and how long it stays valid when the source
 * knows, and an occurrence identity only when the provider documents one.
 *
 * @example
 * ```ts
 * sink.push({ input: { url }, deferred: false });
 * ```
 */
export type SourceObservation<TInput> = {
  input: TInput;
  /** What the provider claims; absent when it says nothing. */
  deferred?: boolean | undefined;
  /** How many milliseconds ago it came, counted back from the push or from the launch read's answer; the deadline counts from then. Absent, a push counts from itself and a launch read from its start. */
  age?: number | undefined;
  /** How many milliseconds are left until the provider says it stops being valid, counted from the push or from the launch read's answer. The intent expires then, unless its own deadline comes first. */
  expires?: { in: number } | undefined;
  /** The provider's identifier of this one occurrence, so a repeat of it is a duplicate; never a link, notification or campaign id. */
  interaction?: { key: string; scope: "runtime" | "installation" } | undefined;
};
