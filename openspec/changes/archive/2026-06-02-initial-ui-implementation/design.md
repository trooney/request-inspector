## Context

The app currently has a minimal Next.js chat page backed by `useChat` and `/api/chat`. The first product implementation should turn that shell into a practical request inspector demo:

```text
Target URL
  -> user approves network capture
  -> Playwright fresh browser context
  -> load public HTTPS page, wait for network to settle
  -> HAR capture
  -> Harlite SQLite import into redacted capture.db
  -> redacted evidence context
  -> deterministic resource explorer
  -> role/lens-conditioned agent workflow
```

The key product pattern is:

```text
┌───────────────────────────────────────────────────────────────┐
│ Investigations / New target                                    │
├───────────────────────────────┬───────────────────────────────┤
│ Agent Workflow                 │ Resource Explorer              │
│                               │                               │
│ New-target input, defaults,    │ Very dim "No resource selected" │
│ approval, chat, task/status,   │ is selected from the workflow.  │
│ focus item cards, selected     │ Then one selected resource      │
│ resource context               │ detail is visible at a time.    │
└───────────────────────────────┴───────────────────────────────┘
```

## Goals / Non-Goals

**Goals:**

- Build a functional but limited capture platform with a usable first-screen inspector, not a marketing page.
- Support one public HTTPS page snapshot at a time (load, settle, import HAR - no auth).
- Keep resources deterministic and selectable through `ResourceRef` links rendered in the agent workflow.
- Keep AI answers grounded in redacted, compact evidence packets.
- Use one agent loop with prompt variants for role/lens behavior.
- Surface capture failures as structured UI state, not only prose.
- Use "focus item" for the workflow card the user clicks; use "finding" for the backend/data object produced by deterministic finders.

**Non-Goals:**

- No before/after comparison.
- No OpenTelemetry.
- No resource graph.
- No replay.
- No multi-capture history.
- No sub-agents.
- No Vercel-first capture architecture.
- No generic crawler for arbitrary public URLs.
- No model-generated SQL in the normal product path.
- No authentication, stored auth state, or scripted navigation.
- No GraphQL indexing.

## Decisions

### Single-shot Playwright capture

Use a local Playwright worker that creates a fresh browser context, records a HAR, loads the approved public HTTPS target URL (`page.goto`), waits briefly for late network activity to settle, and closes the context to flush the HAR. Defaults for v1: a ~30s navigation timeout and a short post-load settle wait (~2s of network idle); these are tunable constants, not configuration surface. There is no authentication, no `storageState`, and no scripted post-load actions. The worker always records the main document status when available. If navigation fails, or if the page has no usable rendered body, the worker classifies the outcome and blocks the normal inspection workflow.

The worker only runs after an explicit user approval. The new-target empty state lives inside the agent workflow pane: URL input, Start action, and default suggestions such as `https://www.google.com` and `https://github.com`. Submitting a target creates a pending network-request approval in the workflow. Approving starts capture; rejecting returns the workflow to the URL input without making the network request.

Capture approval and start (`POST /api/captures`) are a UI/route-driven workflow gate, not a `ToolLoopAgent` tool call. The agent never initiates, approves, or re-runs capture — consistent with "the agent cannot initiate a second capture" and with resource selection not creating an agent turn. The approval `Confirmation` is a workflow primitive, not a model tool-approval.

Server-enforced approval tokens/nonces are deliberately skipped in this v1 to limit build time. The build should carry that decision forward as an explicit implementation note near the capture-start route: approval is enforced by the workflow UI in v1, while direct API hardening is deferred.

Target validation is intentionally narrow: targets must be well-formed `https://` URLs. The system rejects `http://`, localhost, loopback/private/link-local/reserved IPs, internal hostnames, malformed URLs, `file:`, `data:`, `javascript:`, and browser-internal schemes before starting capture. This validation runs server-side in the capture-start route, not only in the UI, so it still holds even though the approval nonce is deferred. Redirects are followed normally: if the approved target issues a redirect, the worker follows it and captures the resolved page. Redirect-target re-validation and broader SSRF hardening are out of scope for this demo — the security lens is about evidence on the captured page itself, not the capture transport.

Alternative considered: build a fuller capture platform with auth profiles, scripted journeys, and history. That was based on an early mistaken authenticated-URL assumption; this version is intentionally limited to snapshots of public HTTPS pages such as `https://www.google.com`.

