-- =============================================================================
-- SimuCity AI - Initial PostgreSQL + PostGIS Schema (Migration 001)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Trigger function to automatically update updated_at timestamps
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. USERS
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL UNIQUE,
    username VARCHAR(80) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. CITIES
CREATE TABLE IF NOT EXISTS cities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
    name VARCHAR(150) NOT NULL,
    description TEXT,
    city_type VARCHAR(20) NOT NULL CHECK (city_type IN ('virtual', 'real_osm')),
    country VARCHAR(100),
    region VARCHAR(100),
    center_lat DOUBLE PRECISION NOT NULL CHECK (center_lat BETWEEN -90 AND 90),
    center_lng DOUBLE PRECISION NOT NULL CHECK (center_lng BETWEEN -180 AND 180),
    boundary GEOMETRY(Polygon, 4326),
    estimated_population INTEGER NOT NULL DEFAULT 0 CHECK (estimated_population >= 0),
    area_sq_km DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (area_sq_km >= 0),
    osm_attribution TEXT,
    source_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cities_owner_id ON cities(owner_id);
CREATE INDEX IF NOT EXISTS idx_cities_type ON cities(city_type);
CREATE INDEX IF NOT EXISTS idx_cities_boundary_gist ON cities USING GIST(boundary);
CREATE TRIGGER trg_cities_updated_at BEFORE UPDATE ON cities FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. CITY ZONES
CREATE TABLE IF NOT EXISTS city_zones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_id UUID NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    zone_type VARCHAR(30) NOT NULL CHECK (zone_type IN ('residential', 'commercial', 'industrial', 'mixed', 'green', 'civic')),
    population_estimate INTEGER NOT NULL DEFAULT 0 CHECK (population_estimate >= 0),
    density_level VARCHAR(20) NOT NULL DEFAULT 'medium' CHECK (density_level IN ('low', 'medium', 'high')),
    geom GEOMETRY(Polygon, 4326) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (city_id, name)
);

CREATE INDEX IF NOT EXISTS idx_city_zones_city_id ON city_zones(city_id);
CREATE INDEX IF NOT EXISTS idx_city_zones_geom_gist ON city_zones USING GIST(geom);
CREATE TRIGGER trg_city_zones_updated_at BEFORE UPDATE ON city_zones FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 4. INTERSECTIONS
CREATE TABLE IF NOT EXISTS intersections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_id UUID NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
    external_node_id VARCHAR(100),
    name VARCHAR(120),
    intersection_type VARCHAR(30) NOT NULL DEFAULT 'standard' CHECK (intersection_type IN ('standard', 'roundabout', 'signalized', 'highway_junction')),
    has_signal BOOLEAN NOT NULL DEFAULT FALSE,
    geom GEOMETRY(Point, 4326) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_intersections_city_id ON intersections(city_id);
CREATE INDEX IF NOT EXISTS idx_intersections_geom_gist ON intersections USING GIST(geom);
CREATE TRIGGER trg_intersections_updated_at BEFORE UPDATE ON intersections FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 5. ROADS
CREATE TABLE IF NOT EXISTS roads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_id UUID NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
    from_intersection_id UUID REFERENCES intersections(id) ON DELETE SET NULL,
    to_intersection_id UUID REFERENCES intersections(id) ON DELETE SET NULL,
    external_way_id VARCHAR(100),
    name VARCHAR(150) NOT NULL,
    road_class VARCHAR(30) NOT NULL DEFAULT 'secondary' CHECK (road_class IN ('highway', 'arterial', 'secondary', 'residential', 'service')),
    lanes INTEGER NOT NULL DEFAULT 2 CHECK (lanes BETWEEN 1 AND 12),
    speed_limit_kmh DOUBLE PRECISION NOT NULL DEFAULT 50 CHECK (speed_limit_kmh > 0 AND speed_limit_kmh <= 160),
    capacity_vph INTEGER NOT NULL DEFAULT 1200 CHECK (capacity_vph > 0),
    length_meters DOUBLE PRECISION NOT NULL DEFAULT 100 CHECK (length_meters > 0),
    is_one_way BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'restricted')),
    geom GEOMETRY(LineString, 4326) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_roads_city_id ON roads(city_id);
