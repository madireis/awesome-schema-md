---
slug: immutable-audit-log
title: "Tamper-Evident Append-Only Audit Log"
category: security
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "SOC2/HIPAA-ready compliance audit log with database-enforced immutability and per-tenant hash chaining."
tags: [audit-log, soc2, compliance, security, append-only]
---

# Tamper-Evident Append-Only Audit Log (`SCHEMA.md`)

> SOC2/HIPAA-ready compliance audit log with database-enforced immutability and per-tenant hash chaining.

## Production DDL

```sql
CREATE TABLE audit_logs (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id       UUID NOT NULL,
  actor_type      TEXT NOT NULL CHECK (actor_type IN ('user', 'api_key', 'system', 'agent')),
  actor_id        TEXT NOT NULL,
  action          TEXT NOT NULL,
  target_type     TEXT NOT NULL,
  target_id       TEXT NOT NULL,
  ip_address      INET,
  request_id      UUID,
  diff_redacted   JSONB NOT NULL DEFAULT '{}',
  prev_hash       BYTEA,
  entry_hash      BYTEA NOT NULL,
  occurred_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION forbid_audit_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only; UPDATE and DELETE are forbidden';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION forbid_audit_mutation();
```

## Required Indexes

```sql
CREATE INDEX idx_audit_tenant_time ON audit_logs (tenant_id, occurred_at DESC);
CREATE INDEX idx_audit_target ON audit_logs (tenant_id, target_type, target_id, occurred_at DESC);
CREATE INDEX idx_audit_actor ON audit_logs (tenant_id, actor_id, occurred_at DESC);
```

## Concurrency & Integrity Invariants

1. Block `UPDATE` and `DELETE` at the database trigger layer AND revoke `UPDATE, DELETE` privileges from the application DB role.
2. Always redact PII/secrets (`password`, `token`, `ssn`) before persisting `diff_redacted`.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Allowing soft-delete or `UPDATE` on audit rows | Fails SOC2/ISO27001 tamper-evidence controls | Enforce `BEFORE UPDATE OR DELETE` exception trigger + role grants |
| Logging full raw `req.body` JSON | Secret keys and passwords leak into compliance logs | Persist allowlisted redacted diffs only |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
