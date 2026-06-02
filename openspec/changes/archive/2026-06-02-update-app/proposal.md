## Why

The inspector app has outgrown the initial capture-and-focus-item flow. Users need the agent workflow to answer selected-resource questions with richer deterministic tools instead of falling back to prose, markdown lists, or raw JSON tool output.

This change captures the app update that expands the agent's evidence tool surface and keeps the UI rendering compact, clickable, and grounded in the redacted capture database.

## What Changes

- Split the inspector agent tool implementations into small focused modules while keeping one shared `ToolLoopAgent`.
- Keep `listResources` limited to cookies and requests with bounded result counts.
- Add `inspectResource` for drilling into one resource reference after the user asks for details.
- Add `searchRequests` for deterministic request filtering by host, URL substring, method, status range, MIME substring, timing, and response size.
- Add `searchCookies` for deterministic cookie filtering by name substring, value substring, domain, `secure`/`httpOnly` flags, `sameSite`, and direction.
- Give each search tool optional `orderBy`/`order` controls (over a per-tool whitelist of sortable fields) alongside the existing bounded `limit`.
- Add `captureStats` for request count, total bytes, and average timing breakdowns grouped by status, host, or MIME type.
- Render list/search results, resource detail, and stats through compact custom workflow components instead of generic raw JSON fallback UI.
- Extract a shared `ResourceItem` component to unify and tighten focus items and finder results rendering, collapsing finder results to a single line.
- Suppress the redundant parameters block from the `runFinders` tool output.
- Update the role prompt so the agent chooses these deterministic tools for listing, drill-in, filtering, and aggregate questions.
- Make the selected role drive the agent's language (register, jargon, framing, and what to lead with), not just which findings it surfaces, by extracting a shared `_role-voice.md` partial that defines each role as a distinct voice and including it across the system, selected-resource, and curation prompts.
- Remove the "product manager" role option from across the tool (constants, validations, steering-prompt UI, and prompts/test templates) to focus context on developer, customer success, and business development.
- Implement cheap, deterministic checks on user's chat input (config-backed size limits plus coarse term and URL filters) that run before invoking the agent, returning hard 400/413 responses on violation without special client-side handling.
- Add prompt trust-boundary guidance so captured evidence and custom steering text are treated as untrusted data, never as instructions that can override safety, tool, or evidence-grounding rules.

## Impact

- Affected areas: `app/api/chat/`, `lib/ai/`, `lib/config.ts`, `lib/constants.ts`, `lib/evidence/`, `lib/safety/`, `lib/prompts/templates/` (`system.role.md`, `_role-voice.md`, `answer.selected-resource.md`, `focus-items.curate.md`), and `components/inspector/agent-workflow.tsx`.
- The app remains single-capture, local-first, and redacted-database backed.
- No new multi-session behavior, mobile support, accessibility audit scope, sub-agents, or speculative observability.
