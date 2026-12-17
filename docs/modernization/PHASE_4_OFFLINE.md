# Phase 4 — Controlled Offline (progress)

## Implemented locally

- The cash-payment outbox still uses the existing IndexedDB database/store and keyPath, retaining compatibility with queued entries already stored by the application.
- Automatic replay now requires the currently active session context to match the queued item's tenant, station, and account email. A queued payment is not replayed under a different tenant/station/account; unmatched items remain stored and pending.
- The replay request uses the active context for tenant/station and account email while retaining the original idempotency key and queued payload. Backend authentication remains responsible for actual identity and permissions.
- Pending entries and unresolved conflicts no longer expire automatically. Only server-acknowledged `SYNCED` entries retain the existing 24-hour cleanup policy. Conflict deletion remains explicit user action.
- Added regression coverage for tenant, station, and account mismatch isolation.

## Important limitations / remaining gates

- The current frontend auth session has no verified immutable subject/user ID. Email is only an interim local consistency check, not an authorization credential; it is mutable and cannot satisfy the final identity-preservation requirement. Before production offline replay, connect this queue to a verified backend identity/membership contract and persist/compare the immutable subject ID.
- PostgreSQL-backed idempotency and transaction semantics are not implemented or live-verified here. A client-generated key alone does not guarantee server-side exactly-once effects. Do not enable the queue against the Node backend until its write route uses a durable unique idempotency record in the same transaction as the financial mutation and defines replay responses.
- Existing legacy queue records can lack a trustworthy user identity. They are not migrated to another account; they only replay when tenant, station, and account-email context matches. A reviewed quarantine/recovery UX remains needed for invalid/legacy items.
- Browser multi-tab synchronization still relies on the existing in-module single-flight guard; cross-tab locking/leases and crash recovery need a dedicated implementation/test before claiming full multi-tab safety.
- No production or Neon database was accessed, and no schema migration was generated or applied.

## Validation required before closing Phase 4

1. Define immutable verified user subject in the app session contract; enforce same subject, tenant, and station on every replay.
2. Implement durable PostgreSQL idempotency with transactionally coupled cash/ledger writes, retries, and conflict responses, after legacy DDL reconciliation.
3. Add cross-tab coordination, migration tests with representative old IndexedDB records, crash/restart and offline-to-online browser tests, and conflict recovery tests.
4. Verify no pending/conflicted item is silently discarded or reassigned across accounts, and test at least two accounts plus tenant/station boundary cases.
