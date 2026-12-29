# Ellie

Forum (`apps/web`) and admin (`apps/admin`) Next.js/Auth.js apps using `@nocoo/basalt`, backed by a Cloudflare Worker API (`apps/worker`, D1/KV/R2).
Docs: [README](README.md) · [Development](docs/25-development.md) · [API Architecture](docs/api-architecture.md) · [Agent Details](docs/26-agent-development.md) · [Local Test Stack](docs/23-local-test-stack.md) · [Retrospective](Retrospective.md)

Nested `apps/web/AGENTS.md` and `apps/admin/AGENTS.md` hold Next.js-generated rules (kept committed so `next dev` leaves the tree clean), not separate handbooks.

## Commands & Pitfalls

- Local dev: `bun run dev:forum` (`ellie.dev.hexly.ai` -> `:7031`), `bun run dev:admin` (`ellie-admin.dev.hexly.ai` -> `:7032`), `bun run worker:dev` (`cf dev -- --port 8787`, config in `apps/worker/cloudflare.config.ts`).
- Worker CLI (`cf@1.0.0`, run inside `apps/worker`): `bunx cf workers types` (writes `.cloudflare/types/index.d.ts`), `bunx cf build` (Build Output v1 at `.cloudflare/output/v1/workers/default/`), `bunx cf deploy --prebuilt --dry-run`, `bunx cf d1 migrations apply 2b4bbcda-6a08-45bf-bbde-badfa4d73c8f [--local --persist-to <dir>]`, `bunx cf workers secrets update <KEY> --worker ellie`.
- Env files: symlink `apps/worker/.dev.vars` to root `.dev.vars`; keep separate `.env.local` files in `apps/web` and `apps/admin` (see `.example` templates).
- Integration & BDD: `bun run test:l2` (local Worker API), `bun run gate:l2` (adds strict route audit), `bun run test:e2e:bdd` (forum then admin serially).

## Invariants

- **Three-layer API**: Browser -> Next.js proxy -> Worker -> D1/KV/R2; add a proxy route per browser Worker route and sync [API docs](docs/api-architecture.md).
- **Split credentials**: `API_KEY` (Key A) and `ADMIN_API_KEY` (Key B) are distinct server-only secrets; use `apiClient` in browsers and never log keys.
- **Migration-first deploy**: `apps/worker/migrations/` is the schema authority; deploy only via `bun run worker:deploy` so D1 migrations apply before code.
- **Boundary tests**: Test SQL generation and authorization at both the Next.js proxy and Worker boundaries.
- **Shanghai dates**: Use `Intl.DateTimeFormat.formatToParts()` with explicit UTC arithmetic for Shanghai date boundaries; never locale-string round trips.
- **Release & CD**: `main` push or `deploy=true` runs `quality` -> `deploy-worker` -> Docker `deploy`; sync versions ([docs](docs/26-agent-development.md)).
- **Health probes (`system1-live`)**: `/api/live` on `apps/worker` (D1 `SELECT 1 AS ok` with 2,000 ms deadline, `!env.DB` -> 503 `down`) and `apps/web` / `apps/admin` (process-up without Worker chaining) emit `application/json; charset=utf-8`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, and `X-Robots-Tag: noindex`.
- **Clean commit units**: Wait for `.githooks/pre-commit` (`core.hooksPath .githooks`) to finish and confirm clean `git status` before starting the next edit. L2 stays in `.githooks/pre-push` and CI `L3`.
- **Local-only test isolation**: Tests use local SQLite/KV/R2 with per-run state, markers, and guarded cleanup; remote `-test` resources are decommissioned.

## Quality Exceptions

Follows `system1-quality` ([quality-slots.yml](.github/workflows/quality-slots.yml); `quality / Z1: Gate` required on `main` via [pipeline.yml](.github/workflows/pipeline.yml)) on Bun 1.5.0 native tooling (`bun check`, `bun lint`, `bun fmt`, `bun test`) and `nocoo/base-ci` `v2026.29`.

- `typescript` stays in root, `apps/web`, and `apps/admin` `devDependencies` because `next build` checks for `typescript/lib/typescript.js` (`verify-typescript-setup.js`); `S1` runs `bun check --no-script -b` after `next typegen` and `cf workers types` (which needs Node `>=22.18.0`).
- `tsconfig.json` project references cover `apps/web`, `apps/worker`, and `packages/types` only (`apps/admin` and `packages/shared` are checked independently; `packages/shared` lacks `@types/node` for `process`).
- `bun lint` / `bun fmt` gaps vs Biome: no `css/*`, `html/*`, `performance/noDelete`, or `security/noSecrets` (covered by G1 `gitleaks`). `no-empty` allows empty catches (`allowEmptyCatch = true`), `no-useless-assignment` is off, and 4 pre-existing `react-hooks/exhaustive-deps` warnings are scoped off in `bunfig.toml` (`censor-words/page.tsx`, `ip-bans/page.tsx`, `use-admin-crud.ts`, `messages-page.tsx`). `bun fmt` ignores `assets/**`, Markdown, TOML, YAML, SQL, and workflows.
- `L2 Runtime`: `N/A` (Worker unit tests run in `bun test`; HTTP and in-process SQLite verified in `L3`).
- `L4` splits into Web 1/2, Web 2/2, and Admin Chromium suites (currently boots `next dev` via `run-l3*.ts` rather than consuming `B1` artifacts); `G2` scans `bun.lock`.
- `L1` runs `bun test` with `base-ci` `bun-test` (`lcov_gate.ts`, aggregate `>=90%` lines/functions; excl. `src/components/**`, `src/app/**`). Bun LCOV emits no `BRF`/`BRH` branch records (branch threshold N/A), ignores `/* v8 ignore */`, and omits unimported files (caught by `source-globs`). Pure type/re-export files (`apps/worker/src/entry.ts`, `apps/worker/src/lib/env.ts`, `packages/shared/src/viewmodels/breadcrumbs.ts`) are excluded.
- `test.only` exits `0` in `bun test` and is blocked by `bun lint` `bun:test/no-focused-tests`. `apps/web/tests/setup.ts` mocks `server-only`.
- `P1 Package`: splits into Docker `deps` smoke (sharing `ellie-web` BuildKit cache) and Worker `cf build && cf deploy --prebuilt --dry-run` (`.cloudflare/output`).

## Resources & Isolation

| Lane                       | Endpoint / State                                                      | Boundary                                          |
| -------------------------- | --------------------------------------------------------------------- | ------------------------------------------------- |
| Dev                        | Forum `:7031`, Admin `:7032`, Worker `:8787`, `.cloudflare/state/dev` | Daily local data; open via Caddy HTTPS domains    |
| L2 API (`test:l2`)         | Worker `:17031` (or free port), `.cloudflare/state/e2e`               | Local Miniflare/SQLite (`scripts/run-l2.ts`)      |
| L3/L4 BDD (`test:e2e:bdd`) | Worker `:8788`, Forum `:27031`, Admin `:7032`, `.cloudflare/state/l3` | Run forum then admin serially; keep ports free    |
| Prod                       | `bbs.tongji.net`, `admin.tongji.net`, Cloudflare Worker               | Read-only unless authorized; Worker deploys first |
