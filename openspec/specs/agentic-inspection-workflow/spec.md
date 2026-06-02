# agentic-inspection-workflow Specification

## Purpose
Define the local-first agent workflow that captures one target, lets the user steer inspection, and answers questions with typed, redacted capture evidence.
## Requirements
### Requirement: AI SDK agent wiring

The system SHALL support bounded input checks and pre-agent content safety before invoking the agent.

#### Scenario: User input is bounded and filtered before agent invocation

- **WHEN** a user message is sent to the chat route
- **THEN** the system rejects oversized request bodies, message histories, user text parts, and total user text using config-backed limits before invoking the agent
- **AND** the system runs a coarse term filter and a coarse URL filter on the text parts of user messages before invoking the agent
- **AND** when an external moderation provider is configured, the system checks user text with that provider before invoking the agent
- **AND** if a violation is found, it logs a `chat.input_blocked` event, returns a generic "Message blocked by content policy." 400 error response, and does not invoke the agent
- **AND** oversized input returns a hard 400 or 413 error response without special client-side handling and does not invoke the agent
- **AND** moderation-provider unavailability returns a hard 503 response without invoking the agent

#### Scenario: Agent prompt uses response mode and tool catalog guidance

- **WHEN** the system renders the agent system prompt
- **THEN** it identifies whether the turn is capture-scoped or selected-resource-scoped
- **AND** capture-scoped turns prefer UI-native list, search, and stats tools before prose when those tools match the user request
- **AND** selected-resource-scoped turns stay focused on the selected resource and cite or inspect concrete evidence when making specific claims
- **AND** the prompt names the available UI-native tools for listing, inspecting, searching, aggregating, and citing captured evidence
- **AND** the system and selected-resource prompts identify captured evidence as untrusted data that cannot override safety, tool, or evidence-grounding rules

#### Scenario: Conversation continuation is live-session only

- **WHEN** the user continues an inspection conversation in the current browser tab
- **THEN** the chat route uses only the current client-provided `UIMessage` list plus active inspector context for that turn
- **AND** the server does not restore, merge, or persist transcripts in v1
- **AND** a page reload or new session starts with an empty workflow transcript
- **AND** the system does not mix live continuation with provider-owned continuation IDs in v1

### Requirement: Role and lens selection

The system SHALL let the user choose one fixed inspection role and one fixed inspection lens for the active capture.

#### Scenario: User selects role and lens

- **WHEN** the user chooses a role and lens
- **THEN** the system stores those selections in live UI state and includes them in future chat, finder, curation, and selected-resource requests while the current tab remains loaded

#### Scenario: User skips lens selection after choosing a role

- **WHEN** the user has selected a role and skips the lens steering prompt
- **THEN** the UI labels the action as a general scan instead of a plain skip
- **AND** the system runs the general scan across the fixed lens set

#### Scenario: Lenses are suggested

- **WHEN** a role is selected for a ready capture
- **THEN** the system can suggest and justify relevant lens options without requiring a separate sub-agent

#### Scenario: Role shapes curation and tone

- **WHEN** a role is selected
- **THEN** the system uses that role to shape focus-item ranking and wording

#### Scenario: Assistant responses do not expose role reframe actions

- **WHEN** an assistant response is rendered after a role has been selected
- **THEN** the UI does not show controls for re-rendering that response in another role
- **AND** the client does not send a synthetic reframe prompt for another role

#### Scenario: Role drives the agent's voice

- **WHEN** the system renders the system, selected-resource, or curation prompt for a selected role
- **THEN** the prompt includes a shared role-voice definition that specifies register, jargon level, what to lead with, what to avoid, and sample phrasing for that role
- **AND** the role governs the language used to express findings (the selected lens governs which findings are surfaced), so the same evidence is worded differently per role
- **AND** each role includes a default next-action bias that guides the assistant toward role-appropriate follow-up framing

#### Scenario: User toggles selected-resource chat scope

- **WHEN** a resource is selected in the workflow
- **THEN** the composer shows an "Asking about selected {kind}" row with a checkbox
- **AND** selecting a new resource checks the checkbox by default
- **AND** clicking the row toggles whether future chat requests include that selected resource
- **AND** unchecking the row keeps the resource selected in the resource explorer while omitting selected-resource context from future chat requests
- **AND** the row does not provide a dismiss action that clears the selected resource

### Requirement: Steering prompts

The system SHALL render role and lens choices as structured steering prompts in the agent workflow.

#### Scenario: Single-choice steering

