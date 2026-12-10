ALTER TABLE roads
    ADD COLUMN IF NOT EXISTS road_width_meters DOUBLE PRECISION NOT NULL DEFAULT 6.4
        CHECK (road_width_meters BETWEEN 2 AND 80),
    ADD COLUMN IF NOT EXISTS sidewalks BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS has_median BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS surface_type VARCHAR(20) NOT NULL DEFAULT 'asphalt'
        CHECK (surface_type IN ('asphalt', 'concrete', 'pavers', 'gravel'));

ALTER TABLE roads
    DROP CONSTRAINT IF EXISTS roads_road_class_check,
    ADD CONSTRAINT roads_road_class_check
        CHECK (road_class IN ('highway', 'arterial', 'secondary', 'residential', 'service', 'pedestrian'));

ALTER TABLE facilities
    DROP CONSTRAINT IF EXISTS facilities_facility_type_check,
    ADD CONSTRAINT facilities_facility_type_check
        CHECK (facility_type IN ('hospital', 'school', 'college', 'fire_station', 'police_station', 'park', 'parking', 'transit_stop', 'bus_station'));

ALTER TABLE utility_assets
    DROP CONSTRAINT IF EXISTS utility_assets_asset_type_check,
    ADD CONSTRAINT utility_assets_asset_type_check
        CHECK (asset_type IN ('electricity_substation', 'water_treatment', 'water_reservoir', 'solar_plant', 'pump_station', 'power_station'));
