import { simulationHttpClient } from './simulationClient';
import { ApiError } from '../middleware/errorHandler';
import { createAuditLog } from '../repositories/auditRepository';
import {
  addBuildingToCity,
  addFacilityToCity,
  createBlankCity,
  deleteCity,
  findCityById,
  getCityInfrastructureStatistics,
  getCityMapGeoJSON,
  listCities,
  persistGeneratedCity,
  updateCity,
  type CityRecord,
} from '../repositories/cityRepository';
import type { UserRole } from '../config/roles';

function assertCityAccess(city: CityRecord, userId: string, role: UserRole): void {
  if (role === 'admin') return;
  if (city.owner_id && city.owner_id !== userId) {
    throw new ApiError(403, 'You do not have permission to access this city');
  }
}

export async function listUserCities(params: {
  userId: string;
  role: UserRole;
  search?: string;
  cityType?: string;
  page: number;
  limit: number;
}) {
  return listCities({
    ownerId: params.userId,
    isAdmin: params.role === 'admin',
    search: params.search,
    cityType: params.cityType,
    page: params.page,
    limit: params.limit,
  });
}

export async function getCityDetails(cityId: string, userId: string, role: UserRole) {
  const city = await findCityById(cityId);
  if (!city) throw new ApiError(404, 'City not found');
  assertCityAccess(city, userId, role);
  return city;
}

export async function getCityInfrastructureStats(cityId: string, userId: string, role: UserRole) {
  const city = await findCityById(cityId);
  if (!city) throw new ApiError(404, 'City not found');
  assertCityAccess(city, userId, role);
  return getCityInfrastructureStatistics(cityId);
}

export async function createCityBlank(
  userId: string,
  input: {
    name: string;
    description?: string;
    cityType: 'virtual' | 'real_osm';
    country?: string;
    region?: string;
    centerLat: number;
    centerLng: number;
    estimatedPopulation: number;
    areaSqKm: number;
  }
) {
  const city = await createBlankCity({ ownerId: userId, ...input });
  await createAuditLog({
    userId,
    action: 'city.created',
    entityType: 'city',
    entityId: city.id,
    status: 'success',
    metadata: { city_type: city.city_type },
  });
  return city;
}

export async function generateVirtualCityService(
  userId: string,
  input: {
    name: string;
    description?: string;
    centerLat: number;
    centerLng: number;
    widthKm: number;
    heightKm: number;
    roadDensity: number;
    numZones: number;
    numBuildings: number;
    seed?: number;
    facilities?: Record<string, number>;
  }
) {
  const response = await simulationHttpClient.post('/geospatial/generate-virtual', {
    center_lat: input.centerLat,
    center_lng: input.centerLng,
    width_km: input.widthKm,
    height_km: input.heightKm,
    road_density: input.roadDensity,
    num_zones: input.numZones,
    num_buildings: input.numBuildings,
    seed: input.seed ?? null,
    facilities: input.facilities ?? null,
  });

  const city = await persistGeneratedCity({
    ownerId: userId,
    name: input.name,
    description: input.description,
    cityType: 'virtual',
    payload: response.data,
  });

  await createAuditLog({
    userId,
    action: 'city.virtual_generated',
    entityType: 'city',
    entityId: city.id,
    status: 'success',
    metadata: { seed: input.seed ?? null, road_density: input.roadDensity },
  });

  return city;
}

export async function importOsmCityService(
  userId: string,
  input: {
    name: string;
    description?: string;
    north: number;
    south: number;
    east: number;
    west: number;
  }
) {
  const response = await simulationHttpClient.post('/geospatial/import-osm', {
    north: input.north,
    south: input.south,
    east: input.east,
    west: input.west,
  });

  const city = await persistGeneratedCity({
    ownerId: userId,
    name: input.name,
    description: input.description,
    cityType: 'real_osm',
    osmAttribution: response.data.osm_attribution || '© OpenStreetMap contributors (ODbL)',
    payload: response.data,
  });

  await createAuditLog({
    userId,
    action: 'city.osm_imported',
    entityType: 'city',
    entityId: city.id,
    status: 'success',
  });

  return city;
}

export async function updateCityDetails(
  cityId: string,
  userId: string,
  role: UserRole,
  input: { name?: string; description?: string | null; country?: string | null; region?: string | null }
) {
  const existing = await findCityById(cityId);
  if (!existing) throw new ApiError(404, 'City not found');
  assertCityAccess(existing, userId, role);

  const updated = await updateCity(cityId, input);
  await createAuditLog({
    userId,
    action: 'city.updated',
    entityType: 'city',
    entityId: cityId,
    status: 'success',
  });
  return updated;
}

export async function removeCity(cityId: string, userId: string, role: UserRole) {
  const existing = await findCityById(cityId);
  if (!existing) throw new ApiError(404, 'City not found');
  assertCityAccess(existing, userId, role);

  await deleteCity(cityId);
  await createAuditLog({
    userId,
    action: 'city.deleted',
    entityType: 'city',
    entityId: cityId,
    status: 'success',
  });
}

export async function getCityMap(cityId: string, userId: string, role: UserRole) {
  const existing = await findCityById(cityId);
  if (!existing) throw new ApiError(404, 'City not found');
  assertCityAccess(existing, userId, role);

  const mapData = await getCityMapGeoJSON(cityId);
  if (!mapData) throw new ApiError(404, 'City map data not found');
  return mapData;
}

export async function addFeatureToCityService(
  cityId: string,
  userId: string,
  role: UserRole,
  input:
    | {
        featureType: 'facility';
        name: string;
        facilityType: string;
        capacity: number;
        serviceRadiusMeters: number;
        lat: number;
        lng: number;
      }
    | {
        featureType: 'building';
        name: string;
        category: string;
        floors: number;
        estimatedOccupants: number;
        lat: number;
        lng: number;
      }
) {
  const existing = await findCityById(cityId);
  if (!existing) throw new ApiError(404, 'City not found');
  assertCityAccess(existing, userId, role);
  if (existing.city_type === 'real_osm') {
    throw new ApiError(403, 'Imported OpenStreetMap infrastructure is read-only');
  }

  if (input.featureType === 'facility') {
    return addFacilityToCity(cityId, input);
  }
  return addBuildingToCity(cityId, input);
}
