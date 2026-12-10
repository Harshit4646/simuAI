import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import * as THREE from 'three';
import {
  CityBuilder3D,
  collectAssets,
  footprintMesh,
  localToGeographic,
  projectToLocal,
  ROAD_TYPES,
  roadDecorationMeshes,
  roadMesh,
  roadWidthMeters,
  type CityInfrastructureData,
} from '../components/CityBuilder3D';
import { createBuildingModel, createFacilityModel, disposeProceduralModel } from '../components/proceduralCityModels';
import type { City } from '../types/city';

vi.mock('@react-three/fiber', () => ({
  Canvas: () => <div data-testid="local-three-canvas" />,
}));
vi.mock('@react-three/drei', () => ({
  Grid: () => null,
  OrbitControls: () => null,
  TransformControls: ({ children }: { children: React.ReactNode }) => children,
}));

const city: City = {
  id: 'city-a', owner_id: 'owner-a', name: 'Test City', description: null, city_type: 'virtual',
  country: null, region: null, center_lat: 28.61, center_lng: 77.2, estimated_population: 0,
  area_sq_km: 0, osm_attribution: null, created_at: '', updated_at: '',
};
const infrastructure: CityInfrastructureData = {
  buildings: [{
    id: 'building-a', name: 'Library', lat: 28.61, lng: 77.2, category: 'public', floors: 2,
    height_meters: 8, height_is_estimated: false,
    footprint: { type: 'Polygon', coordinates: [[[77.2, 28.61], [77.2002, 28.61], [77.2002, 28.6102], [77.2, 28.6102], [77.2, 28.61]]] },
  }],
  roads: [{
    id: 'road-a', name: 'Main Road', status: 'open', road_class: 'arterial', lanes: 2,
    geom: { type: 'LineString', coordinates: [[77.2, 28.61], [77.201, 28.611]] },
  }],
};

describe('Local 3D city editor', () => {
  it('round-trips geographic coordinates through the city-centered meter projection', () => {
    const local = projectToLocal(77.205, 28.615, city.center_lng, city.center_lat);
    const geographic = localToGeographic(local.x, local.z, city.center_lng, city.center_lat);
    expect(geographic.lng).toBeCloseTo(77.205, 8);
    expect(geographic.lat).toBeCloseTo(28.615, 8);
    expect(Math.abs(local.x)).toBeGreaterThan(400);
  });

  it('builds mesh geometry from saved building footprints and road paths', () => {
    const building = infrastructure.buildings![0];
    const buildingAnchor = projectToLocal(building.lng, building.lat, city.center_lng, city.center_lat);
    const buildingGeometry = footprintMesh(building.footprint!, buildingAnchor, city, building.height_meters!);
    expect(buildingGeometry).toHaveLength(1);
    expect(buildingGeometry[0].attributes.position.count).toBeGreaterThan(0);

    const road = infrastructure.roads![0];
    const roadAnchor = projectToLocal(77.2, 28.61, city.center_lng, city.center_lat);
    const generatedRoad = roadMesh(road, roadAnchor, city);
    expect(generatedRoad.attributes.position.count).toBeGreaterThan(0);
    expect(generatedRoad.index?.count).toBeGreaterThan(0);

    buildingGeometry.forEach((geometry) => geometry.dispose());
    generatedRoad.dispose();
  });

  it('creates facades, doors, roof geometry and varied models from saved footprints', () => {
    const building = infrastructure.buildings![0];
    const anchor = projectToLocal(building.lng, building.lat, city.center_lng, city.center_lat);
    const geometries = footprintMesh(building.footprint!, anchor, city, building.height_meters!);
    const ring = (building.footprint!.coordinates as number[][][])[0].map(([lng, lat]) => {
      const position = projectToLocal(lng, lat, city.center_lng, city.center_lat);
      return [position.x - anchor.x, -(position.z - anchor.z)] as [number, number];
    });
    const house = createBuildingModel(geometries, [[ring]], 8, 'residential', 12);
    const warehouse = createBuildingModel(geometries, [[ring]], 8, 'industrial', 12);
    const houseInstances = house.children.filter((child) => child instanceof THREE.InstancedMesh);

    expect(houseInstances.length).toBeGreaterThanOrEqual(2);
    expect(house.userData.category).toBe('residential');
    expect(warehouse.userData.category).toBe('industrial');
    disposeProceduralModel(house);
    disposeProceduralModel(warehouse);
  });

  it('generates distinct facility geometry for civic, transit, park and utility types', () => {
    const types = [
      'hospital', 'school', 'college', 'police_station', 'fire_station', 'park',
      'bus_station', 'water_treatment', 'power_station', 'electricity_substation',
    ];
    const models = types.map((type) => createFacilityModel(type, false));
    expect(models.every((model) => model.children.length > 0)).toBe(true);
    expect(models.map((model) => model.userData.facilityType)).toEqual(types);
    expect(new Set(models.map((model) => model.children.length)).size).toBeGreaterThan(5);
    models.forEach(disposeProceduralModel);
  });

  it('uses the saved road width, sidewalks, median, lane count and surface markings', () => {
    const road = {
      ...infrastructure.roads![0],
      road_width_meters: 14,
      lanes: 4,
      sidewalks: true,
      has_median: true,
      is_one_way: false,
      surface_type: 'asphalt',
    };
    const anchor = projectToLocal(77.2, 28.61, city.center_lng, city.center_lat);
    const surface = roadMesh(road, anchor, city);
    const details = roadDecorationMeshes(road, anchor, city);
    expect(roadWidthMeters(road)).toBe(14);
    expect(surface.attributes.position.count).toBeGreaterThan(0);
    expect(details).toHaveLength(6);
    expect(details.every(({ geometry }) => geometry.attributes.position.count > 0)).toBe(true);
    surface.dispose();
    details.forEach(({ geometry }) => geometry.dispose());
  });

  it('generates geometry and persisted defaults for every road construction category', () => {
    expect(ROAD_TYPES.map(({ value }) => value)).toEqual([
      'local', 'collector', 'arterial', 'highway', 'pedestrian',
    ]);
    for (const profile of ROAD_TYPES) {
      const road = {
        ...infrastructure.roads![0],
        road_class: profile.roadClass,
        lanes: profile.lanes,
        speed_limit_kmh: profile.speedLimit,
        is_one_way: profile.oneWay,
        road_width_meters: profile.width,
        sidewalks: profile.sidewalks,
        has_median: profile.hasMedian,
        surface_type: profile.surfaceType,
      };
      const anchor = projectToLocal(77.2, 28.61, city.center_lng, city.center_lat);
      const geometry = roadMesh(road, anchor, city);
      expect(geometry.attributes.position.count).toBeGreaterThan(0);
      expect(roadWidthMeters(road)).toBe(profile.width);
      geometry.dispose();
    }
  });

  it('retains database identities for imported geometry and renders a local scene without tile configuration', () => {
    const assets = collectAssets(infrastructure, city);
    expect(assets.map((asset) => asset.item.id)).toEqual(['building-a', 'road-a']);
    render(<CityBuilder3D city={city} infrastructure={infrastructure} />);
    expect(screen.getByTestId('local-three-canvas')).toBeInTheDocument();
    expect(screen.getByText(/2 saved objects/)).toBeInTheDocument();
    expect(screen.getByText(/flat ground \(elevation unavailable\)/)).toBeInTheDocument();
  });
});
