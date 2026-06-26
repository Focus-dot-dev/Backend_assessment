import { z } from 'zod';

export const leaveTypeSchema = z.enum(['ANNUAL', 'SICK', 'UNPAID']);

export const submitLeaveRequestSchema = z
  .object({
    employeeId: z.string().min(1, 'employeeId is required'),
    leaveType: leaveTypeSchema,
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'startDate must be YYYY-MM-DD'),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'endDate must be YYYY-MM-DD'),
    reason: z.string().optional(),
  })
  .strict();

export const rejectLeaveRequestSchema = z
  .object({
    comment: z.string().trim().min(1, 'comment is required'),
  })
  .strict();

export const listLeaveRequestsQuerySchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
  employeeId: z.string().min(1).optional(),
});

export type SubmitLeaveRequestInput = z.infer<typeof submitLeaveRequestSchema>;
export type RejectLeaveRequestInput = z.infer<typeof rejectLeaveRequestSchema>;
export type ListLeaveRequestsQuery = z.infer<typeof listLeaveRequestsQuerySchema>;
