import type { JunctionIdentity } from "src/types/JunctionIdentity";
import { RESTORING_IDENTITY } from "src/utils/constants/states";

// A store may change its object in place, so what was read is copied, or the next read would compare the object with itself.
export const getOwnIdentity = (
  identity: JunctionIdentity,
): JunctionIdentity => {
  if (identity.status !== "authenticated") {
    return Object.freeze({ status: identity.status });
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
