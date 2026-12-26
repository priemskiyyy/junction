import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import path from "node:path";
import { mutants } from "./mutants.mjs";
import { workspace } from "./packages.mjs";

// `pnpm test:mutation expiry` runs only the mistakes that say so, or that are in a file with that name.
const [, , wanted = ""] = process.argv;

// Runs that share the machine are slow, so one that is not over by then proves nothing yet. It runs again on a quiet one, where a whole package takes a few seconds.
const PATIENCE = 60_000;
const PATIENCE_ALONE = 90_000;

// The first run of a package on a cold machine, which has to be green before anything is planted.
const PATIENCE_BASELINE = 300_000;

// How Vitest says that a test ran out of time. That is no test that noticed something.
const isTimeout = ({ message }) => /timed out in \d+ms/i.test(message);

for (const { file, find, describes } of mutants) {
  const places =
    readFileSync(path.join(workspace, file), "utf8").split(find).length - 1;

  if (places !== 1) {
    console.error(
      `"${describes}" fits ${places} places in ${file}. It has to fit one:\n${find}`,
    );
    process.exit(1);
  }
}

// Vitest writes its report into one file for all runs unless it is told otherwise.
const reports = mkdtempSync(path.join(tmpdir(), "junction-mutants-"));

const running = new Set();

// Each run is a process group of its own, so one that hangs would outlive this script.
process.on("exit", () => {
  for (const pid of running) {
    process.kill(-pid, "SIGKILL");
  }

  rmSync(reports, { recursive: true, force: true });
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(1));
}

const readFailures = (report) => {
  try {
    return JSON.parse(readFileSync(report, "utf8")).testResults.flatMap(
      ({ assertionResults }) =>
        assertionResults
          .filter(({ status }) => status === "failed")
          .map(({ fullName, failureMessages }) => ({
            name: fullName,
            message: failureMessages.join("\n").split("\n")[0],
          })),
    );
  } catch {
    return null;
  }
};

// A mistake runs the tests of the package it is in, joined where a package has two projects.
const getProject = (file) => {
  const [, group, name] = file.split("/");

  if (group === "adapters" || group === "integrations") {
    return name;
  }

  return group === "react" ? "react,react-ssr" : group;
};

const run = (project, number, patience = PATIENCE) =>
  new Promise((resolve) => {
    const report = path.join(
      reports,
      `${project.replace(/\W/g, "")}-${number}.json`,
    );

    const child = spawn(
      "node_modules/.bin/vitest",
      [
        "run",
        "--config",
        "scripts/mutate.config.mjs",
        ...project.split(",").flatMap((name) => ["--project", name]),
        ...(patience === PATIENCE_ALONE ? ["--testTimeout", "30000"] : []),
        "--reporter",
        "json",
        "--outputFile",
        report,
        // What a random story notices today, it can miss tomorrow. A mistake counts only when a fixed test sees it.
        "--exclude",
        "**/*.oracle.property.test.ts",
        "--maxWorkers",
        "1",
        "--no-isolate",
      ],
      {
        cwd: workspace,
        env: { ...process.env, JUNCTION_MUTANT: number },
        stdio: "ignore",
        detached: true,
      },
    );

    running.add(child.pid);

    let hangs = false;

    const timer = setTimeout(() => {
      hangs = true;
      process.kill(-child.pid, "SIGKILL");
    }, patience);

    child.on("close", (code) => {
      clearTimeout(timer);
      running.delete(child.pid);
      resolve({ code, hangs, failures: readFailures(report) });
    });
  });

const waiting = [...mutants.entries()].filter(([, { file, describes }]) =>
  `${file}: ${describes}`.includes(wanted),
);

const count = waiting.length;

const projects = [...new Set(waiting.map(([, { file }]) => getProject(file)))];

const baselines = new Array(projects.length);
const untested = [...projects.entries()];

// All of them at once would be so slow that a test runs out of time.
const testNext = async () => {
  for (let next = untested.shift(); next; next = untested.shift()) {
    const [index, project] = next;

    baselines[index] = await run(project, undefined, PATIENCE_BASELINE);
  }
};

await Promise.all(Array.from({ length: availableParallelism() }, testNext));

const red = projects.filter((_, index) => {
  const { code, failures } = baselines[index];

  return code !== 0 || failures === null || failures.length > 0;
});

if (red.length > 0) {
  console.error(
    `Before any mistake is planted these are not green: ${red.join(", ")}. A mutation run against them proves nothing. Without \`pnpm build\` the bindings are always red.`,
  );

  for (const [index, { hangs, failures }] of baselines.entries()) {
    if (hangs) {
      console.error(
        `\n  ${projects[index]}: too slow, not over after ${PATIENCE_BASELINE / 1000} seconds`,
      );
    }

    for (const { name, message } of failures ?? []) {
      console.error(`\n  ${projects[index]}: ${name}\n    ${message}`);
    }
  }

  process.exit(1);
}

console.log(`Baseline green. Planting ${count} mistakes.\n`);

const survivors = [];
const unfinished = [];

const isOnlySlow = (failures) =>
  failures !== null && failures.length > 0 && failures.every(isTimeout);

const judge = (describes, failures) => {
  // A run also fails when the mistake does not compile, and then no test has noticed it.
  if (failures !== null && failures.length > 0) {
    console.log(`caught   ${describes} (${failures.length} tests went red)`);

    return;
  }

  survivors.push(describes);
  console.log(`SURVIVED ${describes}`);
};

const work = async () => {
  for (let next = waiting.shift(); next; next = waiting.shift()) {
    const [number, { file, describes }] = next;
    const { hangs, failures } = await run(getProject(file), `${number}`);

    if (hangs || isOnlySlow(failures)) {
      unfinished.push(next);
      continue;
    }

    judge(describes, failures);
  }
};

await Promise.all(Array.from({ length: availableParallelism() }, work));

const finish = async () => {
  for (let next = unfinished.shift(); next; next = unfinished.shift()) {
    const [number, { file, describes }] = next;

    const { hangs, failures } = await run(
      getProject(file),
      `${number}`,
      PATIENCE_ALONE,
    );

    // A mistake can turn the scheduler into a loop that no timeout of a test interrupts.
    if (hangs) {
      console.log(`caught   ${describes} (the tests hang, also alone)`);
      continue;
    }

    // With time enough and nobody beside it, a test that still waits waits for something that never comes.
    if (isOnlySlow(failures)) {
      console.log(
        `caught   ${describes} (${failures.length} tests wait for ever, also alone)`,
      );
      continue;
    }

    judge(describes, failures);
  }
};

// Half of the cores stay free, so none of them is slow because of another.
await Promise.all(
  Array.from({ length: Math.ceil(availableParallelism() / 2) }, finish),
);

console.log(`\n${count - survivors.length} of ${count} mutants caught.`);

if (survivors.length > 0) {
  console.error(
    `\nSurvivors, each a missing test or dead code:\n  ${survivors.join("\n  ")}`,
  );
  process.exit(1);
}
