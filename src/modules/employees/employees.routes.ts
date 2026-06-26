import { Router } from 'express';
import { getLeaveBalanceHandler } from './employees.controller';

export const employeesRouter = Router();

employeesRouter.get('/:employeeId/leave-balance', getLeaveBalanceHandler);
