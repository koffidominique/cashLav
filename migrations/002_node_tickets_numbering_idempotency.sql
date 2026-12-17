-- Migration 002: Node backend ticket numbering + durable idempotency.
-- Expand-and-contract: additive only, no existing column or row is touched.
-- Required by backend-node/src/modules/tickets/tickets-service-tx.ts.

-- Per-tenant serialized ticket counter (row-locked via UPSERT in the same
-- transaction as the ticket insert, replacing the race-prone COUNT(*)).
CREATE TABLE IF NOT EXISTS tenant_ticket_counters (
    tenant_id   UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    last_number BIGINT NOT NULL DEFAULT 0 CHECK (last_number >= 0),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Append-only durable idempotency store for critical mutations.
-- response_status = 0 means "claim registered, response not yet committed";
-- replays against a pending claim within the window are rejected as a
-- conflict rather than duplicated.
CREATE TABLE IF NOT EXISTS idempotency_keys (
    key             VARCHAR(128) PRIMARY KEY,
    tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    request_hash    VARCHAR(100) NOT NULL,
    response_status INTEGER NOT NULL DEFAULT 0,
    response_body   JSONB,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_idempotency_keys_tenant
    ON idempotency_keys (tenant_id, request_hash, created_at);

-- Optional but recommended before exposing the route to the frontend:
-- unique ticket numbering per tenant as a database-level safety net.
-- commented out until historical duplicates, if any, are audited:
-- CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS uq_wash_tickets_number
--     ON wash_tickets (tenant_id, ticket_number);
