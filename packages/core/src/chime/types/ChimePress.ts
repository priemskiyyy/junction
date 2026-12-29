/**
 * What the source reads of a press or an action that a Chime hands over. The
 * rest of it goes to your routes as it is, with the type of its schema.
 *
 * @example
 * ```ts
 * const press: ChimePress = { interaction: { id: "interaction-1" }, captured: { at: 1_767_225_600_000 }, expires: null };
 * ```
 */
export type ChimePress = {
  /** The Chime's own name of this one press, the same when it is retried. */
  interaction: { id: string };
  captured: { at: number };
  /** When the sender of the notification says it stops being valid. */
  expires: { at: number } | null;
};