CREATE INDEX IF NOT EXISTS idx_roads_from_to ON roads(from_intersection_id, to_intersection_id);
CREATE INDEX IF NOT EXISTS idx_roads_geom_gist ON roads USING GIST(geom);
CREATE TRIGGER trg_roads_updated_at BEFORE UPDATE ON roads FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 6. BUILDINGS
CREATE TABLE IF NOT EXISTS buildings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_id UUID NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
    zone_id UUID REFERENCES city_zones(id) ON DELETE SET NULL,
    name VARCHAR(150),
    category VARCHAR(30) NOT NULL CHECK (category IN ('residential', 'commercial', 'industrial', 'public', 'mixed')),
    floors INTEGER NOT NULL DEFAULT 2 CHECK (floors >= 1 AND floors <= 200),
    height_meters DOUBLE PRECISION NOT NULL DEFAULT 8.0 CHECK (height_meters > 0),
    height_is_estimated BOOLEAN NOT NULL DEFAULT TRUE,
    estimated_occupants INTEGER NOT NULL DEFAULT 20 CHECK (estimated_occupants >= 0),
    energy_profile VARCHAR(30) NOT NULL DEFAULT 'standard' CHECK (energy_profile IN ('low', 'standard', 'high', 'industrial')),
    footprint GEOMETRY(Polygon, 4326),
    centroid GEOMETRY(Point, 4326) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_buildings_city_id ON buildings(city_id);
CREATE INDEX IF NOT EXISTS idx_buildings_zone_id ON buildings(zone_id);
CREATE INDEX IF NOT EXISTS idx_buildings_centroid_gist ON buildings USING GIST(centroid);
CREATE INDEX IF NOT EXISTS idx_buildings_footprint_gist ON buildings USING GIST(footprint);
CREATE TRIGGER trg_buildings_updated_at BEFORE UPDATE ON buildings FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 7. FACILITIES
CREATE TABLE IF NOT EXISTS facilities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_id UUID NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
    zone_id UUID REFERENCES city_zones(id) ON DELETE SET NULL,
    nearest_intersection_id UUID REFERENCES intersections(id) ON DELETE SET NULL,
    name VARCHAR(150) NOT NULL,
    facility_type VARCHAR(30) NOT NULL CHECK (facility_type IN ('hospital', 'school', 'fire_station', 'police_station', 'park', 'parking', 'transit_stop')),
    capacity INTEGER NOT NULL DEFAULT 100 CHECK (capacity >= 0),
    service_radius_meters DOUBLE PRECISION NOT NULL DEFAULT 2000 CHECK (service_radius_meters > 0),
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'planned', 'inactive')),
    geom GEOMETRY(Point, 4326) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_facilities_city_id ON facilities(city_id);
CREATE INDEX IF NOT EXISTS idx_facilities_type ON facilities(facility_type);
CREATE INDEX IF NOT EXISTS idx_facilities_geom_gist ON facilities USING GIST(geom);
CREATE TRIGGER trg_facilities_updated_at BEFORE UPDATE ON facilities FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 8. UTILITY ASSETS
CREATE TABLE IF NOT EXISTS utility_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_id UUID NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
    zone_id UUID REFERENCES city_zones(id) ON DELETE SET NULL,
    name VARCHAR(150) NOT NULL,
    asset_type VARCHAR(30) NOT NULL CHECK (asset_type IN ('electricity_substation', 'water_treatment', 'water_reservoir', 'solar_plant', 'pump_station')),
    capacity_value DOUBLE PRECISION NOT NULL CHECK (capacity_value > 0),
    capacity_unit VARCHAR(20) NOT NULL CHECK (capacity_unit IN ('MW', 'kW', 'MLD', 'm3_per_day')),
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'maintenance', 'overloaded', 'planned')),
    geom GEOMETRY(Point, 4326) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_utility_assets_city_id ON utility_assets(city_id);
