import { pool, query } from '../config/database';
import { env } from '../config/env';

export interface CityRecord {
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

export interface CityInfrastructureStatistics {
  buildings: number;
  roads: number;
  facilities: number;
}

export async function listCities(params: {
  ownerId?: string;
  isAdmin: boolean;
  search?: string;
  cityType?: string;
  page: number;
  limit: number;
}): Promise<{ cities: CityRecord[]; total: number }> {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (!params.isAdmin && params.ownerId) {
    values.push(params.ownerId);
    conditions.push(`(owner_id = $${values.length} OR owner_id IS NULL)`);
  }
  if (params.search) {
    values.push(`%${params.search}%`);
    conditions.push(`(name ILIKE $${values.length} OR COALESCE(description, '') ILIKE $${values.length})`);
  }
  if (params.cityType) {
    values.push(params.cityType);
    conditions.push(`city_type = $${values.length}`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const countRes = await query<{ total: number }>(`SELECT COUNT(*)::int AS total FROM cities ${where}`, values);

  const offset = (params.page - 1) * params.limit;
  values.push(params.limit, offset);
  const rowsRes = await query<CityRecord>(
    `SELECT id, owner_id, name, description, city_type, country, region, center_lat, center_lng,
            estimated_population, area_sq_km, osm_attribution, created_at, updated_at
     FROM cities ${where}
     ORDER BY created_at DESC
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values
  );

  return { cities: rowsRes.rows, total: countRes.rows[0]?.total ?? 0 };
}

export async function findCityById(id: string): Promise<CityRecord | null> {
  const res = await query<CityRecord>(
    `SELECT id, owner_id, name, description, city_type, country, region, center_lat, center_lng,
            estimated_population, area_sq_km, osm_attribution, created_at, updated_at
     FROM cities WHERE id = $1 LIMIT 1`,
    [id]
  );
  return res.rows[0] ?? null;
}

export async function getCityInfrastructureStatistics(cityId: string): Promise<CityInfrastructureStatistics> {
  const res = await query<CityInfrastructureStatistics>(
    `SELECT
       (SELECT COUNT(*)::int FROM buildings WHERE city_id = $1) AS buildings,
       (SELECT COUNT(*)::int FROM roads WHERE city_id = $1) AS roads,
       (SELECT COUNT(*)::int FROM facilities WHERE city_id = $1) AS facilities`,
    [cityId]
  );
  const statistics = res.rows[0];
  if (!statistics) throw new Error('Failed to retrieve city infrastructure statistics');
  return statistics;
}

export async function createBlankCity(input: {
  ownerId: string;
  name: string;
  description?: string;
  cityType: 'virtual' | 'real_osm';
  country?: string;
  region?: string;
  centerLat: number;
  centerLng: number;
  estimatedPopulation: number;
  areaSqKm: number;
}): Promise<CityRecord> {
  const res = await query<CityRecord>(
    `INSERT INTO cities (owner_id, name, description, city_type, country, region, center_lat, center_lng, estimated_population, area_sq_km)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id, owner_id, name, description, city_type, country, region, center_lat, center_lng,
               estimated_population, area_sq_km, osm_attribution, created_at, updated_at`,
    [
      input.ownerId,
      input.name,
      input.description ?? null,
      input.cityType,
      input.country ?? null,
      input.region ?? null,
      input.centerLat,
      input.centerLng,
      input.estimatedPopulation,
      input.areaSqKm,
    ]
  );
  return res.rows[0];
}

export async function updateCity(
  id: string,
  input: { name?: string; description?: string | null; country?: string | null; region?: string | null }
): Promise<CityRecord | null> {
  const res = await query<CityRecord>(
    `UPDATE cities
     SET name = COALESCE($2, name),
         description = CASE WHEN $3::boolean THEN $4 ELSE description END,
         country = CASE WHEN $5::boolean THEN $6 ELSE country END,
         region = CASE WHEN $7::boolean THEN $8 ELSE region END
     WHERE id = $1
     RETURNING id, owner_id, name, description, city_type, country, region, center_lat, center_lng,
               estimated_population, area_sq_km, osm_attribution, created_at, updated_at`,
    [
      id,
      input.name ?? null,
      input.description !== undefined,
      input.description ?? null,
      input.country !== undefined,
      input.country ?? null,
      input.region !== undefined,
      input.region ?? null,
    ]
  );
  return res.rows[0] ?? null;
}

export async function deleteCity(id: string): Promise<boolean> {
  const res = await query(`DELETE FROM cities WHERE id = $1`, [id]);
  return (res.rowCount ?? 0) > 0;
}

export async function persistGeneratedCity(params: {
  ownerId: string;
  name: string;
  description?: string;
  cityType: 'virtual' | 'real_osm';
  osmAttribution?: string;
  payload: {
    center_lat: number;
    center_lng: number;
    area_sq_km: number;
    estimated_population: number;
    boundary?: Record<string, unknown>;
    zones: Array<Record<string, unknown>>;
    intersections: Array<Record<string, unknown>>;
    roads: Array<Record<string, unknown>>;
    buildings: Array<Record<string, unknown>>;
    facilities: Array<Record<string, unknown>>;
  };
}): Promise<CityRecord> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const cityRes = await client.query<CityRecord>(
      `INSERT INTO cities (owner_id, name, description, city_type, center_lat, center_lng, boundary, estimated_population, area_sq_km, osm_attribution)
       VALUES ($1, $2, $3, $4, $5, $6, ST_SetSRID(ST_GeomFromGeoJSON($7), 4326), $8, $9, $10)
       RETURNING id, owner_id, name, description, city_type, country, region, center_lat, center_lng,
                 estimated_population, area_sq_km, osm_attribution, created_at, updated_at`,
      [
        params.ownerId,
        params.name,
        params.description ?? null,
        params.cityType,
        params.payload.center_lat,
        params.payload.center_lng,
        params.payload.boundary ? JSON.stringify(params.payload.boundary) : null,
        params.payload.estimated_population,
        params.payload.area_sq_km,
        params.osmAttribution ?? null,
      ]
    );
    const city = cityRes.rows[0];

    // Zones
    const zoneIds: string[] = [];
    for (const z of params.payload.zones) {
      const zRes = await client.query<{ id: string }>(
        `INSERT INTO city_zones (city_id, name, zone_type, population_estimate, density_level, geom)
         VALUES ($1, $2, $3, $4, $5, ST_SetSRID(ST_GeomFromGeoJSON($6), 4326))
         RETURNING id`,
        [
          city.id,
          z.name,
          z.zone_type,
          z.population_estimate ?? 0,
          z.density_level ?? 'medium',
          JSON.stringify({ type: 'Polygon', coordinates: z.coordinates }),
        ]
      );
      zoneIds.push(zRes.rows[0].id);
    }

    // Intersections
    const intersectionIds: string[] = [];
    for (const inter of params.payload.intersections) {
      const iRes = await client.query<{ id: string }>(
        `INSERT INTO intersections (city_id, external_node_id, name, intersection_type, has_signal, geom)
         VALUES ($1, $2, $3, $4, $5, ST_SetSRID(ST_MakePoint($6, $7), 4326))
         RETURNING id`,
        [
          city.id,
          inter.external_node_id ?? null,
          inter.name ?? null,
          inter.intersection_type ?? 'standard',
          Boolean(inter.has_signal),
          inter.lng,
          inter.lat,
        ]
      );
      intersectionIds.push(iRes.rows[0].id);
    }

    // Roads
    for (const road of params.payload.roads) {
      const fromId = typeof road.from_index === 'number' ? intersectionIds[road.from_index] ?? null : null;
      const toId = typeof road.to_index === 'number' ? intersectionIds[road.to_index] ?? null : null;
      await client.query(
        `INSERT INTO roads (city_id, from_intersection_id, to_intersection_id, external_way_id, name, road_class, lanes, speed_limit_kmh, capacity_vph, length_meters, is_one_way, geom)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, ST_SetSRID(ST_GeomFromGeoJSON($12), 4326))`,
        [
          city.id,
          fromId,
          toId,
          road.external_way_id ?? null,
          road.name,
          road.road_class ?? 'secondary',
          road.lanes ?? 2,
          road.speed_limit_kmh ?? 50,
          road.capacity_vph ?? 1200,
          road.length_meters ?? 100,
          Boolean(road.is_one_way),
          JSON.stringify({ type: 'LineString', coordinates: road.coordinates }),
        ]
      );
    }

    // Buildings
    for (const b of params.payload.buildings) {
      const zoneId = typeof b.zone_index === 'number' ? zoneIds[b.zone_index] ?? null : null;
      const sourceFootprint = b.footprint;
      const footprint = sourceFootprint && typeof sourceFootprint === 'object'
        ? 'type' in sourceFootprint
          ? sourceFootprint
          : { type: 'Polygon', coordinates: sourceFootprint }
        : null;
      await client.query(
        `INSERT INTO buildings (city_id, zone_id, name, category, floors, height_meters, height_is_estimated, footprint_is_estimated, estimated_occupants, energy_profile, footprint, centroid)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, ST_SetSRID(ST_GeomFromGeoJSON($11), 4326), ST_SetSRID(ST_MakePoint($12, $13), 4326))`,
        [
          city.id,
          zoneId,
          b.name ?? null,
          b.category ?? 'residential',
          b.floors ?? null,
          b.height_meters ?? null,
          b.height_is_estimated ?? true,
          b.footprint_is_estimated ?? true,
          b.estimated_occupants ?? 20,
          b.energy_profile ?? 'standard',
          footprint ? JSON.stringify(footprint) : null,
          b.lng,
          b.lat,
        ]
      );
    }

    // Facilities
    for (const f of params.payload.facilities) {
      const nearestId =
        typeof f.nearest_intersection_index === 'number'
          ? intersectionIds[f.nearest_intersection_index] ?? null
          : null;
      await client.query(
        `INSERT INTO facilities (city_id, nearest_intersection_id, name, facility_type, capacity, service_radius_meters, geom)
         VALUES ($1, $2, $3, $4, $5, $6, ST_SetSRID(ST_MakePoint($7, $8), 4326))`,
        [
          city.id,
          nearestId,
          f.name,
          f.facility_type,
          f.capacity ?? 200,
          f.service_radius_meters ?? 2000,
          f.lng,
          f.lat,
        ]
      );
    }

    // Create immutable baseline scenario
    await client.query(
      `INSERT INTO scenarios (city_id, created_by, name, description, is_baseline, status)
       VALUES ($1, $2, 'Baseline', 'Original baseline city state', TRUE, 'ready')`,
      [city.id, params.ownerId]
    );

    await client.query('COMMIT');
    return city;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function getCityMapGeoJSON(cityId: string) {
  const [cityRes, zonesRes, roadsRes, interRes, bldgRes, facRes, utilityRes, signalRes] = await Promise.all([
    query<{
      id: string;
      name: string;
      center_lat: number;
      center_lng: number;
      osm_attribution: string | null;
      boundary_geojson: string | null;
    }>(
      `SELECT id, name, center_lat, center_lng, osm_attribution, ST_AsGeoJSON(boundary) AS boundary_geojson
       FROM cities WHERE id = $1`,
      [cityId]
    ),
    query<{ id: string; name: string; zone_type: string; population_estimate: number; geom_geojson: string }>(
      `SELECT id, name, zone_type, population_estimate, ST_AsGeoJSON(geom) AS geom_geojson FROM city_zones WHERE city_id = $1`,
      [cityId]
    ),
    query<{ id: string; name: string; road_class: string; lanes: number; speed_limit_kmh: number; status: string; geom_geojson: string }>(
      `SELECT id, name, road_class, lanes, speed_limit_kmh, status, ST_AsGeoJSON(geom) AS geom_geojson FROM roads WHERE city_id = $1`,
      [cityId]
    ),
    query<{ id: string; name: string | null; intersection_type: string; has_signal: boolean; geom_geojson: string }>(
      `SELECT id, name, intersection_type, has_signal, ST_AsGeoJSON(geom) AS geom_geojson FROM intersections WHERE city_id = $1`,
      [cityId]
    ),
    query<{
      id: string;
      name: string | null;
      category: string;
      floors: number | null;
      height_meters: number | null;
      height_is_estimated: boolean;
      footprint_is_estimated: boolean;
      estimated_occupants: number;
      geom_geojson: string;
    }>(
      `SELECT id, name, category, floors, height_meters, height_is_estimated, footprint_is_estimated, estimated_occupants,
              ST_AsGeoJSON(COALESCE(footprint, centroid)) AS geom_geojson
       FROM buildings WHERE city_id = $1`,
      [cityId]
    ),
    query<{ id: string; name: string; facility_type: string; capacity: number; geom_geojson: string }>(
      `SELECT id, name, facility_type, capacity, ST_AsGeoJSON(geom) AS geom_geojson FROM facilities WHERE city_id = $1`,
      [cityId]
    ),
    query<{ id: string; name: string; asset_type: string; capacity_value: number; capacity_unit: string; status: string; geom_geojson: string }>(
      `SELECT id, name, asset_type, capacity_value, capacity_unit, status, ST_AsGeoJSON(geom) AS geom_geojson FROM utility_assets WHERE city_id = $1`,
      [cityId]
    ),
    query<{ id: string; intersection_id: string; cycle_seconds: number; status: string; geom_geojson: string }>(
      `SELECT s.id, s.intersection_id, s.cycle_seconds, s.status, ST_AsGeoJSON(i.geom) AS geom_geojson
       FROM traffic_signals s JOIN intersections i ON i.id=s.intersection_id WHERE s.city_id=$1`,
      [cityId]
    ),
  ]);

  const city = cityRes.rows[0];
  if (!city) return null;

  const toCollection = <T extends { geom_geojson: string }>(rows: T[], mapProps: (r: T) => Record<string, unknown>) => ({
    type: 'FeatureCollection' as const,
    features: rows.map((r) => ({
      type: 'Feature' as const,
      geometry: JSON.parse(r.geom_geojson),
      properties: mapProps(r),
    })),
  });

  return {
    city: {
      id: city.id,
      name: city.name,
      centerLat: city.center_lat,
      centerLng: city.center_lng,
      osmAttribution: city.osm_attribution,
      boundary: city.boundary_geojson ? JSON.parse(city.boundary_geojson) : null,
    },
    layers: {
      zones: toCollection(zonesRes.rows, (r) => ({
        id: r.id,
        layer: 'zone',
        name: r.name,
        zoneType: r.zone_type,
        populationEstimate: r.population_estimate,
      })),
      roads: toCollection(roadsRes.rows, (r) => ({
        id: r.id,
        layer: 'road',
        name: r.name,
        roadClass: r.road_class,
        lanes: r.lanes,
        speedLimitKmh: r.speed_limit_kmh,
        status: r.status,
      })),
      intersections: toCollection(interRes.rows, (r) => ({
        id: r.id,
        layer: 'intersection',
        name: r.name,
        intersectionType: r.intersection_type,
        hasSignal: r.has_signal,
      })),
      buildings: toCollection(bldgRes.rows, (r) => ({
        id: r.id,
        layer: 'building',
        name: r.name,
        category: r.category,
        floors: r.floors,
        heightMeters: r.height_meters,
        heightIsEstimated: r.height_is_estimated,
        footprintIsEstimated: r.footprint_is_estimated,
        estimatedOccupants: r.estimated_occupants,
      })),
      facilities: toCollection(facRes.rows, (r) => ({
        id: r.id,
        layer: 'facility',
        name: r.name,
        facilityType: r.facility_type,
        capacity: r.capacity,
      })),
      utilities: toCollection(utilityRes.rows, (r) => ({
        id: r.id,
        layer: 'utility',
        name: r.name,
        assetType: r.asset_type,
        capacityValue: r.capacity_value,
        capacityUnit: r.capacity_unit,
        status: r.status,
      })),
      signals: toCollection(signalRes.rows, (r) => ({
        id: r.id,
        layer: 'traffic_signal',
        intersectionId: r.intersection_id,
        cycleSeconds: r.cycle_seconds,
        status: r.status,
      })),
    },
  };
}

export async function addFacilityToCity(
  cityId: string,
  input: { name: string; facilityType: string; capacity: number; serviceRadiusMeters: number; lat: number; lng: number }
) {
  const res = await query<{ id: string; name: string; facility_type: string }>(
    `INSERT INTO facilities (city_id, name, facility_type, capacity, service_radius_meters, geom)
     VALUES ($1, $2, $3, $4, $5, ST_SetSRID(ST_MakePoint($6, $7), 4326))
     RETURNING id, name, facility_type`,
    [cityId, input.name, input.facilityType, input.capacity, input.serviceRadiusMeters, input.lng, input.lat]
  );
  return res.rows[0];
}

export async function addBuildingToCity(
  cityId: string,
  input: { name: string; category: string; floors: number; estimatedOccupants: number; lat: number; lng: number }
) {
  const heightMeters = Number((input.floors * env.buildingFloorHeightMeters).toFixed(1));
  const res = await query<{ id: string; name: string; category: string }>(
    `INSERT INTO buildings (city_id, name, category, floors, height_meters, height_is_estimated, estimated_occupants, centroid)
     VALUES ($1, $2, $3, $4, $5, TRUE, $6, ST_SetSRID(ST_MakePoint($7, $8), 4326))
     RETURNING id, name, category`,
    [cityId, input.name, input.category, input.floors, heightMeters, input.estimatedOccupants, input.lng, input.lat]
  );
  return res.rows[0];
}
