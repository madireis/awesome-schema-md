---
slug: skip-locked-job-queue
title: "High-Throughput PostgreSQL Job Queue (SKIP LOCKED)"
category: concurrency
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Transactional outbox & background worker queue without Redis/RabbitMQ, complete with dead-lettering and visibility leases."
tags: [queue, jobs, workers, outbox, skip-locked, concurrency]
---

# High-Throughput PostgreSQL Job Queue (SKIP LOCKED) (`SCHEMA.md`)

> Transactional outbox & background worker queue without Redis/RabbitMQ, complete with dead-lettering and visibility leases.

## Production DDL

```sql
CREATE TABLE background_jobs (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  queue           TEXT NOT NULL DEFAULT 'default',
  job_type        TEXT NOT NULL,
  dedupe_key      TEXT,
  payload         JSONB NOT NULL,
  priority        SMALLINT NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'dead')),
  attempts        SMALLINT NOT NULL DEFAULT 0,
  max_attempts    SMALLINT NOT NULL DEFAULT 5,
  run_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_until    TIMESTAMPTZ,
  locked_by       TEXT,
  last_error      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

## Required Indexes

```sql
CREATE INDEX idx_jobs_dequeue ON background_jobs (queue, priority DESC, run_at ASC)
  WHERE status = 'pending';
CREATE UNIQUE INDEX idx_jobs_dedupe_active ON background_jobs (queue, dedupe_key)
  WHERE dedupe_key IS NOT NULL AND status IN ('pending', 'running');
CREATE INDEX idx_jobs_stale_leases ON background_jobs (locked_until)
  WHERE status = 'running';
```

## Concurrency & Integrity Invariants

1. Dequeue workers using `SELECT id FROM background_jobs WHERE queue = $1 AND status = 'pending' AND run_at <= now() ORDER BY priority DESC, run_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED`.
2. Always set `locked_until = now() + interval '5 minutes'` so crashed workers' jobs can be reclaimed by a reaper query.
3. Insert jobs in the **same transaction** as your domain write (Transactional Outbox) to eliminate dual-write inconsistency.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Polling `SELECT ... LIMIT 1` without `FOR UPDATE SKIP LOCKED` | Multiple workers grab and execute the exact same job | Always dequeue via `FOR UPDATE SKIP LOCKED` |
| Leaving `completed` jobs in the table forever | Index bloat degrades dequeue latency | Archive or `DELETE` completed jobs on a rolling retention schedule |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
