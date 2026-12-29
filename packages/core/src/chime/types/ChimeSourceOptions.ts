import type { ChimeLike } from "src/chime/types/ChimeLike";
import type { ChimePress } from "src/chime/types/ChimePress";

/**
 * What `notifications` takes: the Chime your app starts, and its clock when
 * you gave it one.
 *
 * @example
 * ```ts
 * const options: ChimeSourceOptions<Interaction, typeof chime> = { chime };
 * ```
 */
export type ChimeSourceOptions<TPress extends ChimePress, TChime> = {
  chime: TChime & ChimeLike<TPress>;
  /** The `now` of the Chime, `Date.now` by default. */
  now?: (() => number) | undefined;
};
