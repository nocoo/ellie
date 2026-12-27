# syntax=docker/dockerfile:1
# Ellie — unified multi-stage Bun 1.5 AOT + distroless Dockerfile
# Usage:
#   docker build --build-arg APP=web  -t ellie-web .
#   docker build --build-arg APP=admin -t ellie-admin .

ARG APP=web
ARG BUN_STABLE_IMAGE=oven/bun:1.5.0@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8
ARG DISTROLESS_BASE_IMAGE=gcr.io/distroless/base-debian12:nonroot@sha256:7f0c72cd138b442ae0deeb69c08b1acf5525439ba251a49ad93c320a061567e5
ARG DISTROLESS_CC_IMAGE=gcr.io/distroless/cc-debian12:nonroot@sha256:9dac0a79194e45a7da0158a9c6da57b217585af0786db3845d1f0ec1a0dd182f

# ── Stage 1: Dependencies ──────────────────────────────────────────
FROM ${BUN_STABLE_IMAGE} AS deps
ARG BUN_CONFIG_REGISTRY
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

# ── Stage 2: Build + Bun 1.5 AOT compile ───────────────────────────
FROM deps AS builder
ARG APP
WORKDIR /app

# Fail fast if APP is not web or admin
RUN case "$APP" in web|admin) ;; *) echo "ERROR: APP must be 'web' or 'admin', got '$APP'" >&2; exit 1;; esac

# Copy only shared workspace packages, target app, and container entrypoint
# so unrelated changes do not bust build cache.
COPY package.json tsconfig.json ./
COPY packages/types ./packages/types
COPY packages/shared ./packages/shared
COPY apps/${APP} ./apps/${APP}
COPY scripts/container-main.ts ./scripts/container-main.ts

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

# Compile standalone Next.js server + all server route chunks into a single
# Bun 1.5 AOT binary. For APP=web, externalize sharp (including Turbopack's
# hashed external alias) and stage only its minimal runtime dependency tree.
RUN set -eu; \
    STANDALONE="/app/apps/${APP}/.next/standalone"; \
    mkdir -p /out "$STANDALONE/apps/${APP}/.next/static" "$STANDALONE/apps/${APP}/public"; \
    cp -a "/app/apps/${APP}/.next/static/." "$STANDALONE/apps/${APP}/.next/static/"; \
    cp -a "/app/apps/${APP}/public/." "$STANDALONE/apps/${APP}/public/"; \
    cp /app/scripts/container-main.ts "$STANDALONE/container-main.ts"; \
    APP_VERSION=$(bun -p 'JSON.stringify(require("/app/package.json").version)'); \
    cd "$STANDALONE"; \
    ENTRYPOINTS=$(find "apps/${APP}/.next/server" -name '*.js' | sort); \
    if [ "$APP" = "web" ]; then \
      SHARP_EXTERNALS=""; \
      SHARP_ALIASES=""; \
      for p in apps/web/.next/node_modules/sharp-*; do \
        [ -e "$p" ] || [ -L "$p" ] || continue; \
        name=$(basename "$p"); \
        SHARP_EXTERNALS="$SHARP_EXTERNALS --external $name"; \
        SHARP_ALIASES="$SHARP_ALIASES $name"; \
        rm -f "$p"; \
      done; \
      bun build --compile --aot --trim \
        --aot-allow-code-from-disk \
        --external sharp --external '@img/*' $SHARP_EXTERNALS \
        --no-compile-autoload-dotenv \
        --no-compile-autoload-bunfig \
        --define "__ELLIE_VERSION__=${APP_VERSION}" \
        ./container-main.ts "./apps/${APP}/server.js" $ENTRYPOINTS \
        --asset "apps/${APP}/.next" \
        --asset "apps/${APP}/public" \
        --outfile /out/ellie; \
      mkdir -p /out/node_modules/@img; \
      cp -a /app/node_modules/.bun/sharp@*/node_modules/sharp /out/node_modules/sharp; \
      cp -a /app/node_modules/.bun/detect-libc@*/node_modules/detect-libc /out/node_modules/detect-libc; \
      cp -a /app/node_modules/.bun/semver@*/node_modules/semver /out/node_modules/semver; \
      cp -a /app/node_modules/.bun/@img+colour@*/node_modules/@img/colour /out/node_modules/@img/colour; \
      for pkg in /app/node_modules/.bun/@img+sharp-linux-*@*/node_modules/@img/sharp-linux-* \
                 /app/node_modules/.bun/@img+sharp-libvips-linux-*@*/node_modules/@img/sharp-libvips-linux-*; do \
        [ -d "$pkg" ] || continue; \
        cp -a "$pkg" "/out/node_modules/@img/$(basename "$pkg")"; \
      done; \
      for alias in $SHARP_ALIASES; do \
        ln -s sharp "/out/node_modules/$alias"; \
      done; \
      test -f /out/node_modules/sharp/package.json; \
      ls /out/node_modules/@img/sharp-linux-*/lib/*.node >/dev/null; \
    else \
      bun build --compile --aot --trim \
        --external sharp \
        --no-compile-autoload-dotenv \
        --no-compile-autoload-bunfig \
        --define "__ELLIE_VERSION__=${APP_VERSION}" \
        ./container-main.ts "./apps/${APP}/server.js" $ENTRYPOINTS \
        --asset "apps/${APP}/.next" \
        --asset "apps/${APP}/public" \
        --outfile /out/ellie; \
    fi

# ── Stage 3a: Runner (web — distroless/cc for external libvips) ────
FROM ${DISTROLESS_CC_IMAGE} AS runner-web
WORKDIR /app

ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=7031
ENV ELLIE_APP=web
ENV MALLOC_ARENA_MAX=2
ENV NODE_PATH=/app/node_modules

COPY --from=builder /out/ellie /app/ellie
COPY --from=builder /out/node_modules /app/node_modules

EXPOSE 7031
ENTRYPOINT ["/app/ellie"]

# ── Stage 3b: Runner (admin — pure single-binary distroless/base) ──
FROM ${DISTROLESS_BASE_IMAGE} AS runner-admin
WORKDIR /app

ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=7032
ENV ELLIE_APP=admin

COPY --from=builder /out/ellie /app/ellie

EXPOSE 7032
ENTRYPOINT ["/app/ellie"]

# ── Stage 3: Final Runner ──────────────────────────────────────────
FROM runner-${APP} AS runner
