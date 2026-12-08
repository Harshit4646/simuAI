import { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';
import { listAuditLogs } from '../repositories/auditRepository';

export async function getAuditLogs(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const limit = Number(req.query.limit || 50);
    const logs = await listAuditLogs(Number.isNaN(limit) ? 50 : limit);
    res.status(200).json({
      success: true,
      data: { logs },
    });
  } catch (err) {
    next(err);
  }
}
