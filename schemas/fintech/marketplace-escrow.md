---
slug: marketplace-escrow
title: "Marketplace Escrow & Split Payouts"
category: fintech
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Hold buyer funds in escrow, split platform fees and seller payouts atomically, and track disputes/refunds."
tags: [marketplace, escrow, payouts, stripe-connect, fintech]
---

# Marketplace Escrow & Split Payouts (`SCHEMA.md`)

> Hold buyer funds in escrow, split platform fees and seller payouts atomically, and track disputes/refunds.

## Production DDL

```sql
CREATE TABLE escrow_holds (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id          UUID NOT NULL UNIQUE,
  buyer_id          UUID NOT NULL,
  currency          CHAR(3) NOT NULL,
  gross_minor       BIGINT NOT NULL CHECK (gross_minor > 0),
  platform_fee_minor BIGINT NOT NULL CHECK (platform_fee_minor >= 0),
  released_minor    BIGINT NOT NULL DEFAULT 0 CHECK (released_minor >= 0),
  refunded_minor    BIGINT NOT NULL DEFAULT 0 CHECK (refunded_minor >= 0),
  status            TEXT NOT NULL CHECK (status IN ('held', 'partially_released', 'released', 'disputed', 'refunded')),
  release_after     TIMESTAMPTZ NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (released_minor + refunded_minor <= gross_minor)
);

CREATE TABLE payout_splits (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  escrow_id         UUID NOT NULL REFERENCES escrow_holds(id) ON DELETE RESTRICT,
  seller_id         UUID NOT NULL,
  amount_minor      BIGINT NOT NULL CHECK (amount_minor > 0),
  idempotency_key   TEXT NOT NULL UNIQUE,
  provider_transfer_id TEXT UNIQUE,
  status            TEXT NOT NULL CHECK (status IN ('queued', 'in_flight', 'paid', 'failed')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

## Required Indexes

```sql
CREATE INDEX idx_escrow_releasable ON escrow_holds (release_after) WHERE status = 'held';
CREATE INDEX idx_payout_splits_seller ON payout_splits (seller_id, created_at DESC);
CREATE INDEX idx_payout_splits_queued ON payout_splits (status, created_at) WHERE status IN ('queued', 'failed');
```

## Concurrency & Integrity Invariants

1. Enforce `CHECK (released_minor + refunded_minor <= gross_minor)` at the database level so partial refunds + releases can never exceed captured funds.
2. Transition `payout_splits.status` from `queued` → `in_flight` in a DB transaction **before** calling Stripe/Adyen transfer APIs using the stored `idempotency_key`.
3. Freeze automatic release jobs whenever `status = 'disputed'` via the partial index predicate.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Calling Stripe transfer inside an open DB transaction | Timeouts leave money sent while DB rolls back | Mark `in_flight` + commit, call provider with `idempotency_key`, then finalize |
| Single boolean `is_paid` on orders | Cannot represent partial refunds or multi-seller splits | Separate `escrow_holds` and `payout_splits` with cumulative CHECK |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
