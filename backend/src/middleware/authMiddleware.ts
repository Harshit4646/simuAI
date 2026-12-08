import { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { hasPermission, type Permission, type UserRole } from '../config/roles';
import { findById, type PublicUser } from '../repositories/userRepository';
import { verifyAccessToken } from '../services/authService';
import { ApiError } from './errorHandler';

export interface AuthenticatedRequest extends Request {
  user?: PublicUser;
}

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: { message: 'Too many authentication attempts. Please try again later.' },
  },
});

export async function authenticateJWT(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new ApiError(401, 'Authentication token is required');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new ApiError(401, 'Authentication token is required');
    }

    const payload = verifyAccessToken(token);
    const user = await findById(payload.sub);
    if (!user) {
      throw new ApiError(401, 'User account no longer exists');
    }
    if (!user.is_active) {
      throw new ApiError(403, 'User account is disabled');
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new ApiError(401, 'Authentication required'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new ApiError(403, 'Insufficient role permissions for this action'));
    }
    next();
  };
}

export function requirePermission(permission: Permission) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new ApiError(401, 'Authentication required'));
    }
    if (!hasPermission(req.user.role, permission)) {
      return next(new ApiError(403, `Missing required permission: ${permission}`));
    }
    next();
  };
}
