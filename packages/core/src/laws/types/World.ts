import type { createWorld } from "src/laws/createWorld.fixture";

/** An application over Junction, as `createWorld` builds it. */
export type World = ReturnType<typeof createWorld>;
