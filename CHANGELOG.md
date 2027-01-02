# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

## [1.15.11] - 2027-01-02

### Changed

- Upgrade `@nocoo/basalt` to `^3.10.5` across `apps/web` and `apps/admin`, align root viewport `viewportFit: "cover"` / light-dark `themeColor` / L0 background tokens, migrate `apps/admin` shell to default `layout="responsive"`, CSS `hidden md:flex` + persistent `<SidebarDrawer>`, and direct `<ContentIsland>`, and clean up redundant button/card overrides.

### Fixed

- Add `--basalt-safe-bottom` / `--basalt-safe-left` / `--basalt-safe-right` offsets to `AdminBatchBar`, convert `h-screen` / `vh` utilities to `dvh`, enforce `grid-cols-1` + `min-w-0` across all responsive and single-column grids (`admin` + `web`), rework mobile `nav-links-editor` row layout, preserve wrapping on multi-line full-width buttons, and constrain 320px dialog/popover widths and scroll focus-ring clearance.

## [1.15.10] - 2026-12-29

### Fixed

- Align `/api/live` across `apps/worker`, `apps/web`, and `apps/admin` with `system1-live`: emit `application/json; charset=utf-8`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, and `X-Robots-Tag: noindex`; probe D1 with `SELECT 1 AS ok` under a 2,000 ms deadline, return `503` `status: "down"` with `checks: { db }` and `console.error` on missing binding or probe failure without leaking raw errors.

## [1.15.9] - 2026-12-29

### Changed

- Defer `@cap.js/widget` loading and mounting on `/login` and `/register` until user focus, input/autofill, or click, eliminating cold-load `/api/v1/cap/challenge` Worker and D1 writes from crawlers.
- Scope `<SessionProvider>` and Traks analytics script (`t.js`) to `(forum)` routes so `/login` and `/register` no longer trigger anonymous `/api/auth/session` requests or analytics hits.

### Added

- Add static `apps/web/public/robots.txt` (`Disallow: /`), exempt `/robots.txt` in `apps/web/src/proxy.ts` to avoid 307 redirects to `/login`, and emit `noindex, nofollow` robots metadata on `/login` and `/register`.

### Fixed

- Replace Server Component `buttonVariants()` calls in `EmailVerificationBanner` and `CredentialsOnlyNotice` with `<Button asChild>` to fix production SSR errors.

## [1.15.8] - 2026-12-27

### Fixed

- Register `@nocoo/basalt` theme tokens (`text`, `spacing`, `radius`, `shadow`, `leading`, `font`) in `tailwind-merge` across `apps/web` and `apps/admin` so `cn()` no longer strips `text-basalt-xs` (and other Basalt font-size classes) when merged alongside Basalt text-color utilities.

## [1.15.7] - 2026-12-27

### Changed

- Compile `ellie-web` and `ellie-admin` Docker images as Bun 1.5 AOT binaries (`--compile --aot --trim`) running on `distroless/cc-debian12:nonroot` (with minimal externalized `sharp` runtime + `MALLOC_ARENA_MAX=2` + lazy `sharp.cache(false); sharp.concurrency(1)`) and `distroless/base-debian12:nonroot` respectively.
- Add `scripts/container-main.ts` (`--healthcheck`, `--verify-statistics`, `--version`) and update `.github/workflows/pipeline.yml` remote verification probes to invoke `/app/ellie` directly.
- Set `images: { unoptimized: true, maximumDiskCacheSize: 0 }` in `apps/web/next.config.ts` and `apps/admin/next.config.ts` to close `/_next/image` and prevent read-only nonroot cache `mkdir` rejections.
- Upgrade Next.js to 16.5.3, `@nocoo/basalt` to 3.10.0, `cf` to 1.2.0, `nocoo/base-ci` to `v2026.29`, and normalize Basalt UI primitives across forum and admin apps.

## [1.15.6] - 2026-12-20

### Changed

- Upgrade @nocoo/basalt to 3.7.0 in apps/admin and apps/web

### Fixed

- Move _test_marker out of init migration

## [1.15.5] - 2026-12-19

### Changed

- Migrate repository linting, formatting, and unit tests from Biome, Vitest, Husky, and lint-staged to Bun 1.5.0 native tooling (`bun lint`, `bun fmt`, `bun test`, `bun check`) and native `.githooks`, updating `nocoo/base-ci` pin to `v2026.28` and bumping `@types/bun` and `bun-types` to `1.5.0`.
- Bump Docker base image to `oven/bun:1.5.0` and update Dockerfile unit test assertions.

### Added

- Add unit tests for forum announcement API client and profile options ViewModel.

## [1.15.4] - 2026-12-19

### Security

- Bump `base-ci` pin to `v2026.27` and Node.js to `26.15.1` (CVE-2026-143945).

## [1.15.3] - 2026-12-18

### Changed

- Simplify `apps/admin` login card to the minimal Basalt `LoginBadge` spec: remove extra hint text and set `status="Google OAuth"`.
- Update Admin login page unit tests to assert the minimal badge state.

## [1.15.2] - 2026-12-18

### Changed

- Adopt `@nocoo/basalt` `LoginBadge`, `LoginProviderButton`, and `LoginScreen` components in `apps/admin` login page and upgrade `@nocoo/basalt` to `^3.6.5`.
- Add unit tests for the Admin login page (`apps/admin/tests/unit/components/login-page.test.tsx`).

## [1.15.1] - 2026-12-16

### Security

- Replace the single-pass regex sanitizer in `apps/web/src/lib/safe-html.ts` with a `sanitize-html`-backed `sanitizeInlineHtml` in `@ellie/shared/content`, blocking nested-tag and control/entity URL XSS bypasses.
- Restrict forum post HTML rendering in `packages/shared/src/content.ts` to per-tag attributes and an explicit `allowedClasses` allowlist (`quote`, `quote-header`, `dz-edit-notice`, `dz-hidden-content`, `smiley`), stripping arbitrary `class`, `id`, and `aria-*` attributes.
- Add `Content-Security-Policy` (including Cap.js WebAssembly/Worker and `@cap.js` CDN `connect-src` allowances on Web and Google OAuth `form-action` on Admin), `Strict-Transport-Security`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, and full baseline security headers to both `apps/web` and `apps/admin`, removing deprecated `X-XSS-Protection`.
- Harden Worker auth, email verification, and uploads with atomic D1 refresh-token rotation (`0066_refresh_tokens.sql`), atomic D1 verification-code lockout (`0067_email_verification_codes.sql`), and R2/D1 upload quota, ownership tracking, and orphan cleanup (`0068_upload_objects.sql`).

### Fixed

- Remove all 8 redundant `sr-only` native `<select>` elements inside Radix `<Select>` controls to eliminate double keyboard focus stops and conflicting `aria-label` values.
- Fix ARIA and WCAG 2.5.3 violations across forum and admin controls (paragraph style and jump-to-page labels, collapsible/check-in state double-flips, illegal `aria-checked`/`aria-pressed`/`aria-selected` usages, and isolated `tablist` roles).
- Restore high-contrast keyboard focus indicators across editor toolbar dropdowns, jump-to-page inputs, rating summary toggle, combobox items, and interactive triggers using `@nocoo/basalt` components and `.basalt-focus`.
- Guard Enter-key and shortcut handlers across Web and Admin with a shared `isImeComposing` helper (`isComposing || keyCode === 229`) to prevent premature submission during Chinese/CJK IME composition.
- Add per-route `<title>` metadata across all Admin pages and `/login`, eliminate duplicate `<h1>` elements in `AppShell` by keeping the current leaf in breadcrumbs and omitting `AppHeader.title`, and add an `sr-only` `<h1>` to the forum homepage.
- Enlarge dense inline pagination links, moderator/subforum chips, filter clear buttons, and inline action buttons to meet the 24×24px minimum target size and remove fixed 18px height clipping.
- Update Biome VCS ignore handling and Worker SQLite query-plan tests to accept `USING COVERING INDEX` on newer SQLite versions.

## [1.15.0] - 2026-12-10

### Changed

- Migrate Worker tooling, local dev, D1 migrations, and CI/CD deployment from `wrangler` to Cloudflare `cf@1.0.0` with `cloudflare.config.ts` and Build Output v1.
- Serve low-QPS Admin entity reads and analytics reports directly from D1 instead of Worker KV cache while keeping public forum, private user, auth, rate-limit, and monitor KV caches intact.
- Replace custom Web theme and toast implementations with `@nocoo/basalt` `ThemeProvider` and `Toaster` primitives while preserving Safari safe-area theme synchronization.
- Split destructive Admin user lifecycle handlers (`ban`, `unban`, `nuke`, `purge`) into `apps/worker/src/handlers/admin/user-destructive.ts`.
- Document security and runtime invariants in code and split critical batch-delete and moderation order regressions into dedicated test cases.

### Removed

- Remove the Admin memory-cache monitoring page (`/admin/statistics/memory`), its proxy route and ViewModel, the Web `GET /api/internal/memory-cache` overview endpoint, and `memory-runtime` history/preview diagnostics while retaining bounded in-process caching, batched statistics flushes, and timing-safe `POST /api/internal/memory-cache` invalidation.

## [1.14.40] - 2026-12-10

### Added

- Add end-to-end Chromium smoke journeys covering forum and admin critical flows.

### Changed

- Consolidate Worker routing into a static declarative table, sink admin audit hooks into shared CRUD handlers, deduplicate auth, batch, moderation, and cache helpers, and fold Worker deployment into the unified CI/CD pipeline.
- Consolidate forum `/api/v1` proxy routes and deduplicate shared helpers across `@ellie/shared`, `@ellie/types`, `apps/web`, and `apps/admin`, unifying admin CRUD hooks, dialogs, settings, `@nocoo/basalt` pagination, and moderation action hooks.
- Deduplicate and table-drive unit test suites across Worker, Web, Admin, and shared packages while preserving full V8 coverage thresholds and strict L2 route coverage.
- Upgrade workspace dependencies: `next` 16.5.1, `@tiptap/*` 3.35.2, and `lint-staged` 17.7.0.

### Fixed

- Set `created_at` when creating censor words in the Worker admin handler.
- Isolate CSRF request context in Playwright `loginAs` helper.

### Removed

- Remove legacy Discuz migration tooling (`packages/migrate`), unused `packages/test-mocks`, Rust TUI workspace (`packages/cli-rs`), generated `.d.ts` and init-sql artifacts, dead code, unused dependencies, and archived docs.

## [1.14.39] - 2026-12-08

### Changed

- Restore the classic 4-column desktop thread list layout across forum pages, search results, and digest lists while moving 16px avatars into left-aligned two-row author and last-post columns with username-aligned relative timestamps and exact hover tooltips.
- Add a subtle 11px `ThreadListHeader` sharing fixed column widths with `ThreadItem` and `DigestCard`, adopt two-row right-aligned icon stats with hot-thread highlighting, and add a subtle surface tint to sticky rows.

## [1.14.38] - 2026-12-08

### Changed

- Redesign thread detail top and bottom action toolbars: consolidate thread moderation actions into a single grouped `管理` dropdown with active-status badges in the thread header, collapse the top bar into a single `[reply | compact h-8 pagination]` row, and finish the bottom with a matte card bookend (`[reply + back to forum | compact h-8 pagination]`).
- Upgrade `PagePagination` and `JumpToPage` to uniform `h-8` controls with solid active-page styling, compact page windows, and a Popover jump-to-page trigger across thread detail and forum list pages.
- Refine desktop `PostSidebar` width (`188px`), spacing, typography hierarchy, compact stat cells with exact hover tooltips, and full-width secondary message button.
- Upgrade workspace dependencies: `next` 16.5.0, `wrangler` 4.171.0, `@biomejs/biome` 2.6.10, and `capjs-core` 0.1.23.

### Removed

- Remove the right-side footer navigation links from `SiteFooter` and drop unused `FOOTER_QUICK_LINKS` and `homeLabel` global footer ViewModel fields.

### Security

- Update Rust `serde_json` to `1.0.157` (`RUSTSEC-2026-0649`, `RUSTSEC-2026-0650`).

## [1.14.37] - 2026-12-07

### Added

- Add `GET /api/v1/posts/:id/locate` on Worker and web proxy along with `/posts/:id` redirect support so legacy Discuz `viewthread.php`, `forumdisplay.php`, `redirect.php`, `thread-*.html`, `forum-*.html`, and `#pid` anchors resolve to the exact target thread page and post.

### Changed

- Rewrite legacy Discuz internal links during post content rendering via a shared URL parser in `@ellie/shared`.
- Unify author and last-reply metadata across homepage showcases, forum directory cards (wide, 2-column grid, and mobile), thread lists, search results, and digest cards to a consistent `[16px avatar → username → relative time]` layout with Asia/Shanghai calendar relative formatting and exact datetime hover tooltips.
- Align homepage forum cards with a fixed 2-row rhythm, heritage forum icons, stretched whole-card hit targets, plain-text descriptions, independent right-aligned thread/post counts, and 11px moderator/sub-forum chips; remove redundant list table headers and gray odd-grid tail placeholders.

