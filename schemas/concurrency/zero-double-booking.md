---
slug: zero-double-booking
title: "Zero-Double-Booking Reservations & Calendars"
category: concurrency
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Database-enforced non-overlapping time ranges using PostgreSQL EXCLUDE USING gist constraints."
tags: [booking, reservations, calendar, concurrency, gist]
---

# Zero-Double-Booking Reservations & Calendars (`SCHEMA.md`)

> Database-enforced non-overlapping time ranges using PostgreSQL EXCLUDE USING gist constraints.

## Production DDL

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE bookable_resources (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  name        TEXT NOT NULL,
  timezone    TEXT NOT NULL DEFAULT 'UTC'
);

CREATE TABLE reservations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id UUID NOT NULL REFERENCES bookable_resources(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL,
  slot        TSTZRANGE NOT NULL CHECK (NOT isempty(slot) AND lower_inc(slot) AND NOT upper_inc(slot)),
  status      TEXT NOT NULL CHECK (status IN ('held', 'confirmed', 'canceled')),
  hold_expires_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT no_overlapping_active_slots
    EXCLUDE USING gist (
      resource_id WITH =,
      slot WITH &&
    ) WHERE (status IN ('held', 'confirmed'))
);
```

## Required Indexes

```sql
CREATE INDEX idx_reservations_customer ON reservations (customer_id, created_at DESC);
CREATE INDEX idx_reservations_expired_holds ON reservations (hold_expires_at) WHERE status = 'held';
```

## Concurrency & Integrity Invariants

1. Use half-open `[start, end)` `TSTZRANGE` intervals so back-to-back bookings (10:00–11:00 and 11:00–12:00) do NOT collide.
2. Let PostgreSQL's `EXCLUDE USING gist` constraint guarantee zero double-bookings under concurrent requests—app-level `SELECT COUNT(*)` checks always fail under race conditions.
3. Map SQLSTATE `23P01` (`exclusion_violation`) cleanly to HTTP `409 Conflict`.

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Checking availability with `SELECT` then `INSERT` | Two simultaneous clicks both pass `SELECT` and double-book | Enforce `EXCLUDE USING gist (resource_id WITH =, slot WITH &&)` |
| Storing naive `start_time` / `end_time` without range exclusion | Off-by-one boundary bugs and timezone drift | Use half-open `TSTZRANGE` + explicit `resource.timezone` |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
