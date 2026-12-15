---
slug: distributed-rate-limiter
title: "SQL Token-Bucket & Sliding-Window Rate Limiter"
category: integrations
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Zero-Redis exact API rate limiting and quota enforcement inside PostgreSQL or SQLite."
tags: [rate-limit, api, throttling, postgres]
---

# SQL Token-Bucket & Sliding-Window Rate Limiter (`SCHEMA.md`)

> Zero-Redis exact API rate limiting and quota enforcement inside PostgreSQL or SQLite.

## Production DDL

```sql
CREATE TABLE rate_limit_buckets (
  bucket_key      TEXT PRIMARY KEY,
  tokens          DOUBLE PRECISION NOT NULL CHECK (tokens >= 0),
  capacity        INT NOT NULL CHECK (capacity > 0),
  refill_per_sec  DOUBLE PRECISION NOT NULL CHECK (refill_per_sec > 0),
  last_refill_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

## Required Indexes

```sql
CREATE INDEX idx_rate_limit_stale ON rate_limit_buckets (last_refill_at);
```

## Concurrency & Integrity Invariants

1. Perform token refill + deduction in a single atomic `INSERT ... ON CONFLICT (bucket_key) DO UPDATE` statement computing `LEAST(capacity, tokens + EXTRACT(EPOCH FROM now() - last_refill_at) * refill_per_sec) - cost`.
2. Mark the table `UNLOGGED` in PostgreSQL if losing in-flight window counts on crash is acceptable for 3x faster writes.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Inserting a new row per request and running `COUNT(*)` | Millions of rows per hour cause heavy table bloat | Maintain 1 row per `bucket_key` using token-bucket math |
| Read-modify-write in application memory | Burst traffic bypasses limits across instances | Compute refill and decrement atomically inside SQL `ON CONFLICT` |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
