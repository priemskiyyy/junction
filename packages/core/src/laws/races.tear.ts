import { assert, choice, host, test } from "@anomaly/tear/mbt";
import { ACTS, INSIDE } from "src/laws/acts.fixture";
import { bringHome } from "src/laws/bringHome.fixture";
import { createWorld } from "src/laws/createWorld.fixture";
import { findBroken } from "src/laws/findBroken.fixture";
import { installTimers } from "src/laws/installTimers.fixture";
import { settle } from "src/laws/settle.fixture";
import type { Act } from "src/laws/types/Act";
import type { World } from "src/laws/types/World";

/*
 * Who comes first: the link, the person, the screen, the storage or the end of the process, also from
 * inside of a callback, and with a storage that keeps a write, loses it, or keeps it and says it did not.
 *
 * `orders.test.ts` plays every short story with the same promises. This one plays long ones, and Tear
 * shortens what fails.
 */

type Move = { act: Act; inside: boolean };

const observe = (world: World) => {
  const known = [...world.known.values()];
  const inbox = world.app().junction.inbox.get();

  return {
    broken: findBroken(world),
    isInterrupted: inbox.some(({ state }) => state === "interrupted"),
    isHandled: known.some(({ isHandled }) => isHandled),
    isMismatched: inbox.some(
      (entry) =>
        entry.state === "pending" &&
        entry.waiting.reason === "account-mismatch",
    ),
    isUnconfirmed: inbox.some(
      (entry) =>
        entry.state === "pending" && entry.waiting.reason === "storage",
    ),
  };
};

const application = host<World, Move, null, ReturnType<typeof observe>>({
  open: async () => {
    const world = createWorld({ inside: null, isSlow: false }, installTimers());

    await settle(world);

    return world;
  },
  act: async (world, { act, inside }) => {
    if (inside) {
      world.plan(act);
    } else {
      world.perform(act);
    }

    await settle(world);

    return null;
  },
  observe,
  close: async (world) => {
    if (!world.isDisposed()) {
      const left = await bringHome(world);

      assert(left === null, `in the end nothing waits, and not: ${left ?? ""}`);
    }

    world.clock.uninstall();
  },
});

// Without these a story hardly gets anywhere, and the end ends all of it.
const WEIGHTS: Partial<Record<Act, number>> = {
  store: 120,
  press: 12,
  "link for ada": 24,
  mount: 32,
  "ada signs in": 28,
  "grace signs in": 12,
  commit: 24,
  answer: 32,
  recover: 16,
  flush: 16,
  ready: 16,
  "the rival unmounts": 24,
  restart: 8,
  expire: 2,
  dispose: 1,
};

const CHOICES = [
  ...ACTS.flatMap((act) => {
    // Its storage is never slow, so there is nothing to open.
    if (act === "storage opens") {
      return [];
    }

    return [choice<Move>({ act, inside: false }, WEIGHTS[act] ?? 6)];
  }),
  ...INSIDE.map((act) => choice<Move>({ act, inside: true }, 1)),
];

export default test<Move, undefined, { application: typeof application }>({
  id: "who-comes-first",
  description:
    "Links, people, screens, writes, restarts and the end in any order, also from inside of a callback: every promise of the docs holds after each of them.",
  maxSteps: 60,
  hosts: { application },
  cover: {
    "an effect was handled": 5,
    "an intent was interrupted": 15,
    "a link waited for its own account": 10,
    "an intent waited for the storage": 5,
  },
  choices: () => CHOICES,
  act: ({ hosts }, move) => {
    hosts.application.send(move);
  },
  check: (world) => {
    const seen = world.snapshots.application;

    if (seen.isHandled) {
      world.collect("an effect was handled");
    }

    if (seen.isInterrupted) {
      world.collect("an intent was interrupted");
    }

    if (seen.isMismatched) {
      world.collect("a link waited for its own account");
    }

    if (seen.isUnconfirmed) {
      world.collect("an intent waited for the storage");
    }

    assert(
      seen.broken === null,
      `every promise holds, and not: ${seen.broken ?? ""}`,
    );
  },
});
