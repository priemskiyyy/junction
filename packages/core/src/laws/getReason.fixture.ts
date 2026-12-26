import type { World } from "src/laws/types/World";
import type { WaitingReason } from "src/types/WaitingReason";

/** Why this intent has to wait, by the table in docs/ownership-and-readiness.md. An empty list says that it can run. */
export const getReason = (world: World, id: string): WaitingReason[] => {
  const { junction, mounted, runs } = world.app();
  const entry = world.known.get(id);
  const identity = world.identity.get();

  if (mounted.length === 0) {
    return ["no-consumer"];
  }

  if (mounted.length > 1) {
    return ["ambiguous-consumer"];
  }

  if (!world.isReady()) {
    return ["consumer-not-ready"];
  }

  const isBusy =
    runs.length > 0 ||
    junction.inbox.get().some(({ state }) => state === "leased");

  const capacity: WaitingReason[] = isBusy ? ["capacity"] : [];

  if (entry?.name !== "open") {
    return capacity;
  }

  if (identity.status === "restoring") {
    return ["identity-restoring"];
  }

  if (identity.status === "anonymous") {
    return ["authentication"];
  }

  if (entry.account !== null && entry.account !== identity.account.id) {
    return ["account-mismatch"];
  }

  const status = junction.storage.status.get();

  if (status.state === "ready" && status.durability === "unconfirmed") {
    return ["storage", ...capacity];
  }

  return capacity;
};
