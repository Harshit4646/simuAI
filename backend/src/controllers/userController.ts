import { NextFunction, Response } from 'express';
import { ROLE_PERMISSIONS } from '../config/roles';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';
import { ApiError } from '../middleware/errorHandler';
import { createAuditLog } from '../repositories/auditRepository';
import { adminUpdateUser, listUsers, updateProfile } from '../repositories/userRepository';
import { changeUserPassword } from '../services/authService';

export async function getProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
  const user = req.user!;
  res.status(200).json({
    success: true,
    data: {
      user,
      permissions: ROLE_PERMISSIONS[user.role],
    },
  });
}

export async function updateMyProfile(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.id;
    const updated = await updateProfile(userId, req.body);
    if (!updated) {
      throw new ApiError(404, 'User not found');
    }

    await createAuditLog({
      userId,
      action: 'user.profile_updated',
      entityType: 'user',
      entityId: userId,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
      status: 'success',
    });

    res.status(200).json({
      success: true,
      data: {
        user: updated,
        permissions: ROLE_PERMISSIONS[updated.role],
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function changeMyPassword(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    await changeUserPassword(req.user!.id, req.body.currentPassword, req.body.newPassword, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    res.status(200).json({
      success: true,
      message: 'Password updated successfully',
    });
  } catch (err) {
    next(err);
  }
}

export async function getAllUsers(_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const users = await listUsers();
    res.status(200).json({
      success: true,
      data: { users },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateUserByAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const targetId = String(req.params.id);
    const updated = await adminUpdateUser(targetId, req.body);
    if (!updated) {
      throw new ApiError(404, 'Target user not found');
    }

    await createAuditLog({
      userId: req.user!.id,
      action: 'admin.user_updated',
      entityType: 'user',
      entityId: targetId,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
      status: 'success',
      metadata: {
        role: updated.role,
        is_active: updated.is_active,
      },
    });

    res.status(200).json({
      success: true,
      data: { user: updated },
    });
  } catch (err) {
    next(err);
  }
}
