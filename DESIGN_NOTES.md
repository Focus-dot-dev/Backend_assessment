# Design Notes

## Section 3 — System Design

### 1. Scaling leave submissions (Friday 4pm spike)

- **Horizontal scale:** stateless API instances behind a load balancer; connection pooling (PgBouncer equivalent / Prisma pool limits) to protect MySQL.
- **Async where possible:** validate synchronously, defer non-critical work (notifications, analytics) to a queue.
- **Rate limiting** per tenant to prevent abuse; return 429 with `Retry-After`.
- **Read replicas** for list/balance queries if read-heavy; writes stay on primary.
- **Measure:** p50/p95/p99 latency, error rate, DB connections, queue depth, CPU/memory per instance, submissions per tenant per minute.

### 2. Duplicate event processing

- Publish via **transactional outbox**: insert outbox row in same DB transaction as approval.
- Consumers use **idempotent handlers** keyed by `eventId` or `(aggregateId, eventType, version)`.
- Store processed event IDs in a table with a **unique constraint**; skip duplicates.
- Prefer **at-least-once delivery** + idempotent consumers over exactly-once on the broker.

### 3. Audit logging without slowing the API

- Append-only `audit_log` table: `entityType`, `entityId`, `action`, `actorId`, `before`, `after`, `timestamp`.
- Write audit row **inside the same transaction** as the state change (minimal extra round trip).
- For high volume, stream to append-only storage (S3 + Athena) or a dedicated audit service asynchronously—but compliance may require synchronous durable write; batch inserts if needed.
- Never update/delete audit rows.

### 4. Sync vs async balance deduction

| Sync (in API) | Async (worker) |
|---------------|----------------|
| Immediate consistency | Eventual consistency |
| Simpler mental model | Risk of double-processing |
| Blocks on DB | Better peak throughput |

**Choice:** **Synchronous** inside approve transaction for HR/payroll-adjacent data. Users expect balance to update immediately after approval. Async is better for notifications, not for financial-adjacent state.

### 5. Monolith vs microservice

**Keep in monolith** until: team boundaries, independent deploy cadence, or scale characteristics diverge (e.g. leave spikes don't affect payroll). Split when leave has stable API boundaries and dedicated ownership.

**Split too early risks:** distributed transactions, duplicated auth/tenant logic, harder debugging, event schema churn.

**Multi-step approval extension:** add `approval_steps` table with `stepOrder`, `approverRole`, `status`; request stays PENDING until all steps complete.

**Tenant isolation in production:** `tenantId` on every row, enforced in repository layer + DB RLS or mandatory `WHERE tenant_id = ?`, integration tests per tenant.

---

## Section 4 — Product & Engineering Judgment

### Scenario A — The Quick Win

**Risks of flipping status to PENDING:** balance already deducted stays wrong; payroll may have consumed APPROVED event; audit trail broken; re-approval could double-deduct without compensating logic; demo client sees fake behavior that won't ship.

**Recommendation:** Push back on status-only flip. Explain 2-week estimate covers data integrity.

**Ship for demo:** Read-only "cancel request" UI mock, or a **soft-cancel** flag that hides from calendar but keeps APPROVED record—or manual SQL/script in staging only with clear "demo mode" banner.

**Refuse to ship:** Production `status = PENDING` reset without balance restoration, audit, and idempotent reversal flow.

### Scenario B — Consistency vs Performance

**Tradeoffs:** 80ms DB read is accurate; 5ms Redis may show stale balance for up to 60s after approval—bad when user approves then immediately submits more leave.

**Recommendation:** **Read from DB** for balance on submit/approve paths; optional short-TTL cache for dashboard aggregates, not authoritative balance.

**Mitigation:** Cache invalidation on approve/reject; expose `balanceAsOf` timestamp in API; use read-through cache with invalidation rather than blind 60s TTL for user-specific balance.
