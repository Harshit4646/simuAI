import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import App from '../App';

vi.mock('../services/api', () => ({
  TOKEN_STORAGE_KEY: 'simucity_token',
  fetchSystemHealth: vi.fn().mockResolvedValue({
    success: true,
    status: 'ok',
    service: 'simucity-backend',
    timestamp: '2026-12-08T12:00:00.000Z',
    dependencies: {
      database: {
        connected: true,
        postgisInstalled: true,
        postgisVersion: '3.7.0',
      },
      simulationService: {
        reachable: true,
        status: 'ok',
        engines: { networkx: true, numpy: true },
      },
    },
  }),
  fetchMeApi: vi.fn().mockResolvedValue({
    user: {
      id: 'u-1',
      email: 'planner@simucity.ai',
      username: 'planner1',
      full_name: 'Aarav Planner',
      role: 'city_planner',
      organization: null,
      job_title: null,
      is_active: true,
      last_login_at: null,
      created_at: '2026-12-08T12:00:00.000Z',
      updated_at: '2026-12-08T12:00:00.000Z',
    },
    permissions: ['cities:read', 'cities:write', 'scenarios:write', 'simulations:run', 'reports:export'],
  }),
  fetchDashboardOverviewApi: vi.fn().mockResolvedValue({
    counts: { cities: 0, buildings: 0, roads: 0, facilities: 0, scenarios: 0, simulationRuns: 0 },
    recentSimulations: [],
    aiAgents: [
      { id: 'a1', agent_key: 'traffic_agent', name: 'Traffic Agent', specialty: 'Congestion', is_enabled: true },
    ],
  }),
  loginApi: vi.fn(),
  registerApi: vi.fn(),
  logoutApi: vi.fn(),
}));

describe('Phase 2 Frontend Auth & Dashboard', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('redirects unauthenticated users to the Login page', async () => {
    window.history.pushState({}, '', '/');
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Sign in to SimuCity AI')).toBeInTheDocument();
    });
  });

  it('renders authenticated Dashboard with real counts and AI agents when token exists', async () => {
    localStorage.setItem('simucity_token', 'mock-jwt-token');
    window.history.pushState({}, '', '/');
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/Welcome back, Aarav Planner/)).toBeInTheDocument();
      expect(screen.getByText('Traffic Agent')).toBeInTheDocument();
      expect(screen.getByText('Logout')).toBeInTheDocument();
    });
  });
});
