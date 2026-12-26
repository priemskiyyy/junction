import { ADA, GRACE, SECRET } from "src/laws/constants.fixture";
import { getReason } from "src/laws/getReason.fixture";
import { readStored } from "src/laws/readStored.fixture";
import type { World } from "src/laws/types/World";

type Law = { says: string; holds: (world: World) => boolean };

const getInbox = (world: World) => world.app().junction.inbox.get();

/** Whether the inbox is what it is for good: restored, and not disposed. */
const isSettled = (world: World) =>
  world.app().reading.isOpen && !world.isDisposed();

const isPresent = (world: World, id: string) =>
  getInbox(world).some((entry) => entry.id === id);

/** What the docs promise at every moment, each in the words of a reader. */
const LAWS: Law[] = [
  {
    // docs/delivery-and-recovery.md: the inbox holds every intent that has not ended.
    says: "an accepted intent is in the inbox, or its one ending was told",
    holds: (world) =>
      !isSettled(world) ||
      [...world.known.values()].every(
        ({ id, endings }) => endings.length === (isPresent(world, id) ? 0 : 1),
      ),
  },
  {
    // docs/delivery-and-recovery.md: the inbox holds nothing else.
    says: "the inbox holds only what was accepted",
    holds: (world) => getInbox(world).every(({ id }) => world.known.has(id)),
  },
  {
    // docs/ownership-and-readiness.md: why an intent waits.
    says: "an intent that waits says why, and one that can run does not wait",
    holds: (world) =>
      world.isDisposed() ||
      getInbox(world).every(
        (entry) =>
          entry.state !== "pending" ||
          getReason(world, entry.id).includes(entry.waiting.reason),
      ),
  },
  {
    // docs/persistence.md: what arrives while the storage restores is admitted after it.
    says: "a link that waited for the storage is answered when it is there",
    holds: (world) => !isSettled(world) || world.staged() === 0,
  },
  {
    // docs/execution.md: a commit latched is acknowledged, whatever invalidated it afterwards.
    says: "an effect that was committed is handled",
    holds: (world) =>
      !isSettled(world) ||
      [...world.known.values()].every(
        ({ endings, isHandled }) =>
          !isHandled || endings.includes("intent acknowledged"),
      ),
  },
  {
    // docs/execution.md: the signal aborts when the attempt is invalidated, and the tables say when.
    says: "the signal of a handler says whether it still has its lease",
    holds: (world) =>
      world
        .app()
        .runs.every(({ signal, isStale }) => signal.aborted === isStale()),
  },
  {
    // docs/delivery-and-recovery.md: a deadline ends what waits, and a retry starts when it is due.
    says: "nothing sleeps past its deadline or its retry",
    holds: (world) =>
      world.isDisposed() ||
      getInbox(world).every((entry) => {
        if (entry.state === "leased") {
          return true;
        }

        const isDue =
          entry.state === "retry-scheduled" &&
          entry.retry.at <= world.clock.now();

        return !isDue && entry.expires.at > world.clock.now();
      }),
  },
  {
    // docs/persistence.md: an outcome is written, and the occurrence of an ended intent stays a tombstone.
    says: "a storage that says committed holds what the inbox holds",
    holds: (world) => {
      const { junction, storage } = world.app();
      const status = junction.storage.status.get();

      if (status.state !== "ready" || status.durability !== "committed") {
        return true;
      }

      const { intents, ledger } = readStored(storage.control.stored());

      return [...world.known.values()].every(({ id, name, key, endings }) => {
        if (name === "note") {
          return true;
        }

        const isKept = intents.some((intent) => intent.id === id);
        const isTombstone = ledger.some(({ intent }) => intent.id === id);

        if (endings.length === 0) {
          return isKept;
        }

        return !isKept && (key === null || isTombstone);
      });
    },
  },
  {
    // docs/ownership-and-readiness.md: nothing ran, so nothing can have happened.
    says: "an intent whose handler never ran is not interrupted, unless by a restart",
    holds: (world) =>
      getInbox(world).every(
        (entry) =>
          entry.state !== "interrupted" ||
          entry.error.code === "PROCESS_RESTARTED" ||
          (world.known.get(entry.id)?.runs ?? 0) > 0,
      ),
  },
  {
    // docs/execution.md: the effect that must not happen twice.
    says: "an effect happens once, unless the application asked again",
    holds: ({ known }) =>
      [...known.values()].every(({ effects, allowed }) => effects <= allowed),
  },
  {
    // docs/security.md: diagnostics never carry a payload, a URL or an account.
    says: "nothing that is told about a link carries what is in it",
    holds: ({ told }) =>
      told.every(
        (text) => ![SECRET, ADA, GRACE].some((word) => text.includes(word)),
      ),
  },
  {
    // docs/writing-a-source.md and docs/writing-a-storage.md: the end is complete.
    says: "after the end nothing is left",
    holds: (world) => {
      if (!world.isDisposed()) {
        return true;
      }

      const { source, storage, reading } = world.app();

      // A storage is disposed after what is on its way there has landed.
      const isBusy =
        (reading.isAsked && !reading.isOpen) ||
        storage.control.writes.some(({ state }) => state === "pending");

      return (
        world.clock.pending() === 0 &&
        world.unanswered() === 0 &&
        source.control.listeners() === 0 &&
        storage.control.disposals() === (isBusy ? 0 : 1)
      );
    },
  },
];

/** The first promise this world saw broken, or `null`. */
export const findBroken = (world: World): string | null => {
  const [problem] = world.problems;

  if (problem !== undefined) {
    return problem;
  }

  return LAWS.find(({ holds }) => !holds(world))?.says ?? null;
};
