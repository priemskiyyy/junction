import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ESLint } from "eslint";
import { workspace } from "./packages.mjs";

// Canon is a private package, so its rules come from a checkout of the owner: ASSAY_CANON=~/canon pnpm lint:canon

const checkout = process.env.ASSAY_CANON;

if (checkout === undefined) {
  console.error(
    "Set ASSAY_CANON to a built checkout of priemskiyyy/canon, for example ASSAY_CANON=~/canon pnpm lint:canon",
  );
  process.exit(1);
}

const entry = path.join(checkout, "packages/eslint-config/dist/configs.js");

if (!existsSync(entry)) {
  console.error(`${entry} does not exist. Build Canon first: pnpm build`);
  process.exit(1);
}

const { base, formatting, library, node, typeChecked, typescript } =
  await import(pathToFileURL(entry).href);

const sources = ["packages/**/src/**/*.{ts,tsx}"];

const FIXABLE = ["import-x/order", "@typescript-eslint/array-type"];

const eslint = new ESLint({
  cwd: workspace,
  // Only what cannot change a meaning. The other fixes rewrite types that users extend.
  fix:
    process.argv.includes("--fix") &&
    (({ ruleId }) => FIXABLE.includes(ruleId)),
  overrideConfigFile: true,
  overrideConfig: [
    {
      ignores: [
        "**/dist/**",
        "**/node_modules/**",
        "**/.expo/**",
        ".artifacts/**",
        "docs/.vitepress/**",
        "scripts/snippets.*.d.ts",
        // Wrong on purpose.
        "**/*.contracts.{ts,tsx}",
        "tests/types/**",
        "scripts/snippets.app/**",
      ],
    },
    ...base,
    ...typescript(),
    ...typeChecked({ tsconfigRootDir: workspace, files: sources }),
    ...library({
      files: sources,
      entryPoints: [
        "packages/*/src/index.ts",
        "packages/adapters/*/src/index.ts",
        "packages/integrations/*/src/index.ts",
        "packages/core/src/{chime,mock,testing}.ts",
      ],
    }),
    ...node({ files: ["{scripts,evals}/**/*.mjs", "*.config.js"] }),
    formatting,
    {
      // The ESLint of the repository owns these comments: AGENTS.md names each of them, and Canon has other rules for the same places.
      linterOptions: { reportUnusedDisableDirectives: "off" },
      rules: { "@eslint-community/eslint-comments/require-description": "off" },
    },
    {
      // They print what they found.
      files: ["{scripts,evals}/**/*.mjs"],
      rules: { "no-console": "off" },
    },
    {
      rules: {
        // Junction checks what its types promise: a source, a storage and a caller in JavaScript can answer anything, and a listener can dispose in between. And a union ends in assertUnreachable, where the last member is known already.
        "@typescript-eslint/no-unnecessary-condition": "off",
        "@typescript-eslint/no-unnecessary-boolean-literal-compare": "off",
        // The public hooks and factories say what they return, or the packed types follow the code.
        "canon/no-unnecessary-type-annotations": "off",
        // A method signature is how a parameter stays bivariant. Each of them says so where it stands.
        "@typescript-eslint/method-signature-style": "off",
        // The names were there before Canon, and `settled` or `late` read well without a prefix.
        "@typescript-eslint/naming-convention": "off",
        // An admission and an operation never reject, they answer. `void` is not allowed here, so what nobody waits for is left as it is.
        "@typescript-eslint/no-floating-promises": "off",
        // It empties a list of its own before it calls anybody, so that a call from inside finds nothing twice.
        "canon/no-array-mutation": "off",
      },
    },
    {
      // What a provider or an application answers may be a promise. It is assimilated in an executor, so that a `then` that throws rejects, and a rejection nobody can act on is observed.
      files: ["packages/**/src/**/*.ts", "examples/expo/src/**/*.ts"],
      rules: {
        "canon/no-swallowed-errors": "off",
        "canon/no-promise-resolve-call": "off",
        "no-promise-executor-return": "off",
      },
    },
    {
      // It looks for the one answer that matters there, and every other one goes on below.
      files: ["packages/core/src/utils/{Junction,internal/inbox/Inbox}.ts"],
      rules: { "canon/no-partial-union-checks": "off" },
    },
    {
      // An index signature keeps a recursive type lazy, and a mapped one keeps the names of the parameters.
      files: ["packages/core/src/types/{JsonObject,UrlParams}.ts"],
      rules: { "@typescript-eslint/consistent-indexed-object-style": "off" },
    },
    {
      // The second type parameter ties a handler to the execution of its intent.
      files: [
        "packages/core/src/utils/internal/consumers/getRegistrationOptions.ts",
      ],
      rules: { "@typescript-eslint/no-unnecessary-type-parameters": "off" },
    },
    {
      // A route is an object of the application, and its callbacks are taken off it as they are.
      files: ["packages/core/src/utils/internal/routes/createRouteBuilders.ts"],
      rules: { "@typescript-eslint/unbound-method": "off" },
    },
    {
      // Private helpers with one caller.
      files: [
        "packages/core/src/utils/internal/inbox/Inbox.ts",
        "packages/adapters/expo-notifications/src/utils/getPressObservation.ts",
      ],
      rules: { "canon/no-boolean-parameters": "off" },
    },
    {
      // The grammar is spelled out, to be read beside docs/url-grammar.md.
      files: [
        "packages/core/src/utils/constants/url.ts",
        "packages/core/src/utils/internal/url/parsePattern.ts",
      ],
      rules: { "regexp/prefer-w": "off", "regexp/use-ignore-case": "off" },
    },
    {
      // Declaration merging needs an interface, and it is empty until an application fills it.
      files: ["packages/react/src/types/Register.ts"],
      rules: {
        "canon/no-interfaces": "off",
        "@typescript-eslint/no-empty-object-type": "off",
        "@typescript-eslint/no-redundant-type-constituents": "off",
      },
    },
    {
      files: ["**/*.test.{ts,tsx}", "**/*.fixture.ts"],
      rules: {
        // An untyped value comes from JSON.parse, because casts are not allowed.
        "@typescript-eslint/no-unsafe-argument": "off",
        "@typescript-eslint/no-unsafe-assignment": "off",
        "@typescript-eslint/no-unsafe-return": "off",
        // The wrong answer is the test: an async listener, a rejection that is no error.
        "@typescript-eslint/no-misused-promises": "off",
        "@typescript-eslint/prefer-promise-reject-errors": "off",
        "@typescript-eslint/require-await": "off",
        "@typescript-eslint/no-extraneous-class": "off",
        "no-useless-return": "off",
        // The fake has the signature of the provider.
        "canon/no-boolean-parameters": "off",
        // It picks the few it looks at.
        "canon/no-partial-union-checks": "off",
        // It says which type it means.
        "@typescript-eslint/no-unnecessary-type-arguments": "off",
      },
    },
  ],
});

const results = await eslint.lintFiles(["."]);

await ESLint.outputFixes(results);

const { format } = await eslint.loadFormatter("stylish");
const output = await format(results);

if (output !== "") {
  console.log(output);
}

if (
  results.some(
    ({ errorCount, warningCount }) => errorCount > 0 || warningCount > 0,
  )
) {
  process.exit(1);
}

console.log(`${results.length} files follow Canon.`);