### Localhost-first worker and storage

Keep the Next.js app and local capture worker in one repo/process group for the first version. Store artifacts under `captures/<captureId>/`.

`POST /api/captures` starts the runner without awaiting capture completion, returns the stable `captureId`, and lets the runner write `meta.json` stage updates through completion or failure. This relies on the long-lived local Node.js dev/server process; if this later moves to a serverless deployment, revisit the design with a durable job mechanism instead of unawaited route-handler work.

Alternative considered: Vercel-first APIs plus a remote worker. That adds deployment and filesystem/runtime constraints before the local product loop is proven.

### Runtime and module boundaries

Keep implementation ownership explicit so the first build does not scatter capture state, resource resolution, finder logic, or workflow state across route handlers and components.

Data-touching route handlers run in the Node.js runtime. Any handler that reads or writes capture artifacts, opens SQLite, invokes Harlite, runs Playwright, or shells out declares `export const runtime = "nodejs"`.

Capture status is stored in `captures/<captureId>/meta.json`. That file is the source of truth for target URL, current stage, terminal status, summary reference, failure reference, and any short user-facing failure copy. The status route streams stage updates to the client over Server-Sent Events — a Next.js Route Handler returning a `text/event-stream` `ReadableStream` — rather than client polling, so no extra dependency is required. The handler reads `meta.json`, emits an event per stage change, and closes the stream on a terminal status.

The inspector UI uses one workspace-level React context provider. The provider owns the active capture, selected role, selected lenses, optional custom steering text, selected `ResourceRef`, and selected-resource highlight context as live UI state. Resource selection updates this context and does not create an agent turn. A `New session` button clears the live state and returns to the new-target empty state. Once a capture exists in the current tab the workflow does not start another — the agent cannot initiate a second capture, and starting over requires `New session`.

New inspector UI components live under `components/inspector/`. Shared product types live in `lib/types.ts`. Server-side modules live under `lib/` by responsibility:

```text
lib/
  captures/    # capture IDs, artifact paths, meta.json reads/writes, runner
  evidence/    # Harlite preflight/import/redaction and SQLite reads
  resources/   # ResourceRef resolution and product resource mapping
  finders/     # lens-to-finder map and deterministic finder functions
  ai/          # ToolLoopAgent, tool definitions, typed UI message/data parts, chat helpers
  prompts/     # typed Nunjucks prompt templates and render functions
```

Resource detail APIs resolve structured `ResourceRef` values through one server boundary. If resource IDs are path-safe, the route may encode kind and ID in the path; if not, use a resolver endpoint that accepts the full `ResourceRef` body rather than serializing an opaque ref into one path segment. The server validates that refs belong to the active capture, uses an allowlisted resource-kind map, and never treats client-provided `table` or `id` values as raw SQL or filesystem input.

### Harlite-backed resource model

Import HAR files with Harlite and map SQLite rows into product resources:

```text
requests  -> HAR entries
cookies   -> request and response cookies
hosts     -> grouped entry hosts
headers   -> request and response headers
payloads  -> request/response body metadata summaries, not raw body browsing
assets    -> mime/path/size-filtered entries
redirects -> redirect evidence
```

GraphQL indexing is intentionally out of scope for this version. HAR import is metadata-first; payload resources summarize body presence, size/hash/content type, and related request context. Raw request/response bodies are not exposed through the product UI or agent tools in this version. The raw HAR file is a transient import intermediate; after successful import into the redacted `capture.db`, it is deleted. If import fails, the failure path should avoid enabling resource browsing, finding generation, or selected-resource chat.

Alternative considered: hand-parse HAR JSON in application code. SQLite gives stable querying, pagination, filters, and finder inputs without inventing a parallel data layer.

### Redacted context by default

The model and the user only ever read redacted evidence from `capture.db`. The raw HAR is a transient import intermediate — it briefly exists on disk and necessarily contains raw values — and is deleted after import on both the success and failure paths.

The system uses a single redacted database per capture:
- `capture.db`: the SQLite database containing imported HAR metadata and resources. Harlite imports the HAR, then a redaction pass scrubs sensitive fields in `capture.db` as part of the import step, before the capture is marked ready. No request handler, finder, or tool reads `capture.db` until that redaction pass has completed, so nothing downstream ever sees raw values. This redacted database is the sole source of truth for both local UI detail rendering and AI agent tools and finders.

