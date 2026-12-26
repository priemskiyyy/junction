import { z } from "zod";

const Stored = z.looseObject({
  intents: z.array(
    z.looseObject({
      id: z.string(),
      attempts: z.number(),
      binding: z.looseObject({
        account: z.looseObject({ id: z.string() }).optional(),
      }),
      state: z.looseObject({ state: z.string() }),
    }),
  ),
  ledger: z.array(z.looseObject({ intent: z.looseObject({ id: z.string() }) })),
});

/** The intents and the occurrences that the storage holds. */
export const readStored = (snapshot: unknown) => {
  if (snapshot === undefined) {
    return { intents: [], ledger: [] };
  }

  return Stored.parse(snapshot);
};
