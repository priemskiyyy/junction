import {
  ADA,
  ENDINGS,
  EXPIRES_IN,
  GRACE,
  HANDLER_PATIENCE,
  PATIENCE,
  RETRY_AFTER,
  SECRET,
} from "src/laws/constants.fixture";
import type { installTimers } from "src/laws/installTimers.fixture";
import { readStored } from "src/laws/readStored.fixture";
import type { Act } from "src/laws/types/Act";
import type { Known } from "src/laws/types/Known";
import type { Run } from "src/laws/types/Run";
import type { Story } from "src/laws/types/Story";
import { createMockSource } from "src/mock/createMockSource";
import { createMockStorage } from "src/mock/createMockStorage";
import type { Admission } from "src/types/Admission";
import type { IntentExecution } from "src/types/IntentExecution";
import type { IntentOutcome } from "src/types/IntentOutcome";
import type { JunctionDiagnosticEvent } from "src/types/JunctionDiagnosticEvent";
import type { JunctionIdentity } from "src/types/JunctionIdentity";
import { assertUnreachable } from "src/utils/common/assertUnreachable";
import { ValueStore } from "src/utils/common/ValueStore";
import { INBOX_CAPACITY } from "src/utils/constants/limits";
import { intent } from "src/utils/intent";
import { Junction } from "src/utils/Junction";
import { JunctionError } from "src/utils/JunctionError";
import { z } from "zod";

const Page = z
  .object({ page: z.string(), account: z.string().optional() })
  .strict();

const Note = z.object({ note: z.string() }).strict();

const intents = {
  open: intent(Page, {
    account: ({ account }) => account,
    expires: { in: EXPIRES_IN },
    persist: { schema: Page },
  }),
  note: intent(Note, { expires: { in: EXPIRES_IN } }),
};

const PRESS = "press-1";

type Asked = Pick<Known, "name" | "key"> & {
  target: string | null;
  /** Who was signed in when it came. */
  here: string | null;
};

/** What Junction answers to a link, a press or a dispatch. */
const ANSWERS = ["intent accepted", "intent duplicate", "observation rejected"];

const getSignedIn = (id: string): JunctionIdentity => ({
  status: "authenticated",
  account: { id },
});

const getAccount = (identity: JunctionIdentity) => {
  if (identity.status !== "authenticated") {
    return null;
  }

  return identity.account.id;
};

/**
 * One person, one application that listens to everything Junction can tell, and the storage of its
 * device. A restart keeps the person, the storage and what the world knows, and nothing else. Each
 * callback has a number, and the one that the story names does something itself.
 */
