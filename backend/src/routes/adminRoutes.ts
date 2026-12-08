import { Router } from 'express';
import { getAuditLogs } from '../controllers/adminController';
import { authenticateJWT, requireRoles } from '../middleware/authMiddleware';

const router = Router();

router.use(authenticateJWT, requireRoles('admin'));
router.get('/audit-logs', getAuditLogs);

export default router;
