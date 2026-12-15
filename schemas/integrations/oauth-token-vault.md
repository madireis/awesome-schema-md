---
slug: oauth-token-vault
title: "Third-Party OAuth Connection & Refresh Lock Vault"
category: integrations
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Prevent thundering-herd OAuth refresh token invalidation when parallel workers expire simultaneously."
tags: [oauth, tokens, integrations, security]
---

# Third-Party OAuth Connection & Refresh Lock Vault (`SCHEMA.md`)

> Prevent thundering-herd OAuth refresh token invalidation when parallel workers expire simultaneously.

## Production DDL

```sql
CREATE TABLE oauth_connections (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  provider          TEXT NOT NULL,
  provider_account_id TEXT NOT NULL,
  access_token_enc  BYTEA NOT NULL,
  refresh_token_enc BYTEA,
  scopes            TEXT[] NOT NULL DEFAULT '{}',
  expires_at        TIMESTAMPTZ NOT NULL,
  status            TEXT NOT NULL CHECK (status IN ('active', 'refreshing', 'revoked', 'error')),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, provider, provider_account_id)
);
```

## Required Indexes

```sql
CREATE INDEX idx_oauth_expiring ON oauth_connections (expires_at) WHERE status = 'active';
CREATE INDEX idx_oauth_tenant ON oauth_connections (tenant_id, provider);
```

## Concurrency & Integrity Invariants

1. Always encrypt `access_token_enc` and `refresh_token_enc` with envelope encryption (AES-256-GCM) before writing to SQL.
2. Acquire `SELECT ... FOR UPDATE` on the connection row during token refresh so two parallel requests never burn a single-use rotating refresh token.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Two parallel jobs refreshing the same rotating refresh token | Second refresh triggers provider revocation of the entire session | Serialize refreshes via `FOR UPDATE` + re-check `expires_at` after lock |
| Storing raw OAuth tokens as plaintext `TEXT` | DB backups leak customer third-party accounts | Store ciphertext `BYTEA` encrypted with app KMS key |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
