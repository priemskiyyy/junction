/**
 * What the source reads of a press or an action that a Chime hands over. The
 * rest of it goes to your routes as it is, with the type of its schema.
 *
 * @example
 * ```ts
 * const press: ChimePress = { type: "message", action: "reply", interaction: { id: "interaction-1" }, captured: { at: 1_767_225_600_000 }, expires: null };
 * ```
 */
export type ChimePress = {
  /** The name of the notification in the schema of the Chime. */
  type: string;
  /** The button that was pressed, `null` for the notification itself. */
  action: string | null;
  /** The Chime's own name of this one press, the same when it is retried. No other press has it, not even after a restart. */
  interaction: { id: string };
  captured: { at: number };
  /** When the sender of the notification says it stops being valid. */
  expires: { at: number } | null;
};
