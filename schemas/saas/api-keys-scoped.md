---
slug: api-keys-scoped
title: "Scoped API Keys With Zero-Plaintext Storage"
category: saas
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Prefix-indexed, SHA-256 hashed API keys with rotation grace windows, scopes, and asynchronous last-used tracking."
tags: [api-keys, auth, security, saas]
---

# Scoped API Keys With Zero-Plaintext Storage (`SCHEMA.md`)

> Prefix-indexed, SHA-256 hashed API keys with rotation grace windows, scopes, and asynchronous last-used tracking.

## Production DDL

```sql
CREATE TABLE api_keys (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  name          TEXT NOT NULL,
  key_prefix    CHAR(12) NOT NULL UNIQUE,
  key_hash      BYTEA NOT NULL UNIQUE,
  scopes        TEXT[] NOT NULL CHECK (cardinality(scopes) > 0),
  expires_at    TIMESTAMPTZ,
  revoked_at    TIMESTAMPTZ,
  last_used_at  TIMESTAMPTZ,
  created_by    UUID NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

## Required Indexes

```sql
CREATE INDEX idx_api_keys_tenant_active ON api_keys (tenant_id) WHERE revoked_at IS NULL;
CREATE INDEX idx_api_keys_prefix_active ON api_keys (key_prefix) WHERE revoked_at IS NULL;
```

## Concurrency & Integrity Invariants

1. Store ONLY `sha256(full_secret)` in `key_hash BYTEA` and a non-secret `key_prefix` (e.g. `sk_live_9a2f`) for lookup + UI display.
2. Compare hashes in constant time in app code or look up directly by indexed `key_hash`.
3. Throttle `last_used_at` updates (e.g., update only when `last_used_at IS NULL OR last_used_at < now() - interval '5 minutes'`) to avoid write-amplification hot rows.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Storing plaintext API keys in `TEXT` | One SQL dump exposes every customer credential | Show raw key once on creation; persist only `SHA-256` hash + prefix |
| Updating `last_used_at` on every single API hit | Creates severe MVCC bloat and row lock contention | Debounce updates to every 5–15 minutes or buffer in memory |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