CREATE INDEX IF NOT EXISTS idx_utility_assets_type ON utility_assets(asset_type);
CREATE INDEX IF NOT EXISTS idx_utility_assets_geom_gist ON utility_assets USING GIST(geom);
CREATE TRIGGER trg_utility_assets_updated_at BEFORE UPDATE ON utility_assets FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 9. TRAFFIC SIGNALS
CREATE TABLE IF NOT EXISTS traffic_signals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_id UUID NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
    intersection_id UUID NOT NULL UNIQUE REFERENCES intersections(id) ON DELETE CASCADE,
    cycle_seconds INTEGER NOT NULL DEFAULT 90 CHECK (cycle_seconds BETWEEN 20 AND 300),
    green_ns_seconds INTEGER NOT NULL DEFAULT 40 CHECK (green_ns_seconds >= 5),
    green_ew_seconds INTEGER NOT NULL DEFAULT 40 CHECK (green_ew_seconds >= 5),
    yellow_seconds INTEGER NOT NULL DEFAULT 5 CHECK (yellow_seconds BETWEEN 2 AND 10),
    is_adaptive BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'flashing', 'offline')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_traffic_signals_city_id ON traffic_signals(city_id);
CREATE TRIGGER trg_traffic_signals_updated_at BEFORE UPDATE ON traffic_signals FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 10. SCENARIOS
CREATE TABLE IF NOT EXISTS scenarios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_id UUID NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    parent_scenario_id UUID REFERENCES scenarios(id) ON DELETE SET NULL,
    name VARCHAR(150) NOT NULL,
    description TEXT,
    is_baseline BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ready', 'simulated', 'archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (city_id, name)
);

CREATE INDEX IF NOT EXISTS idx_scenarios_city_id ON scenarios(city_id);
CREATE TRIGGER trg_scenarios_updated_at BEFORE UPDATE ON scenarios FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 11. SCENARIO CHANGES
CREATE TABLE IF NOT EXISTS scenario_changes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scenario_id UUID NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
    target_entity_type VARCHAR(30) NOT NULL CHECK (target_entity_type IN ('road', 'intersection', 'building', 'facility', 'utility_asset', 'traffic_signal', 'city_zone')),
    target_entity_id UUID,
    action_type VARCHAR(20) NOT NULL CHECK (action_type IN ('create', 'update', 'delete', 'close', 'reopen')),
    change_payload JSONB NOT NULL,
    geom GEOMETRY(Geometry, 4326),
    applied_order INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scenario_changes_scenario_id ON scenario_changes(scenario_id);
CREATE INDEX IF NOT EXISTS idx_scenario_changes_geom_gist ON scenario_changes USING GIST(geom);
CREATE TRIGGER trg_scenario_changes_updated_at BEFORE UPDATE ON scenario_changes FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 12. SIMULATION RUNS
CREATE TABLE IF NOT EXISTS simulation_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_id UUID NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
    scenario_id UUID REFERENCES scenarios(id) ON DELETE SET NULL,
    triggered_by UUID REFERENCES users(id) ON DELETE SET NULL,
    simulation_type VARCHAR(30) NOT NULL CHECK (simulation_type IN ('traffic', 'energy', 'water', 'accessibility', 'full_suite')),
    status VARCHAR(20) NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed', 'cancelled')),
    parameters JSONB NOT NULL DEFAULT '{}'::jsonb,
    assumptions JSONB NOT NULL DEFAULT '{}'::jsonb,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    duration_ms INTEGER,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_simulation_runs_city_id ON simulation_runs(city_id);
CREATE INDEX IF NOT EXISTS idx_simulation_runs_scenario_id ON simulation_runs(scenario_id);
CREATE INDEX IF NOT EXISTS idx_simulation_runs_status ON simulation_runs(status);
CREATE TRIGGER trg_simulation_runs_updated_at BEFORE UPDATE ON simulation_runs FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 13. SIMULATION RESULTS
CREATE TABLE IF NOT EXISTS simulation_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    simulation_run_id UUID NOT NULL REFERENCES simulation_runs(id) ON DELETE CASCADE,
    domain VARCHAR(30) NOT NULL CHECK (domain IN ('traffic', 'energy', 'water', 'accessibility', 'infrastructure')),
    summary_metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
    detailed_metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
    spatial_overlays JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (simulation_run_id, domain)
);

