export const ADA = "account-of-ada";

export const GRACE = "account-of-grace";

/** Stands in every payload and link, and nowhere in what is told about them. */
export const SECRET = "s3cret-token";

export const EXPIRES_IN = 600_000;

/** When an "again later" may run again. */
export const RETRY_AFTER = 1_000;

/** How long one attempt may run, by default. */
export const HANDLER_PATIENCE = 30_000;

/** Longer than a handler or a write may take, and than a retry waits. */
export const PATIENCE = 40_000;

export const ENDINGS = [
  "intent acknowledged",
  "intent rejected",
  "intent expired",
  "intent cancelled",
  "intent quarantined",
];
