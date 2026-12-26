type Timer = { at: number; callback: () => void };

/** A clock and timers that move only when the story says so. The runtime reads the timers of its host, so they are replaced there. */
export const installTimers = () => {
  const { setTimeout: hostSet, clearTimeout: hostClear } = globalThis;
  const timers = new Map<number, Timer>();
  let time = 1_000_000;
  let last = 0;

  Object.assign(globalThis, {
    setTimeout: (callback: () => void, delay = 0) => {
      last += 1;
      timers.set(last, { at: time + delay, callback });

      return last;
    },
    clearTimeout: (id: number) => {
      timers.delete(id);
    },
  });

  return {
    now: () => time,
    /** Time passes and no timer runs yet, as inside of a callback. */
    skip: (duration: number) => {
      time += duration;
    },
    /** Runs one timer that is due, the oldest first, and says whether there was one. */
    runNext: () => {
      const [due] = [...timers]
        .filter(([, { at }]) => at <= time)
        .sort(([, a], [, b]) => a.at - b.at);

      if (due === undefined) {
        return false;
      }

      const [id, { callback }] = due;

      timers.delete(id);
      callback();

      return true;
    },
    pending: () => timers.size,
    clear: () => timers.clear(),
    uninstall: () => {
      Object.assign(globalThis, {
        setTimeout: hostSet,
        clearTimeout: hostClear,
      });
    },
  };
};
