import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PlatformPage } from '../pages/PlatformPage';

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

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    hasPermission: () => true,
  }),
}));

vi.mock('../services/platformApi', () => ({
  getInfrastructure: vi.fn(async () => ({
    roads: [{ id: 'r1', name: 'Main Road', road_class: 'arterial', status: 'open' }],
    intersections: [{ id: 'i1', name: 'Central Junction', intersection_type: 'signalized' }],
    buildings: [{ id: 'b1', name: 'Civic Building', category: 'public', floors: 4 }],
    facilities: [{ id: 'f1', name: 'City Hospital', facility_type: 'hospital', status: 'active' }],
    utilities: [{ id: 'u1', name: 'Central Substation', asset_type: 'electricity_substation', capacity_value: 20, capacity_unit: 'MW' }],
    signals: [{ id: 's1', cycle_seconds: 90, status: 'active' }],
  })),
  createRoad: vi.fn(),
  updateRoad: vi.fn(),
  deleteRoad: vi.fn(),
  createIntersection: vi.fn(),
  deleteIntersection: vi.fn(),
  createBuilding: vi.fn(),
  deleteBuilding: vi.fn(),
  createFacility: vi.fn(),
  deleteFacility: vi.fn(),
  createUtility: vi.fn(),
  deleteUtility: vi.fn(),
  createTrafficSignal: vi.fn(),
  deleteTrafficSignal: vi.fn(),
  createScenario: vi.fn(),
  addScenarioChange: vi.fn(),
  listScenarios: vi.fn(async () => []),
  listRecommendations: vi.fn(async () => []),
  listRuns: vi.fn(async () => []),
  runSimulation: vi.fn(async () => ({})),
}));

describe('Phase 4 infrastructure frontend', () => {
  it('renders all infrastructure categories and management actions', async () => {
    render(
      <MemoryRouter>
        <PlatformPage module="infrastructure" />
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByText('Infrastructure inventory')).toBeInTheDocument());
    expect(screen.getByText('Roads')).toBeInTheDocument();
    expect(screen.getByText('Intersections')).toBeInTheDocument();
    expect(screen.getByText('Buildings')).toBeInTheDocument();
    expect(screen.getByText('Public facilities')).toBeInTheDocument();
    expect(screen.getByText('Utility assets')).toBeInTheDocument();
    expect(screen.getAllByText('Traffic signals').length).toBeGreaterThan(0);
  });
});
