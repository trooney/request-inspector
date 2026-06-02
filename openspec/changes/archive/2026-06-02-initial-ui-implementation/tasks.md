## 0. Planning

- [x] 0.1 Record the v1 implementation boundaries and deferred work before building, keeping the plan scoped to the owned UI, API route, agent, capture, resource, finder, and prompt modules.

## 1. Sample Data and Resource Foundation

- [x] 1.1 Add a sample capture fixture and document how to refresh it locally.
- [x] 1.2 Add shared capture, resource, candidate finding, focus item, role, and fixed lens TypeScript types in `lib/types.ts`.
- [x] 1.3 Add local capture metadata helpers under `lib/captures/` for capture IDs, artifact paths, `meta.json` status, and failure state.
- [x] 1.4 Add SQLite/Harlite evidence helpers under `lib/evidence/` for preflight/import/redaction and paginated request, cookie, host, and detail queries.

## 2. Inspector UI Shell

- [x] 2.1 Replace the generic chat page with a two-panel inspector workspace under `components/inspector/`, mounted by `app/page.tsx`.
- [x] 2.2 Add the new-target empty state inside the agent workflow pane with URL input, Start action, default HTTPS suggestions (`https://www.google.com`, `https://github.com`), and capture status display. Keep the active capture in live UI state and add a `New session` button that clears it; once a capture exists in the current tab, do not offer to start another.
- [x] 2.3 Add reusable cancelable steering prompt UI for single-choice and multi-choice option-card behavior, including optional custom text input, collapsed/dimmed canceled state, and UI validation that prevents submitting zero selected lenses.
- [x] 2.4 Add a resource explorer empty state that only says `No resource selected` very dimly, plus a selected-resource detail panel that shows one selected resource at a time.
- [x] 2.5 Add typed workflow resource link components that set the selected `ResourceRef` through workspace context without sending an agent turn.
- [x] 2.6 Add focus item cards that expose the finding's single clickable primary `ResourceRef`.
- [x] 2.7 Add a selected-resource context chip above the prompt input.
- [x] 2.8 Add a network-request approval card in the agent workflow before capture starts.
- [x] 2.9 Add fixed role steering for `developer`, `product manager`, `customer success`, and `business development`; add lens steering for `performance`, `security`, `reliability`, and `privacy`, plus optional `Something else` text as curation/chat context only.
- [x] 2.10 Add a first collapsible site overview item with site name, page size and/or load time, and guessed vertical category.
- [x] 2.11 Add selected-resource follow-up suggestions that appear after a focus item selects a resource.

## 3. Capture and Resource APIs

- [x] 3.1 Add `POST /api/captures` for starting an approved single-shot capture without awaiting completion, returning a stable `captureId`. Run server-side HTTPS/public-target URL validation here regardless of the deferred approval nonce. Deliberately skip server-side pending approval token/nonce enforcement in v1 to limit build time, and carry this as an explicit build note near the route.
- [x] 3.2 Add `GET /api/captures/[captureId]/status` as a Server-Sent Events stream (`text/event-stream`) backed by `captures/<captureId>/meta.json`; no client polling.
- [x] 3.3 Add `GET /api/captures/[captureId]/summary`.
- [x] 3.4 Add `GET /api/captures/[captureId]/failure`.
- [x] 3.5 Add a structured `ResourceRef` resolver route, plus any minimal list/query routes needed to resolve supported resource types.
- [x] 3.6 Add selected-resource context route for compact chat evidence.
- [x] 3.7 Add shared finder execution helpers or minimal internal endpoints needed by typed agent tools; do not build a full uncurated findings table UI for v1.

## 4. Local Capture Worker

- [x] 4.1 Add Playwright dependency and local worker entrypoint under `lib/captures/`.
- [x] 4.2 Run capture only after approval for a well-formed HTTPS URL, in a fresh browser context with blocked service workers and full HAR recording: `page.goto(url)`, a short settle wait, then close the context to flush the HAR. No auth state and no scripted actions.
- [x] 4.3 Classify navigation, not-found, challenge, timeout, SSL, network, and unusable page-body outcomes into structured failure objects, surfacing main-document status when available.
- [x] 4.4 Add URL safety validation for HTTPS-only, well-formed public targets; reject localhost, loopback/private/link-local/reserved IPs, internal hostnames, malformed URLs, `file:`, `data:`, `javascript:`, and browser-internal schemes. Redirects are followed normally (no redirect-target re-validation in this demo).
- [x] 4.5 Add a Harlite availability preflight check, import successful HAR files with Harlite into the single redacted `capture.db` (metadata-first), and delete the raw HAR after successful import.
- [x] 4.6 Store payload metadata summaries for request/response body presence, size/hash/content type, and related request references without exposing raw bodies through UI or agent tools.
- [x] 4.7 Run a redaction pass as part of import so `capture.db` only ever exposes redacted values, and mark the capture ready only after redaction completes; do not write a separate `redacted.db`.
- [x] 4.8 Persist capture summary and status metadata.

