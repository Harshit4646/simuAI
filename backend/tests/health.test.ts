import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';

vi.mock('../src/config/database', () => ({
  checkDatabaseHealth: vi.fn().mockResolvedValue({
    connected: true,
    postgisInstalled: true,
    postgisVersion: '3.4',
  }),
}));

vi.mock('../src/services/simulationClient', () => ({
  checkSimulationServiceHealth: vi.fn().mockResolvedValue({
    reachable: true,
    status: 'ok',
    engines: { networkx: true },
  }),
}));

describe('Health API', () => {
  const app = createApp();

  it('configures Express to trust one reverse-proxy hop', () => {
    expect(app.get('trust proxy')).toBe(1);
  });

  it('GET / returns service metadata', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.service).toContain('SimuCity AI');
  });

  it('GET /api/health returns dependency statuses', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.dependencies.database.connected).toBe(true);
    expect(res.body.dependencies.simulationService.reachable).toBe(true);
  });

  it('returns 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/api/nonexistent');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});
