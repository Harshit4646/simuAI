import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CitiesPage } from '../pages/CitiesPage';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    hasPermission: () => true,
  }),
}));

vi.mock('../services/cityApi', () => ({
  listCitiesApi: vi.fn().mockResolvedValue({
    cities: [
      {
        id: 'c-1',
        owner_id: 'u-1',
        name: 'MetroGrid Alpha',
        description: 'Test virtual city',
        city_type: 'virtual',
        country: null,
        region: null,
        center_lat: 28.6139,
        center_lng: 77.209,
        estimated_population: 12000,
        area_sq_km: 16,
        osm_attribution: null,
        created_at: '2026-12-08T00:00:00Z',
        updated_at: '2026-12-08T00:00:00Z',
      },
    ],
    total: 1,
  }),
  generateVirtualCityApi: vi.fn(),
  importOsmCityApi: vi.fn(),
  deleteCityApi: vi.fn(),
}));

describe('Phase 3 CitiesPage', () => {
  it('renders city list and generator/import actions', async () => {
    render(
      <MemoryRouter>
        <CitiesPage />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText('MetroGrid Alpha')).toBeInTheDocument();
      expect(screen.getByText('Generate Virtual City')).toBeInTheDocument();
      expect(screen.getByText('Import OpenStreetMap')).toBeInTheDocument();
    });
  });
});
