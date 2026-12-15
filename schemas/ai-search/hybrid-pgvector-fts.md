---
slug: hybrid-pgvector-fts
title: "Hybrid Vector + Full-Text Search (RRF)"
category: ai-search
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Combine exact BM25/tsvector keyword recall with semantic pgvector cosine similarity in one PostgreSQL database."
tags: [ai, rag, pgvector, fts, search, hybrid-search]
---

# Hybrid Vector + Full-Text Search (RRF) (`SCHEMA.md`)

> Combine exact BM25/tsvector keyword recall with semantic pgvector cosine similarity in one PostgreSQL database.

## Production DDL

```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE knowledge_chunks (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  source_id       UUID NOT NULL,
  chunk_index     INT NOT NULL CHECK (chunk_index >= 0),
  content         TEXT NOT NULL,
  content_tsv     TSVECTOR GENERATED ALWAYS AS (to_tsvector('english', content)) STORED,
  embedding       VECTOR(1536) NOT NULL,
  metadata        JSONB NOT NULL DEFAULT '{}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (source_id, chunk_index)
);
```

## Required Indexes

```sql
CREATE INDEX idx_chunks_tenant_source ON knowledge_chunks (tenant_id, source_id);
CREATE INDEX idx_chunks_fts ON knowledge_chunks USING GIN (content_tsv);
CREATE INDEX idx_chunks_vec_hnsw ON knowledge_chunks USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64);
```

## Concurrency & Integrity Invariants

1. Always combine lexical (`tsvector`) and semantic (`embedding <=> $q`) top-K candidates via **Reciprocal Rank Fusion (RRF)**—pure vector search misses exact SKUs, error codes, and function names.
2. Always scope queries by `tenant_id` (and enforce RLS) so RAG retrieval can never leak another tenant's private chunks.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Pure vector search with no keyword index | Fails catastrophically on exact IDs like `ERR_4092` or variable names | Add `GENERATED ALWAYS` `tsvector` + GIN index + RRF merge |
| Storing embeddings without `source_id` + `chunk_index` | Re-indexing a document leaves stale duplicate chunks forever | `UNIQUE (source_id, chunk_index)` + transactional replace on re-index |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
