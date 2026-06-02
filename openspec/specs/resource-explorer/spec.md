# resource-explorer Specification

## Purpose
Define how redacted capture evidence is represented, selected, resolved, and rendered through request and cookie resources.
## Requirements
### Requirement: Selected resource explorer

The system SHALL show at most one selected resource in the resource explorer at a time.

#### Scenario: No resource is selected

- **WHEN** no `ResourceRef` is selected
- **THEN** the resource explorer shows only very dim `No resource selected` text

#### Scenario: Resource is selected from workflow

- **WHEN** the user clicks a resource reference in a message, focus item, or tool result
- **THEN** the system stores that `ResourceRef` as the only selected resource and renders its detail in the resource explorer

#### Scenario: User dismisses the selected resource

- **WHEN** the user clicks a close or dismiss action on the selected resource detail panel
- **THEN** the system clears the active `ResourceRef` selection, returning the resource explorer to the dim `No resource selected` state without creating an agent turn

### Requirement: Resource types

The system SHALL expose capture evidence through first-class resource types for requests and cookies, with payload summaries available as selected request detail. GraphQL, hosts, headers, assets, and redirects are not supported resource types in this version.

#### Scenario: User views requests

- **WHEN** a request resource is selected
- **THEN** the resource explorer shows method, URL or path, host, status, MIME type, size when available, timing when available, connection metadata when available, payload metadata when available, and related evidence

#### Scenario: User views cookies

- **WHEN** a cookie resource is selected
- **THEN** the resource explorer shows redacted value by default and relevant scope/security attributes when available
- **AND** cookie values remain present as redacted placeholders instead of being omitted

#### Scenario: User views payload summaries

- **WHEN** a payload summary is opened from selected request detail
- **THEN** the system shows metadata such as request reference, direction, content type, body presence, size, and hash when available, without exposing raw request or response body content

### Requirement: Resource references

The system SHALL represent selectable evidence with stable `ResourceRef` objects.

#### Scenario: Resource reference identity is stored

- **WHEN** the UI stores or sends a selected resource reference
- **THEN** the `ResourceRef` includes `captureId`, `table`, `kind`, and `id`
- **AND** the `table` value matches the selected `kind`

#### Scenario: Model-facing resource references are hydrated server-side

- **WHEN** the model supplies a resource reference for an agent tool
- **THEN** the model supplies only the resource `kind` and `id`
- **AND** the server derives `captureId` from the active capture and `table` from the resource kind before resolving the reference

#### Scenario: Resource reference is selected

- **WHEN** the user selects a resource reference
- **THEN** the UI stores the `ResourceRef`, replaces any previous selected resource, and opens the detail panel for that resource

#### Scenario: Already selected workflow resource is selected again

- **WHEN** the user clicks a workflow or inline message resource reference that matches the active selected resource
- **THEN** the UI clears the selected resource and returns the resource explorer to the dim `No resource selected` state without creating an agent turn

#### Scenario: Focus item references a resource

- **WHEN** a focus item has a primary `ResourceRef`
- **THEN** clicking the focus item sets that `ResourceRef` as the selected resource and renders its detail

### Requirement: Resource detail panel

The system SHALL show focused detail for the selected resource without requiring the model to infer or perform the selection.

#### Scenario: Detail is requested

- **WHEN** a selected resource changes
- **THEN** the system fetches detail for that exact `ResourceRef` from the single redacted database (`capture.db`) and renders headers, cookies, payload metadata, timing, related resources, and redaction status when available

#### Scenario: Related evidence is rendered

- **WHEN** resolved resource detail includes related evidence
- **THEN** the resource explorer renders related evidence as bounded key/value rows from the redacted resolver context
- **AND** request detail may show related request and response headers
- **AND** cookie detail may show same-domain cookies with direction and request ID when available
- **AND** hosts, assets, and redirects are not independent selectable resources in this version; when relevant, they are represented through request fields or request-backed findings

#### Scenario: Detail uses key/value presentation

