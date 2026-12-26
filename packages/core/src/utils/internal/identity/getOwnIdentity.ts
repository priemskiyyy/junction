import type { JunctionIdentity } from "src/types/JunctionIdentity";
import {
  ANONYMOUS_IDENTITY,
  RESTORING_IDENTITY,
} from "src/utils/constants/states";

// A store may change its object in place, so what was read is copied, or the next read would compare the object with itself.
export const getOwnIdentity = (
  identity: JunctionIdentity,
): JunctionIdentity => {
  if (identity.status === "anonymous") {
    return ANONYMOUS_IDENTITY;
  }

  // A store outside the types can have a word of its own, and nobody runs for a guess.
  if (identity.status !== "authenticated") {
    return RESTORING_IDENTITY;
  }

  const { id } = identity.account;

  // An id that is not a string would be stored where no restore could read it back.
  if (typeof id !== "string") {
    return RESTORING_IDENTITY;
  }

  return Object.freeze({
    status: "authenticated",
    account: Object.freeze({ id }),
  });
};
