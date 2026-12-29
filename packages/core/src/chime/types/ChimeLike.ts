import type { ChimePress } from "src/chime/types/ChimePress";

/**
 * The part of a Chime from `@priemskiyyy/chime` that the source calls: its
 * queue of presses and actions.
 *
 * @example
 * ```ts
 * const queue: ChimeLike<Interaction> = chime;
 * ```
 */
export type ChimeLike<TPress extends ChimePress> = {
  interactions: {
    consume: (
      handler: (
        press: TPress,
        context: {
          signal: { aborted: boolean };
          idempotency: { key: string } | null;
        },
      ) => Promise<void>,
      options: { ready: boolean },
    ) => { dispose: () => void };
    discard: (id: string) => Promise<unknown>;
  };
};
