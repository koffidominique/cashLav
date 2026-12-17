# Phase 5 — Go retirement gate (blocked; audit only)

## Decision

**Do not remove Go yet.** This phase is a gated retirement, not a cleanup task. The ERP source of truth and its financial history must remain intact, and Go remains the only implemented business API for much of the existing application. Phase 3 auth/RBAC is still partial and Phase 4 offline is still partial; the Node service does not yet provide domain parity.

## Repository audit (2026-12-17)

- 23 tracked `.go` files: 20 under `backend-go/` and 3 root-level migration/connection utilities.
- Two Go modules/manifests are tracked (`go.mod` and `backend-go/go.mod`) with corresponding dependency locks.
- GitHub Actions still runs Go vet, tests and build for `backend-go/`.
- The modernization API inventory records 91 legacy Go route registrations; business routes have not yet been ported to Node.
- Node backend currently contains foundation/auth infrastructure only; no production ERP business route parity has been demonstrated.
- Go is not installed in this workspace (`go version` returned command not found), so Go tests could not be executed in this phase.
- Phase 4 remains incomplete: no immutable verified user-subject in the frontend session, no durable PostgreSQL idempotency, and no cross-tab locking.

## Required sign-offs (all must be checked before removal)

- [ ] Complete the feature-by-feature parity matrix with verified Node contracts and tests for all ERP routes, including financial ledger/history.
- [ ] Demonstrate Node RBAC and tenant/station isolation on every migrated business route using verified memberships.
- [ ] Complete Phase 4 identity-preserving offline sync, PostgreSQL transactional idempotency, conflict/recovery and multi-tab tests.
- [ ] Run full regression and data-preservation tests against an authorized restored development database; no production changes as a substitute.
- [ ] Migrate root and backend Go operational scripts, migrations, deployment steps and CI requirements to reviewed Node equivalents.
- [ ] Obtain explicit review/sign-off that no Go-only behavior, stored data, financial history, or operational procedure is required.

## Safe process after the gate

1. Keep Go and Node running in parallel; compare responses and financial effects on a restored non-production snapshot.
2. Complete additive compatibility changes and verify them before any traffic cutover.
3. Switch one tested domain at a time with rollback available; preserve historical rows and audit trails.
4. Only after all sign-offs, remove Go source/manifests/workflows in a dedicated reviewed change, then prove Node-only CI/build/deployment from a clean checkout.

No Go source, migration, database, or production configuration was changed during this audit.
