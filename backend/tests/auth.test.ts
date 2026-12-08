import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { hashPassword, signAccessToken, verifyAccessToken, verifyPassword } from '../src/services/authService';
import type { PublicUser, UserRecord } from '../src/repositories/userRepository';

const mockUsers = new Map<string, UserRecord>();
const mockAuditLogs: Array<Record<string, unknown>> = [];

vi.mock('../src/repositories/userRepository', () => ({
  findByEmailOrUsername: vi.fn(async (identifier: string) => {
    for (const u of mockUsers.values()) {
      if (u.email.toLowerCase() === identifier.toLowerCase() || u.username.toLowerCase() === identifier.toLowerCase()) {
        return u;
      }
    }
    return null;
  }),
  findById: vi.fn(async (id: string): Promise<PublicUser | null> => {
    const u = mockUsers.get(id);
    if (!u) return null;
    const { password_hash: _ph, ...pub } = u;
    return pub;
  }),
  findWithHashById: vi.fn(async (id: string) => mockUsers.get(id) ?? null),
  createUser: vi.fn(async (input) => {
    const id = `00000000-0000-0000-0000-00000000000${mockUsers.size + 1}`;
    const now = new Date().toISOString();
    const record: UserRecord = {
      id,
      email: input.email,
      username: input.username,
      password_hash: input.passwordHash,
      full_name: input.fullName,
      role: input.role,
      organization: input.organization ?? null,
      job_title: input.jobTitle ?? null,
      is_active: true,
      last_login_at: null,
      created_at: now,
      updated_at: now,
    };
    mockUsers.set(id, record);
    const { password_hash: _ph, ...pub } = record;
    return pub;
  }),
  updateLastLogin: vi.fn(async () => {}),
  listUsers: vi.fn(async () =>
    Array.from(mockUsers.values()).map(({ password_hash: _ph, ...pub }) => pub)
  ),
  adminUpdateUser: vi.fn(async (id: string, input: { role?: UserRecord['role']; isActive?: boolean }) => {
    const u = mockUsers.get(id);
    if (!u) return null;
    if (input.role) u.role = input.role;
    if (input.isActive !== undefined) u.is_active = input.isActive;
    const { password_hash: _ph, ...pub } = u;
    return pub;
  }),
}));

vi.mock('../src/repositories/auditRepository', () => ({
  createAuditLog: vi.fn(async (entry: Record<string, unknown>) => {
    mockAuditLogs.push(entry);
  }),
  listAuditLogs: vi.fn(async () => mockAuditLogs),
}));

vi.mock('../src/repositories/dashboardRepository', () => ({
  getDashboardOverview: vi.fn(async () => ({
    counts: { cities: 0, buildings: 0, roads: 0, facilities: 0, scenarios: 0, simulationRuns: 0 },
    recentSimulations: [],
    aiAgents: [],
  })),
}));

describe('Phase 2 Auth, RBAC & Security', () => {
  const app = createApp();

  beforeEach(() => {
    mockUsers.clear();
    mockAuditLogs.length = 0;
  });

  it('hashes and verifies passwords with bcrypt', async () => {
    const hash = await hashPassword('SimuCity#2026');
    expect(hash).not.toBe('SimuCity#2026');
    expect(await verifyPassword('SimuCity#2026', hash)).toBe(true);
    expect(await verifyPassword('WrongPass', hash)).toBe(false);
  });

  it('signs and verifies JWT tokens and rejects invalid tokens', () => {
    const token = signAccessToken({ id: 'u-1', role: 'city_planner', username: 'planner1' });
    const payload = verifyAccessToken(token);
    expect(payload.sub).toBe('u-1');
    expect(payload.role).toBe('city_planner');
    expect(() => verifyAccessToken('invalid.jwt.token')).toThrow();
  });

  it('registers, logs in, accesses protected routes, and logs out with audit logs', async () => {
    const regRes = await request(app).post('/api/auth/register').send({
      email: 'planner@simucity.ai',
      username: 'planner1',
      password: 'Password123!',
      fullName: 'Aarav Planner',
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.data.token).toBeTruthy();
    expect(regRes.body.data.user.password_hash).toBeUndefined();
    expect(regRes.body.data.user.role).toBe('viewer');

    const loginRes = await request(app).post('/api/auth/login').send({
      identifier: 'planner@simucity.ai',
      password: 'Password123!',
    });
    expect(loginRes.status).toBe(200);
    const token = loginRes.body.data.token;

    const badLogin = await request(app).post('/api/auth/login').send({
      identifier: 'planner@simucity.ai',
      password: 'WrongPassword!',
    });
    expect(badLogin.status).toBe(401);

    const unauthDash = await request(app).get('/api/dashboard/overview');
    expect(unauthDash.status).toBe(401);

    const authDash = await request(app)
      .get('/api/dashboard/overview')
      .set('Authorization', `Bearer ${token}`);
    expect(authDash.status).toBe(200);
    expect(authDash.body.data.counts.cities).toBe(0);

    const forbiddenAdmin = await request(app)
      .get('/api/admin/audit-logs')
      .set('Authorization', `Bearer ${token}`);
    expect(forbiddenAdmin.status).toBe(403);

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(logoutRes.status).toBe(200);

    expect(mockAuditLogs.some((l) => l.action === 'auth.register')).toBe(true);
    expect(mockAuditLogs.some((l) => l.action === 'auth.login')).toBe(true);
    expect(mockAuditLogs.some((l) => l.action === 'auth.login_failed')).toBe(true);
    expect(mockAuditLogs.some((l) => l.action === 'auth.logout')).toBe(true);
  });

  it('does not allow public registration to assign elevated roles', async () => {
    const response = await request(app).post('/api/auth/register').send({
      email: 'self-elevated@simucity.ai',
      username: 'self_elevated',
      password: 'Password123!',
      fullName: 'Self Elevated',
      role: 'city_planner',
    });

    expect(response.status).toBe(400);
  });
});
