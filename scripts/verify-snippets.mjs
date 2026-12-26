import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

// Compiles every `ts` and `tsx` fence in the documentation and the skills
// against the built packages, so an example cannot drift from the API it
// shows. A fence that is deliberately not a whole statement is marked
// `<!-- snippet: fragment -->` on the line before it and is skipped. Fences
// also honour Intent's properties: `no-check` skips one, and `expect-error`
// or `expect-error=TS2322` passes one only when it fails, with those codes.
//
// Intent's validator cannot check the library's own API: it compiles each
// package's `src` without the `src/*` paths, so every export it sees is
// `any`, and it resolves every dependency from the root, never a package's
// pinned copy. An example it rejects for that alone carries `no-check` for
// Intent, and `<!-- snippet: check -->` on the line before keeps it checked
// here.

const workspace = fileURLToPath(new URL("..", import.meta.url));
const output = path.join(workspace, ".artifacts", "snippets");
const FRAGMENT = "<!-- snippet: fragment -->";
const CHECK = "<!-- snippet: check -->";
const GROUPS = ["packages", "packages/adapters", "packages/integrations"];
const EXPECT_ERROR = /^expect-error(?:="?(TS\d+(?:,TS\d+)*)"?)?$/;

// A skill's `// src/x.ts` fence is that module for every fence of the skill.
const MODULE_HEADER = /^\/\/ (src\/[\w/.-]+\.tsx?)\b/;

// Every published entry, read from each package's own `exports`, so a new
// package is checked without being listed here.
const entryName = (packageName, subpath) => {
  if (subpath === ".") {
    return packageName;
  }

  return `${packageName}/${subpath.slice("./".length)}`;
};

const entries = Object.fromEntries(
  GROUPS.flatMap((group) =>
    readdirSync(path.join(workspace, group))
      .filter((directory) =>
        existsSync(path.join(workspace, group, directory, "package.json")),
      )
      .flatMap((directory) => {
        const manifest = JSON.parse(
          readFileSync(
            path.join(workspace, group, directory, "package.json"),
            "utf8",
          ),
        );

        return Object.entries(manifest.exports ?? {}).flatMap(
          ([subpath, target]) => {
            if (typeof target?.types !== "string") {
              return [];
            }

            return [
              [
                entryName(manifest.name, subpath),
                [path.join(group, directory, target.types)],
              ],
            ];
          },
        );
      }),
  ),
);

// react-native-appsflyer ships its TypeScript sources, which compile only
// inside its own test setup, so examples see a stand-in.
const packagePaths = {
  ...entries,
  "react-native-appsflyer": ["scripts/snippets.appsflyer.d.ts"],
};

// A package that pins its own version of a dependency, as appsflyer-v6 pins
// react-native-appsflyer 6, has its skills compiled against that version.
const pinnedDependencies = (packageDirectory) => {
  const modules = path.join(workspace, packageDirectory, "node_modules");

  if (!existsSync(modules)) {
    return {};
  }

  return Object.fromEntries(
    readdirSync(modules).flatMap((name) => {
      if (name.startsWith("@")) {
        return [];
      }

      const own = realpathSync(path.join(modules, name));
      const shared = path.join(workspace, "node_modules", name);

      if (existsSync(shared) && realpathSync(shared) === own) {
        return [];
      }

      return [[name, [own]]];
    }),
  );
};

const listMarkdown = (directory) =>
  readdirSync(path.join(workspace, directory), { withFileTypes: true }).flatMap(
    (entry) => {
      const relative = path.join(directory, entry.name);

      if (entry.isDirectory()) {
        const skipped = ["node_modules", "dist", ".vitepress", ".artifacts"];

        return skipped.includes(entry.name) ? [] : listMarkdown(relative);
      }

      return entry.name.endsWith(".md") ? [relative] : [];
    },
  );

const files = [
  "README.md",
  ...listMarkdown("docs"),
  ...listMarkdown("packages").filter((file) => file.endsWith("README.md")),
  ...listMarkdown("examples"),
];

const skillFiles = listMarkdown("packages").filter((file) =>
  file.split(path.sep).includes("skills"),
);

