import { Router } from 'express';
import { validateBody, validateQuery } from '../../middleware/validate';
import {
  approveHandler,
  listHandler,
  rejectHandler,
  submitHandler,
} from './leave-requests.controller';
import {
  listLeaveRequestsQuerySchema,
  rejectLeaveRequestSchema,
  submitLeaveRequestSchema,
} from './leave-requests.schema';

export const leaveRequestsRouter = Router();

leaveRequestsRouter.post('/', validateBody(submitLeaveRequestSchema), submitHandler);
leaveRequestsRouter.get('/', validateQuery(listLeaveRequestsQuerySchema), listHandler);
leaveRequestsRouter.post('/:id/approve', approveHandler);
leaveRequestsRouter.post('/:id/reject', validateBody(rejectLeaveRequestSchema), rejectHandler);
