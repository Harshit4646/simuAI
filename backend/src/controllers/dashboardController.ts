import { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';
import { getDashboardOverview } from '../repositories/dashboardRepository';

export async function getOverview(_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const overview = await getDashboardOverview();
    res.status(200).json({
      success: true,
      data: overview,
    });
  } catch (err) {
    next(err);
  }
}
