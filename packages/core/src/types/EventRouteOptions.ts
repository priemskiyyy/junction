import type { IntentInput } from "src/types/IntentInput";
import type { RouteCandidate } from "src/types/internal/RouteCandidate";

/**
 * An event route: which inputs it takes, the intent it produces, and the
 * payload it builds, which the intent's schema then validates. A `match` that
 * compares a discriminant of the input narrows what `payload` gets.
 *
 * @example
 * ```ts
 * from.referrals.event({
 *   intent: "openDocument",
 *   match: ({ params }) => params.action === "open-document",
 *   payload: ({ params }) => ({ documentId: params.document_id }),
 * });
 * ```
 */
export type EventRouteOptions<
  TIntents,
  TInput,
  TName extends keyof TIntents & string,
  TMatched extends TInput = TInput,
> = {
  intent: TName;
  /** Every input matches without it. */
  match?: ((input: TInput) => input is TMatched) | ((input: TInput) => boolean);
  // A method, so that one route table holds the routes of every intent.
  payload(input: TMatched): RouteCandidate<IntentInput<TIntents[TName]>>;
};