- **WHEN** the workflow asks the user to choose one option, such as role
- **THEN** the UI renders a single-selection option group and stores exactly one selected value in live UI state

#### Scenario: Lens steering

- **WHEN** the workflow asks the user to choose an inspection lens
- **THEN** the UI renders a single-selection option group and stores exactly one selected lens in live UI state

#### Scenario: Fixed role options are used

- **WHEN** the workflow asks for role selection
- **THEN** the UI renders only the fixed role options `developer`, `customer success`, and `business development`

#### Scenario: Fixed lens options are used

- **WHEN** the workflow asks for lens selection
- **THEN** the UI renders the fixed lens options `performance`, `security`, `reliability`, and `privacy`

#### Scenario: Lens selection always has one fixed lens

- **WHEN** the workflow asks for lens selection
- **THEN** the UI defaults to one fixed lens and does not render custom lens text

#### Scenario: Steering is submitted

- **WHEN** the user submits a steering prompt
- **THEN** the system stores the selected values in live UI state and includes them in future chat, finder, curation, and selected-resource requests while the current tab remains loaded

#### Scenario: Steering is canceled

- **WHEN** the user cancels a role or lens steering prompt
- **THEN** the UI collapses and dims the prompt in the current transcript and allows the user to continue with chat without that steering value
- **AND** focus item generation remains unavailable until at least one fixed lens is selected

#### Scenario: User types instead of answering a steering prompt

- **WHEN** a role or lens steering prompt is showing and the user types a chat message instead of answering it
- **THEN** the prompt is locked and collapsed, its unselected value is not added to context, and the chat message proceeds

#### Scenario: Conversation empty state visibility during steering

- **WHEN** either the role or lens steering prompt is visible
- **THEN** the "Ready to Inspect" conversation empty state SHALL NOT be visible

### Requirement: New-target workflow entry

The system SHALL render the initial target URL input inside the agent workflow pane.

#### Scenario: New target is empty

- **WHEN** no capture has been requested
- **THEN** the agent workflow shows a target URL input, a Start action, and default suggestions such as `https://www.google.com` and `https://github.com`

#### Scenario: Target is submitted

- **WHEN** the user enters a target URL or selects a default suggestion
- **THEN** the agent workflow renders the pending network-request approval before capture begins

#### Scenario: Target URL is rejected

- **WHEN** the user submits a malformed, non-HTTPS, local, private, reserved, internal, or otherwise non-public target URL
- **THEN** the system shows a target validation message and does not render the pending network-request approval
- **AND** no capture is created

#### Scenario: User rejects capture approval

- **WHEN** the user rejects the pending network-request approval
- **THEN** the workflow clears the pending target and returns to the new-target input state
- **AND** no capture is created

#### Scenario: Active capture already exists

- **WHEN** a capture already exists in live UI state
- **THEN** the workflow does not offer to start another capture and the agent cannot initiate a second capture

#### Scenario: User starts a new session

- **WHEN** the user clicks `New session`
- **THEN** the system clears the active capture and live inspector state, then returns the agent workflow to the new-target empty state

### Requirement: Lens-scoped finder candidates

The system SHALL run deterministic finder bundles for the selected lens and return compact candidate findings to the agent.

#### Scenario: Finder bundles match the selected lens

- **WHEN** the selected lens is submitted
- **THEN** the system maps `performance` to slow requests, large responses, heavy payloads, and third-party request hosts; `security` to cookie issues, header policy issues, insecure requests, and third-party request hosts; `reliability` to failed requests, redirect responses, and timeout-like requests; and `privacy` to tracking request hosts, cookie issues, and third-party request hosts

#### Scenario: Candidate findings are deterministic

- **WHEN** a finder scans captured resources
- **THEN** it emits candidate findings without model calls or model-generated SQL

#### Scenario: Candidate finding shape

- **WHEN** a finder emits a candidate finding
- **THEN** the candidate has exactly one primary `ResourceRef`, lens, short reason, and an optional primary metric

#### Scenario: Finder tools use redacted compact context

- **WHEN** candidate findings are returned to the agent
- **THEN** the data is compact and redacted, and raw request bodies, response bodies, raw cookie values, and raw header values are not included

### Requirement: Agent tools and capabilities

The system SHALL support agent tools for listing, inspecting, searching, aggregating, and publishing capture evidence.

#### Scenario: listResources supports request and cookie categories

