export declare const keyValue: {
  getString: (key: string) => string | undefined;
  set: (key: string, value: string) => void;
  setAsync: (key: string, value: string) => Promise<void>;
};