const expectedErrors = (properties) => {
  const match = properties
    .map((property) => property.match(EXPECT_ERROR))
    .find((found) => found !== null);

  if (match === undefined) {
    return undefined;
  }

  return match[1]?.split(",") ?? [];
};

const readFences = (file) => {
  const lines = readFileSync(path.join(workspace, file), "utf8").split("\n");
  const fences = [];
  let open = null;

  for (const [index, line] of lines.entries()) {
    if (open === null) {
      const fence = line.match(/^```(tsx?)\b(.*)$/);

      if (fence === null) {
        continue;
      }

      const properties = fence[2].trim().split(/\s+/);

      const before = lines
        .slice(0, index)
        .findLast((text) => text.trim() !== "")
        ?.trim();

      open = {
        file,
        line: index + 1,
        extension: fence[1],
        skipped:
          before === FRAGMENT ||
          (properties.includes("no-check") && before !== CHECK),
        expectError: expectedErrors(properties),
        body: [],
      };
      continue;
    }

    if (line.startsWith("```")) {
      fences.push(open);
      open = null;
      continue;
    }

    open.body.push(line);
  }

  return fences;
};

const slug = (file) => file.replace(/[^a-zA-Z0-9]+/g, "_");

// The written file opens with one line naming the fence, so a diagnostic on
// its line n (from 0) sits on line `fence.line + n` of the markdown.
const writeFence = (directory, name, fence) => {
  const target = path.join(directory, name);

  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(
    target,
    `// ${fence.file}:${fence.line}\n${fence.body.join("\n")}\nexport {};\n`,
  );

  return { ...fence, path: target };
};

rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });

// The DOM has these globals too, and an application means its own.
const SHADOWED = {
  navigation: "applicationNavigation",
  Navigation: "ApplicationNavigation",
};

const getShadowed = (body) => {
  const text = body.join("\n");

  return Object.entries(SHADOWED).flatMap(([name, own]) => {
    const isUsed = new RegExp(`\\b${name}\\b`).test(text);
    const isDeclared = new RegExp(`\\b(?:const|import) \\{?\\s*${name}\\b`);

    if (!isUsed || isDeclared.test(text)) {
      return [];
    }

    return [`declare const ${name}: typeof ${own};`];
  });
};

const docsFences = files.flatMap(readFences);

const docsSnippets = docsFences
  .filter((fence) => !fence.skipped)
  .map((fence) =>
    writeFence(
      output,
      `${slug(fence.file)}__L${fence.line}.${fence.extension}`,
      // At the end, so that no line of the example moves.
      { ...fence, body: [...fence.body, ...getShadowed(fence.body)] },
    ),
  );

// Names an example may use without declaring them: the application's own
// objects. The Register merge is appended here: declaration merging needs an
// interface, which ESLint bans outside a binding's own Register.ts.
writeFileSync(
  path.join(output, "modules.d.ts"),
  readFileSync(
    path.join(workspace, "scripts", "snippets.modules.d.ts"),
    "utf8",
  ),
);

writeFileSync(
  path.join(output, "ambient.d.ts"),
  `${readFileSync(path.join(workspace, "scripts", "snippets.ambient.d.ts"), "utf8")}
declare module "@priemskiyyy/junction-react" {
  interface Register {
    junction: typeof junction;
  }
}
`,
);

// Skills import the application's modules instead, from `src/...`: a skill's
// own fence when it shows the module, otherwise scripts/snippets.app.
const skills = Map.groupBy(skillFiles, (file) => {
  const parts = file.split(path.sep);

  return parts.slice(0, parts.indexOf("skills") + 2).join(path.sep);
});

const skillPrograms = [...skills].map(([skill, markdown]) => {
  const directory = path.join(output, "skills", slug(skill));
  const modules = new Set();
  const fences = markdown.flatMap(readFences);

  const snippets = fences.flatMap((fence) => {
    const module = fence.body[0]?.match(MODULE_HEADER)?.[1];

    // A module a skipped fence shows still serves the fences that import it.
    if (module !== undefined && !modules.has(module)) {
      modules.add(module);

      const written = writeFence(directory, module, fence);

      if (fence.skipped) {
        return [];
      }

      return [written];
    }

    if (fence.skipped) {
      return [];
    }

    return [
      writeFence(
        directory,
        `${slug(fence.file)}__L${fence.line}.${fence.extension}`,
        fence,
      ),
    ];
  });

  return {
    fences,
    snippets,
    rootNames: snippets.map((snippet) => snippet.path),
    paths: {
      ...packagePaths,
      ...pinnedDependencies(skill.split(`${path.sep}skills${path.sep}`)[0]),
      "src/*": [
        path.join(path.relative(workspace, directory), "src", "*"),
        "scripts/snippets.app/*",
      ],
    },
  };
});

