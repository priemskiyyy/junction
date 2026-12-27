import { getClaimedAge } from "src/utils/internal/sources/getClaimedAge";
import { expect, test } from "vitest";

test("a finite age is kept, one from the future is no age at all, and anything else is no claim", () => {
  expect(getClaimedAge(0)).toBe(0);
  expect(getClaimedAge(1_500.5)).toBe(1_500.5);
  expect(getClaimedAge(-1)).toBe(0);
  expect(getClaimedAge(undefined)).toBe(null);
  expect(getClaimedAge(Number.NaN)).toBe(null);
  expect(getClaimedAge(Number.POSITIVE_INFINITY)).toBe(null);
  expect(getClaimedAge(Number.NEGATIVE_INFINITY)).toBe(null);
});
