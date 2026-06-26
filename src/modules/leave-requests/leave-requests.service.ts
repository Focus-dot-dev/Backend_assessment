import { LeaveRequest, LeaveStatus, LeaveType } from '@prisma/client';
import {
  countInclusiveDays,
  formatDateOnly,
  parseDateOnly,
  todayUtc,
} from '../../utils/dates';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableError,
} from '../../utils/errors';
import { prisma } from '../../lib/prisma';
import {
  ListLeaveRequestsQuery,
  RejectLeaveRequestInput,
  SubmitLeaveRequestInput,
} from './leave-requests.schema';

const APPROVER_ROLES = new Set(['MANAGER', 'HR_ADMIN']);

function serializeLeaveRequest(request: LeaveRequest) {
  return {
    id: request.id,
    employeeId: request.employeeId,
    leaveType: request.leaveType,
    startDate: formatDateOnly(request.startDate),
    endDate: formatDateOnly(request.endDate),
    daysRequested: request.daysRequested,
    reason: request.reason,
    status: request.status,
    approvedBy: request.approvedBy,
    approvedAt: request.approvedAt,
    rejectedBy: request.rejectedBy,
    rejectedAt: request.rejectedAt,
    rejectComment: request.rejectComment,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
  };
}

function assertApproverRole(role: string | undefined): void {
  if (!role || !APPROVER_ROLES.has(role.toUpperCase())) {
    throw new ForbiddenError('Only MANAGER or HR_ADMIN can approve or reject leave');
  }
}

function validateReasonRules(
  leaveType: LeaveType,
  daysRequested: number,
  reason: string | undefined,
): void {
  const trimmedReason = reason?.trim();

  if (leaveType !== LeaveType.ANNUAL && !trimmedReason) {
    throw new BadRequestError('reason is required for SICK and UNPAID leave');
  }

  if (
    leaveType === LeaveType.SICK &&
    daysRequested > 3 &&
    (!trimmedReason || trimmedReason.length < 20)
  ) {
    throw new BadRequestError(
      'SICK leave longer than 3 days requires a reason of at least 20 characters',
    );
  }
}

export async function submitLeaveRequest(
  tenantId: string,
  input: SubmitLeaveRequestInput,
) {
  let startDate: Date;
  let endDate: Date;

  try {
    startDate = parseDateOnly(input.startDate);
    endDate = parseDateOnly(input.endDate);
  } catch {
    throw new BadRequestError('Invalid date value');
  }

  if (endDate < startDate) {
    throw new BadRequestError('endDate must be on or after startDate');
  }

  if (endDate < todayUtc()) {
    throw new BadRequestError('Leave cannot be submitted for dates entirely in the past');
  }

  const daysRequested = countInclusiveDays(startDate, endDate);
  validateReasonRules(input.leaveType as LeaveType, daysRequested, input.reason);

  const employee = await prisma.employee.findFirst({
    where: { id: input.employeeId, tenantId },
  });

  if (!employee) {
    throw new NotFoundError('Employee not found');
  }

  if (input.leaveType === LeaveType.ANNUAL && daysRequested > employee.annualLeaveBalance) {
    throw new UnprocessableError('Insufficient annual leave balance');
  }

  const overlapping = await prisma.leaveRequest.findFirst({
    where: {
      tenantId,
      employeeId: input.employeeId,
      status: { in: [LeaveStatus.PENDING, LeaveStatus.APPROVED] },
      startDate: { lte: endDate },
      endDate: { gte: startDate },
    },
  });

  if (overlapping) {
    throw new ConflictError('Employee already has overlapping PENDING or APPROVED leave');
  }

  const request = await prisma.leaveRequest.create({
    data: {
      tenantId,
      employeeId: input.employeeId,
      leaveType: input.leaveType,
      startDate,
      endDate,
      daysRequested,
      reason: input.reason?.trim() || null,
      status: LeaveStatus.PENDING,
    },
  });

  return serializeLeaveRequest(request);
}

