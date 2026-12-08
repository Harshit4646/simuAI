import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { signAccessToken } from '../src/services/authService';
import type { PublicUser } from '../src/repositories/userRepository';
import { persistGeneratedCity } from '../src/repositories/cityRepository';

const usersById: Record<string, PublicUser> = {
  'planner-1': {
    id: 'planner-1',
    email: 'planner1@simucity.ai',
    username: 'planner1',
    full_name: 'Planner One',
    role: 'city_planner',
    organization: null,
    job_title: null,
    is_active: true,
    last_login_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  'viewer-1': {
    id: 'viewer-1',
    email: 'viewer1@simucity.ai',
    username: 'viewer1',
    full_name: 'Viewer One',
    role: 'viewer',
    organization: null,
    job_title: null,
    is_active: true,
    last_login_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
};

const mockCities = new Map<string, Record<string, unknown>>();

vi.mock('../src/repositories/userRepository', () => ({
  findById: vi.fn(async (id: string) => usersById[id] ?? null),
}));

vi.mock('../src/repositories/auditRepository', () => ({
  createAuditLog: vi.fn(async () => {}),
}));

vi.mock('../src/services/simulationClient', () => ({
  simulationHttpClient: {
    post: vi.fn(async () => ({
      data: {
        center_lat: 28.6139,
        center_lng: 77.209,
        area_sq_km: 16,
        estimated_population: 5000,
        boundary: { type: 'Polygon', coordinates: [[[77.2, 28.6], [77.22, 28.6], [77.22, 28.62], [77.2, 28.62], [77.2, 28.6]]] },
        zones: [],
        intersections: [],
        roads: [{ name: 'Generated Road' }],
        buildings: [{ name: 'Generated Building 1' }, { name: 'Generated Building 2' }],
        facilities: [{ name: 'Generated Hospital' }],
      },
    })),
  },
  checkSimulationServiceHealth: vi.fn().mockResolvedValue({ reachable: true, status: 'ok' }),
}));

vi.mock('../src/repositories/cityRepository', () => ({
  listCities: vi.fn(async ({ ownerId, isAdmin }: { ownerId?: string; isAdmin: boolean }) => {
    const all = Array.from(mockCities.values()).filter((c) => isAdmin || c.owner_id === ownerId);
    return { cities: all, total: all.length };
  }),
  findCityById: vi.fn(async (id: string) => mockCities.get(id) ?? null),
  createBlankCity: vi.fn(async (input: Record<string, unknown>) => {
    const id = `city-${mockCities.size + 1}`;
    const city = { id, owner_id: input.ownerId, ...input };
    mockCities.set(id, city);
    return city;
  }),
  persistGeneratedCity: vi.fn(async (params: {
    ownerId: string;
    name: string;
    cityType: string;
    payload: { buildings: unknown[]; roads: unknown[]; facilities: unknown[] };
  }) => {
    const id = `city-${mockCities.size + 1}`;
    const city = {
      id,
      owner_id: params.ownerId,
      name: params.name,
      city_type: params.cityType,
      infrastructureStatistics: {
        buildings: params.payload.buildings.length,
        roads: params.payload.roads.length,
        facilities: params.payload.facilities.length,
      },
    };
    mockCities.set(id, city);
    return city;
  }),
  getCityInfrastructureStatistics: vi.fn(async (cityId: string) => {
    const city = mockCities.get(cityId);
    return city?.infrastructureStatistics ?? { buildings: 0, roads: 0, facilities: 0 };
  }),
  updateCity: vi.fn(async (id: string, input: Record<string, unknown>) => {
    const c = mockCities.get(id);
    if (!c) return null;
    const updated = { ...c, ...input };
    mockCities.set(id, updated);
    return updated;
  }),
  deleteCity: vi.fn(async (id: string) => mockCities.delete(id)),
  getCityMapGeoJSON: vi.fn(async (id: string) => ({
    city: { id, name: 'Test City', centerLat: 28.6139, centerLng: 77.209, osmAttribution: null, boundary: null },
    layers: {
      zones: { type: 'FeatureCollection', features: [] },
      roads: { type: 'FeatureCollection', features: [] },
      intersections: { type: 'FeatureCollection', features: [] },
      buildings: { type: 'FeatureCollection', features: [] },
      facilities: { type: 'FeatureCollection', features: [] },
    },
  })),
  addFacilityToCity: vi.fn(),
  addBuildingToCity: vi.fn(),
}));

describe('Phase 3 City CRUD, RBAC & GeoJSON API', () => {
  const app = createApp();
  const plannerToken = signAccessToken({ id: 'planner-1', role: 'city_planner', username: 'planner1' });
  const viewerToken = signAccessToken({ id: 'viewer-1', role: 'viewer', username: 'viewer1' });

  beforeEach(() => {
    mockCities.clear();
  });

  it('allows city_planner to generate virtual city, read GeoJSON map, update, and delete', async () => {
    const genRes = await request(app)
      .post('/api/cities/generate-virtual')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({ name: 'Neo Delhi', roadDensity: 4, numZones: 4, numBuildings: 20, seed: 42 });

    expect(genRes.status).toBe(201);
    const cityId = genRes.body.data.city.id;
    expect(persistGeneratedCity).toHaveBeenCalledWith(expect.objectContaining({
      payload: expect.objectContaining({
        buildings: [{ name: 'Generated Building 1' }, { name: 'Generated Building 2' }],
      }),
    }));

    const statsRes = await request(app)
      .get(`/api/cities/${cityId}/statistics`)
      .set('Authorization', `Bearer ${plannerToken}`);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.statistics).toEqual({ buildings: 2, roads: 1, facilities: 1 });

    const deniedStatsRes = await request(app)
      .get(`/api/cities/${cityId}/statistics`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(deniedStatsRes.status).toBe(403);

    const mapRes = await request(app)
      .get(`/api/cities/${cityId}/map`)
      .set('Authorization', `Bearer ${plannerToken}`);
    expect(mapRes.status).toBe(200);
    expect(mapRes.body.data.layers.roads.type).toBe('FeatureCollection');

    const updRes = await request(app)
      .patch(`/api/cities/${cityId}`)
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({ name: 'Neo Delhi v2' });
    expect(updRes.status).toBe(200);
    expect(updRes.body.data.city.name).toBe('Neo Delhi v2');

    const delRes = await request(app)
      .delete(`/api/cities/${cityId}`)
      .set('Authorization', `Bearer ${plannerToken}`);
    expect(delRes.status).toBe(200);
  });

  it('returns zero building, road, and facility counts for a blank city', async () => {
    const cityRes = await request(app)
      .post('/api/cities')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({ name: 'Empty City', centerLat: 28.6, centerLng: 77.2 });

    expect(cityRes.status).toBe(201);
    const statsRes = await request(app)
      .get(`/api/cities/${cityRes.body.data.city.id}/statistics`)
      .set('Authorization', `Bearer ${plannerToken}`);

    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.statistics).toEqual({ buildings: 0, roads: 0, facilities: 0 });
  });

  it('persists buildings returned by the OSM import service', async () => {
    vi.mocked(persistGeneratedCity).mockClear();
    const importRes = await request(app)
      .post('/api/cities/import-osm')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({
        name: 'Imported City',
        north: 28.62,
        south: 28.61,
        east: 77.22,
        west: 77.20,
      });

    expect(importRes.status).toBe(201);
    expect(importRes.body.data.city.city_type).toBe('real_osm');
    expect(persistGeneratedCity).toHaveBeenCalledWith(expect.objectContaining({
      cityType: 'real_osm',
      payload: expect.objectContaining({
        buildings: [{ name: 'Generated Building 1' }, { name: 'Generated Building 2' }],
      }),
    }));
    const statsRes = await request(app)
      .get(`/api/cities/${importRes.body.data.city.id}/statistics`)
      .set('Authorization', `Bearer ${plannerToken}`);
    expect(statsRes.body.data.statistics.buildings).toBe(2);
  });

  it('blocks viewer role from creating cities', async () => {
    const res = await request(app)
      .post('/api/cities')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ name: 'Blocked City', centerLat: 28.6, centerLng: 77.2 });
    expect(res.status).toBe(403);
  });
});
