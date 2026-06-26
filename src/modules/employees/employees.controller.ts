import { Request, Response, NextFunction } from 'express';
import { getEmployeeLeaveBalance } from '../leave-requests/leave-requests.service';

export async function getLeaveBalanceHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await getEmployeeLeaveBalance(
      req.tenantId,
      String(req.params.employeeId),
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
