import { NextFunction, Response } from 'express';
import { ROLE_PERMISSIONS } from '../config/roles';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';
import { loginUser, logoutUser, registerUser } from '../services/authService';

function getMeta(req: AuthenticatedRequest) {
  return {
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
  };
}

export async function register(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await registerUser(req.body, getMeta(req));
    res.status(201).json({
      success: true,
      data: {
        user: result.user,
        permissions: ROLE_PERMISSIONS[result.user.role],
        token: result.token,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await loginUser(req.body, getMeta(req));
    res.status(200).json({
      success: true,
      data: {
        user: result.user,
        permissions: ROLE_PERMISSIONS[result.user.role],
        token: result.token,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function logout(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    if (req.user) {
      await logoutUser(req.user.id, getMeta(req));
    }
    res.status(200).json({
      success: true,
      message: 'Logged out successfully',
    });
  } catch (err) {
    next(err);
  }
}

export async function getMe(req: AuthenticatedRequest, res: Response): Promise<void> {
  const user = req.user!;
  res.status(200).json({
    success: true,
    data: {
      user,
      permissions: ROLE_PERMISSIONS[user.role],
    },
  });
}
