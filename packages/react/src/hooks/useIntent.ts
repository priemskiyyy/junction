import type { ConsumerOptions, IntentHandler } from "@priemskiyyy/junction";
import {
  useEffect,
  useEffectEvent,
  useInsertionEffect,
  useLayoutEffect,
  useState,
} from "react";
import { ConsumerSlot } from "src/hooks/internal/ConsumerSlot";
import { useJunction } from "src/hooks/useJunction";
import type {
  RegisteredExecution,
  RegisteredIntentName,
  RegisteredPayload,
} from "src/types/Register";

/**
 * Consumes one intent while the component is mounted. The handler, `match`
 * and `ready` are read from the latest commit whenever Junction needs them,
 * so an inline handler needs no `useCallback` and a render React abandons
 * never runs. `scope`, `fallback`, `timeout` and `name` identify the
 * consumer: changing one registers it anew, which interrupts its running
 * attempt, as a new `key` would. Nothing runs during render or on the server.
 * Unmounting interrupts a running attempt, and so does a hidden `Activity`. A
 * Suspense fallback shown in place of the component does not: it stays mounted
 * and stays the consumer.
 *
 * @example
 * ```tsx
 * useIntent(
 *   "openDocument",
 *   async ({ documentId }, { account, signal, reject, commit }) => {
 *     const access = await api.checkAccess({ documentId, account: account.id, signal });
 *
 *     if (!access.allowed) {
 *       return reject("not-authorized");
 *     }
 *
 *     return commit(() => navigation.navigate("Document", { documentId }));
 *   },
 *   { match: ({ workspaceId }) => workspaceId === currentWorkspaceId, ready: navigationReady },
 * );
 * ```
 */
export const useIntent = <TName extends RegisteredIntentName>(
  name: TName,
  handler: IntentHandler<RegisteredPayload<TName>, RegisteredExecution<TName>>,
  options: ConsumerOptions<RegisteredPayload<TName>> = {},
): void => {
  const junction = useJunction();

  const {
    match,
    ready = true,
    scope,
    fallback = false,
    timeout,
    name: label,
  } = options;

  const handleIntent = useEffectEvent(handler);

  const matchIntent = useEffectEvent(
    (payload: RegisteredPayload<TName>) =>
      match === undefined || match(payload),
  );

  const isReady = useEffectEvent(() => {
    if (typeof ready === "function") {
      return ready();
    }

    return ready;
  });

  const [slot] = useState(() => new ConsumerSlot());

  useInsertionEffect(
    () => slot.end,
    [slot, junction, name, scope, fallback, timeout, label],
  );

  // A Suspense fallback runs this cleanup too, and must not end the consumer.
  useLayoutEffect(() => {
    slot.open(() =>
      junction.subscribe(
        name,
        (payload, execution) => {
          slot.run(execution.signal);

          return handleIntent(payload, execution);
        },
        {
          match: (payload) => matchIntent(payload),
          ready: () => slot.isOpen && isReady(),
          fallback,
          scope,
          timeout,
          name: label,
        },
      ),
    );

    return slot.settle;
  }, [slot, junction, name, scope, fallback, timeout, label]);

  // A hidden Activity gives the consumer back.
  useEffect(() => slot.hide, [slot]);

  // What match and ready read may have changed with this commit.
  useLayoutEffect(() => {
    junction.refresh();
  });
};
