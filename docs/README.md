# Ellie 文档

[中文 README](../README.md) · [English README](README.en.md)

首次运行以 [25 · 本地开发与部署](25-development.md) 为入口。[29 · Next.js 内存统计](29-nextjs-memory-statistics.md) 描述当前有界展示缓存与近似统计方案；[20 · 统一缓存参考](20-worker-kv-reference.md) 描述 Worker KV 缓存分层与失效设计。

## 架构概览

```
D1 数据库 → Worker API（唯一入口） → Web 论坛前端 (Next.js, Key A)
                                   → Admin 管理后台 (Next.js, Key B + Google OAuth)
```

## 文档索引

| 编号 | 文档                                                 | 内容                                     |
| ---- | ---------------------------------------------------- | ---------------------------------------- |
| 25   | [本地开发与部署](./25-development.md)                | 当前三服务配置、本地 D1、测试与部署前提  |
| 26   | [Agent 开发详情](./26-agent-development.md)          | 本地环境变量、测试凭据与版本发布规范     |
| 03   | [Discuz 字段映射](./03-migration.md)                 | 继承的 Discuz 枚举与魔数映射参考         |
| 18   | [L2 覆盖矩阵](./18-l2-coverage-matrix.md)            | Worker 路由与 L2 集成测试覆盖矩阵        |
| 20   | [统一缓存参考](./20-worker-kv-reference.md)          | Worker KV 缓存分层、失效机制与查询预算   |
| 23   | [本地测试栈](./23-local-test-stack.md)               | Miniflare / SQLite 本地集成与 BDD 测试栈 |
| 29   | [Next.js 内存统计](./29-nextjs-memory-statistics.md) | 有界展示缓存、近似统计与后台内存管理     |

### 运行与部署背景

- [API 分层](api-architecture.md)：浏览器、Next.js 代理与 Worker。
- [Docker 部署](docker-deployment.md)：镜像与服务器结构；域名按当前工作流或自己的配置调整。
