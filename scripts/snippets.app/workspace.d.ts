export declare const workspaceStore: {
  get: () => string;
  set: (next: string) => void;
  subscribe: (listener: () => void) => () => void;
};
