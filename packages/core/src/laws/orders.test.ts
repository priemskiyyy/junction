import { ACTS, INSIDE } from "src/laws/acts.fixture";
import { installTimers } from "src/laws/installTimers.fixture";
import { listOrders } from "src/laws/listOrders.fixture";
import { playStory } from "src/laws/playStory.fixture";
import type { Act } from "src/laws/types/Act";
import type { Story } from "src/laws/types/Story";
import { afterEach, beforeEach, expect, test } from "vitest";

/*
 * Every short order, and not only the ones that a generator likes: `interleavings.test.ts` plays long
 * random ones. Here everything is played once, also from inside of a callback, over a storage that
 * keeps, loses or does both, and over restarts.
 *
 * JUNCTION_DEPTH says how long the orders are. Each step more takes about 29 times longer.
 */
const DEPTH = Number.parseInt(process.env["JUNCTION_DEPTH"] ?? "2", 10);

/** The orders of the night take minutes. */
const PATIENCE = { timeout: 1_800_000 };

/** Where the short orders begin: a story of three steps alone hardly gets to a handler that runs. */
const BEGINNINGS: Pick<Story, "isSlow" | "acts">[] = [
  { isSlow: false, acts: [] },
  { isSlow: false, acts: ["press", "store"] },
  { isSlow: false, acts: ["ada signs in", "mount", "press", "store"] },
  { isSlow: false, acts: ["ada signs in", "mount", "press", "store", "store"] },
  {
    isSlow: false,
    acts: ["ada signs in", "mount", "notice", "press", "store"],
  },
  {
    isSlow: false,
    acts: ["ada signs in", "mount", "press", "store", "store", "commit"],
  },
  {
    isSlow: false,
    acts: [
      "ada signs in",
      "mount",
      "grace signs in",
      "ada signs in",
      "press",
      "store",
      "store",
      "grace signs in",
    ],
  },
  { isSlow: false, acts: ["press", "store", "restart"] },
  { isSlow: true, acts: ["press"] },
  {
    isSlow: true,
    acts: ["storage opens", "ada signs in", "press", "store", "restart"],
  },
];

/** What a link needs to be handled once, and what ends the process in between. */
const FEW: Act[] = [
  "press",
  "ada signs in",
  "grace signs in",
  "mount",
  "commit",
  "answer",
  "store",
  "restart",
];

const timers: { current: ReturnType<typeof installTimers> | null } = {
  current: null,
};

beforeEach(() => {
  timers.current = installTimers();
});

afterEach(() => {
  timers.current?.uninstall();
});

const expectPromises = async (story: Story) => {
  if (timers.current === null) {
    throw new Error("The timers are not installed.");
  }

  const { broken, callbacks } = await playStory(story, timers.current);

  if (broken !== null) {
    expect.fail(`${broken}: ${JSON.stringify(story)}`);
  }

  return callbacks;
};

test.each(BEGINNINGS)(
  "every order after $acts keeps every promise, with a slow storage: $isSlow",
  PATIENCE,
  async ({ isSlow, acts }) => {
    for (const order of listOrders(ACTS, DEPTH)) {
      await expectPromises({
        isSlow,
        acts: [...acts, ...order],
        inside: null,
      });
    }
  },
);

test(
  "every order of the few things that every link needs keeps every promise",
  PATIENCE,
  async () => {
    for (const acts of listOrders(FEW, DEPTH * 2)) {
      await expectPromises({ isSlow: false, acts, inside: null });
    }
  },
);

test.each(BEGINNINGS)(
  "whatever is done inside any callback after $acts keeps every promise, with a slow storage: $isSlow",
  PATIENCE,
  async ({ isSlow, acts: beginning }) => {
    for (const order of listOrders(ACTS, DEPTH - 2)) {
      const story = { isSlow, acts: [...beginning, ...order] };
      const callbacks = await expectPromises({ ...story, inside: null });

      // Without any there would be nothing to be inside of, and this test would say nothing.
      expect(callbacks).toBeGreaterThan(3);

      for (let at = 0; at < callbacks; at += 1) {
        for (const act of INSIDE) {
          await expectPromises({ ...story, inside: { at, act } });
        }
      }
    }
  },
);
