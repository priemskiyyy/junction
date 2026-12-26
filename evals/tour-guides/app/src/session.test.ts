import { createSession } from "src/session";
import { expect, test } from "vitest";

test("a session tells who is signed in", () => {
  const { session, signIn } = createSession();

  expect(session.guide()).toBeNull();
  signIn("ada");
  expect(session.guide()).toBe("ada");
});
