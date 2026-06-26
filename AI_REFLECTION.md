# AI Usage Reflection

## 1. Which AI tools did I use?

Cursor AI (Claude) for scaffolding, business rule implementation, test cases, and documentation drafts.

## 2. How did I use them?

- Broke down the assessment requirements into a checklist and implementation plan
- Generated Express + Prisma project structure, service layer, and API routes
- Drafted DEBUGGING.md and DESIGN_NOTES.md and some part of README.md from the assessment prompts
- Used AI to explain MySQL PATH issues on Windows

## 3. Which generated code did I modify and why?



- Review and adjust `.env` / database credentials for my local MySQL
- Verify date/balance edge cases to match my understanding

## 4. What AI suggestions did you reject and why?

- NestJS — chose Express due to familiarity (assessment allows it if structured)
- PostgreSQL — chose MySQL per preference; documented justification in README
- Over-engineering (message queues, full multi-tenant auth) — explicitly out of scope

## 5. What technical decisions were entirely mine?

- Database name `peopleflow` (already created locally)
- Approver roles: MANAGER and HR_ADMIN
- Inclusive calendar day counting including weekends
- Status transition before balance deduction for idempotency

## 6. What would I defend most confidently in an interview?

- The approve idempotency fix: conditional `updateMany` on `PENDING` status inside a transaction before deducting balance
- Express module structure separating routes, controllers, and services
- Explicit assumptions documented in README for ambiguous requirements