Redaction targets include:
- All cookie values (in both request and response headers/cookies tables).
- Sensitive request and response header values, specifically `Authorization`, `Cookie`, `Set-Cookie`, `X-Api-Key`, and any custom headers matching common secret patterns.
- Query-string secrets (e.g., query parameters matching `token`, `key`, `password`, `secret`, `auth`, `signature`, `apikey`).
- Raw request and response bodies are already completely excluded from the database under the metadata-first decision.

Alternative considered: pass raw HAR snippets directly to the model. That increases privacy risk and makes accidental leakage easy.

### User-driven resource selection

The agent workflow renders clickable `ResourceRef` values from typed tool/data parts. The UI owns selection, and the right panel shows only the currently selected resource. When no resource is selected, the right panel shows only a very dim "No resource selected" state. Resource selection is a client action triggered by the user clicking a reference, and does not create an agent turn.

```ts
type ResourceRef = {
  captureId: string;
  table: ResourceTableName;
  kind: ResourceKind;
  id: string;
};
```

Each product resource is materialized at import time as a row in `capture.db` with a stable primary-key id, so resources can be pulled back later for display. `ResourceRef.id` is that primary key. The server resolves a ref by mapping `kind` to an allowlisted table and selecting the row by id; client-provided `table`/`id` values are never interpolated into SQL or filesystem paths.

Alternative considered: make the right panel a broad resource browser with tabs and tables. That is useful later, but v1 should make the chat/workflow the primary navigation surface and use the right panel as focused evidence detail.

Alternative considered: make resource selection a model tool. That would make deterministic navigation depend on model behavior instead of app state.

### Agent SDK selection — Vercel AI SDK over OpenAI Agents SDK

The build uses the Vercel AI SDK as the agent runtime and UI-streaming layer. The decisive factor is that this app's architecture *is* a typed UI-message-streaming contract (`data-capture-status`, `data-focus-items`, `data-resource-ref`, etc. rendered in place via `useChat` + AI Elements). That streaming/component layer is the Vercel AI SDK's core strength and has no equivalent in the OpenAI Agents SDK, whose UI path (ChatKit) is a separate hosted product; choosing it would mean hand-building the exact custom SSE protocol this design forbids.

The OpenAI Agents SDK's differentiators — multi-agent handoffs, first-class guardrails, hosted sessions, and OpenAI-dashboard tracing — all map onto capabilities this design has placed out of scope (see Non-Goals and the telemetry-off / single-loop decisions), so they carry no benefit here. Provider flexibility also favors the Vercel SDK, since capture targets an OpenAI-*compatible* base URL via `@ai-sdk/openai-compatible` rather than the OpenAI platform specifically.

Revisit if the product adds sub-agents/handoffs, moves to a server-owned or hosted (ChatKit-style) UI, or wants OpenAI-platform tracing as a first-class workflow. A hybrid (`@openai/agents` `Runner` over Vercel AI SDK model objects via `@openai/agents-extensions`) is the escape hatch if orchestration semantics are wanted later without abandoning the provider/UI layer.

### One agent with role/lens context

Use one Vercel AI SDK `ToolLoopAgent` exposed through one chat route and deterministic tools. The agent lives in `lib/ai/`, owns the prompt instructions, typed tool set, and bounded loop settings, and is reused by the chat route instead of rebuilding ad hoc `streamText` calls in route handlers. Role and lenses are request context that condition prompts, finder selection, and candidate curation. The agent is configured against an OpenAI-compatible provider with a configurable base URL (`@ai-sdk/openai-compatible`, `OPENAI_BASE_URL`); keeping it provider-agnostic is intentional and should not be replaced with a platform-pinned client.

```text
messages + captureId + role + lenses + selectedResource + customSteeringText
  -> compact server-side evidence packet
  -> ToolLoopAgent with active deterministic tools
  -> answer, focus items, or typed UI data parts
```

The chat route accepts current UI messages plus the active inspector context: `captureId`, optional `role`, selected fixed `lenses`, optional `selectedResource`, and optional `customSteeringText`. The client passes this context with each `sendMessage` request so role, lens, and selected-resource state cannot go stale inside the `useChat` hook setup. The route validates that the capture is usable before enabling evidence-backed chat, rejects mismatched selected resources for that turn, and builds compact redacted context server-side.

