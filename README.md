<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg" />
  <img src="assets/logo-light.svg" alt="SCHEMA.md" width="320" />
</picture>

<h3>Production database schemas written specifically for AI coding agents.</h3>

<p>
  Drop one <code>SCHEMA.md</code> into your project and stop coding agents from generating toy databases with float money, missing RLS, and double-booking race conditions.<br />
  <strong>24 production blueprints · 50 SQL tables · 80 explicit indexes · 0 runtime deps · Local CLI + MCP</strong>
</p>

<p>
  <strong>English</strong> ·
  <a href="docs/readme/README.zh-CN.md">简体中文</a> ·
  <a href="docs/readme/README.ja.md">日本語</a>
</p>

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-38bdf8?style=flat-square" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/blueprints-24-34d399?style=flat-square" alt="24 blueprints" />
  <img src="https://img.shields.io/badge/SQL%20tables-50-38bdf8?style=flat-square" alt="50 SQL tables" />
  <img src="https://img.shields.io/badge/runtime%20deps-0-10b981?style=flat-square" alt="0 runtime deps" />
  <img src="https://img.shields.io/badge/works%20with-Claude%20Code%20%7C%20Codex%20%7C%20Cursor%20%7C%20Gemini%20CLI-111827?style=flat-square" alt="Works with major agents" />
</p>

<p>
  <a href="#quick-start"><strong>Quick Start</strong></a> ·
  <a href="#before--after"><strong>Before / After</strong></a> ·
  <a href="#catalog-24-production-blueprints"><strong>All 24 Schemas</strong></a> ·
  <a href="#mcp-server--agent-skills"><strong>MCP &amp; Skills</strong></a> ·
  <a href="#benchmarks"><strong>Benchmarks</strong></a> ·
  <a href="https://madireis.github.io/awesome-schema-md/"><strong>Web Catalog</strong></a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/hero-dark.png" />
  <img src="assets/hero-light.png" alt="awesome-schema-md — 24 production schemas, 50 tables, 80 indexes" width="920" />
</picture>

</div>

---

