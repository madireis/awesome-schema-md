---
slug: cms-versioned-docs
title: "Versioned CMS & Draft/Published Content Workflow"
category: commerce
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Separate mutable working drafts from immutable published snapshots with atomic pointer flips."
tags: [cms, versioning, content, publishing]
---

# Versioned CMS & Draft/Published Content Workflow (`SCHEMA.md`)

> Separate mutable working drafts from immutable published snapshots with atomic pointer flips.

## Production DDL

```sql
CREATE TABLE documents (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  slug                TEXT NOT NULL,
  published_version_id UUID,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, slug)
);

CREATE TABLE document_versions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id     UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  version_num     INT NOT NULL CHECK (version_num > 0),
  status          TEXT NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
  title           TEXT NOT NULL,
  body_md         TEXT NOT NULL,
  author_id       UUID NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (document_id, version_num)
);

ALTER TABLE documents
  ADD CONSTRAINT fk_documents_published_version
  FOREIGN KEY (published_version_id) REFERENCES document_versions(id) ON DELETE SET NULL;
```

## Required Indexes

```sql
CREATE INDEX idx_doc_versions_doc ON document_versions (document_id, version_num DESC);
CREATE INDEX idx_documents_tenant ON documents (tenant_id);
```

## Concurrency & Integrity Invariants

1. Publishing or rolling back is a single atomic `UPDATE documents SET published_version_id = $ver_id`—readers never see half-edited content.
2. Keep published `document_versions` immutable; edits always create a new draft version.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Overwriting `posts.body` in place with a `is_published` flag | Editing a live article either unpublishes it or leaks half-written edits | Use immutable `document_versions` + atomic `published_version_id` pointer |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
