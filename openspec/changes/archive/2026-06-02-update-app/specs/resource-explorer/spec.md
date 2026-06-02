## MODIFIED Requirements

### Requirement: Resource types

The system SHALL expose capture evidence through first-class resource types for requests and cookies, with payload summaries available as selected request detail. GraphQL, hosts, headers, assets, and redirects are not supported resource types in this version.

#### Scenario: User views requests

- **WHEN** a request resource is selected
- **THEN** the resource explorer shows method, URL or path, host, status, MIME type, size when available, timing when available, and related evidence

#### Scenario: User views cookies

- **WHEN** a cookie resource is selected
- **THEN** the resource explorer shows redacted value by default and relevant scope/security attributes when available

#### Scenario: User views payload summaries

- **WHEN** a payload summary is opened from selected request detail
- **THEN** the system shows metadata such as request reference, direction, content type, body presence, size, and hash when available, without exposing raw request or response body content

### Requirement: Agent tool UI rendering

The system SHALL render agent tool results for lists, resource details, and stats using custom compact components instead of generic raw JSON fallbacks.

#### Scenario: Rendering resource refs with truncation

- **WHEN** the `listResources` or `searchRequests` tool returns resource references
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
