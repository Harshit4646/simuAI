import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { signAccessToken } from '../src/services/authService';
import type { PublicUser } from '../src/repositories/userRepository';
import { pool } from '../src/config/database';

const plannerId = '11111111-1111-4111-8111-111111111111';
const cityId = '33333333-3333-4333-8333-333333333333';

const users: Record<string, PublicUser> = {
  planner: {
    id: plannerId,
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

vi.mock('../src/services/simulationClient', () => ({
  simulationHttpClient: {
    post: vi.fn(async () => ({
      data: {
        summary: { total_vehicles_processed: 20, average_speed_kmh: 35 },
        detailed: { road_metrics: [], timeline: [], disconnected_intersections: [], signal_optimization: [] },
        spatial_overlays: { congested_road_ids: [] },
      },
    })),
  },
  checkSimulationServiceHealth: vi.fn(async () => ({ reachable: true, status: 'ok' })),
}));

vi.mock('../src/config/database', () => ({
  pool: {
    query: vi.fn(async (sql: string) => {
      if (sql.includes('INSERT INTO simulation_runs')) {
        return { rows: [{ id: '44444444-4444-4444-8444-444444444444', city_id: cityId, status: 'queued' }] };
      }
      if (sql.includes('FROM simulation_runs sr')) {
        return { rows: [{ id: '44444444-4444-4444-8444-444444444444', city_id: cityId, status: 'completed', results: [] }] };
      }
      if (sql.includes('FROM cities')) return { rows: [{ id: cityId }] };
      return { rows: [], rowCount: 0 };
    }),
    connect: vi.fn(async () => ({
      query: vi.fn(async () => ({ rows: [], rowCount: 0 })),
      release: vi.fn(),
    })),
  },
  query: vi.fn(async () => ({ rows: [], rowCount: 0 })),
}));

describe('Phase 5 traffic API', () => {
  const app = createApp();
  const plannerToken = signAccessToken({ id: 'planner', role: 'city_planner', username: 'planner' });
  const viewerToken = signAccessToken({ id: 'viewer', role: 'viewer', username: 'viewer' });

  beforeEach(() => vi.clearAllMocks());

  it('blocks viewers from starting traffic simulations', async () => {
    const res = await request(app)
      .post('/api/traffic/simulations')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ cityId, trafficProfile: 'normal', durationMinutes: 30, trafficDemand: 240 });
    expect(res.status).toBe(403);
  });

  it('validates traffic configuration', async () => {
    const res = await request(app)
      .post('/api/traffic/simulations')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({ cityId, trafficProfile: 'invalid', durationMinutes: 0, trafficDemand: -1 });
    expect(res.status).toBe(400);
  });

  it('queues a traffic simulation for a city planner', async () => {
    const res = await request(app)
      .post('/api/traffic/simulations')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({
        cityId,
        trafficProfile: 'peak_hour',
        durationMinutes: 30,
        trafficDemand: 240,
        demandMultiplier: 1.5,
        closedRoadIds: [],
      });
    expect(res.status).toBe(202);
    expect(res.body.data.run.status).toBe('queued');
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('owner_id IS NULL'),
      [cityId, 'city_planner', plannerId]
    );
  });

  it('rejects a scenario that does not belong to the selected city', async () => {
    const res = await request(app)
      .post('/api/traffic/simulations')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({
        cityId,
        scenarioId: '55555555-5555-4555-8555-555555555555',
        trafficProfile: 'normal',
        durationMinutes: 30,
        trafficDemand: 240,
      });

    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('Scenario not found in this city');
  });
});
