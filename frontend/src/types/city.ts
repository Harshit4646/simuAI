export interface City {
  id: string;
  owner_id: string | null;
  name: string;
  description: string | null;
  city_type: 'virtual' | 'real_osm';
  country: string | null;
  region: string | null;
  center_lat: number;
  center_lng: number;
  estimated_population: number;
  area_sq_km: number;
  osm_attribution: string | null;
  created_at: string;
  updated_at: string;
}

export interface GeoJsonFeature {
  type: 'Feature';
  geometry: {
    type: string;
    coordinates: unknown;
  };
  properties: Record<string, unknown>;
}

export interface GeoJsonCollection {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
}

export interface CityMapData {
  city: {
    id: string;
    name: string;
    centerLat: number;
    centerLng: number;
    osmAttribution: string | null;
    boundary: { type: string; coordinates: unknown } | null;
  };
  layers: {
    zones: GeoJsonCollection;
    roads: GeoJsonCollection;
    intersections: GeoJsonCollection;
    buildings: GeoJsonCollection;
    facilities: GeoJsonCollection;
    utilities: GeoJsonCollection;
    signals: GeoJsonCollection;
  };
}
