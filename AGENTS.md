# Working in request-inspector

The project has the following tools. Prefer them and their practices.
- Next.Js - https://nextjs.org/
- Vercel AI SDK https://chat-sdk.dev/
- Vercal AI Elements (For UI Components) - https://elements.ai-sdk.dev

## Project Shape

This is a small demo app. Keep the architecture simple and local-first.

## What this project is not:

- A multi-session chat application: It can make new sessions, but we do not support multiple conversations at once.

## What this project does not support

- Mobile viewports
- Accessibility standards

## Code Style

- Avoid backwards compatibility shims: Port directly.
- Prefer small, direct changes over abstractions.
- Do not add speculative extension points, extra observability, or broad refactors.
- For named value sets, prefer typed `as const` objects over TypeScript `enum`s or loose strings.
- Keep value sets co-located by default; move reused shared sets to the nearest domain `types.ts`, such as `lib/types.ts`.
- For display labels like bytes or timings, prefer the small helpers in `lib/display-formatting.ts` when they fit.
- Avoid `index.ts` barrel files


## Agent Instructions

- Agent prompts should define the desired outcome, constraints, and final response shape.
- Keep prompts short unless extra detail changes behavior.
- Do not carry over project-specific rules from unrelated apps.

## Verification

- Use `pnpm test` for Vitest.
- Use `pnpm run lint` for Biome + ESLint (React/Next rules).
- Use `pnpm run lint:deep` for the project-wide pass (adds knip: unused files, exports, dependencies).
- Use `pnpm run typecheck` for TypeScript compiler checks.
- For substantive changes, run the smallest relevant check first, then broaden if the change touches shared contracts.
