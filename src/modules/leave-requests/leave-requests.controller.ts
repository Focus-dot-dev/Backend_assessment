import { Request, Response, NextFunction } from 'express';
import {
  approveLeaveRequest,
  listLeaveRequests,
  rejectLeaveRequest,
  submitLeaveRequest,
} from './leave-requests.service';
import { ListLeaveRequestsQuery, RejectLeaveRequestInput, SubmitLeaveRequestInput } from './leave-requests.schema';

export async function submitHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await submitLeaveRequest(req.tenantId, req.body as SubmitLeaveRequestInput);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function approveHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await approveLeaveRequest(
      req.tenantId,
      String(req.params.id),
      req.header('x-approver-id') ?? '',
      req.header('x-approver-role') ?? undefined,
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function rejectHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await rejectLeaveRequest(
      req.tenantId,
      String(req.params.id),
      req.header('x-approver-id') ?? '',
      req.header('x-approver-role') ?? undefined,
      req.body as RejectLeaveRequestInput,
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function listHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await listLeaveRequests(req.tenantId, req.query as unknown as ListLeaveRequestsQuery);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
