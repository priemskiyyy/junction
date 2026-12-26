import { findBroken } from "src/laws/findBroken.fixture";
import { settle } from "src/laws/settle.fixture";
import type { Act } from "src/laws/types/Act";
import type { World } from "src/laws/types/World";

/** What a person and a device do in the end: everything works again, and everybody signs in once. */
const GOOD_DAY: Act[] = [
  "storage opens",
  "the rival unmounts",
  "mount",
  "ready",
  "store",
  "flush",
  "store",
  "commit",
  "answer",
  "store",
  "ada signs in",
  "store",
  "commit",
  "answer",
  "store",
  "grace signs in",
  "store",
  "commit",
  "answer",
  "store",
  // A retry that was asked for is due by then, and no deadline has passed.
  "wait",
  "store",
];

/** Each good day handles at least one intent, and a few more days are for what was asked again. */
const SPARE = 5;

/** Nothing waits for ever: after a few good days only what failed or was interrupted is left, which the application decides. */
export const bringHome = async (world: World): Promise<string | null> => {
  const isWaiting = () =>
    world
      .app()
      .junction.inbox.get()
      .some(({ state }) => state !== "failed" && state !== "interrupted");

  const enough = world.app().junction.inbox.get().length + SPARE;

  for (let day = 0; day < enough; day += 1) {
    if (day > 0 && !isWaiting()) {
      return null;
    }

    for (const act of GOOD_DAY) {
      world.perform(act);
      await settle(world);

      const broken = findBroken(world);

      if (broken !== null) {
        return `${broken}, after "${act}" on a good day`;
      }

      if (world.isDisposed()) {
        return null;
      }
    }
  }

  if (isWaiting()) {
    return "nothing waits for ever";
  }

  return null;
};
