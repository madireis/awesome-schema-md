---
slug: file-uploads-presigned
title: "Presigned S3/R2 Direct Upload & Orphan Cleanup"
category: commerce
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Two-phase direct-to-object-storage upload tracking with SHA-256 deduplication and orphan garbage collection."
tags: [uploads, s3, r2, storage, media]
---

# Presigned S3/R2 Direct Upload & Orphan Cleanup (`SCHEMA.md`)

> Two-phase direct-to-object-storage upload tracking with SHA-256 deduplication and orphan garbage collection.

## Production DDL

```sql
CREATE TABLE stored_objects (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  bucket          TEXT NOT NULL,
  object_key      TEXT NOT NULL UNIQUE,
  mime_type       TEXT NOT NULL,
  size_bytes      BIGINT NOT NULL CHECK (size_bytes > 0),
  sha256_hex      CHAR(64),
  status          TEXT NOT NULL CHECK (status IN ('pending_upload', 'ready', 'quarantined', 'deleted')),
  upload_expires_at TIMESTAMPTZ NOT NULL,
  created_by      UUID NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

## Required Indexes

```sql
CREATE INDEX idx_objects_tenant_ready ON stored_objects (tenant_id, created_at DESC) WHERE status = 'ready';
CREATE INDEX idx_objects_orphans ON stored_objects (upload_expires_at) WHERE status = 'pending_upload';
CREATE INDEX idx_objects_dedupe ON stored_objects (tenant_id, sha256_hex) WHERE status = 'ready';
```

## Concurrency & Integrity Invariants

1. Insert a `pending_upload` row before issuing a presigned PUT URL, and flip to `ready` only after server-side `HeadObject` verifies exact byte size and magic MIME type.
2. Reap abandoned `pending_upload` rows past `upload_expires_at` so failed browser uploads don't leak S3 storage forever.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Trusting client-reported `Content-Type` and file size | Allows disguised HTML/SVG XSS or giant storage bombs | Verify size & MIME after upload before flipping `status = 'ready'` |
| Streaming uploads through Node/Python API servers | Exhausts app RAM and hits serverless payload limits | Issue short-lived presigned URLs tracked by `stored_objects` |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