## 5. Agent Workflow

- [x] 5.0 Add a Nunjucks-based prompt module: Markdown templates under `lib/prompts/templates/`, one typed context interface per template, and typed render functions (no untyped rendering, autoescape off, fixed template root).
- [x] 5.1 Add a shared inspector `ToolLoopAgent` under `lib/ai/` with deterministic typed tools, explicit bounded `stopWhen`, and no sub-agents.
- [x] 5.2 Update `/api/chat` to accept current UI messages plus per-request capture, role, lens, selected-resource, and custom steering context; pass dynamic context with each `sendMessage` request and into the agent through typed call options instead of capturing it once in hook setup or creating separate agents.
- [x] 5.3 Return an AI SDK UI message stream from the chat route using `createAgentUIStreamResponse`, or `createUIMessageStream` only when inspector-specific data parts need to wrap and merge the agent stream; use the current client-provided `UIMessage` list plus live inspector state as the v1 continuation source.
- [x] 5.4 Add typed UI message data parts/tool parts under `lib/ai/` for pending network approval, steering prompts, capture status, site overview, summary, failure, focus items, clickable resource refs, selected resource context, and follow-up suggestions; share the client message type via `InferAgentUIMessage<typeof inspectorAgent>` or an equivalent `InspectorUIMessage`, and validate incoming client-provided messages before model use.
- [x] 5.5 Use stable part IDs and preserved response message identity for streamed workflow parts that update in place, and keep transient data parts non-authoritative after reload.
- [x] 5.6 Add deterministic lens finder bundles under `lib/finders/` and expose them as typed chat tools: performance (slow requests, large assets, heavy payloads, third-party hosts), security (cookie issues, header policy issues, insecure requests, third-party hosts), reliability (failed requests, redirect chains, timeout-like requests), and privacy (tracking hosts, cookie issues, third-party hosts).
- [x] 5.7 Make each candidate finding include exactly one primary `ResourceRef`, lens, short reason, and optional primary metric; de-duplicate candidates sharing a primary `ResourceRef` across lenses; ensure finder tool outputs are compact and redacted.
- [x] 5.8 Add an agent curation prompt/tool flow that runs active lens finders only when at least one fixed lens is selected, returns three focus items when at least three candidates exist, prefers different lenses by role-shaped interestingness, allows same-lens fallback, and never fabricates refs, metrics, or evidence.
- [x] 5.9 Express role/lens-conditioned prompt variants as Nunjucks template conditionals/includes (chat, focus item curation) rather than code branches, without introducing sub-agents.
- [x] 5.10 Add the needed AI Elements components (conversation, message, prompt-input, confirmation, task, tool, suggestion) plus shadcn `card`/`badge` and Radix radio/checkbox option controls for steering prompts, and render approval/steering/tool/status/task parts in the agent workflow panel; structured steering prompts, focus items, resource refs, and inspector-specific data parts render through local inspector components.
- [x] 5.11 Ensure selected-resource questions validate the selected `ResourceRef`, reject capture mismatches or stale refs, and fetch compact redacted evidence before answering.
- [x] 5.12 Add agent-side zero-lens validation if cheap; if not, carry a build note that UI validation is the enforced v1 boundary.

## 7. Verification

- [x] 7.1 Run `pnpm run format`.
- [x] 7.2 Run `pnpm run lint`.
- [x] 7.3 Run `pnpm run build`.
- [x] 7.4 Run `openspec validate initial-ui-implementation --strict`.
- [x] 7.5 Verify the primary demo flow in browser: enter/select HTTPS URL, reject approval and return to URL input, approve network request, run capture, see the first site overview item, answer or cancel role/lens steering prompts, prevent zero-lens submission, see three agent-curated focus items when at least three candidates exist, click a focus item/resource ref, inspect the selected resource, see follow-up suggestions, and ask about selected resource.
- [x] 7.6 Verify safety/default paths: invalid non-HTTPS/local/file/data URLs are rejected, raw HAR is deleted after successful import, and stale/mismatched `ResourceRef`s do not leak cross-capture context.