Pass this runtime context through the agent's typed call-options boundary (`callOptionsSchema` and `prepareCall`, or an equivalent typed wrapper) so the agent remains the single behavior owner. Do not create separate agents for role, lens, selected-resource, or curation variants. The current client-provided `UIMessage` list plus live inspector state is the v1 continuation source; do not also thread provider-owned continuation IDs through the same turn.

The default route response should use `createAgentUIStreamResponse` with the `ToolLoopAgent`. If the route needs to stream inspector-specific status or data parts outside the agent output, wrap the agent stream with `createUIMessageStream` and merge the agent UI stream into it. Do not invent a separate custom SSE protocol for chat unless a specific requirement cannot be represented as AI SDK UI message chunks.

The agent uses a small tool surface with typed inputs and outputs. Finder and selected-resource tools call deterministic server helpers and return compact redacted values only. Tool execution should be bounded with `stopWhen` rather than relying on the SDK default step count for this demo. Keep `experimental_telemetry` off unless there is a concrete debugging need.

To avoid model-generated SQL or oversized context packets, the server uses a strict set of deterministic relation helpers defined in `lib/resources/` to resolve related evidence context for a selected resource. These include:
- `getRelatedRequestsByHost(host)`: Fetches other requests matching the same host.
- `getRelatedCookiesByDomain(domain)`: Fetches other cookies matching the same domain.
- `getRelatedHeadersByRequest(requestId)`: Fetches all headers associated with a specific request.
- `getRelatedRedirectsByChain(redirectId)`: Fetches the full redirect chain containing the redirect.

The agent only accesses these pre-defined deterministic helpers and never generates or executes raw SQL queries.

Alternative considered: sub-agents per role or lens. That adds orchestration complexity and is explicitly out of scope for this version.

### Typed UI message contract

The inspector defines its UI message type in `lib/ai/` and uses it on both sides of the route. If the `ToolLoopAgent` tool set is the source of truth, infer the message type with `InferAgentUIMessage<typeof inspectorAgent>`; if custom data parts are added around the agent stream, define an explicit `InspectorUIMessage` type that includes those data parts and keep it assignable to the agent message shape.

The route validates incoming client-provided UI messages against the agent tools plus custom inspector data-part schemas before converting them to model messages. When streaming from the current client-provided messages, preserve original message identity so assistant message updates and stable data-part IDs reconcile in place instead of appending duplicate messages.

Structured workflow state should travel as typed UI message parts rather than model prose or unrelated component state:

```text
data-capture-status   # capture/import stage and terminal failure details
data-site-overview    # deterministic overview for a ready capture
data-steering-prompt  # role/lens prompt definition and submitted/canceled state
data-focus-items      # curated focus items backed by finder candidates
data-resource-ref     # clickable ResourceRef chips in messages/tool output
```

Use stable part IDs when a streamed part is updated in place, such as capture status moving from loading to ready or focus curation moving from pending to complete. Transient parts are allowed for short-lived progress notices only, and should not be required after reload.

AI Elements provides the chat/workflow primitives (`Conversation`, `Message`, `PromptInput`, `Confirmation`, `Task`, `Tool`, `Suggestion`). Inspector-specific data parts render through local `components/inspector/` components. `Suggestion` is for lightweight one-click text actions; structured steering, focus items, and resource refs use typed inspector components.

### Initial site overview item

After a usable capture is imported, the first item in the workflow is a collapsible site overview. It is deterministic and lightweight, not a deep analysis pass and not a backend `Finding`:

```text
Site overview
  site name
  simple performance metric: page size and/or time to load
  deterministic vertical category based on a domain heuristic (TLD/known-domain map)
```

This vertical category is resolved entirely via a local, deterministic domain-to-category mapping (e.g., `.gov` -> Government, `.edu` -> Education, `github.com` -> Developer Tools, or a fallback to a general category) without calling a model or performing any AI-based inference.

This gives the user immediate orientation before role/lens steering or freeform chat. It can collapse in the current transcript, but it does not need a primary `ResourceRef`.

### Structured steering prompts

Role and lens choices render as structured steering prompts inside the agent workflow, not as plain chat text. Steering prompts have two behavioral variants:

```text
single
  exactly one selected value
  example: role

multiple
  one or more selected values
  examples: inspection lenses
```