- **WHEN** resolved resource detail is rendered in the resource explorer
- **THEN** the detail panel presents resource attributes as key/value rows wherever the data shape allows it, including related resources and redaction status
- **AND** the panel header identifies the resource kind and ID without showing a generic `Resource Detail` title

#### Scenario: Redacted placeholders are visible

- **WHEN** resolved detail includes a redacted header, cookie, URL, or query-string value
- **THEN** the resource explorer shows the redacted placeholder, such as `[REDACTED]`, in the relevant key/value row
- **AND** the resource explorer does not expose raw sensitive values

#### Scenario: Resource reference is invalid

- **WHEN** a selected `ResourceRef` is stale, missing, unsupported, or does not belong to the active capture
- **THEN** the resource explorer shows a visible unresolved-resource state and does not fetch unvalidated resource data

#### Scenario: Resource reference is resolved safely

- **WHEN** the server resolves a `ResourceRef`
- **THEN** it uses an allowlisted resource-kind mapping and does not use client-provided `table` or `id` values as raw SQL or filesystem input

#### Scenario: Detail is opened from a focus item

- **WHEN** the selected resource came from a focus item
- **THEN** the detail panel may show a short highlight reason in the header but does not duplicate the full finding context from the workflow card

### Requirement: Agent tool UI rendering

The system SHALL render agent tool results for lists, resource details, and stats using custom compact components instead of generic raw JSON fallbacks.

#### Scenario: Rendering resource refs with truncation

- **WHEN** the `listResources`, `searchRequests`, or `searchCookies` tool returns resource references
- **THEN** the UI renders them as clickable elements
- **AND** if `hasMore` is true, the UI displays a compact "showing N of total" line

#### Scenario: Loading additional listed resources

- **WHEN** the `listResources` output has more results than the rendered inline limit
- **THEN** the UI offers a compact load-more action for that list
- **AND** the load-more action requests the next page for the same ready capture and category through the resource-list API
- **AND** the API supports only the request and cookie categories, clamps page and limit values, and returns `{ type: "data-resource-refs", category, resources, total, page, limit, hasMore }`
- **AND** newly loaded rows append to the existing list without duplicating already rendered resource refs

#### Scenario: Rendering resource detail

- **WHEN** the `inspectResource` tool returns a resource detail
- **THEN** the UI renders scalar primary fields as compact `key: value` rows
- **AND** it summarizes arrays and objects instead of dumping raw JSON
- **AND** it shows a compact related-item count
- **AND** it suppresses the generic raw JSON tool fallback for `inspectResource`

#### Scenario: Rendering capture stats

- **WHEN** the `captureStats` tool returns request statistics
- **THEN** the UI renders one totals line, including count, total bytes, and average time
- **AND** it renders a compact grouped count list sorted by count descending
- **AND** it suppresses the generic raw JSON tool fallback for `captureStats`

#### Scenario: Rendering focus items and candidate findings with ResourceItem components

- **WHEN** the UI renders focus items or candidate findings
- **THEN** it uses unified `ResourceItem` components (such as `ResourceItemList`, `ResourceItem`, `ResourceItemContent`, `ResourceItemBadge`, `ResourceItemLabel`, and `ResourceItemMetric`)
- **AND** it compares resource references using a strict identifier-based equality check (`isSameResourceRef`) to prevent mismatched selection highlights
- **AND** completed finder candidate results start collapsed with a compact count in the tool header
- **AND** expanding the finder tool preserves the clickable candidate rows for evidence selection

#### Scenario: Focus items teach evidence selection

- **WHEN** the UI renders focus items
- **THEN** it indicates that selecting a focus item opens supporting evidence in the resource explorer
- **AND** each focus item exposes a compact "why this surfaced" hover affordance using the finding reason and primary evidence reference

#### Scenario: Composer placeholder reflects selected resource kind

- **WHEN** a resource is selected and selected-resource chat scope is enabled
- **THEN** the composer placeholder names resource-specific question types for that resource kind
- **AND** when selected-resource chat scope is disabled or no resource is selected, the composer uses the capture-wide placeholder
