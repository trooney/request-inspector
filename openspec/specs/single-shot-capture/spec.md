# single-shot-capture Specification

## Purpose
Define the local capture contract for one approved public HTTPS target, including URL safety, Playwright capture, HAR import, redaction, readiness, and failure states.
## Requirements
### Requirement: Single-shot capture

The system SHALL allow a user to request one capture for a well-formed public HTTPS target URL using a local Playwright browser context. The capture loads the URL, waits for network activity to settle, and imports the HAR into one redacted SQLite database only after explicit user approval. There is no authentication, stored auth state, or scripted navigation.

#### Scenario: User submits a target

- **WHEN** the user submits a well-formed public HTTPS target URL
- **THEN** the system renders a pending network-request approval in the agent workflow with the target URL and a short description of the capture action

#### Scenario: User selects a default target

- **WHEN** the user selects a default target suggestion such as `https://www.google.com` or `https://github.com`
- **THEN** the system uses that URL as the pending target and renders the same network-request approval

#### Scenario: Target URL is rejected

- **WHEN** the user submits a malformed URL, a non-HTTPS URL, localhost, a loopback/private/link-local/reserved IP, an internal hostname, or a URL using `file:`, `data:`, `javascript:`, or a browser-internal scheme
- **THEN** the system rejects the target before starting Playwright and shows a structured validation message
- **AND** this validation runs server-side in the capture-start route, not only in the UI

#### Scenario: Target hostname resolves to a blocked address

- **WHEN** the user submits an HTTPS hostname that passes URL-shape checks but DNS resolves to any private, loopback, link-local, or reserved IP address
- **THEN** the system rejects the target before starting Playwright and shows a structured validation message

#### Scenario: User approves capture

- **WHEN** the user approves the pending network request
- **THEN** the system creates a capture record with a stable capture ID and begins capture processing
- **AND** server-side pending approval token/nonce enforcement is deliberately deferred in v1 to limit build time, with the deferral recorded in the build near the capture-start route

#### Scenario: User rejects capture

- **WHEN** the user rejects the pending network request
- **THEN** the system does not make the network request and returns the workflow to the URL input

#### Scenario: Capture uses isolated browser state

- **WHEN** the capture worker opens the target URL
- **THEN** it uses a fresh browser context that does not reuse cookies or cache from unrelated contexts, loads the page, waits briefly for the network to settle, and closes the context to flush the HAR

#### Scenario: Approved target redirects

- **WHEN** an approved HTTPS target issues a redirect
- **THEN** the worker follows the redirect and captures the resolved page

### Requirement: Page usability gate

The system SHALL determine whether the captured main document is usable before enabling normal inspection.

#### Scenario: Page is usable

- **WHEN** navigation returns a main document response with a usable rendered page body
- **THEN** the system records the main document status when available and continues import, redaction, and summary generation before marking the capture ready

#### Scenario: Page is not usable

- **WHEN** navigation fails, returns no usable rendered page body, or returns an HTTP status page that cannot be inspected as a usable page snapshot
- **THEN** the system surfaces the status and reason to the user, records a structured failure, and does not enable resource browsing, finding generation, or selected-resource chat for that capture

### Requirement: HAR recording and import

The system SHALL record HAR output for usable captures and import it into a single redacted local SQLite database for querying.

#### Scenario: Harlite availability preflight

- **WHEN** a capture is requested or before import begins
- **THEN** the system runs a preflight check to verify that the `harlite` CLI binary is available and runnable
- **AND** if the preflight check fails, the system blocks the capture/import process, records a structured setup failure, and surfaces clear setup instructions to the user

#### Scenario: Capture succeeds

- **WHEN** the preflight check passes, navigation completes, and the browser context closes
- **THEN** the system writes transient HAR output, imports it into the redacted `capture.db` metadata-first using Harlite, and deletes the raw HAR after successful import

#### Scenario: Payload metadata is summarized

- **WHEN** request or response body metadata is available from the HAR import
- **THEN** the system stores payload summaries such as body presence, size/hash/content type, and related request reference without exposing raw request or response bodies through agent tools or product interfaces

#### Scenario: Capture status is requested

- **WHEN** the client opens the capture status stream
- **THEN** the system streams stage updates over Server-Sent Events (current stage, target URL, capture ID, and any available summary or failure reference) until a terminal status, without client polling