Role uses the fixed options `developer`, `product manager`, `customer success`, and `business development`. Lenses use the fixed options `performance`, `security`, `reliability`, and `privacy`. The UI may include a "Something else" option with text input, but custom text is only a curation/chat hint; it does not create an additional lens or finder bundle in this version.

Role and lens steering prompts are cancelable. Canceling a steering prompt collapses and dims it in the current transcript. Canceling does not block the user from chat, but focus-item generation requires at least one selected fixed lens. The UI must prevent submitting a lens prompt with zero lenses. Agent-side zero-lens validation should be implemented if cheap; if it is not cheap in the first build, carry a visible build note explaining that UI validation is the enforced v1 boundary.

AI Elements does not provide a dedicated radio/checkbox steering primitive. Use AI Elements for the chat/workflow shell (`Conversation`, `Message`, `PromptInput`, `Confirmation`, `Task`, `Tool`, `Suggestion`) and implement `SteeringPrompt` as a small local component using shadcn/Radix option primitives styled as full-width option cards. `Suggestion` remains for lightweight one-click suggestions such as default target URLs, not structured steering state.

Alternative considered: render steering as normal assistant prose with markdown bullets. That would make validation fragile; typed steering prompts keep selected state explicit and reusable.

### Finder-backed focus item pipeline

Roles and lenses have separate jobs:

- A role (`developer`, `product manager`, `customer success`, or `business development`) recommends and justifies lenses, shapes curation/ranking, and changes language/tone. It is prompt context, not a sub-agent.
- A lens is a fixed named bundle of deterministic finders. Selecting lenses chooses which finder bundles are run.
- A finder is a deterministic function over captured resources. It does not call a model and does not use model-generated SQL.
- A finding is the backend/data object produced by a finder. Each finding has exactly one primary `ResourceRef`, lens, short reason, and optional primary metric.
- A focus item is the user-facing workflow card for a curated finding. It uses friendlier wording but keeps the same backing finding and primary `ResourceRef`.

Lens bundles:

| Lens | Resource types | Finders |
| --- | --- | --- |
| performance | requests, assets, hosts, payload summaries | `findSlowRequests`, `findLargeAssets`, `findHeavyPayloads`, `findThirdPartyHosts` |
| security | cookies, headers, requests, hosts | `findCookieIssues`, `findHeaderPolicyIssues`, `findInsecureRequests`, `findThirdPartyHosts` |
| reliability | requests, redirects, hosts | `findFailedRequests`, `findRedirectChains`, `findTimeoutLikeRequests` |
| privacy | cookies, hosts, headers | `findTrackingHosts`, `findCookieIssues`, `findThirdPartyHosts` |

Some finders (`findThirdPartyHosts`, `findCookieIssues`) belong to more than one lens. When multiple selected lenses run the same finder, candidate findings sharing a primary `ResourceRef` are de-duplicated before curation so the same evidence is never shown twice.

The agent's job is curation, not detection. It runs the typed finder tools for the active lenses, receives compact redacted candidate findings, and chooses an ordered set of focus items:

- Render three focus items whenever at least three candidate findings are available (three keeps the first screen a small, scannable set).
- Prefer different lenses when choosing the three focus items, prioritized by role-shaped interestingness.
- If only one lens is selected, or if one lens dominates the interesting candidates, multiple focus items can come from the same lens.
- If fewer than three candidate findings are available, render all available candidates and show a brief degraded-state note.
- If a selected lens produces no candidates, it contributes no focus item.
- If no selected lens produces candidates, show a brief "no notable signals" line.
- Never fabricate `ResourceRef`s, metrics, or evidence. Focus items can only use fields returned by finder tools.

Clicking a focus item selects that finding's single primary `ResourceRef` in the resource explorer. The focus item owns the reason and metric; the detail panel should not duplicate the full finding context. The detail header may show a one-line `highlightReason` when cheap.

### Externalized, typed prompt templates

Prompts are not inline string literals. They live as Markdown template files rendered with Nunjucks, and each template is fronted by a strongly-typed TypeScript render function so the data flowing into the template is known and type-checked.

```text
lib/prompts/
  templates/
    system.role.md            # role/lens-conditioned system prompt
    answer.selected-resource.md
    focus-items.curate.md
  context.ts                  # one typed context interface per template
  render.ts                   # typed render functions wrapping Nunjucks
```

