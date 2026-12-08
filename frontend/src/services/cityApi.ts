import { apiClient } from './api';
import type { City, CityMapData } from '../types/city';

export interface CityInfrastructureStatistics {
  buildings: number;
  roads: number;
  facilities: number;
}

export async function listCitiesApi(params?: { search?: string; cityType?: string; page?: number; limit?: number }) {
  const { data } = await apiClient.get<{
    success: boolean;
    data: { cities: City[]; total: number };
    pagination: { page: number; limit: number; total: number };
  }>('/cities', { params });
  return data.data;
}

export async function getCityApi(id: string): Promise<City> {
  const { data } = await apiClient.get<{ success: boolean; data: { city: City } }>(`/cities/${id}`);
  return data.data.city;
}

export async function getCityStatisticsApi(id: string): Promise<CityInfrastructureStatistics> {
  const { data } = await apiClient.get<{ success: boolean; data: { statistics: CityInfrastructureStatistics } }>(
    `/cities/${id}/statistics`
  );
  return data.data.statistics;
}

export async function createBlankCityApi(payload: {
  name: string;
  description?: string;
  centerLat: number;
  centerLng: number;
  estimatedPopulation?: number;
  areaSqKm?: number;
}): Promise<City> {
  const { data } = await apiClient.post<{ success: boolean; data: { city: City } }>('/cities', {
    ...payload,
    cityType: 'virtual',
  });
  return data.data.city;
}

export async function generateVirtualCityApi(payload: {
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
}): Promise<City> {
  const { data } = await apiClient.post<{ success: boolean; data: { city: City } }>('/cities/generate-virtual', payload);
  return data.data.city;
}

export async function importOsmCityApi(payload: {
  name: string;
  description?: string;
  north: number;
  south: number;
  east: number;
  west: number;
}): Promise<City> {
  const { data } = await apiClient.post<{ success: boolean; data: { city: City } }>('/cities/import-osm', payload);
  return data.data.city;
}

export async function updateCityApi(
  id: string,
  payload: { name?: string; description?: string | null; country?: string | null; region?: string | null }
): Promise<City> {
  const { data } = await apiClient.patch<{ success: boolean; data: { city: City } }>(`/cities/${id}`, payload);
  return data.data.city;
}

export async function deleteCityApi(id: string): Promise<void> {
  await apiClient.delete(`/cities/${id}`);
}

export async function getCityMapApi(id: string): Promise<CityMapData> {
  const { data } = await apiClient.get<{ success: boolean; data: CityMapData }>(`/cities/${id}/map`);
  return data.data;
}

export async function addCityFeatureApi(
  cityId: string,
  payload:
    | {
        featureType: 'facility';
        name: string;
        facilityType: string;
        capacity: number;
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
  const { data } = await apiClient.post(`/cities/${cityId}/features`, payload);
  return data.data.feature;
}
