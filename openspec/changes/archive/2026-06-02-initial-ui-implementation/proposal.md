## Why

The current app is a basic chat shell, but the product direction is a request inspector demo where a user can capture a page, browse deterministic evidence, and ask focused questions about that evidence. This change establishes a functional but limited local capture platform for that flow: one approved public page snapshot at a time, with deterministic evidence browsing and grounded follow-up questions.

## What Changes

- Replace the generic chat-first page with a two-panel inspector workspace: agent workflow on the left, resource explorer on the right.
- Add a chat-native new-target flow where the user enters a well-formed HTTPS URL or chooses a default HTTPS suggestion in the agent workflow pane, then explicitly approves the network capture before Playwright runs.
- Add a single-shot Playwright HAR capture flow that loads one approved public HTTPS target URL, waits for network activity to settle, and imports the capture into a single redacted SQLite database. There is no authentication, no stored auth state, and no scripted navigation.
- Import captured HAR data into a local SQLite-backed resource model, with the single redacted `capture.db` used for UI and AI context. HAR import is metadata-first; payload inspection is limited to metadata summaries.
- Add deterministic resources for requests, cookies, hosts, headers, payload summaries, assets, and redirects, with the right panel showing one selected resource at a time.
- Add structured steering prompts for role and lens selection that condition finder selection, agent curation, and selected-resource follow-up questions when the user answers them.
- Add an initial collapsible site overview item after capture with the site name, simple performance metrics, and a guessed vertical category. This is an orientation item, not a backend finding.
- Wire the inspection workflow through one Vercel AI SDK `ToolLoopAgent` with deterministic typed tools and typed UI message/data parts rendered through AI Elements plus local inspector components.
- Add deterministic lens-scoped finders that emit candidate findings with exactly one primary `ResourceRef`; the agent curates those candidates into a small ordered set of user-facing focus items.
- Add structured capture outcome handling so main-document status, navigation failures, not-found, challenge, timeout, network failures, and unusable page bodies render as first-class evidence that the agent can explain.

## Capabilities

### New Capabilities

- `single-shot-capture`: Requesting approval before capturing one public HTTPS target URL with Playwright (load, settle, import HAR - no auth or navigation), importing HAR evidence into one redacted database, and surfacing capture status or structured failure.
- `resource-explorer`: Rendering the single selected capture resource (requests, cookies, hosts, headers, payload summaries, assets, redirects) from stable resource references clicked in the agent workflow.
- `agentic-inspection-workflow`: Guiding the user through structured steering prompts, deterministic finder discovery, agent-curated focus items, and selected-resource chat context.

### Modified Capabilities

- None.

## Impact

- Affected app areas: `app/page.tsx`, `app/api/chat/route.ts`, new capture/resource route handlers, new inspector UI components, local capture/storage modules, and a new `lib/prompts/` prompt-template module.
- Dependencies likely added or used: Vercel AI SDK agent APIs (`ToolLoopAgent`, UI message streams) — chosen over the OpenAI Agents SDK; rationale and revisit triggers in `design.md` under "Agent SDK selection" — `playwright`, `better-sqlite3`, `nunjucks` (with types), AI Elements components including `confirmation`, `task`, `tool`, and `suggestion`, shadcn `card`/`badge` plus Radix radio/checkbox option controls for steering prompts, and a local `harlite` CLI installation (external Rust binary) with a preflight availability check.
- Data written locally under a capture directory such as `captures/<captureId>/` for transient capture artifacts, one redacted SQLite database (`capture.db`), and metadata. Raw HAR output is an import intermediate and is deleted after successful redacted import.
- The implementation should remain localhost-first. Vercel deployment, replay, multi-capture history, graph views, OpenTelemetry, before/after comparison, and sub-agents are out of scope.