### Security

- Override `minimatch` to `^11.0.10` for `GHSA-3924-r96c-gp9w`.

## [1.14.36] - 2026-12-04

### Added

- Persist counter offsets for statistics calibration and seed archived counts.

### Changed

- Upgrade `@nocoo/basalt` to `3.6.3` across forum and admin apps, aligning theme colors, admin dialog close controls, and surface ladder.
- Slim Worker D1 indexes and convert `threads_fts` to an external-content FTS5 table.
- Refactor Worker routing into a declarative route table, migrate web v1 proxies to `proxyRoute`, consolidate admin Worker proxies into a whitelist catch-all, and simplify web cache invalidation and the KV monitor surface.
- Migrate CI/CD to unified `pipeline.yml` (`base-ci` `v2026.26`) with zero-secret Tailscale SSH deployment, unified Worker migration/deploy gating, parallel L1/L4 E2E sharding, Docker BuildKit caching, Rust S2 lint gating, and 90/85 L1 coverage thresholds.
- Upgrade workspace dependencies: `@biomejs/biome` 2.6.9, `@cap.js/widget` 0.1.65, `@cloudflare/workers-types` 5.20261201.1, `@playwright/test` 1.65.2, `@tiptap/*` 3.35.1, `@types/node` 26.6.11, `@types/react` 19.3.3, `capjs-core` 0.1.22, `fast-uri` 4.2.4, `inquirer` 14.3.1, `lint-staged` 17.6.3, `recharts` 3.11.3, `sharp` 0.35.6, `tailwind-merge` 3.7.3, `vitest` & `@vitest/coverage-v8` 5.1.2, and `wrangler` 4.170.0.

### Fixed

- Restore forum homepage group dividers and collapsible layout (`CollapsibleContent unstyled`, wide and 2-column grid `ForumPanel` dividers, and `HomeShowcase` dividers) and migrate remaining legacy CSS tokens across `apps/web` and `packages/shared/src/content.css`.
- Enforce zero warnings in workspace lint.

### Removed

- Remove dead packages, `/dev/pins`, retired metrics tables, and archived stale docs.

### Security

- Update Rust `cookie` (`RUSTSEC-2026-0594`) and `url` (`RUSTSEC-2026-0592`) crates.

## [1.14.35] - 2026-11-21

### Fixed

