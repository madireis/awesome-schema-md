---
slug: sessions-passkeys-auth
title: "Modern Sessions, Refresh Rotation & Passkeys (WebAuthn)"
category: security
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Revocable server-side sessions with family-based refresh token reuse detection and WebAuthn credentials."
tags: [auth, sessions, passkeys, webauthn, security]
---

# Modern Sessions, Refresh Rotation & Passkeys (WebAuthn) (`SCHEMA.md`)

> Revocable server-side sessions with family-based refresh token reuse detection and WebAuthn credentials.

## Production DDL

```sql
CREATE TABLE user_sessions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL,
  token_hash      BYTEA NOT NULL UNIQUE,
  family_id       UUID NOT NULL,
  ip_address      INET,
  user_agent      TEXT,
  expires_at      TIMESTAMPTZ NOT NULL,
  revoked_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE webauthn_credentials (
  credential_id   BYTEA PRIMARY KEY,
  user_id         UUID NOT NULL,
  public_key      BYTEA NOT NULL,
  sign_count      BIGINT NOT NULL DEFAULT 0 CHECK (sign_count >= 0),
  transports      TEXT[] NOT NULL DEFAULT '{}',
  nickname        TEXT NOT NULL,
  last_used_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

## Required Indexes

```sql
CREATE INDEX idx_sessions_user_active ON user_sessions (user_id, expires_at DESC) WHERE revoked_at IS NULL;
CREATE INDEX idx_sessions_family ON user_sessions (family_id);
CREATE INDEX idx_webauthn_user ON webauthn_credentials (user_id);
```

## Concurrency & Integrity Invariants

1. If a revoked refresh token is ever replayed, immediately revoke every session sharing the same `family_id` (theft detection).
2. Verify `new_sign_count > stored_sign_count` on WebAuthn assertions to detect cloned hardware authenticators.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Stateless 30-day JWTs with no session table | Impossible to log out compromised accounts | Persist hashed server sessions with `revoked_at` and `family_id` |
| Ignoring WebAuthn `sign_count` | Cloned passkey credentials go undetected | Monotonically verify and update `sign_count` on every login |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
