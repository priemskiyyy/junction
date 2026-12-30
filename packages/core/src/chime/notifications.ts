import type { ChimePress } from "src/chime/types/ChimePress";
import type { ChimeSourceOptions } from "src/chime/types/ChimeSourceOptions";
import type { Admission } from "src/types/Admission";
import type { IncomingSource } from "src/types/IncomingSource";
import type { SourceObservation } from "src/types/SourceObservation";
import { assertUnreachable } from "src/utils/common/assertUnreachable";
import { IDENTIFIER_LENGTH } from "src/utils/constants/limits";

const getOccurrence = (
  { interaction }: ChimePress,
  idempotency: { key: string } | null,
): SourceObservation<ChimePress>["interaction"] => {
  if (idempotency !== null && idempotency.key.length <= IDENTIFIER_LENGTH) {
    return { key: idempotency.key, scope: "installation" };
  }

  // The Chime's own id is random for each run, and the next Junction may get the same press with it.
  return { key: interaction.id, scope: "installation" };
};

const getUnroutedError = ({ type, action }: ChimePress) => {
  if (action === null) {
    return new Error(`No route takes a press of "${type}".`);
  }

  return new Error(`No route takes the action "${action}" of "${type}".`);
};

// Whether Junction answers for the press from here on. One disposed meanwhile may have lost what it took.
const isSettled = (
  admission: Admission,
  { disposed }: { disposed: boolean },
) => {
  if (
    admission.status === "accepted" ||
    admission.status === "duplicate" ||
    admission.status === "unconfirmed"
  ) {
    return !disposed;
  }

  if (admission.status === "rejected") {
    return !admission.retryable && admission.reason !== "disposed";
  }

  if (admission.status === "ignored") {
    return true;
  }

  return assertUnreachable(admission);
};

/**
 * A source over the presses and actions of a Chime. It is the one consumer of
 * the Chime's queue and only passes them on, so everything that waits, waits
 * in Junction. What Junction cannot take now stays in the Chime as `failed`,
 * and a press that no route takes is named by the error of the source's status.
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
    const state = { disposed: false };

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

        if (admission.status === "ignored") {
          sink.fail(getUnroutedError(press));
        }

        // Thrown so that the press stays in the Chime: as failed, or as the uncertain one it already is.
        if (!isSettled(admission, state)) {
          throw new Error("Junction does not keep the press.");
        }

        // The Chime gave up on this attempt meanwhile and keeps the press as uncertain, but it is settled here.
        if (signal.aborted) {
          await chime.interactions.discard(press.interaction.id);
        }
      },
      { ready: true },
    );

    return {
      dispose: () => {
        state.disposed = true;
        registration.dispose();
      },
    };
  },
});
