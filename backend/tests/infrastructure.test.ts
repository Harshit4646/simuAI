import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { pool } from '../src/config/database';
import { signAccessToken } from '../src/services/authService';
import type { PublicUser } from '../src/repositories/userRepository';

const users: Record<string, PublicUser> = {
  planner: {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'planner@simucity.ai',
    username: 'planner',
    full_name: 'Planner',
    role: 'city_planner',
    organization: null,
    job_title: null,
    is_active: true,
    last_login_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  viewer: {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'viewer@simucity.ai',
    username: 'viewer',
    full_name: 'Viewer',
    role: 'viewer',
    organization: null,
    job_title: null,
    is_active: true,
    last_login_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
};

vi.mock('../src/repositories/userRepository', () => ({
  findById: vi.fn(async (id: string) => users[id] ?? null),
}));

vi.mock('../src/repositories/auditRepository', () => ({
  createAuditLog: vi.fn(async () => {}),
}));

vi.mock('../src/config/database', () => ({
  pool: {
    connect: vi.fn(),
    query: vi.fn(async (sql: string) => {
      if (sql.includes('FROM cities')) return { rows: [{ id: '33333333-3333-4333-8333-333333333333' }] };
      if (sql.includes('FROM facilities e JOIN cities')) return { rows: [{ id: 'facility-1', city_type: 'virtual' }], rowCount: 1 };
      if (sql.includes('FROM roads e JOIN cities')) return { rows: [{ id: 'road-1', city_type: 'virtual' }], rowCount: 1 };
      if (sql.includes('UPDATE facilities SET')) return { rows: [{ id: 'facility-1' }], rowCount: 1 };
      if (sql.includes('INSERT INTO intersections')) {
        return { rows: [{ id: '55555555-5555-4555-8555-555555555555', name: 'Central Junction' }], rowCount: 1 };
      }
      if (sql.includes('FROM utility_assets')) return { rows: [{ id: 'utility-1' }] };
      return { rows: [], rowCount: 0 };
    }),
  },
  query: vi.fn(async () => ({ rows: [], rowCount: 0 })),
}));

vi.mock('../src/services/simulationClient', () => ({
  simulationHttpClient: { post: vi.fn(async () => ({ data: {} })) },
  checkSimulationServiceHealth: vi.fn(async () => ({ reachable: true, status: 'ok' })),
}));

function mockRoadTransaction() {
  let endpoint = 0;
  const query = vi.fn(async (sql: string, values: unknown[] = []) => {
    if (sql.includes('SELECT id, ST_X(geom)')) return { rows: [] };
    if (sql.includes('INSERT INTO intersections')) {
      endpoint += 1;
      return { rows: [{ id: `intersection-${endpoint}`, lng: values[1], lat: values[2] }], rowCount: 1 };
    }
    if (sql.includes('ST_Length(ST_SetSRID')) return { rows: [{ length_meters: 125.5 }] };
    if (sql.includes('INSERT INTO roads')) {
      return {
        rows: [{
          id: 'road-new',
          from_intersection_id: values[1],
          to_intersection_id: values[2],
          road_class: values[4],
          lanes: values[5],
          is_one_way: values[9],
          road_width_meters: values[10],
          geom: values[15],
        }],
        rowCount: 1,
      };
    }
    if (sql.includes('SELECT city_id FROM roads')) return { rows: [{ city_id: '33333333-3333-4333-8333-333333333333' }] };
    if (sql.includes('UPDATE roads SET')) return { rows: [{ id: 'road-1', ...Object.fromEntries(values.map((value, index) => [String(index), value])) }], rowCount: 1 };
    return { rows: [], rowCount: 1 };
  });
  const client = { query, release: vi.fn() };
  vi.mocked(pool.connect).mockResolvedValue(client as never);
  return { client, query };
}

describe('Phase 4 infrastructure APIs', () => {
  const app = createApp();
  const plannerToken = signAccessToken({ id: 'planner', role: 'city_planner', username: 'planner' });
  const viewerToken = signAccessToken({ id: 'viewer', role: 'viewer', username: 'viewer' });

  beforeEach(() => vi.clearAllMocks());

  it('blocks viewer role from creating roads', async () => {
    const res = await request(app)
      .post('/api/roads')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({
        cityId: '33333333-3333-4333-8333-333333333333',
        name: 'Blocked Road',
        coordinates: [[77.1, 28.6], [77.2, 28.6]],
      });
    expect(res.status).toBe(403);
  });

  it('validates road geometry input', async () => {
    const res = await request(app)
      .post('/api/roads')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({
        cityId: '33333333-3333-4333-8333-333333333333',
        name: 'Test Road',
        coordinates: [[77.1, 28.6]],
      });
    expect(res.status).toBe(400);
  });

  it('allows city planner to create a validated road', async () => {
    const transaction = mockRoadTransaction();
    const res = await request(app)
      .post('/api/roads')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({
        cityId: '33333333-3333-4333-8333-333333333333',
        name: 'Main Road',
        roadClass: 'arterial',
        lanes: 3,
        speedLimit: 60,
        capacity: 1800,
        length: 500,
        oneWay: true,
        roadWidthMeters: 12,
        sidewalks: true,
        hasMedian: true,
        surfaceType: 'concrete',
        status: 'open',
        coordinates: [[77.1, 28.6], [77.2, 28.6]],
      });
    expect(res.status).toBe(201);
    expect(res.body.data.road).toMatchObject({
      from_intersection_id: 'intersection-1',
      to_intersection_id: 'intersection-2',
      road_class: 'arterial',
      lanes: 3,
      is_one_way: true,
      road_width_meters: 12,
    });
    expect(transaction.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO roads'),
      expect.arrayContaining([true, 12, true, 'concrete'])
    );
    expect(transaction.client.release).toHaveBeenCalledOnce();
  });

  it('updates one-way, width, sidewalk, median and surface values on an existing road', async () => {
    const transaction = mockRoadTransaction();
    const res = await request(app)
      .patch('/api/roads/road-1')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({ oneWay: true, roadWidthMeters: 9, sidewalks: false, hasMedian: true, surfaceType: 'pavers' });

    expect(res.status).toBe(200);
    expect(transaction.query).toHaveBeenCalledWith(
      expect.stringContaining('is_one_way=COALESCE($8,is_one_way)'),
      expect.arrayContaining([true, 9, false, true, 'pavers'])
    );
  });

  it('persists user-drawn building footprints and longitude/latitude in the documented order', async () => {
    const footprint = {
      type: 'Polygon',
      coordinates: [[[77.1, 28.6], [77.11, 28.6], [77.11, 28.61], [77.1, 28.61], [77.1, 28.6]]],
    };
    const query = vi.mocked(pool.query);
    query.mockResolvedValueOnce({
      rows: [{ id: '33333333-3333-4333-8333-333333333333', city_type: 'virtual' }],
      rowCount: 1,
    } as never);
    query.mockResolvedValueOnce({
      rows: [{ id: 'building-1', footprint_is_estimated: true }],
      rowCount: 1,
    } as never);

    const res = await request(app)
      .post('/api/buildings')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({
        cityId: '33333333-3333-4333-8333-333333333333',
        name: 'User Drawn Building',
        category: 'commercial',
        floors: 5,
        lat: 28.605,
        lng: 77.105,
        footprint,
      });

    expect(res.status).toBe(201);
    const insertCall = query.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO buildings'));
    expect(insertCall?.[0]).toContain('ST_GeomFromGeoJSON($12)');
    expect(insertCall?.[0]).toContain('ST_MakePoint($13,$14)');
    expect(insertCall?.[1]).toEqual(expect.arrayContaining([
      JSON.stringify(footprint),
      77.105,
      28.605,
    ]));
  });

  it('allows authorized writes to imported OSM cities', async () => {
    vi.mocked(pool.query).mockResolvedValueOnce({
      rows: [{ id: '33333333-3333-4333-8333-333333333333', city_type: 'real_osm' }],
      rowCount: 1,
    } as never);
    vi.mocked(pool.query).mockResolvedValueOnce({
      rows: [{ id: '44444444-4444-4444-8444-444444444444' }],
      rowCount: 1,
    } as never);
    const res = await request(app)
      .post('/api/buildings')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({
        cityId: '33333333-3333-4333-8333-333333333333',
        category: 'residential',
        lat: 28.6,
        lng: 77.1,
        footprint: {
          type: 'Polygon',
          coordinates: [[[77.1, 28.6], [77.11, 28.6], [77.11, 28.61], [77.1, 28.61], [77.1, 28.6]]],
        },
      });

    expect(res.status).toBe(201);
    expect(pool.query).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO buildings'), expect.anything());
  });

  it('validates and persists local 3D transforms for point-based assets', async () => {
    const res = await request(app)
      .patch('/api/facilities/facility-1')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({ rotationDegrees: 42, scaleX: 1.2, scaleY: 0.8, scaleZ: 1.5 });

    expect(res.status).toBe(200);
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('rotation_degrees=COALESCE($10,rotation_degrees)'),
      expect.arrayContaining([42, 1.2, 0.8, 1.5])
    );

    const invalid = await request(app)
      .patch('/api/facilities/facility-1')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({ scaleX: 25 });
    expect(invalid.status).toBe(400);
  });

  it('creates configurable college facilities with saved model scale', async () => {
    const query = vi.mocked(pool.query);
    query.mockResolvedValueOnce({
      rows: [{ id: '33333333-3333-4333-8333-333333333333', city_type: 'virtual' }],
      rowCount: 1,
    } as never);
    query.mockResolvedValueOnce({ rows: [{ id: 'facility-college' }], rowCount: 1 } as never);

    const res = await request(app)
      .post('/api/facilities')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({
        cityId: '33333333-3333-4333-8333-333333333333',
        name: 'Technical College',
        facilityType: 'college',
        capacity: 900,
        radius: 4000,
        status: 'active',
        scaleX: 1.4,
        scaleY: 1.2,
        scaleZ: 1.4,
        lat: 28.6,
        lng: 77.1,
      });

    expect(res.status).toBe(201);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('rotation_degrees,scale_x,scale_y,scale_z,geom'),
      expect.arrayContaining([1.4, 1.2, 1.4, 77.1, 28.6])
    );
  });
});