#### Scenario: Capture artifacts are stored locally

- **WHEN** the system creates, updates, completes, or fails a capture
- **THEN** it stores capture-scoped artifacts under `captures/<captureId>/`
- **AND** `meta.json` is the status source of truth for `pending`, `capturing`, `importing`, `ready`, or `failed`
- **AND** failed captures write `failure.json`, ready captures write `summary.json`, and queryable evidence lives in the redacted `capture.db`

#### Scenario: Project file system topology

- **WHEN** the project directory structure is inspected or deployed
- **THEN** the system SHALL organize source code and runtime artifacts according to the following high-level topology:
  - `app/` — Next.js App Router pages and API routes
    - `api/` — Backend API endpoints for captures, chat, and resources
  - `components/` — React UI components
    - `ai-elements/` — AI chat interface components
    - `inspector/` — Inspector workspace and workflow components
    - `ui/` — Common UI primitives and design system components
  - `lib/` — Core application logic and domain modules
    - `ai/` — Agent configuration, system prompts, and tools
      - `agents/` — Agent definitions and tool catalogs
    - `captures/` — Capture lifecycle, worker, and storage
    - `evidence/` — SQLite database wrapper
    - `finders/` — Lens-specific deterministic finder bundles
    - `logging/` — Log sanitization and tracking
    - `prompts/` — Prompt rendering and context builders
    - `resources/` — Resource reference resolution and hydration
    - `safety/` — Content policy and input filtering
  - `openspec/` — Specifications, change proposals, and tasks
    - `specs/` — Feature specifications
  - `scripts/` — Build, preflight, and deployment scripts
  - `captures/` — Local capture directory (runtime state and SQLite databases)
  - `e2e/` — Playwright end-to-end tests

### Requirement: Redacted model context

The system SHALL use redacted capture evidence as the sole source for both local UI rendering and AI context.

#### Scenario: Redaction completes

- **WHEN** HAR import runs for a usable capture
- **THEN** a redaction pass scrubs sensitive data (cookie values, sensitive headers like Authorization/Cookie/Set-Cookie, and query-string secrets) in `capture.db` as part of the import step, before the capture is marked ready, so nothing downstream (UI, chat, or findings) ever reads raw values
- **AND** raw body blobs are removed from the database
- **AND** cookie and Set-Cookie names and attributes may remain visible, but their secret values are replaced with redacted placeholders

#### Scenario: Redaction or import fails

- **WHEN** HAR import or database redaction fails after transient raw capture output exists
- **THEN** the system marks the capture failed and removes any raw HAR or partially imported database that could contain unredacted evidence before normal inspection can read it

#### Scenario: Model context is built

- **WHEN** the agent needs capture evidence
- **THEN** the system reads exclusively from the redacted single database store (`capture.db`) and never has access to raw sensitive values

### Requirement: Readiness-gated capture data access

The system SHALL reject normal capture-data requests until a capture is ready.

#### Scenario: Capture data is requested before ready

- **WHEN** a route for capture summary, resources, resource context, transcript, or chat data is requested while the capture status is `pending`, `capturing`, or `importing`
- **THEN** the system returns a structured non-500 not-ready response, such as HTTP 409 with `Capture is not ready.`
- **AND** it does not read `capture.db`, transcript data, or model context for that request

### Requirement: Structured capture failures

The system SHALL classify obvious capture failures and unusable page outcomes into structured failure states.

#### Scenario: Navigation fails

- **WHEN** the target cannot be loaded due to a navigation error, non-inspectable HTTP status response, not-found response, or SSL/network error
- **THEN** the system records a structured capture failure (such as `navigation_failed`, `http_status_blocked`, `not_found`, or `ssl_or_network_error`) with the URL, final URL when available, status when available, and a short user-facing reason

#### Scenario: Bot protection or challenge appears

- **WHEN** the page title, final URL, DOM text, or network evidence indicates a challenge page
- **THEN** the system records a `challenge_or_bot_protection` capture failure with the detected signals

#### Scenario: Navigation times out

- **WHEN** the target page does not finish within the configured timeout
- **THEN** the system records a `timeout` capture failure with the timeout and last known URL when available
