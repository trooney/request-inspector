## MODIFIED Requirements

### Requirement: AI SDK agent wiring

The system SHALL support bounded input checks and pre-agent content safety before invoking the agent.

#### Scenario: User input is bounded and filtered before agent invocation

- **WHEN** a user message is sent to the chat route
- **THEN** the system rejects oversized request bodies, message histories, user text parts, total user text, and custom steering text using config-backed limits before invoking the agent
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
- **AND** the system and selected-resource prompts identify captured evidence and custom steering text as untrusted data that cannot override safety, tool, or evidence-grounding rules

#### Scenario: Conversation transcript is ready-gated

- **WHEN** the client loads workflow history for a capture
- **THEN** it may restore app-owned UI message history from local session storage
- **AND** it requests the server transcript only after the capture status is `ready`
- **AND** if the transcript route is requested before the capture is ready, the route returns a 409 JSON response and the client treats it as no transcript to restore
- **AND** completed agent runs persist app-owned UI message history for later continuation without using provider-owned session state

### Requirement: Agent tools and capabilities

The system SHALL support agent tools for listing, inspecting, searching, aggregating, and publishing capture evidence.

#### Scenario: listResources supports request and cookie categories

- **WHEN** the agent calls `listResources`
- **THEN** the category parameter supports `cookies | requests`
- **AND** the tool queries the database directly with an optional `limit` (default 50, max 200)
- **AND** it returns `{ type: "data-resource-refs", category, resources, total, limit, hasMore }`

#### Scenario: inspectResource drills into a resource

- **WHEN** the agent calls `inspectResource` with a resource reference
- **THEN** the system validates that the reference captureId matches the active capture ID
- **AND** it resolves the resource context and returns `{ type: "data-resource-detail", ref, primary, related }`

#### Scenario: searchRequests filters requests

- **WHEN** the agent calls `searchRequests` with optional filters (such as host, urlContains, method, statusMin, statusMax, mimeContains, slowerThanMs, largerThanBytes, limit)
- **THEN** the system builds a parameterized SQL query to filter entries
- **AND** the tool applies an optional `orderBy` (`status | timeMs | size | host | method | url`) with an optional `order` (`asc | desc`, default `desc`) over a whitelisted set of columns
- **AND** the tool applies an optional `limit` (default 50, max 200)
- **AND** it returns mapped requests as resource references with `{ type: "data-resource-refs", category: "requests", resources, total, limit, hasMore }`

#### Scenario: searchCookies filters cookies

- **WHEN** the agent calls `searchCookies` with optional filters (such as nameContains, valueContains, domain, secure, httpOnly, sameSite, direction, limit)
- **THEN** the system flattens request and response cookies from the redacted capture database and filters them in memory
- **AND** the tool applies an optional `orderBy` (`name | domain | expires`) with an optional `order` (`asc | desc`, default `desc`) before limiting
- **AND** the tool applies an optional `limit` (default 50, max 200)
- **AND** it returns mapped cookies as resource references with `{ type: "data-resource-refs", category: "cookies", resources, total, limit, hasMore }`

#### Scenario: captureStats aggregates requests

- **WHEN** the agent calls `captureStats` with a groupBy parameter (`status | host | mime`) and optional limit
- **THEN** the system aggregates request counts, total bytes, and average time
- **AND** the tool applies an optional `limit` (default 10, max 25)
- **AND** it returns `{ type: "data-capture-stats", groupBy, totals, groups }`

#### Scenario: publishFindings presents synthesized findings

- **WHEN** the agent has used one or more evidence tools and needs to summarize what matters
- **THEN** it may call `publishFindings` with 2-4 evidence-backed findings
- **AND** each finding includes an id, title, falsifiable claim, one primary `ResourceRef`, optional supporting `ResourceRef`s, lens, reason, optional metric, and optional next action
- **AND** the tool validates each ref against the active capture, drops findings with invalid primary refs, and drops invalid supporting refs
- **AND** it returns `{ type: "data-findings", items }`

### Requirement: Role and lens selection

The system SHALL let the user choose one fixed inspection role and one or more fixed inspection lenses for the active capture.

#### Scenario: User selects role and lenses

- **WHEN** the user chooses a role and lenses
- **THEN** the system persists those selections in UI state and includes them in future chat, finder, curation, and selected-resource requests

#### Scenario: User skips lens selection after choosing a role

- **WHEN** the user has selected a role and skips the lens steering prompt
- **THEN** the UI labels the action as a general scan instead of a plain skip
- **AND** the system runs the general scan across the fixed lenses

#### Scenario: Lenses are suggested

- **WHEN** a role is selected for a ready capture
- **THEN** the system can suggest and justify relevant lenses without requiring a separate sub-agent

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
- **AND** the role governs the language used to express findings (the selected lenses govern which findings are surfaced), so the same evidence is worded differently per role
- **AND** each role includes a default next-action bias that guides the assistant toward role-appropriate follow-up framing

#### Scenario: User toggles selected-resource chat scope

- **WHEN** a resource is selected in the workflow
- **THEN** the composer shows an "Asking about selected {kind}" row with a checkbox
- **AND** selecting a new resource checks the checkbox by default
- **AND** clicking the row toggles whether future chat requests include that selected resource
- **AND** unchecking the row keeps the resource selected in the resource explorer while omitting selected-resource context from future chat requests
- **AND** the row does not provide a dismiss action that clears the selected resource

### Requirement: Agent-curated focus items

The system SHALL keep the ready-capture overview useful without letting it dominate after inspection begins.

#### Scenario: Site overview collapses after agent work begins

- **WHEN** an agent request starts or the workflow contains typed agent output
- **THEN** the site overview auto-collapses while remaining available in workflow history

#### Scenario: Curated focus items use the shared findings artifact

- **WHEN** `curateFocusItems` returns the initial role/lens focus items
- **THEN** it returns `{ type: "data-findings", items }`
- **AND** the items use the same finding shape rendered by `publishFindings`

#### Scenario: Published findings render as assistant artifacts

- **WHEN** `publishFindings` returns findings during a chat response
- **THEN** the UI suppresses the raw tool execution row
- **AND** it renders the findings inline in the assistant message after any brief setup prose
- **AND** the assistant does not duplicate the same findings as markdown bullets or tables
