---
slug: agent-memory-sessions
title: "AI Agent Session Tree, Tool Receipts & Memory Facts"
category: ai-search
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Branchable conversation tree with immutable tool-call audit logs and structured cross-session memory."
tags: [ai-agents, memory, llm, sessions, observability]
---

# AI Agent Session Tree, Tool Receipts & Memory Facts (`SCHEMA.md`)

> Branchable conversation tree with immutable tool-call audit logs and structured cross-session memory.

## Production DDL

```sql
CREATE TABLE agent_sessions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  user_id         UUID NOT NULL,
  model_name      TEXT NOT NULL,
  input_tokens    BIGINT NOT NULL DEFAULT 0,
  output_tokens   BIGINT NOT NULL DEFAULT 0,
  cost_micros     BIGINT NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE agent_turns (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id      UUID NOT NULL REFERENCES agent_sessions(id) ON DELETE CASCADE,
  parent_turn_id  UUID REFERENCES agent_turns(id) ON DELETE SET NULL,
  role            TEXT NOT NULL CHECK (role IN ('system', 'user', 'assistant', 'tool')),
  content         JSONB NOT NULL,
  token_count     INT NOT NULL DEFAULT 0,
  latency_ms      INT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE agent_memories (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  user_id         UUID NOT NULL,
  kind            TEXT NOT NULL CHECK (kind IN ('preference', 'fact', 'constraint', 'episodic')),
  statement       TEXT NOT NULL,
  confidence      REAL NOT NULL DEFAULT 0.8 CHECK (confidence BETWEEN 0.0 AND 1.0),
  superseded_by   UUID REFERENCES agent_memories(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

## Required Indexes

```sql
CREATE INDEX idx_turns_session_time ON agent_turns (session_id, created_at ASC);
CREATE INDEX idx_memories_active ON agent_memories (tenant_id, user_id, kind) WHERE superseded_by IS NULL;
```

## Concurrency & Integrity Invariants

1. Model turns with `parent_turn_id` to support branching/rewinding without destroying history.
2. Never hard-delete outdated memories—set `superseded_by` to preserve provenance while keeping active recall fast via the partial index.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Storing the entire chat transcript in one giant JSONB array column | Every new turn rewrites megabytes of JSONB and causes lock conflicts | Normalize into append-only `agent_turns` rows with `parent_turn_id` |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
