import type { Act } from "src/laws/types/Act";

/** Everything that can happen. */
export const ACTS: Act[] = [
  "press",
  "link for ada",
  "notice",
  "ada signs in",
  "grace signs in",
  "sign out",
  "identity restores",
  "mount",
  "unmount",
  "a rival mounts",
  "the rival unmounts",
  "ready",
  "busy",
  "commit",
  "answer",
  "refuse",
  "fail",
  "again later",
  "cancel",
  "recover",
  "storage opens",
  "store",
  "lose",
  "store unsure",
  "flush",
  "restart",
  "wait",
  "expire",
  "dispose",
];

const OUTSIDE: Act[] = ["restart", "wait", "expire"];

/** What can happen inside of a callback. A process does not end there, and none takes so long that a timer is late because of it. */
export const INSIDE = ACTS.filter((act) => !OUTSIDE.includes(act));
