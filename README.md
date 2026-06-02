# Request Inspector

A small, local-first Next.js app for capturing a public web page's network
traffic and inspecting it with an AI agent.

## Important Tools & Methodologies

Leverages prior work to seed spec with project scaffolding, basic agentic chat, and basic HAR comprehension.

- ChatGPT Pro 🧠 deep reasoning & planning partner
- [OpenSpec](https://github.com/Fission-AI/OpenSpec) 📋 lock intent before writing code
- [Vercel AI SDK](https://github.com/vercel/ai) 🤖 TypeScript toolkit for agents
- [AI Elements](https://github.com/vercel/ai-elements) 🎨 prebuilt React chat UI components
- [Expect](https://github.com/millionco/expect) ✅ tests your agent in-browser
- [E2E Personas](.agents/skills/e2e-personas/SKILL.md) 🎭 persona-driven end-to-end coverage
- [Codex](https://github.com/openai/codex) `/goal` 💻 terminal coding agent
- Gemini 3.5 Flash ⚡ fast, cheap multimodal model


## How it works

1. **Capture** — Enter a public HTTPS URL. A headless Chromium browser
   (Playwright) loads the page and records all network activity.
2. **Import** — The recorded HAR is imported into a per-capture SQLite
   database (`captures/<id>/capture.db`) using the `harlite` binary.
3. **Inspect** — An AI agent (Vercel AI SDK + OpenAI) explores the captured
   evidence, using tools to search requests and cookies, inspect resources,
   run finders, and publish findings.

This is a demo app: single conversation at a time, desktop-only, no
accessibility guarantees.

## Agent workflows

The agent adapts to a selected role and inspection lenses, and grounds every
answer in the captured evidence (no fabricated URLs, IDs, or metrics).

- **Lens-driven investigation** — Pick lenses (e.g. performance, privacy) and
  the agent runs deterministic finders, then curates the candidates into a few
  interactive focus items. Flags off-lens signals and offers to add them.
- **Browse, filter, count** — Searches and filters requests and cookies
  (host, status, MIME, timing, size, flags) and renders grouped stats rather
  than answering from memory.
- **Drill into a resource** — Inspects a single selected or referenced request
  or cookie for detailed primary and related evidence.
- **Synthesize findings** — After a multi-step investigation, publishes 2–4
  falsifiable, evidence-backed conclusions, each tied to a resource reference.

Results render as interactive UI components, not just text.

### Workflow Visualization

```mermaid
flowchart TD
  A["Capture is ready"] --> B["Choose a role or keep it general"]
  B --> C["Choose an inspection focus or ask freely"]

  C --> D["Agent reviews the captured requests, cookies, timing, and page evidence"]
  D --> E["Agent surfaces a few focus items"]

  E --> F{"User picks what to inspect next"}
  F --> G["Open a request or cookie"]
  F --> H["Ask a follow-up question"]
  F --> I["Review evidence-backed findings"]

  G --> J["Agent drills into the selected resource"]
  H --> D
  J --> K["Agent explains what matters and cites captured evidence"]
  I --> K

  K --> F
```

## Tech stack

- [Next.js](https://nextjs.org/) (App Router) + React 19
- [Vercel AI SDK](https://chat-sdk.dev/) + OpenAI for the agent, [AI Elements](https://elements.ai-sdk.dev) for chat UI
- SQLite (`better-sqlite3`) for capture storage; `harlite` (Rust) for HAR → SQLite import
- Playwright for headless capture; Tailwind CSS + Radix UI; Biome + Vitest

## Local development

```bash
pnpm install
pnpm dev
```

Open `http://localhost:3000`.

Required runtime environment (see `.env.example`):

- `OPENAI_API_KEY`
- `HARLITE_PATH` — if `harlite` is not already on `PATH`
- `CAPTURES_PATH` — optional absolute path; defaults to `./captures`
- `BASIC_AUTH_ENABLED` / `BASIC_AUTH_USER` / `BASIC_AUTH_PASSWORD` — optional basic-auth gate

Verify runtime dependencies:

```bash
pnpm run preflight:runtime
```

## Deployment (Railway)

Deploy with the included `Dockerfile`:

- Mount a volume at `/app/captures`.
- Keep local secrets in `.env.local`; commit only `.env.example`.
- Run `pnpm run railway:setup` after `railway login` / `railway link` to generate encrypted `.env.production` and set `DOTENV_PRIVATE_KEY_PRODUCTION` on Railway.
- Deploy with `pnpm run railway:deploy`.
- Leave `CAPTURES_PATH=/app/captures` and `HARLITE_PATH=/usr/local/bin/harlite`.

The image builds on the Playwright Chromium base, compiles `harlite` in a Rust
stage, and starts through `scripts/start-docker.mjs` so encrypted production env
files fail closed when the decryption key is missing. Production encryption
forces `BASIC_AUTH_ENABLED=1`; local `.env.local` should keep it disabled with
`BASIC_AUTH_ENABLED=0`.

## Verification

```bash
pnpm test          # Vitest
pnpm run lint      # Biome + ESLint (React/Next rules)
pnpm run typecheck # tsc
pnpm run build
```

Run `pnpm run lint:deep` for project-wide checks (Biome + ESLint + knip:
unused files, exports, and dependencies).
