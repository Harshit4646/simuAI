import { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';
import {
  addFeatureToCityService,
  createCityBlank,
  generateVirtualCityService,
  getCityDetails,
  getCityInfrastructureStats,
  getCityMap,
  importOsmCityService,
  listUserCities,
  removeCity,
  updateCityDetails,
} from '../services/cityService';

export async function listCitiesHandler(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
    const cityType = typeof req.query.cityType === 'string' ? req.query.cityType : undefined;

    const result = await listUserCities({
      userId: req.user!.id,
      role: req.user!.role,
      search,
      cityType,
      page,
      limit,
    });

    res.status(200).json({
      success: true,
      data: result,
      pagination: { page, limit, total: result.total },
    });
  } catch (err) {
    next(err);
  }
}

export async function getCityHandler(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const city = await getCityDetails(String(req.params.id), req.user!.id, req.user!.role);
    res.status(200).json({ success: true, data: { city } });
  } catch (err) {
    next(err);
  }
}

export async function getCityStatisticsHandler(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const statistics = await getCityInfrastructureStats(String(req.params.id), req.user!.id, req.user!.role);
    res.status(200).json({ success: true, data: { statistics } });
  } catch (err) {
    next(err);
  }
}

export async function createCityHandler(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const city = await createCityBlank(req.user!.id, req.body);
    res.status(201).json({ success: true, data: { city } });
  } catch (err) {
    next(err);
  }
}

export async function generateVirtualCityHandler(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const city = await generateVirtualCityService(req.user!.id, req.body);
    res.status(201).json({ success: true, data: { city } });
  } catch (err) {
    next(err);
  }
}

export async function importOsmCityHandler(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const city = await importOsmCityService(req.user!.id, req.body);
    res.status(201).json({ success: true, data: { city } });
  } catch (err) {
    next(err);
  }
}

export async function updateCityHandler(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const city = await updateCityDetails(String(req.params.id), req.user!.id, req.user!.role, req.body);
    res.status(200).json({ success: true, data: { city } });
  } catch (err) {
    next(err);
  }
}

export async function deleteCityHandler(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    await removeCity(String(req.params.id), req.user!.id, req.user!.role);
    res.status(200).json({ success: true, message: 'City deleted successfully' });
  } catch (err) {
    next(err);
  }
}

export async function getCityMapHandler(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const mapData = await getCityMap(String(req.params.id), req.user!.id, req.user!.role);
    res.status(200).json({ success: true, data: mapData });
  } catch (err) {
    next(err);
  }
}

export async function addCityFeatureHandler(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const created = await addFeatureToCityService(String(req.params.id), req.user!.id, req.user!.role, req.body);
    res.status(201).json({ success: true, data: { feature: created } });
  } catch (err) {
    next(err);
  }
}