## Why `SCHEMA.md` Exists
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-madireis-awesome-schema-md-0fcced3c/badge.svg)](https://www.tensorblock.co/mcp/servers/github-madireis-awesome-schema-md-0fcced3c)


`DESIGN.md` fixed generic AI frontends. **Nothing fixed AI-generated databases.**

Ask any coding agent to *"build a Stripe ledger, a booking calendar, or a multi-tenant SaaS backend"* and it will happily generate `FLOAT` money columns, `SELECT COUNT(*)` race conditions, `OFFSET` pagination, missing PostgreSQL `FORCE ROW LEVEL SECURITY`, and unindexed foreign keys—bugs that silently pass local tests and explode in production.

**`awesome-schema-md`** is a curated, machine-readable collection of **24 battle-tested `SCHEMA.md` blueprints** (50 tables, 80 explicit indexes) designed to be read directly by **Claude Code, Codex, Cursor, Gemini CLI, OpenCode, Copilot, and Antigravity**.

Every blueprint contains **5 mandatory sections**:
1. **Production DDL** — Copy-pasteable PostgreSQL 16+ tables with `CHECK`, `UNIQUE`, `EXCLUDE USING gist`, `GENERATED ALWAYS`, and RLS policies.
2. **Required Indexes** — Composite, partial (`WHERE`), `GIN`, and `HNSW` indexes so real queries stay O(log N).
3. **Concurrency & Integrity Invariants** — Exact locking order (`FOR UPDATE`, `SKIP LOCKED`, `SET LOCAL`, idempotency keys).
4. **What Coding Agents Get Wrong** — Explicit mistake → production outage → fix table so your agent avoids classic traps.
5. **Zero-Downtime Migration Rules** — Lock-safe expand-then-contract & `CONCURRENTLY` guardrails.

---

## Quick Start

### Drop a `SCHEMA.md` into your repo in 1 command (local, zero telemetry, no cloud)

```bash
# Browse all 24 blueprints
npx github:madireis/awesome-schema-md list

# Search by domain or problem
npx github:madireis/awesome-schema-md search ledger

# Drop the blueprint straight into your project root as SCHEMA.md
npx github:madireis/awesome-schema-md add double-entry-ledger

# Or place multiple blueprints inside docs/schemas/
npx github:madireis/awesome-schema-md add multi-tenant-rls --out docs/schemas/RLS.md
```

### Install as an Agent Skill / Plugin or MCP Server

```bash
# Open Agent Skills (Claude Code, Codex, Cursor, Gemini CLI, OpenCode, Antigravity)
npx skills add madireis/awesome-schema-md

# Claude Code plugin marketplace
/plugin marketplace add madireis/awesome-schema-md
/plugin install awesome-schema-md@awesome-schema-md

# Register stdio MCP server so your agent fetches schemas on demand
claude mcp add schema-md -- npx -y github:madireis/awesome-schema-md mcp
codex mcp add schema-md -- npx -y github:madireis/awesome-schema-md mcp
```

<p align="center">
  <img src="assets/terminal-demo.svg" alt="schema-md animated terminal replay" width="860" />
</p>

---

## Before / After

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/before-after-dark.png" />
    <img src="assets/before-after-light.png" alt="Toy vibe-coded DB vs SCHEMA.md production blueprint" width="880" />
  </picture>
</p>

---

## Catalog (24 Production Blueprints)

| Domain | Blueprint (`slug`) | Core Production Pattern |
| :--- | :--- | :--- |
| **Fintech** | [`double-entry-ledger`](schemas/fintech/double-entry-ledger.md) | Immutable balanced postings, `BIGINT` minor units, ordered `FOR UPDATE` locks, idempotency |
| **Fintech** | [`marketplace-escrow`](schemas/fintech/marketplace-escrow.md) | Escrow holds, cumulative release/refund `CHECK`, two-phase provider payouts |
| **Fintech** | [`usage-metered-billing`](schemas/fintech/usage-metered-billing.md) | Micro-USD LLM/API metering, idempotent events, hourly rollups & spend caps |
| **Multi-Tenant SaaS** | [`multi-tenant-rls`](schemas/saas/multi-tenant-rls.md) | `FORCE ROW LEVEL SECURITY`, fail-closed `SET LOCAL`, tenant-first composite keys |
| **Multi-Tenant SaaS** | [`feature-flags-rollouts`](schemas/saas/feature-flags-rollouts.md) | Deterministic hash percentage bucketing, expiring tenant overrides |
| **Multi-Tenant SaaS** | [`api-keys-scoped`](schemas/saas/api-keys-scoped.md) | Zero-plaintext `SHA-256` hash + lookup prefix, debounced `last_used_at` |
| **Concurrency** | [`zero-double-booking`](schemas/concurrency/zero-double-booking.md) | Half-open `TSTZRANGE` + `EXCLUDE USING gist` overlap prevention |
| **Concurrency** | [`skip-locked-job-queue`](schemas/concurrency/skip-locked-job-queue.md) | Transactional Outbox + `FOR UPDATE SKIP LOCKED` workers & stale lease reaper |
| **Concurrency** | [`inventory-reservations`](schemas/concurrency/inventory-reservations.md) | Single-statement atomic conditional `UPDATE` + expiring checkout holds |
| **Integrations** | [`idempotent-webhooks`](schemas/integrations/idempotent-webhooks.md) | Inbound receipt PK deduplication + outbound backoff & failure circuit breaker |
| **Integrations** | [`distributed-rate-limiter`](schemas/integrations/distributed-rate-limiter.md) | Single-row SQL token bucket via atomic `ON CONFLICT` refill math |
| **Integrations** | [`oauth-token-vault`](schemas/integrations/oauth-token-vault.md) | Encrypted `BYTEA` tokens + `FOR UPDATE` serialized refresh-token rotation |
| **Realtime & Social** | [`discord-realtime-chat`](schemas/social/discord-realtime-chat.md) | Per-channel monotonic sequence + O(1) read cursors + keyset pagination |
| **Realtime & Social** | [`notifications-inbox`](schemas/social/notifications-inbox.md) | Partial-unique unread coalescing (`group_key`) + filtered unread index |
| **Realtime & Social** | [`social-graph-feeds`](schemas/social/social-graph-feeds.md) | Bidirectional block filtering + forward & reverse follower indexes |
| **Security & Auth** | [`rbac-abac-authz`](schemas/security/rbac-abac-authz.md) | `UNIQUE NULLS NOT DISTINCT` system/custom roles + scoped resource bindings |
| **Security & Auth** | [`immutable-audit-log`](schemas/security/immutable-audit-log.md) | `BEFORE UPDATE OR DELETE` exception trigger + hash-chained redacted diffs |
| **Security & Auth** | [`sessions-passkeys-auth`](schemas/security/sessions-passkeys-auth.md) | Refresh-family theft revocation + WebAuthn `sign_count` clone detection |
| **Commerce & Content** | [`orders-state-machine`](schemas/commerce/orders-state-machine.md) | Immutable price/SKU/address snapshots + `GENERATED ALWAYS` totals |
| **Commerce & Content** | [`cms-versioned-docs`](schemas/commerce/cms-versioned-docs.md) | Immutable version history + atomic `published_version_id` pointer flip |
| **Commerce & Content** | [`file-uploads-presigned`](schemas/commerce/file-uploads-presigned.md) | Two-phase presigned S3/R2 tracking + SHA-256 dedupe + orphan GC index |
| **AI & Search** | [`hybrid-pgvector-fts`](schemas/ai-search/hybrid-pgvector-fts.md) | Stored `tsvector` GIN + `pgvector` HNSW cosine index for RRF hybrid search |
| **AI & Search** | [`agent-memory-sessions`](schemas/ai-search/agent-memory-sessions.md) | Branchable `parent_turn_id` sessions + superseding memory provenance |
| **AI & Search** | [`llm-cost-eval-ledger`](schemas/ai-search/llm-cost-eval-ledger.md) | Prompt-versioned invocations splitting input/cached/output tokens & micros |

---

## MCP Server & Agent Skills

Connect the zero-dependency stdio MCP server so your coding agent searches and applies production schemas automatically:

```json
{
  "mcpServers": {
    "schema-md": {
      "command": "npx",
      "args": ["-y", "github:madireis/awesome-schema-md", "mcp"]
    }
  }
}
```

Tools exposed: `schema_md_list`, `schema_md_search`, `schema_md_get`, `schema_md_add`, `schema_md_validate`.

---

## Benchmarks

Reproducible locally via `npm run bench` ([`benchmarks/results.json`](benchmarks/results.json)):

| Metric | Measured Result |
| :--- | ---: |
| **Runtime npm dependencies** | **0** |
| **Blueprints / Domains** | **24 blueprints across 8 domains** |
| **SQL Tables / Explicit Indexes** | **50 tables · 80 indexes** |
| **Average blueprint size** | **3.15 KB** (~790 tokens — tiny context footprint) |
| **Full catalog validation (median)** | **4.82 ms** |
| **Keyword search latency** | **3.24 ms** |

## Try on Glama

You can inspect [awesome-schema-md on Glama](https://glama.ai/mcp/servers/@madireis/awesome-schema-md) before installing locally to:

- browse the server's tools and check its quality score
- test the server online using [MCP Inspector](https://glama.ai/mcp/inspector)

<a href="https://glama.ai/mcp/servers/@madireis/awesome-schema-md">
  <img width="380" height="200" src="https://glama.ai/mcp/servers/@madireis/awesome-schema-md/badge" alt="awesome-schema-md MCP server" />
</a>

## License

[MIT](LICENSE)