- Remove `pt-1` override on admin `SidebarNav` to prevent collapsed toggle overlap (#998).

### Changed

- Upgrade workspace dependencies: `@biomejs/biome` 2.6.8, `@tiptap/*` 3.35.0, `vitest` & `@vitest/coverage-v8` 5.1.1, `@types/bun` & `bun-types` 1.4.5, `@cloudflare/workers-types` 5.20261120.1, `wrangler` 4.166.0, `tailwind-merge` 3.7.1, `capjs-core` 0.1.18, and `lint-staged` 17.6.1.
- Bump `base-ci` workflow revision to `v2026.16`.

## [1.14.34] - 2026-11-18

### Changed

- Upgrade the forum and admin applications to `@nocoo/basalt` 3.5.1, using Basalt icons, primitives, chart chrome, stat cards, and semantic design tokens.

### Removed

- Remove the duplicated web and shared UI component shims, direct Radix/Lucide packages, the `tw-animate-css` stylesheet, and the retired `packages/ui` workspace.

### Security

- Add a time-bounded OSV waiver for the unresolved `picomatch` 4.0.7 tooling advisory.

## [1.14.33] - 2026-11-09

### Added

- Load the Traks analytics collector on the public forum frontend.
- Include fresh post comments in the Worker thread-detail context, with bounded row and payload limits, so thread pages can render comments without a deferred client fetch.

### Changed

- Improve mobile forum layouts with safe-area-aware browser chrome, dialogs and toolbars; horizontal forum-section and action scrolling; unified forum cards; and a five-item homepage showcase with explicit clipping coverage.
- Enable Tailscale workload identity federation for the Docker release workflow and update the shared CI workflow revisions.
- Upgrade Next.js to 16.4.5, Biome to 2.6.6, Wrangler to 4.158.0, Vitest to 5.1.0, Playwright to 1.65.0, Tiptap to 3.33.0, Tailwind CSS to 4.3.5, Cap packages to widget 0.1.61/core 0.1.10, Lucide React to 1.70.0, Entities to 9.0.0, Commander to 15.1.0, and Inquirer to 14.2.5.

### Fixed

- Preserve forum page backgrounds during the first paint while keeping selected theme metadata synchronized.
- Isolate the KV monitor snapshot lifecycle in L2 coverage and add retryable thread-comment load errors for failed or oversized context reads.

### Security

- Limit the Rust TUI to Ratatui's Crossterm backend, removing the termwiz/backend chain that carried vulnerable `block-buffer` 0.10.4.
- Override `minimatch` to `^11.0.2` for GHSA-g3hv-75wg-m249 and pin `nanoid` at 3.3.20.

### Removed

- Remove the unused `ora` dependency from the legacy TypeScript CLI.

## [1.14.31] - 2026-10-28

### Added

- Load the Traks analytics collector on the public forum frontend (`apps/web`).

### Security

- Reconfigure `ellie-tui` ratatui features (crossterm-only, no `underline-color`) so `Cargo.lock` no longer pulls the termwiz/sha2 chain that pinned vulnerable `block-buffer` 0.10.4 (GHSA-qwgh-2vcv-g2f7).

## [1.14.29] - 2026-10-27

### Changed

- Bump @biomejs/biome to 2.6.3, @cloudflare/workers-types to 5.20261026.1, capjs-core to 0.1.6, lucide-react to 1.61.0, wrangler to 4.153.0, @types/bun to 1.4.4, and Next.js to 16.4.3.

## [1.14.28] - 2026-10-26

### Changed

- Share a two-line homepage item template between featured topics and recent discussions, with equal-height scrollable cards and up to seven entries.
- Hydrate author and last-poster names and avatars in a batch through the existing user mini-profile cache, retaining fresh permission and anonymous-identity checks.
- Align forum statistics with board titles and place avatars beside usernames in both wide and two-column layouts. Use consistent Lucide icons for topics, posts, replies and views.
- Require existing Caddy HTTPS domains for manual development previews.
- Upgrade Basalt to 3.2.1, Rust certificate dependencies, and the shared CI workflow revision.

### Security

- Upgrade Bun to 1.4.4 for CVE-2026-111497 and the CI Node runtime to 22.23.4.

## [1.14.27] - 2026-10-21

### Changed

- Bump lucide-react to 1.60.0, wrangler to 4.151.3, Cloudflare Workers types to 5.20261019.1, inquirer to 14.2.4, Basalt to 3.2.0, fast-uri to 4.2.3, happy-dom to 21.0.4, and pin the vite override to 8.1.6 (security).

## [1.14.26] - 2026-10-16

### Changed

- Upgrade Vitest and `@vitest/coverage-v8` to 5.0.5, Next.js to 16.4.2, Cloudflare Workers types to 5.20261016.1, happy-dom to 21.0.3, pin web and admin `@types/node` to 26.6.5, and upgrade admin Basalt to 3.1.0.

## [1.14.25] - 2026-10-16

### Added

- Host Cap.js challenges inside the existing Worker with `capjs-core`. The forum widget talks to same-origin `/api/v1/cap/`; register, email request-code and report consume one-time D1 tokens.

### Changed

- Size the Cap widget to the same full-width `h-11` row as login and register inputs, drop its border, and hide the Cap credit link.

### Fixed

- Consume Cap nonces and redeemed tokens atomically in D1 instead of KV, expire unused rows on the daily cron, and keep production challenge difficulty at 20/4.

## [1.14.22] - 2026-10-13

### Fixed

- Load admin dashboard totals and community activity automatically on entry, removing the manual statistics toggle.
- Verify the administrator session before loading dashboard reports so unauthorized visits do not trigger statistics queries.
- Preserve existing statistics sources, cache lifetimes, missing-value handling and partial-failure display.

## [1.14.21] - 2026-10-09

### Changed

- Upgrade dependencies across web, admin, worker and shared packages: Lucide React to 1.53.0, Radix UI packages (dialog, popover, slot, tooltip, select, avatar, checkbox, tabs, collapsible, dropdown-menu, separator, label), Node types to 26.6.4, Workers types to 5.20261008.1, and align web Sharp to 0.35.5.
- Upgrade Rust CLI dependencies: bump ureq, serde, serde_json, regex, clap, base64, and anyhow.
- Patch Sharp and source-map-js security vulnerabilities.
- Remove unused Rust cargo-audit advisory ignore.

### Removed

- Decommission obsolete remote test database `tongjinet-db-test` and remove legacy test environment configuration from Worker wrangler settings and documentation.

## [1.14.20] - 2026-10-03

### Fixed

- Use explicit avatar paths throughout forum, admin, posts, comments, messages and session payloads; empty paths render the bundled default without probing R2.
- Preserve immediate upload refresh and anonymous identity masking; prevent purge from deleting shared avatar objects.
- Keep the local default image public when forum login is required.

### Changed

- Normalize historical avatar ownership from a complete offline R2 inventory before the coordinated database cutover.
- Derive posting eligibility and admin avatar filters from `avatar_path` alone; six smaller-only legacy cases remain avatar-less by owner decision.
- Version avatar-bearing caches and signed snapshots without clearing sessions, and add a deployment write fence for schema cutovers.

### Removed

- Remove legacy avatar fields, UID-derived URL guessing, the avatar image proxy and its dedicated Worker endpoint, free-text avatar-key editing, and obsolete importer backfill logic.
- Migration 0057 drops `users.avatar` and `users.has_avatar`; this explicitly requested patch release requires coordinated API, database and frontend deployment.

## [1.14.19] - 2026-10-03

### Fixed

- Apply saved or system appearance synchronously before the forum's first paint, preserving the full-width preference without an external initialization request.
- Remove nested vertical scrolling from admin data tables, login analytics, operation-log details and KV/IP JSON previews while preserving horizontal access to wide content.
- Include DOM types when checking shared browser test mocks.

### Changed

- Upgrade the admin application to the verified public Basalt 2.2.0 release while retaining its existing workspace layout.
- Add refresh-first-frame and desktop, short-viewport and mobile scrolling regression coverage.
- Synchronize forum, admin, Worker, shared packages and Rust CLI release versions.

## [1.14.18] - 2026-10-01

### Changed

- Upgrade entities to 8.1.0, Next.js to 16.3.8, Tiptap to 3.31.4, Cap widget to 0.1.58, and Lucide React to 1.49.0.
- Align Vitest and coverage-v8 at 5.0.3, Biome at 2.5.15, lint-staged at 17.6.0, Node types at 26.6.3, and Workers types at 5.20261001.1.
- Synchronize forum, admin, Worker, shared packages and Rust CLI release versions.

### Fixed

- Pin the transitive undici dependency to the patched 7.29.1 release.

### Removed

- Remove unused direct Hono and DOMPurify dependencies and their obsolete overrides.

## [1.14.17] - 2026-09-26

### Fixed

- Add dark palettes to all 16 classic forum, thread, sticky, special-topic and digest SVG icons while preserving their geometry and light appearance.
- Follow the selected site color scheme, including manual overrides of the system theme, without waiting for client hydration.

## [1.14.16] - 2026-09-26

### Fixed

- Restore classic sticky, forum, folder, poll, reward, debate and activity artwork as sharp SVG icons.
- Mark forums with a topic created within the past 24 hours using the existing cached topic timestamp.
- Distinguish ordinary, recently active, locked and hot threads; show a flame when replies exceed three configured pages, ahead of recent activity.
- Replace digest badges and awards with three consistent speech-bubble icons across the homepage, digest page, thread lists and details.

## [1.14.15] - 2026-09-26

### Fixed

- Simplify the emoji picker to Forum and Emoji tabs with equal panel heights and one compact, shared recent-history strip persisted in browser storage.
- Remove Emoji Mart's duplicate recent section and nested card styling; bundle Chinese labels locally and follow the site's selected theme.
- Apply the user-curated order to all 107 default forum smileys. Retain historical pack rendering while removing other packs from new-post selection and recent-history shortcuts.
- Render historical grapeman images inline and rewrite recognized legacy image hosts to the existing R2 assets.

## [1.14.14] - 2026-09-26

### Fixed

- Restrict homepage latest-topic selection and subsequent topic gates to visible forum cards. Preserve deeper forum links, digest topics and recent discussions; omit replaced display candidates from full rebuilds.
- Scope latest-topic SQL before thread and author lookups, including single-forum metadata reads.
- Replace repeated homepage hierarchy scans with a one-row D1 revision check and a revision-keyed KV/memory snapshot. Database triggers rotate the revision atomically with permission and structural changes; stale KV or failed invalidation cannot reuse an old permission snapshot.

### Deployment

Apply migration `0056_forum_authority_revision.sql` through `bun run worker:deploy` before the matching Worker code. Snapshot fills are automatic; no full recount or manual KV initialization is required. Monitoring remains unchanged.

## [1.14.13] - 2026-09-25

### Fixed

- Skip access-policy reads for authentication endpoints, verified sessions and routes that already require login. Keep existing redirects, access rules and monitoring unchanged.
- Share the five-minute public-settings memory snapshot across Web pages and the settings API, including concurrent requests and prefix filters. Failed loads remain retryable.
- Check login lockout before reading the attempt counter or D1 user row. Preserve existing limits, successful login, password upgrades and audit writes.

## [1.14.12] - 2026-09-25

### Fixed

- Scope the homepage-to-forum browser journey to the forum section now that discussion rows also link to forums, and verify five populated discussions in the maintained homepage scenario.

### Deployment

Complete the recent-discussions rollout from v1.14.11 after its browser CI caught the ambiguous navigation selector. The published v1.14.11 tag remains unchanged. The recent snapshot is already initialized; no second backfill or daily recount is needed.

## [1.14.11] - 2026-09-25

### Fixed

- Rename the homepage activity list to "Recent discussions" and add compact discussion icons aligned with the adjacent digest recommendations.
- Fill quiet periods with historical discussions, showing up to five currently authorized topics. The nightly indexed query retains up to 20 older candidates in the existing KV snapshot; restarts restore them without foreground backfill queries.
- Keep historical backfill out of the daily affected-forum recount set. Recent activity, mutation journals and current content authorization retain their existing behavior.

### Deployment

Initialize the recent-activity snapshot once with the matching refresh implementation, deploy the migration-first Worker, then roll out Web/Admin. Initialization uses one D1 selection and one KV write, without rebuilding daily statistics. No schema, binding or secret change is required.

## [1.14.10] - 2026-09-25

### Changed

- Show up to five topics active in the last 24 hours beside homepage digest recommendations. Posting and replies update a bounded KV/memory snapshot; one indexed nightly query repairs it. Existing current-authority queries filter hidden, moved, deleted and restricted topics, without exposing author identities.
- Recount only forums present in recent activity or the persistent mutation journal. Preserve unaffected forum/category totals and Shanghai day rollover; quiet days skip historical topic COUNT queries. A full count is limited to initial missing-base bootstrap.
- Resolve known custom and legacy avatars directly to the CDN, keep upload overrides and missing-image handling, and disable remaining forum Link prefetch.
- Share hourly private-message unread estimates across Web routes in bounded per-account memory. Successful mailbox activity invalidates estimates; actual mailbox reads and writes retain Worker authorization.

### Deployment

Deploy the migration-first Worker and initialize recent activity using the existing statistics refresh implementation before Web/Admin rollout. Preserve the existing daily base; no new schema, binding or secret is required. Observe recurring traffic separately from initialization and daily correction costs.

## [1.14.9] - 2026-09-25

### Changed

- Replace request-time statistics recounts with a persistent daily KV snapshot rebuilt at 03:00 Asia/Shanghai. Web serves statistics from bounded process memory, hydrates after restart, and applies approximate successful-write deltas without recounting.
- Reuse bounded forum configuration, recommendation IDs, and the first three pages of membership/order through KV and server-held signed snapshots. Current authorization, hidden/deleted/moved content and anonymous identity checks remain authoritative.
- Preserve `includeCount=true` with daily estimates for existing readers during Worker-first deployment. New Web readers request no Worker statistics/count reads.
- Invalidate configuration and recommendation snapshots after administrative writes and expose their ownership in KV monitoring. Remove obsolete exact-count memory families and rollover work.

### Deployment

Bootstrap the first daily snapshot through the same aggregation implementation before the migration-first Worker deployment, then deploy the matching Web/Admin revision. No schema migration or secret rotation is introduced.

## [1.14.8] - 2026-09-24

### Fixed

- Share the local forum/type pagination count across authorized reading buckets. Add the freshly authorized global-announcement contribution on each read, reducing duplicate cold recounts without sharing privileged totals.
- Retain the six-hour absolute count lifetime, active invalidation, bounded retry and exact rebuilding after restart. Display and thread snapshot limits are unchanged.

### Deployment

- Deploy and verify the Worker `announcementCount` field before pushing main to trigger Web deployment. The optional `count` still represents the full authorized total; no migration, secret or management-contract change is required.
- Preserve the original ten observation windows and include the additional cold start in the version comparison.

## [1.14.7] - 2026-09-24

### Fixed

- Retain approximate pagination totals in bounded Next.js memory for up to six hours, capped at Shanghai midnight, with active invalidation for count-changing writes and exact rebuilding after restart. Display and thread snapshots retain their thirty-minute expiry.
- Preserve valid totals during the single list-display refill after an expiry race. Recheck counts after both reads and fail after one retry if the count is cleared again, avoiding repeated recounts or unbounded retries.

### Deployment

- No migration, secret or management-contract change is required. A lost mutation notification may leave only the displayed total stale for up to six hours; current access, membership and next-page availability remain fresh.
- Continue the ten thirty-minute D1/KV observations with recorded version cutovers; distinguish cold starts and mixed-version windows from steady-version results.

## [1.14.6] - 2026-09-24

### Fixed

- Stop recounting all eligible topics whenever a forum-list display refreshes. Read totals only when requested or when the effective permission bucket or category changes; the Web count snapshot retains its absolute thirty-minute lifetime.

### Deployment

- Publish only after v1.14.5 Web/Admin are live, so the new count-omission behavior has a matching reader. No migration or secret change is required.
- Begin the ten thirty-minute D1/KV comparison windows after this final cutover. Keep the preceding transition outside the steady-version measurements.

## [1.14.5] - 2026-09-24

### Fixed

- Prepare Web to reuse scoped topic totals for up to thirty minutes independently of display refreshes, while retaining fresh page membership and next-page availability.
- Project anonymous attachment ownership consistently in thread contexts and existing public attachment endpoints.
- Invalidate topic snapshots after successful rating creation/revocation and reuse existing mutation notifications for content, profile and moderation changes.
- Recheck display/count expiry after context reads, including homepage selections replaced during a request. Retry a missing snapshot once; preserve a fifteen-second read deadline without limiting thread response size.

### Changed

- Share one authorized Worker context across thread metadata, layout and page rendering. Warm reads skip post bodies, ratings, attachments and author-profile expansion without accessing KV; current users, permissions and thread fields remain fresh.
- Keep at most 100 thread snapshots in Next.js memory, retaining one selected page per topic. Enforce a 256 KiB entry ceiling, four-MiB family ceiling and the existing aggregate memory budget; oversized pages still render.
- Actively expire snapshots after at most thirty minutes, cap their lifetime at Shanghai midnight, fence concurrent invalidation, and rebuild from D1 after restart. Expose the family in Admin memory management.

### Deployment

- Deploy the Worker context endpoint before Web/Admin. No new schema migration or secret is required.
- Retain the existing Worker recount behavior until this Web version is live. The following patch removes that coupling, avoiding a count-response mismatch with v1.14.4 during rollout.
- Compare ten thirty-minute observation windows with the same windows three days earlier, reporting D1, KV, HTTP health and process-memory evidence separately from expected savings.

## [1.14.4] - 2026-09-24

### Changed

- Cache forum-list display snapshots in bounded Next.js memory and share one Worker context across metadata, layout and page rendering. The context reads D1 directly without KV and refreshes authorization, page membership and next-page availability on every request.
- Mask anonymous authors and last posters for everyone in lists and recommendations; keep viewer-dependent identity handling in thread details.
- Reuse existing write notifications to invalidate affected forum lists, clearing the whole family for global announcements or unknown scope. Snapshots expire after thirty minutes at most and rebuild from D1 after restart.
- Expose the new forum-list family in Admin memory management, capped at 128 entries, 128 KiB per entry and 4 MiB inside the existing process payload limit.

### Fixed

- Preserve trusted forum routing for asset-like path segments and canonical pagination, without sharing user-bearing promises between requests.
- Keep anonymous identities out of public revision hashes, bound intermediate category and moderator reads, and retry inconsistent pagination once before returning a bounded error.

### Deployment

- Deploy the Worker context endpoint before Web/Admin cutover. No new D1 migration or secret is required.
- Synchronize Web, Admin, Worker and Rust package versions to v1.14.4; record the pre-release baseline in `docs/34-forum-list-release-observation.md`.

## [1.14.3] - 2026-09-24

### Changed

- Cache bounded homepage forum structure, latest-topic summaries and digest recommendations in Next.js memory; combine warm server-rendered content reads into one Worker context request with fresh user and visibility checks.
- Reuse existing Web mutation invalidation and Worker KV ownership. Direct Admin writes notify Web through the existing memory-management channel without delaying the business response.
- Add animated forum folding and smooth section navigation, remove the duplicate homepage banner, and move daily check-in to the section navigation.

### Fixed

- Fence homepage fills against concurrent invalidation and Shanghai date rollover, rebuild current author names after restart, and keep private responses out of shared snapshots.
- Include homepage contexts in the existing bounded concurrent-load budget and preserve verified homepage content when optional statistics fail, retrying without caching default values.

### Deployment

- Deploy the Worker context endpoint before Web/Admin cutover. No new D1 migration or secret is introduced relative to v1.14.2.
- Web, Admin, Worker and Rust package versions are synchronized to v1.14.3.

## [1.14.2] - 2026-09-24

### Changed

- Move site statistics, forum summaries and list totals into bounded Next.js process memory; warm numeric reads avoid Worker and KV calls.
- Batch approximate thread views and verified-member activity every five minutes with bounded lossy buffers, monotonic activity writes and explicit uncertain-write accounting.
- Select each forum's latest visible nonanonymous topic and its author by creation time while preserving existing latest-reply labels and current visibility checks.
- Keep requested list pages navigable with authoritative next-page detection and approximate cached totals.
- Include upstream Next.js 16.3.6, Wrangler 4.136.3 and Cloudflare Workers types updates.

### Added

- Admin memory-cache monitoring and management for the concrete Web process, with bounded previews, clear/flush controls and restart instance fencing.
- Dedicated authenticated statistics batch and reading endpoints, with bounded input and concurrent cache loading.

### Removed

- Application today-visits analytics and its Durable Object, online-presence KV writes and migrated statistics KV families.
- Retired online IP/page/time admin fields and UI; business trends and login audit remain.

### Deployment

- Apply D1 migration 0055 and the TodayVisits Durable Object deletion migration before Web/Admin cutover.
- Configure independent statistics-write and memory-management secrets plus Admin's internal Web origin.
- Restart discards pending approximate statistics. Deploy Worker first to avoid simultaneous old/new view collectors.
- Record the pre-release production baseline in `docs/30-memory-cache-release-observation.md`.
- Web, Admin, Worker and Rust package versions are synchronized to v1.14.2.

## [1.14.1] - 2026-09-23

### Changed

- Cache successful UID avatar responses at the Cloudflare edge for 60 seconds while browsers revalidate. Cache hits avoid the Next.js origin, Worker and KV; errors and fallback images use `no-store`.
- Display uploaded GUID avatar URLs immediately across the page, and store new avatar objects with one-year immutable cache metadata.
- Give the favicon and theme script a one-hour edge lifetime, preserving immutable Next.js assets and existing Cloudflare image rules.
- Record the KV investigation and phased edge-cache strategy in `docs/28-edge-cache-optimization.md`; shared page/data caching remains proposed.

### Fixed

- Exclude the exact theme script path from the login proxy so anonymous visitors receive JavaScript instead of a login redirect.

### Deployment

- No new database migration is introduced relative to v1.14.0.
- Web, Admin, Worker and Rust package versions are synchronized to v1.14.1.

## [1.14.0] - 2026-09-23

### Added

- Shared rich-text composition with compact formatting controls, rendered previews, tab-local drafts, and image selection, paste, drop, progress and retry.
- Consistent pending states, retained failed input and actionable feedback across posts, replies, quotes, private messages, comments, ratings, reports and account actions.

### Fixed

- Enter now inserts a paragraph reliably. Ctrl+Enter submits without altering text or cursor content on Windows and macOS; Cmd+Enter also works on macOS. IME confirmation and held keys cannot accidentally submit.
- Unified the ProseMirror runtime to prevent paragraph-splitting errors and removed duplicate responsive post/dialog mounts.
- Preserved image insertion positions, draft restoration and cleanup, quoted text, and current recipient-search results.

### Changed

- Keep the home icon as the only icon in the primary navigation.
- Default footer credits to 2003-2026 hexly.ai and Ellie with the current version, while preserving configured values. Center the skyline artwork and add space above it.
- Return the plain release version from health APIs while retaining the v-prefixed version in the interface.
- Include dependency maintenance, disabled default Worker and preview URLs, and the normalized AGENTS.md project handbook.

### Deployment

- No new database migration is introduced relative to v1.13.1.
- Web, Admin, Worker and Rust package versions are synchronized to v1.14.0.

## [1.13.1] - 2026-09-20

### Changed

- Private-message badges check every ten minutes while visible, sharing the deadline and request across page navigation. Opening the mailbox and explicit message actions keep their normal refresh behavior.
- Username prefix search uses a compatible NOCASE index and caches both matches and empty results for one hour. Current user-status checks remain authoritative.
- Known post and message IDs use primary-key seeks, retaining thread, visibility, ownership and deletion checks. Date-filtered admin lists, filtered digest pages and forum categories use suitable indexes without changing ordering or cursors.
- Generic admin list totals cache by entity and filters for one hour across pages, limits and sorts. Records retain their one-minute cache and admin mutations invalidate both layers.
- Admin user search supports literal username prefixes, exact normalized email and explicit UID. Author names resolve exactly to user IDs; title/body substring searches require an indexed forum, thread, author or date scope. Same-IP administration uses nonempty partial indexes.

### Deployment

- Apply D1 migrations 0053 and 0054 before deploying the Worker. They add five read-path indexes and run bounded `PRAGMA optimize` to refresh planner statistics.
- Web, Admin, Worker and Rust package versions are synchronized to v1.13.1.

## [1.13.0] - 2026-09-19

### Changed

- Cache monitoring captures a snapshot only when an administrator requests it. Opening the admin page reads the saved snapshot without scanning KV; routine cache reads, fills and D1 queries no longer collect monitoring samples or write monitoring rows.
- Forum rendering shares public settings for five minutes, starts unfiltered thread lists alongside type configuration, and streams recommended threads independently. Thread details fetch ancestors, authors, attachments and display settings in parallel.
- Thread generation tokens use bounded KV bulk reads. Entity misses skip redundant per-key reads, and guarded cache fills can finish after the response.
- Full forum summaries keep their existing Worker expiry and mutation invalidation; the Web layer does not extend their lifetime or retain deleted, restricted or anonymized fields between requests.

### Fixed

- Large cold reads wait behind existing KV fills with bounded admission, retaining the original origin limits and timeout/delete barriers.
- Reads that waited for admission cannot refill a batch captured before a completed mutation. Subsequent requests load the current value.

### Deployment

- No new D1 schema migration is introduced. Web, Admin, Worker and Rust versions are synchronized to v1.13.0.

## [1.12.0] - 2026-09-19

### Changed

- Exact forum thread totals and page counts cache for one hour, independently of the existing one-minute thread lists. Existing forum/type generation invalidation still applies.
- Forum structures, display summaries and full-forum visibility/latest-thread checks cache for one hour. In-memory checks reuse the KV binding across request-specific D1 wrappers; direct content and write authorization keep their current checks.
- Maintenance settings cache for five minutes without extending their lifetime on hits. Administrator identity and status checks remain current.
- Today's page views aggregate across Worker instances in a shared, memory-only Durable Object, retaining the existing roughly 30-second collection batches. Reports read current memory instead of persisted snapshots; the PV D1 writer and cleanup job are retired.
- Admin explains that temporary visits reset when the object is recycled, restarted or redeployed. Each daily instance holds up to 20,000 page targets and reports discarded samples when full. Page labels still resolve for the returned report page; UV remains unavailable.
- Includes the dependency updates merged today, Rust public-profile/health response compatibility fixes, and migration 0045 coverage in the Bun test lane.

### Fixed

- Admin cache management recognizes and filters the HOUR tier consistently.
- Deferred post comments load the complete collection, including more than 100 comments, while preserving current access checks and numeric API limits.
- Legacy visit report caches can be inspected or deleted but cannot be rebuilt into persistent KV snapshots.
- Strict L2 route auditing respects fixed-method helpers, including adjacent requests and payloads containing a `method` field.

### Deployment

- No D1 schema migration is introduced. The Worker registers the `TodayVisitsMemory` Durable Object namespace and `TODAY_VISITS` binding; application code never writes Durable Object storage. Historical PV rows remain untouched.
- Web, Admin, Worker and Rust package versions are synchronized to v1.12.0.

## [1.11.7] - 2026-09-19

### Changed

- Removed the Web server's periodic full-forum keepalive request.
- Forum display summaries now cache for 30 minutes and include latest-thread display fields, avoiding per-thread and per-author KV fan-out. Current visibility, deletion and anonymity checks remain authoritative.
- Empty attachment lists cache for 24 hours with existing generation invalidation. Comments and rating displays cache for 30 minutes; comments load when expanded, forward the viewer session, and show the writer's confirmed comment immediately.
- Homepage digest recommendations read five threads without aggregate/filter requests. Digest statistics and filters share one 24-hour aggregate; digest membership changes still invalidate it.
- Visit analytics merge viewers into page/bot totals and cache reports for 30 minutes. PV, page rankings and bot classifications remain; retired page UV and visit-user counters return `null` and are no longer displayed. Login audit counts remain available.
- Presence writes run at most every five minutes per user/isolate, and last activity uses a conditional update every 15 minutes without KV throttle reads or a preliminary D1 query. Cumulative online hours and historical online peaks are retired.
- Cache observation persists core hourly costs, hit/miss, loads and errors while omitting redundant read/write/invalidation detail rows by default. `CACHE_METRICS_DETAIL=true` temporarily restores diagnostic details.
- Removed the author-first-thread badge and its correlated SQL lookup. The legacy thread flag remains `false` for compatibility.

No database schema migration is introduced. These changes trade display freshness and secondary statistics for lower recurring database/KV work; permission and write-limit checks remain current.

## [1.11.6] - 2026-09-19

### Changed

- Cursor thread lists skip the unused total-count snapshot and SQL. Numbered pagination still returns an exact total through the existing 60-second cache.
- Admin Recent loads only the selected tab and takes its badge count from that response, removing four background list requests. Shanghai calendar-day bounds keep cache keys stable within the same day.
- Thread detail loads only its forum ancestor context. Profiles request the visible forum ID/name map without loading latest-thread summaries. Current permission checks remain authoritative, including immediately revoked forum visibility.
- Bounded recent user/thread administration queries use existing date indexes before sorting by ID. Broad historical queries retain the database planner's choice; pagination, ordering and count semantics are unchanged. No schema migration or new cache lifetime is introduced.

### Maintenance

- The release script also synchronizes the Rust core/TUI package versions and their lockfile entries with the root version.
- The mobile registration regression waits for the dialog's scale animation to settle before enforcing its unchanged 44px touch-target requirement.

## [1.11.5] - 2026-09-18

### Fixed

- Legacy post, signature and highlighted title colors follow the dark theme without changing typography or layout. Residual color BBCode is removed during shared content rendering.
- Admin settings create missing migrated rows, preserve their declared types and confirm every write before reporting success. Copyright years, search and feature switches persist correctly; saved forms retain an accurate baseline.
- Statistics calibration creates missing counters and rejects invalid or unconfirmed writes. User batch actions and forum sorting report actual affected rows, and Admin shows incomplete saves as errors.
- Avatar uploads accept JPG/PNG originals up to 5 MB and compress them before forwarding to the Worker. Mutable avatar URLs revalidate after uploads, and profile edits submit only changed fields so unrelated legacy values do not block saving.
- Load the avatar image processor through its CommonJS entry so Bun's production build workers resolve the native Sharp module correctly.
- Forum and Admin content use shared legacy-markup rendering, HTML sanitization, smileys and styles. Titles and excerpts display cleaned text while editing retains the original content.

## [1.11.4] - 2026-09-18

### Changed

- **Admin statistics load on demand.** The dashboard no longer requests statistics on entry, and navigation does not prefetch them. Maintained user/thread/post totals use one indexed settings query and a 30-minute snapshot. Missing counters remain unknown; exact recalculation is an explicit maintenance action.
- Forum, thread and user management views read maintained counts and latest-content fields instead of running correlated recounts for every row. Unused message and attachment count columns are removed from the user list. Current authorization, mutation checks and calibration remain authoritative.
- **Cache and D1 trends use one point per hour.** Migration `0052` adds hourly metric storage without scanning business tables or copying minute history. Existing requests flush completed hours at most once per hour per isolate; counters add and footprint gauges retain hourly peaks. Observations remain best-effort and gaps are left empty.
- The cache monitor loads only the selected tab, with manual updates and no automatic polling. Its default window is 24 hours. Business cache lifetimes remain 60 seconds, 30 minutes and 24 hours.

### Deployment

- Release Admin and Worker together, with migration `0052` applied before the new Worker. The Admin totals response now contains only maintained user/thread/post totals plus source and observation time; the new Admin can also display the previous response during rollout.
- Hourly observations are not complete billing counters. Short-lived isolates can lose unflushed samples; query-cost comparisons must account for this change in sampling and for traffic differences.

### Validation

- Real SQLite regressions cover indexed total lookups, 10,000-row related-data budgets, zero-query warm reads, unchanged mutation safeguards, hourly submission limits, retention boundaries and missing observations. Admin regressions cover explicit statistics loading and the absence of network polling.

## [1.11.3] - 2026-09-17

### Fixed

- **Forum list misses use indexed ordering and share counts across pages.** Ordinary lists remove a redundant sticky CASE and seek cursor positions directly. A bounded production comparison returned identical 20-row results with D1 reads reduced from 282,445 to 41 for that query. Per-forum/type counts have independent 60-second snapshots, so changing page, cursor or limit does not repeat COUNT or renew its lifetime. Counts and pages can be inspected, rebuilt and deleted separately.
- Recommended cards start from the small recommendation table before validating thread membership. Unfiltered sitewide digest pages use the existing digest index; administrative forum distributions search the requested time range before grouping. User history and private-message cursors seek by time and ID. Existing visibility, anonymity, deletion and pagination rules remain in force; no new indexes or migrations are required.
- **D1 observation includes metadata from `.first()` calls.** Each SQL statement still executes once, with native first-row, column and error behavior. Previously omitted COUNT and access-check rows now appear in application metrics, so row totals across the version boundary have different coverage. Raw-result queries retain native behavior without fabricated row counts.

### Maintenance

- Cache lifetimes remain 60 seconds, 30 minutes and 24 hours. The query audit, measured limits and remaining scan costs are documented in `docs/20-worker-kv-reference.md`; no Cloudflare Analytics dependency or monitoring query is added.
- Includes the independently merged Hexly links in forum and admin headers.

### Verified

- All 8,115 unit tests and seven coverage gates pass, together with type checks, Web/Admin builds, formatting and staged secret scans. Integration checks pass: 92 fast tests, 354 local Worker HTTP tests, and strict coverage of all 177 routes.
- Actual captured SQL plans and legacy-result comparisons cover large historical fixtures, deep cursors, count expiry, independent management operations and filtered catalog results. Thirteen native workerd comparisons confirm `.first()` compatibility and one execution per observed query.

## [1.11.2] - 2026-09-17

### Fixed

- **Historical placeholder forums no longer break cached reads.** Admin forum lists and digest statistics/filters accept the imported forum-zero record while retaining strict DTO validation and current visibility checks. Cold, warm and rebuild regressions cover the production failure.
- **Forum summaries avoid scanning historical threads on every refresh.** Today's counts use the existing creation-time index. Migration `0051` adds a partial index for the newest visible thread in each forum, including replacement of deleted or moved candidates, without sorting every thread in that forum.
- Thread entities and statistics share one generation read per unique thread within a call. Large batches remain bounded, later requests observe new generations, and failed generation reads still bypass old snapshots. Cache lifetimes remain 60 seconds, 30 minutes and 24 hours.

### Maintenance

- Includes the merged Admin dependency pin to Basalt 2.1.8. Cache diagnostics and regression evidence are recorded in `docs/20-worker-kv-reference.md`; no monitoring service or platform analytics dependency is added.

### Verified

- All 8,087 unit tests and seven coverage gates pass, along with type checks, formatting and staged secret scans. Integration checks pass: 92 fast tests, 354 local Worker HTTP tests, and strict coverage of all 177 routes.
- Real SQLite regressions cover imported forum-zero snapshots, unchanged current visibility checks, bounded generation reads and races, actual indexed query plans, and 10,000 historical threads. The larger query comparison preserves identical results with 100,000 historical threads.

## [1.11.1] - 2026-09-17

### Fixed

- **Admin cache overview no longer accumulates serial KV latency.** Metadata reads run in batches of four, keeping the 78-family overview within the existing origin deadline under ordinary remote latency. Warm snapshots keep their 30-minute lifetime and avoid repeating the scan.
- Exact-key metadata scans now stop after four pages as well as 32 keys, including empty pages left by expired or deleted entries. Incomplete observations remain unknown; failed reads are not cached as zero counts.
- Service-unavailable responses now include a useful retry message. Regression tests cover remote latency, scan limits, empty-page continuation, failed reads and snapshot reuse without D1 queries.

## [1.11.0] - 2026-09-17

### Added

- **One cache policy across the forum.** Worker reads use validated snapshots with fixed 60-second, 30-minute or 24-hour lifetimes. Shared entities, batch loading of missing rows and concurrent-load limits cover reading, pagination, search, profiles, private messages and administrative displays. Current permissions remain authoritative.
- **Inspect and manage individual cache entries.** The admin console shows lifecycle, remaining lifetime and permitted content, with separate actions for rebuilding one entry, deleting one entry and invalidating a family. Rebuilds preserve the original parameters and audience, confirm the write and record an audit event.
- **Application cache and D1 trends.** Charts separate administrative traffic, preserve missing samples and show bounded KV footprint observations. D1 metadata comes from existing queries; no Cloudflare Analytics API, new platform token or remote monitoring query is required.

### Changed

- Ordinary posting, replies and views allow short snapshots to expire naturally. Metadata and prefetch reads avoid duplicate view events; frontend business requests share the Worker policy without renewing cached deadlines.
- Cache documentation is consolidated in `docs/20-worker-kv-reference.md`, with a route inventory, mutation rules, reproducible query budgets and deployment limits.

### Fixed

- Business invalidation and administrative rebuilds finish writes in order for the same key, preventing an older rebuild from restoring deleted settings. Malformed cached DTOs, pagination and resource associations trigger a fresh load.
- Administrative edits, moderation, cleanup and completed recalculations advance the affected resource versions, so warm details and lists reflect confirmed changes. Failed and unchanged writes preserve existing snapshots; forum creation, removal and merging also refresh cached thread-type existence and configuration.
- Mutations reject failed or incomplete D1 results before publishing cache changes. Private-message read transitions invalidate once under concurrent reads and recheck ownership when the transition loses a race.
- Opening an editor during initial session loading rechecks permission under the resolved account. Temporary loading states preserve the same account's pending request, while account, role and logout changes reject outdated results.
- SQL-dump gzip export observes process completion before draining output. The release includes the already merged Worker tooling and dependency updates.

### Verified

- All 8,048 unit tests pass: Worker 3,779, web 2,475, admin 886 and shared/tooling packages 908. All seven coverage gates pass, together with production builds, type checks, formatting and staged secret scans.
- Integration: 92 fast tests and 354 local Worker HTTP tests pass. Strict route coverage is 177/177 with no exemptions or unmatched calls; seven audit-tool regressions pass.
- Full browser workflows: forum 62 passed with four existing skips; admin 37 passed. They validate current permissions, confirmed mutations through warm caches, editor session loading and narrow-screen controls. Unit and HTTP regressions also cover private-message races and individual cache operations. Business mutation tests use isolated local data.

## [1.10.3] - 2026-09-16

### Changed

- **Campus above, Shanghai below.** The forum header now uses the library, Guoli pillar and dawn-redwood panorama; the footer uses the Shanghai skyline. Both retain the content-relative placement, full-width support, theme variants and optimized CDN assets from 1.10.2.

## [1.10.2] - 2026-09-16

### Changed

- **Forum artwork follows the content on wide screens.** Header and footer drawings share the main content container, remain centered slightly to its right in fixed and full-width layouts, and stay aligned when the width toggle changes. Mobile crops retain the main landmarks without adding header height or intercepting navigation.
- **Wider Shanghai and campus pencil panoramas.** Reference-guided Flare edits extend the approved scenes across native 3072-pixel masters. Proportionate crops, light/dark WebP variants and versioned R2 delivery preserve the landmark shapes and source credits. Existing logos, admin artwork and custom footer image settings remain supported.

## [1.10.1] - 2026-09-16

### Changed

- **Tongji architectural pencil backgrounds.** The forum header features the modern Shanghai skyline; the footer combines the Siping Road library, Guoli pillar and dawn redwoods; the admin corner uses a Guoli pillar study. Reference-guided GPT Image 2.5 Flare originals, research sources and public credits are archived. Transparent gray-blue strokes, gradients and theme-specific colors preserve readable content on phones and desktop screens.
- **Responsive branding from one CDN.** Existing forum wordmarks and the admin elephant retain their identities, with multiple WebP/JPG sizes and PNG masters on versioned R2 paths under `t.no.mt`. Known legacy image settings migrate in the display layer; custom URLs, empty settings, navigation and administrative actions remain supported. Production D1 settings are unchanged.

## [1.10.0] - 2026-09-16

### Changed

- **Forum pages share a modern, responsive design.** Refined navigation, home, forum lists, thread reading, search, digest, profiles, account settings, messages, check-in, email verification, sign-in and registration with Lucide icons, compact information layouts and consistent light/dark surfaces. Existing permissions, attachments, pagination, account fields and moderation actions remain available; statistics use existing API data.
- **Writing and dialogs have clearer, accessible actions.** Updated standalone posting and editing, reply, message, profile and moderation dialogs. Mobile search stays available, form drafts survive unrelated refreshes, and editors scroll with persistent cancel/submit actions on short screens and when the keyboard is open.
- **Adjacent admin cards fill the same height.** Dashboard, analytics, user details and censor testing align their content surfaces without gaps below shorter cards.

### Fixed

- **Confirmed user purges retain their success receipt.** Cleanup, counters, the tombstone and audit entry commit in one guarded D1 batch. Repeated purges return the completed outcome, ambiguous failures are reconciled through read-only status checks, and cache or list-refresh failures cannot turn confirmed deletion into a generic error. R2 cleanup uses bounded batches and reports failures separately.
- **Forum actions preserve confirmed results and prevent duplicate submissions.** Message navigation ignores stale responses, deleted messages cannot be acted on again, and refresh failures no longer discard successful posting, replying or editing receipts. Dialog submission locks and IME handling protect in-progress input; local validation errors are also announced in a visible toast when the form header has scrolled out of view.
- **Shared feature-flag requests survive subscriber unmounts.** Remaining consumers receive the authoritative settings and finish loading, including React StrictMode remounts; failed requests remain retryable.

### Verified

- L1: 7,329 unit tests pass, including 3,120 Worker, 2,461 web and 842 admin tests; L2: 352 integration tests pass. Commit gates include coverage, type checks, formatting and staged secret scans.
- Full browser suites: forum 62 passed / 4 existing skips; admin 37 passed. Regressions cover confirmed purge outcomes, staff protection, real posting, mobile search and short-viewport editor interaction.
- Visual review: 119 forum and 28 admin captures across desktop/mobile, light/dark, pages and dialogs, with no horizontal document overflow or page script errors. Mutation tests and screenshots use isolated local D1/KV/R2, with no production business-data writes.

## [1.9.0] - 2026-09-16

### Changed

- **Admin now uses Basalt 2.1.7 throughout.** Migrated the Google login card, application shell, navigation, page surfaces, controls, dialogs and charts. Preserved the server-side allowlist, proxy authentication and existing management functions.
- **Denser admin dashboards and tables.** Refined every management page with Lucide icons, compact tables, responsive layouts and additional metrics from existing APIs. Analytics distinguish posts from replies, audit records display the actual Google administrator, and KV trends preserve missing samples.
- **Editors and maintenance tools work on narrow screens.** User editing has seven navigable sections and persistent actions; wide tables scroll independently. Status text, check-in dates and JSON values use readable colors in both themes.

### Fixed

- **Large user purges no longer exceed D1's SQL parameter limit.** JSON ID collections replace expanded placeholder lists. Content cleanup, related records, user counters and forum metadata use atomic D1 batches across user, thread, post and moderation operations; cleanup reads use a consistent batch snapshot.
- **Bulk moderation and failed requests remain recoverable.** User status changes and report deletions require confirmation, disable duplicate submissions and preserve failed selections for retry. KV expiry and refresh surface network/API errors; failed expiry keeps its confirmation open. Rule editors retain failed forms and preserve intentionally empty censor replacements.
- **Cache failures report the correct outcome.** Content changes tolerate ordinary cache invalidation failures, while an explicit cache refresh fails visibly instead of recording a false success.

### Verified

- Admin: 829 unit tests and 37 browser scenarios pass; all commit gates pass, including coverage, type checks, builds, integration tests and secret scans.
- Worker: 3,120 unit tests and 42 independently reviewed isolated cleanup checks, including foreign keys, rollback, parameter limits and stale counters.
- Visual review: desktop/mobile and light/dark screenshots; 24 targeted text contrast measurements range from 4.97:1 to 9.00:1. Production D1 was not used for mutation tests.

## [1.8.0] - 2026-07-13

### Changed

- **TypeScript 6.0.3 → 7.0.2** across the JS/TS toolchain (root, apps/web, apps/admin, apps/worker, packages/ui, packages/shared). Added `@typescript/native-preview` to unblock the Next.js build under TS 7. No runtime behavior change — types only.
- **Biome ruleset tightened.** Eight rules that were previously `off` or `warn` are now enforced repository-wide (`noNonNullAssertion` → error, `useOptionalChain`, `useHookAtTopLevel`, `useParseIntRadix`, `noTemplateCurlyInString`, `noDescendingSpecificity`, `noStaticElementInteractions`, `useAriaPropsSupportedByRole`). The two blanket `apps/web/src/components/**` and `**/components/ui/**` overrides for `noStaticElementInteractions` were also dropped, so future components can no longer silently absorb the exception. Local suppressions on the handful of legitimate pointer-only wrappers (admin backdrop / attachments thumbnails, forum editor focus shim, `ui/lightbox` stop-propagation container) now carry explicit rationale comments.
- **Forum a11y semantics.** `thread-type-filter` / `thread-type-picker` gained `role="group"` + `aria-label` so screen readers announce them as pill groups; the pill's `aria-checked` continues to carry the single-select state. `avatar-upload` drop zone became a `<section aria-label="头像上传拖放区">` for landmark navigation. Empty `<span aria-label>` on the email verification badge was removed — the "✓ 已验证" text is already the accessible name.

### Fixed

- **admin: mobile sidebar closes on Escape.** The backdrop-click dismiss previously had no keyboard equivalent. Added a document-level `keydown` listener while `mobileOpen` is true.
- **admin: quote block CSS descending specificity.** `div.quote blockquote` (0,1,2) was overridden by a later `.tiptap-content blockquote` (0,1,1). Wrapped the inner selector in `:where()` so the specificity descends monotonically without changing rendered behavior.
- **scripts: `parseInt` radix.** Seven import scripts called `Number.parseInt(str)` without a radix — an `"08"` argument would have been parsed as octal 0 on legacy engines. All call sites now pass `10` explicitly.
- **web: `parseInt(post.replies)`-style optional-chain simplifications.** Eleven files collapsed `!x || !x.foo` and `!x || x.foo !== N` guards into optional chaining. Semantics unchanged; verified by test suite.
- **L3 runner: `NEXT_PUBLIC_CAP_API_ENDPOINT` fallback from `apps/web/.env.local`.** CI provides this via a repo secret, but locally the value only lived in `.env.local` and never reached the curated env passed to `next dev`. Empty endpoint → login form ran fail-closed → auth E2E hit 60s Cap-wait timeouts. Both `run-l3.ts` and `run-l3-admin.ts` now read `.env.local` as fallback.
- **L3 runner: force `AUTH_URL=http://localhost:<port>`.** Developer `.env.local` files carry the https `dev.hexly.ai` proxy URL. Auth.js reads that and flips to `useSecureCookies=true`, expecting `__Secure-authjs.session-token`; the L3 fixtures inject the unprefixed cookie for HTTP dev. Without the override, all admin API routes returned 401 and 15+ admin specs failed cascade-style.
- **migrate: raise vitest hook/test timeouts to 60s.** Migrate tests spawn `bun` subprocesses via `execSync` (30s internal timeout). Vitest's 5s test / 10s hook defaults were eaten by `bun` cold-start under parallel workspace load, producing flaky timeouts that never actually reached the subprocess-side cap. External timeout is now above the ceiling so the subprocess side is the one that fires.

### Maintenance

- **Auth E2E specs decoupled from Cap.** Two `auth.spec.ts` scenarios ("submit button enables after Cap solves" + "invalid credentials show error banner") and one `social.spec.ts` scenario (real-form login redirect) previously used `skipOnCI` because Cap.js auto-PoW took 30–45s on GitHub runners. Cap is deliberately anti-automation; both driving it and stubbing the `solve` CustomEvent from a test are wrong L3 assertions (one fights Cap, the other silently deletes a product-security surface from the E2E gate). All three are now `test.skip` with block-comment rationale. The button-enable transition and the error-banner render path are unit-covered against `login-form.tsx` (`apps/web/tests/unit/components/auth/login-form.test.ts`).
- **Dependency bumps** (via PRs #310, #315, #316, #317, #322, #323, #326): `typescript` 6.0.3 → 7.0.2 (major), `@cloudflare/workers-types` 5.20260708.1 → 5.20260712.1, `wrangler` 4.107.1 → 4.110.0, `hono` 4.12.28 → 4.12.30, `lucide-react` 1.23.x → 1.24.0, `dompurify` 3.4.11 → 3.4.12. `@typescript/native-preview` added.

### Verified

- L1: 7442 vitest + 119 bun tests pass; typecheck + Biome lint (1248 files, 0 issues) green
- L2: 352 integration pass
- L3 (full BDD): forum 59 pass / 4 skip · admin 17 pass · exit 0
- G2: `osv-scanner` clean, `gitleaks` clean
- D1 isolation verified via `bun run verify:test-db`

## [1.7.1] - 2026-07-10

### Changed

- **Admin: shared column presets for list tables.** `/admin/users`, `/admin/threads` and `/admin/recent`'s four inline tabs each hand-authored their own `ColumnDef<T>[]` arrays. When v1.7.0 grew a 写权限 column + 未验证 badge on /admin/users, /admin/recent's UsersTab was left behind because no single source of truth existed. New builders under `apps/admin/src/components/admin/columns/`:
  - `buildUserColumns({variant, onOpenDetail?, writeGateSettings?, nowSeconds?})`
  - `buildThreadColumns({variant, forumNameById?})`
  - `buildPostColumns({variant?})`
  - `buildAttachmentColumns({variant?, onPreview?})`
    Actions column stays per-page (dialog wiring differs per caller). `variant: "full" | "compact"` picks the column set; a single cell body per column propagates to every consumer. `/admin/recent`'s UsersTab automatically inherits UserAvatar + the destructive 未验证 badge as side-effects of the extraction.

### Fixed

- **`/admin/recent` ThreadsTab crash** when `/api/admin/threads` returned rows without `replies`/`views` counters for the recent time window — `formatNumber(undefined).toLocaleString()` blew up the whole tab. Preset counter cells (`replies` / `views` / `threads` / `posts`) now guard with `?? 0`. New unit test pins the defensive behaviour so the guard can't quietly regress.

### Maintenance

- Dependency bumps (via PR #312): `@biomejs/biome` 2.5.2 → 2.5.3, `@cloudflare/workers-types` 5.20260706.1 → 5.20260708.1, `@tiptap/*` 3.27.2 → 3.27.3, `@types/node` 26.1.0 → 26.1.1, `linkedom` 0.18.12 → 0.18.13, `wrangler` 4.107.0 → 4.107.1, plus a biome 2.5.3 `noUnsafeOptionalChaining` fix.

### Verified

- L1: 817 admin + 3125 worker
- L2: 352 integration
- G1: typecheck + biome lint green

## [1.7.0] - 2026-07-09

### Added

- **Admin: write-permission visibility for user moderation.** The forum enforces a six-layer write gate (account status → email verified → site switches → registration days → avatar) but the admin console previously surfaced none of it, so operators couldn't tell why a spam account was silently failing to post. New surfaces:
  - **User detail dialog · "写权限体检" card** — pure evaluator (`viewmodels/admin/write-permission.ts`) mirrors `postingPermission.ts` + `requireVerifiedEmail` precedence and renders each layer as pass / fail / skip / staff-bypass with a plain-language conclusion. 19 unit tests pin the truth table.
  - **Users list · "写权限" column** — condenses the same evaluator into a badge stack (`邮箱未验证` / `无头像` / `新注册` / `已封禁` / …), or a single green `✓ 可发布` pill when every layer passes.
  - **High-level filters** — `emailVerified` (worker `positive` filter on `email_verified_at`) and `hasAvatar` (new worker `expr` filter type that mirrors the runtime `avatar_path OR has_avatar` predicate). Together they let an operator one-click surface a whole spam batch.
- **User detail dialog condensed into a four-column grid.** 基本资料 / 元信息 / 用户内容 / 写权限体检 now sit side by side on `xl`, collapse to 2×2 on `lg`, single column below. Action buttons (编辑 / 封禁 / 彻底清除) moved from a bottom "danger zone" up to the header row so the most consequential controls sit above the fold. 签到 panel split 3:1 internally (timeline left, streak-override right). Dialog width raised to `min(1440px, 100vw - 2rem)` so four columns have breathing room on wide monitors.

### Changed

- **Worker: admin user payload now exposes `has_avatar`.** `USER_COLUMNS` selects it and `toUser` projects `hasAvatar: boolean` so admin views mirror `postingPermission.ts`'s effective avatar rule (avatar_path OR has_avatar). Legacy Discuz-migrated users whose `avatar_path` is empty but `has_avatar = 1` no longer get mislabelled as "无头像".
- **`crud.ts`: new `expr` filter type.** Lets an `EntityConfig` declare a preauthored WHERE fragment (`trueExpr` / `falseExpr`) for boolean-style filters that span more than one column, without leaking user input into raw SQL. Used by the `hasAvatar` filter above.
- **Local dev environment surface.** Three tracked `.example` files (`apps/worker/.dev.vars.example`, `apps/web/.env.local.example`, `apps/admin/.env.local.example`) with per-variable comments explaining which gate fails when the value is missing. Downgraded root `/.env.example` to a nav file pointing at the three. `CLAUDE.md`'s "Secrets & Environment" section rewritten around the three files with an explicit Key A (`API_KEY`) vs Key B (`ADMIN_API_KEY`) split.

### Verified

- L1: 803 admin + 3125 worker + Rust workspace green
- L2: 352 integration pass
- G1: typecheck + lint (biome) green
- Manual: end-to-end walkthrough on `https://ellie-admin.dev.hexly.ai` — users list new column + high-level filters, user detail dialog four-column grid, apple58 profile correctly shows both `邮箱验证` + `用户头像` failures.

## [1.6.10] - 2026-06-27

### Added

- **Worker: `kv_cache_metrics_minute` retention sweep.** Migration 0035 created the table with a TODO for a "future scheduled job" that never landed — the table grew to ~530k rows over 46 days in prod. Adds `cleanupKvCacheMetricsMinute(env, retentionDays=7)` and wires it into the existing 19:00 UTC daily cron alongside `cleanupLoginHistory` + `cleanupAnalyticsDailyTargets`. Each retention job runs in its own `ctx.waitUntil` with an independent `.catch` so a D1 failure in one never blocks the others.

### Fixed

- **Cutoff unit mismatch guard.** `ts_minute` is stored as `floor(unix_seconds/60)` — the helper computes the cutoff in **minutes**, not seconds, and refuses to run for non-finite or `<=0` retention values. A seconds-based cutoff would have silently nuked the entire table.

### Verified

- L1: 7400 tests pass (10 new unit + 1 new scheduled-handler assertion)
- L2: 352/352 integration tests pass
- Typecheck pass

## [1.6.9] - 2026-06-06

### Changed

- **TypeScript 5.9.3 → 6.0.3**: major upgrade across the JS/TS toolchain (apps/web, apps/admin, apps/worker, packages/ui, packages/shared, root). No runtime behavior change — types only.
- **Excluded `packages/migrate` from the root `tsconfig.json` build references.** Migrate is a one-shot import tool (`bun run src/index.ts`) that doesn't emit a build artifact and is incompatible with TS 6's stricter ambient-type defaults (uses `bun:sqlite` + Node globals without explicit `types`/`lib`). Tests still run via `scripts/run-tests.sh` (bun) and `packages/migrate/vitest.config.ts`, so coverage is unaffected.

### Fixed

- **`packages/types`/`cli`/`db` tsconfig**: TS 6 changed the default `types` field to no longer auto-include all `@types`. Each affected workspace tsconfig now declares its required `lib` + `types` explicitly:
  - `packages/types`: added `dom` lib (for `btoa`/`atob`).
  - `packages/cli`: added `dom` lib + `types: ["node"]` (for `process`/`fetch`/`URLSearchParams`).
  - `packages/db`: added `types: ["bun"]` (for the `require()`-loaded `bun:sqlite`).

### Verified

- G1 typecheck + lint, L1 (vitest 7343 + bun 119), L2 (352 integration), G2 (gitleaks + osv-scanner) — all green locally.
- L3 verified by GitHub CI on a clean runner (5m2s success).

## [1.6.8] - 2026-06-05

### Changed

- **Dependency maintenance**: patch/minor bumps across the JS and Rust toolchains. No behavior or API change.
  - JS: `@cap.js/widget` 0.1.54, `@cloudflare/workers-types` 4.20260605.1, `dompurify` 3.4.8, `lucide-react` 1.17.0, `next` 16.2.7, `react`/`react-dom` 19.2.7, `@types/react` 19.2.16, `@types/react-dom` 19.2.3, `@types/node` 25.9.1, `vitest`+`@vitest/coverage-v8` 4.1.8, `happy-dom` 20.10.1, `lint-staged` 17.0.7, `tailwindcss`+`@tailwindcss/postcss` 4.3.0, `@tiptap/*` 3.25.0.
  - Rust: `cargo update` patch-level bumps across the `cli-rs` workspace (`rustls` 0.23.40, `chrono` 0.4.45, `clap` 4.6.1, `serde_json` 1.0.150, etc.).
- Verified by full G1 (typecheck + lint), L1 (vitest 7343 + bun 119), and Rust `cargo test --workspace` (141) — all green.

## [1.6.7] - 2026-06-02

### Fixed

- **Anonymous post restoration**: Discuz `pre_forum_post.anonymous` was dropped during migration, exposing 8,474 originally-anonymous posts (912 threads). Restored end-to-end:
  - Migrations 0047–0050: add `posts.anonymous`, `threads.anonymous_author`, `threads.anonymous_last_poster`, ship 8,474 backfill UPDATEs, and re-mirror thread denorms.
  - Worker masking via `toPost(viewer)` / `toThread(viewer)` — staff and the post's own author see the real identity; everyone else sees `匿名` with `authorId=0`. Surfaces covered: thread detail, forum index, thread/digest list, search, recommended cards, forum last-poster, user history (`/users/:id/threads|posts|digest`).
  - `/users/:id/{threads,posts,digest}` now also filters anonymous content out of the listing entirely (URL itself implies ownership). Staff / profile owner exempt.
  - Post-rating refuses both `author_id=0` and `anonymous=1` to keep the anonymous social contract; rating button hidden in the UI to match.
  - Admin statistics recalc now reads `posts.anonymous` and writes `threads.anonymous_last_poster`; without this, every admin recalc silently re-leaked the original last-poster.
  - Thread/forum cache validators reject pre-mask payloads via `anonAware` build stamp; thread:list:v2 validator requires `anonymousAuthor` on items.
- **Web rendering**: anonymous-post avatar/sidebar/header/list/digest/quoted-reply all branch three ways:
  - `anonymous=1 && authorId=0` → `匿名` (no profile link)
  - `authorId=0` alone (tombstoned/placeholder) → `未知用户` (also no link, distinct copy)
  - `authorId>0` → real profile + popover (covers staff/self after worker unmask)

### Added

- `packages/migrate` POST_LOAD_DDL infra: fresh imports re-derive `threads.anonymous_*` from `posts.anonymous` after rows land and indexes are built (correlated-subquery would otherwise full-scan posts).
- `packages/migrate` extractor + loader: `posts.anonymous` propagates through `extractPost()` and `TABLE_COLUMNS.posts`, so re-imports preserve the flag.
- 33 worker tests, 8 web tests, 3 migrate tests covering masking, history filter, post-rating refusal, recalc propagation, and the three-way author rendering.

## [1.6.6] - 2026-05-30

### Fixed

- **Stats recalc batches**: Cap IN-list chunks at D1's 100-bound-variable ceiling (was sized for SQLite's 999 default). Lowered `IN_CHUNK`/`BATCH_SIZE` from 500 to 90, fixing `D1_ERROR: too many SQL variables at offset 282` on all four recalc jobs (forums / threads / users / post-forums).

## [1.6.4] - 2026-05-30

### Changed

- **Stats optimization**: Replaced expensive COUNT(*) queries in `/api/v1/stats` with pre-computed counters stored in settings table and KV. Reduces D1 row reads from ~49B/day to near-zero for this endpoint.

### Added

- **Stats counters**: Pre-computed counters for totalThreads, totalPosts, totalMembers, yesterdayPosts, todayPosts
- **Stats increment logic**: Automatic counter increment on thread/post creation and user registration
- **Daily rollover**: Cron-based daily rollover for today/yesterday posts at midnight Beijing time
- **Admin stats calibration page**: `/admin/statistics/calibrate` for viewing stored vs real values and manual adjustment

### Fixed

- **Stats cache TTL**: Increased from 60s to 600s as first-line optimization
- **Rollover TTL issue**: Removed TTL from date marker and today_posts to prevent data loss if cron is down

### Removed

- **newestMember field**: Removed unused "newest member" display from stats

## [1.6.3] - 2026-05-26

### Chores

- Dependency updates: hono 4.12.23, lucide-react 1.16.0, tailwind-merge 3.6.0, @base-ui/react 1.5.0, @cap.js/widget 0.1.53, @cloudflare/workers-types 4.20260525.1, @radix-ui/* patches/minors
- Major upgrades: @types/node 22→25, bun 1.3.11→1.3.14

## [1.6.2] - 2026-05-26

### Added

- **Thread title editing**: authors and moderators can now edit thread titles via inline dialog
- **Admin 增量管理 page**: review recent content (threads/posts) with filters

### Fixed

- **Memory leak: keepalive fetch**: instrumentation ping every 10s now consumes response body to prevent socket buffer accumulation
- **Memory leak: analytics ingest fetch**: proxy page-view POST now consumes response body and adds 5s timeout
- **Admin user detail dialog width**: widened to 80vw to properly utilize screen space
- **Reply submit navigation**: added `router.refresh()` after reply submit
- **Moderated thread visibility**: aligned across all endpoints for author/staff
- **Thread view counter**: wrapped D1 chain in Promise.resolve and bound to ctx.waitUntil
- **Mobile E2E tests**: fixed BoundingBox property access, auth gates, and forum-card assumptions

### Changed

- **Mobile layout polish**: iPhone-targeted improvements (wave 2) including unified emoji/smiley picker

## [1.6.1] - 2026-05-23

### Added

- **IP lookup buttons in admin tables**: login attempts, IP bans, operation logs, and log detail dialog now show inline IP lookup via `IpLookupInline`
- **`general.site.host` setting**: configurable site domain used for absolute forum links in analytics audit tab
- **ISR caching for `forumApi`**: `revalidate` option + `React.cache()` deduplication for `fetchPublicSettings`

### Fixed

- **User detail dialog width**: widened from `max-w-6xl` (1152px) to `max-w-[90vw]` for better data visibility
- **Analytics audit forum links**: now use absolute URLs (from `general.site.host`) instead of relative paths that resolved against the admin host
- **D1 analytics flush sink**: chunked into batches of 100 to avoid SQLite variable/statement limits on high-traffic windows
- **Post editor UX**: focus behavior, popover sizing, close-on-pick for emoji/smiley panels
- **Login double-click prevention**: disabled submit button during pending `signIn()` call
- **`forumApi.get()` signature**: refactored to unambiguous 3-arg signature
- **IP header forwarding**: renamed `X-Real-IP` to `X-Ellie-Client-IP` to bypass Cloudflare header overwrite; strip client-supplied `X-Forwarded-Client-IP` to prevent spoofing

### Changed

- **Admin analytics**: split into 趋势 / 审计 / 登录 tabs with two-way `?tab=` URL state

### Chores

- Dependency bumps: lint-staged 17.0.5, @playwright/test 1.60.0, @types/bun 1.3.14, tiptap 3.23.6, vitest 4.1.7, dompurify 3.4.5, hono 4.12.22
- CI smoke test URLs updated to bbs.tongji.net / admin.tongji.net

## [1.6.0] - 2026-05-22

### Added

- **Site branding configurable via settings**: logo (light/dark), footer background (light/dark), home label, and copyright years are now read from `general.site.*` KV settings with hardcoded defaults as fallback
- **Admin brand settings form**: new fields in the 站点品牌 group (home_label, logo_light, logo_dark, footer_bg_light, footer_bg_dark, copyright_years) so admins can configure branding from the UI
- **Admin statistics job-mode recalc (Phase A–F)**: KV-backed state machine for forums, threads, users, and post-forum-IDs recalculation with polling progress cards and lease-based concurrency

### Fixed

- **`general.site.home_label` wired end-to-end**: all breadcrumb callers (thread-list, thread-detail, new-thread, user-profile, messages, checkin, me, search, digest, verify-email) and the default header nav tab now follow the configured home label
- **Auth page metadata fail-soft**: login/register `generateMetadata()` catches Worker failures and falls back to the default title instead of propagating errors

### Removed

- Dead `buildNewThreadBreadcrumbs` function (superseded by `buildNewThreadBreadcrumbsFromAncestors`)

## [1.5.0] - 2026-05-22

### Added

- **CSRF `ALLOWED_ORIGINS` env var**: comma-separated extra origins can be added without code changes
- **Recommended threads React cache**: `loadRecommendedThreads` wrapped with `cache()` to deduplicate within a single RSC render pass

### Fixed

- **Forum announcement not displaying**: tree cache now carries the `announcement` field so the forum list endpoint returns real content instead of always-empty string
- **Announcement button size mismatch**: "添加公告" button uses default size matching "发表新帖"
- **Recommended threads layout**: switched to 2-column grid (3 per column) with right-aligned metadata and proper text truncation
- **Forum page section order**: sub-forums now appear above recommended threads

## [1.4.0] - 2026-05-21

### Added

- **Admin analytics platform (P1–P5)**: trend-query indexes on D1 (P1); dashboard query-only endpoints + UI cards for KPIs/trends (P2); in-isolate event collector with explicit flush contract on the Worker (P3); today-login-history audit endpoints + admin UI with mask + per-row "查看完整" reveal that writes `analytics.login_history.reveal` to the audit log (P4); page-view ingest pipeline + today-visits admin panel with per-target detail and 10-bucket `path_kind` filter (P5)
- **Admin UI primitives**: `PageHeader` (title + subtitle + optional action slot) and `Section` (label + hairline + action slot) as the two structural building blocks for every admin page; shared `ChartTooltip` primitive replaces the previously invisible default Recharts tooltip on light cards

### Changed

- **Admin L0 background switched to cool-blue palette** + new chart tokens, replacing the warm-grey system across the admin app
- **`Card` primitive simplified**: dropped the soft ring border, surface is now plain L2 white — relies on shadow + spacing instead of a hairline ring
- **Admin pages adopt `PageHeader` + `Section`**: dashboard, content (censor-words/attachments/forums/reports/threads), users + access (users/ip-bans/logs), statistics (recalc/kv), settings (general/features/nav-links/friend-links), and analytics all migrated to the same structural rhythm
- **Forum identity surface refresh**: post sidebar campus/level rows aligned; redundant thread stats removed and group title right-aligned; identity rows merged into a centered card above the data list

### Security

- **Forum BFF stops trusting inbound `X-Real-IP`**: client IP is now derived from the trusted edge headers only, closing a header-spoof window in the Next.js forum proxy
- **Login/register success guards against open redirect**: post-auth navigation only honours same-origin destinations; cross-origin or scheme-mismatched `next=` params are dropped
- **HTML attribute values escaped in `sanitizeInlineHtml`**: attribute context now goes through proper escaping, eliminating an XSS vector when callers pass user-controlled attribute values
- **Legacy Discuz `CETagParser` posts rendered safely**: legacy CE-tagged bodies pass through the same sanitisation pipeline as modern posts instead of being injected raw

### Fixed

- **Worker analytics queue tail flush**: idle isolates now flush their bucket on tail instead of leaving the last batch stuck until the next event arrives
- **`loginHistory` list page-param NaN guard**: `?page=` is coerced and clamped, so a non-numeric value no longer 500s the endpoint
- **Nested `KpiCell` contrast on white cards**: KpiCells switched from `bg-secondary` to `bg-muted` so they remain visible inside the new white `Card` surface
- **`TodayVisitsPanel` actually mounts** on the analytics page (previously the import existed but the component was not rendered)

### Performance

- **D1 trend-query indexes** added for the admin analytics dashboard (P1), avoiding full-table scans on the daily-trend queries

### Chore

- **Dependency cleanup**: removed zero-use deps and pinned patched transitive versions (lockfile-level fixes for known advisories)
- **Migrate tooling**: 2026-05-20 incremental D1 sync generator; read-only audit of `users.email` / `reg_ip` against the 2026-05-20 dump; backfill dry-run generator + SQLite validator for the same columns
- **Web test isolation**: per-file isolation + raised `waitFor` timeout to stabilise flakey pre-commit runs

## [1.3.2] - 2026-05-20

### Security

- **CAPTCHA fail-closed across all forms**: Login, register, and report dialog now treat CAP as REQUIRED. When `NEXT_PUBLIC_CAP_API_ENDPOINT` is missing, submit stays disabled and a banner explains the outage — previously the report dialog silently allowed submissions through a "skipped" state, and login/register hid the widget instead of failing closed
- **Inline CAP endpoint into client bundle**: Dockerfile + release.yml now pass `NEXT_PUBLIC_CAP_API_ENDPOINT` as a build-arg so Next.js inlines it into the browser bundle. Setting it only at container runtime left SSR Node seeing a real value while the browser saw an empty string, producing a React #418 hydration mismatch and a hidden widget on prod login/register
- **Dependency CVE cleanup**: Stale osv-scanner ignore removed (GHSA-q4gf-8mx6-v5v3 Next.js SSRF fixed by next@16.2.6); 8 CVEs now resolved by existing overrides + lockfile pins (brace-expansion, fast-uri, hono, ip-address, next, path-to-regexp, postcss, ws)

### Fixed

- **L3 dev server env**: `scripts/run-l3.ts` no longer hard-overrides `NEXT_PUBLIC_CAP_API_ENDPOINT` to empty when spawning Next.js — it forwards the parent env so CI can supply the value via secrets
- **CI L3 secret**: `NEXT_PUBLIC_CAP_API_ENDPOINT` injected into the browser-e2e job env block

### Changed

- **`loginAs` E2E fixture**: drives the NextAuth credentials callback directly via the API instead of submitting the /login form. The widget is purely a front-end speed bump (authorize() doesn't validate the token), so this keeps the auth path genuine — real CSRF, real password hashing, real JWT — while making CI deterministic. Cuts L3 from 25 min hang to ~5 min
- **Per-test Playwright timeout**: raised to 90 s so the CAPTCHA wait can finish on the slower GitHub free runner; form-only specs (AU-02 / AU-04 / UA-03) skipped on CI

## [1.3.1] - 2026-05-19

### Added

- **Post rating system** (6 phases): `post_ratings` D1 schema + shared types/limits; Worker create/read/revoke APIs with guarded quota batch + PM notification; aggregate in posts list/get; Next.js proxy routes + ActionBar entry + dialog wired into PostCard; summary + revoke UI; migrate ETL dry-run for legacy ratelog (with BBCode/HTML strip)
- **Forum thread types (Discuz 主题分类)**: D1 migrations 0038/0039 restore thread categories; `forum_thread_types` table + 4-switch config; admin CRUD + reorder + audit logging; Worker `GET /forums/:id/thread-types` + typeId filter/validation/denorm on threads; web picker in NewThreadDialog + list filter UI + prefix display
- **Site-wide announcements**: `sticky=2` read-path with cross-forum visibility (post-rating list included), enforced singleton with cache invalidation, red Megaphone icon, dedicated `idx_threads_sticky` index
- **Admin IP-lookup**: Worker endpoint + KV cache; admin BFF passthrough + viewmodel; user-detail inline ip-lookup panel; unified trusted client-IP extractor with operator real-IP forwarding
- **Admin user-detail enrichments**: Check-in panel + history-based recompute via user-scoped checkin endpoints; meta card semantic upgrade; threads list enriched with forum/type/lastPoster/createdAt + author/forum filters; thread-detail with forum breadcrumb + highlight badge + grouped meta chips
- **Email correction**: One-shot pre-verification email correction with same-email rejection
- **Profile fields**: Campus + signature on `PATCH /me` (email rejected); duplicate-email allowance via auto-cleared `email_normalized`
- **Check-in history table**: Per-day `checkin_history` written by public POST; extracted `shanghaiTime` helpers + `CheckinHistoryEntry` type
- **Contact-admin hint**: CAPTCHA-gated hint on login & register
- **User profile lists**: Unified shared row + `forumName` map across tabs; `/users/:id/posts` joins thread fields as `UserPostHistoryItem`; 5-col grid layout
- **L3 E2E coverage**: Bench harness + rules; suite stabilised and grown from 21/41 to 62/62 passing (header/footer, already-logged-in, navigation, not-found, theme/logout, etc.)
- **Migrate tooling**: Local pre_forum_thread loader, thread-categories prod-import generator, read-only typeid coverage stats helper

### Changed

- **WriteGateDialog**: Show 3-step onboarding progress; `/me` lands `REQUIRE_AVATAR` CTA directly on an avatar uploader; profile edit dialog widened with unified identity/campus fields
- **Forum-card UI**: Clickable last-poster username, split date span, mobile last-post date split, grid title flex shrink, prevent stats wrap on 5-6 digit counts, baseline aligned to home-footer text-sm
- **B05 background semantics**: Replace `bg-muted`/`bg-card` misuse with `bg-background`/`bg-secondary` across admin (login, kv stats, censor-words, json-code-block, post-floor, user-edit-dialog, stat-card icon, nav-links-editor) + ui table component
- **Font baseline**: Align post-card/content/comments, post-sidebar, user-detail tabs/info-card, forum-card to 14/12 mix; clear remaining `text-2xs`/`text-[10px]` to 12px floor
- **Online stats**: Thousand-separator formatting; friend links pipe layout → responsive grid; sidebar message dialog opens in place
- **Admin dialogs**: Unified wide-dialog width via shared preset; KV monitor `KeyDetailDialog` width cap + JSON syntax highlight
- **Sticky priority**: `sticky=2` (site announcement) outranks `sticky=3` (category pin)

### Fixed

- **Worker**: Sticky=GLOBAL read pass-through extended to post-rating list; PM permalink uses `/threads/<id>` (plural); refund UPDATE guarded by `changes() > 0`; strict integer parsing in `coerceTypeIdInput`; admin thread-type create UNIQUE-safety + reorder full-set; tighten `forum:tree:v2`/`forum:meta:v2` KV validators; ip-lookup IPv6 doc-block + echo upstream shape; reject future ts in online snapshot guard; exclude thread first-posts from `/users/:id/posts`
- **Web**: Duck-type `ApiError` in write-gate + post-rating components; post-rating reason optional; guard posts tab against legacy `Post[]` payload; admin login uses `VERSION_DISPLAY` instead of hardcoded badge; admin/threads wraps `useSearchParams` page in Suspense; admin filters per-key local state for multi-search; only treat real non-empty→'' transitions as parent-driven clears
- **Migrate**: Strip BBCode/HTML in legacy reason; kill `type_id=0` + `type_name<>''` mismatch; placeholder thread/forum NOT NULL fixes; GBK byte-count fallback; derive `threadtypes.enabled` from `types.size`; reviewer pins
- **KV monitor**: Use Fragment with key on `OverviewTable` rows; surface fetch errors instead of silent empty page
- **Check-in**: Sync `checkin_history` schema baseline + drift test; reject same-email correction so one-shot is not wasted

### Performance

- **`idx_threads_sticky`**: Keeps `/api/v1/threads` off full-table scan as the threads table grows

### Security

- **CI**: Pass `--ignore-scripts` to `bun install` (Shai-Hulud defense)
- **CAPTCHA gating**: Contact-admin hint protected by CAPTCHA on login & register
- **Admin XFF**: Gated behind non-production in client-IP helper

### Chore

- Bump `brace-expansion` + `ws` to patched versions
- Remove autoresearch scratch files
- Ignore `test-results/` in biome config

## [1.3.0] - 2026-05-12

### Added

- **KV Monitor admin panel**: Full admin UI for inspecting Worker KV state — overview, per-family key listing, key detail with sensitivity masking, per-key delete, and manual refresh (`apps/admin` + `apps/worker`)
- **KV metrics pipeline**: D1-backed op-dimension metrics (read/write/bump/delete) with in-request accumulator flush and admin metrics API (`/api/admin/kv/metrics`)
- **Write-gate preflight**: Unified permission check before all write actions (post, reply, report, message, comment) with action-aware cache isolation
- **Registration enhancements**: Email required at registration, profile fields (birthday, QQ, site, education), anti-bot CAPTCHA, email uniqueness pre-check
- **Email verification UX**: Resend cooldown, code expiry countdown, redirect after verify, "修改邮箱" entry
- **Post-comments batch endpoint**: `POST /api/v1/post-comments/batch` for SSR thread detail
- **User profile fields**: Campus and check-in summary exposed via API and shown in user info / post sidebar
- **Newbie stamp**: Visual indicator for author's first thread
- **FloatingToolbar**: Unified floating toolbar component replacing old FloatingActions
- **Thread page links**: Inline page links with `?page=N` support and jump-to-page input
- **Discuz thread icons**: Thread status icons replacing user avatars in thread list
- **Data migration tooling**: D1 import executor with dry-run/resume/verification, upsert loader, source resolver, post-comments pipeline, bounded retry

### Fixed

- **Login page**: Show "已登录" card for authenticated users instead of silent redirect
- **Thread pagination**: Convert from cursor-based to page-based; fix last/page priority resolution
- **Nuke user**: Subquery-based deletes with chunked batches and step-level error labels
- **FTS5 triggers**: Fix delete/update triggers for regular `threads_fts` table
- **Mobile layout**: Author truncation, avatar shadow, UserPopover shrinkable container, toolbar overflow protection
- **SSR fallback**: Surface batch-fetch failures and recover via fallback; demote SSR fallback logs to `console.warn`

### Changed

- **Forum route proxy**: Migrated all Next.js route handlers to shared `proxyRoute` helper with architecture guard
- **API client refactor**: Funnel all client network calls through `apiClient` with static guard + React cache TTL boundaries
- **Header profile card**: Redesigned layout with coins display
- **Forum list toolbar**: Rearranged with new post button
- **Worker KV cache**: Forum v2 two-generation scheme with full invalidation parity; thread:list:v2 schema
- **Quality infrastructure**: 6DQ gate scripts (`gate:g1`/`gate:g2`/`gate:full`), L2 100% coverage gate, L2 route×method coverage audit
- **Admin UI**: SectionHeader/SegmentedSwitch components, sidebar split for statistics/KV sections, user-edit field expansion

## [1.2.5] - 2026-05-07

### Added

- **Admin batch operations**: Batch move dialog for threads with typed-confirm batch delete; batch purge for users with serial loop execution
- **Admin range filters**: Numeric range and date range filter types for user list (主题/帖子/站内信/附件 counts + registration date)
- **Admin user avatars**: UserAvatar component with CDN avatar URL helpers; expose avatarPath on admin user payload
- **Admin inline actions**: Inline action buttons on users and threads tables with cross-reference links across admin pages
- **Admin badges**: Centralized badge variant mapping via `badges.ts`

### Fixed

- **Worker cascade deletes**: Clear child rows before thread and post deletes; clear child rows in user content deletion
- **Admin UI polish**: Consistent user-status colours, line tabs in user detail, thread subject display for posts, empty filter select states, table header hover state prevention
- **Tailwind v4**: Scan `@ellie/ui` sources for utility emission in admin app
- **Dependencies**: Update hono for OSV advisory fix

### Changed

- **Worker parse helpers**: Reuse `parseIdFromPath`, `parsePathSegment`, and `clampLimit` across all handlers (admin reports, user history, forum, user, attachment, post, message, search)
- **Admin controls**: Standardized filter controls, shared Select in form dialogs, default pagination to 100/page
- **Deploy contract**: `bun run worker:deploy` now applies pending D1 migrations before deploying

## [1.2.4] - 2026-05-06

### Performance

- **Worker parallelization** (82 commits): Systematic fan-out of independent D1/KV queries across all handlers — auth, threads, posts, forums, messages, attachments, moderation, admin, search. Benchmarks show 14.2% latency reduction on list-loading critical path.
- **Response helpers**: `jsonListResponse` skips `...meta` spread for keyset endpoints; `buildJsonHeaders` eliminates `corsHeaders` spread in hot path
- **Query optimization**: Single-pass `getQueryParam` replaces `URLSearchParams`; hand-rolled `parseModeratorIds` avoids intermediate array allocations; SQL template caching at module load
- **Inline mapping**: `toThread`/`toForum` inlined into list loops with pre-allocated result arrays; indexed for-loop for moderator-id set construction; frozen singleton `VisibilityContext` for anonymous callers

### Fixed

- **E2E test stability**: Dialog layout tolerance increased to 4px for sub-pixel flexbox variance; post-comments locator uses `.first()` for duplicate text; L3 env config supplies AUTH_SECRET via `apps/web/.env.test`
- **Worker query string**: Catch `URIError` on malformed percent-encoding in query params
- **Worker batch delete**: Deduplicate IDs before parallel fan-out in `createBatchDeleteHandler`

### Changed

- **Refactored response flow**: Unified `jsonResponse` helper usage across auth, attachment, post-comment, thread, and user handlers
- **Cursor pagination**: Extracted `buildNextCursor` helper for consistent keyset pagination across user history and admin list endpoints

## [1.2.3] - 2026-05-04

### Added

- **KV-cached forum tree** (Phase 1): Two-layer KV cache for forum structural metadata (10min TTL) with explicit invalidation on admin operations
- **Volatile forum data cache** (Phase 2): KV cache for forum counts and last-post info (60s TTL) with write-path invalidation
- **Forum ancestors endpoint**: Lightweight `GET /api/v1/forums/:id/ancestors` for breadcrumbs without fetching the full forum list
- **Schema validation**: Cached payloads are validated on read to reject stale/corrupt data after schema changes

### Fixed

- **E2E dialog locator**: Use `data-slot="dialog-content"` selector to avoid Playwright strict mode violation when smiley popover coexists
- **E2E viewport resize**: Wrap narrow-viewport assertions in `expect().toPass()` to handle CSS media query settle delay on CI

### Changed

- **Enable KV forum cache**: Set `USE_KV_FORUM_CACHE=true` in production — forums endpoint serves from KV on cache hit (0 D1 queries)
- **Remove dead origin**: Removed non-existent `ellie.nocoo.cloud` from production `ALLOWED_ORIGINS`
- **New-thread breadcrumbs**: Migrated to ancestors endpoint (avoids full forum list fetch)

## [1.2.2] - 2026-05-03

### Added

- **Batch attachment endpoint**: `POST /api/v1/posts/attachments/batch` fetches all attachments for a thread's posts in a single query (eliminates N+1)
- **Batch user endpoint**: `GET /api/v1/users/batch?ids=` fetches multiple user profiles in a single query (eliminates N+1)
- **Last page navigation**: `last=1` param on posts endpoint + auto-navigate to last page after reply

### Fixed

- **Quote not in editor**: Fixed quote content not appearing in editor, close dialog on reply, prevent double submit
- **PostEditor focus border**: Removed unintended blue focus-within border
- **Editor dialog sizing**: Enlarged to 80vw width and 85vh height
- **Error propagation**: Preserved POST_NOT_FOUND error code in attachment visibility chain and user-profile tab fetch

### Performance

- **Thread page SSR**: Reduced Worker requests from ~42 to ~6 per page load (batch endpoints + React cache + parallel fetches)
- **Visibility chain JOINs**: Consolidated 3 serial D1 queries into single JOIN for post listing, post-comments, and attachment handlers
- **React cache() deduplication**: `generateMetadata` and page component share thread/forum fetches within same render pass
- **Parallel page loaders**: `getSelfForumUser` now runs in parallel with `loadThreadDetail`/`loadThreadListPaged`
- **User profile parallelization**: Profile data and tab data fetched concurrently

## [1.2.1] - 2026-05-03

### Added

- **Post image upload**: Magic-byte sniffing for image validation on upload + serve endpoints
- **L3 E2E test suite**: 15 new spec files covering post CRUD, thread CRUD, pagination, search, digest filter, user journey, messages, post-comments, and redirect security (39 total L3 tests)

### Fixed

- **CSRF origin allowlist**: Added E2E port (27031) to allowed origins, unblocking write operations in L3 tests
- **Open redirect**: `buildRedirectUrl` no longer trusts forwarded-host header
- **Post-comments API**: Client uses `searchParams` object form for correct query forwarding
- **DM receiver validation**: Reject receivers with `status < 0` as `USER_NOT_FOUND`
- **Post-comment permissions**: Route `post-comment:create` through `checkPostingPermission` gate
- **Thread metadata on delete**: Recalculate thread replies/last_poster when deleting non-first posts
- **CI build failures**: `force-dynamic` on forum/admin layouts prevents pre-render env var errors
- **CI migrations**: Fix D1 migration command and vitest isolation for GitHub Actions

### Changed

- **Worker refactors**: Consolidated cursor responses, pagination clamping, forum status guards, and removed dead exports/aliases
- **Proxy error passthrough**: Unified error forwarding across all v1 proxy routes

## [1.2.0] - 2026-05-02

### Added

- **Email verification flow**: Request-code + verify endpoints with HMAC-signed codes, KV-backed state, and Dove email relay integration
- **Email verification UI**: `EmailVerificationCard` on `/me` and `/verify-email` pages with 6-digit code input
- **Email verification gate**: `withVerifiedEmail` middleware rejects unverified users on write endpoints (§5.4 dialog)
- **EmailVerificationBanner**: Server-rendered banner nudging unverified users to verify
- **EmailVerificationDialog**: Client-side dialog triggered on §5.4 403 responses

### Changed

- **CAPTCHA unified to Cap.js**: Replaced Cloudflare Turnstile with Cap.js for email verification (client-side only gate, matching login/register pattern)
- **FOUC prevention**: Externalized inline script to `public/fouc.js`
- **Button variants**: Extracted `buttonVariants` to dedicated module

### Fixed

- **Cap widget event listeners**: Fixed listeners not attaching after mount (stable refs + `[mounted]` dependency)
- **KV send-lock TTL**: Raised from 10s to 60s (Cloudflare KV minimum)

## [1.1.0] - 2026-04-12

### Added

- **GUID-based avatar storage**: New upload system generates unique paths (`avatars/{uuid}.{ext}`) to bypass cache issues
- **Avatar path endpoint**: New internal API `/api/v1/users/:id/avatar-path` for avatar proxy resolution
- **Legacy avatar support**: Users with `has_avatar=1` (legacy system) can still post when avatar is required

### Fixed

- **Avatar cache handling**: Distinguish API errors from no-avatar cases; errors cache 5 min instead of 1 day
- **Banned user avatars**: Avatar proxy can now resolve avatars for banned/archived users whose posts are visible
- **Posting permission**: Check both `avatar_path` (new) and `has_avatar` (legacy) for avatar requirement

### Changed

- Avatar upload now stores GUID-based paths in `avatar_path` field
- Avatar proxy uses new `/avatar-path` endpoint instead of public user API

## [1.0.0] - Initial Release

- Forum thread and post viewing
- User authentication and profiles
- Private messaging system
- Moderation tools
- Admin panel
- Rust TUI client
