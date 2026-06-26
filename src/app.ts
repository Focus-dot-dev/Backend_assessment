import express from 'express';
import { errorHandler } from './middleware/error-handler';
import { tenantMiddleware } from './middleware/tenant';
import { employeesRouter } from './modules/employees/employees.routes';
import { leaveRequestsRouter } from './modules/leave-requests/leave-requests.routes';

export function createApp() {
  const app = express();

  app.use(express.json());
  app.use(tenantMiddleware);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/leave-requests', leaveRequestsRouter);
  app.use('/employees', employeesRouter);

  app.use(errorHandler);

  return app;
}
