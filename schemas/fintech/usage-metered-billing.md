---
slug: usage-metered-billing
title: "SaaS Seat & Token Usage Metered Billing"
category: fintech
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "High-volume API/LLM token metering with idempotent usage events, period rollups, and credit grants."
tags: [billing, saas, metering, tokens, subscriptions]
---

# SaaS Seat & Token Usage Metered Billing (`SCHEMA.md`)

> High-volume API/LLM token metering with idempotent usage events, period rollups, and credit grants.

## Production DDL

```sql
CREATE TABLE billing_subscriptions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  plan_code         TEXT NOT NULL,
  status            TEXT NOT NULL CHECK (status IN ('trialing', 'active', 'past_due', 'canceled')),
  current_period_start TIMESTAMPTZ NOT NULL,
  current_period_end   TIMESTAMPTZ NOT NULL,
  hard_limit_minor  BIGINT CHECK (hard_limit_minor IS NULL OR hard_limit_minor >= 0),
  CHECK (current_period_end > current_period_start)
);

CREATE TABLE usage_events (
  id                BIGINT GENERATED ALWAYS AS IDENTITY,
  tenant_id         UUID NOT NULL,
  idempotency_key   TEXT NOT NULL,
  meter_key         TEXT NOT NULL,
  quantity          BIGINT NOT NULL CHECK (quantity > 0),
  unit_cost_micros  BIGINT NOT NULL CHECK (unit_cost_micros >= 0),
  recorded_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, recorded_at, id),
  UNIQUE (tenant_id, idempotency_key)
);

CREATE TABLE usage_rollups_hourly (
  tenant_id         UUID NOT NULL,
  meter_key         TEXT NOT NULL,
  bucket_hour       TIMESTAMPTZ NOT NULL,
  total_quantity    BIGINT NOT NULL DEFAULT 0,
  total_micros      BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, meter_key, bucket_hour)
);
```

## Required Indexes

```sql
CREATE INDEX idx_billing_sub_tenant_active ON billing_subscriptions (tenant_id) WHERE status IN ('trialing', 'active');
CREATE INDEX idx_usage_rollups_period ON usage_rollups_hourly (tenant_id, bucket_hour DESC);
```

## Concurrency & Integrity Invariants

1. Measure fractional AI/API pricing in **micros** (1/1,000,000 USD) so $0.00015/1K tokens never truncates to zero.
2. Keep `usage_events` append-only with `UNIQUE (tenant_id, idempotency_key)` and maintain `usage_rollups_hourly` via `INSERT ... ON CONFLICT DO UPDATE` for fast billing dashboards.
3. Enforce hard spend caps against the rollup table plus an in-flight reservation rather than scanning millions of raw events.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Summing raw `usage_events` on every API request | Full partition scans kill latency at scale | Query `usage_rollups_hourly` with `(tenant_id, bucket_hour)` PK |
| Using integer cents for per-token LLM billing | Sub-cent requests round to $0.00 | Store `unit_cost_micros BIGINT` and convert to cents only at invoice close |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
