---
slug: social-graph-feeds
title: "Follow Graph & Keyset-Paginated Activity Feed"
category: social
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Asymmetric follow/block graph enforcing block visibility rules with fast cursor pagination."
tags: [social, follows, feed, graph]
---

# Follow Graph & Keyset-Paginated Activity Feed (`SCHEMA.md`)

> Asymmetric follow/block graph enforcing block visibility rules with fast cursor pagination.

## Production DDL

```sql
CREATE TABLE user_follows (
  follower_id     UUID NOT NULL,
  followee_id     UUID NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, followee_id),
  CHECK (follower_id <> followee_id)
);

CREATE TABLE user_blocks (
  blocker_id      UUID NOT NULL,
  blocked_id      UUID NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

CREATE TABLE feed_posts (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  author_id       UUID NOT NULL,
  visibility      TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'followers', 'private')),
  body            TEXT NOT NULL CHECK (length(body) <= 10000),
  deleted_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

## Required Indexes

```sql
CREATE INDEX idx_follows_followee ON user_follows (followee_id, created_at DESC);
CREATE INDEX idx_posts_author_id ON feed_posts (author_id, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_blocks_blocked ON user_blocks (blocked_id, blocker_id);
```

## Concurrency & Integrity Invariants

1. Prevent self-follows and self-blocks directly with `CHECK (follower_id <> followee_id)`.
2. Index BOTH `(follower_id, followee_id)` (PK) and `(followee_id, created_at DESC)` so both 'Following' and 'Followers' lists use index-only scans.
3. Always filter out mutual blocks (`NOT EXISTS` on `user_blocks`) in feed and mention queries.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Only indexing `follower_id` | Follower count / list queries do full table scans | Add reverse composite index `(followee_id, created_at DESC)` |
| Forgetting bidirectional block checks | Blocked users still appear in replies/feeds | Check both `(viewer, author)` and `(author, viewer)` in `user_blocks` |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
