# 23 — 本地化测试栈

Ellie 的全部自动化测试（L1 / L2 / L3 / L4）完全在本地离线运行，不依赖任何远端 Cloudflare 测试资源（历史远端 `tongjinet-db-test` / `ellie-test` 已于 2026-10-08 彻底下线）。

## 测试分层与隔离

| 层级      | 命令                                     | 运行机制                                                                                                                                       | 状态目录 / 端口                                                      |
| --------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| L1 Unit   | `bun run test` / `bun run test:coverage` | Vitest（`apps/{worker,web,admin}`、`packages/{shared,types}`）+ `bun test tests/unit/migration-safety.test.ts`                                 | 无磁盘状态                                                           |
| L2 Fast   | `bun run test:l2:fast`                   | 进程内 Worker + `bun:sqlite` `:memory:`（由 `apps/worker/src/test-support/init-sql.ts` 运行时直读 `apps/worker/migrations/*.sql`）             | 内存隔离                                                             |
| L2 HTTP   | `bun run test:l2` / `bun run gate:l2`    | 本地 `wrangler dev --local` + Miniflare D1/KV/R2 + `scripts/seed-test-db.sql`，`gate:l2` 附加 `scripts/audit-l2-coverage.ts --strict-coverage` | `.wrangler/state/e2e` / `:17031`（自动回退空闲端口）                 |
| L3/L4 BDD | `bun run test:e2e:bdd`                   | 顺序运行论坛（`run-l3.ts`）与后台（`run-l3-admin.ts`）Playwright Chromium 套件 + 本地 Worker                                                   | `.wrangler/state/l3` / Worker `:8788`、Forum `:27031`、Admin `:7032` |

## 关键组件

- **`apps/worker/src/test-support/init-sql.ts`**：运行时按顺序读取 `apps/worker/migrations/*.sql` 生成内存 SQLite 建表语句；由 `apps/worker/tests/unit/test-support/init-sql-equiv.bun.test.ts` 校验与真实 `wrangler d1 migrations apply` 的归一化 schema 哈希一致。
- **`apps/worker/src/test-support/d1-shim.ts` & `mocks.ts`**：将 `bun:sqlite` 封装为 `D1Database`（含事务化 `batch()`）并提供内存 `KVNamespace` / `R2Bucket` 桩。
- **`scripts/lib/test-worker-vars.ts`**：集中定义测试专用密钥（`API_KEY`、`ADMIN_API_KEY`、`JWT_SECRET`、`CAP_SECRET`、`WEB_STATISTICS_WRITE_KEY` 等），供 L2 与 L3 runner 共享。
- **`scripts/lib/local-d1.ts` & `local-worker.ts` & `l3-local-worker.ts`**：负责清理受保护的本地测试状态目录、应用 `apps/worker/migrations/`、写入 `_test_marker` 与种子数据、启动并优雅回收本地 Worker 进程树。
- **`scripts/lib/run-playwright-guarded.ts` & `runner-retry.ts`**：隔离 Playwright 进程组、禁止自动拉起 HTML report 服务，并提供受控重试。

## 不变量

1. **禁止触碰生产资源**：本地测试状态目录必须与开发目录（`.wrangler/state/dev`）隔离，清理前核验 `_test_marker`。
2. **串行运行 L3/L4**：论坛与后台 BDD 共用 `:8788` Worker 与 `.wrangler/state/l3`，运行前保持 `:8788`、`:27031`、`:7032` 空闲。
3. **单一 Schema 事实源**：`apps/worker/migrations/*.sql` 是唯一表结构权威；所有测试层直接回放迁移目录。
