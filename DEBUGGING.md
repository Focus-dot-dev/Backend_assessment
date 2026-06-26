# Debugging Exercise — Duplicate Leave Balance Deduction

## 1. What went wrong

The approval handler performs **read → deduct balance → update status** as separate steps **without a transaction or atomic status guard**. Two concurrent requests both read `status = PENDING`, both deduct 5 days, then both set `APPROVED`. Balance drops by 10 instead of 5.

## 2. Why the balance was deducted twice

Within 200ms, two approval calls interleaved like this:

| Time | Request A | Request B |
|------|-----------|-----------|
| T1 | Read status = PENDING | |
| T2 | | Read status = PENDING |
| T3 | Deduct 5 (10 → 5) | |
| T4 | | Deduct 5 (5 → 0) |
| T5 | Set APPROVED | |
| T6 | | Set APPROVED |

Neither step is conditional on the other completing. The balance update uses a stale read (`employee.annualLeaveBalance - days`) instead of an atomic decrement guarded by status.

## 3. Corrected approach (pseudocode)

```ts
await db.$transaction(async (tx) => {
  const approved = await tx.leaveRequest.updateMany({
    where: { id: requestId, status: 'PENDING' },
    data: { status: 'APPROVED', approvedBy, approvedAt: new Date() },
  });

  if (approved.count === 0) {
    // Already approved → return idempotently; rejected → 409
    return;
  }

  if (request.leaveType === 'ANNUAL') {
    const updated = await tx.employee.updateMany({
      where: { id: employeeId, annualLeaveBalance: { gte: daysRequested } },
      data: { annualLeaveBalance: { decrement: daysRequested } },
    });
    if (updated.count === 0) throw insufficient balance;
  }
});
```

**Key change:** flip status to `APPROVED` with `WHERE status = PENDING` **first**, inside a transaction. Only the winning request proceeds to deduct.

## 4. Why this fix works

`updateMany` with `status = PENDING` is atomic at the row level. The second concurrent call gets `count = 0` and must not deduct again. Returning the already-approved record makes the endpoint idempotent for UI retries.

## 5. Preventing recurrence

- Wrap approve in a **DB transaction**
- Use **conditional updates** (`WHERE status = PENDING`) instead of read-then-write
- Use **`decrement`** instead of read-modify-write for balance
- Add **integration tests** for duplicate/concurrent approve calls
- Optionally: **idempotency key** header stored in an `approval_events` table with a unique constraint
- For event publishing: **outbox pattern** with unique `(requestId, eventType)` so payroll/notifications process once
