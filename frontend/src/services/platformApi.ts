import { apiClient } from './api';

export async function getInfrastructure(cityId: string) {
  const { data } = await apiClient.get(`/infrastructure/${cityId}`);
  return data.data;
}

export async function createFacility(payload: {
  cityId: string; name: string; facilityType: string; capacity: number; radius: number; status: string;
  scaleX: number; scaleY: number; scaleZ: number; lat: number; lng: number;
}) {
  const { data } = await apiClient.post('/facilities', payload);
  return data.data.facility;
}
export async function updateFacility(id: string, payload: Record<string, unknown>) {
  const { data } = await apiClient.patch(`/facilities/${id}`, payload);
  return data.data.facility;
}

export async function deleteFacility(id: string) {
  await apiClient.delete(`/facilities/${id}`);
}

export async function createIntersection(payload: {
  cityId: string; name?: string; intersectionType: string; hasSignal: boolean; lat: number; lng: number;
}) {
  const { data } = await apiClient.post('/intersections', payload);
  return data.data.intersection;
}
export async function updateIntersection(id: string, payload: Record<string, unknown>) {
  const { data } = await apiClient.patch(`/intersections/${id}`, payload);
  return data.data.intersection;
}
export async function deleteIntersection(id: string) {
  await apiClient.delete(`/intersections/${id}`);
}

export async function createBuilding(payload: {
  cityId: string; name?: string; category: string; floors?: number; heightMeters?: number;
  heightIsEstimated?: boolean; footprintIsEstimated?: boolean; estimatedOccupants: number; lat: number; lng: number;
  footprint?: { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown };
}) {
  const { data } = await apiClient.post('/buildings', payload);
  return data.data.building;
}
export async function updateBuilding(id: string, payload: Record<string, unknown>) {
  const { data } = await apiClient.patch(`/buildings/${id}`, payload);
  return data.data.building;
}
export async function deleteBuilding(id: string) {
  await apiClient.delete(`/buildings/${id}`);
}

export async function createUtility(payload: {
  cityId: string; name: string; assetType: string; capacityValue: number; capacityUnit: string; status: string;
  scaleX: number; scaleY: number; scaleZ: number; lat: number; lng: number;
}) {
  const { data } = await apiClient.post('/utilities', payload);
  return data.data.utility;
}
export async function updateUtility(id: string, payload: Record<string, unknown>) {
  const { data } = await apiClient.patch(`/utilities/${id}`, payload);
  return data.data.utility;
}
export async function deleteUtility(id: string) {
  await apiClient.delete(`/utilities/${id}`);
}

export async function createTrafficSignal(payload: {
  cityId: string; intersectionId: string; cycleSeconds: number; greenNsSeconds: number; greenEwSeconds: number;
  yellowSeconds: number; isAdaptive: boolean; status: string;
}) {
  const { data } = await apiClient.post('/traffic-signals', payload);
  return data.data.signal;
}
export async function updateTrafficSignal(id: string, payload: Record<string, unknown>) {
  const { data } = await apiClient.patch(`/traffic-signals/${id}`, payload);
  return data.data.signal;
}
export async function deleteTrafficSignal(id: string) {
  await apiClient.delete(`/traffic-signals/${id}`);
}

export async function createRoad(payload: {
  cityId: string; name: string; roadClass: string; lanes: number; speedLimit: number; capacity: number;
  length: number; oneWay: boolean; roadWidthMeters: number; sidewalks: boolean; hasMedian: boolean;
  surfaceType: string; status: string; coordinates: number[][];
}) {
  const { data } = await apiClient.post('/roads', payload);
  return data.data.road;
}
export async function updateRoad(id: string, payload: Record<string, unknown>) {
  const { data } = await apiClient.patch(`/roads/${id}`, payload);
  return data.data.road;
}
export async function deleteRoad(id: string) {
  await apiClient.delete(`/roads/${id}`);
}

export async function listScenarios(cityId: string) {
  const { data } = await apiClient.get(`/scenarios/${cityId}`);
  return data.data.scenarios;
}

export async function createScenario(payload: { cityId: string; name: string; description?: string }) {
  const { data } = await apiClient.post('/scenarios', payload);
  return data.data.scenario;
}

export async function addScenarioChange(scenarioId: string, payload: {
  targetEntityType: string; targetEntityId?: string; actionType: string; changePayload: Record<string, unknown>;
}) {
  const { data } = await apiClient.post(`/scenarios/${scenarioId}/changes`, payload);
  return data.data.change;
}

export async function runSimulation(payload: {
  cityId: string; scenarioId?: string; type?: string; parameters?: Record<string, unknown>; closedRoadIds?: string[];
}) {
  const { data } = await apiClient.post('/simulations/run', payload);
  return data.data;
}

export async function listRuns(cityId: string) {
  const { data } = await apiClient.get(`/simulations/${cityId}`);
  return data.data.runs;
}

export async function listRecommendations(cityId: string) {
  const { data } = await apiClient.get(`/recommendations/${cityId}`);
  return data.data.recommendations;
}

export async function updateRecommendationApproval(id: string, status: 'pending' | 'approved' | 'rejected' | 'applied') {
  const { data } = await apiClient.patch(`/recommendations/${id}/approval`, { status });
  return data.data.recommendation;
}

export async function startTrafficSimulation(payload: {
  cityId: string;
  scenarioId?: string;
  trafficProfile: 'normal' | 'peak_hour' | 'road_closure' | 'increased_demand';
  durationMinutes: number;
  trafficDemand: number;
  demandMultiplier: number;
  closedRoadIds: string[];
}) {
  const { data } = await apiClient.post('/traffic/simulations', payload);
  return data.data.run;
}

export async function getTrafficSimulation(runId: string) {
  const { data } = await apiClient.get(`/traffic/simulations/run/${runId}`);
  return data.data.run;
}

export async function listTrafficSimulations(cityId: string) {
  const { data } = await apiClient.get(`/traffic/simulations/${cityId}`);
  return data.data.runs;
}
