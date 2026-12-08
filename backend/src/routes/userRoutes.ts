import { Router } from 'express';
import {
  changeMyPassword,
  getAllUsers,
  getProfile,
  updateMyProfile,
  updateUserByAdmin,
} from '../controllers/userController';
import { authenticateJWT, requireRoles } from '../middleware/authMiddleware';
import { validateBody } from '../middleware/validate';
import {
  adminUpdateUserSchema,
  changePasswordSchema,
  updateProfileSchema,
} from '../validators/authValidators';

const router = Router();

router.use(authenticateJWT);

router.get('/profile', getProfile);
router.patch('/profile', validateBody(updateProfileSchema), updateMyProfile);
router.post('/change-password', validateBody(changePasswordSchema), changeMyPassword);

router.get('/', requireRoles('admin'), getAllUsers);
router.patch('/:id/role', requireRoles('admin'), validateBody(adminUpdateUserSchema), updateUserByAdmin);

export default router;
