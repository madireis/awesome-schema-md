---
slug: discord-realtime-chat
title: "Discord-Style Channels, Threads & Unread Cursors"
category: social
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Scalable chat schema using time-ordered message IDs and O(1) per-channel read cursors instead of per-message read rows."
tags: [chat, discord, realtime, messaging, cursors]
---

# Discord-Style Channels, Threads & Unread Cursors (`SCHEMA.md`)

> Scalable chat schema using time-ordered message IDs and O(1) per-channel read cursors instead of per-message read rows.

## Production DDL

```sql
CREATE TABLE chat_channels (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id    UUID NOT NULL,
  slug            TEXT NOT NULL,
  kind            TEXT NOT NULL CHECK (kind IN ('public', 'private', 'dm', 'thread')),
  last_message_seq BIGINT NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, slug)
);

CREATE TABLE chat_messages (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  channel_id      UUID NOT NULL REFERENCES chat_channels(id) ON DELETE CASCADE,
  channel_seq     BIGINT NOT NULL,
  author_id       UUID NOT NULL,
  body            TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 8000),
  edited_at       TIMESTAMPTZ,
  deleted_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (channel_id, channel_seq)
);

CREATE TABLE channel_read_cursors (
  channel_id      UUID NOT NULL REFERENCES chat_channels(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL,
  last_read_seq   BIGINT NOT NULL DEFAULT 0,
  mention_count   INT NOT NULL DEFAULT 0 CHECK (mention_count >= 0),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, channel_id)
);
```

## Required Indexes

```sql
CREATE INDEX idx_messages_channel_seq ON chat_messages (channel_id, channel_seq DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_channels_workspace ON chat_channels (workspace_id);
```

## Concurrency & Integrity Invariants

1. Compute unread count in O(1) as `GREATEST(0, c.last_message_seq - COALESCE(r.last_read_seq, 0))`—never create a `(message_id, user_id)` read-receipt row per viewer!
2. Use cursor pagination (`WHERE channel_seq < $before ORDER BY channel_seq DESC LIMIT 50`), never `OFFSET`.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Creating a `message_reads(message_id, user_id)` join table | 1M messages × 1,000 members = 1 billion rows | Store 1 cursor row per `(user_id, channel_id)` with `last_read_seq` |
| Using `OFFSET 10000` for infinite scroll | Progressively slower page loads | Keyset paginate on `(channel_id, channel_seq DESC)` |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
