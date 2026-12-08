import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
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
      if (sql.includes('INSERT INTO roads')) {
        return { rows: [{ id: '44444444-4444-4444-8444-444444444444', name: 'Main Road', status: 'open' }], rowCount: 1 };
      }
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
        oneWay: false,
        status: 'open',
        coordinates: [[77.1, 28.6], [77.2, 28.6]],
      });
    expect(res.status).toBe(201);
    expect(res.body.data.road.name).toBe('Main Road');
  });
});
