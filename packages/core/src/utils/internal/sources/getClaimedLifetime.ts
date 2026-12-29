import type { SourceObservation } from "src/types/SourceObservation";

export const getClaimedLifetime = (
  expires: SourceObservation<unknown>["expires"],
) => {
  if (expires === undefined || !Number.isFinite(expires.in)) {
    return Number.POSITIVE_INFINITY;
  }

  return expires.in;
};
