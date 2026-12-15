---
slug: multi-tenant-rls
title: "Multi-Tenant SaaS With PostgreSQL RLS"
category: saas
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Defense-in-depth row-level security preventing cross-tenant data leaks even when app code forgets a WHERE clause."
tags: [saas, multi-tenant, rls, supabase, postgres, security]
---

# Multi-Tenant SaaS With PostgreSQL RLS (`SCHEMA.md`)

> Defense-in-depth row-level security preventing cross-tenant data leaks even when app code forgets a WHERE clause.

## Production DDL

```sql
CREATE TABLE tenants (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
  name        TEXT NOT NULL,
  deleted_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE tenant_memberships (
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL,
  role        TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'member', 'viewer')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, user_id)
);

CREATE TABLE projects (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  created_by  UUID NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects FORCE ROW LEVEL SECURITY;

CREATE POLICY projects_tenant_isolation ON projects
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', TRUE), '')::UUID)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', TRUE), '')::UUID);
```

## Required Indexes

```sql
CREATE INDEX idx_memberships_user ON tenant_memberships (user_id, tenant_id);
CREATE INDEX idx_projects_tenant_created ON projects (tenant_id, created_at DESC);
```

## Concurrency & Integrity Invariants

1. Always pair `ENABLE ROW LEVEL SECURITY` with **`FORCE ROW LEVEL SECURITY`** and connect app traffic via a non-superuser role (`NOBYPASSRLS`).
2. Set `SET LOCAL app.current_tenant_id = '...'` inside every transaction (never session-level `SET` with PgBouncer transaction pooling!).
3. Use `NULLIF(current_setting(..., TRUE), '')::UUID` so an unset tenant context fails closed (returns 0 rows) instead of crashing or leaking.
4. Put `tenant_id` **first** in every composite index and include `(tenant_id, id)` composite foreign keys on child tables.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Using session `SET app.current_tenant_id` with connection pooling | Next request on pooled connection reads previous tenant's data! | Always use transaction-scoped `SET LOCAL` inside `BEGIN ... COMMIT` |
| Enabling RLS without `WITH CHECK` | Users can `INSERT` rows into another tenant's `tenant_id` | Define both `USING` and `WITH CHECK` on every policy |
| Forgetting `tenant_id` as leading index column | RLS predicates trigger sequential scans across all tenants | Index `(tenant_id, ...)` on every tenant-scoped table |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
