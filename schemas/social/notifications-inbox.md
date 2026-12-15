---
slug: notifications-inbox
title: "Multi-Channel Notification Inbox & Preferences"
category: social
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Aggregated in-app inbox with per-category mute preferences, dedupe keys, and unread counter efficiency."
tags: [notifications, inbox, social, preferences]
---

# Multi-Channel Notification Inbox & Preferences (`SCHEMA.md`)

> Aggregated in-app inbox with per-category mute preferences, dedupe keys, and unread counter efficiency.

## Production DDL

```sql
CREATE TABLE notifications (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  recipient_id    UUID NOT NULL,
  category        TEXT NOT NULL,
  group_key       TEXT,
  actor_count     INT NOT NULL DEFAULT 1,
  payload         JSONB NOT NULL,
  read_at         TIMESTAMPTZ,
  archived_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE notification_preferences (
  user_id         UUID NOT NULL,
  category        TEXT NOT NULL,
  in_app          BOOLEAN NOT NULL DEFAULT TRUE,
  email           BOOLEAN NOT NULL DEFAULT TRUE,
  push            BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (user_id, category)
);
```

## Required Indexes

```sql
CREATE INDEX idx_notifications_unread ON notifications (recipient_id, id DESC) WHERE read_at IS NULL AND archived_at IS NULL;
CREATE UNIQUE INDEX idx_notifications_group_unread ON notifications (recipient_id, group_key) WHERE group_key IS NOT NULL AND read_at IS NULL;
```

## Concurrency & Integrity Invariants

1. Collapse noisy burst events ('Alice and 14 others liked your post') via `ON CONFLICT (recipient_id, group_key) WHERE read_at IS NULL DO UPDATE SET actor_count = actor_count + 1`.
2. Keep unread badge queries fast via the partial index `WHERE read_at IS NULL AND archived_at IS NULL`.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Inserting 500 individual rows when a post goes viral | Spams user inbox and bloats notifications table | Coalesce unread notifications with a partial unique `group_key` |
| No partial index on `read_at IS NULL` | Unread badge count scans years of read history | Create partial index filtered strictly to unread rows |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
