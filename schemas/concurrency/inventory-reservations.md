---
slug: inventory-reservations
title: "Flash-Sale Inventory Reservation Without Overselling"
category: concurrency
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Atomic stock reservations with TTL expiration so flash-sale concurrency never sells negative inventory."
tags: [inventory, ecommerce, concurrency, stock]
---

# Flash-Sale Inventory Reservation Without Overselling (`SCHEMA.md`)

> Atomic stock reservations with TTL expiration so flash-sale concurrency never sells negative inventory.

## Production DDL

```sql
CREATE TABLE sku_inventory (
  sku_id          UUID PRIMARY KEY,
  on_hand         INT NOT NULL CHECK (on_hand >= 0),
  reserved        INT NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (reserved <= on_hand)
);

CREATE TABLE inventory_holds (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku_id          UUID NOT NULL REFERENCES sku_inventory(sku_id) ON DELETE RESTRICT,
  checkout_id     UUID NOT NULL,
  quantity        INT NOT NULL CHECK (quantity > 0),
  status          TEXT NOT NULL CHECK (status IN ('active', 'committed', 'released', 'expired')),
  expires_at      TIMESTAMPTZ NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (sku_id, checkout_id)
);
```

## Required Indexes

```sql
CREATE INDEX idx_inventory_holds_expiring ON inventory_holds (expires_at) WHERE status = 'active';
CREATE INDEX idx_inventory_holds_checkout ON inventory_holds (checkout_id);
```

## Concurrency & Integrity Invariants

1. Reserve stock with a single atomic conditional update: `UPDATE sku_inventory SET reserved = reserved + $qty WHERE sku_id = $1 AND (on_hand - reserved) >= $qty RETURNING *`.
2. Never allow negative available stock—let `CHECK (reserved <= on_hand)` backstop every code path.
3. Sweep expired holds in bounded batches (`FOR UPDATE SKIP LOCKED`) decrementing `reserved` only when transitioning `active → expired`.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Read `stock`, check `if stock >= qty`, then `UPDATE` | 100 concurrent buyers oversell the last 1 item | Use single-statement conditional `UPDATE ... WHERE on_hand - reserved >= $qty` |
| Never releasing abandoned cart holds | Inventory permanently disappears | Store `expires_at` + partial index + idempotent sweeper |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
