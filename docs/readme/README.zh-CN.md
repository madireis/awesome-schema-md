<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../assets/logo-dark.svg" />
  <img src="../../assets/logo-light.svg" alt="SCHEMA.md" width="320" />
</picture>

<h3>专为 AI 编程助手编写的生产级数据库设计蓝图（SCHEMA.md）</h3>

<p>
  向项目拖入一份 <code>SCHEMA.md</code>，彻底杜绝 AI 生成浮点金额、缺失 RLS 隔离、并发超卖/重复预订与全表扫描。<br />
  <strong>24 份生产蓝图 · 50 张 SQL 表 · 80 个显式索引 · 0 依赖 · 本地 CLI + MCP</strong>
</p>

<p>
  <a href="../../README.md">English</a> · <strong>简体中文</strong> · <a href="README.ja.md">日本語</a>
</p>

</div>

## 快速开始
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-madireis-awesome-schema-md-0fcced3c/badge.svg)](https://www.tensorblock.co/mcp/servers/github-madireis-awesome-schema-md-0fcced3c)


```bash
npx github:madireis/awesome-schema-md list
npx github:madireis/awesome-schema-md search ledger
npx github:madireis/awesome-schema-md add double-entry-ledger
npx skills add madireis/awesome-schema-md
```

覆盖 8 大核心后端领域：金融账本与计费、多租户 RLS、并发预订与 `SKIP LOCKED` 队列、幂等 Webhook 与限流、即时通讯与通知收件箱、RBAC 与不可变审计日志、电商快照订单与 S3 预签名上传、`pgvector` + 全文混合检索与 Agent 记忆库。详情请看 [README.md](../../README.md)。
