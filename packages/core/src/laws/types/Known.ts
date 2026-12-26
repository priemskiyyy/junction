/** What the world knows of one intent, without asking Junction again. */
export type Known = {
  id: string;
  name: "open" | "note";
  /** The occurrence it came from, or `null` where the provider named none. */
  key: string | null;
  /** The one account that it may ever run for, as soon as that is known. */
  account: string | null;
  /** How often its handler ran, over every restart. */
  runs: number;
  /** How often it may: once, and once more for each time that the application asked. */
  allowed: number;
  effects: number;
  /** Attempts that were stored as running and never reached the handler, because the process ended. */
  skipped: number;
  /** When the handler said that the next attempt may start. */
  notBefore: number;
  /** Whether the application heard that it is stored. */
  isStored: boolean;
  /** Whether a handler committed its effect and answered, in this process. */
  isHandled: boolean;
  /** The endings that the timeline told, in this process. */
  endings: string[];
};
