import { flush } from "src/laws/flush.fixture";
import type { World } from "src/laws/types/World";

/** Everything that is queued or due happens, one timer after the other. */
export const settle = async (world: World) => {
  await flush();

  while (world.clock.runNext()) {
    await flush();
  }
};
