# syntax=docker/dockerfile:1
# The hub. Build it from the root of the repository:
#   docker build -f apps/hub/Dockerfile -t mindroads-hub .

FROM node:24-bookworm-slim AS build
WORKDIR /src
ENV CI=1
# The version of pnpm stands in package.json ("packageManager").
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/hub/package.json apps/hub/
COPY packages/format/package.json packages/format/
COPY packages/host/package.json packages/host/
COPY packages/i18n/package.json packages/i18n/
COPY packages/learning/package.json packages/learning/
COPY packages/renderers/package.json packages/renderers/
COPY packages/retrieval/package.json packages/retrieval/
COPY packages/ui/package.json packages/ui/
# Only what the hub needs. The packages come from a cache when nothing about them changed.
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
  pnpm install --frozen-lockfile --filter "@mindroads/hub..."
COPY tsconfig.json ./
COPY packages packages
COPY apps/hub apps/hub
# Held back so that it fits on a server with 4 GB that does other work too: 1 GB instead of 1.8.
RUN NODE_OPTIONS=--max-old-space-size=512 RAYON_NUM_THREADS=1 TOKIO_WORKER_THREADS=1 \
  pnpm --filter @mindroads/hub build
# The small model that finds a French roadmap for an English question.
RUN node apps/hub/get-meaning.mjs /meaning

# Makes the nightly backup. It needs the tools of the same PostgreSQL as the database.
FROM pgvector/pgvector:pg17 AS backup
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl openssl \
  && rm -rf /var/lib/apt/lists/*
COPY infra/backup.sh infra/restore.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/*.sh
ENTRYPOINT []
CMD ["backup.sh"]

# The last stage is the one that is built when nobody names another.
FROM node:24-bookworm-slim AS hub
WORKDIR /app
ENV NODE_ENV=production PORT=3000 CONTENT_DIR=/data MEANING_DIR=/app/meaning
# Everything is in the built files. This image holds no packages and no source.
COPY --from=build /src/apps/hub/build ./build
COPY --from=build /meaning ./meaning
RUN echo '{"type":"module"}' > package.json && mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=4 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/readyz`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "build/server/index.js", "serve"]
