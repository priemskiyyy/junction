import { bringHome } from "src/laws/bringHome.fixture";
import { createWorld } from "src/laws/createWorld.fixture";
import { findBroken } from "src/laws/findBroken.fixture";
import type { installTimers } from "src/laws/installTimers.fixture";
import { settle } from "src/laws/settle.fixture";
import type { Story } from "src/laws/types/Story";

/** Plays one story and asks after each act. Then the person does all that is needed, and nothing may be left waiting. */
export const playStory = async (
  story: Story,
  clock: ReturnType<typeof installTimers>,
) => {
  clock.clear();

  const world = createWorld(story, clock);

  const answer = (after: string) => {
    const broken = findBroken(world);

    if (broken === null) {
      return null;
    }

    return {
      broken: `${broken}, after "${after}"`,
      callbacks: world.callbacks(),
      world,
    };
  };

  await settle(world);

  for (const act of story.acts) {
    world.perform(act);
    await settle(world);

    const broken = answer(act);

    if (broken !== null) {
      return broken;
    }
  }

  const callbacks = world.callbacks();

  if (!world.isDisposed()) {
    const left = await bringHome(world);

    if (left !== null) {
      return { broken: left, callbacks, world };
    }
  }

  world.perform("dispose");
  await settle(world);

  return answer("dispose") ?? { broken: null, callbacks, world };
};
