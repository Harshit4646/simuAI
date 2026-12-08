import { Router } from 'express';
import { getOverview } from '../controllers/dashboardController';
import { authenticateJWT, requirePermission } from '../middleware/authMiddleware';

const router = Router();

router.use(authenticateJWT);
router.get('/overview', requirePermission('cities:read'), getOverview);

export default router;
