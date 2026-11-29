# Ellie 文档

[中文 README](../README.md) · [English README](README.en.md)

首次运行以 [25 · 本地开发与部署](25-development.md) 为入口。下方保留架构与功能设计；其中旧域名、远程测试步骤、CLI TOML 配置和「待实现」状态可能落后于当前代码，不作为安装依据。

The edge optimization history is [28 · Edge cache optimization](28-edge-cache-optimization.md). The approved implementation direction for statistics is [29 · Next.js memory statistics](29-nextjs-memory-statistics.md). [20 · Worker KV reference](20-worker-kv-reference.md) describes the existing cache design; document 29 supersedes its blanket-cache policy for the migrated families.

## 架构概览

```
D1 数据库 → Worker API（唯一入口） → CLI 客户端 (Rust TUI, Key A)
                                   → Web 论坛前端 (Next.js, Key A)
                                   → Admin 管理后台 (Next.js, Key B + Google OAuth)
```

## 文档索引

| 编号 | 文档                                                       | 内容                                                        |
| ---- | ---------------------------------------------------------- | ----------------------------------------------------------- |
| 25   | [本地开发与部署](./25-development.md)                      | 当前三服务配置、本地 D1、Rust TUI JSON 配置、测试与部署前提 |
| 26   | [Agent 开发详情](./26-agent-development.md)                | 本地环境变量、测试凭据与版本发布规范                        |
| 03   | [数据迁移](./03-migration.md)                              | 迁移流程、ETL 设计、BBCode 转换、编码处理、验证清单         |
| 18   | [L2 覆盖矩阵](./18-l2-coverage-matrix.md)                  | Worker 路由与 L2 集成测试覆盖矩阵                           |
| 20   | [统一缓存参考](./20-worker-kv-reference.md)                | Worker KV 缓存分层、失效机制与查询预算                      |
| 23   | [本地测试栈](./23-local-test-stack.md)                     | Miniflare / SQLite 本地集成与 BDD 测试栈                    |
| 28   | [边缘缓存优化](./28-edge-cache-optimization.md)            | Cloudflare 边缘缓存分阶段优化策略                           |
| 29   | [Next.js 内存统计](./29-nextjs-memory-statistics.md)       | 有界展示缓存、近似统计与后台内存管理                        |
| 33   | [版块列表内存读取](./33-forum-list-memory-read-plan.md)    | 版块列表展示缓存与权限隔离方案                              |
| 34   | [版块列表发布观察](./34-forum-list-release-observation.md) | 版块列表缓存发布基线与验证                                  |
| 37   | [头像路径规范化](./37-avatar-path-normalization.md)        | R2 对象盘点与头像路径单一事实源迁移                         |
| 38   | [头像盘点评估](./38-avatar-inventory-assessment.md)        | 历史头像资源统计与迁移影响评估                              |

### 运行与部署背景

- [API 分层](api-architecture.md)：浏览器、Next.js 代理与 Worker。
- [Docker 部署](docker-deployment.md)：镜像与服务器结构；域名按当前工作流或自己的配置调整。

### 已归档文档

历史设计与阶段性方案已移至 `docs/archive/`（包括早期架构、数据库、前后端模块、接口参考及专题功能设计文档，如 `./archive/01-architecture.md`、`./archive/02-database-schema.md`、`./archive/04c-admin-console.md`、`./archive/05-worker-api.md`、`./archive/06-cli-design.md`、`./archive/07-api-reference.md` 等）。