```ts
// One typed context per template; render functions accept only that type.
type RoleSystemPromptContext = {
  role: Role;
  lenses: Lens[];
  captureSummary: CaptureSummary;
};

function renderRoleSystemPrompt(ctx: RoleSystemPromptContext): string;
```

Rules:

- Each template has exactly one typed context interface; the render function accepts only that type. No untyped `Record<string, unknown>` rendering.
- Templates receive already-redacted, already-compacted data (summaries, selected-resource context, finding inputs) — never raw HAR or raw values.
- Role/lens variants are expressed inside the templates with Nunjucks conditionals/includes, not by branching in code, so prompt content stays reviewable and diffable as content.
- Configure Nunjucks with autoescape disabled for prompt text (these render to model prompts, not HTML) and a fixed template root.

Alternative considered: inline template strings or per-role hardcoded prompt functions. Inline strings make prompts hard to review and easy to drift; typed Nunjucks templates keep prompt content in one auditable place while still guaranteeing the input shape at compile time.

## Risks / Trade-offs

- Playwright capture can fail on navigation, bot protection, SSL, timing issues, or an unusable page body -> classify the outcome, show main-document status when available, and block resource/finding/chat steps when there is no usable page snapshot.
- HAR bodies can be large or sensitive -> import metadata first and expose payload summaries only.
- Harlite CLI availability can vary by machine -> add setup checks and clear failure copy before capture/import.
- SQLite access in route handlers can block if used carelessly -> keep queries narrow, paginated, and local-demo scoped.
- AI context can grow too quickly -> pass summaries, selected resource context, and related refs instead of raw tables.
- UI can become dashboard-heavy -> keep the first screen focused on the agent workflow, capture approval, clickable evidence refs, and one selected resource detail.
- Capture start relies on unawaited work in a route handler on a long-lived local Node process — SDK-independent. Safe for localhost; a serverless/edge move requires a durable job mechanism (queue + status store) before this pattern holds. Cross-ref the `POST /api/captures` decision under "Localhost-first worker and storage".

## Migration Plan

1. Build the inspector UI over a checked-in sample capture/resource fixture.
2. Add local resource endpoints and deterministic finder helpers/tools.
3. Add the Playwright capture runner and Harlite import/redaction path.
4. Wire the chat route to role/lens/selected-resource context and typed UI parts.
5. Keep rollback simple: the implementation is additive until `app/page.tsx` switches from generic chat to inspector workspace.

## Open Questions

- None currently open.

## Resolved Decisions

- The initial URL form lives inside the agent workflow pane, with default target suggestions such as `https://www.google.com` and `https://github.com`.
- Capture requires explicit user approval before making the Playwright network request.
- Rejected network capture returns the user to the URL input.
- After a usable capture, the first workflow item is a collapsible site overview with site name, page size and/or load time, and a guessed vertical category. It is not a backend finding.
- Role and lens are rendered as cancelable structured steering prompts. Single-choice prompts select exactly one option; multi-choice lens prompts require at least one fixed lens; lens prompts may reveal custom text for a "Something else" option, but custom text is curation/chat context only.
- No authentication: after approval, the worker just loads a public HTTPS target URL, waits for the network to settle, imports the capture into the redacted `capture.db`, and deletes the raw HAR after successful import. Capture failures are classified and explained by the agent.
- The first capture runs only `page.goto(url)` plus a short settle wait; no scripted post-load actions.
- GraphQL indexing is dropped from this version. Resource types are requests, cookies, hosts, headers, payloads, assets, and redirects.
- Payload resources are metadata summaries only. The UI and agent tools do not expose raw request or response bodies.
- Raw cookie/header values are redacted by default and are never stored on disk. The model and the user only ever read from the redacted database (`capture.db`), which contains redacted values (e.g., `[REDACTED]`) for sensitive cookies, headers, and query parameters.
- Findings come from deterministic lens-scoped finder modules exposed to the agent as typed tools. The UI renders agent-curated focus items, not an uncurated full finding table. Each finding has exactly one primary `ResourceRef`; the agent may rank and describe candidates but must not invent refs, metrics, or evidence.
- The resource explorer shows one selected resource at a time, chosen by clicking resource refs in the agent workflow. It is not a tabbed all-resource browser in v1.
