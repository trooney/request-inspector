FROM rust:1.94-bookworm AS harlite

RUN cargo install harlite

FROM mcr.microsoft.com/playwright:v1.60.0-noble AS deps

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@11.2.2 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM deps AS builder

COPY . .
RUN test -f .env.production || touch .env.production
RUN pnpm exec next build

FROM mcr.microsoft.com/playwright:v1.60.0-noble AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV CAPTURES_PATH=/app/captures
ENV HARLITE_PATH=/usr/local/bin/harlite
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

RUN corepack enable && corepack prepare pnpm@11.2.2 --activate

COPY --from=harlite /usr/local/cargo/bin/harlite /usr/local/bin/harlite
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/pnpm-lock.yaml ./pnpm-lock.yaml
COPY --from=builder /app/pnpm-workspace.yaml ./pnpm-workspace.yaml
COPY --from=builder /app/.env.production ./.env.production
COPY --from=builder /app/scripts ./scripts

RUN mkdir -p /app/captures && harlite --version

EXPOSE 3000

CMD ["node", "scripts/start-docker.mjs"]
