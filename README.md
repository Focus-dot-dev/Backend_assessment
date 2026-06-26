# PeopleFlow Leave API — Backend Take-Home

Leave Request & Approval API for the Snapnet mid-level backend assessment.

**Stack:** Node.js, TypeScript, Express, Prisma, **MySQL 8**

## Why MySQL?

PostgreSQL is preferred in the brief, but MySQL is a strong fit here: employees, leave requests, and balances are relational; we need transactions for approve/idempotency; MySQL 8 supports row-level locking and conditional updates. No Postgres-specific features are required for this slice.

## Prerequisites

- Node.js 20+
- MySQL 8 running locally (database: `peopleflow`)

## Quick start (reviewer commands)

```bash
npm install
npm run migrate
npm test
npm run dev
```

After `npm run migrate`, seed data: `npm run seed` (or use `npm run setup` for migrate + seed in one step).

## Setup

1. **Clone and install**

```bash
npm install
```

2. **Configure environment**

Copy `.env.example` to `.env` and set your MySQL password:

```powershell
copy .env.example .env
```

```env
DATABASE_URL="mysql://root:YOUR_PASSWORD@localhost:3306/peopleflow"
PORT=3000
DEFAULT_TENANT_ID=tenant-001
```

3. **Run migrations and seed**

```bash
npm run migrate
npm run seed
```

Or use the combined setup script (for reviewers / CI):

```bash
npm run setup
```

`npm run setup` runs `prisma generate`, `prisma migrate deploy`, and `prisma db seed`.

4. **Start the server**

```bash
npm run dev
```

Server runs at `http://localhost:3000`.

5. **Run tests**

```bash
npm test
```

## Technical requirements checklist

| Requirement | Status | Where |
|-------------|--------|-------|
| Database migration / setup | Done | `prisma/migrations/`, `npm run migrate`, `npm run setup` |
| Seed data (≥2 employees) | Done | `prisma/seed.ts` — Alice (14 days), Bob (10 days) |
| Input validation + clear errors | Done | Zod in `leave-requests.schema.ts` + `middleware/validate.ts`; `{ error: { code, message } }` |
| Proper HTTP status codes | Done | 201 submit, 200 reads/actions, 400/403/404/409/422 per rule — see `src/utils/errors.ts` |
| Graceful error handling | Done | `src/middleware/error-handler.ts` + `AppError` hierarchy |
| No stack traces to clients | Done | Error handler returns generic 500; tests assert no `stack` field |
| ≥4 meaningful tests | Done | 10 tests in `test/leave-requests.test.ts` — run with `npm test` |

## Tenant handling

Single-tenant for this assessment. Pass `X-Tenant-Id: tenant-001` or omit it (defaults to `tenant-001`).

## API endpoints

### Submit leave — `POST /leave-requests`

```json
{
  "employeeId": "emp-alice-001",
  "leaveType": "ANNUAL",
  "startDate": "2026-07-01",
  "endDate": "2026-07-05",
  "reason": "optional for annual"
}
```

### Approve — `POST /leave-requests/:id/approve`

Headers: `X-Approver-Id`, `X-Approver-Role` (`MANAGER` or `HR_ADMIN`)

### Reject — `POST /leave-requests/:id/reject`

```json
{ "comment": "Required rejection reason" }
```

### List — `GET /leave-requests?status=PENDING&employeeId=emp-alice-001`

Sorted by `createdAt` descending.

### Balance — `GET /employees/:employeeId/leave-balance`

## Assumptions

| Topic | Assumption |
|-------|------------|
| Who can approve? | Users with `X-Approver-Role` of `MANAGER` or `HR_ADMIN` |
| Approvers required to be managers? | Yes — role header is enforced |
| Half-days | Not supported — whole calendar days only |
| Weekends/holidays | Count as leave days (inclusive calendar days) |
| Date storage | `DATE` columns in UTC; API uses `YYYY-MM-DD` |
| Past dates | Rejected if `endDate` is before today (UTC) |
| Concurrent overlapping submits | App-level overlap check; documented race window |
| Multi-step approval | Out of scope; design notes describe extension |
| Tenant isolation | `tenantId` on all rows; header selects tenant |

## Seed data

| Employee ID | Name | Annual balance |
|-------------|------|----------------|
| emp-alice-001 | Alice Johnson | 14 days |
| emp-bob-002 | Bob Smith | 10 days |

## Project structure

```
src/
  app.ts              Express app wiring
  modules/            Feature modules (routes → controller → service)
  middleware/         Validation, errors, tenant
  utils/              Dates, custom errors
prisma/               Schema, migrations, seed
test/                 Integration tests
```

## Limitations

- No full authentication (headers only)
- No HR admin override endpoint
- Overlap prevention is not backed by a DB exclusion constraint
- Weekend/holiday exclusion not implemented

## Related docs

- [DEBUGGING.md](./DEBUGGING.md) — duplicate balance deduction analysis
- [DESIGN_NOTES.md](./DESIGN_NOTES.md) — system design + product judgment
- [AI_REFLECTION.md](./AI_REFLECTION.md) — AI usage reflection
