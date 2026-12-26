# Agent guide

Junction turns links, notification presses, shortcuts and dispatches into typed
intents, and hands each one to the consumer that owns it. Its siblings are
Trace, Flare, Silo and Anchor, and it follows their conventions. Before
changing code, read `CONTRIBUTING.md` for layout, style and the source rules,
`docs/internals/architecture.md` for the invariants, and the tests beside the
file you touch. Where this file and `CONTRIBUTING.md` differ, `CONTRIBUTING.md`
wins.

- The model: one `Junction` per application over named `sources`, `routes` and
  `intents`. The core owns parsing, validation, admission, the inbox,
  ownership, readiness, accounts, leases, recovery, storage and diagnostics. A
  source translates one provider SDK onto the contract and nothing more. The
  core never branches on a source's name.
- The promises about delivery come first. An accepted intent is never lost
  without a word, and no handler runs twice for it unless the application asked.
  It runs only for its one owner, only while that owner is ready, and never for
  another account. What nobody can know, such as an effect before a crash, is
  told as `interrupted` and never guessed.
- Two taps on one link are two intents. Only an interaction key that a provider
  documents as one occurrence may deduplicate. Never use a timestamp, a link id
  or an equal URL for it.
- A link is text from outside, and it can carry a token. No URL, payload or
  account reaches a diagnostic event, a log or an error text.
- Provider SDKs are injected by the application and typed structurally, so a
  source package imports no provider SDK. A fake is modelled on a named version
  of its SDK: read that source in `node_modules` before you change either.
- Junction never throws into its host at runtime. Only misconfiguration and
  misuse throw, and `CONTRIBUTING.md` lists every case.
- A public name, type or answer changes only when the owner says so, also to
  fix a bug. Write the question down, with what you recommend.
- Style: `CONTRIBUTING.md` has the rules, and ESLint enforces what it can. No
  inline comment can switch a rule off. The ones that are easy to miss: no
  `as`, no `readonly`, no `switch`, no ternary as a return value, no
  `.filter().map()`, no generic guard helpers, one arrow function per file,
  handlers named `handle*`, `src/...` imports, every clock read through `now`,
  and comments only for what the code cannot say.
- A new test is watched failing before it is trusted. When the implementation
  came first, break it on purpose and confirm the test goes red. A mistake
  worth remembering goes into `scripts/mutants.mjs`.
- `docs/verification.md` says what never ran. Move a line from there only when
  it really ran, and never call a fake or a simulator a device.
- Use plain punctuation and no em dashes in code, comments, prose and commit
  messages.
- Verify with `pnpm check`. Do not commit, push or publish unless asked, and
  never add an agent attribution trailer or footer anywhere.
