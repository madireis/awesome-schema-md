---
slug: double-entry-ledger
title: "Stripe-Style Double-Entry Ledger"
category: fintech
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Immutable append-only financial ledger with balanced postings, integer minor units, and idempotent transfers."
tags: [fintech, ledger, payments, stripe, accounting, acid]
---

# Stripe-Style Double-Entry Ledger (`SCHEMA.md`)

> Immutable append-only financial ledger with balanced postings, integer minor units, and idempotent transfers.

## Production DDL

```sql
CREATE TABLE ledger_accounts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  code            TEXT NOT NULL,
  currency        CHAR(3) NOT NULL CHECK (currency = UPPER(currency)),
  normal_balance  TEXT NOT NULL CHECK (normal_balance IN ('debit', 'credit')),
  allow_negative  BOOLEAN NOT NULL DEFAULT FALSE,
  balance_minor   BIGINT NOT NULL DEFAULT 0,
  version         BIGINT NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code, currency)
);

CREATE TABLE ledger_transactions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  idempotency_key TEXT NOT NULL,
  reference_type  TEXT NOT NULL,
  reference_id    TEXT NOT NULL,
  status          TEXT NOT NULL CHECK (status IN ('pending', 'posted', 'voided')),
  metadata        JSONB NOT NULL DEFAULT '{}',
  posted_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, idempotency_key)
);

CREATE TABLE ledger_entries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id  UUID NOT NULL REFERENCES ledger_transactions(id) ON DELETE RESTRICT,
  account_id      UUID NOT NULL REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
  direction       TEXT NOT NULL CHECK (direction IN ('debit', 'credit')),
  amount_minor    BIGINT NOT NULL CHECK (amount_minor > 0),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

## Required Indexes

```sql
CREATE INDEX idx_ledger_entries_account_time ON ledger_entries (account_id, created_at DESC);
CREATE INDEX idx_ledger_entries_tx ON ledger_entries (transaction_id);
CREATE INDEX idx_ledger_tx_ref ON ledger_transactions (tenant_id, reference_type, reference_id);
```

## Concurrency & Integrity Invariants

1. Always store money in **BIGINT minor units** (cents/satoshis)—never `FLOAT`, `DOUBLE`, or unscaled `NUMERIC` without currency.
2. Acquire row locks on `ledger_accounts` in deterministic `ORDER BY id ASC` via `SELECT ... FOR UPDATE` before posting to prevent A→B / B→A deadlocks.
3. Every transaction must sum to zero (`SUM(debits) = SUM(credits)`) inside a single ACID transaction before commit.
4. Never `UPDATE` or `DELETE` posted rows in `ledger_entries`—issue a reversing entry referencing the original transaction.
5. Require a unique `(tenant_id, idempotency_key)` so retried network/webhook calls return the existing transaction instead of double-charging.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Storing balances as `FLOAT` or `DECIMAL` without currency | Rounding drift (0.1 + 0.2) and cross-currency math corruption | Use `BIGINT amount_minor` + explicit `CHAR(3) currency` |
| Updating `users.balance = balance - 100` directly | Lost audit trail and race-condition overdrafts | Append balanced `ledger_entries` + lock accounts ordered by `id` |
| Omitting `idempotency_key` unique constraint | Webhook retries duplicate payouts | `UNIQUE (tenant_id, idempotency_key)` + `ON CONFLICT DO NOTHING` |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
