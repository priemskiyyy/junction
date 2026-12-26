import { createMockSource } from "src/mock/createMockSource";
import { createMockStorage } from "src/mock/createMockStorage";
import { collectComplaints } from "src/testing/collectComplaints.fixture";
import type { IncomingSourceFixture } from "src/testing/types/IncomingSourceFixture";
import type { InboxSnapshot } from "src/types/InboxSnapshot";
import type { InboxStorage } from "src/types/InboxStorage";
import type { SourceObservation } from "src/types/SourceObservation";
import type { SourceSink } from "src/types/SourceSink";
import { expect, test } from "vitest";

type Input = { url: string };

type Fixture = IncomingSourceFixture<Input, object>;

const LINK: SourceObservation<Input> = { input: { url: "myapp://open" } };

/** A provider with a launch link, a miss, and a list of who listens. */
const createProvider = () => {
  const native = {};
  const sinks = new Set<SourceSink<Input>>();
  const state: { launch: SourceObservation<Input> | null } = { launch: null };

  const fixture: Fixture = {
    native,
    source: {
      name: "provider",
      native,
      resource: null,
      attach: (sink) => {
        sinks.add(sink);

        return {
          initial: () => state.launch,
          dispose: () => {
            sinks.delete(sink);
          },
        };
      },
    },
    open: () => sinks.forEach((sink) => sink.push(LINK)),
    launch: () => {
      state.launch = LINK;
    },
    miss: () => sinks.forEach((sink) => sink.fail(new Error("no match"))),
    listeners: () => sinks.size,
  };

  return { fixture, sinks, state };
};

type Provider = ReturnType<typeof createProvider>;

const complainAboutSource = (
  change: (provider: Provider) => Partial<Fixture>,
) =>
  collectComplaints(({ testIncomingSource }) =>
    testIncomingSource({
      name: "source",
      createFixture: () => {
        const provider = createProvider();

        return { ...provider.fixture, ...change(provider) };
      },
    }),
  );

test("a right source gets no complaint, with and without a launch link", async () => {
  await expect(complainAboutSource(() => ({}))).resolves.toEqual({
    complaints: [],
    count: 7,
  });

  await expect(
    collectComplaints(({ testIncomingSource }) =>
      testIncomingSource({
        name: "mock",
        createFixture: () => {
          const { source, control } = createMockSource<Input>();

          return {
            source,
            native: null,
            open: () => {
              control.emit(LINK);
            },
            listeners: control.listeners,
          };
        },
      }),
    ),
  ).resolves.toMatchObject({ complaints: [] });
});

const NAMED =
  "the source names itself, and creating it installs nothing on the provider";

const NATIVE =
  "native is the SDK the fixture gave the source, before and after start";

const SYNCHRONOUS =
  "start installs the provider listener synchronously, and a second start installs no other";

const ONE = "one actionable entry point becomes exactly one accepted intent";

const LAUNCH =
  "a launch entry point is admitted as initial, and without one the launch read reports no intent";

const MISS =
  "a result the provider does not report as actionable produces no intent";

const DISPOSE =
  "dispose removes every listener the source installed, and where its provider offers no removal, a callback after it is harmless";

const SOURCES: Record<
  string,
  { change: (provider: Provider) => Partial<Fixture>; fails: string }
> = {
  "has no name": {
    change: ({ fixture }) => ({ source: { ...fixture.source, name: "" } }),
    fails: NAMED,
  },
  "listens before it is attached": {
    change: ({ sinks }) => {
      sinks.add({
        push: () => Promise.resolve({ status: "ignored", reason: "no-route" }),
        fail: () => {},
      });

      return {};
    },
    fails: NAMED,
  },
  "hands out a copy of the SDK": {
    change: ({ fixture }) => ({ source: { ...fixture.source, native: {} } }),
    fails: NATIVE,
  },
  "listens a moment too late": {
    change: ({ fixture, sinks }) => ({
      source: {
        ...fixture.source,
        attach: (sink) => {
          queueMicrotask(() => sinks.add(sink));

          return {
            dispose: () => {
              sinks.delete(sink);
            },
          };
        },
      },
    }),
    fails: SYNCHRONOUS,
  },
  "pushes every link twice": {
    change: ({ sinks }) => ({
      open: () => {
        sinks.forEach((sink) => sink.push(LINK));
        sinks.forEach((sink) => sink.push(LINK));
      },
    }),
    fails: ONE,
  },
  "pushes no link": { change: () => ({ open: () => {} }), fails: ONE },
  "pushes its launch link instead of answering it": {
    change: ({ fixture, state }) => ({
      source: {
        ...fixture.source,
        attach: (sink) => {
          if (state.launch !== null) {
            sink.push(state.launch);
          }

          return fixture.source.attach(sink);
        },
      },
    }),
    fails: LAUNCH,
  },
  "answers no launch link": {
    change: () => ({ launch: () => {} }),
    fails: LAUNCH,
  },
  "pushes a miss": {
    change: ({ sinks }) => ({
      miss: () => sinks.forEach((sink) => sink.push(LINK)),
    }),
    fails: MISS,
  },
  "leaves its listener behind": {
    change: ({ fixture }) => ({
      source: {
        ...fixture.source,
        attach: (sink) => ({
          ...fixture.source.attach(sink),
          dispose: () => {},
        }),
      },
    }),
    fails: DISPOSE,
  },
  "throws at a callback after its end": {
    change: ({ sinks, fixture }) => ({
      detaches: false,
      open: () => {
        if (sinks.size === 0) {
          throw new Error("nobody listens");
        }

        return fixture.open();
      },
    }),
    fails: DISPOSE,
  },
};