const { options } = ts.convertCompilerOptionsFromJson(
  {
    target: "ES2022",
    lib: ["ES2022", "DOM", "DOM.Iterable"],
    module: "ESNext",
    moduleResolution: "Bundler",
    jsx: "react-jsx",
    strict: true,
    noUncheckedIndexedAccess: true,
    exactOptionalPropertyTypes: true,
    skipLibCheck: true,
    noEmit: true,
    types: ["node"],
  },
  workspace,
);

// Every program reads the same libraries and package types: parse them once.
const host = ts.createCompilerHost(options);
const parse = host.getSourceFile;
const parsed = new Map();

host.getSourceFile = (fileName, ...rest) => {
  if (!parsed.has(fileName)) {
    parsed.set(fileName, parse.call(host, fileName, ...rest));
  }

  return parsed.get(fileName);
};

const message = (diagnostic) =>
  `TS${diagnostic.code}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")}`;

const outcome = (codes) => {
  if (codes.length === 0) {
    return "it compiles";
  }

  return `it reported ${codes.join(", ")}`;
};

const compile = ({ snippets, rootNames, paths }) => {
  const program = ts.createProgram({
    rootNames,
    options: {
      ...options,
      // Absolute, because nothing says where a relative one begins.
      paths: Object.fromEntries(
        Object.entries(paths).map(([specifier, targets]) => [
          specifier,
          targets.map((target) => path.resolve(workspace, target)),
        ]),
      ),
    },
    host,
  });

  const global = [
    ...program.getOptionsDiagnostics(),
    ...program.getGlobalDiagnostics(),
  ].map(message);

  return [
    ...global,
    ...snippets.flatMap((snippet) => {
      const sourceFile = program.getSourceFile(snippet.path);

      const diagnostics = [
        ...program.getSyntacticDiagnostics(sourceFile),
        ...program.getSemanticDiagnostics(sourceFile),
      ];

      if (snippet.expectError === undefined) {
        return diagnostics.map((diagnostic) => {
          const { line } = sourceFile.getLineAndCharacterOfPosition(
            diagnostic.start ?? 0,
          );

          return `${snippet.file}:${snippet.line + line} ${message(diagnostic)}`;
        });
      }

      const codes = [
        ...new Set(diagnostics.map((diagnostic) => `TS${diagnostic.code}`)),
      ];

      if (
        codes.length > 0 &&
        snippet.expectError.every((code) => codes.includes(code))
      ) {
        return [];
      }

      const expected = snippet.expectError.join(", ") || "an error";

      return [
        `${snippet.file}:${snippet.line} expected ${expected}, but ${outcome(codes)}.`,
      ];
    }),
  ];
};

const programs = [
  {
    fences: docsFences,
    snippets: docsSnippets,
    rootNames: [
      ...docsSnippets.map((snippet) => snippet.path),
      path.join(output, "modules.d.ts"),
      path.join(output, "ambient.d.ts"),
    ],
    paths: packagePaths,
  },
  ...skillPrograms,
];

const findings = programs.flatMap(compile);
const checked = programs.flatMap((program) => program.snippets).length;

const skipped = programs
  .flatMap((program) => program.fences)
  .filter((fence) => fence.skipped).length;

if (findings.length > 0) {
  process.stderr.write(`${findings.join("\n")}\n`);
  process.stderr.write(`\nSome of the ${checked} snippets do not compile.\n`);
  process.exit(1);
}

process.stdout.write(
  `${checked} snippets compile across ${files.length + skillFiles.length} files, ${skillPrograms.flatMap((program) => program.snippets).length} of them in skills. ${skipped} fragments and no-check fences skipped.\n`,
);