export async function approveLeaveRequest(
  tenantId: string,
  requestId: string,
  approverId: string,
  approverRole: string | undefined,
) {
  assertApproverRole(approverRole);

  if (!approverId?.trim()) {
    throw new BadRequestError('X-Approver-Id header is required');
  }

  return prisma.$transaction(async (tx) => {
    const request = await tx.leaveRequest.findFirst({
      where: { id: requestId, tenantId },
    });

    if (!request) {
      throw new NotFoundError('Leave request not found');
    }

    if (request.status === LeaveStatus.APPROVED) {
      return serializeLeaveRequest(request);
    }

    if (request.status !== LeaveStatus.PENDING) {
      throw new ConflictError('Leave request is not pending');
    }

    // Transition status first so concurrent retries cannot deduct balance twice.
    const approved = await tx.leaveRequest.updateMany({
      where: { id: requestId, tenantId, status: LeaveStatus.PENDING },
      data: {
        status: LeaveStatus.APPROVED,
        approvedBy: approverId,
        approvedAt: new Date(),
      },
    });

    if (approved.count === 0) {
      const current = await tx.leaveRequest.findFirst({ where: { id: requestId, tenantId } });
      if (!current) {
        throw new NotFoundError('Leave request not found');
      }
      if (current.status === LeaveStatus.APPROVED) {
        return serializeLeaveRequest(current);
      }
      throw new ConflictError('Leave request is not pending');
    }

    if (request.leaveType === LeaveType.ANNUAL) {
      const updated = await tx.employee.updateMany({
        where: {
          id: request.employeeId,
          tenantId,
          annualLeaveBalance: { gte: request.daysRequested },
        },
        data: {
          annualLeaveBalance: { decrement: request.daysRequested },
        },
      });

      if (updated.count === 0) {
        throw new UnprocessableError('Insufficient leave balance');
      }
    }

    const updatedRequest = await tx.leaveRequest.findFirstOrThrow({
      where: { id: requestId, tenantId },
    });

    return serializeLeaveRequest(updatedRequest);
  });
}

export async function rejectLeaveRequest(
  tenantId: string,
  requestId: string,
  approverId: string,
  approverRole: string | undefined,
  input: RejectLeaveRequestInput,
) {
  assertApproverRole(approverRole);

  if (!approverId?.trim()) {
    throw new BadRequestError('X-Approver-Id header is required');
  }

  return prisma.$transaction(async (tx) => {
    const request = await tx.leaveRequest.findFirst({
      where: { id: requestId, tenantId },
    });

    if (!request) {
      throw new NotFoundError('Leave request not found');
    }

    if (request.status !== LeaveStatus.PENDING) {
      throw new ConflictError('Leave request is not pending');
    }

    const rejected = await tx.leaveRequest.updateMany({
      where: { id: requestId, tenantId, status: LeaveStatus.PENDING },
      data: {
        status: LeaveStatus.REJECTED,
        rejectedBy: approverId,
        rejectedAt: new Date(),
        rejectComment: input.comment,
      },
    });

    if (rejected.count === 0) {
      const current = await tx.leaveRequest.findFirst({ where: { id: requestId, tenantId } });
      if (!current) {
        throw new NotFoundError('Leave request not found');
      }
      throw new ConflictError('Leave request is not pending');
    }

    const updatedRequest = await tx.leaveRequest.findFirstOrThrow({
      where: { id: requestId, tenantId },
    });

    return serializeLeaveRequest(updatedRequest);
  });
}

export async function listLeaveRequests(tenantId: string, query: ListLeaveRequestsQuery) {
  const requests = await prisma.leaveRequest.findMany({
    where: {
      tenantId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.employeeId ? { employeeId: query.employeeId } : {}),
    },
    orderBy: { createdAt: 'desc' },
  });

  return requests.map(serializeLeaveRequest);
}

export async function getEmployeeLeaveBalance(tenantId: string, employeeId: string) {
  const employee = await prisma.employee.findFirst({
    where: { id: employeeId, tenantId },
  });

  if (!employee) {
    throw new NotFoundError('Employee not found');
  }

  return {
    employeeId: employee.id,
    annualLeaveBalance: employee.annualLeaveBalance,
  };
}

// Exported for tests
export { countInclusiveDays };
