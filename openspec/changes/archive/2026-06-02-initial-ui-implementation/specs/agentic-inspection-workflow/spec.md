## ADDED Requirements

### Requirement: AI SDK agent wiring

The system SHALL wire the inspection workflow through one Vercel AI SDK `ToolLoopAgent` with deterministic typed tools and a typed UI message stream.

#### Scenario: Planning stays scoped

- **WHEN** implementation planning is recorded for the inspector workflow
- **THEN** it identifies the owned UI, API route, agent, capture, resource, finder, and prompt boundaries
- **AND** it keeps deferred work explicit without adding speculative architecture to the v1 build

#### Scenario: One agent route is used

- **WHEN** the chat route handles an inspection turn
- **THEN** it uses the shared inspector `ToolLoopAgent` from `lib/ai/` rather than rebuilding ad hoc model calls in the route handler
- **AND** the agent exposes only deterministic inspection tools for finder and selected-resource work

#### Scenario: Agent loop is bounded

- **WHEN** the inspector agent is configured
- **THEN** it sets an explicit bounded `stopWhen` condition appropriate for the local demo
- **AND** it does not rely on sub-agents for role, lens, or curation behavior

#### Scenario: Chat request includes current inspector context

- **WHEN** the user sends a chat message, clicks a follow-up suggestion, or requests focus-item curation
- **THEN** the client sends the current `captureId`, selected role, selected fixed lenses, optional selected `ResourceRef`, and optional custom steering text with that request
- **AND** those values are passed with the individual request rather than captured once in `useChat` setup

#### Scenario: Runtime context uses typed call options

- **WHEN** the shared inspector agent receives per-request inspector context
- **THEN** the context is passed through a typed agent call-options boundary, such as `callOptionsSchema` and `prepareCall`
- **AND** the system does not create separate agents for role, lens, selected-resource, or curation variants

#### Scenario: Server validates request context

- **WHEN** the chat route receives inspector context
- **THEN** it validates the capture state before using evidence-backed tools
- **AND** it rejects stale, mismatched-capture, or unsupported selected resources for that turn before building model context

#### Scenario: Conversation continuation is live-session only

- **WHEN** the user continues an inspection conversation in the current browser tab
- **THEN** the chat route uses only the current client-provided `UIMessage` list plus active inspector context for that turn
- **AND** the server does not restore, merge, or persist transcripts in v1
- **AND** a page reload or new session starts with an empty workflow transcript
- **AND** the system does not mix live continuation with provider-owned continuation IDs in v1

#### Scenario: Agent response uses AI SDK UI streaming

- **WHEN** the chat route streams an agent response
- **THEN** it returns an AI SDK UI message stream, such as `createAgentUIStreamResponse`
- **AND** if inspector-specific data parts need to be emitted outside the agent output, the route uses `createUIMessageStream` and merges the agent UI stream instead of creating a separate chat SSE protocol

### Requirement: Role and lens selection

The system SHALL let the user choose one fixed inspection role and one or more fixed inspection lenses for the active capture.

#### Scenario: User selects role and lenses

- **WHEN** the user chooses a role and lenses
- **THEN** the system stores those selections in live UI state and includes them in future chat, finder, curation, and selected-resource requests while the current tab remains loaded

#### Scenario: Lenses are suggested

- **WHEN** a role is selected for a ready capture
- **THEN** the system can suggest and justify relevant lenses without requiring a separate sub-agent

#### Scenario: Role shapes curation and tone

- **WHEN** a role is selected
- **THEN** the system uses that role to shape focus-item ranking, wording, and follow-up suggestions

### Requirement: Steering prompts

The system SHALL render role and lens choices as structured steering prompts in the agent workflow.

#### Scenario: Single-choice steering

- **WHEN** the workflow asks the user to choose one option, such as role
- **THEN** the UI renders a single-selection option group and stores exactly one selected value in live UI state

#### Scenario: Multi-choice steering

- **WHEN** the workflow asks the user to choose multiple options, such as inspection lenses
- **THEN** the UI renders a multi-selection option group and stores all selected values in live UI state

#### Scenario: Fixed role options are used

- **WHEN** the workflow asks for role selection
- **THEN** the UI renders only the fixed role options `developer`, `product manager`, `customer success`, and `business development`

#### Scenario: Fixed lens options are used

- **WHEN** the workflow asks for lens selection
- **THEN** the UI renders the fixed lens options `performance`, `security`, `reliability`, and `privacy`

#### Scenario: Lens selection requires at least one fixed lens

