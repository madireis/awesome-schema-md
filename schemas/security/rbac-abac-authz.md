---
slug: rbac-abac-authz
title: "Enterprise RBAC + Scoped Permissions"
category: security
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Normalized role-based access control supporting custom workspace roles and resource-level overrides."
tags: [rbac, authz, permissions, security, enterprise]
---

# Enterprise RBAC + Scoped Permissions (`SCHEMA.md`)

> Normalized role-based access control supporting custom workspace roles and resource-level overrides.

## Production DDL

```sql
CREATE TABLE permissions (
  code            TEXT PRIMARY KEY CHECK (code ~ '^[a-z_]+:[a-z_]+$'),
  description     TEXT NOT NULL
);

CREATE TABLE roles (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID,
  name            TEXT NOT NULL,
  is_system       BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE NULLS NOT DISTINCT (tenant_id, name)
);

CREATE TABLE role_permissions (
  role_id         UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_code TEXT NOT NULL REFERENCES permissions(code) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_code)
);

CREATE TABLE user_role_bindings (
  tenant_id       UUID NOT NULL,
  user_id         UUID NOT NULL,
  role_id         UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  scope_type      TEXT NOT NULL DEFAULT 'tenant',
  scope_id        UUID NOT NULL,
  PRIMARY KEY (tenant_id, user_id, role_id, scope_type, scope_id)
);
```

## Required Indexes

```sql
CREATE INDEX idx_role_bindings_lookup ON user_role_bindings (tenant_id, user_id, scope_type, scope_id);
CREATE INDEX idx_roles_tenant ON roles (tenant_id);
```

## Concurrency & Integrity Invariants

1. Use `UNIQUE NULLS NOT DISTINCT (tenant_id, name)` (PostgreSQL 15+) so global system roles (`tenant_id IS NULL`) cannot be duplicated.
2. Enforce permissions against canonical `resource:action` codes (e.g., `billing:refund`), never hardcode role names like `if (role === 'admin')`.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Hardcoding a single `user.role` enum column | Breaks the moment a user belongs to 2 workspaces or needs custom roles | Separate `roles`, `role_permissions`, and scoped `user_role_bindings` |
| Using plain `UNIQUE (tenant_id, name)` with NULL system roles | Postgres treats NULL != NULL, allowing duplicate global roles | Use `UNIQUE NULLS NOT DISTINCT` |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
