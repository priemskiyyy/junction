import type { testInboxStorage } from "src/testing/testInboxStorage";
import type { testIncomingSource } from "src/testing/testIncomingSource";
import { expect, vi } from "vitest";

type Suites = {
  testIncomingSource: typeof testIncomingSource;
  testInboxStorage: typeof testInboxStorage;
};

type Registered = { name: string; run: (context: unknown) => unknown };

class SkipSignal extends Error {}

/**
 * Runs a conformance suite and answers the names of the tests that fail,
 * instead of failing itself.
 */
export const collectComplaints = async (register: (suites: Suites) => void) => {
  const registered: Registered[] = [];

  vi.resetModules();
  vi.doMock("vitest", () => ({
    expect,
    vi,
    describe: (_name: string, block: () => void) => block(),
    test: (name: string, run: Registered["run"]) =>
      registered.push({ name, run }),
  }));

  try {
    register(await import("src/testing"));
  } finally {
    vi.doUnmock("vitest");
    vi.resetModules();
  }

  const complaints: string[] = [];

  const context = {
    skip: () => {
      throw new SkipSignal();
    },
  };

  for (const { name, run } of registered) {
    try {
      await run(context);
    } catch (error) {
      if (!(error instanceof SkipSignal)) {
        complaints.push(name);
      }
    }
  }

  return { complaints, count: registered.length };
};