export const createWorld = (
  { inside, isSlow }: Pick<Story, "inside" | "isSlow">,
  clock: ReturnType<typeof installTimers>,
) => {
  const identity = new ValueStore<JunctionIdentity>({ status: "anonymous" });
  const known = new Map<string, Known>();
  const problems: string[] = [];
  const told: string[] = [];
  /** The questions that Junction is answering right now, the innermost last. */
  const asking: Asked[] = [];
  /** The ones that wait until the storage restored, the oldest first. */
  const staged: Asked[] = [];
  /** Which intent a repeat was told to be, before the timeline told that intent. */
  const foretold = new Map<string, string>();

  let callbacks = 0;
  let planned: Act | null = null;
  let isDisposed = false;
  /** Whether `dispose()` has returned. Before that a listener may still find everything as it was. */
  let isEnded = false;
  let isReady = true;
  let unanswered = 0;
  let processes = 0;
  /** Counts what ends the lease of whoever runs: another person, or an owner that is not ready. */
  let changes = 0;
  /** Who was signed in when Junction heard of it last. */
  let heard = JSON.stringify(identity.get());
  const cancelled = new Set<string>();

  const handleCallback = (from: number) => {
    if (from !== processes) {
      return;
    }

    const at = callbacks;

    callbacks += 1;

    if (inside?.at === at) {
      performSafely(inside.act);
    }

    if (planned !== null) {
      const act = planned;

      planned = null;
      performSafely(act);
    }
  };

  /** Whoever comes and is gone again before Junction could hear of it has changed nothing. */
  const hearChange = () => {
    const next = JSON.stringify(identity.get());

    if (next !== heard) {
      heard = next;
      changes += 1;
    }
  };

  /** One life of the application, from its launch until the system ends it. */
  const launch = (stored: unknown) => {
    processes += 1;

    const number = processes;
    const source = createMockSource<{ url: string }>();

    const storage = createMockStorage(
      isSlow ? { stored, read: "hold" } : { stored },
    );

    const mounted: { rival: boolean; dispose: () => void }[] = [];
    const runs: Run[] = [];

    /** Whether the storage was asked what it holds, and whether it has answered. */
    const reading = { isAsked: false, isOpen: !isSlow };

    storage.control.hold();

    const junction = new Junction({
      intents,
      identity: {
        get: identity.get,
        // The system ended the older ones, so they hear nothing any more.
        subscribe: (listener) => {
          heard = JSON.stringify(identity.get());

          return identity.subscribe(() => {
            if (number === processes) {
              hearChange();
              listener();
            }
          });
        },
      },
      storage: {
        ...storage.storage,
        read: () => {
          reading.isAsked = true;

          return storage.storage.read();
        },
      },
      sources: { links: source.source },
      routes: ({ from }) => ({
        page: from.links.url({
          url: "app://pages/:page",
          intent: "open",
          payload: ({ params, query }) => ({
            page: params.page,
            account: query.single("account"),
          }),
        }),
      }),
      now: clock.now,
    });

    return { number, source, storage, junction, mounted, runs, reading };
  };

  let app = launch(undefined);

  // The application listened to its own store long before Junction did, so it hears of each change first.
  identity.subscribe(() => handleCallback(processes));

  /** Hears everything, and starts. Apart from `launch`, so that a callback finds the new application already. */
  const boot = () => {
    const { junction, number } = app;
    const isCurrent = () => number === processes;

    junction.diagnostics.events.subscribe((event) => {
      if (!isCurrent()) {
        return;
      }

      told.push(JSON.stringify(event));
      learn(event);

      if (event.intent !== null && ENDINGS.includes(event.type)) {
        known.get(event.intent.id)?.endings.push(event.type);
      }

      handleCallback(number);
    });
    junction.diagnostics.subscribe(() => {
      told.push(JSON.stringify(junction.diagnostics.get()));
      handleCallback(number);
    });
    junction.inbox.subscribe(() => handleCallback(number));
    junction.storage.status.subscribe(() => handleCallback(number));
    junction.source("links").status.subscribe(() => handleCallback(number));
    junction.start();
  };

  /** Links that waited for the storage are answered in the order in which they came, and every other one at once. */
  const learn = (event: JunctionDiagnosticEvent) => {
    if (!ANSWERS.includes(event.type)) {
      return;
    }

    const late = asking.length === 0 ? staged.shift() : undefined;

    // One that waited for the storage is accepted now, and belongs to who is here now.
    const asked =
      late === undefined
        ? asking.pop()
        : { ...late, here: getAccount(identity.get()) };

    if (asked === undefined) {
      return;
    }

    if (event.intent === null) {
      const open = [...known.values()].filter(
        ({ endings }) => endings.length === 0,
      );

      if (!isDisposed && open.length < INBOX_CAPACITY) {
        problems.push("a link that fits is accepted");
      }

      return;
    }

    const { id } = event.intent;
    const before = [...known.values()].find(({ key }) => key === asked.key);

    if (event.type === "intent duplicate") {
      if (asked.key !== null && before === undefined) {
        foretold.set(asked.key, id);

        return;
      }

      if (asked.key === null || before?.id !== id) {
        problems.push("only the same occurrence is a duplicate");
      }

      return;
    }

    if (asked.key !== null) {
      const same = before?.id ?? foretold.get(asked.key) ?? id;

      foretold.delete(asked.key);

      if (same !== id) {
        problems.push("the same occurrence is one intent");
      }
    }

    remember(id, asked);
  };

  const remember = (id: string, asked: Asked) =>
    known.set(id, {
      id,
      name: asked.name,
      key: asked.key,
      account: asked.name === "note" ? null : (asked.target ?? asked.here),
      runs: 0,
      allowed: 1,
      effects: 0,
      skipped: 0,
      notBefore: 0,
      isStored: false,
      isHandled: false,
      endings: [],
    });

  const receive = (
    question: Omit<Asked, "here">,
    ask: () => Promise<Admission>,
  ) => {
    const { number } = app;

    if (isDisposed) {
      return;
    }

    const asked = { ...question, here: getAccount(identity.get()) };

    unanswered += 1;
    asking.push(asked);

    const answer = ask();
    const at = asking.indexOf(asked);

    if (at !== -1) {
      asking.splice(at, 1);
      staged.push(asked);
    }

    answer.then(
      (admission) => {
        if (number !== processes) {
          return;
        }

        unanswered -= 1;

        if (!("intent" in admission)) {
          return;
        }

        // The timeline ends with Junction, also when a listener ends it before the admission was told.
        if (isDisposed && !known.has(admission.intent.id)) {
          remember(admission.intent.id, asked);
        }

        const entry = known.get(admission.intent.id);

        if (
          entry !== undefined &&
          "durability" in admission &&
          admission.durability === "committed"
        ) {
          entry.isStored = true;
        }
      },
      () => problems.push("an admission never rejects"),
    );
  };

  const push = (name: "press" | "link for ada") => {
    // No provider reports anything before somebody listens.
    if (app.source.control.attachments.length === 0) {
      return;
    }

    const account = name === "press" ? "" : `?account=${ADA}`;
    const observation = { input: { url: `app://pages/${SECRET}${account}` } };

    receive(
      {
        name: "open",
        key: name === "press" ? PRESS : null,
        target: name === "press" ? null : ADA,
      },
      () =>
        app.source.control.emit(
          name === "press"
            ? {
                ...observation,
                interaction: { key: PRESS, scope: "installation" },
              }
            : observation,
        ),
    );
  };

  const judgeRun = (
    execution: IntentExecution<string, boolean>,
    rival: boolean,
  ) => {
    const { id, name } = execution.intent;
    const entry = known.get(id);

    if (entry === undefined) {
      problems.push("a handler runs only for an intent that was accepted");

      return;
    }

    entry.runs += 1;

    if (entry.runs > entry.allowed) {
      problems.push("a handler runs once, unless the application asked again");
    }

    if (execution.attempt.number !== entry.runs + entry.skipped) {
      problems.push("only an attempt that ran is counted");
    }

    if (clock.now() < entry.notBefore) {
      problems.push("a retry waits as long as the handler said");
    }

    if (app.runs.length > 0) {
      problems.push("one handler runs at a time");
    }

    if (
      !isReady ||
      app.mounted.length !== 1 ||
      rival !== app.mounted[0]?.rival
    ) {
      problems.push("only the one owner runs, and only while it is ready");
    }

    if (isDisposed) {
      problems.push("nothing runs after the end");
    }

    if (execution.expires.at <= clock.now()) {
      problems.push("nothing runs after its deadline");
    }

    if (name === "note") {
      return;
    }

    const here = getAccount(identity.get());

    if (here === null || execution.account?.id !== here) {
      problems.push("an intent runs only while its account is signed in");
    }

    if (entry.account === null) {
      entry.account = here;
    }

    if (entry.account !== here) {
      problems.push("an intent never runs for another account");
    }

    const stored = readStored(app.storage.control.stored());
    const lease = stored.intents.find((candidate) => candidate.id === id);

    if (
      lease?.state.state !== "leased" ||
      lease.attempts !== execution.attempt.number
    ) {
      problems.push("a persistent handler runs after its lease was stored");
    }
  };

  const mount = (rival: boolean) => {
    const { junction, mounted, runs, number } = app;

    if (mounted.some((other) => other.rival === rival)) {
      return;
    }

    const handleIntent = (
      _payload: unknown,
      execution: IntentExecution<string, boolean>,
    ) => {
      if (number !== processes) {
        return undefined;
      }

      judgeRun(execution, rival);

      const began = { changes, time: clock.now() };
      const owner = mounted.find((other) => other.rival === rival);

      const isTakenAway = () =>
        isEnded ||
        changes !== began.changes ||
        cancelled.has(execution.attempt.id) ||
        !mounted.some((other) => other === owner);

      // Time alone takes nothing away before its timer runs, and none runs inside of a callback.
      const isStale = () =>
        isTakenAway() || clock.now() - began.time >= HANDLER_PATIENCE;

      return new Promise<IntentOutcome | undefined>((resolve, reject) => {
        const run: Run = {
          intent: execution.intent.id,
          commit: () =>
            execution.commit(() => {
              if (isTakenAway()) {
                problems.push("a handler that lost its lease commits nothing");
              }

              if (
                execution.account !== null &&
                execution.account.id !== getAccount(identity.get())
              ) {
                problems.push("nothing happens for somebody who is not here");
              }

              const entry = known.get(execution.intent.id);

              if (entry !== undefined) {
                entry.effects += 1;
              }

              handleCallback(number);
            }),
          reject: execution.reject,
          retry: execution.retry,
          resolve,
          fail: reject,
          committed: null,
          signal: execution.signal,
          isStale,
        };

        runs.push(run);
        execution.signal.addEventListener("abort", () =>
          handleCallback(number),
        );
        handleCallback(number);
      });
    };

    const options = { ready: () => isReady };

    const registrations = [
      junction.subscribe("open", handleIntent, options),
      junction.subscribe("note", handleIntent, options),
    ];

    mounted.push({
      rival,
      dispose: () => {
        for (const registration of registrations) {
          registration.dispose();
        }
      },
    });
  };

  const unmount = (rival: boolean) => {
    const index = app.mounted.findIndex((other) => other.rival === rival);

    if (index === -1) {
      return;
    }

    const [gone] = app.mounted.splice(index, 1);

    gone?.dispose();
  };

  /** The handler that runs answers. It is off the list first, because its answer can start the next one. */
  const answer = (settle: (run: Run) => void) => {
    const run = app.runs.shift();

    if (run === undefined) {
      return;
    }

    const entry = known.get(run.intent);

    if (entry !== undefined && run.committed !== null) {
      entry.isHandled = true;
    }

    settle(run);
  };

  const commit = () => {
    const [run] = app.runs;

    if (run?.committed !== null) {
      return;
    }

    try {
      run.committed = run.commit();
    } catch (error) {
      // A commit that is stale, or the second one, throws before its effect. Nothing else may come out of it.
      if (
        !(error instanceof JunctionError) ||
        !["STALE_EXECUTION", "ALREADY_SETTLED"].includes(error.code)
      ) {
        problems.push(`a commit threw ${String(error)}`);
      }
    }
  };

  const recover = () => {
    const entry = app.junction.inbox
      .get()
      .find(({ state }) => state === "failed" || state === "interrupted");

    if (entry === undefined) {
      return;
    }

    const mine = known.get(entry.id);

    if (mine === undefined) {
      return;
    }

    // It may run before the answer is heard.
    mine.allowed += 1;
    mine.notBefore = 0;
    app.junction.retry(entry.id).then(({ status }) => {
      if (status !== "applied") {
        mine.allowed -= 1;
      }
    });
  };

  const settleWrite = (
    settle: (write: (typeof app.storage.control.writes)[number]) => void,
  ) => {
    const write = app.storage.control.writes.find(
      ({ state }) => state === "pending",
    );

    if (write !== undefined) {
      settle(write);
    }
  };

  const flushStorage = () => {
    app.junction.storage.flush().then(({ state }) => {
      if (state === "hydrating") {
        problems.push("a flush waits until the storage restored");
      }
    });
  };

  const signIn = (next: JunctionIdentity) => {
    identity.set(next);
  };

  const cancel = () => {
    const [first] = app.junction.inbox.get();

    if (first === undefined) {
      return;
    }

    if (first.state === "leased") {
      cancelled.add(first.attempt.id);
    }

    app.junction.cancel(first.id);
  };

  const setReady = (next: boolean) => {
    changes += next ? 0 : 1;
    isReady = next;
    app.junction.refresh();
  };

  const pass = (duration: number) => {
    // A storage that never opens is blocked, which is a story of its own in persistence.test.ts.
    if (app.reading.isOpen) {
      clock.skip(duration);
    }
  };

  const restart = () => {
    const stored = app.storage.control.stored();

    clock.clear();
    unanswered = 0;
    isReady = true;

    asking.length = 0;
    staged.length = 0;
    foretold.clear();

    const { intents: kept, ledger } = readStored(stored);

    for (const entry of [...known.values()]) {
      const mine = kept.find(({ id }) => id === entry.id);
      const isKept = mine !== undefined;

      // The timeline ends with Junction, so an ending of its last moment is stored and was never told.
      if (
        !isDisposed &&
        entry.isStored &&
        !isKept &&
        entry.endings.length === 0
      ) {
        problems.push("what was told as stored is there after a restart");
      }

      if (!isKept && !ledger.some(({ intent: { id } }) => id === entry.id)) {
        known.delete(entry.id);
        continue;
      }

      const owner = mine?.binding.account?.id ?? null;

      // It binds at its first attempt, and that one may be stored although its handler never ran.
      if (entry.account === null) {
        entry.account = owner;
      }

      if (isKept && entry.account !== owner && entry.runs > 0) {
        problems.push("a stored intent keeps the account that it ran for");
      }

      // An ending that was never stored may come back, and then it is told as interrupted.
      entry.isHandled = false;
      entry.skipped = isKept ? mine.attempts - entry.runs : 0;
      entry.endings = isKept ? [] : ["before the restart"];
    }

    app = launch(stored);
    isDisposed = false;
    isEnded = false;
    boot();
  };

  const perform = (act: Act): void => {
    if (act === "press" || act === "link for ada") {
      push(act);
    } else if (act === "notice") {
      receive({ name: "note", key: null, target: null }, () =>
        app.junction.dispatch("note", { note: SECRET }),
      );
    } else if (act === "ada signs in") {
      signIn(getSignedIn(ADA));
    } else if (act === "grace signs in") {
      signIn(getSignedIn(GRACE));
    } else if (act === "sign out") {
      signIn({ status: "anonymous" });
    } else if (act === "identity restores") {
      signIn({ status: "restoring" });
    } else if (act === "mount" || act === "a rival mounts") {
      mount(act === "a rival mounts");
    } else if (act === "unmount" || act === "the rival unmounts") {
      unmount(act === "the rival unmounts");
    } else if (act === "ready" || act === "busy") {
      setReady(act === "ready");
    } else if (act === "commit") {
      commit();
    } else if (act === "answer") {
      answer(({ resolve, committed }) => resolve(committed ?? undefined));
    } else if (act === "refuse") {
      answer(({ resolve, reject }) => resolve(reject("not now")));
    } else if (act === "fail") {
      answer(({ fail }) => fail(new Error("the handler broke")));
    } else if (act === "again later") {
      answer(({ resolve, retry, intent: id }) => {
        const entry = known.get(id);

        if (entry !== undefined) {
          entry.allowed += 1;
          entry.notBefore = clock.now() + RETRY_AFTER;
        }

        resolve(retry({ after: RETRY_AFTER }));
      });
    } else if (act === "cancel") {
      cancel();
    } else if (act === "recover") {
      recover();
    } else if (act === "storage opens") {
      app.reading.isOpen = true;
      app.storage.control.read.settle();
    } else if (act === "store") {
      settleWrite((write) => write.commit());
    } else if (act === "lose" || act === "store unsure") {
      settleWrite((write) => write.fail({ committed: act !== "lose" }));
    } else if (act === "flush") {
      flushStorage();
    } else if (act === "restart") {
      restart();
    } else if (act === "wait" || act === "expire") {
      pass(act === "wait" ? PATIENCE : EXPIRES_IN);
    } else if (act === "dispose") {
      isDisposed = true;
      app.junction.dispose();
      isEnded = true;
    } else {
      assertUnreachable(act);
    }
  };

  const performSafely = (act: Act) => {
    try {
      perform(act);
    } catch (error) {
      problems.push(`"${act}" threw ${String(error)}`);
    }
  };

  boot();

  return {
    app: () => app,
    known,
    problems,
    told,
    identity,
    clock,
    callbacks: () => callbacks,
    isDisposed: () => isDisposed,
    isReady: () => isReady,
    unanswered: () => unanswered,
    staged: () => staged.length,
    /** The next callback, whichever it is, does this. */
    plan: (act: Act) => {
      planned = act;
    },
    perform: performSafely,
  };
};
