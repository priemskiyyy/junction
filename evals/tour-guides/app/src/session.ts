/** Who is signed in on this phone: the id of a guide, or `null`. */
export type Session = {
  guide: () => string | null;
  onChange: (listener: () => void) => () => void;
};

export const createSession = (first: string | null = null) => {
  const listeners = new Set<() => void>();
  let guide = first;

  const session: Session = {
    guide: () => guide,
    onChange: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };

  return {
    session,
    signIn: (next: string | null) => {
      guide = next;

      for (const listener of [...listeners]) {
        listener();
      }
    },
  };
};
