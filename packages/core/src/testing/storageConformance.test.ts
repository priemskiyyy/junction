import { createMockStorage } from "src/mock/createMockStorage";
import { testInboxStorage } from "src/testing/testInboxStorage";
import type { InboxStorage } from "src/types/InboxStorage";

testInboxStorage({
  name: "mock",
  createFixture: () => {
    const first = createMockStorage();

    return {
      storage: first.storage,
      reopen: () =>
        createMockStorage({ stored: first.control.stored() }).storage,
    };
  },
});

/** Writes what a file or AsyncStorage writes, and takes its time for it. */
const createSlowStorage = (backend: { text: string }): InboxStorage => ({
  read: () => Promise.resolve(JSON.parse(backend.text)),
  replace: async (snapshot) => {
    const text = JSON.stringify(snapshot);

    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
    backend.text = text;
  },
});

testInboxStorage({
  name: "slow",
  createFixture: () => {
    const backend = { text: "null" };

    return {
      storage: createSlowStorage(backend),
      reopen: () => createSlowStorage(backend),
    };
  },
});
