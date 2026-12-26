import type { IntentOutcome } from "src/types/IntentOutcome";

/** A handler that has not answered yet. */
export type Run = {
  intent: string;
  commit: () => IntentOutcome;
  reject: (reason: string) => IntentOutcome;
  retry: (options: { after: number }) => IntentOutcome;
  resolve: (outcome: IntentOutcome | undefined) => void;
  fail: (error: unknown) => void;
  committed: IntentOutcome | null;
  signal: AbortSignal;
  /** Whether something has happened since it began that takes its lease away. */
  isStale: () => boolean;
};
