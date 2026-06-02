## ADDED Requirements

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

The system SHALL expose capture evidence through first-class resource types for requests, cookies, hosts, headers, payload summaries, assets, and redirects. GraphQL is not a supported resource type in this version.

#### Scenario: User views requests

- **WHEN** a request resource is selected
- **THEN** the resource explorer shows method, URL or path, host, status, MIME type, size when available, timing when available, and related evidence

#### Scenario: User views cookies

- **WHEN** a cookie resource is selected
- **THEN** the resource explorer shows redacted value by default and relevant scope/security attributes when available

#### Scenario: User views hosts

- **WHEN** a host resource is selected
- **THEN** the resource explorer shows grouped request counts and status summaries for that host

#### Scenario: User views headers, payloads, assets, or redirects

- **WHEN** a header, payload summary, asset, or redirect resource is selected
- **THEN** the resource explorer shows the relevant detail for that resource (request/response header, payload metadata summary without raw bodies, mime/size-filtered asset, or redirect chain) with redacted values by default

#### Scenario: User views payload summaries

- **WHEN** a payload summary resource is selected
- **THEN** the system shows metadata such as request reference, direction, content type, body presence, size, and hash when available, without exposing raw request or response body content

### Requirement: Resource references

The system SHALL represent selectable evidence with stable `ResourceRef` objects.

#### Scenario: Resource reference is selected

- **WHEN** the user selects a resource reference
- **THEN** the UI stores the `ResourceRef`, replaces any previous selected resource, and opens the detail panel for that resource

#### Scenario: Focus item references a resource

- **WHEN** a focus item has a primary `ResourceRef`
- **THEN** clicking the focus item sets that `ResourceRef` as the selected resource and renders its detail

### Requirement: Resource detail panel

The system SHALL show focused detail for the selected resource without requiring the model to infer or perform the selection.

#### Scenario: Detail is requested

- **WHEN** a selected resource changes
- **THEN** the system fetches detail for that exact `ResourceRef` from the single redacted database (`capture.db`) and renders headers, cookies, payload metadata, timing, related resources, and redaction status when available

#### Scenario: Detail uses key/value presentation

- **WHEN** resolved resource detail is rendered in the resource explorer
- **THEN** the detail panel presents resource attributes as key/value rows wherever the data shape allows it, including related resources and redaction status
- **AND** the panel header identifies the resource kind and ID without showing a generic `Resource Detail` title

#### Scenario: Resource reference is invalid

- **WHEN** a selected `ResourceRef` is stale, missing, unsupported, or does not belong to the active capture
- **THEN** the resource explorer shows a visible unresolved-resource state and does not fetch unvalidated resource data

#### Scenario: Resource reference is resolved safely

- **WHEN** the server resolves a `ResourceRef`
- **THEN** it uses an allowlisted resource-kind mapping and does not use client-provided `table` or `id` values as raw SQL or filesystem input

#### Scenario: Detail is opened from a focus item

- **WHEN** the selected resource came from a focus item
- **THEN** the detail panel may show a short highlight reason in the header but does not duplicate the full finding context from the workflow card