CREATE INDEX IF NOT EXISTS idx_simulation_results_run_id ON simulation_results(simulation_run_id);
CREATE TRIGGER trg_simulation_results_updated_at BEFORE UPDATE ON simulation_results FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 14. UTILITY CONSUMPTION (persisted energy & water outputs per simulation run)
CREATE TABLE IF NOT EXISTS utility_consumption (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    simulation_run_id UUID NOT NULL REFERENCES simulation_runs(id) ON DELETE CASCADE,
    city_id UUID NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
    zone_id UUID REFERENCES city_zones(id) ON DELETE SET NULL,
    utility_type VARCHAR(20) NOT NULL CHECK (utility_type IN ('electricity', 'water')),
    hour_of_day INTEGER NOT NULL CHECK (hour_of_day BETWEEN 0 AND 23),
    demand_value DOUBLE PRECISION NOT NULL CHECK (demand_value >= 0),
    capacity_value DOUBLE PRECISION NOT NULL CHECK (capacity_value >= 0),
    utilization_pct DOUBLE PRECISION NOT NULL CHECK (utilization_pct >= 0),
    unit VARCHAR(20) NOT NULL,
    is_estimated BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_utility_consumption_run_id ON utility_consumption(simulation_run_id);
CREATE INDEX IF NOT EXISTS idx_utility_consumption_city_id ON utility_consumption(city_id);
CREATE TRIGGER trg_utility_consumption_updated_at BEFORE UPDATE ON utility_consumption FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 15. AI AGENTS
CREATE TABLE IF NOT EXISTS ai_agents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_key VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    specialty VARCHAR(100) NOT NULL,
    description TEXT NOT NULL,
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    config JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_ai_agents_updated_at BEFORE UPDATE ON ai_agents FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 16. AGENT EXECUTIONS
CREATE TABLE IF NOT EXISTS agent_executions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    simulation_run_id UUID NOT NULL REFERENCES simulation_runs(id) ON DELETE CASCADE,
    agent_id UUID NOT NULL REFERENCES ai_agents(id) ON DELETE RESTRICT,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed', 'timed_out')),
    input_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    structured_output JSONB NOT NULL DEFAULT '{}'::jsonb,
    duration_ms INTEGER,
    error_message TEXT,
    executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agent_executions_run_id ON agent_executions(simulation_run_id);
CREATE INDEX IF NOT EXISTS idx_agent_executions_agent_id ON agent_executions(agent_id);
CREATE TRIGGER trg_agent_executions_updated_at BEFORE UPDATE ON agent_executions FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 17. RECOMMENDATIONS
CREATE TABLE IF NOT EXISTS recommendations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    simulation_run_id UUID NOT NULL REFERENCES simulation_runs(id) ON DELETE CASCADE,
    agent_execution_id UUID REFERENCES agent_executions(id) ON DELETE SET NULL,
    city_id UUID NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
    scenario_id UUID REFERENCES scenarios(id) ON DELETE SET NULL,
    category VARCHAR(40) NOT NULL CHECK (category IN ('traffic', 'infrastructure', 'energy', 'water', 'accessibility', 'optimization', 'coordinator')),
    title VARCHAR(200) NOT NULL,
    rationale TEXT NOT NULL,
    priority_rank INTEGER NOT NULL DEFAULT 1 CHECK (priority_rank >= 1),
    confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0.8 CHECK (confidence_score BETWEEN 0 AND 1),
    expected_impact JSONB NOT NULL DEFAULT '{}'::jsonb,
    proposed_action JSONB NOT NULL DEFAULT '{}'::jsonb,
    target_geom GEOMETRY(Point, 4326),
    approval_status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected', 'applied')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recommendations_run_id ON recommendations(simulation_run_id);
CREATE INDEX IF NOT EXISTS idx_recommendations_city_id ON recommendations(city_id);
CREATE INDEX IF NOT EXISTS idx_recommendations_target_geom_gist ON recommendations USING GIST(target_geom);
CREATE TRIGGER trg_recommendations_updated_at BEFORE UPDATE ON recommendations FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 18. AUDIT LOGS
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(50),
    entity_id UUID,
    ip_address VARCHAR(64),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
CREATE TRIGGER trg_audit_logs_updated_at BEFORE UPDATE ON audit_logs FOR EACH ROW EXECUTE FUNCTION set_updated_at();