- **WHEN** the workflow asks for lens selection
- **THEN** the UI prevents submitting the prompt unless at least one fixed lens is selected
- **AND** the agent workflow should reject zero-lens finder requests when practical in v1

#### Scenario: Lens custom text is optional context

- **WHEN** the workflow asks for lens selection
- **THEN** the UI may include a `Something else` option for custom text without treating that text as an additional lens

#### Scenario: Custom option is selected

- **WHEN** the lens steering prompt includes a custom option and the user selects it
- **THEN** the UI reveals a text input and stores the text as curation/chat context only, not as a finder bundle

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

#### Scenario: Active capture already exists

- **WHEN** a capture already exists in live UI state
- **THEN** the workflow does not offer to start another capture and the agent cannot initiate a second capture

#### Scenario: User starts a new session

- **WHEN** the user clicks `New session`
- **THEN** the system clears the active capture and live inspector state, then returns the agent workflow to the new-target empty state

### Requirement: Lens-scoped finder candidates

The system SHALL run deterministic finder bundles for the selected lenses and return compact candidate findings to the agent.

#### Scenario: Finder bundles match lenses

- **WHEN** the selected lenses are submitted
- **THEN** the system maps `performance` to slow requests, large assets, heavy payloads, and third-party hosts; `security` to cookie issues, header policy issues, insecure requests, and third-party hosts; `reliability` to failed requests, redirect chains, and timeout-like requests; and `privacy` to tracking hosts, cookie issues, and third-party hosts

#### Scenario: Candidate findings are deterministic

- **WHEN** a finder scans captured resources
- **THEN** it emits candidate findings without model calls or model-generated SQL

#### Scenario: Candidate finding shape

- **WHEN** a finder emits a candidate finding
- **THEN** the candidate has exactly one primary `ResourceRef`, lens, short reason, and an optional primary metric

#### Scenario: Finder tools use redacted compact context

- **WHEN** candidate findings are returned to the agent
- **THEN** the data is compact and redacted, and raw request bodies, response bodies, raw cookie values, and raw header values are not included

### Requirement: Agent-curated focus items

The system SHALL render a small ordered set of focus items curated by the agent from deterministic candidate findings.

#### Scenario: Site overview item appears first

- **WHEN** a usable capture has imported evidence
- **THEN** the first workflow item is a collapsible site overview with site name, page size and/or load time, and a deterministic vertical category resolved via a domain heuristic (such as a local TLD/known-domain map)
- **AND** the site overview is not treated as a backend finding and does not trigger any model inference or AI calls

#### Scenario: Focus items are curated from candidates

- **WHEN** finder tools return candidate findings for selected lenses
- **THEN** the agent selects and orders focus items from those candidates, shaped by the selected role

#### Scenario: Three focus items are shown

- **WHEN** finder tools return three or more candidate findings
- **THEN** the workflow renders exactly three focus items

#### Scenario: Focus items prefer lens diversity

- **WHEN** multiple selected lenses produce candidate findings
- **THEN** the three focus items prefer different lenses, prioritized by role-shaped interestingness

#### Scenario: Same-lens fallback is allowed

- **WHEN** only one lens is selected or one lens produces the strongest available candidates
- **THEN** multiple focus items may come from the same lens so the workflow can still surface three focus items when enough candidates exist

#### Scenario: Fewer than three candidates exist

- **WHEN** selected lenses produce fewer than three candidate findings
- **THEN** the workflow renders all available candidate findings and shows a brief degraded-state note

#### Scenario: No notable signals

- **WHEN** selected lenses produce no candidate findings
- **THEN** the workflow shows a brief no-notable-signals message instead of empty focus item cards

#### Scenario: Focus item evidence is not fabricated

- **WHEN** the agent renders a focus item
- **THEN** it uses only `ResourceRef`s, metrics, and evidence returned by finder tools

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

#### Scenario: Follow-up suggestions appear for selected resource

- **WHEN** a focus item selects a resource
- **THEN** the prompt input shows selected-resource context such as `Asking about: <resource>` and two or three model-generated follow-up questions that, when clicked, are sent as a normal chat message

### Requirement: Selected-resource chat context

The system SHALL include selected resource context in follow-up chat requests.

#### Scenario: User asks about selected resource

- **WHEN** the user submits a chat message while a resource is selected
- **THEN** the chat request includes the selected `ResourceRef`, role, lenses, and capture ID

#### Scenario: Server builds selected context

- **WHEN** the chat route receives a selected `ResourceRef`
- **THEN** it fetches compact redacted evidence for that resource and related resources (such as same-host requests, same-domain cookies, or request headers) using pre-defined deterministic relation helpers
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
