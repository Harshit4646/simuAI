import { Router } from 'express';
import {
  addCityFeatureHandler,
  createCityHandler,
  deleteCityHandler,
  generateVirtualCityHandler,
  getCityHandler,
  getCityMapHandler,
  getCityStatisticsHandler,
  importOsmCityHandler,
  listCitiesHandler,
  updateCityHandler,
} from '../controllers/cityController';
import { authenticateJWT, requirePermission } from '../middleware/authMiddleware';
import { validateBody } from '../middleware/validate';
import {
  addCityFeatureSchema,
  createCitySchema,
  generateVirtualCitySchema,
  importOsmCitySchema,
  updateCitySchema,
} from '../validators/cityValidators';

const router = Router();

router.use(authenticateJWT);

router.get('/', requirePermission('cities:read'), listCitiesHandler);
router.post('/', requirePermission('cities:write'), validateBody(createCitySchema), createCityHandler);
router.post(
  '/generate-virtual',
  requirePermission('cities:write'),
  validateBody(generateVirtualCitySchema),
  generateVirtualCityHandler
);
router.post(
  '/import-osm',
  requirePermission('cities:write'),
  validateBody(importOsmCitySchema),
  importOsmCityHandler
);

router.get('/:id/statistics', requirePermission('cities:read'), getCityStatisticsHandler);
router.get('/:id', requirePermission('cities:read'), getCityHandler);
router.patch('/:id', requirePermission('cities:write'), validateBody(updateCitySchema), updateCityHandler);
router.delete('/:id', requirePermission('cities:write'), deleteCityHandler);
router.get('/:id/map', requirePermission('cities:read'), getCityMapHandler);
router.post(
  '/:id/features',
  requirePermission('cities:write'),
  validateBody(addCityFeatureSchema),
  addCityFeatureHandler
);

export default router;
