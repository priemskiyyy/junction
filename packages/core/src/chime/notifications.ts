import type { ChimePress } from "src/chime/types/ChimePress";
import type { ChimeSourceOptions } from "src/chime/types/ChimeSourceOptions";
import type { IncomingSource } from "src/types/IncomingSource";
import type { SourceObservation } from "src/types/SourceObservation";
import { IDENTIFIER_LENGTH } from "src/utils/constants/limits";

const getOccurrence = (
  { interaction }: ChimePress,
  idempotency: { key: string } | null,
): SourceObservation<ChimePress>["interaction"] => {
  if (idempotency !== null && idempotency.key.length <= IDENTIFIER_LENGTH) {
    return { key: idempotency.key, scope: "installation" };
  }

  return { key: interaction.id, scope: "runtime" };
};

/**
 * A source over the presses and actions of a Chime. It is the one consumer of
 * the Chime's queue and only passes them on, so everything that waits, waits
 * in Junction. What Junction cannot take now stays in the Chime as `failed`.
 *
 * @example
 * ```ts
 * import { notifications } from "@priemskiyyy/junction/chime";
 *
 * const junction = new Junction({ intents, sources: { presses: notifications({ chime }) }, routes });
 * ```
 */
export const notifications = <TPress extends ChimePress, TChime>({
  chime,
  now = Date.now,
}: ChimeSourceOptions<TPress, TChime>): IncomingSource<TPress, TChime> => ({
  name: "chime",
  native: chime,
  resource: "notifications",
  attach: (sink) => {
    const registration = chime.interactions.consume(
      async (press, { signal, idempotency }) => {
        const timestamp = now();

        const admission = await sink.push({
          input: press,
          age: timestamp - press.captured.at,
          expires:
            press.expires === null
              ? undefined
              : { in: press.expires.at - timestamp },
          interaction: getOccurrence(press, idempotency),
        });

        if (
          admission.status === "rejected" &&
          (admission.retryable || admission.reason === "disposed")
        ) {
          throw new Error(
            `Junction did not take the press: ${admission.reason}.`,
          );
        }

        // The Chime gave up on this attempt meanwhile and keeps the press as uncertain, but it is settled here.
        if (signal.aborted) {
          await chime.interactions.discard(press.interaction.id);
        }
      },
      { ready: true },
    );

    return { dispose: registration.dispose };
  },
});
