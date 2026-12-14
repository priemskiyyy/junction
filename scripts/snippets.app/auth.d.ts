type AuthState =
  { state: "loading" } | { state: "ready"; user: { id: string } | null };

export declare const authStore: {
  get: () => AuthState;
  set: (next: AuthState) => void;
  subscribe: (listener: () => void) => () => void;
};
