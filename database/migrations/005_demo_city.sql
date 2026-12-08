-- Phase 1-5 repair: create a real demo city when the database is empty
DO $$
DECLARE
    city_id UUID := '10000000-0000-4000-8000-000000000001';
    zone_id UUID := '10000000-0000-4000-8000-000000000002';
    n1 UUID := '10000000-0000-4000-8000-000000000010';
    n2 UUID := '10000000-0000-4000-8000-000000000011';
    n3 UUID := '10000000-0000-4000-8000-000000000012';
    n4 UUID := '10000000-0000-4000-8000-000000000013';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM cities WHERE id = city_id) THEN
        INSERT INTO cities (
            id, owner_id, name, description, city_type, country, region,
            center_lat, center_lng, boundary, estimated_population, area_sq_km,
            osm_attribution, source_metadata
        ) VALUES (
            city_id, NULL, 'Metroville Demo',
            'Real PostGIS seed city for dashboard, map, infrastructure, and traffic verification',
            'virtual', 'India', 'Demo Region', 28.6139, 77.209,
            ST_SetSRID(ST_MakeEnvelope(77.205, 28.610, 77.213, 28.618), 4326),
            18000, 4.0, NULL,
            '{"seed":"phase5-demo","estimated":true}'::jsonb
        );

        INSERT INTO city_zones (id, city_id, name, zone_type, population_estimate, density_level, geom)
        VALUES (
            zone_id, city_id, 'Central Residential Zone', 'residential', 18000, 'medium',
            ST_SetSRID(ST_MakeEnvelope(77.206, 28.611, 77.212, 28.617), 4326)
        );

        INSERT INTO intersections (id, city_id, external_node_id, name, intersection_type, has_signal, geom)
        VALUES
            (n1, city_id, 'demo-n1', 'West Junction', 'signalized', TRUE, ST_SetSRID(ST_MakePoint(77.206, 28.613), 4326)),
            (n2, city_id, 'demo-n2', 'North Junction', 'standard', FALSE, ST_SetSRID(ST_MakePoint(77.209, 28.616), 4326)),
            (n3, city_id, 'demo-n3', 'East Junction', 'signalized', TRUE, ST_SetSRID(ST_MakePoint(77.212, 28.613), 4326)),
            (n4, city_id, 'demo-n4', 'South Junction', 'standard', FALSE, ST_SetSRID(ST_MakePoint(77.209, 28.610), 4326));

        INSERT INTO roads (city_id, from_intersection_id, to_intersection_id, name, road_class, lanes, speed_limit_kmh, capacity_vph, length_meters, is_one_way, status, geom)
        VALUES
            (city_id, n1, n2, 'North Avenue', 'arterial', 4, 40, 1800, 430, FALSE, 'open',
             ST_SetSRID(ST_MakeLine(ST_MakePoint(77.206, 28.613), ST_MakePoint(77.209, 28.616)), 4326)),
            (city_id, n2, n3, 'East Avenue', 'arterial', 4, 40, 1800, 390, FALSE, 'open',
             ST_SetSRID(ST_MakeLine(ST_MakePoint(77.209, 28.616), ST_MakePoint(77.212, 28.613)), 4326)),
            (city_id, n3, n4, 'South Avenue', 'secondary', 2, 30, 1200, 430, FALSE, 'open',
             ST_SetSRID(ST_MakeLine(ST_MakePoint(77.212, 28.613), ST_MakePoint(77.209, 28.610)), 4326)),
            (city_id, n4, n1, 'West Avenue', 'secondary', 2, 30, 1200, 410, FALSE, 'open',
             ST_SetSRID(ST_MakeLine(ST_MakePoint(77.209, 28.610), ST_MakePoint(77.206, 28.613)), 4326)),
            (city_id, n1, n3, 'Central Boulevard', 'arterial', 6, 50, 2400, 670, FALSE, 'open',
             ST_SetSRID(ST_MakeLine(ARRAY[
                 ST_MakePoint(77.206, 28.613),
                 ST_MakePoint(77.209, 28.613),
                 ST_MakePoint(77.212, 28.613)
             ]), 4326));

        INSERT INTO buildings (city_id, zone_id, name, category, floors, height_meters, height_is_estimated, estimated_occupants, energy_profile, footprint, centroid)
        VALUES
            (city_id, zone_id, 'Metroville Residential 1', 'residential', 8, 27.2, TRUE, 320, 'standard',
             ST_SetSRID(ST_MakeEnvelope(77.2070, 28.6120, 77.2074, 28.6124), 4326),
             ST_SetSRID(ST_MakePoint(77.2072, 28.6122), 4326)),
            (city_id, zone_id, 'Metroville Civic Center', 'public', 5, 17.0, TRUE, 180, 'standard',
             ST_SetSRID(ST_MakeEnvelope(77.2090, 28.6135, 77.2095, 28.6140), 4326),
             ST_SetSRID(ST_MakePoint(77.20925, 28.61375), 4326)),
            (city_id, zone_id, 'Metroville Commercial Tower', 'commercial', 12, 40.8, TRUE, 460, 'high',
             ST_SetSRID(ST_MakeEnvelope(77.2110, 28.6140, 77.2115, 28.6145), 4326),
             ST_SetSRID(ST_MakePoint(77.21125, 28.61425), 4326));

        INSERT INTO facilities (city_id, zone_id, nearest_intersection_id, name, facility_type, capacity, service_radius_meters, status, geom)
        VALUES
            (city_id, zone_id, n1, 'Metroville General Hospital', 'hospital', 250, 3000, 'active',
             ST_SetSRID(ST_MakePoint(77.2075, 28.6140), 4326)),
            (city_id, zone_id, n3, 'Central Public School', 'school', 600, 2000, 'active',
             ST_SetSRID(ST_MakePoint(77.2110, 28.6125), 4326)),
            (city_id, zone_id, n2, 'Central City Park', 'park', 1000, 1500, 'active',
             ST_SetSRID(ST_MakePoint(77.2090, 28.6150), 4326));

        INSERT INTO utility_assets (city_id, zone_id, name, asset_type, capacity_value, capacity_unit, status, geom)
        VALUES
            (city_id, zone_id, 'Central Electricity Substation', 'electricity_substation', 30, 'MW', 'active',
             ST_SetSRID(ST_MakePoint(77.2100, 28.6115), 4326)),
            (city_id, zone_id, 'Central Water Reservoir', 'water_reservoir', 5000, 'm3_per_day', 'active',
             ST_SetSRID(ST_MakePoint(77.2080, 28.6110), 4326));

        INSERT INTO traffic_signals (city_id, intersection_id, cycle_seconds, green_ns_seconds, green_ew_seconds, yellow_seconds, is_adaptive, status)
        VALUES
            (city_id, n1, 90, 40, 40, 5, FALSE, 'active'),
            (city_id, n3, 90, 40, 40, 5, FALSE, 'active');

        INSERT INTO scenarios (city_id, created_by, name, description, is_baseline, status)
        VALUES (city_id, NULL, 'Baseline', 'Original seeded Metroville demo city state', TRUE, 'ready');
    END IF;
END $$;