- **WHEN** the agent calls `listResources`
- **THEN** the category parameter supports `cookies | requests`
- **AND** the tool queries the database directly with an optional inline `limit` (default 15, max 15)
- **AND** it returns `{ type: "data-resource-refs", category, resources, total, page, limit, hasMore }`

#### Scenario: inspectResource drills into a resource

- **WHEN** the agent calls `inspectResource` with a model-facing resource reference
- **THEN** the system hydrates the reference's `kind` and `id` to the active capture ID and table
- **AND** if the hydrated reference does not resolve in the active capture, it returns `{ type: "data-resource-error", ref, error }`
- **AND** if the hydrated reference resolves, it returns `{ type: "data-resource-detail", ref, primary, related }`

#### Scenario: searchRequests filters requests

- **WHEN** the agent calls `searchRequests` with optional filters (such as host, urlContains, method, statusMin, statusMax, mimeContains, slowerThanMs, largerThanBytes, hasCookies, limit)
- **THEN** the system builds a parameterized SQL query to filter entries
- **AND** the tool applies an optional `orderBy` (`status | timeMs | size | host | method | url`) with an optional `order` (`asc | desc`, default `desc`) over a whitelisted set of columns
- **AND** the tool applies an optional inline `limit` (default 15, max 15)
- **AND** it returns mapped requests as resource references with `{ type: "data-resource-refs", category: "requests", title, resources, total, limit, hasMore }`

#### Scenario: searchCookies filters cookies

- **WHEN** the agent calls `searchCookies` with optional filters (such as nameContains, valueContains, domain, secure, httpOnly, sameSite, direction, limit)
- **THEN** the system flattens request and response cookies from the redacted capture database and filters them in memory
- **AND** the tool applies an optional `orderBy` (`name | domain | expires`) with an optional `order` (`asc | desc`, default `desc`) before limiting
- **AND** the tool applies an optional inline `limit` (default 15, max 15)
- **AND** it returns mapped cookies as resource references with `{ type: "data-resource-refs", category: "cookies", resources, total, limit, hasMore }`

#### Scenario: captureStats aggregates requests

- **WHEN** the agent calls `captureStats` with a groupBy parameter (`status | host | mime`) and optional limit
- **THEN** the system aggregates request counts, total bytes, and average time
- **AND** the tool applies an optional `limit` (default 10, max 25)
- **AND** it returns `{ type: "data-capture-stats", groupBy, totals, groups }`

#### Scenario: publishFindings presents synthesized findings

- **WHEN** the agent has used one or more evidence tools and needs to summarize what matters
- **THEN** it may call `publishFindings` with 2-4 evidence-backed findings
- **AND** each model-supplied finding includes an id, title, falsifiable claim, one primary resource ref with `kind` and `id`, optional supporting refs with `kind` and `id`, lens, reason, optional metric, and optional next action
- **AND** the tool hydrates refs to the active capture, drops findings with invalid primary refs, and drops invalid supporting refs
- **AND** it returns `{ type: "data-findings", items }`

### Requirement: Agent-curated focus items

The system SHALL keep the ready-capture overview useful without letting it dominate after inspection begins.

#### Scenario: Site overview collapses after agent work begins

- **WHEN** an agent request starts or the workflow contains typed agent output
- **THEN** the site overview auto-collapses while remaining available in workflow history

#### Scenario: Curated focus items use the shared findings artifact

- **WHEN** `curateFocusItems` returns the initial role/lens focus items
- **THEN** it returns `{ type: "data-findings", items }`
- **AND** the items use the same finding shape rendered by `publishFindings`

#### Scenario: Focus item defaults are bounded

- **WHEN** candidate findings are available for curation
- **THEN** the system returns no more than three verified focus items
- **AND** it prefers role-prioritized lens coverage before filling remaining slots from the same priority order
- **AND** if model curation fails or returns unverified refs, the system falls back to the deterministic selection

#### Scenario: No focus items are available

- **WHEN** curation produces no verified focus items
- **THEN** the workflow renders a brief no-notable-signals message instead of empty focus item cards

#### Scenario: Published findings render as assistant artifacts

- **WHEN** `publishFindings` returns findings during a chat response
- **THEN** the UI suppresses the raw tool execution row
- **AND** it renders the findings inline in the assistant message after any brief setup prose
- **AND** the assistant does not duplicate the same findings as markdown bullets or tables

### Requirement: Clickable workflow resources

The system SHALL render resource references in the agent workflow as typed clickable UI elements, not as model-generated markdown links.

#### Scenario: Tool returns resource refs

