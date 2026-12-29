import type { ChimePress } from "src/chime/types/ChimePress";
import { createId } from "src/utils/common/createId";

export type Press = ChimePress & {
  type: "document";
  data: { workspaceId: string; documentId: string; accountId?: string };
  action: "archive" | null;
  input: undefined;
};

type State = "pending" | "handling" | "failed" | "uncertain";

type Handler = (
  press: Press,
  context: { signal: AbortSignal; idempotency: { key: string } | null },
) => void | Promise<void>;

type Entry = { press: Press; key: string | null; state: State };

const TIMEOUT = 30_000;

// Modelled on the queue of Chime 0.1.1: one consumer, one press at a time and oldest first, a press handed over only while the app is in front, a handler that returns removes its press, one that throws parks it as failed, and one abandoned by the background, its own disposal or the timeout parks it as uncertain and aborts.
export const createFakeChime = () => {
  const entries = new Map<string, Entry>();
  // Two of them never name two presses alike, not even after a restart.
  const runtime = createId();

  const state: {
    consumer: Handler | null;
    attempt: { entry: Entry; controller: AbortController } | null;
    behind: boolean;
    presses: number;
  } = { consumer: null, attempt: null, behind: false, presses: 0 };

  const abandon = () => {
    const { attempt } = state;

    if (attempt === null) {
      return;
    }

    state.attempt = null;
    attempt.entry.state = "uncertain";
    attempt.controller.abort();
  };

  const pump = () => {
    const entry = [...entries.values()].find((one) => one.state === "pending");

    if (
      entry === undefined ||
      state.consumer === null ||
      state.attempt !== null ||
      state.behind
    ) {
      return;
    }

    const attempt = { entry, controller: new AbortController() };
    const { consumer } = state;

    state.attempt = attempt;
    entry.state = "handling";

    const settle = (next: () => void) => {
      clearTimeout(timer);

      if (state.attempt !== attempt) {
        return;
      }

      state.attempt = null;
      next();
      pump();
    };

    const timer = setTimeout(() => {
      if (state.attempt === attempt) {
        abandon();
        pump();
      }
    }, TIMEOUT);

    new Promise<void>((resolve) =>
      resolve(
        consumer(entry.press, {
          signal: attempt.controller.signal,
          idempotency: entry.key === null ? null : { key: entry.key },
        }),
      ),
    ).then(
      () =>
        settle(() => {
          entries.delete(entry.press.interaction.id);
        }),
      () =>
        settle(() => {
          entry.state = "failed";
        }),
    );
  };

  const chime = {
    interactions: {
      get: () =>
        [...entries.values()].map((entry) => ({
          id: entry.press.interaction.id,
          state: entry.state,
        })),
      consume: (handler: Handler, { ready }: { ready: boolean }) => {
        if (state.consumer !== null) {
          throw new Error("INTERACTION_CONSUMER_CONFLICT");
        }

        if (ready) {
          state.consumer = handler;
        }

        pump();

        return {
          dispose: () => {
            if (state.consumer !== handler) {
              return;
            }

            state.consumer = null;
            abandon();
          },
        };
      },
      retry: (id: string, options: { uncertain?: boolean } = {}) => {
        const entry = entries.get(id);

        if (
          entry === undefined ||
          entry.state === "handling" ||
          entry.state === "pending" ||
          (entry.state === "uncertain" && options.uncertain !== true)
        ) {
          return Promise.resolve({ status: "failed" });
        }

        entry.state = "pending";
        pump();

        return Promise.resolve({ status: "pending" });
      },
      discard: (id: string) => {
        if (entries.get(id)?.state === "handling" || !entries.delete(id)) {
          return Promise.resolve({ status: "failed" });
        }

        return Promise.resolve({ status: "discarded" });
      },
    },
  };

  return {
    chime,
    press: ({
      key = null,
      expires = null,
      at = Date.now(),
      action = null,
      ...data
    }: Partial<Press["data"]> & {
      key?: string | null;
      expires?: { at: number } | null;
      at?: number;
      action?: Press["action"];
    } = {}) => {
      state.presses += 1;

      const id = `interaction-${runtime}-${state.presses}`;

      entries.set(id, {
        press: {
          type: "document",
          data: { workspaceId: "w-1", documentId: "d-1", ...data },
          action,
          input: undefined,
          interaction: { id },
          captured: { at },
          expires,
        },
        key,
        state: "pending",
      });
      pump();

      return id;
    },
    goBehind: () => {
      state.behind = true;
      abandon();
    },
    comeBack: () => {
      state.behind = false;
      pump();
    },
    consumers: () => Number(state.consumer !== null),
  };
};
