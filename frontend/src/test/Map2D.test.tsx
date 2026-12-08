import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

let tileProps: Record<string, unknown> = {};

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: React.ReactNode }) => <div data-testid="map-container">{children}</div>,
  TileLayer: (props: Record<string, unknown>) => {
    tileProps = props;
    return <div data-testid="tile-layer" />;
  },
  GeoJSON: () => <div data-testid="geojson-layer" />,
  useMapEvents: () => ({}),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ hasPermission: () => true }),
}));

vi.mock('../services/cityApi', () => ({
  listCitiesApi: vi.fn(async () => ({
    cities: [{
      id: '10000000-0000-4000-8000-000000000001',
      name: 'Metroville Demo',
      center_lat: 28.6139,
      center_lng: 77.209,
    }],
  })),
  getCityMapApi: vi.fn(async () => ({
    city: { id: '10000000-0000-4000-8000-000000000001', name: 'Metroville Demo', centerLat: 28.6139, centerLng: 77.209 },
    layers: {
      zones: { type: 'FeatureCollection', features: [] },
      roads: { type: 'FeatureCollection', features: [{}] },
      intersections: { type: 'FeatureCollection', features: [{}] },
      buildings: { type: 'FeatureCollection', features: [{}] },
      facilities: { type: 'FeatureCollection', features: [{}] },
      utilities: { type: 'FeatureCollection', features: [{}] },
      signals: { type: 'FeatureCollection', features: [{}] },
    },
  })),
  addCityFeatureApi: vi.fn(),
}));

import { Map2DPage } from '../pages/Map2DPage';

describe('2D city map', () => {
  it('loads the real city selection and uses the configurable OpenStreetMap basemap', async () => {
    render(
      <MemoryRouter>
        <Map2DPage />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByRole('option', { name: 'Metroville Demo' })).toBeInTheDocument());
    expect(screen.getByRole('combobox', { name: 'Select city' })).toHaveValue('10000000-0000-4000-8000-000000000001');
    expect(tileProps.url).toBe(import.meta.env.VITE_MAP_TILE_URL);
    expect(String(tileProps.url)).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    expect(String(tileProps.attribution)).toContain('openstreetmap.org/copyright');
    expect(String(tileProps.attribution)).toContain('OpenStreetMap</a> contributors');
    await waitFor(() => expect(screen.getAllByTestId('geojson-layer')).toHaveLength(7));
  });
});
