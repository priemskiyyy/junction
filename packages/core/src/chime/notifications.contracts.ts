import { expectTypeOf } from "vitest";

import { notifications } from "src/chime/notifications";
import type { ChimeLike } from "src/chime/types/ChimeLike";
import type { ChimePress } from "src/chime/types/ChimePress";
import { createMockSource } from "src/mock/createMockSource";
import type { IncomingSource } from "src/types/IncomingSource";

type Message = ChimePress & {
  type: "message";
  data: { conversationId: string };
} & (
    | { kind: "press"; action: null; input: undefined }
    | { kind: "action"; action: "reply"; input: string }
  );

type Reminder = ChimePress & {
  type: "reminder";
  data: { taskId: string };
  kind: "press";
  action: null;
  input: undefined;
};

type Interaction = Message | Reminder;

// As Chime 0.1.1 declares it for a schema of these two types, with what the source does not call.
type Chime = {
  start: () => Promise<{ status: "active" }>;
  interactions: {
    get: () => { id: string }[];
    consume: (
      handler: (
        interaction: Interaction,
        context: { signal: AbortSignal; idempotency: { key: string } | null },
      ) => void | Promise<void>,
      options: { ready: boolean; scope?: string | null },
    ) => {
      update: (options: { ready: boolean; scope?: string | null }) => void;
      dispose: () => void;
    };
    discard: (
      id: string,
    ) => Promise<{ status: "discarded" } | { status: "failed" }>;
  };
};

declare const chime: Chime;

expectTypeOf<Chime>().toExtend<ChimeLike<Interaction>>();
expectTypeOf(notifications({ chime })).toEqualTypeOf<
  IncomingSource<Interaction, Chime>
>();

notifications({ chime, now: undefined });

// @ts-expect-error The source takes the Chime, not its queue.
export const queue = notifications({ chime: chime.interactions });

// @ts-expect-error Another source has no queue of presses.
export const source = notifications({ chime: createMockSource().source });
