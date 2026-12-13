import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from './auth.ts';
import { UserRole } from '../../types/index.ts';
import { logger } from '../services/logger.ts';
import { db } from '../database/db.ts';

export function requireRole(allowedRoles: UserRole[]) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required before role verification.',
        code: 'AUTH_REQUIRED',
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      logger.security('Access Denied: Role authorization failure', {
        actorId: req.user.id,
        actorRole: req.user.role,
        path: req.originalUrl,
        method: req.method,
        ip: req.ip,
        metadata: { requiredRoles: allowedRoles },
      });

      await db.appendAuditLog({
        id: `log_sec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        actorId: req.user.id,
        actorRole: req.user.role,
        action: 'UNAUTHORIZED_ACCESS_BLOCKED',
        details: `Blocked attempt to access ${req.method} ${req.originalUrl}. Required: [${allowedRoles.join(', ')}]`,
        ipAddress: req.ip || '0.0.0.0',
      });

      return res.status(403).json({
        error: `Forbidden: This resource requires one of the following roles: [${allowedRoles.join(', ')}].`,
        code: 'ROLE_FORBIDDEN',
        userRole: req.user.role,
      });
    }

    next();
  };
}
