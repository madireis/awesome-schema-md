---
slug: feature-flags-rollouts
title: "Feature Flags & Deterministic Percentage Rollouts"
category: saas
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Environment-scoped feature flags with tenant overrides, percentage bucketing, and immutable change history."
tags: [feature-flags, saas, experiments, rollout]
---

# Feature Flags & Deterministic Percentage Rollouts (`SCHEMA.md`)

> Environment-scoped feature flags with tenant overrides, percentage bucketing, and immutable change history.

## Production DDL

```sql
CREATE TABLE feature_flags (
  key           TEXT PRIMARY KEY CHECK (key ~ '^[a-z0-9_.-]+$'),
  description   TEXT NOT NULL,
  default_on    BOOLEAN NOT NULL DEFAULT FALSE,
  rollout_pct   SMALLINT NOT NULL DEFAULT 0 CHECK (rollout_pct BETWEEN 0 AND 100),
  salt          TEXT NOT NULL DEFAULT encode(gen_random_bytes(8), 'hex'),
  archived_at   TIMESTAMPTZ,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE feature_flag_overrides (
  flag_key      TEXT NOT NULL REFERENCES feature_flags(key) ON DELETE CASCADE,
  environment   TEXT NOT NULL CHECK (environment IN ('development', 'staging', 'production')),
  target_type   TEXT NOT NULL CHECK (target_type IN ('tenant', 'user')),
  target_id     UUID NOT NULL,
  enabled       BOOLEAN NOT NULL,
  expires_at    TIMESTAMPTZ,
  PRIMARY KEY (flag_key, environment, target_type, target_id)
);
```

## Required Indexes

```sql
CREATE INDEX idx_flag_overrides_target ON feature_flag_overrides (environment, target_type, target_id);
CREATE INDEX idx_flags_active ON feature_flags (key) WHERE archived_at IS NULL;
```

## Concurrency & Integrity Invariants

1. Compute percentage rollouts deterministically with `hash(flag.salt || tenant_id) % 100 < rollout_pct` so users never flicker between on/off across requests.
2. Support optional `expires_at` on temporary beta overrides so stale VIP exceptions auto-expire cleanly.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Using `Math.random() < pct` per request | Users flip-flop features on every page refresh | Hash `(salt + target_id) % 100` deterministically |
| Single global boolean column on `tenants` | Every new flag requires a schema migration | Dedicated `feature_flags` + `feature_flag_overrides` tables |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
