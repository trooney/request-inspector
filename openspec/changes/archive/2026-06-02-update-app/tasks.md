## 1. Agent Tool Surface

- [x] 1.1 Move existing inspector agent tools into focused modules without creating additional agents.
- [x] 1.2 Keep resource listing limited to cookies and requests with bounded limits.
- [x] 1.3 Add resource drill-in, request search, and capture statistics tools backed by deterministic database helpers.
- [x] 1.4 Update the system prompt so list, drill-in, filter, and aggregate questions route to the matching tool.
- [x] 1.5 Add `searchCookies` for deterministic cookie filtering, registered alongside the existing tools.

## 2. Evidence Helpers

- [x] 2.1 Add parameterized request search helpers for supported filters.
- [x] 2.2 Add grouped request statistics helpers for status, host, and MIME breakdowns.
- [x] 2.3 Cover the new database helpers and agent tools with focused tests.
- [x] 2.4 Add cookie search helpers that flatten and filter the redacted capture database, and cover the new tools with focused tests.
- [x] 2.5 Add optional `orderBy`/`order` sorting to the request and cookie search tools over a per-tool whitelist of sortable fields, with focused tests.

## 3. Workflow Rendering

- [x] 3.1 Render resource list and search results as clickable compact rows with truncation metadata.
- [x] 3.2 Render resource detail outputs as compact key/value rows with related item counts.
- [x] 3.3 Render capture statistics as compact totals and grouped count rows.
- [x] 3.4 Suppress generic raw JSON fallback rendering for the new tool parts.
- [x] 3.5 Extract a shared `ResourceItem` component to unify and tighten focus items and finder results rendering.
- [x] 3.6 Suppress the parameters block from the `runFinders` tool output.
- [x] 3.7 Render `searchCookies` results through the shared resource-refs rendering, including per-tool loading labels.

## 4. Role-Based Voice

- [x] 4.1 Extract a shared `_role-voice.md` partial defining each role as a distinct voice (register, jargon level, what to lead with, what to avoid, sample phrasing).
- [x] 4.2 Include the voice partial near the top of `system.role.md` and remove the focus-only role bullets that conflated focus with tone.
- [x] 4.3 Include the voice partial in `answer.selected-resource.md` and `focus-items.curate.md` so single-resource answers and curated focus-item titles/descriptions adopt the role's voice.
- [x] 4.4 Remove the "product manager" role option from constants, validation schema, steering-prompt UI, and role templates/tests.

## 5. Verification

- [x] 5.1 Run the focused Vitest coverage for evidence helpers and agent tools.
- [x] 5.2 Run `pnpm test`.
- [x] 5.3 Run `pnpm run lint`.
- [x] 5.4 Run `openspec validate update-app --strict`.

## 6. Input Guardrails

- [x] 6.1 Implement cheap deterministic input guardrails (coarse term + URL filtering) before agent invocation.
- [x] 6.2 Add unit and route tests to verify 400 responses and audit logging.
- [x] 6.3 Update the `agentic-inspection-workflow` specification to document the input guardrails requirement.
- [x] 6.4 Add config-backed hard input limits and prompt trust-boundary guidance for untrusted captured evidence and custom steering text.

## 7. Published Findings

- [x] 7.1 Add `publishFindings` as a chat-native synthesis tool that validates refs against the active capture.
- [x] 7.2 Converge curated focus items and published chat findings on the shared `data-findings` artifact shape.
- [x] 7.3 Render published findings inline in assistant messages while suppressing the raw tool row.
- [x] 7.4 Update prompt guidance, focused tests, and OpenSpec coverage for published findings.
