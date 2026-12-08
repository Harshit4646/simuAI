import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CityDetailPage } from '../pages/CityDetailPage';

const city = {
  id: 'city-1',
  owner_id: 'user-1',
  name: 'Test City',
  description: 'City used in the statistics test',
  city_type: 'virtual' as const,
  country: null,
  region: null,
  center_lat: 28.6139,
  center_lng: 77.209,
  estimated_population: 1000,
  area_sq_km: 16,
  osm_attribution: null,
  created_at: '2026-12-08T00:00:00Z',
  updated_at: '2026-12-08T00:00:00Z',
};

const { getCityApi, getCityStatisticsApi, updateCityApi } = vi.hoisted(() => ({
  getCityApi: vi.fn(),
  getCityStatisticsApi: vi.fn(),
  updateCityApi: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ hasPermission: () => false }),
}));

vi.mock('../services/cityApi', () => ({
  getCityApi,
  getCityStatisticsApi,
  updateCityApi,
}));

function renderCityDetail() {
  return render(
    <MemoryRouter initialEntries={['/cities/city-1']}>
      <Routes>
        <Route path="/cities/:id" element={<CityDetailPage />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('CityDetailPage infrastructure statistics', () => {
  beforeEach(() => {
    getCityApi.mockResolvedValue(city);
  });

  it('displays the actual building, road, and facility counts', async () => {
    getCityStatisticsApi.mockResolvedValue({ buildings: 12, roads: 30, facilities: 4 });

    renderCityDetail();

    const statistics = await screen.findByRole('group', { name: 'Infrastructure statistics' });
    expect(within(statistics).getByText('Buildings:')).toHaveTextContent('Buildings: 12');
    expect(within(statistics).getByText('Roads:')).toHaveTextContent('Roads: 30');
    expect(within(statistics).getByText('Facilities:')).toHaveTextContent('Facilities: 4');
  });

  it('displays zero when the city has no buildings', async () => {
    getCityStatisticsApi.mockResolvedValue({ buildings: 0, roads: 0, facilities: 0 });

    renderCityDetail();

    const statistics = await screen.findByRole('group', { name: 'Infrastructure statistics' });
    expect(within(statistics).getByText('Buildings:')).toHaveTextContent('Buildings: 0');
  });
});
