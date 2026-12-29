import type { SourceObservation } from "src/types/SourceObservation";

export const getClaimedLifetime = (
  expires: SourceObservation<unknown>["expires"],
) => {
  const lifetime = expires?.in;

  if (lifetime === undefined || !Number.isFinite(lifetime)) {
    return Number.POSITIVE_INFINITY;
  }

  return lifetime;
};
