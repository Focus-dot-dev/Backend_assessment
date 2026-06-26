import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';

const app = createApp();
const tenantId = process.env.DEFAULT_TENANT_ID ?? 'tenant-001';

function futureDate(daysFromNow: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysFromNow);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

beforeAll(async () => {
  await prisma.leaveRequest.deleteMany({ where: { tenantId } });
  await prisma.employee.deleteMany({ where: { tenantId } });

  await prisma.employee.createMany({
    data: [
      { id: 'emp-alice-001', tenantId, name: 'Alice', annualLeaveBalance: 14 },
      { id: 'emp-bob-002', tenantId, name: 'Bob', annualLeaveBalance: 10 },
    ],
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Leave Requests API', () => {
  it('submits annual leave successfully', async () => {
    const start = futureDate(10);
    const end = futureDate(12);

    const res = await request(app)
      .post('/leave-requests')
      .set('X-Tenant-Id', tenantId)
      .send({
        employeeId: 'emp-alice-001',
        leaveType: 'ANNUAL',
        startDate: start,
        endDate: end,
      });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('PENDING');
    expect(res.body.daysRequested).toBe(3);
  });

  it('rejects invalid date range', async () => {
    const res = await request(app)
      .post('/leave-requests')
      .set('X-Tenant-Id', tenantId)
      .send({
        employeeId: 'emp-alice-001',
        leaveType: 'ANNUAL',
        startDate: futureDate(20),
        endDate: futureDate(15),
      });

    expect(res.status).toBe(400);
  });

  it('rejects overlapping leave request', async () => {
    const start = futureDate(30);
    const end = futureDate(32);

    await request(app)
      .post('/leave-requests')
      .set('X-Tenant-Id', tenantId)
      .send({
        employeeId: 'emp-bob-002',
        leaveType: 'SICK',
        startDate: start,
        endDate: end,
        reason: 'Flu symptoms',
      });

    const res = await request(app)
      .post('/leave-requests')
      .set('X-Tenant-Id', tenantId)
      .send({
        employeeId: 'emp-bob-002',
        leaveType: 'UNPAID',
        startDate: start,
        endDate: end,
        reason: 'Personal',
      });

    expect(res.status).toBe(409);
  });

  it('rejects annual leave that exceeds balance', async () => {
    const res = await request(app)
      .post('/leave-requests')
      .set('X-Tenant-Id', tenantId)
      .send({
        employeeId: 'emp-bob-002',
        leaveType: 'ANNUAL',
        startDate: futureDate(40),
        endDate: futureDate(60),
      });

    expect(res.status).toBe(422);
  });

  it('approves leave and deducts balance once', async () => {
    await prisma.employee.update({
      where: { id: 'emp-alice-001' },
      data: { annualLeaveBalance: 10 },
    });

    const submit = await request(app)
      .post('/leave-requests')
      .set('X-Tenant-Id', tenantId)
      .send({
        employeeId: 'emp-alice-001',
        leaveType: 'ANNUAL',
        startDate: futureDate(70),
        endDate: futureDate(74),
        reason: 'Holiday',
      });

    const requestId = submit.body.id;

    const approve = await request(app)
      .post(`/leave-requests/${requestId}/approve`)
      .set('X-Tenant-Id', tenantId)
      .set('X-Approver-Id', 'manager-001')
      .set('X-Approver-Role', 'MANAGER');

    expect(approve.status).toBe(200);
    expect(approve.body.status).toBe('APPROVED');

    const balance = await request(app)
      .get('/employees/emp-alice-001/leave-balance')
      .set('X-Tenant-Id', tenantId);

    expect(balance.body.annualLeaveBalance).toBe(5);
  });

  it('does not deduct balance twice on duplicate approval', async () => {
    await prisma.employee.update({
      where: { id: 'emp-bob-002' },
      data: { annualLeaveBalance: 10 },
    });

    const submit = await request(app)
      .post('/leave-requests')
      .set('X-Tenant-Id', tenantId)
      .send({
        employeeId: 'emp-bob-002',
        leaveType: 'ANNUAL',
        startDate: futureDate(80),
        endDate: futureDate(84),
      });

    const requestId = submit.body.id;

    await request(app)
      .post(`/leave-requests/${requestId}/approve`)
      .set('X-Tenant-Id', tenantId)
      .set('X-Approver-Id', 'manager-001')
      .set('X-Approver-Role', 'MANAGER');

    await request(app)
      .post(`/leave-requests/${requestId}/approve`)
      .set('X-Tenant-Id', tenantId)
      .set('X-Approver-Id', 'manager-001')
      .set('X-Approver-Role', 'MANAGER');

    const balance = await request(app)
      .get('/employees/emp-bob-002/leave-balance')
      .set('X-Tenant-Id', tenantId);

    expect(balance.body.annualLeaveBalance).toBe(5);
  });

  it('rejects leave without comment', async () => {
    const submit = await request(app)
      .post('/leave-requests')
      .set('X-Tenant-Id', tenantId)
      .send({
        employeeId: 'emp-alice-001',
        leaveType: 'SICK',
        startDate: futureDate(90),
        endDate: futureDate(90),
        reason: 'Cold',
      });

    const res = await request(app)
      .post(`/leave-requests/${submit.body.id}/reject`)
      .set('X-Tenant-Id', tenantId)
      .set('X-Approver-Id', 'manager-001')
      .set('X-Approver-Role', 'MANAGER')
      .send({});

    expect(res.status).toBe(400);
  });

  it('rejects whitespace-only comment', async () => {
    const submit = await request(app)
      .post('/leave-requests')
      .set('X-Tenant-Id', tenantId)
      .send({
        employeeId: 'emp-alice-001',
        leaveType: 'SICK',
        startDate: futureDate(95),
        endDate: futureDate(95),
        reason: 'Cold',
      });

    const res = await request(app)
      .post(`/leave-requests/${submit.body.id}/reject`)
      .set('X-Tenant-Id', tenantId)
      .set('X-Approver-Id', 'manager-001')
      .set('X-Approver-Role', 'MANAGER')
      .send({ comment: '   ' });

    expect(res.status).toBe(400);
  });

  it('returns structured validation errors without stack traces', async () => {
    const res = await request(app)
      .post('/leave-requests')
      .set('X-Tenant-Id', tenantId)
      .send({ employeeId: 'emp-alice-001', leaveType: 'NOT_A_TYPE' });

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual(
      expect.objectContaining({
        code: expect.any(String),
        message: expect.any(String),
      }),
    );
    expect(res.body.stack).toBeUndefined();
    expect(res.body.error.stack).toBeUndefined();
  });

  it('returns 404 with structured error when employee is not found', async () => {
    const res = await request(app)
      .get('/employees/does-not-exist/leave-balance')
      .set('X-Tenant-Id', tenantId);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.message).toMatch(/not found/i);
    expect(res.body.stack).toBeUndefined();
  });
});
