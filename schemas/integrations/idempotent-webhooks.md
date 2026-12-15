---
slug: idempotent-webhooks
title: "Outbound & Inbound Idempotent Webhook Engine"
category: integrations
engines: [PostgreSQL 16+, SQLite 3.45+ (adapted)]
difficulty: production
summary: "Reliable webhook ingestion deduplication and outbound delivery with exponential backoff, signing secrets, and circuit breaking."
tags: [webhooks, idempotency, integrations, reliability]
---

# Outbound & Inbound Idempotent Webhook Engine (`SCHEMA.md`)

> Reliable webhook ingestion deduplication and outbound delivery with exponential backoff, signing secrets, and circuit breaking.

## Production DDL

```sql
CREATE TABLE webhook_endpoints (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  url             TEXT NOT NULL CHECK (url ~ '^https://'),
  signing_secret  TEXT NOT NULL,
  event_types     TEXT[] NOT NULL,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  consecutive_failures INT NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE webhook_deliveries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint_id     UUID NOT NULL REFERENCES webhook_endpoints(id) ON DELETE CASCADE,
  event_id        UUID NOT NULL,
  event_type      TEXT NOT NULL,
  payload         JSONB NOT NULL,
  status          TEXT NOT NULL CHECK (status IN ('pending', 'delivered', 'failed', 'exhausted')),
  attempt_count   SMALLINT NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_status_code SMALLINT,
  last_response_ms INT,
  UNIQUE (endpoint_id, event_id)
);

CREATE TABLE inbound_webhook_receipts (
  provider        TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  received_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at    TIMESTAMPTZ,
  PRIMARY KEY (provider, provider_event_id)
);
```

## Required Indexes

```sql
CREATE INDEX idx_webhook_deliveries_due ON webhook_deliveries (next_attempt_at)
  WHERE status IN ('pending', 'failed');
CREATE INDEX idx_webhook_endpoints_tenant ON webhook_endpoints (tenant_id) WHERE is_active = TRUE;
```

## Concurrency & Integrity Invariants

1. Record `(provider, provider_event_id)` in `inbound_webhook_receipts` with `ON CONFLICT DO NOTHING` before running side effects.
2. Always enforce `https://` on outbound endpoints and validate resolved IPs against private RFC1918/metadata CIDR blocks in app code (SSRF defense).
3. Auto-disable noisy dead endpoints once `consecutive_failures >= 20` (circuit breaker).

## What Coding Agents Get Wrong

| Naive Agent Mistake | Production Failure Mode | Production Fix in This Schema |
| :--- | :--- | :--- |
| Sending HTTP webhooks synchronously inside user requests | Slow customer servers hang your API threads | Enqueue into `webhook_deliveries` and deliver asynchronously |
| Processing Stripe/GitHub webhooks without storing event ID | Duplicate deliveries trigger duplicate emails/credits | Gate on `inbound_webhook_receipts (provider, provider_event_id)` PK |

## Zero-Downtime Migration Rules

1. **Expand-then-contract:** Add new nullable columns first, backfill in bounded batches (e.g., 5,000 rows), then attach `NOT NULL` via `CHECK (...) NOT VALID` + `VALIDATE CONSTRAINT` to avoid long `ACCESS EXCLUSIVE` table locks.
2. **Always build indexes concurrently:** Use `CREATE INDEX CONCURRENTLY` in production migrations outside explicit transaction blocks.
3. **Set lock timeouts:** Run every DDL migration with `SET lock_timeout = '3s'; SET statement_timeout = '30s';` so a blocked migration fails safely instead of queuing every live app query behind it.
