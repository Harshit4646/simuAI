import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PlatformPage } from '../pages/PlatformPage';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    hasPermission: () => true,
  }),
}));

vi.mock('../services/cityApi', () => ({
  listCitiesApi: vi.fn(async () => ({
    cities: [{
      id: '33333333-3333-4333-8333-333333333333',
      name: 'Test City',
      center_lat: 28.6139,
      center_lng: 77.209,
    }],
  })),
}));

vi.mock('../services/platformApi', () => ({
  getInfrastructure: vi.fn(async () => ({
    roads: [{ id: '44444444-4444-4444-8444-444444444444', name: 'Main Road', geom: null }],
    intersections: [],
    buildings: [],
    facilities: [],
    utilities: [],
    signals: [],
  })),
  listTrafficSimulations: vi.fn(async () => []),
  startTrafficSimulation: vi.fn(async () => ({
    id: '55555555-5555-4555-8555-555555555555',
    status: 'queued',
  })),
  getTrafficSimulation: vi.fn(async () => ({
    id: '55555555-5555-4555-8555-555555555555',
    status: 'completed',
    results: [],
  })),
  listRuns: vi.fn(async () => []),
  listRecommendations: vi.fn(async () => []),
  runSimulation: vi.fn(async () => ({})),
  createFacility: vi.fn(),
  deleteFacility: vi.fn(),
  createIntersection: vi.fn(),
  deleteIntersection: vi.fn(),
  createBuilding: vi.fn(),
  deleteBuilding: vi.fn(),
  createUtility: vi.fn(),
  deleteUtility: vi.fn(),
  createTrafficSignal: vi.fn(),
  deleteTrafficSignal: vi.fn(),
  createRoad: vi.fn(),
  updateRoad: vi.fn(),
  deleteRoad: vi.fn(),
  createScenario: vi.fn(),
  addScenarioChange: vi.fn(),
  listScenarios: vi.fn(async () => []),
}));

describe('Phase 5 traffic frontend', () => {
  it('renders traffic configuration and start action', async () => {
    render(
      <MemoryRouter>
        <PlatformPage module="traffic" />
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByText('Traffic scenario')).toBeInTheDocument());
    expect(screen.getByText('Duration (minutes)')).toBeInTheDocument();
    expect(screen.getByText('Synthetic vehicle demand')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled());
  });
});