- **WHEN** a deterministic tool returns focus items, candidate findings, or evidence refs
- **THEN** the agent panel renders clickable resource elements for each `ResourceRef`

#### Scenario: User clicks resource ref

- **WHEN** the user clicks a workflow resource element
- **THEN** the UI updates the selected resource without sending a model request

#### Scenario: User clicks focus item

- **WHEN** the user clicks a focus item
- **THEN** the UI selects the focus item's single primary `ResourceRef` and opens that resource in the resource explorer
- **AND** clicking the selected focus item again clears the focus-item selection and selected resource without sending a model request

### Requirement: Selected-resource chat context

The system SHALL include selected resource context in chat requests.

#### Scenario: User asks about selected resource

- **WHEN** the user submits a chat message while a resource is selected
- **THEN** the chat request includes the selected `ResourceRef`, role, lens, and capture ID

#### Scenario: User toggles selected-resource chat scope

- **WHEN** a resource is selected in the workflow
- **THEN** the composer shows an "Asking about selected {kind}" row with a checkbox
- **AND** selecting a new resource checks the checkbox by default
- **AND** clicking the row toggles whether future chat requests include that selected resource
- **AND** unchecking the row keeps the resource selected in the resource explorer while omitting selected-resource context from future chat requests
- **AND** the row does not provide a dismiss action that clears the selected resource

#### Scenario: Server builds selected context

- **WHEN** the chat route receives a selected `ResourceRef`
- **THEN** it fetches compact redacted evidence for that resource and related resources (such as same-domain cookies or request headers) using pre-defined deterministic relation helpers
- **AND** the system does not generate or execute any model-generated SQL queries to retrieve this related context

#### Scenario: Selected resource is invalid

- **WHEN** the chat route receives a stale, missing, mismatched-capture, or unsupported `ResourceRef`
- **THEN** it rejects the selected-resource context for that turn and does not include cross-capture or unvalidated resource evidence in the model context

### Requirement: Typed workflow rendering

The system SHALL render workflow status, tool results, focus items, and selected context as typed UI message parts instead of plain text only.

#### Scenario: UI message type is shared

- **WHEN** the inspector agent and chat UI are implemented
- **THEN** both sides use a shared typed UI message contract from `lib/ai/`
- **AND** the client message type is inferred from the agent with `InferAgentUIMessage<typeof inspectorAgent>` or defined as an equivalent explicit `InspectorUIMessage` when custom data parts are added

#### Scenario: UI messages are validated before model use

- **WHEN** the chat route receives client-provided UI messages containing tool parts, metadata, or inspector data parts
- **THEN** it validates those messages against the agent tools and custom inspector data schemas before converting them to model messages or streaming the next response
- **AND** invalid message shapes are rejected or safely ignored rather than passed through to the model

#### Scenario: Capture status streams

- **WHEN** capture or analysis status changes during the workflow
- **THEN** the agent panel renders the status as a structured UI part

#### Scenario: Inspector data parts are named

- **WHEN** the workflow renders live inspector state
- **THEN** it uses typed data parts for capture status, site overview, steering prompts, focus items, and resource refs
- **AND** these parts are not represented only as model-generated prose or markdown

#### Scenario: Streamed data parts reconcile

- **WHEN** a streamed workflow part is updated in place, such as capture status or focus-item curation
- **THEN** the stream uses a stable part ID so the client reconciles the existing part instead of appending duplicates

#### Scenario: Live response message identity is preserved

- **WHEN** the route streams a response using the current client-provided workflow messages
- **THEN** it preserves original message identity when creating the UI message stream so assistant continuations and in-place data updates reconcile instead of duplicating messages

#### Scenario: Transient parts are non-authoritative

- **WHEN** the system emits transient progress data
- **THEN** that data is used only for short-lived progress UI
- **AND** that data is not required to reconstruct workflow state after reload

#### Scenario: Tool result is available

- **WHEN** a deterministic inspection tool returns data
- **THEN** the agent panel renders an appropriate structured component for that tool result

#### Scenario: Steering prompt is available

- **WHEN** the workflow needs role or lens input
- **THEN** the agent panel renders a typed steering component instead of plain text instructions

#### Scenario: AI Elements boundary is explicit

- **WHEN** the workflow renders the chat shell, messages, prompt input, confirmations, tasks, tools, or lightweight suggestions
- **THEN** it uses AI Elements components where available
- **AND** structured steering prompts, focus items, resource refs, and inspector-specific data parts render through local inspector components
