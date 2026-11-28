# syntax=docker/dockerfile:1.7
# One Dockerfile, two images:  docker build --target web .   /   --target orchestrator .
# Built on the VPS by docker-compose.prod.yml.

FROM node:24-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
# Installed for every user (the apps run as "node", not root).
RUN npm install -g pnpm@12.23.0
WORKDIR /app

# Install dependencies once for the whole workspace (layer cached until a lockfile changes).
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/orchestrator/package.json apps/orchestrator/package.json
COPY apps/bridge/package.json apps/bridge/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

FROM deps AS source
COPY . .

# ---------- web: the dashboard ----------
FROM source AS web-build
RUN pnpm --filter @nexi/web build

FROM web-build AS web
ENV NODE_ENV=production PORT=3000
# The app writes Next.js cache and the voice cache; give those folders to the "node" user.
RUN mkdir -p /data/voice-cache && chown -R node:node /data /app/apps/web/.next
EXPOSE 3000
USER node
CMD ["pnpm", "--filter", "@nexi/web", "start", "--port", "3000", "--hostname", "0.0.0.0"]

# ---------- orchestrator: agents, queue, PC bridge endpoint ----------
FROM source AS orchestrator
# The official Claude Code CLI, used only by the owner to sign in each account (see docs/runbook.md).
# M10: pinned to the version the Agent SDK in pnpm-lock.yaml ships with; bump both together.
RUN npm install -g @anthropic-ai/claude-code@2.1.332 && mkdir -p /data/claude && chown -R node:node /data
ENV NODE_ENV=production PORT=4000 NEXI_CLAUDE_DIR=/data/claude
EXPOSE 4000
USER node
CMD ["pnpm", "--filter", "@nexi/orchestrator", "start"]

# ---------- migrate: applies database migrations, then exits ----------
FROM source AS migrate
WORKDIR /app/packages/db
CMD ["pnpm", "exec", "drizzle-kit", "migrate"]
