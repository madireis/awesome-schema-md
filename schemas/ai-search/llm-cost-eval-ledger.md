---
slug: llm-cost-eval-ledger
title: "LLM Request Telemetry, Prompt Versions & Eval Runs"
category: ai-search
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Track exact prompt version, latency, token cost in micros, cache hit ratio, and automated eval scores."
tags: [llmops, evals, telemetry, costs, ai]
---

# LLM Request Telemetry, Prompt Versions & Eval Runs (`SCHEMA.md`)

> Track exact prompt version, latency, token cost in micros, cache hit ratio, and automated eval scores.

## Production DDL

```sql
CREATE TABLE prompt_versions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prompt_key      TEXT NOT NULL,
  version_num     INT NOT NULL CHECK (version_num > 0),
  template        TEXT NOT NULL,
  sha256_hex      CHAR(64) NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (prompt_key, version_num)
);

CREATE TABLE llm_invocations (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id       UUID NOT NULL,
  prompt_version_id UUID REFERENCES prompt_versions(id) ON DELETE SET NULL,
  provider        TEXT NOT NULL,
  model           TEXT NOT NULL,
  prompt_tokens   INT NOT NULL CHECK (prompt_tokens >= 0),
  cached_tokens   INT NOT NULL DEFAULT 0 CHECK (cached_tokens >= 0),
  output_tokens   INT NOT NULL CHECK (output_tokens >= 0),
  cost_micros     BIGINT NOT NULL CHECK (cost_micros >= 0),
  latency_ms      INT NOT NULL CHECK (latency_ms >= 0),
  status          TEXT NOT NULL CHECK (status IN ('ok', 'rate_limited', 'timeout', 'error')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

## Required Indexes

```sql
CREATE INDEX idx_llm_inv_tenant_time ON llm_invocations (tenant_id, created_at DESC);
CREATE INDEX idx_llm_inv_model_status ON llm_invocations (model, status, created_at DESC);
```

## Concurrency & Integrity Invariants

1. Log `cached_tokens` separately from `prompt_tokens` so prompt-caching savings are directly measurable.
2. Link every invocation to an immutable `prompt_version_id` so cost or accuracy regressions bisect cleanly to a single prompt diff.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Only logging total token count without input/cached/output split | Impossible to compute real dollar spend since output tokens cost 3–5x input | Store `prompt_tokens`, `cached_tokens`, `output_tokens`, and `cost_micros` |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
