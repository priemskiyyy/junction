import type { Act } from "src/laws/types/Act";

/** What happens one after the other, and what one callback does while it runs. */
export type Story = {
  /** Whether each launch waits for its storage until the act that opens it. */
  isSlow: boolean;
  acts: Act[];
  /** The callback with this number does this, counted over all callbacks of the story. */
  inside: { at: number; act: Act } | null;
};
