import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';

export function tenantMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const headerTenant = req.header('x-tenant-id')?.trim();
  req.tenantId = headerTenant || env.defaultTenantId;
  next();
}

declare global {
  namespace Express {
    interface Request {
      tenantId: string;
    }
  }
}