test.each(Object.entries(SOURCES))(
  "a source that %s fails its test",
  async (_name, { change, fails }) => {
    const { complaints } = await complainAboutSource(change);

    expect(complaints).toContain(fails);
  },
);

type Disk = { stored: unknown };

const createDisk = (disk: Disk): InboxStorage => ({
  read: () => Promise.resolve(disk.stored),
  replace: (snapshot) => {
    disk.stored = snapshot;

    return Promise.resolve();
  },
});

const complainAboutStorage = (
  change: (disk: Disk) => {
    storage?: Partial<InboxStorage>;
    reopened?: Partial<InboxStorage>;
  },
) =>
  collectComplaints(({ testInboxStorage }) =>
    testInboxStorage({
      name: "storage",
      createFixture: () => {
        const disk: Disk = { stored: undefined };
        const { storage, reopened } = change(disk);

        return {
          storage: { ...createDisk(disk), ...storage },
          reopen: () => ({ ...createDisk(disk), ...reopened }),
        };
      },
    }),
  );

test("a right storage gets no complaint", async () => {
  await expect(complainAboutStorage(() => ({}))).resolves.toEqual({
    complaints: [],
    count: 5,
  });
  expect(createMockStorage().control.writes).toEqual([]);
});

const FRESH =
  "a fresh storage restores an empty inbox, and the Junction starts ready";

const SURVIVES =
  "an accepted intent survives a restart with its id, payload and deadline";

const GONE =
  "an acknowledged intent is gone after a restart, and a replay of its occurrence is a duplicate";

const INTERRUPTED =
  "an intent whose handler held the lease when the process ended comes back interrupted";

const STORAGES: Record<
  string,
  { change: Parameters<typeof complainAboutStorage>[0]; fails: string }
> = {
  "answers a text for nothing stored": {
    change: () => ({ storage: { read: () => Promise.resolve("") } }),
    fails: FRESH,
  },
  "forgets everything at a restart": {
    change: () => ({ reopened: { read: () => Promise.resolve(undefined) } }),
    fails: SURVIVES,
  },
  "says a write failed that did not": {
    change: (disk) => ({
      storage: {
        replace: (snapshot) => {
          disk.stored = snapshot;

          return Promise.reject(new Error("full"));
        },
      },
    }),
    fails: SURVIVES,
  },
  "keeps the first snapshot": {
    change: (disk) => ({
      storage: {
        replace: (snapshot) => {
          if (disk.stored === undefined) {
            disk.stored = snapshot;
          }

          return Promise.resolve();
        },
      },
    }),
    fails: GONE,
  },
  "loses the ledger": {
    change: (disk) => ({
      storage: {
        replace: (snapshot: InboxSnapshot) => {
          disk.stored = { ...snapshot, ledger: [] };

          return Promise.resolve();
        },
      },
    }),
    fails: GONE,
  },
  "keeps the state of the first write": {
    change: (disk) => ({
      storage: {
        replace: (snapshot: InboxSnapshot) => {
          disk.stored = JSON.parse(
            JSON.stringify(snapshot).replaceAll('"leased"', '"pending"'),
          );

          return Promise.resolve();
        },
      },
    }),
    fails: INTERRUPTED,
  },
};

test.each(Object.entries(STORAGES))(
  "a storage that %s fails its test",
  async (_name, { change, fails }) => {
    const { complaints } = await complainAboutStorage(change);

    expect(complaints).toContain(fails);
  },
);
