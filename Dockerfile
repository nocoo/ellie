# syntax=docker/dockerfile:1
# Ellie — unified multi-stage Dockerfile
# Usage:
#   docker build --build-arg APP=web  -t ellie-web .
#   docker build --build-arg APP=admin -t ellie-admin .

ARG APP=web
ARG BUN_STABLE_IMAGE=oven/bun:1.5.0@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8

# ── Stage 1: Dependencies ──────────────────────────────────────────
FROM ${BUN_STABLE_IMAGE} AS deps
WORKDIR /app

# Copy all package.json files for workspace resolution
COPY package.json bun.lock ./
COPY apps/web/package.json ./apps/web/
COPY apps/admin/package.json ./apps/admin/
COPY apps/worker/package.json ./apps/worker/
COPY packages/types/package.json ./packages/types/
COPY packages/shared/package.json ./packages/shared/

RUN --mount=type=cache,id=ellie-bun-cache,target=/root/.bun/install/cache \
    bun install --frozen-lockfile

# ── Stage 2: Build ─────────────────────────────────────────────────
FROM deps AS builder
ARG APP
WORKDIR /app

# Fail fast if APP is not web or admin
RUN case "$APP" in web|admin) ;; *) echo "ERROR: APP must be 'web' or 'admin', got '$APP'" >&2; exit 1;; esac

# Copy only shared workspace packages and target app so unrelated changes
# (e.g. apps/worker or the sibling Next.js app) do not bust build cache.
COPY package.json tsconfig.json ./
COPY packages/types ./packages/types
COPY packages/shared ./packages/shared
COPY apps/${APP} ./apps/${APP}

# Build-time placeholders only for libs that read env at module-init
# (next-auth). Real secrets are injected at runtime via container env.
ENV WORKER_API_URL=http://placeholder
ENV FORUM_API_KEY=placeholder
ENV ADMIN_API_KEY=placeholder
ENV AUTH_SECRET=placeholder
ENV AUTH_GOOGLE_ID=placeholder
ENV AUTH_GOOGLE_SECRET=placeholder

RUN --mount=type=cache,id=ellie-${APP}-next,target=/app/apps/${APP}/.next/cache \
    if [ "$APP" = "admin" ]; then \
      bun run build:admin; \
    else \
      bun run build:forum; \
    fi

# ── Stage 3: Runner ────────────────────────────────────────────────
FROM ${BUN_STABLE_IMAGE} AS runner
ARG APP
WORKDIR /app

ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0

# Copy standalone build
COPY --from=builder /app/apps/${APP}/.next/standalone ./
COPY --from=builder /app/apps/${APP}/.next/static ./apps/${APP}/.next/static
COPY --from=builder /app/apps/${APP}/public ./apps/${APP}/public

# web listens on 7031, admin on 7032
EXPOSE 7031 7032

# Bake the app path into an env var so CMD can reference it at runtime
ENV APP_PATH=apps/${APP}/server.js
CMD ["sh", "-c", "bun $APP_PATH"]
