---
slug: orders-state-machine
title: "E-Commerce Orders, Line Snapshots & Immutable History"
category: commerce
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Price-snapshotted order lines so future catalog edits never corrupt historical invoices or tax totals."
tags: [ecommerce, orders, invoices, state-machine]
---

# E-Commerce Orders, Line Snapshots & Immutable History (`SCHEMA.md`)

> Price-snapshotted order lines so future catalog edits never corrupt historical invoices or tax totals.

## Production DDL

```sql
CREATE TABLE orders (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id     UUID NOT NULL,
  currency        CHAR(3) NOT NULL,
  subtotal_minor  BIGINT NOT NULL CHECK (subtotal_minor >= 0),
  tax_minor       BIGINT NOT NULL CHECK (tax_minor >= 0),
  shipping_minor  BIGINT NOT NULL CHECK (shipping_minor >= 0),
  total_minor     BIGINT GENERATED ALWAYS AS (subtotal_minor + tax_minor + shipping_minor) STORED,
  status          TEXT NOT NULL CHECK (status IN ('draft', 'pending_payment', 'paid', 'fulfilled', 'canceled', 'refunded')),
  shipping_snapshot JSONB NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE order_items (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id      UUID,
  sku_snapshot    TEXT NOT NULL,
  title_snapshot  TEXT NOT NULL,
  unit_price_minor BIGINT NOT NULL CHECK (unit_price_minor >= 0),
  quantity        INT NOT NULL CHECK (quantity > 0)
);
```

## Required Indexes

```sql
CREATE INDEX idx_orders_customer_time ON orders (customer_id, created_at DESC);
CREATE INDEX idx_orders_status ON orders (status, created_at DESC) WHERE status IN ('pending_payment', 'paid');
CREATE INDEX idx_order_items_order ON order_items (order_id);
```

## Concurrency & Integrity Invariants

1. Snapshot SKU, product title, unit price, and shipping address onto `order_items` / `orders` at checkout—never `JOIN products.price` for past receipts.
2. Use `GENERATED ALWAYS AS (...) STORED` for `total_minor` so line totals and grand totals can never drift out of sync.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Joining live `products.price` when rendering past orders | Price updates silently alter historical invoices | Snapshot `unit_price_minor`, `title_snapshot`, and `shipping_snapshot` |
| Deleting `products` cascading into `order_items` | Destroys tax and accounting records | Keep `product_id` nullable with `ON DELETE SET NULL` + snapshots |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
