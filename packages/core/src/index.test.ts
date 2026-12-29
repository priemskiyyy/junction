import * as chime from "src/chime";
import * as api from "src/index";
import * as mock from "src/mock";
import * as testing from "src/testing";
import { expect, test } from "vitest";

test("every entry exports exactly its public runtime names", () => {
  expect(Object.keys(api).sort()).toEqual([
    "Junction",
    "JunctionError",
    "intent",
  ]);
  expect(Object.keys(chime)).toEqual(["notifications"]);
  expect(Object.keys(mock).sort()).toEqual([
    "createMockSource",
    "createMockStorage",
  ]);
  expect(Object.keys(testing).sort()).toEqual([
    "testInboxStorage",
    "testIncomingSource",
  ]);
});
